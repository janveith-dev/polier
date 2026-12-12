-- Service-Ausbau
--
-- Wiedervorlagen hängen jetzt auch an einer Rechnung oder einem
-- Wartungsvertrag. Wartungstermine stehen mit Bezug zum Vertrag in der
-- Plantafel, eine durchgeführte Wartung verweist auf Termin, Auftrag und
-- Protokoll. Textbausteine kennen Nachrichten an den Kunden.

-- Wiedervorlagen ----------------------------------------------------------

alter table public.aufgaben
  add column rechnung_id uuid,
  add column wartungsvertrag_id uuid,
  add foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete cascade,
  add foreign key (wartungsvertrag_id, betrieb_id) references public.wartungsvertraege (id, betrieb_id) on delete cascade;
create index aufgaben_rechnung_idx on public.aufgaben (rechnung_id) where rechnung_id is not null;
create index aufgaben_wartungsvertrag_idx on public.aufgaben (wartungsvertrag_id) where wartungsvertrag_id is not null;

-- Wartungstermine ---------------------------------------------------------

alter table public.termine
  add column wartungsvertrag_id uuid,
  add foreign key (wartungsvertrag_id, betrieb_id) references public.wartungsvertraege (id, betrieb_id) on delete set null (wartungsvertrag_id);
create index termine_wartungsvertrag_idx on public.termine (wartungsvertrag_id) where wartungsvertrag_id is not null;

alter table public.wartungen
  add column termin_id uuid,
  add column auftrag_id uuid,
  add column protokoll_id uuid,
  add foreign key (termin_id, betrieb_id) references public.termine (id, betrieb_id) on delete set null (termin_id),
  add foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  add foreign key (protokoll_id, betrieb_id) references public.protokolle (id, betrieb_id) on delete set null (protokoll_id);
create index wartungen_termin_idx on public.wartungen (termin_id) where termin_id is not null;
create index wartungen_auftrag_idx on public.wartungen (auftrag_id) where auftrag_id is not null;
create index wartungen_protokoll_idx on public.wartungen (protokoll_id) where protokoll_id is not null;

-- Nachrichten als Textbaustein ---------------------------------------------
-- art 'nachricht': Text für Mail oder Messenger mit Platzhaltern, die die
-- Oberfläche füllt. beleg sagt, wozu die Nachricht passt.

alter table public.textbausteine drop constraint textbausteine_art_check;
alter table public.textbausteine
  add constraint textbausteine_art_check check (art in ('vortext', 'nachtext', 'position', 'hinweis', 'nachricht'));
alter table public.textbausteine drop constraint textbausteine_beleg_check;
alter table public.textbausteine
  add constraint textbausteine_beleg_check check (beleg in ('alle', 'angebot', 'rechnung', 'wartung')),
  add constraint textbausteine_wartung_check check (beleg <> 'wartung' or art = 'nachricht');

call intern.rechte_haerten();
