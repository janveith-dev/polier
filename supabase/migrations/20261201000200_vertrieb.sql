-- Polier · Vertrieb
-- Kunden, Objekte, Anfragen (Pipeline), Leistungskatalog, Angebote mit
-- Positionen und Summen.

create type public.anfrage_status as enum ('anfrage', 'besichtigung', 'angebot', 'gewonnen', 'verloren');
create type public.anfrage_quelle as enum ('empfehlung', 'google', 'website', 'portal', 'bestandskunde', 'social', 'sonstiges');
create type public.verlust_grund as enum ('preis', 'termin', 'kein_bedarf', 'keine_rueckmeldung', 'wettbewerb', 'sonstiges');
create type public.leistungsart as enum ('lohn', 'material', 'fremd', 'geraet', 'sonstiges');
create type public.position_art as enum ('position', 'titel', 'text');
create type public.angebot_typ as enum ('angebot', 'nachtrag');
create type public.angebot_status as enum ('entwurf', 'versendet', 'angenommen', 'abgelehnt', 'abgelaufen');

-- ---------------------------------------------------------------------------
-- Kunden
-- ---------------------------------------------------------------------------
create table public.kunden (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  nummer text,
  art text not null default 'privat' check (art in ('privat', 'firma', 'oeffentlich')),
  firma text,
  anrede text,
  vorname text,
  nachname text,
  anzeigename text generated always as (
    coalesce(
      nullif(trim(firma), ''),
      nullif(trim(coalesce(vorname, '') || ' ' || coalesce(nachname, '')), ''),
      'Unbenannt'
    )
  ) stored,
  email text,
  telefon text,
  mobil text,
  strasse text,
  plz text,
  ort text,
  land text not null default 'DE',
  ust_id text,
  leitweg_id text,
  zahlungsziel_tage int check (zahlungsziel_tage between 0 and 365),
  quelle public.anfrage_quelle,
  notiz text,
  felder jsonb not null default '{}',
  archiviert_am timestamptz,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, nummer)
);
create index kunden_betrieb_name_idx on public.kunden (betrieb_id, anzeigename);
create trigger kunden_aktualisiert before update on public.kunden
  for each row execute function intern.aktualisiert_setzen();

create function intern.kunde_nummer_setzen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.nummer is null or trim(new.nummer) = '' then
    new.nummer := intern.naechste_nummer(new.betrieb_id, 'kunde');
  end if;
  return new;
end $$;
create trigger kunden_nummer before insert on public.kunden
  for each row execute function intern.kunde_nummer_setzen();

call intern.rls_standard('kunden', 'alle', 'buero');

-- ---------------------------------------------------------------------------
-- Objekte: Einsatzorte eines Kunden (Objektakte)
-- ---------------------------------------------------------------------------
create table public.objekte (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  strasse text,
  plz text,
  ort text,
  notiz text,
  archiviert_am timestamptz,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade
);
create index objekte_kunde_idx on public.objekte (kunde_id);
create trigger objekte_aktualisiert before update on public.objekte
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('objekte', 'alle', 'buero');

-- ---------------------------------------------------------------------------
-- Anfragen (Pipeline)
-- ---------------------------------------------------------------------------
create table public.anfragen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid,
  objekt_id uuid,
  titel text not null check (length(trim(titel)) > 0),
  beschreibung text,
  kontakt_name text,
  kontakt_email text,
  kontakt_telefon text,
  ort text,
  status public.anfrage_status not null default 'anfrage',
  quelle public.anfrage_quelle not null default 'sonstiges',
  verlust_grund public.verlust_grund,
  wert_cents bigint check (wert_cents >= 0),
  besichtigung_am timestamptz,
  zustaendig_id uuid,
  rang double precision not null default extract(epoch from clock_timestamp()),
  eingegangen_am timestamptz not null default now(),
  abgeschlossen_am timestamptz,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete set null (kunde_id),
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (zustaendig_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (zustaendig_id)
);
create index anfragen_betrieb_status_idx on public.anfragen (betrieb_id, status, rang);
create index anfragen_kunde_idx on public.anfragen (kunde_id);

create function intern.anfrage_status_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.aktualisiert_am := now();
  if new.status in ('gewonnen', 'verloren') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.abgeschlossen_am := coalesce(new.abgeschlossen_am, now());
  elsif new.status not in ('gewonnen', 'verloren') then
    new.abgeschlossen_am := null;
    new.verlust_grund := null;
  end if;
  if new.status <> 'verloren' then
    new.verlust_grund := null;
  end if;
  return new;
end $$;
create trigger anfragen_status before insert or update on public.anfragen
  for each row execute function intern.anfrage_status_pflegen();
call intern.rls_standard('anfragen', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Leistungskatalog
-- ---------------------------------------------------------------------------
create table public.katalog (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  nummer text,
  kurztext text not null check (length(trim(kurztext)) > 0),
  langtext text,
  einheit text not null default 'Stk',
  leistungsart public.leistungsart not null default 'lohn',
  preis_cents bigint not null default 0,
  ek_cents bigint,
  ust_satz numeric(4, 2) not null default 19 check (ust_satz in (0, 7, 19)),
  kategorie text,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index katalog_betrieb_idx on public.katalog (betrieb_id, kategorie, kurztext);
create trigger katalog_aktualisiert before update on public.katalog
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('katalog', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Angebote und Nachträge
-- ---------------------------------------------------------------------------
create table public.angebote (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  typ public.angebot_typ not null default 'angebot',
  nummer text,
  status public.angebot_status not null default 'entwurf',
  kunde_id uuid not null,
  objekt_id uuid,
  anfrage_id uuid,
  auftrag_id uuid,
  titel text not null check (length(trim(titel)) > 0),
  datum date not null default current_date,
  gueltig_bis date,
  vortext text,
  nachtext text,
  netto_cents bigint not null default 0,
  ust_cents bigint not null default 0,
  brutto_cents bigint not null default 0,
  versendet_am timestamptz,
  angenommen_am timestamptz,
  abgelehnt_am timestamptz,
  unterschrift_name text,
  unterschrift_bild text check (unterschrift_bild is null or length(unterschrift_bild) <= 400000),
  archiviert_am timestamptz,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, nummer),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete restrict,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete set null (anfrage_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index angebote_betrieb_status_idx on public.angebote (betrieb_id, status, datum desc);
create index angebote_kunde_idx on public.angebote (kunde_id);
create index angebote_auftrag_idx on public.angebote (auftrag_id);

create function intern.angebot_vorbelegen()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.betriebe;
begin
  select * into v_b from public.betriebe where id = new.betrieb_id;
  if new.nummer is null or trim(new.nummer) = '' then
    new.nummer := intern.naechste_nummer(new.betrieb_id, 'angebot', new.datum);
  end if;
  new.gueltig_bis := coalesce(new.gueltig_bis, new.datum + v_b.angebot_gueltig_tage);
  new.vortext := coalesce(new.vortext, v_b.angebot_vortext);
  new.nachtext := coalesce(new.nachtext, v_b.angebot_nachtext);
  new.erstellt_von := coalesce(new.erstellt_von, public.aktueller_mitarbeiter_id());
  return new;
end $$;
create trigger angebote_vorbelegen before insert on public.angebote
  for each row execute function intern.angebot_vorbelegen();

-- Ein entschiedenes Angebot ist inhaltlich fest: Der Kunde hat genau diesen
-- Stand unterschrieben oder abgelehnt.
create function intern.angebot_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.aktualisiert_am := now();
  if old.status in ('angenommen', 'abgelehnt') and current_user in ('authenticated', 'anon') then
    if (to_jsonb(new) - array['archiviert_am', 'aktualisiert_am', 'auftrag_id'])
       is distinct from
       (to_jsonb(old) - array['archiviert_am', 'aktualisiert_am', 'auftrag_id']) then
      raise exception 'Ein entschiedenes Angebot lässt sich nicht mehr ändern. Lege eine Kopie an.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger angebote_schutz before update on public.angebote
  for each row execute function intern.angebot_schuetzen();

call intern.rls_standard('angebote', 'buero', 'buero');

create table public.angebot_positionen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  angebot_id uuid not null,
  sortierung int not null default 0,
  art public.position_art not null default 'position',
  kurztext text not null default '',
  langtext text,
  menge numeric(12, 3) not null default 1,
  einheit text not null default 'Stk',
  einzelpreis_cents bigint not null default 0,
  rabatt_prozent numeric(5, 2) not null default 0 check (rabatt_prozent between 0 and 100),
  ust_satz numeric(4, 2) not null default 19 check (ust_satz in (0, 7, 19)),
  leistungsart public.leistungsart not null default 'lohn',
  optional boolean not null default false,
  ek_cents bigint,
  katalog_id uuid,
  -- Kaufmännisch gerundet (halbe Cent weg von null), identisch zu src/lib/geld.ts
  gesamt_cents bigint generated always as (
    case when art = 'position'
      then round(menge * einzelpreis_cents * (100 - rabatt_prozent) / 100)::bigint
      else 0
    end
  ) stored,
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete set null (katalog_id)
);
create index angebot_positionen_angebot_idx on public.angebot_positionen (angebot_id, sortierung);

-- Summen je Beleg: netto über alle Positionen, Umsatzsteuer je Steuersatz
-- auf die Summe gerechnet (nicht je Zeile), so wie es EN 16931 verlangt.
create function intern.angebot_summen_aktualisieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := coalesce(new.angebot_id, old.angebot_id);
begin
  update public.angebote a set
    netto_cents = s.netto,
    ust_cents = s.ust,
    brutto_cents = s.netto + s.ust
  from (
    select coalesce(sum(netto), 0)::bigint as netto,
           coalesce(sum(round(netto * ust_satz / 100)), 0)::bigint as ust
    from (
      select ust_satz, sum(gesamt_cents) as netto
      from public.angebot_positionen
      where angebot_id = v_id and art = 'position' and not optional
      group by ust_satz
    ) je_satz
  ) s
  where a.id = v_id;
  return null;
end $$;
create trigger angebot_positionen_summen after insert or update or delete on public.angebot_positionen
  for each row execute function intern.angebot_summen_aktualisieren();

-- Positionen eines entschiedenen Angebots sind über die API gesperrt.
-- Bewusst kein SECURITY DEFINER: current_user ist hier die API-Rolle.
create function intern.angebot_position_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_status public.angebot_status;
begin
  if current_user in ('authenticated', 'anon') then
    select status into v_status from public.angebote where id = coalesce(new.angebot_id, old.angebot_id);
    if v_status in ('angenommen', 'abgelehnt') then
      raise exception 'Ein entschiedenes Angebot lässt sich nicht mehr ändern. Lege eine Kopie an.' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger angebot_positionen_schutz before insert or update or delete on public.angebot_positionen
  for each row execute function intern.angebot_position_schuetzen();

call intern.rls_standard('angebot_positionen', 'buero', 'buero');

call intern.rechte_haerten();
