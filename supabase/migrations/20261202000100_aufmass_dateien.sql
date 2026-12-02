-- Polier · Aufmaß und Dateien
-- Raumweises Aufmaß mit Abzügen als Grundlage für das Blitzangebot.
-- Dateien (Fotos, PDFs) an Aufmaß und Raum, strengere Löschrechte und
-- Aufräumen der Verweise, wenn der zugehörige Datensatz gelöscht wird.

-- ---------------------------------------------------------------------------
-- Aufmaß. Alle Rollen messen: Der Monteur nimmt vor Ort auf, das Büro
-- macht daraus das Angebot. Preise stehen hier keine.
-- ---------------------------------------------------------------------------
create table public.aufmasse (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  objekt_id uuid,
  anfrage_id uuid,
  auftrag_id uuid,
  angebot_id uuid,
  titel text not null check (length(trim(titel)) > 0),
  datum date not null default current_date,
  -- VOB/C DIN 18363: Öffnungen bis 2,5 m² Einzelgröße werden übermessen.
  vob_uebermessen boolean not null default false,
  notiz text,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete set null (anfrage_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete set null (angebot_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index aufmasse_betrieb_datum_idx on public.aufmasse (betrieb_id, datum desc);
create index aufmasse_kunde_idx on public.aufmasse (kunde_id);
create trigger aufmasse_aktualisiert before update on public.aufmasse
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('aufmasse', 'alle', 'alle');

create table public.aufmass_raeume (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  aufmass_id uuid not null,
  sortierung int not null default 0,
  bezeichnung text not null default '',
  laenge_m numeric(7, 3) not null default 0 check (laenge_m >= 0 and laenge_m < 1000),
  breite_m numeric(7, 3) not null default 0 check (breite_m >= 0 and breite_m < 1000),
  hoehe_m numeric(6, 3) not null default 2.5 check (hoehe_m >= 0 and hoehe_m < 100),
  -- Zuschläge für Nischen, Schrägen, Vorsprünge. Negative Werte ziehen ab.
  zusatz_wand_m2 numeric(8, 3) not null default 0,
  zusatz_decke_m2 numeric(8, 3) not null default 0,
  notiz text,
  unique (id, betrieb_id),
  foreign key (aufmass_id, betrieb_id) references public.aufmasse (id, betrieb_id) on delete cascade
);
create index aufmass_raeume_aufmass_idx on public.aufmass_raeume (aufmass_id, sortierung);
call intern.rls_standard('aufmass_raeume', 'alle', 'alle');

create table public.aufmass_abzuege (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  raum_id uuid not null,
  art text not null default 'tuer' check (art in ('tuer', 'fenster', 'sonstiges')),
  bezeichnung text,
  breite_m numeric(6, 3) not null check (breite_m > 0 and breite_m < 100),
  hoehe_m numeric(6, 3) not null check (hoehe_m > 0 and hoehe_m < 100),
  anzahl int not null default 1 check (anzahl between 1 and 99),
  foreign key (raum_id, betrieb_id) references public.aufmass_raeume (id, betrieb_id) on delete cascade
);
create index aufmass_abzuege_raum_idx on public.aufmass_abzuege (raum_id);
call intern.rls_standard('aufmass_abzuege', 'alle', 'alle');

-- ---------------------------------------------------------------------------
-- Dateien
-- ---------------------------------------------------------------------------
alter table public.dateien drop constraint dateien_bezug_check;
alter table public.dateien add constraint dateien_bezug_check check (
  bezug in ('betrieb', 'kunde', 'objekt', 'anfrage', 'angebot', 'auftrag', 'bautagebuch', 'mangel', 'rechnung', 'aufmass', 'aufmass_raum')
);

-- Hochladen darf jeder im Betrieb, löschen das Büro alles und Monteure nur
-- eigene Dateien. Niemand lädt im Namen eines Kollegen hoch.
drop policy dateien_anlegen on public.dateien;
drop policy dateien_aendern on public.dateien;
drop policy dateien_loeschen on public.dateien;
create policy dateien_anlegen on public.dateien for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and erstellt_von = (select public.aktueller_mitarbeiter_id())
  );
create policy dateien_loeschen on public.dateien for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );

drop policy dateien_loeschen on storage.objects;
create policy dateien_loeschen on storage.objects for delete to authenticated
  using (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or owner_id = (select auth.uid())::text)
  );

-- Wird ein Datensatz gelöscht, verschwinden die Verweise auf seine Dateien.
-- Die Objekte im Storage räumt die App beim Löschen selbst weg; was hier
-- übrig bleibt, ist ohne Verweis nicht mehr erreichbar.
create function intern.dateien_aufraeumen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.dateien where bezug = tg_argv[0] and bezug_id = old.id;
  return null;
end $$;

create trigger kunden_dateien after delete on public.kunden
  for each row execute function intern.dateien_aufraeumen('kunde');
create trigger objekte_dateien after delete on public.objekte
  for each row execute function intern.dateien_aufraeumen('objekt');
create trigger anfragen_dateien after delete on public.anfragen
  for each row execute function intern.dateien_aufraeumen('anfrage');
create trigger angebote_dateien after delete on public.angebote
  for each row execute function intern.dateien_aufraeumen('angebot');
create trigger auftraege_dateien after delete on public.auftraege
  for each row execute function intern.dateien_aufraeumen('auftrag');
create trigger bautagebuch_dateien after delete on public.bautagebuch
  for each row execute function intern.dateien_aufraeumen('bautagebuch');
create trigger maengel_dateien after delete on public.maengel
  for each row execute function intern.dateien_aufraeumen('mangel');
create trigger rechnungen_dateien after delete on public.rechnungen
  for each row execute function intern.dateien_aufraeumen('rechnung');
create trigger aufmasse_dateien after delete on public.aufmasse
  for each row execute function intern.dateien_aufraeumen('aufmass');
create trigger aufmass_raeume_dateien after delete on public.aufmass_raeume
  for each row execute function intern.dateien_aufraeumen('aufmass_raum');

call intern.rechte_haerten();

-- Das Kundenportal bleibt ohne Anmeldung erreichbar (rechte_haerten setzt
-- alle Funktionen zurück).
grant execute on function public.portal_ansicht(text) to anon;
grant execute on function public.portal_angebot_entscheiden(text, boolean, text, text) to anon;
