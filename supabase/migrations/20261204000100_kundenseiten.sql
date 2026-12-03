-- Polier · Kundenseiten ohne Anmeldung
-- Abschlussbericht und Bewertung per Link, öffentliche Terminbuchung.
-- Ohne Anmeldung läuft alles über Funktionen mit Token oder Kurzname. Die
-- Tabellen bleiben für anon geschlossen.

-- ---------------------------------------------------------------------------
-- Welche Funktionen ohne Anmeldung aufrufbar sind, steht in einer Liste.
-- rechte_haerten gibt genau diese frei; jede Migration ruft es am Ende auf.
-- ---------------------------------------------------------------------------
create table intern.oeffentliche_funktionen (name text primary key);
insert into intern.oeffentliche_funktionen (name) values
  ('portal_ansicht'), ('portal_angebot_entscheiden'),
  ('portal_bewertung_abgeben'), ('portal_bewertung_google'),
  ('buchung_seite'), ('buchung_zeiten'), ('buchung_anlegen'), ('buchung_ansicht'), ('buchung_stornieren');

create or replace procedure intern.rechte_haerten()
language plpgsql set search_path = ''
as $$
declare
  r record;
begin
  revoke all on all tables in schema public from anon;
  revoke all on all sequences in schema public from anon;
  revoke truncate, references, trigger on all tables in schema public from authenticated;
  for r in
    select p.oid::regprocedure as sig, p.proname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f', 'p')
  loop
    execute format('revoke all on routine %s from public, anon', r.sig);
    execute format('grant execute on routine %s to authenticated, service_role', r.sig);
    if exists (select 1 from intern.oeffentliche_funktionen o where o.name = r.proname) then
      execute format('grant execute on routine %s to anon', r.sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Bewertungen: Der Betrieb fragt per Link, der Kunde gibt Sterne und ein paar
-- Worte. Sterne und Text kommen vom Kunden; der Betrieb liest sie, ändert sie
-- aber nicht.
-- ---------------------------------------------------------------------------
alter table public.betriebe
  add column bewertung_google_url text
    check (bewertung_google_url is null
      or (bewertung_google_url ~ '^https://[^[:space:]]+$' and length(bewertung_google_url) <= 500));

create table public.bewertungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  auftrag_id uuid,
  sterne int check (sterne between 1 and 5),
  text text check (length(text) <= 4000),
  name text check (length(name) <= 120),
  abgegeben_am timestamptz,
  google_geklickt_am timestamptz,
  angefragt_von uuid default public.aktueller_mitarbeiter_id(),
  angefragt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check ((abgegeben_am is null) = (sterne is null)),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (angefragt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (angefragt_von)
);
create index bewertungen_betrieb_idx on public.bewertungen (betrieb_id, angefragt_am desc);
create index bewertungen_auftrag_idx on public.bewertungen (auftrag_id) where auftrag_id is not null;
create index bewertungen_kunde_idx on public.bewertungen (kunde_id);

alter table public.bewertungen enable row level security;
create policy bewertungen_lesen on public.bewertungen for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_buero()));
-- Offene Anfragen zieht das Büro zurück. Eine abgegebene Bewertung löscht nur
-- der Inhaber.
create policy bewertungen_loeschen on public.bewertungen for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and (select public.ist_buero())
    and (abgegeben_am is null or (select public.ist_admin()))
  );

-- ---------------------------------------------------------------------------
-- Abschlussbericht: was der Kunde nach dem Auftrag in die Hand bekommt.
-- Fotos stehen als signierte Adressen im Bericht. Sie werden beim Speichern
-- erzeugt und gelten so lange wie der Link.
--   fotos: [{ "datei_id": "<uuid>", "url": "https://…", "titel": "…" }]
-- ---------------------------------------------------------------------------
create table public.abschlussberichte (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null unique,
  zusammenfassung text check (length(zusammenfassung) <= 8000),
  hinweise text check (length(hinweise) <= 8000),
  leistungen_zeigen boolean not null default true,
  bautagebuch_zeigen boolean not null default false,
  fotos jsonb not null default '[]',
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);

-- Fotos nur aus dem eigenen Ordner im Speicher, keine fremden Adressen: Die
-- Seite des Kunden lädt, was hier steht.
create function intern.abschlussbericht_pruefen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  f jsonb;
  v_muster text := '^https?://[^[:space:]"''<>]+/storage/v1/object/sign/dateien/' || new.betrieb_id::text || '/[^[:space:]"''<>]+$';
begin
  if jsonb_typeof(new.fotos) <> 'array' or jsonb_array_length(new.fotos) > 24 then
    raise exception 'Ein Bericht hat höchstens 24 Fotos.' using errcode = 'P0001';
  end if;
  for f in select * from jsonb_array_elements(new.fotos) loop
    if jsonb_typeof(f) <> 'object'
       or coalesce(f ->> 'url', '') !~ v_muster
       or length(f ->> 'url') > 2000
       or length(coalesce(f ->> 'titel', '')) > 200 then
      raise exception 'Ein Foto im Bericht ist ungültig.' using errcode = 'P0001';
    end if;
  end loop;
  if tg_op = 'UPDATE' then
    new.aktualisiert_am := now();
  end if;
  return new;
end $$;
create trigger abschlussberichte_pruefung before insert or update on public.abschlussberichte
  for each row execute function intern.abschlussbericht_pruefen();
call intern.rls_standard('abschlussberichte', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Kundenlinks zeigen jetzt auch auf einen Auftrag (Abschlussbericht) oder
-- eine Bewertung.
-- ---------------------------------------------------------------------------
alter table public.portal_links
  add column auftrag_id uuid,
  add column bewertung_id uuid,
  add foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  add foreign key (bewertung_id, betrieb_id) references public.bewertungen (id, betrieb_id) on delete cascade;
alter table public.portal_links drop constraint portal_links_check;
alter table public.portal_links add constraint portal_links_ziel_check check (
  (angebot_id is not null)::int + (rechnung_id is not null)::int
    + (auftrag_id is not null)::int + (bewertung_id is not null)::int = 1
);
create index portal_links_auftrag_idx on public.portal_links (auftrag_id) where auftrag_id is not null;
create index portal_links_bewertung_idx on public.portal_links (bewertung_id) where bewertung_id is not null;

-- Bericht freigeben: gibt den gültigen Link zurück oder legt einen an.
create function public.abschlussbericht_freigeben(p_auftrag_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.auftraege;
  v_token text;
begin
  select * into v_a from public.auftraege where id = p_auftrag_id;
  perform intern.buero_pruefen(v_a.betrieb_id);
  if not exists (select 1 from public.abschlussberichte where auftrag_id = p_auftrag_id) then
    raise exception 'Schreib erst den Bericht, dann gib ihn frei.' using errcode = 'P0001';
  end if;
  select token into v_token from public.portal_links
    where auftrag_id = p_auftrag_id and widerrufen_am is null and gueltig_bis > now()
    order by erstellt_am desc limit 1;
  if v_token is null then
    v_token := intern.portal_token();
    insert into public.portal_links (betrieb_id, token, auftrag_id, gueltig_bis, erstellt_von)
      values (v_a.betrieb_id, v_token, p_auftrag_id, now() + interval '180 days', public.aktueller_mitarbeiter_id());
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id, erstellt_von)
      values (v_a.betrieb_id, 'system', 'Abschlussbericht zu ' || v_a.nummer || ' freigegeben',
              v_a.kunde_id, v_a.id, public.aktueller_mitarbeiter_id());
  end if;
  return v_token;
end $$;

-- Bewertung anfragen: zu einem Kunden, auf Wunsch mit Bezug zum Auftrag. Eine
-- offene Anfrage mit gültigem Link wird wiederverwendet.
create function public.bewertung_anfragen(p_kunde_id uuid, p_auftrag_id uuid default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_k public.kunden;
  v_token text;
  v_id uuid;
begin
  select * into v_k from public.kunden where id = p_kunde_id;
  perform intern.buero_pruefen(v_k.betrieb_id);
  if p_auftrag_id is not null and not exists (
    select 1 from public.auftraege where id = p_auftrag_id and betrieb_id = v_k.betrieb_id and kunde_id = p_kunde_id
  ) then
    raise exception 'Der Auftrag gehört nicht zu diesem Kunden.' using errcode = 'P0001';
  end if;

  select l.token into v_token
    from public.bewertungen b
    join public.portal_links l on l.bewertung_id = b.id
    where b.kunde_id = p_kunde_id and b.auftrag_id is not distinct from p_auftrag_id
      and b.abgegeben_am is null and l.widerrufen_am is null and l.gueltig_bis > now()
    order by l.erstellt_am desc limit 1;
  if v_token is not null then
    return v_token;
  end if;

  insert into public.bewertungen (betrieb_id, kunde_id, auftrag_id, angefragt_von)
    values (v_k.betrieb_id, p_kunde_id, p_auftrag_id, public.aktueller_mitarbeiter_id())
    returning id into v_id;
  v_token := intern.portal_token();
  insert into public.portal_links (betrieb_id, token, bewertung_id, gueltig_bis, erstellt_von)
    values (v_k.betrieb_id, v_token, v_id, now() + interval '60 days', public.aktueller_mitarbeiter_id());
  insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id, erstellt_von)
    values (v_k.betrieb_id, 'system', 'Bewertung angefragt', p_kunde_id, p_auftrag_id, public.aktueller_mitarbeiter_id());
  return v_token;
end $$;

-- ---------------------------------------------------------------------------
-- Öffentliche Ansicht: liefert genau das, was der Kunde sehen darf.
-- Angebot und Rechnung wie bisher, dazu Bericht und Bewertung.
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
          'angenommen_am', a.angenommen_am, 'abgelehnt_am', a.abgelehnt_am, 'unterschrift_name', a.unterschrift_name),
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', p.optional) order by p.sortierung, p.id)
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
          'forderung_cents', r.forderung_cents, 'bezahlt_cents', r.bezahlt_cents),
        'kunde', r.empfaenger,
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', false) order by p.sortierung, p.id)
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

create function public.portal_bewertung_abgeben(
  p_token text,
  p_sterne int,
  p_text text default null,
  p_name text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
  v_w public.bewertungen;
  v_text text := nullif(trim(coalesce(p_text, '')), '');
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_kunde text;
begin
  if v_l.id is null or v_l.bewertung_id is null then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  select * into v_w from public.bewertungen where id = v_l.bewertung_id for update;
  if v_w.abgegeben_am is not null then
    raise exception 'Sie haben bereits bewertet. Vielen Dank.' using errcode = 'P0001';
  end if;
  if p_sterne is null or p_sterne < 1 or p_sterne > 5 then
    raise exception 'Bitte wählen Sie ein bis fünf Sterne.' using errcode = 'P0001';
  end if;
  if length(coalesce(v_text, '')) > 4000 or length(coalesce(v_name, '')) > 120 then
    raise exception 'Der Text ist zu lang.' using errcode = 'P0001';
  end if;

  update public.bewertungen
    set sterne = p_sterne, text = v_text, name = v_name, abgegeben_am = now()
    where id = v_w.id;
  select anzeigename into v_kunde from public.kunden where id = v_w.kunde_id;
  insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id)
    values (v_w.betrieb_id, 'portal', 'Bewertung abgegeben: ' || p_sterne || ' von 5 Sternen', v_w.kunde_id, v_w.auftrag_id);
  -- Wer unzufrieden ist, bekommt einen Rückruf.
  if p_sterne <= 3 then
    insert into public.aufgaben (betrieb_id, art, titel, notiz, faellig_am, zugewiesen_an, kunde_id, auftrag_id)
      values (v_w.betrieb_id, 'rueckruf', 'Rückruf nach Bewertung: ' || coalesce(v_kunde, 'Kunde'),
              p_sterne || ' von 5 Sternen' || case when v_text is not null then E'\n' || v_text else '' end,
              current_date, v_w.angefragt_von, v_w.kunde_id, v_w.auftrag_id);
  end if;

  return jsonb_build_object(
    'status', 'abgegeben',
    'google_url', (select bewertung_google_url from public.betriebe where id = v_w.betrieb_id));
end $$;

-- Merkt, dass der Kunde von der Dankesseite zu Google weitergegangen ist.
create function public.portal_bewertung_google(p_token text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
begin
  if v_l.id is null or v_l.bewertung_id is null then
    return;
  end if;
  update public.bewertungen set google_geklickt_am = now()
    where id = v_l.bewertung_id and abgegeben_am is not null and google_geklickt_am is null;
end $$;

-- ---------------------------------------------------------------------------
-- Online-Termine: öffentliche Buchungsseite je Betrieb.
--   zeiten: Wochenplan, Schlüssel 1 (Montag) bis 7 (Sonntag), je Tag bis zu
--   vier Fenster: { "1": [["08:00", "12:00"], ["13:00", "16:00"]], … }
-- Frei ist ein Termin, wenn er in ein Fenster passt und die zuständige Person
-- in der Plantafel samt Puffer nichts anderes hat.
-- ---------------------------------------------------------------------------
create table public.buchungsseiten (
  betrieb_id uuid primary key default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  aktiv boolean not null default false,
  begruessung text check (length(begruessung) <= 1000),
  vorlauf_stunden int not null default 24 check (vorlauf_stunden between 0 and 336),
  horizont_tage int not null default 28 check (horizont_tage between 1 and 90),
  raster_minuten int not null default 30 check (raster_minuten in (15, 30, 60)),
  zeiten jsonb not null default
    '{"1":[["08:00","16:00"]],"2":[["08:00","16:00"]],"3":[["08:00","16:00"]],"4":[["08:00","16:00"]],"5":[["08:00","14:00"]]}',
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);

create function intern.buchungsseite_pruefen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  t record;
  f jsonb;
begin
  if jsonb_typeof(new.zeiten) <> 'object' then
    raise exception 'Der Wochenplan ist ungültig.' using errcode = 'P0001';
  end if;
  for t in select key, value from jsonb_each(new.zeiten) loop
    if t.key !~ '^[1-7]$' or jsonb_typeof(t.value) <> 'array' or jsonb_array_length(t.value) > 4 then
      raise exception 'Der Wochenplan ist ungültig.' using errcode = 'P0001';
    end if;
    for f in select * from jsonb_array_elements(t.value) loop
      if jsonb_typeof(f) <> 'array' or jsonb_array_length(f) <> 2 then
        raise exception 'Der Wochenplan ist ungültig.' using errcode = 'P0001';
      end if;
      if (f ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (f ->> 1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or (f ->> 0) >= (f ->> 1) then
        raise exception 'Im Wochenplan liegt ein Ende vor dem Beginn.' using errcode = 'P0001';
      end if;
    end loop;
  end loop;
  if tg_op = 'UPDATE' then
    new.aktualisiert_am := now();
  end if;
  return new;
end $$;
create trigger buchungsseiten_pruefung before insert or update on public.buchungsseiten
  for each row execute function intern.buchungsseite_pruefen();
call intern.rls_standard('buchungsseiten', 'buero', 'buero');

create table public.terminarten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0 and length(bezeichnung) <= 120),
  beschreibung text check (length(beschreibung) <= 1000),
  art public.termin_art not null default 'besichtigung' check (art in ('besichtigung', 'wartung', 'sonstiges')),
  dauer_minuten int not null default 60 check (dauer_minuten between 15 and 480),
  puffer_minuten int not null default 30 check (puffer_minuten between 0 and 240),
  -- wer den Termin wahrnimmt
  mitarbeiter_id uuid not null,
  -- legt mit der Buchung eine Anfrage in der Pipeline an
  anfrage_anlegen boolean not null default true,
  aktiv boolean not null default true,
  sortierung int not null default 0,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete cascade
);
create index terminarten_betrieb_idx on public.terminarten (betrieb_id, sortierung);
create trigger terminarten_aktualisiert before update on public.terminarten
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('terminarten', 'buero', 'buero');

-- Buchungen entstehen nur über die öffentliche Funktion. Das Büro liest sie.
create table public.buchungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  terminart_id uuid,
  termin_id uuid,
  anfrage_id uuid,
  token text not null unique,
  status text not null default 'gebucht' check (status in ('gebucht', 'storniert')),
  bezeichnung text not null,
  beginn timestamptz not null,
  ende timestamptz not null,
  name text not null,
  email text,
  telefon text,
  strasse text,
  plz text,
  ort text,
  nachricht text,
  storniert_am timestamptz,
  erstellt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (ende > beginn),
  foreign key (terminart_id, betrieb_id) references public.terminarten (id, betrieb_id) on delete set null (terminart_id),
  foreign key (termin_id, betrieb_id) references public.termine (id, betrieb_id) on delete set null (termin_id),
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete set null (anfrage_id)
);
create index buchungen_betrieb_idx on public.buchungen (betrieb_id, beginn desc);
create index buchungen_termin_idx on public.buchungen (termin_id) where termin_id is not null;
call intern.rls_standard('buchungen', 'buero', 'keiner');

-- Die Plantafel führt: Wird der Termin dort verschoben, zieht die Buchung
-- nach. Wird er gelöscht, ist die Buchung abgesagt.
create function intern.termin_buchung_abgleichen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.buchungen set status = 'storniert', storniert_am = now()
      where termin_id = old.id and status = 'gebucht';
    return old;
  end if;
  if (new.beginn, new.ende) is distinct from (old.beginn, old.ende) then
    update public.buchungen set beginn = new.beginn, ende = new.ende
      where termin_id = new.id and status = 'gebucht';
  end if;
  return new;
end $$;
create trigger termine_buchung_loeschen before delete on public.termine
  for each row execute function intern.termin_buchung_abgleichen();
create trigger termine_buchung_verschieben after update of beginn, ende on public.termine
  for each row execute function intern.termin_buchung_abgleichen();

create function intern.buchung_freie_zeiten(p_betrieb_id uuid, p_terminart_id uuid, p_von date, p_bis date)
returns table (beginn timestamptz)
language sql stable set search_path = ''
as $$
  with art as (
    select t.dauer_minuten, t.puffer_minuten, t.mitarbeiter_id
    from public.terminarten t
    where t.id = p_terminart_id and t.betrieb_id = p_betrieb_id and t.aktiv
  ),
  seite as (
    select s.zeiten, s.vorlauf_stunden, s.horizont_tage, s.raster_minuten
    from public.buchungsseiten s
    where s.betrieb_id = p_betrieb_id and s.aktiv
  ),
  tage as (
    select d::date as tag
    from seite s
    cross join lateral generate_series(
      greatest(p_von, (now() at time zone 'Europe/Berlin')::date)::timestamp,
      least(p_bis, (now() at time zone 'Europe/Berlin')::date + s.horizont_tage)::timestamp,
      interval '1 day') d
  ),
  fenster as (
    select t.tag + (f ->> 0)::time as von, t.tag + (f ->> 1)::time as bis
    from tage t
    cross join seite s
    cross join lateral jsonb_array_elements(coalesce(s.zeiten -> (extract(isodow from t.tag)::int)::text, '[]'::jsonb)) f
  ),
  kandidaten as (
    select (k at time zone 'Europe/Berlin') as beginn
    from fenster f
    cross join seite s
    cross join art a
    cross join lateral generate_series(
      f.von, f.bis - make_interval(mins => a.dauer_minuten), make_interval(mins => s.raster_minuten)) k
  )
  select distinct k.beginn
  from kandidaten k
  cross join seite s
  cross join art a
  where k.beginn >= now() + make_interval(hours => s.vorlauf_stunden)
    and not exists (
      select 1
      from public.termine t
      join public.termin_mitarbeiter tm on tm.termin_id = t.id
      where t.betrieb_id = p_betrieb_id and tm.mitarbeiter_id = a.mitarbeiter_id
        and t.beginn < k.beginn + make_interval(mins => a.dauer_minuten + a.puffer_minuten)
        and t.ende > k.beginn - make_interval(mins => a.puffer_minuten))
  order by 1
$$;

-- Was die Buchungsseite zeigt. Null, wenn es sie nicht gibt, sie aus ist oder
-- der Betrieb im Lesemodus steht.
create function public.buchung_seite(p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'betrieb', jsonb_build_object(
      'name', b.name, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
      'telefon', b.telefon, 'email', b.email, 'website', b.website),
    'begruessung', s.begruessung,
    'horizont_tage', s.horizont_tage,
    'terminarten', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'bezeichnung', t.bezeichnung, 'beschreibung', t.beschreibung, 'dauer_minuten', t.dauer_minuten)
        order by t.sortierung, t.bezeichnung)
      from public.terminarten t where t.betrieb_id = s.betrieb_id and t.aktiv), '[]'::jsonb))
  from public.buchungsseiten s
  join public.betriebe b on b.id = s.betrieb_id
  join public.abos a on a.betrieb_id = s.betrieb_id
  where s.slug = lower(trim(coalesce(p_slug, ''))) and s.aktiv and intern.abo_schreibbar(a.status, a.test_endet_am)
$$;

create function public.buchung_zeiten(p_slug text, p_terminart_id uuid, p_von date, p_bis date)
returns table (beginn timestamptz)
language sql stable security definer set search_path = ''
as $$
  select z.beginn
  from public.buchungsseiten s
  join public.abos a on a.betrieb_id = s.betrieb_id
  cross join lateral intern.buchung_freie_zeiten(s.betrieb_id, p_terminart_id, p_von, least(p_bis, p_von + 62)) z
  where s.slug = lower(trim(coalesce(p_slug, ''))) and s.aktiv and intern.abo_schreibbar(a.status, a.test_endet_am)
$$;

-- Bucht einen freien Termin: Eintrag in der Plantafel, Buchung mit Link zum
-- Verwalten, auf Wunsch eine Anfrage in der Pipeline. Gibt das Token zurück.
create function public.buchung_anlegen(
  p_slug text,
  p_terminart_id uuid,
  p_beginn timestamptz,
  p_name text,
  p_email text default null,
  p_telefon text default null,
  p_strasse text default null,
  p_plz text default null,
  p_ort text default null,
  p_nachricht text default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.buchungsseiten;
  v_t public.terminarten;
  v_name text := trim(coalesce(p_name, ''));
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_telefon text := nullif(trim(coalesce(p_telefon, '')), '');
  v_strasse text := nullif(trim(coalesce(p_strasse, '')), '');
  v_plz text := nullif(trim(coalesce(p_plz, '')), '');
  v_ort text := nullif(trim(coalesce(p_ort, '')), '');
  v_nachricht text := nullif(trim(coalesce(p_nachricht, '')), '');
  v_adresse text;
  v_tag date;
  v_ende timestamptz;
  v_anfrage uuid;
  v_termin uuid;
  v_token text;
begin
  select s.* into v_s
    from public.buchungsseiten s
    join public.abos a on a.betrieb_id = s.betrieb_id
    where s.slug = lower(trim(coalesce(p_slug, ''))) and s.aktiv and intern.abo_schreibbar(a.status, a.test_endet_am);
  if not found then
    raise exception 'Die Terminbuchung ist gerade nicht verfügbar.' using errcode = 'P0002';
  end if;
  select * into v_t from public.terminarten
    where id = p_terminart_id and betrieb_id = v_s.betrieb_id and aktiv;
  if not found then
    raise exception 'Diese Terminart gibt es nicht mehr.' using errcode = 'P0002';
  end if;

  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Bitte geben Sie Ihren Namen an.' using errcode = 'P0001';
  end if;
  if v_email is null and v_telefon is null then
    raise exception 'Bitte geben Sie eine E-Mail-Adresse oder eine Telefonnummer an.' using errcode = 'P0001';
  end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'Bitte prüfen Sie die E-Mail-Adresse.' using errcode = 'P0001';
  end if;
  if length(coalesce(v_telefon, '')) > 40 or length(coalesce(v_strasse, '')) > 200 or length(coalesce(v_plz, '')) > 12
     or length(coalesce(v_ort, '')) > 120 or length(coalesce(v_nachricht, '')) > 2000 then
    raise exception 'Eine Angabe ist zu lang.' using errcode = 'P0001';
  end if;
  if p_beginn is null then
    raise exception 'Bitte wählen Sie einen Termin.' using errcode = 'P0001';
  end if;

  -- Eine Buchung nach der anderen je Betrieb: Kein Termin wird doppelt vergeben.
  perform pg_advisory_xact_lock(hashtextextended('buchung:' || v_s.betrieb_id::text, 0));

  -- Bremse gegen Missbrauch: Die Seite ist offen für jeden.
  if (select count(*) from public.buchungen
        where betrieb_id = v_s.betrieb_id and erstellt_am > now() - interval '1 hour') >= 12 then
    raise exception 'Im Moment gehen sehr viele Buchungen ein. Bitte rufen Sie uns an.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.buchungen
        where betrieb_id = v_s.betrieb_id and status = 'gebucht' and beginn > now()
          and ((v_email is not null and email = v_email) or (v_telefon is not null and telefon = v_telefon))) >= 3 then
    raise exception 'Sie haben bereits mehrere Termine gebucht. Bitte rufen Sie uns an.' using errcode = 'P0001';
  end if;

  v_tag := (p_beginn at time zone 'Europe/Berlin')::date;
  if not exists (
    select 1 from intern.buchung_freie_zeiten(v_s.betrieb_id, v_t.id, v_tag, v_tag) z where z.beginn = p_beginn
  ) then
    raise exception 'Dieser Termin ist leider nicht mehr frei. Bitte wählen Sie einen anderen.' using errcode = 'P0001';
  end if;

  v_ende := p_beginn + make_interval(mins => v_t.dauer_minuten);
  v_adresse := nullif(trim(concat_ws(', ', v_strasse, nullif(trim(concat_ws(' ', v_plz, v_ort)), ''))), '');

  if v_t.anfrage_anlegen then
    insert into public.anfragen (betrieb_id, titel, beschreibung, kontakt_name, kontakt_email, kontakt_telefon, ort,
                                 status, quelle, besichtigung_am, zustaendig_id)
      values (v_s.betrieb_id, v_t.bezeichnung || ' · ' || v_name, v_nachricht, v_name, v_email, v_telefon, v_adresse,
              'besichtigung', 'website', p_beginn, v_t.mitarbeiter_id)
      returning id into v_anfrage;
  end if;

  insert into public.termine (betrieb_id, art, titel, anfrage_id, beginn, ende, ort, notiz)
    values (v_s.betrieb_id, v_t.art, v_t.bezeichnung || ' · ' || v_name, v_anfrage, p_beginn, v_ende, v_adresse,
            nullif(concat_ws(E'\n',
              'Online gebucht',
              case when v_telefon is not null then 'Telefon: ' || v_telefon end,
              case when v_email is not null then 'E-Mail: ' || v_email end,
              v_nachricht), ''))
    returning id into v_termin;
  insert into public.termin_mitarbeiter (termin_id, mitarbeiter_id, betrieb_id)
    values (v_termin, v_t.mitarbeiter_id, v_s.betrieb_id);

  v_token := intern.portal_token();
  insert into public.buchungen (betrieb_id, terminart_id, termin_id, anfrage_id, token, bezeichnung, beginn, ende,
                                name, email, telefon, strasse, plz, ort, nachricht)
    values (v_s.betrieb_id, v_t.id, v_termin, v_anfrage, v_token, v_t.bezeichnung, p_beginn, v_ende,
            v_name, v_email, v_telefon, v_strasse, v_plz, v_ort, v_nachricht);

  if v_anfrage is not null then
    insert into public.aktivitaeten (betrieb_id, art, text, anfrage_id)
      values (v_s.betrieb_id, 'portal',
              'Online-Termin gebucht: ' || v_t.bezeichnung || ' am '
                || to_char(p_beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI'),
              v_anfrage);
  end if;
  return v_token;
end $$;

-- Was der Kunde unter seinem Link sieht.
create function public.buchung_ansicht(p_token text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'status', u.status,
    'bezeichnung', u.bezeichnung,
    'beginn', u.beginn,
    'ende', u.ende,
    'name', u.name,
    'adresse', nullif(trim(concat_ws(', ', u.strasse, nullif(trim(concat_ws(' ', u.plz, u.ort)), ''))), ''),
    'stornierbar', u.status = 'gebucht' and u.beginn > now(),
    'slug', (select s.slug from public.buchungsseiten s where s.betrieb_id = u.betrieb_id and s.aktiv),
    'betrieb', jsonb_build_object(
      'name', b.name, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
      'telefon', b.telefon, 'email', b.email, 'website', b.website))
  from public.buchungen u
  join public.betriebe b on b.id = u.betrieb_id
  where length(coalesce(p_token, '')) >= 20 and u.token = p_token
$$;

create function intern.buchung_absagen(p_buchung public.buchungen, p_text text)
returns void language plpgsql set search_path = ''
as $$
begin
  update public.buchungen set status = 'storniert', storniert_am = now() where id = p_buchung.id;
  if p_buchung.termin_id is not null then
    delete from public.termine where id = p_buchung.termin_id;
  end if;
  if p_buchung.anfrage_id is not null then
    insert into public.aktivitaeten (betrieb_id, art, text, anfrage_id)
      values (p_buchung.betrieb_id, 'portal',
              p_text || ': ' || p_buchung.bezeichnung || ' am '
                || to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI'),
              p_buchung.anfrage_id);
  end if;
end $$;

-- Absage durch den Kunden, solange der Termin in der Zukunft liegt.
create function public.buchung_stornieren(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.buchungen;
begin
  if length(coalesce(p_token, '')) < 20 then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  select * into v_b from public.buchungen where token = p_token for update;
  if not found then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  if v_b.status = 'storniert' then
    return jsonb_build_object('status', 'storniert');
  end if;
  if v_b.beginn <= now() then
    raise exception 'Der Termin liegt in der Vergangenheit.' using errcode = 'P0001';
  end if;
  perform intern.buchung_absagen(v_b, 'Online-Termin vom Kunden abgesagt');
  return jsonb_build_object('status', 'storniert');
end $$;

-- Absage durch das Büro.
create function public.buchung_absagen(p_buchung_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.buchungen;
begin
  select * into v_b from public.buchungen where id = p_buchung_id for update;
  perform intern.buero_pruefen(v_b.betrieb_id);
  if v_b.status = 'gebucht' then
    perform intern.buchung_absagen(v_b, 'Online-Termin vom Betrieb abgesagt');
  end if;
end $$;

call intern.rechte_haerten();
