-- Aufmaß: Leistungen je Raum.
--
-- Eine Zeile sagt, welche Leistung in einem Raum anfällt und woher ihre Menge
-- kommt: aus einer Fläche des Raums, aus einer Zählung oder aus einer Formel.
-- Gerechnet wird wie beim übrigen Aufmaß in der Anwendung, gespeichert sind nur
-- die Angaben. Aus den Zeilen entsteht das Angebot.

create table public.aufmass_zeilen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  raum_id uuid not null,
  sortierung int not null default 0,
  -- Leistung aus dem Katalog. Bezeichnung und Einheit stehen zusätzlich in der
  -- Zeile: Sie bleibt lesbar, wenn die Leistung aus dem Katalog verschwindet,
  -- und eine freie Zeile kommt ganz ohne Katalog aus.
  katalog_id uuid,
  kurztext text not null check (char_length(btrim(kurztext)) between 1 and 200),
  einheit text not null default 'm²' check (char_length(btrim(einheit)) between 1 and 20),
  quelle text not null default 'wand' check (quelle in ('wand', 'decke', 'boden', 'umfang', 'tueren', 'fenster', 'anzahl', 'formel')),
  -- Menge bei Zählung
  anzahl numeric(12, 3) not null default 1 check (anzahl >= 0 and anzahl < 1000000),
  -- Rechenausdruck bei Formel, etwa „(L + B) * 2 * 1,2“. Die Datenbank rechnet
  -- ihn nicht aus, sie lässt nur Zeichen zu, die in einer Rechnung vorkommen.
  formel text check (formel is null or (char_length(formel) <= 200 and formel ~ '^[0-9A-Za-zÄÖÜäöüß ,.+*/()×·:−–-]*$')),
  foreign key (raum_id, betrieb_id) references public.aufmass_raeume (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete set null (katalog_id)
);
create index aufmass_zeilen_raum_idx on public.aufmass_zeilen (raum_id, sortierung);
create index aufmass_zeilen_katalog_idx on public.aufmass_zeilen (katalog_id) where katalog_id is not null;
create index aufmass_zeilen_betrieb_idx on public.aufmass_zeilen (betrieb_id);

comment on table public.aufmass_zeilen is
  'Leistungen je Raum eines Aufmaßes mit der Quelle ihrer Menge. Preise stehen nur im Katalog.';

-- Aufmaß nehmen alle Rollen auf, also auch die Zeilen. Den Katalog sehen
-- Monteure dabei nur ohne Preise (katalog_namen).
call intern.rls_standard('aufmass_zeilen', 'alle', 'alle');

call intern.rechte_haerten();
