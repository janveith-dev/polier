-- Nummernkreise: eigener Zählerstand je Jahr.
--
-- Bisher kannte ein Kreis nur ein Jahr. Wechselte das Belegdatum zwischen
-- zwei Jahren hin und her – im Januar noch eine Rechnung mit Dezemberdatum
-- festschreiben –, begann der Zähler jedes Mal bei 1 und das Festschreiben
-- scheiterte an einer doppelten Nummer. Jetzt bleibt der Stand eines Jahres
-- erhalten, wenn der Kreis ins nächste wechselt, und Belege mit älterem Datum
-- zählen dort weiter.
--
-- public.nummernkreise führt weiter das jüngste Jahr; nur das stellt der
-- Betrieb in den Einstellungen ein. Die Stände früherer Jahre liegen im
-- Schema intern und sind über die API nicht erreichbar.

create table intern.nummernkreis_vorjahre (
  betrieb_id uuid not null,
  art text not null,
  jahr int not null,
  naechste int not null check (naechste >= 1),
  primary key (betrieb_id, art, jahr),
  foreign key (betrieb_id, art) references public.nummernkreise (betrieb_id, art) on delete cascade
);
revoke all on intern.nummernkreis_vorjahre from public, anon, authenticated;

create or replace function intern.naechste_nummer(p_betrieb_id uuid, p_art text, p_datum date default current_date)
returns text
language plpgsql set search_path = ''
as $$
declare
  v public.nummernkreise;
  v_jahr int := extract(year from p_datum)::int;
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
