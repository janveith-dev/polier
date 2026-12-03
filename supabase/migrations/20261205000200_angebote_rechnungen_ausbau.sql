-- Polier · Angebote und Rechnungen, Ausbau
--
-- Angebote: Kalkulation je Position (Einkauf, Aufschlag, Minuten), Alternativ-
-- und Bedarfspositionen, Unterpositionen, Rabatt auf den Beleg, Vorlagen,
-- Textbausteine, Katalog-Sets, Papierkorb.
-- Rechnungen: Teilrechnung, Gutschrift, Skonto, Sicherheitseinbehalt,
-- Lohnanteil nach § 35a EStG, Verlauf je Rechnung.

-- ---------------------------------------------------------------------------
-- Stammdaten für die Kalkulation
-- ---------------------------------------------------------------------------
alter table public.betriebe
  add column material_aufschlag_prozent numeric(6, 2) not null default 0
    check (material_aufschlag_prozent between 0 and 500),
  add column skonto_prozent numeric(4, 2) not null default 0 check (skonto_prozent between 0 and 20),
  add column skonto_tage int not null default 0 check (skonto_tage between 0 and 60);

alter table public.katalog
  add column aufschlag_prozent numeric(6, 2) check (aufschlag_prozent between 0 and 1000),
  add column minuten numeric(8, 2) check (minuten >= 0);

alter table public.auftraege
  add column einbehalt_prozent numeric(4, 2) not null default 0 check (einbehalt_prozent between 0 and 20);

-- ---------------------------------------------------------------------------
-- Angebotspositionen
--   optional              zählt nicht in die Summe (Bedarfsposition)
--   optional + alternativ Alternative zur Position davor
--   eltern_id             Unterposition, eine Ebene tief. Die Position darüber
--                         hat dann keinen eigenen Preis, ihr Betrag ist die
--                         Summe ihrer Unterpositionen.
--   ek_cents              Einkauf je Einheit
--   aufschlag_prozent     Aufschlag auf den Einkauf
--   minuten               Arbeitszeit je Einheit
-- Der Einzelpreis bleibt die Wahrheit, die Kalkulation erklärt ihn nur.
-- ---------------------------------------------------------------------------
alter table public.angebot_positionen
  add column alternativ boolean not null default false,
  add column eltern_id uuid,
  add column aufschlag_prozent numeric(6, 2) check (aufschlag_prozent between 0 and 1000),
  add column minuten numeric(8, 2) check (minuten >= 0),
  add constraint angebot_positionen_alternativ_check check (not alternativ or optional),
  add constraint angebot_positionen_eltern_check check (eltern_id is null or (eltern_id <> id and art <> 'titel')),
  add foreign key (eltern_id, betrieb_id) references public.angebot_positionen (id, betrieb_id) on delete cascade;
create index angebot_positionen_eltern_idx on public.angebot_positionen (eltern_id) where eltern_id is not null;

create function intern.angebot_position_ordnen()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_e public.angebot_positionen;
begin
  if new.eltern_id is not null then
    select * into v_e from public.angebot_positionen where id = new.eltern_id;
    if v_e.id is null or v_e.angebot_id <> new.angebot_id or v_e.art <> 'position' or v_e.eltern_id is not null
       or exists (select 1 from public.angebot_positionen where eltern_id = new.id) then
      raise exception 'Unterpositionen hängen an einer Position desselben Belegs, eine Ebene tief.' using errcode = 'P0001';
    end if;
    new.optional := v_e.optional;
    new.alternativ := v_e.alternativ;
  elsif tg_op = 'UPDATE' and exists (select 1 from public.angebot_positionen where eltern_id = new.id) then
    if new.art <> 'position' then
      raise exception 'Eine Position mit Unterpositionen bleibt eine Position.' using errcode = 'P0001';
    end if;
    new.einzelpreis_cents := 0;
  end if;
  return new;
end $$;
create trigger angebot_positionen_ordnen before insert or update on public.angebot_positionen
  for each row execute function intern.angebot_position_ordnen();

create function intern.angebot_position_vererben()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.eltern_id is not null then
    update public.angebot_positionen set einzelpreis_cents = 0 where id = new.eltern_id and einzelpreis_cents <> 0;
  elsif tg_op = 'UPDATE' and (new.optional is distinct from old.optional or new.alternativ is distinct from old.alternativ) then
    update public.angebot_positionen set optional = new.optional, alternativ = new.alternativ
      where eltern_id = new.id and (optional is distinct from new.optional or alternativ is distinct from new.alternativ);
  end if;
  return null;
end $$;
create trigger angebot_positionen_vererben after insert or update on public.angebot_positionen
  for each row execute function intern.angebot_position_vererben();

-- ---------------------------------------------------------------------------
-- Angebote: Rabatt auf den Beleg und Papierkorb
-- Der Rabatt wird je Steuersatz von der Nettosumme abgezogen, die
-- Umsatzsteuer rechnet auf den Rest. netto_cents ist der Betrag nach Rabatt.
-- Der Papierkorb ist die Spalte archiviert_am: Listen und Kennzahlen blenden
-- solche Angebote schon aus, wiederherstellen heißt die Spalte leeren.
-- ---------------------------------------------------------------------------
alter table public.angebote
  add column rabatt_prozent numeric(5, 2) not null default 0 check (rabatt_prozent between 0 and 100),
  add column rabatt_cents bigint not null default 0;

create function intern.angebot_summen_berechnen(p_angebot_id uuid)
returns void language sql set search_path = ''
as $$
  update public.angebote a set
    netto_cents = s.netto,
    rabatt_cents = s.rabatt,
    ust_cents = s.ust,
    brutto_cents = s.netto + s.ust
  from (
    select coalesce(sum(netto - rabatt), 0)::bigint as netto,
           coalesce(sum(rabatt), 0)::bigint as rabatt,
           coalesce(sum(round((netto - rabatt) * ust_satz / 100)), 0)::bigint as ust
    from (
      select p.ust_satz, sum(p.gesamt_cents) as netto,
             round(sum(p.gesamt_cents) * (select an.rabatt_prozent from public.angebote an where an.id = p_angebot_id) / 100) as rabatt
      from public.angebot_positionen p
      where p.angebot_id = p_angebot_id and p.art = 'position' and not p.optional
      group by p.ust_satz
    ) je_satz
  ) s
  where a.id = p_angebot_id
$$;

create or replace function intern.angebot_summen_aktualisieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform intern.angebot_summen_berechnen(coalesce(new.angebot_id, old.angebot_id));
  return null;
end $$;

create function intern.angebot_rabatt_wirken()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform intern.angebot_summen_berechnen(new.id);
  return null;
end $$;
create trigger angebote_rabatt after update of rabatt_prozent on public.angebote
  for each row when (new.rabatt_prozent is distinct from old.rabatt_prozent)
  execute function intern.angebot_rabatt_wirken();

create or replace function intern.angebot_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.aktualisiert_am := now();
  if current_user in ('authenticated', 'anon') then
    if new.archiviert_am is not null and old.archiviert_am is null and old.status = 'angenommen' then
      raise exception 'Ein angenommenes Angebot gehört zum Auftrag und bleibt, wo es ist.' using errcode = 'P0001';
    end if;
    if old.status in ('angenommen', 'abgelehnt')
       and (to_jsonb(new) - array['archiviert_am', 'aktualisiert_am', 'auftrag_id'])
           is distinct from
           (to_jsonb(old) - array['archiviert_am', 'aktualisiert_am', 'auftrag_id']) then
      raise exception 'Ein entschiedenes Angebot lässt sich nicht mehr ändern. Lege eine Kopie an.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Im Papierkorb gilt kein Kundenlink mehr.
create function intern.angebot_papierkorb()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.portal_links set widerrufen_am = now() where angebot_id = new.id and widerrufen_am is null;
  return null;
end $$;
create trigger angebote_papierkorb after update of archiviert_am on public.angebote
  for each row when (new.archiviert_am is not null and old.archiviert_am is null)
  execute function intern.angebot_papierkorb();

create or replace function intern.angebot_annehmen(p_angebot_id uuid, p_name text, p_bild text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_a public.angebote;
  v_auftrag uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id for update;
  if not found then
    raise exception 'Angebot nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_a.status = 'angenommen' then
    return v_a.auftrag_id;
  end if;
  if v_a.archiviert_am is not null then
    raise exception 'Dieses Angebot liegt im Papierkorb.' using errcode = 'P0001';
  end if;
  if v_a.status not in ('entwurf', 'versendet') then
    raise exception 'Dieses Angebot kann nicht mehr angenommen werden.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.angebot_positionen where angebot_id = p_angebot_id and art = 'position' and not optional) then
    raise exception 'Das Angebot hat keine Positionen.' using errcode = 'P0001';
  end if;

  v_auftrag := v_a.auftrag_id;
  if v_auftrag is null then
    insert into public.auftraege (betrieb_id, kunde_id, objekt_id, anfrage_id, titel)
    values (v_a.betrieb_id, v_a.kunde_id, v_a.objekt_id, v_a.anfrage_id, v_a.titel)
    returning id into v_auftrag;
  end if;

  update public.angebote set
    status = 'angenommen',
    angenommen_am = now(),
    versendet_am = coalesce(versendet_am, now()),
    unterschrift_name = nullif(trim(coalesce(p_name, '')), ''),
    unterschrift_bild = p_bild,
    auftrag_id = v_auftrag
  where id = p_angebot_id;

  if v_a.anfrage_id is not null then
    update public.anfragen set status = 'gewonnen' where id = v_a.anfrage_id and status <> 'gewonnen';
  end if;
  return v_auftrag;
end $$;

-- ---------------------------------------------------------------------------
-- Kopie und Vorlagen
-- ---------------------------------------------------------------------------
create function intern.angebot_positionen_kopieren(p_von uuid, p_nach uuid)
returns void language plpgsql set search_path = ''
as $$
declare
  v_map jsonb;
begin
  select coalesce(jsonb_object_agg(p.id::text, gen_random_uuid()), '{}'::jsonb) into v_map
    from public.angebot_positionen p where p.angebot_id = p_von;
  -- Erst die Positionen, dann ihre Unterpositionen: Die Prüfung der
  -- Unterposition schaut auf die Zeile darüber.
  for i in 0..1 loop
    insert into public.angebot_positionen (
      id, betrieb_id, angebot_id, eltern_id, sortierung, art, kurztext, langtext, menge, einheit, einzelpreis_cents,
      rabatt_prozent, ust_satz, leistungsart, optional, alternativ, ek_cents, aufschlag_prozent, minuten, katalog_id)
    select (v_map ->> p.id::text)::uuid, p.betrieb_id, p_nach, (v_map ->> p.eltern_id::text)::uuid, p.sortierung, p.art,
           p.kurztext, p.langtext, p.menge, p.einheit, p.einzelpreis_cents, p.rabatt_prozent, p.ust_satz, p.leistungsart,
           p.optional, p.alternativ, p.ek_cents, p.aufschlag_prozent, p.minuten, p.katalog_id
    from public.angebot_positionen p
    where p.angebot_id = p_von and (p.eltern_id is not null) = (i = 1)
    order by p.sortierung, p.id;
  end loop;
end $$;

-- Kopie als neuer Entwurf mit eigener Nummer.
create function public.angebot_kopieren(p_angebot_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.angebote;
  v_id uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id;
  perform intern.buero_pruefen(v_a.betrieb_id);
  insert into public.angebote (betrieb_id, typ, kunde_id, objekt_id, anfrage_id, auftrag_id, titel, vortext, nachtext, rabatt_prozent)
  values (v_a.betrieb_id, v_a.typ, v_a.kunde_id, v_a.objekt_id, v_a.anfrage_id,
          case when v_a.typ = 'nachtrag' then v_a.auftrag_id end, v_a.titel, v_a.vortext, v_a.nachtext, v_a.rabatt_prozent)
  returning id into v_id;
  perform intern.angebot_positionen_kopieren(p_angebot_id, v_id);
  return v_id;
end $$;

create table public.angebot_vorlagen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bezeichnung text not null check (length(trim(bezeichnung)) between 1 and 120),
  beschreibung text check (length(beschreibung) <= 1000),
  titel text not null check (length(trim(titel)) > 0),
  vortext text,
  nachtext text,
  rabatt_prozent numeric(5, 2) not null default 0 check (rabatt_prozent between 0 and 100),
  positionen jsonb not null default '[]'
    check (jsonb_typeof(positionen) = 'array' and jsonb_array_length(positionen) <= 500 and length(positionen::text) <= 1000000),
  netto_cents bigint not null default 0,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index angebot_vorlagen_betrieb_idx on public.angebot_vorlagen (betrieb_id, bezeichnung);
create trigger angebot_vorlagen_aktualisiert before update on public.angebot_vorlagen
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('angebot_vorlagen', 'buero', 'buero');

create function public.angebot_vorlage_speichern(p_angebot_id uuid, p_bezeichnung text, p_beschreibung text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.angebote;
  v_id uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id;
  perform intern.buero_pruefen(v_a.betrieb_id);
  if nullif(trim(coalesce(p_bezeichnung, '')), '') is null then
    raise exception 'Die Vorlage braucht einen Namen.' using errcode = 'P0001';
  end if;
  insert into public.angebot_vorlagen (betrieb_id, bezeichnung, beschreibung, titel, vortext, nachtext, rabatt_prozent, netto_cents, positionen)
  values (v_a.betrieb_id, trim(p_bezeichnung), nullif(trim(coalesce(p_beschreibung, '')), ''), v_a.titel, v_a.vortext, v_a.nachtext,
          v_a.rabatt_prozent, v_a.netto_cents,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', p.id, 'eltern_id', p.eltern_id, 'sortierung', p.sortierung, 'art', p.art, 'kurztext', p.kurztext,
              'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit, 'einzelpreis_cents', p.einzelpreis_cents,
              'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz, 'leistungsart', p.leistungsart,
              'optional', p.optional, 'alternativ', p.alternativ, 'ek_cents', p.ek_cents,
              'aufschlag_prozent', p.aufschlag_prozent, 'minuten', p.minuten, 'katalog_id', p.katalog_id)
              order by p.sortierung, p.id)
            from public.angebot_positionen p where p.angebot_id = p_angebot_id), '[]'::jsonb))
  returning id into v_id;
  return v_id;
end $$;

create function public.angebot_aus_vorlage(
  p_vorlage_id uuid,
  p_kunde_id uuid,
  p_objekt_id uuid default null,
  p_anfrage_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_v public.angebot_vorlagen;
  v_id uuid;
  v_map jsonb;
begin
  select * into v_v from public.angebot_vorlagen where id = p_vorlage_id;
  perform intern.buero_pruefen(v_v.betrieb_id);
  if not exists (select 1 from public.kunden where id = p_kunde_id and betrieb_id = v_v.betrieb_id) then
    raise exception 'Kunde nicht gefunden.' using errcode = 'P0002';
  end if;
  insert into public.angebote (betrieb_id, kunde_id, objekt_id, anfrage_id, titel, vortext, nachtext, rabatt_prozent)
  values (v_v.betrieb_id, p_kunde_id, p_objekt_id, p_anfrage_id, v_v.titel, v_v.vortext, v_v.nachtext, v_v.rabatt_prozent)
  returning id into v_id;

  select coalesce(jsonb_object_agg(x.id, gen_random_uuid()), '{}'::jsonb) into v_map
    from jsonb_to_recordset(v_v.positionen) as x(id text) where x.id is not null;
  for i in 0..1 loop
    insert into public.angebot_positionen (
      id, betrieb_id, angebot_id, eltern_id, sortierung, art, kurztext, langtext, menge, einheit, einzelpreis_cents,
      rabatt_prozent, ust_satz, leistungsart, optional, alternativ, ek_cents, aufschlag_prozent, minuten, katalog_id)
    select coalesce((v_map ->> x.id)::uuid, gen_random_uuid()), v_v.betrieb_id, v_id, (v_map ->> x.eltern_id)::uuid,
           coalesce(x.sortierung, 0), coalesce(x.art, 'position'), coalesce(x.kurztext, ''), x.langtext,
           coalesce(x.menge, 1), coalesce(x.einheit, 'Stk'), coalesce(x.einzelpreis_cents, 0),
           coalesce(x.rabatt_prozent, 0), coalesce(x.ust_satz, 19), coalesce(x.leistungsart, 'lohn'),
           coalesce(x.optional, false), coalesce(x.alternativ, false) and coalesce(x.optional, false),
           x.ek_cents, x.aufschlag_prozent, x.minuten,
           (select k.id from public.katalog k where k.id = x.katalog_id and k.betrieb_id = v_v.betrieb_id)
    from jsonb_to_recordset(v_v.positionen) as x(
      id text, eltern_id text, sortierung int, art public.position_art, kurztext text, langtext text, menge numeric,
      einheit text, einzelpreis_cents bigint, rabatt_prozent numeric, ust_satz numeric, leistungsart public.leistungsart,
      optional boolean, alternativ boolean, ek_cents bigint, aufschlag_prozent numeric, minuten numeric, katalog_id uuid)
    where (x.eltern_id is not null and v_map ? x.eltern_id) = (i = 1)
    order by x.sortierung;
  end loop;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Textbausteine und Katalog-Sets
-- ---------------------------------------------------------------------------
create table public.textbausteine (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null check (art in ('vortext', 'nachtext', 'position', 'hinweis')),
  beleg text not null default 'alle' check (beleg in ('alle', 'angebot', 'rechnung')),
  titel text not null check (length(trim(titel)) between 1 and 120),
  text text not null check (length(text) between 1 and 8000),
  sortierung int not null default 0,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);
create index textbausteine_betrieb_idx on public.textbausteine (betrieb_id, art, sortierung);
create trigger textbausteine_aktualisiert before update on public.textbausteine
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('textbausteine', 'buero', 'buero');

create table public.katalog_sets (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bezeichnung text not null check (length(trim(bezeichnung)) between 1 and 160),
  beschreibung text check (length(beschreibung) <= 2000),
  kategorie text,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index katalog_sets_betrieb_idx on public.katalog_sets (betrieb_id, bezeichnung);
create trigger katalog_sets_aktualisiert before update on public.katalog_sets
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('katalog_sets', 'buero', 'buero');

create table public.katalog_set_positionen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  set_id uuid not null,
  katalog_id uuid not null,
  menge numeric(12, 3) not null default 1 check (menge > 0),
  sortierung int not null default 0,
  foreign key (set_id, betrieb_id) references public.katalog_sets (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete cascade
);
create index katalog_set_positionen_set_idx on public.katalog_set_positionen (set_id, sortierung);
call intern.rls_standard('katalog_set_positionen', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Rechnungen: neue Felder
--   bezug_rechnung_id   die Rechnung, zu der eine Gutschrift gehört
--   skonto_*            Abzug bei Zahlung in der Frist
--   einbehalt_*         Sicherheitseinbehalt: wird beim Festschreiben vom
--                       Zahlbetrag abgezogen und für sich geführt
--   lohnanteil_zeigen   Ausweis der Arbeitskosten nach § 35a EStG
-- ---------------------------------------------------------------------------
alter table public.rechnungen
  add column bezug_rechnung_id uuid,
  add column skonto_prozent numeric(4, 2) check (skonto_prozent between 0 and 20),
  add column skonto_tage int check (skonto_tage between 0 and 60),
  add column skonto_bis date,
  add column einbehalt_prozent numeric(4, 2) not null default 0 check (einbehalt_prozent between 0 and 20),
  add column einbehalt_cents bigint not null default 0 check (einbehalt_cents >= 0),
  add column einbehalt_faellig_am date,
  add column einbehalt_bezahlt_cents bigint not null default 0,
  add column lohnanteil_zeigen boolean,
  add foreign key (bezug_rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete restrict;
create index rechnungen_bezug_idx on public.rechnungen (bezug_rechnung_id) where bezug_rechnung_id is not null;

alter table public.rechnungen
  alter column forderung_cents set expression as (brutto_cents - abschlaege_netto_cents - abschlaege_ust_cents - einbehalt_cents);

alter table public.rechnung_positionen
  add constraint rechnung_positionen_id_betrieb_key unique (id, betrieb_id);
alter table public.rechnung_positionen
  add column eltern_id uuid,
  add column angebot_position_id uuid,
  add constraint rechnung_positionen_eltern_check check (eltern_id is null or (eltern_id <> id and art <> 'titel')),
  add foreign key (eltern_id, betrieb_id) references public.rechnung_positionen (id, betrieb_id) on delete cascade,
  add foreign key (angebot_position_id, betrieb_id) references public.angebot_positionen (id, betrieb_id)
    on delete set null (angebot_position_id);
create index rechnung_positionen_eltern_idx on public.rechnung_positionen (eltern_id) where eltern_id is not null;
create index rechnung_positionen_angebot_position_idx on public.rechnung_positionen (angebot_position_id)
  where angebot_position_id is not null;

create function intern.rechnung_position_ordnen()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_e public.rechnung_positionen;
begin
  if new.eltern_id is not null then
    select * into v_e from public.rechnung_positionen where id = new.eltern_id;
    if v_e.id is null or v_e.rechnung_id <> new.rechnung_id or v_e.art <> 'position' or v_e.eltern_id is not null
       or exists (select 1 from public.rechnung_positionen where eltern_id = new.id) then
      raise exception 'Unterpositionen hängen an einer Position desselben Belegs, eine Ebene tief.' using errcode = 'P0001';
    end if;
  elsif tg_op = 'UPDATE' and exists (select 1 from public.rechnung_positionen where eltern_id = new.id) then
    if new.art <> 'position' then
      raise exception 'Eine Position mit Unterpositionen bleibt eine Position.' using errcode = 'P0001';
    end if;
    new.einzelpreis_cents := 0;
  end if;
  return new;
end $$;
create trigger rechnung_positionen_ordnen before insert or update on public.rechnung_positionen
  for each row execute function intern.rechnung_position_ordnen();

create function intern.rechnung_position_vererben()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.eltern_id is not null then
    update public.rechnung_positionen set einzelpreis_cents = 0 where id = new.eltern_id and einzelpreis_cents <> 0;
  end if;
  return null;
end $$;
create trigger rechnung_positionen_vererben after insert or update on public.rechnung_positionen
  for each row execute function intern.rechnung_position_vererben();

create function intern.rechnung_positionen_kopieren(p_von uuid, p_nach uuid, p_faktor int)
returns void language plpgsql set search_path = ''
as $$
declare
  v_map jsonb;
begin
  select coalesce(jsonb_object_agg(p.id::text, gen_random_uuid()), '{}'::jsonb) into v_map
    from public.rechnung_positionen p where p.rechnung_id = p_von;
  for i in 0..1 loop
    insert into public.rechnung_positionen (
      id, betrieb_id, rechnung_id, eltern_id, sortierung, art, kurztext, langtext, menge, einheit,
      einzelpreis_cents, rabatt_prozent, ust_satz, leistungsart, katalog_id)
    select (v_map ->> p.id::text)::uuid, p.betrieb_id, p_nach, (v_map ->> p.eltern_id::text)::uuid, p.sortierung, p.art,
           p.kurztext, p.langtext, p.menge * p_faktor, p.einheit, p.einzelpreis_cents, p.rabatt_prozent, p.ust_satz,
           p.leistungsart, p.katalog_id
    from public.rechnung_positionen p
    where p.rechnung_id = p_von and (p.eltern_id is not null) = (i = 1)
    order by p.sortierung, p.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Schutz der Rechnung: wie bisher, dazu die neuen Felder
-- ---------------------------------------------------------------------------
create or replace function intern.rechnung_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
  v_frei text[] := array['aktualisiert_am'];
begin
  if tg_op = 'INSERT' then
    if v_api then
      new.status := 'entwurf';
      new.nummer := null;
      new.festgeschrieben_am := null;
      new.absender := null;
      new.empfaenger := null;
      new.bezahlt_cents := 0;
      new.abschlaege_netto_cents := 0;
      new.abschlaege_ust_cents := 0;
      new.mahnstufe := 0;
      new.letzte_mahnung_am := null;
      new.storno_von_id := null;
      new.bezug_rechnung_id := null;
      new.skonto_bis := null;
      new.einbehalt_cents := 0;
      new.einbehalt_bezahlt_cents := 0;
      if new.typ = 'storno' then
        raise exception 'Stornorechnungen entstehen über die Storno-Funktion.' using errcode = 'P0001';
      end if;
      if new.typ = 'gutschrift' then
        raise exception 'Gutschriften entstehen an der Rechnung, zu der sie gehören.' using errcode = 'P0001';
      end if;
    end if;
    if new.zahlungsziel_tage is null then
      select coalesce(k.zahlungsziel_tage, b.zahlungsziel_tage) into new.zahlungsziel_tage
        from public.betriebe b left join public.kunden k on k.id = new.kunde_id
        where b.id = new.betrieb_id;
    end if;
    if new.vortext is null or new.nachtext is null then
      select coalesce(new.vortext, b.rechnung_vortext), coalesce(new.nachtext, b.rechnung_nachtext)
        into new.vortext, new.nachtext
        from public.betriebe b where b.id = new.betrieb_id;
    end if;
    if new.typ in ('storno', 'gutschrift') then
      new.skonto_prozent := 0;
      new.skonto_tage := 0;
      new.lohnanteil_zeigen := false;
    elsif new.skonto_prozent is null or new.skonto_tage is null then
      select coalesce(new.skonto_prozent, b.skonto_prozent), coalesce(new.skonto_tage, b.skonto_tage)
        into new.skonto_prozent, new.skonto_tage
        from public.betriebe b where b.id = new.betrieb_id;
    end if;
    if new.lohnanteil_zeigen is null then
      select k.art = 'privat' and new.typ <> 'abschlag' into new.lohnanteil_zeigen
        from public.kunden k where k.id = new.kunde_id;
    end if;
    new.erstellt_von := coalesce(new.erstellt_von, public.aktueller_mitarbeiter_id());
    return new;
  end if;

  if tg_op = 'DELETE' then
    if v_api and old.festgeschrieben_am is not null then
      raise exception 'Festgeschriebene Rechnungen lassen sich nicht löschen. Nutze den Storno.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  new.aktualisiert_am := now();
  if not v_api then
    return new;
  end if;
  if old.festgeschrieben_am is not null then
    if (to_jsonb(new) - v_frei) is distinct from (to_jsonb(old) - v_frei) then
      raise exception 'Festgeschriebene Rechnungen sind unveränderlich. Nutze den Storno.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- Entwurf: Felder, die nur die Fachfunktionen setzen, bleiben stehen.
  if new.status <> 'entwurf' or new.nummer is not null or new.festgeschrieben_am is not null
     or new.bezahlt_cents <> 0 or new.typ = 'storno' or new.storno_von_id is not null
     or new.abschlaege_netto_cents <> 0 or new.abschlaege_ust_cents <> 0 or new.mahnstufe <> 0
     or new.einbehalt_cents <> 0 or new.einbehalt_bezahlt_cents <> 0 or new.skonto_bis is not null then
    raise exception 'Nummer, Status und Zahlstand setzt Polier beim Festschreiben.' using errcode = 'P0001';
  end if;
  if new.bezug_rechnung_id is distinct from old.bezug_rechnung_id
     or (new.typ is distinct from old.typ and 'gutschrift' in (new.typ, old.typ)) then
    raise exception 'Gutschriften entstehen an der Rechnung, zu der sie gehören.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Zahlungen: Skonto, Einbehalt, Verrechnung mit einer Gutschrift
-- ---------------------------------------------------------------------------
alter table public.zahlungen drop constraint zahlungen_art_check;
alter table public.zahlungen
  add constraint zahlungen_art_check check (art in (
    'ueberweisung', 'bar', 'karte', 'lastschrift', 'online', 'sonstiges', 'skonto', 'einbehalt', 'verrechnung')),
  add column verrechnung_id uuid;
create index zahlungen_verrechnung_idx on public.zahlungen (verrechnung_id) where verrechnung_id is not null;

-- Bewusst kein SECURITY DEFINER: current_user ist die API-Rolle.
create or replace function intern.zahlung_pruefen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_summe bigint;
begin
  select * into v_r from public.rechnungen where id = new.rechnung_id;
  if v_r.id is null or v_r.status in ('entwurf', 'storniert') then
    raise exception 'Zahlungen lassen sich nur auf offene, festgeschriebene Rechnungen buchen.' using errcode = 'P0001';
  end if;
  if current_user in ('authenticated', 'anon')
     and (new.art = 'verrechnung' or new.verrechnung_id is not null
          or (tg_op = 'UPDATE' and (old.art = 'verrechnung' or old.verrechnung_id is not null))) then
    raise exception 'Verrechnungen bucht Polier an der Gutschrift.' using errcode = 'P0001';
  end if;
  if new.art = 'skonto' then
    if coalesce(v_r.skonto_prozent, 0) <= 0 then
      raise exception 'Auf dieser Rechnung ist kein Skonto vereinbart.' using errcode = 'P0001';
    end if;
    select coalesce(sum(betrag_cents), 0) into v_summe from public.zahlungen
      where rechnung_id = new.rechnung_id and art = 'skonto' and id <> new.id;
    if new.betrag_cents <= 0 or v_summe + new.betrag_cents > round(v_r.forderung_cents * v_r.skonto_prozent / 100) then
      raise exception 'Der Skontoabzug ist höher als vereinbart.' using errcode = 'P0001';
    end if;
  elsif new.art = 'einbehalt' then
    select coalesce(sum(betrag_cents), 0) into v_summe from public.zahlungen
      where rechnung_id = new.rechnung_id and art = 'einbehalt' and id <> new.id;
    if v_r.einbehalt_cents <= 0 then
      raise exception 'Auf dieser Rechnung gibt es keinen Einbehalt.' using errcode = 'P0001';
    end if;
    if new.betrag_cents <= 0 or v_summe + new.betrag_cents > v_r.einbehalt_cents then
      raise exception 'Der Betrag ist höher als der offene Einbehalt.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger zahlungen_pruefen on public.zahlungen;
create trigger zahlungen_pruefen before insert or update on public.zahlungen
  for each row execute function intern.zahlung_pruefen();

-- Zahlstand: Der Einbehalt wird für sich geführt. Eine Gutschrift hat eine
-- Forderung im Minus und ist ausgeglichen, wenn so viel zurückgeflossen ist.
create or replace function intern.zahlstand_aktualisieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  foreach v_id in array (
    select array_agg(distinct x) from unnest(array[
      case when tg_op <> 'DELETE' then new.rechnung_id end,
      case when tg_op <> 'INSERT' then old.rechnung_id end]) x where x is not null)
  loop
    update public.rechnungen r set
      bezahlt_cents = z.summe,
      einbehalt_bezahlt_cents = z.einbehalt,
      status = case
        when r.status = 'storniert' then r.status
        when r.forderung_cents < 0 then
          case when z.summe <= r.forderung_cents then 'bezahlt'::public.rechnung_status
               when z.summe < 0 then 'teilbezahlt'::public.rechnung_status
               else 'offen'::public.rechnung_status end
        when z.summe >= r.forderung_cents then 'bezahlt'::public.rechnung_status
        when z.summe > 0 then 'teilbezahlt'::public.rechnung_status
        else 'offen'::public.rechnung_status
      end
    from (
      select coalesce(sum(betrag_cents) filter (where art <> 'einbehalt'), 0)::bigint as summe,
             coalesce(sum(betrag_cents) filter (where art = 'einbehalt'), 0)::bigint as einbehalt
      from public.zahlungen where rechnung_id = v_id
    ) z
    where r.id = v_id and r.festgeschrieben_am is not null;
  end loop;
  return null;
end $$;

-- Die beiden Buchungen einer Verrechnung gehören zusammen: Fällt eine weg,
-- fällt die andere mit.
create function intern.verrechnung_aufloesen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.zahlungen where verrechnung_id = old.verrechnung_id;
  return null;
end $$;
create trigger zahlungen_verrechnung after delete on public.zahlungen
  for each row when (old.verrechnung_id is not null)
  execute function intern.verrechnung_aufloesen();

-- ---------------------------------------------------------------------------
-- Rechnungsentwurf aus einem Auftrag
--   rechnung / schluss  alles, was noch nicht in einer Teilrechnung steht
--   teil                dasselbe als Teilrechnung: Mengen auf das kürzen, was
--                       fertig ist. Die nächste Rechnung bringt den Rest.
--   abschlag            eine Position über p_abschlag_prozent der Auftragssumme
-- ---------------------------------------------------------------------------
create or replace function public.rechnung_aus_auftrag(
  p_auftrag_id uuid,
  p_typ public.rechnung_typ default 'rechnung',
  p_abschlag_prozent numeric default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_au public.auftraege;
  v_id uuid;
  v_netto bigint;
  v_ust numeric(4, 2);
  v_nr int;
  v_mehrere boolean;
  v_erste boolean;
  v_sort int := 0;
  v_start int;
  v_vorhanden int := 0;
  v_zeilen int := 0;
  v_map jsonb := '{}'::jsonb;
  v_neu uuid;
  v_titel text;
  v_kopf text;
  v_menge numeric;
  a record;
  p record;
  s record;
begin
  select * into v_au from public.auftraege where id = p_auftrag_id;
  perform intern.buero_pruefen(v_au.betrieb_id);
  if p_typ = 'storno' then
    raise exception 'Stornorechnungen entstehen über die Storno-Funktion.' using errcode = 'P0001';
  end if;
  if p_typ = 'gutschrift' then
    raise exception 'Gutschriften entstehen an der Rechnung, zu der sie gehören.' using errcode = 'P0001';
  end if;

  select coalesce(sum(netto_cents), 0) into v_netto
    from public.angebote where auftrag_id = p_auftrag_id and status = 'angenommen';

  if p_typ = 'abschlag' then
    if p_abschlag_prozent is null or p_abschlag_prozent <= 0 or p_abschlag_prozent > 100 then
      raise exception 'Der Abschlag braucht einen Prozentsatz zwischen 0 und 100.' using errcode = 'P0001';
    end if;
    if v_netto <= 0 then
      raise exception 'Der Auftrag hat keine Auftragssumme. Ein Abschlag braucht ein angenommenes Angebot.' using errcode = 'P0001';
    end if;
    select count(*) + 1 into v_nr from public.rechnungen
      where auftrag_id = p_auftrag_id and typ = 'abschlag' and status <> 'storniert';
    -- Steuersatz mit dem größten Anteil an der Auftragssumme
    select ap.ust_satz into v_ust
      from public.angebot_positionen ap
      join public.angebote an on an.id = ap.angebot_id
      where an.auftrag_id = p_auftrag_id and an.status = 'angenommen' and ap.art = 'position' and not ap.optional
      group by ap.ust_satz order by sum(ap.gesamt_cents) desc limit 1;

    insert into public.rechnungen (betrieb_id, typ, kunde_id, auftrag_id, titel)
    values (v_au.betrieb_id, 'abschlag', v_au.kunde_id, p_auftrag_id, v_nr || '. Abschlagsrechnung')
    returning id into v_id;
    insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, kurztext, langtext, menge, einheit, einzelpreis_cents, ust_satz, leistungsart)
    values (v_au.betrieb_id, v_id, 1,
      v_nr || '. Abschlag zu Auftrag ' || v_au.nummer,
      intern.prozent(p_abschlag_prozent) || ' % der Auftragssumme von ' ||
        intern.euro(v_netto) || ' € netto · ' || v_au.titel,
      1, 'psch', round(v_netto * p_abschlag_prozent / 100)::bigint, coalesce(v_ust, 19), 'sonstiges');
    return v_id;
  end if;

  select count(*) + 1 into v_nr from public.rechnungen
    where auftrag_id = p_auftrag_id and typ = 'teil' and status <> 'storniert';
  -- Texte kommen nur in die erste Rechnung zum Auftrag.
  select not exists (
    select 1 from public.rechnungen
    where auftrag_id = p_auftrag_id and typ in ('teil', 'rechnung', 'schluss')
      and festgeschrieben_am is not null and status <> 'storniert') into v_erste;

  insert into public.rechnungen (betrieb_id, typ, kunde_id, auftrag_id, titel, leistung_bis, einbehalt_prozent, einbehalt_faellig_am)
  values (v_au.betrieb_id, p_typ, v_au.kunde_id, p_auftrag_id,
          case p_typ when 'schluss' then 'Schlussrechnung' when 'teil' then v_nr || '. Teilrechnung' else 'Rechnung' end,
          case when p_typ = 'teil' then null else coalesce(v_au.abgeschlossen_am, v_au.abnahme_am) end,
          case when p_typ = 'teil' then 0 else v_au.einbehalt_prozent end,
          case when p_typ <> 'teil' and v_au.einbehalt_prozent > 0 then v_au.gewaehrleistung_ende end)
  returning id into v_id;

  select count(*) > 1 into v_mehrere from public.angebote where auftrag_id = p_auftrag_id and status = 'angenommen';
  for a in
    select id, nummer, titel, typ, rabatt_prozent from public.angebote
    where auftrag_id = p_auftrag_id and status = 'angenommen'
    order by (typ = 'nachtrag'), angenommen_am, nummer
  loop
    v_start := v_sort;
    v_titel := null;
    -- Bei mehreren Angeboten bekommt jedes seine Überschrift, sobald die
    -- erste Zeile daraus in die Rechnung kommt.
    v_kopf := case when v_mehrere
      then case a.typ when 'nachtrag' then 'Nachtrag ' else 'Angebot ' end || a.nummer || ' · ' || a.titel end;
    for p in
      with basis as (
        select ap.*,
               ap.menge - coalesce((
                 select sum(rp.menge) from public.rechnung_positionen rp
                 join public.rechnungen r on r.id = rp.rechnung_id
                 where rp.angebot_position_id = ap.id and r.typ in ('teil', 'rechnung', 'schluss')
                   and r.festgeschrieben_am is not null and r.status <> 'storniert'), 0) as rest
        from public.angebot_positionen ap
        where ap.angebot_id = a.id and not ap.optional
      )
      select b.*,
             exists (select 1 from basis k where k.eltern_id = b.id) as hat_kinder,
             exists (select 1 from basis k where k.eltern_id = b.id and k.art = 'position'
                       and ((k.menge > 0 and k.rest > 0) or (k.menge < 0 and k.rest < 0))) as kinder_offen
      from basis b
      order by coalesce((select e.sortierung from basis e where e.id = b.eltern_id), b.sortierung),
               (b.eltern_id is not null), b.sortierung, b.id
    loop
      if p.art = 'position' then
        v_vorhanden := v_vorhanden + 1;
      end if;
      if p.art = 'titel' then
        -- Ein Titel kommt erst mit, wenn darunter etwas abzurechnen ist.
        v_titel := p.kurztext;
        continue;
      end if;
      if p.eltern_id is not null and not (v_map ? p.eltern_id::text) then
        continue;
      end if;
      if p.art = 'text' then
        continue when not v_erste and p.eltern_id is null;
        v_menge := p.menge;
      elsif p.hat_kinder then
        continue when not p.kinder_offen;
        v_menge := p.menge;
      elsif (p.menge > 0 and p.rest > 0) or (p.menge < 0 and p.rest < 0) or (p.menge = 0 and v_erste) then
        v_menge := p.rest;
      else
        continue;
      end if;

      if v_kopf is not null then
        v_sort := v_sort + 1;
        insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, art, kurztext)
        values (v_au.betrieb_id, v_id, v_sort, 'titel', v_kopf);
        v_kopf := null;
      end if;
      if v_titel is not null then
        v_sort := v_sort + 1;
        insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, art, kurztext)
        values (v_au.betrieb_id, v_id, v_sort, 'titel', v_titel);
        v_titel := null;
      end if;
      v_sort := v_sort + 1;
      v_neu := gen_random_uuid();
      insert into public.rechnung_positionen (id, betrieb_id, rechnung_id, eltern_id, sortierung, art, kurztext, langtext, menge, einheit,
                                             einzelpreis_cents, rabatt_prozent, ust_satz, leistungsart, katalog_id, angebot_position_id)
      values (v_neu, v_au.betrieb_id, v_id, (v_map ->> p.eltern_id::text)::uuid, v_sort, p.art, p.kurztext, p.langtext, v_menge, p.einheit,
              p.einzelpreis_cents, p.rabatt_prozent, p.ust_satz, p.leistungsart, p.katalog_id,
              case when p.art = 'position' then p.id end);
      v_map := v_map || jsonb_build_object(p.id::text, v_neu);
      if p.art = 'position' then
        v_zeilen := v_zeilen + 1;
      end if;
    end loop;

    -- Der Rabatt des Angebots als eigene Zeile je Steuersatz.
    if a.rabatt_prozent > 0 then
      for s in
        select rp.ust_satz, round(sum(rp.gesamt_cents) * a.rabatt_prozent / 100)::bigint as nachlass
        from public.rechnung_positionen rp
        where rp.rechnung_id = v_id and rp.sortierung > v_start and rp.art = 'position'
        group by rp.ust_satz
        having round(sum(rp.gesamt_cents) * a.rabatt_prozent / 100) <> 0
        order by rp.ust_satz desc
      loop
        v_sort := v_sort + 1;
        insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, kurztext, menge, einheit,
                                               einzelpreis_cents, ust_satz, leistungsart)
        values (v_au.betrieb_id, v_id, v_sort,
                'Nachlass ' || intern.prozent(a.rabatt_prozent) || ' %'
                  || case when v_mehrere then ' auf ' || case a.typ when 'nachtrag' then 'Nachtrag ' else 'Angebot ' end || a.nummer else '' end,
                -1, 'psch', s.nachlass, s.ust_satz, 'sonstiges');
      end loop;
    end if;
  end loop;

  if v_vorhanden > 0 and v_zeilen = 0 then
    raise exception 'Alle Positionen dieses Auftrags sind schon abgerechnet.' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Festschreiben: wie bisher, dazu Gutschrift, Skonto und Einbehalt
-- ---------------------------------------------------------------------------
create or replace function public.rechnung_festschreiben(p_rechnung_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_o public.rechnungen;
  v_b public.betriebe;
  v_k public.kunden;
  v_fehlt text[] := '{}';
  v_nummer text;
  v_abschlag_netto bigint := 0;
  v_abschlag_ust bigint := 0;
  v_gutgeschrieben bigint;
  v_einbehalt bigint := 0;
  v_einbehalt_faellig date;
  v_ziel int;
  v_skonto numeric(4, 2) := 0;
  v_skonto_tage int := 0;
begin
  select * into v_r from public.rechnungen where id = p_rechnung_id for update;
  perform intern.buero_pruefen(v_r.betrieb_id);
  if v_r.status <> 'entwurf' then
    raise exception 'Diese Rechnung ist bereits festgeschrieben.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.rechnung_positionen where rechnung_id = p_rechnung_id and art = 'position') then
    raise exception 'Die Rechnung hat keine Positionen.' using errcode = 'P0001';
  end if;

  select * into v_b from public.betriebe where id = v_r.betrieb_id;
  select * into v_k from public.kunden where id = v_r.kunde_id;

  if coalesce(trim(v_b.strasse), '') = '' or coalesce(trim(v_b.plz), '') = '' or coalesce(trim(v_b.ort), '') = '' then
    v_fehlt := array_append(v_fehlt, 'Anschrift des Betriebs');
  end if;
  if coalesce(trim(v_b.steuernummer), '') = '' and coalesce(trim(v_b.ust_id), '') = '' then
    v_fehlt := array_append(v_fehlt, 'Steuernummer oder USt-IdNr. des Betriebs');
  end if;
  if coalesce(trim(v_k.strasse), '') = '' or coalesce(trim(v_k.plz), '') = '' or coalesce(trim(v_k.ort), '') = '' then
    v_fehlt := array_append(v_fehlt, 'Anschrift des Kunden');
  end if;
  if array_length(v_fehlt, 1) > 0 then
    raise exception 'Es fehlen Pflichtangaben: %.', array_to_string(v_fehlt, ', ') using errcode = 'P0001';
  end if;

  if (v_b.kleinunternehmer or v_r.reverse_charge)
     and exists (select 1 from public.rechnung_positionen where rechnung_id = p_rechnung_id and art = 'position' and ust_satz <> 0) then
    raise exception 'Bei Kleinunternehmern (§ 19 UStG) und Steuerschuldumkehr (§ 13b UStG) müssen alle Positionen 0 %% Umsatzsteuer haben.' using errcode = 'P0001';
  end if;

  perform intern.rechnung_summen_berechnen(p_rechnung_id);
  select * into v_r from public.rechnungen where id = p_rechnung_id;
  v_ziel := coalesce(v_r.zahlungsziel_tage, v_b.zahlungsziel_tage);

  if v_r.typ = 'gutschrift' then
    select * into v_o from public.rechnungen where id = v_r.bezug_rechnung_id for update;
    if v_o.id is null or v_o.festgeschrieben_am is null or v_o.status = 'storniert' or v_o.typ in ('storno', 'gutschrift') then
      raise exception 'Die Rechnung zu dieser Gutschrift fehlt oder ist storniert.' using errcode = 'P0001';
    end if;
    if v_r.brutto_cents >= 0 then
      raise exception 'Eine Gutschrift braucht einen Betrag im Minus. Trag die Mengen mit Minuszeichen ein.' using errcode = 'P0001';
    end if;
    select coalesce(sum(brutto_cents), 0) into v_gutgeschrieben from public.rechnungen
      where bezug_rechnung_id = v_o.id and typ = 'gutschrift' and festgeschrieben_am is not null and status <> 'storniert';
    if -(v_gutgeschrieben + v_r.brutto_cents) > v_o.brutto_cents then
      raise exception 'Die Gutschrift ist höher als der Rest der Rechnung (% €).', intern.euro(v_o.brutto_cents + v_gutgeschrieben)
        using errcode = 'P0001';
    end if;
  else
    if v_r.typ = 'schluss' and v_r.auftrag_id is not null then
      select coalesce(sum(netto_cents), 0), coalesce(sum(ust_cents), 0)
        into v_abschlag_netto, v_abschlag_ust
        from public.rechnungen
        where auftrag_id = v_r.auftrag_id and typ = 'abschlag'
          and festgeschrieben_am is not null and status <> 'storniert';
    end if;
    if v_r.typ in ('rechnung', 'schluss', 'teil') and v_r.einbehalt_prozent > 0 then
      v_einbehalt := greatest(round((v_r.brutto_cents - v_abschlag_netto - v_abschlag_ust) * v_r.einbehalt_prozent / 100)::bigint, 0);
      if v_einbehalt > 0 then
        v_einbehalt_faellig := coalesce(v_r.einbehalt_faellig_am,
          (select au.gewaehrleistung_ende from public.auftraege au where au.id = v_r.auftrag_id));
      end if;
    end if;
    if coalesce(v_r.skonto_prozent, 0) > 0 and coalesce(v_r.skonto_tage, 0) > 0 then
      if v_r.skonto_tage > v_ziel then
        raise exception 'Die Skontofrist ist länger als das Zahlungsziel.' using errcode = 'P0001';
      end if;
      v_skonto := v_r.skonto_prozent;
      v_skonto_tage := v_r.skonto_tage;
    end if;
  end if;

  v_nummer := intern.naechste_nummer(v_r.betrieb_id, 'rechnung', v_r.datum);

  update public.rechnungen r set
    nummer = v_nummer,
    festgeschrieben_am = now(),
    faellig_am = case when r.typ = 'gutschrift' then null else r.datum + v_ziel end,
    zahlungsziel_tage = v_ziel,
    abschlaege_netto_cents = v_abschlag_netto,
    abschlaege_ust_cents = v_abschlag_ust,
    einbehalt_prozent = case when v_einbehalt > 0 then r.einbehalt_prozent else 0 end,
    einbehalt_cents = v_einbehalt,
    einbehalt_faellig_am = v_einbehalt_faellig,
    skonto_prozent = v_skonto,
    skonto_tage = v_skonto_tage,
    skonto_bis = case when v_skonto > 0 then r.datum + v_skonto_tage end,
    lohnanteil_zeigen = coalesce(r.lohnanteil_zeigen, false) and r.typ not in ('abschlag', 'gutschrift'),
    status = case
      when r.typ = 'gutschrift' then 'offen'
      when r.brutto_cents - v_abschlag_netto - v_abschlag_ust - v_einbehalt <= 0 then 'bezahlt'
      else 'offen' end::public.rechnung_status,
    leitweg_id = coalesce(r.leitweg_id, v_k.leitweg_id),
    absender = jsonb_build_object(
      'name', v_b.name, 'inhaber', v_b.inhaber, 'strasse', v_b.strasse, 'plz', v_b.plz, 'ort', v_b.ort, 'land', v_b.land,
      'telefon', v_b.telefon, 'email', v_b.email, 'website', v_b.website,
      'steuernummer', v_b.steuernummer, 'ust_id', v_b.ust_id, 'handelsregister', v_b.handelsregister,
      'bank_name', v_b.bank_name, 'iban', v_b.iban, 'bic', v_b.bic, 'kleinunternehmer', v_b.kleinunternehmer),
    empfaenger = jsonb_build_object(
      'nummer', v_k.nummer, 'art', v_k.art, 'name', v_k.anzeigename, 'firma', v_k.firma, 'anrede', v_k.anrede,
      'vorname', v_k.vorname, 'nachname', v_k.nachname,
      'strasse', v_k.strasse, 'plz', v_k.plz, 'ort', v_k.ort, 'land', v_k.land,
      'email', v_k.email, 'ust_id', v_k.ust_id)
  where r.id = p_rechnung_id;

  if v_r.auftrag_id is not null and v_r.typ in ('rechnung', 'schluss') then
    update public.auftraege set status = 'abgerechnet'
      where id = v_r.auftrag_id and status in ('geplant', 'in_arbeit', 'abgeschlossen');
  end if;
  return v_nummer;
end $$;

-- ---------------------------------------------------------------------------
-- Gutschrift: Entwurf zu einer festgeschriebenen Rechnung. Die Positionen
-- kommen mit Minus-Mengen mit, gekürzt wird auf das, was gutgeschrieben wird.
-- ---------------------------------------------------------------------------
create function public.gutschrift_erstellen(p_rechnung_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_id uuid;
begin
  select * into v_r from public.rechnungen where id = p_rechnung_id for update;
  perform intern.buero_pruefen(v_r.betrieb_id);
  if v_r.festgeschrieben_am is null then
    raise exception 'Einen Entwurf änderst du direkt. Gutschriften gibt es zu festgeschriebenen Rechnungen.' using errcode = 'P0001';
  end if;
  if v_r.status = 'storniert' or v_r.typ in ('storno', 'gutschrift') then
    raise exception 'Zu dieser Rechnung lässt sich keine Gutschrift schreiben.' using errcode = 'P0001';
  end if;
  select id into v_id from public.rechnungen
    where bezug_rechnung_id = p_rechnung_id and typ = 'gutschrift' and status = 'entwurf'
    order by erstellt_am limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.rechnungen (
    betrieb_id, typ, kunde_id, auftrag_id, bezug_rechnung_id, titel, leistung_von, leistung_bis, zahlungsziel_tage,
    vortext, nachtext, reverse_charge, bestellreferenz, leitweg_id)
  values (
    v_r.betrieb_id, 'gutschrift', v_r.kunde_id, v_r.auftrag_id, v_r.id, 'Gutschrift zu ' || v_r.nummer,
    v_r.leistung_von, v_r.leistung_bis, 0,
    'Zu unserer Rechnung ' || v_r.nummer || ' vom ' || to_char(v_r.datum, 'DD.MM.YYYY') || ' schreiben wir Ihnen gut:',
    '', v_r.reverse_charge, v_r.bestellreferenz, v_r.leitweg_id)
  returning id into v_id;
  perform intern.rechnung_positionen_kopieren(p_rechnung_id, v_id, -1);
  return v_id;
end $$;

-- Verrechnet das Guthaben einer Gutschrift mit dem offenen Rest ihrer Rechnung.
create function public.gutschrift_verrechnen(p_gutschrift_id uuid)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_g public.rechnungen;
  v_o public.rechnungen;
  v_guthaben bigint;
  v_offen bigint;
  v_betrag bigint;
  v_paar uuid := gen_random_uuid();
begin
  select * into v_g from public.rechnungen where id = p_gutschrift_id for update;
  perform intern.buero_pruefen(v_g.betrieb_id);
  if v_g.typ <> 'gutschrift' or v_g.festgeschrieben_am is null or v_g.status = 'storniert' then
    raise exception 'Verrechnen lässt sich nur eine festgeschriebene Gutschrift.' using errcode = 'P0001';
  end if;
  select * into v_o from public.rechnungen where id = v_g.bezug_rechnung_id for update;
  v_guthaben := -(v_g.forderung_cents - v_g.bezahlt_cents);
  v_offen := v_o.forderung_cents - v_o.bezahlt_cents;
  if v_guthaben <= 0 then
    raise exception 'Die Gutschrift ist schon ausgeglichen.' using errcode = 'P0001';
  end if;
  if v_o.status = 'storniert' or v_offen <= 0 then
    raise exception 'Die Rechnung % ist schon bezahlt. Zahl den Betrag aus und buch die Auszahlung an der Gutschrift.', v_o.nummer
      using errcode = 'P0001';
  end if;
  v_betrag := least(v_guthaben, v_offen);
  insert into public.zahlungen (betrieb_id, rechnung_id, betrag_cents, art, notiz, verrechnung_id)
  values (v_g.betrieb_id, v_o.id, v_betrag, 'verrechnung', 'Gutschrift ' || v_g.nummer, v_paar),
         (v_g.betrieb_id, v_g.id, -v_betrag, 'verrechnung', 'Verrechnet mit Rechnung ' || v_o.nummer, v_paar);
  return v_betrag;
end $$;

-- ---------------------------------------------------------------------------
-- Storno: wie bisher, mit Unterpositionen. Eine Rechnung mit Gutschrift und
-- eine schon ausgeglichene Gutschrift bleiben stehen.
-- ---------------------------------------------------------------------------
create or replace function public.rechnung_stornieren(p_rechnung_id uuid, p_grund text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_id uuid;
  v_nummer text;
begin
  select * into v_r from public.rechnungen where id = p_rechnung_id for update;
  perform intern.buero_pruefen(v_r.betrieb_id);
  if v_r.festgeschrieben_am is null then
    raise exception 'Entwürfe werden gelöscht, nicht storniert.' using errcode = 'P0001';
  end if;
  if v_r.status = 'storniert' or v_r.typ = 'storno' then
    raise exception 'Diese Rechnung ist bereits storniert.' using errcode = 'P0001';
  end if;
  if v_r.typ = 'abschlag' and exists (
    select 1 from public.rechnungen
    where auftrag_id = v_r.auftrag_id and typ = 'schluss' and festgeschrieben_am is not null and status <> 'storniert'
  ) then
    raise exception 'Der Abschlag ist in einer Schlussrechnung verrechnet. Storniere zuerst die Schlussrechnung.' using errcode = 'P0001';
  end if;
  if v_r.typ = 'gutschrift' and v_r.bezahlt_cents <> 0 then
    raise exception 'Die Gutschrift ist schon verrechnet oder ausgezahlt. Nimm zuerst die Buchung zurück.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.rechnungen
    where bezug_rechnung_id = v_r.id and typ = 'gutschrift' and festgeschrieben_am is not null and status <> 'storniert'
  ) then
    raise exception 'Zu dieser Rechnung gibt es eine Gutschrift. Storniere zuerst die Gutschrift.' using errcode = 'P0001';
  end if;

  v_nummer := intern.naechste_nummer(v_r.betrieb_id, 'rechnung', current_date);
  insert into public.rechnungen (
    betrieb_id, typ, status, nummer, kunde_id, auftrag_id, storno_von_id, titel, datum,
    leistung_von, leistung_bis, zahlungsziel_tage, faellig_am, vortext, reverse_charge,
    bestellreferenz, leitweg_id, absender, empfaenger, festgeschrieben_am)
  values (
    v_r.betrieb_id, 'storno', 'storniert', v_nummer, v_r.kunde_id, v_r.auftrag_id, v_r.id,
    'Stornorechnung zu ' || v_r.nummer, current_date,
    v_r.leistung_von, v_r.leistung_bis, 0, current_date,
    'Hiermit stornieren wir die ' || case when v_r.typ = 'gutschrift' then 'Gutschrift ' else 'Rechnung ' end
      || v_r.nummer || ' vom ' || to_char(v_r.datum, 'DD.MM.YYYY') || '.'
      || case when nullif(trim(coalesce(p_grund, '')), '') is not null then ' Grund: ' || trim(p_grund) else '' end,
    v_r.reverse_charge, v_r.bestellreferenz, v_r.leitweg_id, v_r.absender, v_r.empfaenger, now())
  returning id into v_id;

  perform intern.rechnung_positionen_kopieren(p_rechnung_id, v_id, -1);

  -- Verrechnete Abschläge einer Schlussrechnung ebenfalls zurücknehmen
  update public.rechnungen set
    abschlaege_netto_cents = -v_r.abschlaege_netto_cents,
    abschlaege_ust_cents = -v_r.abschlaege_ust_cents
  where id = v_id;

  update public.rechnungen set status = 'storniert' where id = p_rechnung_id;

  if v_r.auftrag_id is not null and v_r.typ in ('rechnung', 'schluss') then
    update public.auftraege set status = 'abgeschlossen' where id = v_r.auftrag_id and status = 'abgerechnet';
  end if;
  return v_id;
end $$;

-- Nächste Mahnstufe. Gutschriften werden nicht gemahnt.
create or replace function public.mahnung_erstellen(p_rechnung_id uuid, p_text text default null, p_frist_tage int default 7)
returns public.mahnungen
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_b public.betriebe;
  v_stufe int;
  v_m public.mahnungen;
begin
  select * into v_r from public.rechnungen where id = p_rechnung_id for update;
  perform intern.buero_pruefen(v_r.betrieb_id);
  if v_r.status not in ('offen', 'teilbezahlt') or v_r.typ = 'gutschrift' then
    raise exception 'Gemahnt werden nur offene Rechnungen.' using errcode = 'P0001';
  end if;
  if v_r.faellig_am >= current_date then
    raise exception 'Die Rechnung ist noch nicht fällig.' using errcode = 'P0001';
  end if;
  if v_r.mahnstufe >= 3 then
    raise exception 'Die letzte Mahnstufe ist erreicht.' using errcode = 'P0001';
  end if;
  v_stufe := v_r.mahnstufe + 1;
  select * into v_b from public.betriebe where id = v_r.betrieb_id;

  insert into public.mahnungen (betrieb_id, rechnung_id, stufe, frist, gebuehr_cents, offen_cents, text, erstellt_von)
  values (v_r.betrieb_id, p_rechnung_id, v_stufe, current_date + greatest(coalesce(p_frist_tage, 7), 1),
          coalesce(v_b.mahngebuehren_cents[v_stufe], 0), v_r.forderung_cents - v_r.bezahlt_cents,
          p_text, public.aktueller_mitarbeiter_id())
  returning * into v_m;

  update public.rechnungen set mahnstufe = v_stufe, letzte_mahnung_am = current_date where id = p_rechnung_id;
  return v_m;
end $$;

-- ---------------------------------------------------------------------------
-- Verlauf einer Rechnung aus dem Änderungsprotokoll, lesbar fürs Büro.
-- ---------------------------------------------------------------------------
create index protokoll_tabelle_idx on public.protokoll (betrieb_id, tabelle, zeit desc);

create function public.rechnung_verlauf(p_rechnung_id uuid)
returns table (zeit timestamptz, wer text, ereignis text, details jsonb)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_betrieb uuid;
begin
  select r.betrieb_id into v_betrieb from public.rechnungen r where r.id = p_rechnung_id;
  if v_betrieb is null or v_betrieb is distinct from public.aktueller_betrieb_id() then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  return query
  with roh as (
    select p.id, p.zeit, p.user_id, p.tabelle, p.aktion, p.alt, p.neu
    from public.protokoll p
    where p.betrieb_id = v_betrieb
      and ((p.tabelle = 'rechnungen' and p.datensatz_id = p_rechnung_id)
        or (p.tabelle = 'zahlungen' and coalesce(p.neu, p.alt) ->> 'rechnung_id' = p_rechnung_id::text))
  ),
  ereignisse as (
    select r.id, r.zeit, r.user_id,
      case
        when r.tabelle = 'zahlungen' then
          case r.aktion when 'INSERT' then 'zahlung' when 'DELETE' then 'zahlung_geloescht' else 'zahlung_geaendert' end
        when r.aktion = 'INSERT' then 'angelegt'
        when r.aktion = 'DELETE' then 'geloescht'
        when r.alt ->> 'festgeschrieben_am' is null and r.neu ->> 'festgeschrieben_am' is not null then 'festgeschrieben'
        when r.alt ->> 'status' <> 'storniert' and r.neu ->> 'status' = 'storniert' then 'storniert'
        when (r.neu ->> 'mahnstufe')::int > (r.alt ->> 'mahnstufe')::int then 'mahnung'
        else 'geaendert'
      end as ereignis,
      case
        when r.tabelle = 'zahlungen' then jsonb_build_object(
          'betrag_cents', coalesce(r.neu, r.alt) -> 'betrag_cents',
          'art', coalesce(r.neu, r.alt) -> 'art',
          'datum', coalesce(r.neu, r.alt) -> 'datum')
        when r.aktion = 'UPDATE' then jsonb_build_object(
          'felder', (select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb) from jsonb_each(r.neu) n
                      where r.alt -> n.key is distinct from n.value and n.key <> 'aktualisiert_am'),
          'nummer', r.neu -> 'nummer',
          'mahnstufe', r.neu -> 'mahnstufe')
        else jsonb_build_object('typ', coalesce(r.neu, r.alt) -> 'typ', 'nummer', coalesce(r.neu, r.alt) -> 'nummer')
      end as details
    from roh r
  )
  select e.zeit,
         coalesce(nullif(trim(m.vorname || ' ' || m.nachname), ''), case when e.user_id is null then 'Polier' else 'Unbekannt' end),
         e.ereignis, e.details
  from ereignisse e
  left join public.mitarbeiter m on m.user_id = e.user_id and m.betrieb_id = v_betrieb
  -- Was nur der Zahlstand oder die Summen nachziehen, ist kein eigenes Ereignis.
  where not (e.ereignis = 'geaendert' and (e.details -> 'felder') <@
    '["bezahlt_cents", "status", "einbehalt_bezahlt_cents", "netto_cents", "ust_cents", "brutto_cents", "forderung_cents"]'::jsonb)
  order by e.zeit desc, e.id desc;
end $$;

-- ---------------------------------------------------------------------------
-- Nachkalkulation: Soll-Stunden und Soll-Kosten aus der Kalkulation je
-- Position. Mit Minuten gilt: Menge × (Einkauf + Minuten/60 × Kostensatz).
-- ---------------------------------------------------------------------------
create or replace function intern.nachkalkulation(p_betrieb_id uuid, p_auftrag_ids uuid[])
returns table (
  auftrag_id uuid,
  erloes_cents bigint,
  fakturiert_cents bigint,
  soll_lohn_cents bigint,
  soll_material_cents bigint,
  soll_fremd_cents bigint,
  soll_geraet_cents bigint,
  soll_sonstiges_cents bigint,
  ist_lohn_cents bigint,
  ist_material_cents bigint,
  ist_fremd_cents bigint,
  ist_geraet_cents bigint,
  ist_sonstiges_cents bigint,
  stunden_soll numeric,
  stunden_ist numeric,
  ek_fehlt int,
  kostensatz_fehlt boolean
)
language sql stable set search_path = ''
as $$
  with a as (
    select au.id from public.auftraege au
    where au.betrieb_id = p_betrieb_id and au.id = any (p_auftrag_ids)
  ),
  betrieb as (
    select b.stundensatz_cents,
           (select k.kostensatz_cents from public.kostensaetze k
             where k.betrieb_id = b.id and k.mitarbeiter_id is null) as kostensatz_cents
    from public.betriebe b where b.id = p_betrieb_id
  ),
  erloes as (
    select an.auftrag_id, sum(an.netto_cents)::bigint as cents
    from public.angebote an
    where an.betrieb_id = p_betrieb_id and an.status = 'angenommen' and an.auftrag_id in (select id from a)
    group by an.auftrag_id
  ),
  positionen as (
    select an.auftrag_id, p.leistungsart, p.menge, p.ek_cents, p.gesamt_cents, p.minuten,
           case
             when p.minuten is not null then p.menge * p.minuten / 60
             when p.leistungsart = 'lohn' then
               case when lower(trim(p.einheit)) in ('std', 'std.', 'h', 'stunde', 'stunden') then p.menge
                    else p.gesamt_cents::numeric / nullif(b.stundensatz_cents, 0) end
           end as stunden,
           b.kostensatz_cents
    from public.angebote an
    join public.angebot_positionen p on p.angebot_id = an.id
    cross join betrieb b
    where an.betrieb_id = p_betrieb_id and an.status = 'angenommen' and an.auftrag_id in (select id from a)
      and p.art = 'position' and not p.optional
  ),
  soll as (
    select auftrag_id, leistungsart,
           sum(case
             when minuten is not null then round(menge * coalesce(ek_cents, 0) + stunden * coalesce(kostensatz_cents, 0))
             when ek_cents is not null then round(menge * ek_cents)
             when leistungsart = 'lohn' then round(coalesce(stunden, 0) * coalesce(kostensatz_cents, 0))
             else 0 end)::bigint as cents,
           sum(coalesce(stunden, 0)) as stunden,
           count(*) filter (where ek_cents is null and leistungsart <> 'lohn')::int as ek_fehlt,
           bool_or(((leistungsart = 'lohn' and ek_cents is null) or minuten > 0) and kostensatz_cents is null) as satz_fehlt
    from positionen group by auftrag_id, leistungsart
  ),
  zeit as (
    select z.auftrag_id,
           sum(z.minuten) / 60.0 as stunden,
           sum(round(z.minuten / 60.0 * coalesce(ks.kostensatz_cents, b.kostensatz_cents, 0)))::bigint as cents,
           bool_or(ks.kostensatz_cents is null and b.kostensatz_cents is null) as satz_fehlt
    from public.zeiten z
    cross join betrieb b
    left join public.kostensaetze ks on ks.betrieb_id = z.betrieb_id and ks.mitarbeiter_id = z.mitarbeiter_id
    where z.betrieb_id = p_betrieb_id and z.minuten is not null and z.auftrag_id in (select id from a)
    group by z.auftrag_id
  ),
  buchungen as (
    select kb.auftrag_id, kb.kostenart, sum(kb.betrag_cents)::bigint as cents
    from public.kostenbuchungen kb
    where kb.betrieb_id = p_betrieb_id and kb.auftrag_id in (select id from a)
      and not (kb.bestellung_id is not null and exists (
        select 1 from public.eingangsrechnungen er
        where er.bestellung_id = kb.bestellung_id and er.auftrag_id = kb.auftrag_id))
    group by kb.auftrag_id, kb.kostenart
  ),
  belege as (
    select er.auftrag_id, er.kostenart, sum(er.netto_cents)::bigint as cents
    from public.eingangsrechnungen er
    where er.betrieb_id = p_betrieb_id and er.auftrag_id in (select id from a)
    group by er.auftrag_id, er.kostenart
  ),
  ist as (
    select auftrag_id, kostenart, sum(cents)::bigint as cents
    from (select * from buchungen union all select * from belege) x
    group by auftrag_id, kostenart
  ),
  faktura as (
    select r.auftrag_id, sum(r.netto_cents - r.abschlaege_netto_cents)::bigint as cents
    from public.rechnungen r
    where r.betrieb_id = p_betrieb_id and r.festgeschrieben_am is not null and r.status <> 'storniert'
      and r.auftrag_id in (select id from a)
    group by r.auftrag_id
  )
  select
    a.id,
    coalesce((select cents from erloes e where e.auftrag_id = a.id), 0),
    coalesce((select cents from faktura f where f.auftrag_id = a.id), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'lohn'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'material'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'fremd'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'geraet'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'sonstiges'), 0),
    coalesce((select cents from zeit z where z.auftrag_id = a.id), 0)
      + coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'lohn'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'material'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'fremd'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'geraet'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'sonstiges'), 0),
    round(coalesce((select sum(stunden) from soll s where s.auftrag_id = a.id), 0), 2),
    round(coalesce((select stunden from zeit z where z.auftrag_id = a.id), 0), 2),
    coalesce((select sum(ek_fehlt) from soll s where s.auftrag_id = a.id), 0)::int,
    coalesce((select bool_or(satz_fehlt) from soll s where s.auftrag_id = a.id), false)
      or coalesce((select satz_fehlt from zeit z where z.auftrag_id = a.id), false)
  from a
$$;

-- ---------------------------------------------------------------------------
-- Kundenportal: Rabatt, Alternativ- und Unterpositionen im Angebot, Skonto,
-- Einbehalt und Bezug in der Rechnung.
-- ---------------------------------------------------------------------------
create or replace function public.portal_ansicht(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
  v_b jsonb;
  v_kontakt jsonb;
  v_erstmals boolean;
begin
  if v_l.id is null then
    return null;
  end if;
  v_erstmals := v_l.erstmals_geoeffnet_am is null;
  update public.portal_links set
    aufrufe = aufrufe + 1,
    erstmals_geoeffnet_am = coalesce(erstmals_geoeffnet_am, now()),
    zuletzt_geoeffnet_am = now()
  where id = v_l.id;

  select jsonb_build_object(
    'name', b.name, 'inhaber', b.inhaber, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
    'telefon', b.telefon, 'email', b.email, 'website', b.website,
    'steuernummer', b.steuernummer, 'ust_id', b.ust_id,
    'bank_name', b.bank_name, 'iban', b.iban, 'bic', b.bic, 'kleinunternehmer', b.kleinunternehmer),
    -- Bericht und Bewertung brauchen keine Steuer- und Bankdaten.
    jsonb_build_object(
    'name', b.name, 'inhaber', b.inhaber, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
    'telefon', b.telefon, 'email', b.email, 'website', b.website)
    into v_b, v_kontakt from public.betriebe b where b.id = v_l.betrieb_id;

  if v_l.angebot_id is not null then
    if v_erstmals then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id)
      select a.betrieb_id, 'portal', 'Kunde hat Angebot ' || a.nummer || ' geöffnet', a.kunde_id, a.anfrage_id, a.id
      from public.angebote a where a.id = v_l.angebot_id;
    end if;
    return (
      select jsonb_build_object(
        'art', 'angebot',
        'betrieb', v_b,
        'angebot', jsonb_build_object(
          'nummer', a.nummer, 'typ', a.typ, 'status', a.status, 'titel', a.titel, 'datum', a.datum,
          'gueltig_bis', a.gueltig_bis, 'vortext', a.vortext, 'nachtext', a.nachtext,
          'netto_cents', a.netto_cents, 'ust_cents', a.ust_cents, 'brutto_cents', a.brutto_cents,
          'rabatt_prozent', a.rabatt_prozent, 'rabatt_cents', a.rabatt_cents,
          'angenommen_am', a.angenommen_am, 'abgelehnt_am', a.abgelehnt_am, 'unterschrift_name', a.unterschrift_name),
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', p.optional, 'alternativ', p.alternativ,
            'unter', p.eltern_id is not null) order by p.sortierung, p.id)
          from public.angebot_positionen p where p.angebot_id = a.id), '[]'::jsonb))
      from public.angebote a join public.kunden k on k.id = a.kunde_id
      where a.id = v_l.angebot_id
    );
  end if;

  if v_l.rechnung_id is not null then
    return (
      select jsonb_build_object(
        'art', 'rechnung',
        'betrieb', coalesce(r.absender, v_b),
        'rechnung', jsonb_build_object(
          'nummer', r.nummer, 'typ', r.typ, 'status', r.status, 'titel', r.titel, 'datum', r.datum,
          'leistung_von', r.leistung_von, 'leistung_bis', r.leistung_bis, 'faellig_am', r.faellig_am,
          'vortext', r.vortext, 'nachtext', r.nachtext, 'reverse_charge', r.reverse_charge,
          'netto_cents', r.netto_cents, 'ust_cents', r.ust_cents, 'brutto_cents', r.brutto_cents,
          'abschlaege_netto_cents', r.abschlaege_netto_cents, 'abschlaege_ust_cents', r.abschlaege_ust_cents,
          'forderung_cents', r.forderung_cents, 'bezahlt_cents', r.bezahlt_cents,
          'skonto_prozent', r.skonto_prozent, 'skonto_bis', r.skonto_bis,
          'einbehalt_cents', r.einbehalt_cents, 'einbehalt_faellig_am', r.einbehalt_faellig_am,
          'lohnanteil_zeigen', coalesce(r.lohnanteil_zeigen, false),
          'bezug', (select jsonb_build_object('nummer', o.nummer, 'datum', o.datum)
                      from public.rechnungen o where o.id = coalesce(r.bezug_rechnung_id, r.storno_von_id))),
        'kunde', r.empfaenger,
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', false, 'alternativ', false,
            'unter', p.eltern_id is not null) order by p.sortierung, p.id)
          from public.rechnung_positionen p where p.rechnung_id = r.id), '[]'::jsonb))
      from public.rechnungen r
      where r.id = v_l.rechnung_id and r.festgeschrieben_am is not null
    );
  end if;

  if v_l.auftrag_id is not null then
    if v_erstmals then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id)
      select a.betrieb_id, 'portal', 'Kunde hat den Abschlussbericht zu ' || a.nummer || ' geöffnet', a.kunde_id, a.id
      from public.auftraege a where a.id = v_l.auftrag_id;
    end if;
    return (
      select jsonb_build_object(
        'art', 'bericht',
        'betrieb', v_kontakt,
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'auftrag', jsonb_build_object(
          'nummer', a.nummer, 'titel', a.titel,
          'beginn', coalesce(
            (select min(t.beginn at time zone 'Europe/Berlin')::date from public.termine t
              where t.auftrag_id = a.id and t.art = 'einsatz'),
            a.start_geplant),
          'ende', coalesce(a.abgeschlossen_am, a.ende_geplant),
          'abnahme_am', a.abnahme_am,
          'gewaehrleistung_ende', a.gewaehrleistung_ende,
          'gewaehrleistung_grundlage', a.gewaehrleistung_grundlage,
          'objekt', (select jsonb_build_object('bezeichnung', o.bezeichnung, 'strasse', o.strasse, 'plz', o.plz, 'ort', o.ort)
                       from public.objekte o where o.id = a.objekt_id)),
        'bericht', jsonb_build_object(
          'zusammenfassung', b.zusammenfassung, 'hinweise', b.hinweise, 'fotos', b.fotos, 'stand', b.aktualisiert_am),
        'leistungen', case when b.leistungen_zeigen then coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'menge', p.menge, 'einheit', p.einheit)
            order by an.datum, an.nummer, p.sortierung, p.id)
          from public.angebote an
          join public.angebot_positionen p on p.angebot_id = an.id
          where an.auftrag_id = a.id and an.status = 'angenommen'
            and p.art in ('position', 'titel') and not p.optional), '[]'::jsonb)
          else '[]'::jsonb end,
        'bautagebuch', case when b.bautagebuch_zeigen then coalesce((
          select jsonb_agg(jsonb_build_object('datum', t.datum, 'text', t.text, 'wetter', t.wetter)
            order by t.datum, t.erstellt_am)
          from public.bautagebuch t where t.auftrag_id = a.id), '[]'::jsonb)
          else '[]'::jsonb end)
      from public.auftraege a
      join public.kunden k on k.id = a.kunde_id
      join public.abschlussberichte b on b.auftrag_id = a.id
      where a.id = v_l.auftrag_id
    );
  end if;

  return (
    select jsonb_build_object(
      'art', 'bewertung',
      'betrieb', v_kontakt,
      'kunde', jsonb_build_object('name', k.anzeigename),
      'auftrag', (select jsonb_build_object('titel', a.titel) from public.auftraege a where a.id = w.auftrag_id),
      'bewertung', jsonb_build_object(
        'abgegeben', w.abgegeben_am is not null, 'sterne', w.sterne, 'text', w.text, 'name', w.name),
      -- Der Weg zu Google steht jedem offen, der bewertet hat, nicht nur den Zufriedenen.
      'google_url', case when w.abgegeben_am is not null then bt.bewertung_google_url end)
    from public.bewertungen w
    join public.kunden k on k.id = w.kunde_id
    join public.betriebe bt on bt.id = w.betrieb_id
    where w.id = v_l.bewertung_id
  );
end $$;

call intern.rechte_haerten();
