-- Polier · Rechnungen
-- Rechnung, Abschlags- und Schlussrechnung, Storno, Zahlungen, Mahnwesen.
--
-- GoBD: Eine Rechnung ist bis zur Festschreibung ein Entwurf. Mit der
-- Festschreibung bekommt sie ihre Nummer, die Adressen werden als Abbild
-- gespeichert, danach ist sie unveränderlich. Korrigiert wird per Storno.

create type public.rechnung_typ as enum ('rechnung', 'abschlag', 'schluss', 'storno');
create type public.rechnung_status as enum ('entwurf', 'offen', 'teilbezahlt', 'bezahlt', 'storniert');

create table public.rechnungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  typ public.rechnung_typ not null default 'rechnung',
  status public.rechnung_status not null default 'entwurf',
  nummer text,
  kunde_id uuid not null,
  auftrag_id uuid,
  storno_von_id uuid,
  titel text not null default 'Rechnung',
  datum date not null default current_date,
  leistung_von date,
  leistung_bis date,
  zahlungsziel_tage int check (zahlungsziel_tage between 0 and 365),
  faellig_am date,
  vortext text,
  nachtext text,
  reverse_charge boolean not null default false,
  bestellreferenz text,
  leitweg_id text,
  absender jsonb,
  empfaenger jsonb,
  netto_cents bigint not null default 0,
  ust_cents bigint not null default 0,
  brutto_cents bigint not null default 0,
  abschlaege_netto_cents bigint not null default 0,
  abschlaege_ust_cents bigint not null default 0,
  forderung_cents bigint generated always as (brutto_cents - abschlaege_netto_cents - abschlaege_ust_cents) stored,
  bezahlt_cents bigint not null default 0,
  festgeschrieben_am timestamptz,
  mahnstufe int not null default 0 check (mahnstufe between 0 and 3),
  letzte_mahnung_am date,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, nummer),
  check (leistung_bis is null or leistung_von is null or leistung_bis >= leistung_von),
  check ((status = 'entwurf') = (festgeschrieben_am is null)),
  check (status = 'entwurf' or nummer is not null),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete restrict,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (storno_von_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete restrict,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index rechnungen_betrieb_status_idx on public.rechnungen (betrieb_id, status, datum desc);
create index rechnungen_kunde_idx on public.rechnungen (kunde_id);
create index rechnungen_auftrag_idx on public.rechnungen (auftrag_id);

-- Vorbelegung und Schutz. Kein SECURITY DEFINER: current_user ist die
-- API-Rolle, Definer-Funktionen (Festschreiben, Storno, Zahlung) laufen als
-- Eigentümer und sind von den Sperren ausgenommen.
create function intern.rechnung_schuetzen()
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
      if new.typ = 'storno' then
        raise exception 'Stornorechnungen entstehen über die Storno-Funktion.' using errcode = 'P0001';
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
     or new.abschlaege_netto_cents <> 0 or new.abschlaege_ust_cents <> 0 or new.mahnstufe <> 0 then
    raise exception 'Nummer, Status und Zahlstand setzt Polier beim Festschreiben.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger rechnungen_schutz before insert or update or delete on public.rechnungen
  for each row execute function intern.rechnung_schuetzen();

call intern.rls_standard('rechnungen', 'buero', 'buero');

create table public.rechnung_positionen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  rechnung_id uuid not null,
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
  katalog_id uuid,
  gesamt_cents bigint generated always as (
    case when art = 'position'
      then round(menge * einzelpreis_cents * (100 - rabatt_prozent) / 100)::bigint
      else 0
    end
  ) stored,
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete set null (katalog_id)
);
create index rechnung_positionen_rechnung_idx on public.rechnung_positionen (rechnung_id, sortierung);

create function intern.rechnung_position_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_fest timestamptz;
begin
  if current_user in ('authenticated', 'anon') then
    select festgeschrieben_am into v_fest from public.rechnungen where id = coalesce(new.rechnung_id, old.rechnung_id);
    if v_fest is not null then
      raise exception 'Festgeschriebene Rechnungen sind unveränderlich. Nutze den Storno.' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger rechnung_positionen_schutz before insert or update or delete on public.rechnung_positionen
  for each row execute function intern.rechnung_position_schuetzen();

create function intern.rechnung_summen_berechnen(p_rechnung_id uuid)
returns void language sql set search_path = ''
as $$
  update public.rechnungen r set
    netto_cents = s.netto,
    ust_cents = s.ust,
    brutto_cents = s.netto + s.ust
  from (
    select coalesce(sum(netto), 0)::bigint as netto,
           coalesce(sum(round(netto * ust_satz / 100)), 0)::bigint as ust
    from (
      select ust_satz, sum(gesamt_cents) as netto
      from public.rechnung_positionen
      where rechnung_id = p_rechnung_id and art = 'position'
      group by ust_satz
    ) je_satz
  ) s
  where r.id = p_rechnung_id
$$;

create function intern.rechnung_summen_aktualisieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform intern.rechnung_summen_berechnen(coalesce(new.rechnung_id, old.rechnung_id));
  return null;
end $$;
create trigger rechnung_positionen_summen after insert or update or delete on public.rechnung_positionen
  for each row execute function intern.rechnung_summen_aktualisieren();

call intern.rls_standard('rechnung_positionen', 'buero', 'buero');

create trigger rechnungen_protokoll after insert or update or delete on public.rechnungen
  for each row execute function intern.protokollieren();

-- ---------------------------------------------------------------------------
-- Zahlungen
-- ---------------------------------------------------------------------------
create table public.zahlungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  rechnung_id uuid not null,
  datum date not null default current_date,
  betrag_cents bigint not null check (betrag_cents <> 0),
  art text not null default 'ueberweisung' check (art in ('ueberweisung', 'bar', 'karte', 'lastschrift', 'online', 'sonstiges')),
  referenz text,
  notiz text,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete restrict,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index zahlungen_rechnung_idx on public.zahlungen (rechnung_id);
create unique index zahlungen_referenz_je_betrieb on public.zahlungen (betrieb_id, referenz) where referenz is not null;

create function intern.zahlung_pruefen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_status public.rechnung_status;
begin
  select status into v_status from public.rechnungen where id = new.rechnung_id;
  if v_status is null or v_status in ('entwurf', 'storniert') then
    raise exception 'Zahlungen lassen sich nur auf offene, festgeschriebene Rechnungen buchen.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger zahlungen_pruefen before insert on public.zahlungen
  for each row execute function intern.zahlung_pruefen();

create function intern.zahlstand_aktualisieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := coalesce(new.rechnung_id, old.rechnung_id);
begin
  update public.rechnungen r set
    bezahlt_cents = z.summe,
    status = case
      when r.status = 'storniert' then r.status
      when z.summe >= r.forderung_cents then 'bezahlt'::public.rechnung_status
      when z.summe > 0 then 'teilbezahlt'::public.rechnung_status
      else 'offen'::public.rechnung_status
    end
  from (select coalesce(sum(betrag_cents), 0)::bigint as summe from public.zahlungen where rechnung_id = v_id) z
  where r.id = v_id and r.festgeschrieben_am is not null;
  return null;
end $$;
create trigger zahlungen_zahlstand after insert or update or delete on public.zahlungen
  for each row execute function intern.zahlstand_aktualisieren();

call intern.rls_standard('zahlungen', 'buero', 'buero');
create trigger zahlungen_protokoll after insert or update or delete on public.zahlungen
  for each row execute function intern.protokollieren();

-- ---------------------------------------------------------------------------
-- Mahnungen
-- ---------------------------------------------------------------------------
create table public.mahnungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  rechnung_id uuid not null,
  stufe int not null check (stufe between 1 and 3),
  datum date not null default current_date,
  frist date not null,
  gebuehr_cents bigint not null default 0 check (gebuehr_cents >= 0),
  offen_cents bigint not null,
  text text,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  unique (rechnung_id, stufe),
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete restrict,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
call intern.rls_standard('mahnungen', 'buero', 'keiner');

-- ---------------------------------------------------------------------------
-- Fachfunktionen
-- ---------------------------------------------------------------------------

-- Deutsche Schreibweise für Beträge (1.234,50) und Prozentsätze (33,5).
create function intern.euro(p_cents bigint)
returns text language sql immutable set search_path = ''
as $$
  select translate(to_char(p_cents / 100.0, 'FM999,999,999,990.00'), ',.', '.,')
$$;

create function intern.prozent(p_wert numeric)
returns text language sql immutable set search_path = ''
as $$
  select replace(trim(trailing '.' from trim(trailing '0' from round(p_wert, 2)::text)), '.', ',')
$$;

-- Prüft Rolle, Lesemodus und Mandant für einen Datensatz.
create function intern.buero_pruefen(p_betrieb_id uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_betrieb_id is null or p_betrieb_id is distinct from public.aktueller_betrieb_id() then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if not public.betrieb_schreibbar() then
    raise exception 'Dein Test ist beendet. Polier ist im Lesemodus.' using errcode = '42501';
  end if;
end $$;

-- Rechnungsentwurf aus einem Auftrag.
--   rechnung / schluss: alle Positionen der angenommenen Angebote und Nachträge
--   abschlag: eine Position über p_abschlag_prozent der Auftragssumme
create function public.rechnung_aus_auftrag(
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
  v_sort int := 0;
  a record;
  p record;
begin
  select * into v_au from public.auftraege where id = p_auftrag_id;
  perform intern.buero_pruefen(v_au.betrieb_id);
  if p_typ = 'storno' then
    raise exception 'Stornorechnungen entstehen über die Storno-Funktion.' using errcode = 'P0001';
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

  insert into public.rechnungen (betrieb_id, typ, kunde_id, auftrag_id, titel, leistung_bis)
  values (v_au.betrieb_id, p_typ, v_au.kunde_id, p_auftrag_id,
          case p_typ when 'schluss' then 'Schlussrechnung' else 'Rechnung' end,
          coalesce(v_au.abgeschlossen_am, v_au.abnahme_am))
  returning id into v_id;

  select count(*) > 1 into v_mehrere from public.angebote where auftrag_id = p_auftrag_id and status = 'angenommen';
  for a in
    select id, nummer, titel, typ from public.angebote
    where auftrag_id = p_auftrag_id and status = 'angenommen'
    order by (typ = 'nachtrag'), angenommen_am, nummer
  loop
    if v_mehrere then
      v_sort := v_sort + 1;
      insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, art, kurztext)
      values (v_au.betrieb_id, v_id, v_sort, 'titel',
              case a.typ when 'nachtrag' then 'Nachtrag ' else 'Angebot ' end || a.nummer || ' · ' || a.titel);
    end if;
    for p in
      select * from public.angebot_positionen where angebot_id = a.id and not optional order by sortierung, id
    loop
      v_sort := v_sort + 1;
      insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, art, kurztext, langtext, menge, einheit,
                                             einzelpreis_cents, rabatt_prozent, ust_satz, leistungsart, katalog_id)
      values (v_au.betrieb_id, v_id, v_sort, p.art, p.kurztext, p.langtext, p.menge, p.einheit,
              p.einzelpreis_cents, p.rabatt_prozent, p.ust_satz, p.leistungsart, p.katalog_id);
    end loop;
  end loop;
  return v_id;
end $$;

-- Festschreiben: prüft Pflichtangaben (§ 14 UStG), vergibt die Nummer,
-- friert Adressen und Summen ein.
create function public.rechnung_festschreiben(p_rechnung_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_b public.betriebe;
  v_k public.kunden;
  v_fehlt text[] := '{}';
  v_nummer text;
  v_abschlag_netto bigint := 0;
  v_abschlag_ust bigint := 0;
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

  if v_r.typ = 'schluss' and v_r.auftrag_id is not null then
    select coalesce(sum(netto_cents), 0), coalesce(sum(ust_cents), 0)
      into v_abschlag_netto, v_abschlag_ust
      from public.rechnungen
      where auftrag_id = v_r.auftrag_id and typ = 'abschlag'
        and festgeschrieben_am is not null and status <> 'storniert';
  end if;

  v_nummer := intern.naechste_nummer(v_r.betrieb_id, 'rechnung', v_r.datum);

  update public.rechnungen r set
    nummer = v_nummer,
    festgeschrieben_am = now(),
    faellig_am = r.datum + coalesce(r.zahlungsziel_tage, v_b.zahlungsziel_tage),
    zahlungsziel_tage = coalesce(r.zahlungsziel_tage, v_b.zahlungsziel_tage),
    abschlaege_netto_cents = v_abschlag_netto,
    abschlaege_ust_cents = v_abschlag_ust,
    status = case when r.brutto_cents - v_abschlag_netto - v_abschlag_ust <= 0 then 'bezahlt' else 'offen' end::public.rechnung_status,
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

-- Storno: erzeugt eine festgeschriebene Stornorechnung mit negierten Mengen
-- und setzt das Original auf storniert.
create function public.rechnung_stornieren(p_rechnung_id uuid, p_grund text default null)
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

  v_nummer := intern.naechste_nummer(v_r.betrieb_id, 'rechnung', current_date);
  insert into public.rechnungen (
    betrieb_id, typ, status, nummer, kunde_id, auftrag_id, storno_von_id, titel, datum,
    leistung_von, leistung_bis, zahlungsziel_tage, faellig_am, vortext, reverse_charge,
    bestellreferenz, leitweg_id, absender, empfaenger, festgeschrieben_am)
  values (
    v_r.betrieb_id, 'storno', 'storniert', v_nummer, v_r.kunde_id, v_r.auftrag_id, v_r.id,
    'Stornorechnung zu ' || v_r.nummer, current_date,
    v_r.leistung_von, v_r.leistung_bis, 0, current_date,
    'Hiermit stornieren wir die Rechnung ' || v_r.nummer || ' vom ' || to_char(v_r.datum, 'DD.MM.YYYY') || '.'
      || case when nullif(trim(coalesce(p_grund, '')), '') is not null then ' Grund: ' || trim(p_grund) else '' end,
    v_r.reverse_charge, v_r.bestellreferenz, v_r.leitweg_id, v_r.absender, v_r.empfaenger, now())
  returning id into v_id;

  insert into public.rechnung_positionen (betrieb_id, rechnung_id, sortierung, art, kurztext, langtext, menge, einheit,
                                         einzelpreis_cents, rabatt_prozent, ust_satz, leistungsart, katalog_id)
  select betrieb_id, v_id, sortierung, art, kurztext, langtext, -menge, einheit,
         einzelpreis_cents, rabatt_prozent, ust_satz, leistungsart, katalog_id
  from public.rechnung_positionen where rechnung_id = p_rechnung_id;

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

-- Nächste Mahnstufe (1 Zahlungserinnerung, 2 Mahnung, 3 letzte Mahnung).
create function public.mahnung_erstellen(p_rechnung_id uuid, p_text text default null, p_frist_tage int default 7)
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
  if v_r.status not in ('offen', 'teilbezahlt') then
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

call intern.rechte_haerten();
