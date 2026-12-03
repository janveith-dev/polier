-- Welle 2: Stammdaten und Dashboard.
--
--   * Reverse Charge am Kunden: Rechnungen für Bauleistende starten mit
--     Steuerschuldumkehr, ihre Positionen mit 0 % Umsatzsteuer.
--   * Eigene Felder an Kunden, Objekten und Aufträgen.
--   * Einstellungen je Mitarbeiter (Ansicht und Kacheln des Dashboards).
--   * Kennzahlen für einen frei gewählten Zeitraum, Zahlungsmoral je Kunde.
--   * Die Vorschau eines Kundenlinks aus dem Büro zählt nicht als Besuch.

-- ---------------------------------------------------------------------------
-- Reverse Charge (§ 13b UStG) als Eigenschaft des Kunden
-- ---------------------------------------------------------------------------
alter table public.kunden
  add column reverse_charge boolean not null default false;

comment on column public.kunden.reverse_charge is
  'Der Kunde schuldet die Umsatzsteuer selbst (§ 13b UStG). Vorgabe für neue Rechnungen.';

-- Neue Rechnungen übernehmen die Vorgabe. Storno und Gutschrift folgen ihrer
-- Rechnung, nicht dem heutigen Stand des Kunden.
create function intern.rechnung_kundenvorgaben()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.storno_von_id is null and new.bezug_rechnung_id is null and not new.reverse_charge then
    new.reverse_charge := coalesce((
      select k.reverse_charge from public.kunden k
      where k.id = new.kunde_id and k.betrieb_id = new.betrieb_id), false);
  end if;
  return new;
end $$;

create trigger rechnungen_kundenvorgaben before insert on public.rechnungen
  for each row execute function intern.rechnung_kundenvorgaben();

-- In einem Entwurf mit Steuerschuldumkehr trägt keine Position Umsatzsteuer.
create function intern.rechnung_position_steuerfrei()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.art = 'position' and new.ust_satz <> 0 and exists (
    select 1 from public.rechnungen r
    where r.id = new.rechnung_id and r.reverse_charge and r.festgeschrieben_am is null) then
    new.ust_satz := 0;
  end if;
  return new;
end $$;

create trigger rechnung_positionen_steuerfrei before insert or update of ust_satz on public.rechnung_positionen
  for each row execute function intern.rechnung_position_steuerfrei();

create function intern.rechnung_steuerschuld_umstellen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.reverse_charge and not old.reverse_charge and new.festgeschrieben_am is null then
    update public.rechnung_positionen set ust_satz = 0
    where rechnung_id = new.id and art = 'position' and ust_satz <> 0;
  end if;
  return null;
end $$;

create trigger rechnungen_steuerschuld after update of reverse_charge on public.rechnungen
  for each row execute function intern.rechnung_steuerschuld_umstellen();

-- ---------------------------------------------------------------------------
-- Eigene Felder: Der Betrieb legt fest, was er zusätzlich festhalten will.
-- Die Werte liegen als flaches Objekt { schluessel: wert } an der Zeile.
-- ---------------------------------------------------------------------------
create table public.eigene_felder (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bereich text not null check (bereich in ('kunde', 'objekt', 'auftrag')),
  schluessel text not null check (schluessel ~ '^[a-z][a-z0-9_]{0,39}$'),
  bezeichnung text not null check (length(trim(bezeichnung)) between 1 and 60),
  typ text not null default 'text' check (typ in ('text', 'zahl', 'datum', 'ja_nein', 'auswahl')),
  -- Auswahlwerte als Liste von Texten.
  optionen jsonb not null default '[]'
    check (jsonb_typeof(optionen) = 'array' and jsonb_array_length(optionen) <= 50 and length(optionen::text) <= 4000),
  hilfe text check (length(hilfe) <= 200),
  sortierung int not null default 0,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (betrieb_id, bereich, schluessel),
  check (typ <> 'auswahl' or jsonb_array_length(optionen) > 0)
);
create index eigene_felder_betrieb_idx on public.eigene_felder (betrieb_id, bereich, sortierung);
create trigger eigene_felder_aktualisiert before update on public.eigene_felder
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('eigene_felder', 'alle', 'admin');

-- Der Schlüssel hängt an den gespeicherten Werten und bleibt deshalb stehen.
create function intern.eigenes_feld_pruefen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.schluessel <> old.schluessel or new.bereich <> old.bereich then
      raise exception 'Schlüssel und Bereich eines Felds bleiben, wie sie sind. Leg ein neues Feld an.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if (select count(*) from public.eigene_felder f
      where f.betrieb_id = new.betrieb_id and f.bereich = new.bereich) >= 30 then
    raise exception 'Mehr als 30 eigene Felder je Bereich sind nicht vorgesehen.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger eigene_felder_pruefen before insert or update on public.eigene_felder
  for each row execute function intern.eigenes_feld_pruefen();

alter table public.objekte add column felder jsonb not null default '{}';
alter table public.auftraege add column felder jsonb not null default '{}';

-- Flach und klein: Text, Zahl, Ja/Nein oder leer je Schlüssel. Der Pfad läuft
-- im strengen Modus, damit Listen nicht stillschweigend ausgepackt werden.
alter table public.kunden add constraint kunden_felder_check check (
  jsonb_typeof(felder) = 'object' and length(felder::text) <= 8000
  and not jsonb_path_exists(felder, 'strict $.* ? (@.type() == "object" || @.type() == "array")', '{}', true));
alter table public.objekte add constraint objekte_felder_check check (
  jsonb_typeof(felder) = 'object' and length(felder::text) <= 8000
  and not jsonb_path_exists(felder, 'strict $.* ? (@.type() == "object" || @.type() == "array")', '{}', true));
alter table public.auftraege add constraint auftraege_felder_check check (
  jsonb_typeof(felder) = 'object' and length(felder::text) <= 8000
  and not jsonb_path_exists(felder, 'strict $.* ? (@.type() == "object" || @.type() == "array")', '{}', true));

-- ---------------------------------------------------------------------------
-- Einstellungen je Mitarbeiter. Kein Geschäftsvorfall, deshalb auch im
-- Lesemodus änderbar; jeder sieht und ändert nur die eigene Zeile.
-- ---------------------------------------------------------------------------
create table public.mitarbeiter_einstellungen (
  mitarbeiter_id uuid primary key default public.aktueller_mitarbeiter_id(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  -- { ansicht, zeitraum, aus: [kachel, ...], reihenfolge: [kachel, ...] }
  dashboard jsonb not null default '{}'
    check (jsonb_typeof(dashboard) = 'object' and length(dashboard::text) <= 8000),
  aktualisiert_am timestamptz not null default now(),
  foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete cascade
);
create trigger mitarbeiter_einstellungen_aktualisiert before update on public.mitarbeiter_einstellungen
  for each row execute function intern.aktualisiert_setzen();

alter table public.mitarbeiter_einstellungen enable row level security;
create policy mitarbeiter_einstellungen_lesen on public.mitarbeiter_einstellungen for select to authenticated
  using (mitarbeiter_id = (select public.aktueller_mitarbeiter_id()));
create policy mitarbeiter_einstellungen_anlegen on public.mitarbeiter_einstellungen for insert to authenticated
  with check (mitarbeiter_id = (select public.aktueller_mitarbeiter_id())
              and betrieb_id = (select public.aktueller_betrieb_id()));
create policy mitarbeiter_einstellungen_aendern on public.mitarbeiter_einstellungen for update to authenticated
  using (mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  with check (mitarbeiter_id = (select public.aktueller_mitarbeiter_id())
              and betrieb_id = (select public.aktueller_betrieb_id()));

-- ---------------------------------------------------------------------------
-- Dashboard: Kennzahlen eines Zeitraums. SECURITY INVOKER wie
-- dashboard_kennzahlen: Es zählt nur, was der Aufrufer lesen darf.
-- ---------------------------------------------------------------------------
create function public.dashboard_zeitraum(p_von date, p_bis date)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'umsatz_cents', (
      select coalesce(sum(netto_cents - abschlaege_netto_cents), 0) from public.rechnungen
      where festgeschrieben_am is not null and datum between p_von and p_bis),
    'zahlungseingang_cents', (
      select coalesce(sum(z.betrag_cents), 0) from public.zahlungen z
      where z.datum between p_von and p_bis and z.art not in ('skonto', 'verrechnung')),
    'skonto_cents', (
      select coalesce(sum(z.betrag_cents), 0) from public.zahlungen z
      where z.datum between p_von and p_bis and z.art = 'skonto'),
    'kosten_cents', (
      select coalesce(sum(e.netto_cents), 0) from public.eingangsrechnungen e
      where e.rechnungsdatum between p_von and p_bis),
    'angebote_versendet', (
      select count(*) from public.angebote
      where archiviert_am is null and (versendet_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'angebote_versendet_cents', (
      select coalesce(sum(netto_cents), 0) from public.angebote
      where archiviert_am is null and (versendet_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'angebote_angenommen', (
      select count(*) from public.angebote
      where archiviert_am is null and (angenommen_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'angebote_angenommen_cents', (
      select coalesce(sum(netto_cents), 0) from public.angebote
      where archiviert_am is null and (angenommen_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'angebote_abgelehnt', (
      select count(*) from public.angebote
      where archiviert_am is null and (abgelehnt_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'anfragen_neu', (
      select count(*) from public.anfragen
      where (eingegangen_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'auftraege_neu', (
      select count(*) from public.auftraege
      where (erstellt_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'auftraege_abgeschlossen', (
      select count(*) from public.auftraege
      where (abgeschlossen_am at time zone 'Europe/Berlin')::date between p_von and p_bis),
    'arbeitsminuten', (
      select coalesce(sum(minuten), 0) from public.zeiten
      where (beginn at time zone 'Europe/Berlin')::date between p_von and p_bis)
  )
$$;

-- Zahlungsmoral: wie lange Kunden bis zur Zahlung brauchen und wie weit sie
-- dabei über dem Zahlungsziel liegen. Grundlage sind bezahlte Rechnungen.
create function public.zahlungsmoral(p_monate int default 12)
returns table (kunde_id uuid, kunde text, rechnungen int, tage_bis_zahlung numeric, tage_ueber_ziel numeric, offen_cents bigint)
language sql stable set search_path = ''
as $$
  with bezahlt as (
    select r.kunde_id, r.datum, r.faellig_am,
           (select max(z.datum) from public.zahlungen z where z.rechnung_id = r.id) as bezahlt_am
    from public.rechnungen r
    where r.status = 'bezahlt' and r.typ not in ('storno', 'gutschrift') and r.festgeschrieben_am is not null
      and r.datum >= current_date - make_interval(months => greatest(least(p_monate, 60), 1))
  ), je_kunde as (
    select b.kunde_id, count(*)::int as rechnungen,
           round(avg(b.bezahlt_am - b.datum), 1) as tage_bis_zahlung,
           round(avg(greatest(b.bezahlt_am - coalesce(b.faellig_am, b.datum), 0)), 1) as tage_ueber_ziel
    from bezahlt b where b.bezahlt_am is not null
    group by b.kunde_id
  )
  select k.id, k.anzeigename, j.rechnungen, j.tage_bis_zahlung, j.tage_ueber_ziel,
         coalesce((
           select sum(o.forderung_cents - o.bezahlt_cents) from public.rechnungen o
           where o.kunde_id = k.id and o.status in ('offen', 'teilbezahlt') and o.typ <> 'gutschrift'), 0)::bigint
  from je_kunde j join public.kunden k on k.id = j.kunde_id
  order by j.tage_ueber_ziel desc, j.rechnungen desc, k.anzeigename
  limit 50
$$;

-- ---------------------------------------------------------------------------
-- Aktivitäten: Wer sie ausgelöst hat, steht nur dabei, wenn er zum Betrieb
-- gehört. Öffnet ein Kunde seinen Link, während er selbst bei Polier in einem
-- anderen Betrieb angemeldet ist, bleibt der Urheber leer, statt dass die
-- Vorgabe der Spalte einen fremden Mitarbeiter einträgt und der Aufruf an der
-- Fremdschlüsselprüfung scheitert.
-- ---------------------------------------------------------------------------
create function intern.aktivitaet_urheber()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.erstellt_von is not null and not exists (
    select 1 from public.mitarbeiter m
    where m.id = new.erstellt_von and m.betrieb_id = new.betrieb_id) then
    new.erstellt_von := null;
  end if;
  return new;
end $$;

create trigger aktivitaeten_urheber before insert on public.aktivitaeten
  for each row execute function intern.aktivitaet_urheber();

-- ---------------------------------------------------------------------------
-- Kundenportal: Öffnet ein angemeldeter Mitarbeiter des Betriebs den Link
-- (Vorschau), zählt das nicht als Besuch des Kunden.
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
  v_vorschau boolean;
begin
  if v_l.id is null then
    return null;
  end if;
  v_vorschau := exists (
    select 1 from public.mitarbeiter m
    where m.betrieb_id = v_l.betrieb_id and m.user_id = (select auth.uid()) and m.aktiv);
  v_erstmals := v_l.erstmals_geoeffnet_am is null and not v_vorschau;
  if not v_vorschau then
    update public.portal_links set
      aufrufe = aufrufe + 1,
      erstmals_geoeffnet_am = coalesce(erstmals_geoeffnet_am, now()),
      zuletzt_geoeffnet_am = now()
    where id = v_l.id;
  end if;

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
