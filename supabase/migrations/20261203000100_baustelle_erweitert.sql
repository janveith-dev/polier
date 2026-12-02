-- Polier · Baustelle erweitert
-- Fahrzeuge und Geräte, Subunternehmer mit Nachweisen und Einsätzen,
-- Protokolle mit Vorlagen, Gewährleistung ohne Auftrag, Angaben zum Objekt.
-- Dazu: Dateien zu Büro-Vorgängen sind für Monteure nicht mehr lesbar.

-- ---------------------------------------------------------------------------
-- Objekte: Typ und Baujahr
-- ---------------------------------------------------------------------------
alter table public.objekte
  add column objekttyp text check (objekttyp in ('einfamilienhaus', 'mehrfamilienhaus', 'wohnung', 'gewerbe', 'oeffentlich', 'sonstiges')),
  add column baujahr int check (baujahr between 1500 and 2100);

-- ---------------------------------------------------------------------------
-- Fahrzeuge und Geräte
-- ---------------------------------------------------------------------------
create table public.fahrzeuge (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null default 'fahrzeug' check (art in ('fahrzeug', 'geraet')),
  name text not null check (length(trim(name)) > 0),
  -- Kennzeichen beim Fahrzeug, Inventarnummer beim Gerät
  kennzeichen text,
  status text not null default 'verfuegbar' check (status in ('verfuegbar', 'in_wartung', 'ausgemustert')),
  -- Hauptuntersuchung, UVV oder Geräteprüfung
  pruefung_bis date,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index fahrzeuge_betrieb_idx on public.fahrzeuge (betrieb_id);
create trigger fahrzeuge_aktualisiert before update on public.fahrzeuge
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('fahrzeuge', 'alle', 'buero');

-- Plantafel: ein Termin kann ein Fahrzeug oder Gerät belegen.
alter table public.termine
  add column fahrzeug_id uuid,
  add foreign key (fahrzeug_id, betrieb_id) references public.fahrzeuge (id, betrieb_id) on delete set null (fahrzeug_id);
create index termine_fahrzeug_idx on public.termine (fahrzeug_id) where fahrzeug_id is not null;

-- Urlaub und Krankheit als eigene Arten neben der allgemeinen Abwesenheit.
alter type public.termin_art add value if not exists 'urlaub';
alter type public.termin_art add value if not exists 'krankheit';

-- ---------------------------------------------------------------------------
-- Subunternehmer
-- ---------------------------------------------------------------------------
create table public.subunternehmer (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  ansprechpartner text,
  gewerk text,
  strasse text,
  plz text,
  ort text,
  telefon text,
  email text,
  ust_id text,
  steuernummer text,
  stundensatz_cents bigint check (stundensatz_cents >= 0),
  notiz text,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index subunternehmer_betrieb_idx on public.subunternehmer (betrieb_id);
create trigger subunternehmer_aktualisiert before update on public.subunternehmer
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('subunternehmer', 'buero', 'buero');

-- Nachweise mit Ablaufdatum. Wer Subunternehmer ohne gültige Freistellung
-- nach § 48b EStG bezahlt, haftet für deren Bauabzugsteuer.
create table public.subunternehmer_nachweise (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  subunternehmer_id uuid not null,
  art text not null check (art in ('freistellung_48b', 'a1', 'unbedenklichkeit', 'haftpflicht', 'gewerbeanmeldung', 'sonstiges')),
  bezeichnung text,
  ausgestellt_am date,
  gueltig_bis date,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (gueltig_bis is null or ausgestellt_am is null or gueltig_bis >= ausgestellt_am),
  foreign key (subunternehmer_id, betrieb_id) references public.subunternehmer (id, betrieb_id) on delete cascade
);
create index subunternehmer_nachweise_sub_idx on public.subunternehmer_nachweise (subunternehmer_id);
create trigger subunternehmer_nachweise_aktualisiert before update on public.subunternehmer_nachweise
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('subunternehmer_nachweise', 'buero', 'buero');

-- Einsätze auf Aufträgen mit Soll und Ist. Wer Einsätze hat, wird inaktiv
-- gesetzt statt gelöscht.
create table public.subunternehmer_einsaetze (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  subunternehmer_id uuid not null,
  auftrag_id uuid not null,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  status text not null default 'geplant' check (status in ('geplant', 'laufend', 'abgeschlossen')),
  soll_cents bigint not null default 0 check (soll_cents >= 0),
  ist_cents bigint not null default 0 check (ist_cents >= 0),
  stunden_soll numeric(8, 2) check (stunden_soll >= 0),
  stunden_ist numeric(8, 2) check (stunden_ist >= 0),
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  constraint subunternehmer_einsaetze_sub_fkey foreign key (subunternehmer_id, betrieb_id)
    references public.subunternehmer (id, betrieb_id) on delete restrict,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade
);
create index subunternehmer_einsaetze_sub_idx on public.subunternehmer_einsaetze (subunternehmer_id);
create index subunternehmer_einsaetze_auftrag_idx on public.subunternehmer_einsaetze (auftrag_id);
create trigger subunternehmer_einsaetze_aktualisiert before update on public.subunternehmer_einsaetze
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('subunternehmer_einsaetze', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Protokolle
-- Eine Vorlage beschreibt die Felder. Das Protokoll nimmt beim Anlegen eine
-- Kopie der Felder mit: Ändert jemand später die Vorlage, bleibt das
-- unterschriebene Protokoll, wie es war.
--   felder: [{ "schluessel", "label", "typ": text|zahl|ja_nein|auswahl|datum|notiz,
--              "einheit"?, "optionen"?: [..], "pflicht"?: bool, "abschnitt"? }]
--   werte:  { "<schluessel>": Wert }
--   maengel: [{ "id", "beschreibung", "frist"?, "behoben": bool }]
-- ---------------------------------------------------------------------------
create table public.protokoll_vorlagen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  beschreibung text,
  gewerk public.gewerk,
  felder jsonb not null default '[]' check (jsonb_typeof(felder) = 'array'),
  mit_maengelliste boolean not null default true,
  aktiv boolean not null default true,
  sortierung int not null default 0,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index protokoll_vorlagen_betrieb_idx on public.protokoll_vorlagen (betrieb_id);
create trigger protokoll_vorlagen_aktualisiert before update on public.protokoll_vorlagen
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('protokoll_vorlagen', 'alle', 'buero');

create table public.protokolle (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  vorlage_id uuid,
  auftrag_id uuid,
  kunde_id uuid,
  objekt_id uuid,
  titel text not null check (length(trim(titel)) > 0),
  status text not null default 'entwurf' check (status in ('entwurf', 'abgeschlossen')),
  durchgefuehrt_am date not null default current_date,
  felder jsonb not null default '[]' check (jsonb_typeof(felder) = 'array'),
  werte jsonb not null default '{}' check (jsonb_typeof(werte) = 'object'),
  mit_maengelliste boolean not null default true,
  maengel jsonb not null default '[]' check (jsonb_typeof(maengel) = 'array'),
  monteur_name text,
  -- Nur ein gezeichnetes PNG, keine fremde Adresse: das Bild landet im <img> der Kollegen.
  monteur_unterschrift text check (monteur_unterschrift is null
    or (length(monteur_unterschrift) <= 400000 and monteur_unterschrift like 'data:image/png;base64,%')),
  kunde_name text,
  -- Nur ein gezeichnetes PNG, keine fremde Adresse: das Bild landet im <img> der Kollegen.
  kunde_unterschrift text check (kunde_unterschrift is null
    or (length(kunde_unterschrift) <= 400000 and kunde_unterschrift like 'data:image/png;base64,%')),
  portal_sichtbar boolean not null default false,
  abgeschlossen_am timestamptz,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check ((status = 'abgeschlossen') = (abgeschlossen_am is not null)),
  foreign key (vorlage_id, betrieb_id) references public.protokoll_vorlagen (id, betrieb_id) on delete set null (vorlage_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete set null (kunde_id),
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index protokolle_betrieb_idx on public.protokolle (betrieb_id, durchgefuehrt_am desc);
create index protokolle_auftrag_idx on public.protokolle (auftrag_id) where auftrag_id is not null;

-- Abschließen setzt den Zeitstempel. Danach steht der Inhalt fest: Nur das
-- Büro öffnet ein Protokoll wieder. Die Mängelliste lebt weiter, damit
-- behobene Mängel abgehakt werden können.
create function intern.protokoll_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    new.abgeschlossen_am := case when new.status = 'abgeschlossen' then now() else null end;
    return new;
  end if;

  if old.status = 'abgeschlossen' then
    if new.status = 'entwurf' then
      if v_api and not public.ist_buero() then
        raise exception 'Ein abgeschlossenes Protokoll öffnet nur das Büro wieder.' using errcode = '42501';
      end if;
      new.abgeschlossen_am := null;
    else
      if (new.titel, new.durchgefuehrt_am, new.felder, new.werte, new.mit_maengelliste,
          new.monteur_name, new.monteur_unterschrift, new.kunde_name, new.kunde_unterschrift,
          new.vorlage_id, new.auftrag_id, new.kunde_id, new.objekt_id)
         is distinct from
         (old.titel, old.durchgefuehrt_am, old.felder, old.werte, old.mit_maengelliste,
          old.monteur_name, old.monteur_unterschrift, old.kunde_name, old.kunde_unterschrift,
          old.vorlage_id, old.auftrag_id, old.kunde_id, old.objekt_id) then
        raise exception 'Das Protokoll ist abgeschlossen. Zum Ändern erst wieder öffnen.' using errcode = 'P0001';
      end if;
      if v_api and new.portal_sichtbar is distinct from old.portal_sichtbar and not public.ist_buero() then
        raise exception 'Die Freigabe fürs Kundenportal setzt das Büro.' using errcode = '42501';
      end if;
      new.abgeschlossen_am := old.abgeschlossen_am;
    end if;
  elsif new.status = 'abgeschlossen' then
    new.abgeschlossen_am := now();
  else
    new.abgeschlossen_am := null;
  end if;

  new.aktualisiert_am := now();
  return new;
end $$;
create trigger protokolle_pflege before insert or update on public.protokolle
  for each row execute function intern.protokoll_pflegen();

-- Monteure füllen Protokolle aus. Löschen darf das Büro alles, Monteure nur
-- eigene Entwürfe.
call intern.rls_standard('protokolle', 'alle', 'alle');
drop policy protokolle_loeschen on public.protokolle;
create policy protokolle_loeschen on public.protokolle for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and (
      (select public.ist_buero())
      or (status = 'entwurf' and erstellt_von = (select public.aktueller_mitarbeiter_id()))
    )
  );

-- ---------------------------------------------------------------------------
-- Gewährleistung ohne Auftrag in Polier (Altaufträge, übernommene Objekte).
-- Für Aufträge mit Abnahme steht die Frist am Auftrag selbst.
-- ---------------------------------------------------------------------------
create table public.gewaehrleistungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  objekt_id uuid,
  gegenstand text not null check (length(trim(gegenstand)) > 0),
  abnahme_am date not null,
  grundlage public.gewaehrleistung_grundlage not null default 'bgb',
  frist_bis date not null,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (frist_bis >= abnahme_am),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id)
);
create index gewaehrleistungen_betrieb_idx on public.gewaehrleistungen (betrieb_id, frist_bis);
create trigger gewaehrleistungen_aktualisiert before update on public.gewaehrleistungen
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('gewaehrleistungen', 'alle', 'buero');

-- Beide Quellen in einer Liste. Läuft mit den Rechten des Aufrufers, RLS der
-- Grundtabellen gilt also weiter.
create view public.gewaehrleistung_uebersicht
with (security_invoker = true) as
  select
    a.id,
    'auftrag'::text as quelle,
    a.betrieb_id,
    a.id as auftrag_id,
    a.nummer as auftrag_nummer,
    a.kunde_id,
    k.anzeigename as kunde_name,
    a.objekt_id,
    a.titel as gegenstand,
    a.abnahme_am,
    a.gewaehrleistung_grundlage as grundlage,
    a.gewaehrleistung_ende as frist_bis,
    null::text as notiz,
    (select count(*)::int from public.maengel m where m.auftrag_id = a.id and m.behoben_am is null) as maengel_offen
  from public.auftraege a
  join public.kunden k on k.id = a.kunde_id
  where a.abnahme_am is not null and a.gewaehrleistung_ende is not null
  union all
  select
    g.id,
    'manuell'::text,
    g.betrieb_id,
    null::uuid,
    null::text,
    g.kunde_id,
    k.anzeigename,
    g.objekt_id,
    g.gegenstand,
    g.abnahme_am,
    g.grundlage,
    g.frist_bis,
    g.notiz,
    0
  from public.gewaehrleistungen g
  join public.kunden k on k.id = g.kunde_id;

-- ---------------------------------------------------------------------------
-- Dateien: neue Bezüge, und Büro-Vorgänge bleiben beim Büro.
-- Der Pfad im Bucket lautet <betrieb>/<bezug>/<bezug_id>/<datei>. Die Regeln
-- am Bucket lesen den Bezug aus dem Pfad, deshalb muss er dort stimmen.
-- ---------------------------------------------------------------------------
alter table public.dateien drop constraint dateien_bezug_check;
alter table public.dateien add constraint dateien_bezug_check check (
  bezug in (
    'betrieb', 'kunde', 'objekt', 'anfrage', 'angebot', 'auftrag', 'bautagebuch', 'mangel', 'rechnung',
    'aufmass', 'aufmass_raum',
    'fahrzeug', 'protokoll', 'subunternehmer', 'subunternehmer_nachweis', 'eingangsrechnung', 'bestellung'
  )
);
alter table public.dateien add constraint dateien_pfad_bezug_check
  check (split_part(pfad, '/', 2) = bezug and split_part(pfad, '/', 3) = bezug_id::text);

-- Was Monteure nichts angeht: Angebote, Rechnungen, Anfragen, Einkauf,
-- Subunternehmer.
create function public.datei_bezug_sichtbar(p_bezug text)
returns boolean
language sql stable set search_path = ''
as $$
  select p_bezug not in ('anfrage', 'angebot', 'rechnung', 'subunternehmer', 'subunternehmer_nachweis', 'eingangsrechnung', 'bestellung')
      or (select public.ist_buero())
$$;

drop policy dateien_lesen on public.dateien;
create policy dateien_lesen on public.dateien for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and public.datei_bezug_sichtbar(bezug));

drop policy dateien_anlegen on public.dateien;
create policy dateien_anlegen on public.dateien for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and erstellt_von = (select public.aktueller_mitarbeiter_id())
    and public.datei_bezug_sichtbar(bezug)
  );

drop policy dateien_lesen on storage.objects;
create policy dateien_lesen on storage.objects for select to authenticated
  using (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and public.datei_bezug_sichtbar((storage.foldername(name))[2])
  );

drop policy dateien_hochladen on storage.objects;
create policy dateien_hochladen on storage.objects for insert to authenticated
  with check (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and (select public.betrieb_schreibbar())
    and public.datei_bezug_sichtbar((storage.foldername(name))[2])
  );

drop policy dateien_loeschen on storage.objects;
create policy dateien_loeschen on storage.objects for delete to authenticated
  using (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and (select public.betrieb_schreibbar())
    and public.datei_bezug_sichtbar((storage.foldername(name))[2])
    and ((select public.ist_buero()) or owner_id = (select auth.uid())::text)
  );

create trigger fahrzeuge_dateien after delete on public.fahrzeuge
  for each row execute function intern.dateien_aufraeumen('fahrzeug');
create trigger protokolle_dateien after delete on public.protokolle
  for each row execute function intern.dateien_aufraeumen('protokoll');
create trigger subunternehmer_dateien after delete on public.subunternehmer
  for each row execute function intern.dateien_aufraeumen('subunternehmer');
create trigger subunternehmer_nachweise_dateien after delete on public.subunternehmer_nachweise
  for each row execute function intern.dateien_aufraeumen('subunternehmer_nachweis');

call intern.rechte_haerten();

-- Das Kundenportal bleibt ohne Anmeldung erreichbar (rechte_haerten setzt
-- alle Funktionen zurück).
grant execute on function public.portal_ansicht(text) to anon;
grant execute on function public.portal_angebot_entscheiden(text, boolean, text, text) to anon;
