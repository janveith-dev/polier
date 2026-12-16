-- „Heute“ ist der Tag in Deutschland.
--
-- Die Datenbank läuft in UTC. Zwischen Mitternacht und ein Uhr (im Sommer zwei
-- Uhr) deutscher Zeit lieferte current_date deshalb noch den Vortag: Eine
-- Stornorechnung trug das Datum von gestern, eine Mahnung rechnete ihre Frist
-- einen Tag zu kurz, ein Beleg ohne eigenes Datum bekam den Vortag, und in der
-- Neujahrsnacht kam die Nummer eines Auftrags noch aus dem alten Jahr. Dazu
-- kann jede Anfrage an die API ihre eigene Zeitzone mitbringen.
--
-- Zwei Regeln, die tests/db/heute.test.ts für alles Weitere festhält:
--
-- 1. Eine Funktion, die mit dem Tagesdatum rechnet oder einen Zeitpunkt in
--    einen Tag umwandelt, legt die Zeitzone selbst fest. Die Einstellung gilt
--    nur für die Dauer des Aufrufs, unabhängig von Sitzung und Anfrage.
-- 2. Vorgaben für Datumsspalten nennen die Zeitzone im Ausdruck.

-- Funktionen, die mit current_date rechnen.
alter function intern.auftrag_pflegen() set timezone to 'Europe/Berlin';
alter function intern.bestellung_pflegen() set timezone to 'Europe/Berlin';
alter function intern.eingangsrechnung_pflegen() set timezone to 'Europe/Berlin';
alter function public.angebot_versenden(uuid, integer) set timezone to 'Europe/Berlin';
alter function public.dashboard_kennzahlen() set timezone to 'Europe/Berlin';
alter function public.mahnung_erstellen(uuid, text, integer) set timezone to 'Europe/Berlin';
alter function public.portal_angebot_entscheiden(text, boolean, text, text) set timezone to 'Europe/Berlin';
alter function public.portal_bewertung_abgeben(text, integer, text, text) set timezone to 'Europe/Berlin';
alter function public.rechnung_stornieren(uuid, text) set timezone to 'Europe/Berlin';
alter function public.umsatz_verlauf(integer) set timezone to 'Europe/Berlin';
alter function public.zahlungsmoral(integer) set timezone to 'Europe/Berlin';

-- Funktionen, die einen Zeitpunkt in einen Tag umwandeln.
alter function public.auswertung_auftraege(date, date) set timezone to 'Europe/Berlin';
alter function intern.portal_projekt_unterlagen(uuid) set timezone to 'Europe/Berlin';

-- Vorgaben für Datumsspalten.
alter table public.angebote alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.aufgaben alter column faellig_am set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.aufmasse alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.bautagebuch alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.eingangsrechnungen alter column rechnungsdatum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.kostenbuchungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.mahnungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.material_buchungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.protokolle alter column durchgefuehrt_am set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.rechnungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.tagesberichte alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.wartungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.wartungsvertraege alter column beginn set default ((now() at time zone 'Europe/Berlin')::date);
alter table public.zahlungen alter column datum set default ((now() at time zone 'Europe/Berlin')::date);

-- Nummern ohne mitgegebenes Datum (Kunde, Auftrag, Bestellung): Die Vorgabe
-- current_date wurde in der Zeitzone des Aufrufers ausgewertet. Jetzt bestimmt
-- die Funktion das Jahr selbst. Der Rest ist unverändert.
create or replace function intern.naechste_nummer(p_betrieb_id uuid, p_art text, p_datum date default null)
returns text
language plpgsql set search_path = ''
as $$
declare
  v public.nummernkreise;
  -- Ohne Datum zählt das Jahr, das in Deutschland gerade läuft.
  v_jahr int := extract(year from coalesce(p_datum, (now() at time zone 'Europe/Berlin')::date))::int;
  v_nr int;
begin
  -- Die Sperre auf dem Kreis reiht auch die Zugriffe auf die Vorjahre ein.
  select * into v from public.nummernkreise
    where betrieb_id = p_betrieb_id and art = p_art
    for update;
  if not found then
    raise exception 'Nummernkreis % fehlt für diesen Betrieb.', p_art;
  end if;

  if not v.mit_jahr or v.jahr is null or v.jahr = v_jahr then
    -- Laufendes Jahr, Kreis ohne Jahr oder noch nie benutzt: der eingestellte Zähler gilt.
    v_nr := v.naechste;
    update public.nummernkreise
      set naechste = v_nr + 1, jahr = case when v.mit_jahr then v_jahr else jahr end
      where betrieb_id = p_betrieb_id and art = p_art;
  elsif v_jahr > v.jahr then
    -- Jahreswechsel: Stand des alten Jahres aufheben, im neuen bei 1 beginnen.
    insert into intern.nummernkreis_vorjahre as alt (betrieb_id, art, jahr, naechste)
      values (p_betrieb_id, p_art, v.jahr, v.naechste)
      on conflict (betrieb_id, art, jahr) do update set naechste = greatest(alt.naechste, excluded.naechste);
    v_nr := 1;
    update public.nummernkreise
      set naechste = 2, jahr = v_jahr
      where betrieb_id = p_betrieb_id and art = p_art;
  else
    -- Beleg mit Datum aus einem früheren Jahr: dort weiterzählen. Ein Jahr,
    -- das der Kreis nie gesehen hat, beginnt bei 1.
    insert into intern.nummernkreis_vorjahre as alt (betrieb_id, art, jahr, naechste)
      values (p_betrieb_id, p_art, v_jahr, 2)
      on conflict (betrieb_id, art, jahr) do update set naechste = alt.naechste + 1
      returning alt.naechste - 1 into v_nr;
  end if;

  return v.praefix
    || case when v.mit_jahr then '-' || v_jahr::text else '' end
    || '-' || lpad(v_nr::text, v.stellen, '0');
end $$;

call intern.rechte_haerten();
