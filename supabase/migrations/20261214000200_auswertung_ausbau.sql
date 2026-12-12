-- Auswertung: Verlauf je Monat, Umsatz je Kunde, Stunden je Mitarbeiter.
--
-- Alle drei Funktionen laufen mit den Rechten des Aufrufers. Sie sehen also
-- nur, was die Tabellenrechte hergeben, und sind zusätzlich dem Büro
-- vorbehalten. Die Zahlen folgen denselben Regeln wie das Dashboard:
--   Umsatz           festgeschriebene Rechnungen nach Rechnungsdatum, netto,
--                    Abschläge in der Schlussrechnung abgezogen
--   Zahlungseingang  Zahlungen nach Zahlungsdatum, ohne Skonto und Verrechnung
--   Kosten           Eingangsrechnungen nach Rechnungsdatum, netto
--   Auftragseingang  angenommene Angebote und Nachträge nach Annahme, netto

create function public.auswertung_monate(p_von date, p_bis date)
returns table (
  monat date,
  umsatz_cents bigint,
  auftragseingang_cents bigint,
  zahlungseingang_cents bigint,
  kosten_cents bigint,
  arbeitsminuten bigint
)
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.aktueller_betrieb_id() is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if p_von is null or p_bis is null or p_bis < p_von or p_bis > p_von + 3660 then
    raise exception 'Der Zeitraum passt nicht. Möglich sind bis zu zehn Jahre.' using errcode = 'P0001';
  end if;
  return query
  with monate as (
    select g::date as start
    from generate_series(date_trunc('month', p_von::timestamp), date_trunc('month', p_bis::timestamp), interval '1 month') g
  ),
  u as (
    select date_trunc('month', r.datum)::date as m, sum(r.netto_cents - r.abschlaege_netto_cents) as s
    from public.rechnungen r
    where r.festgeschrieben_am is not null and r.datum between p_von and p_bis
    group by 1
  ),
  a as (
    select date_trunc('month', an.angenommen_am at time zone 'Europe/Berlin')::date as m, sum(an.netto_cents) as s
    from public.angebote an
    where an.archiviert_am is null and (an.angenommen_am at time zone 'Europe/Berlin')::date between p_von and p_bis
    group by 1
  ),
  z as (
    select date_trunc('month', za.datum)::date as m, sum(za.betrag_cents) as s
    from public.zahlungen za
    where za.datum between p_von and p_bis and za.art not in ('skonto', 'verrechnung')
    group by 1
  ),
  k as (
    select date_trunc('month', e.rechnungsdatum)::date as m, sum(e.netto_cents) as s
    from public.eingangsrechnungen e
    where e.rechnungsdatum between p_von and p_bis
    group by 1
  ),
  t as (
    select date_trunc('month', ze.beginn at time zone 'Europe/Berlin')::date as m, sum(ze.minuten) as s
    from public.zeiten ze
    where (ze.beginn at time zone 'Europe/Berlin')::date between p_von and p_bis
    group by 1
  )
  select mo.start,
         coalesce(u.s, 0)::bigint, coalesce(a.s, 0)::bigint, coalesce(z.s, 0)::bigint,
         coalesce(k.s, 0)::bigint, coalesce(t.s, 0)::bigint
  from monate mo
  left join u on u.m = mo.start
  left join a on a.m = mo.start
  left join z on z.m = mo.start
  left join k on k.m = mo.start
  left join t on t.m = mo.start
  order by mo.start;
end $$;

-- Umsatz je Kunde im Zeitraum. „Offen" ist der Stand von heute, unabhängig
-- vom Zeitraum: Wer vor einem Jahr eine Rechnung bekam und nicht gezahlt hat,
-- gehört auch in der Monatsansicht nicht unter den Tisch.
create function public.auswertung_kunden(p_von date default null, p_bis date default null)
returns table (
  kunde_id uuid,
  name text,
  nummer text,
  umsatz_cents bigint,
  rechnungen int,
  auftraege int,
  offen_cents bigint,
  letzte_rechnung date
)
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.aktueller_betrieb_id() is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  return query
  with u as (
    select r.kunde_id as kid,
           sum(r.netto_cents - r.abschlaege_netto_cents) as umsatz,
           count(*) filter (where r.typ not in ('storno', 'gutschrift') and r.status <> 'storniert') as anzahl,
           max(r.datum) as letzte
    from public.rechnungen r
    where r.festgeschrieben_am is not null
      and (p_von is null or r.datum >= p_von)
      and (p_bis is null or r.datum <= p_bis)
    group by 1
  ),
  o as (
    select r.kunde_id as kid, sum(r.forderung_cents - r.bezahlt_cents) as offen
    from public.rechnungen r
    where r.festgeschrieben_am is not null and r.status in ('offen', 'teilbezahlt')
    group by 1
  ),
  au as (
    select a.kunde_id as kid, count(*) as anzahl
    from public.auftraege a
    where a.status <> 'storniert'
      and (p_von is null or (a.erstellt_am at time zone 'Europe/Berlin')::date >= p_von)
      and (p_bis is null or (a.erstellt_am at time zone 'Europe/Berlin')::date <= p_bis)
    group by 1
  )
  select k.id, k.anzeigename, k.nummer,
         coalesce(u.umsatz, 0)::bigint, coalesce(u.anzahl, 0)::int, coalesce(au.anzahl, 0)::int,
         coalesce(o.offen, 0)::bigint, u.letzte
  from public.kunden k
  left join u on u.kid = k.id
  left join o on o.kid = k.id
  left join au on au.kid = k.id
  where coalesce(u.umsatz, 0) <> 0 or coalesce(u.anzahl, 0) > 0 or coalesce(au.anzahl, 0) > 0 or coalesce(o.offen, 0) > 0
  order by coalesce(u.umsatz, 0) desc, k.anzeigename;
end $$;

-- Stunden je Mitarbeiter: gebucht insgesamt, davon auf Aufträge, davon schon
-- freigegeben, dazu Urlaubs- und Krankheitstage (Montag bis Freitag) aus der
-- Plantafel. Ein Tag zählt, wenn der Eintrag seinen Mittag abdeckt.
create function public.auswertung_stunden(p_von date default null, p_bis date default null)
returns table (
  mitarbeiter_id uuid,
  vorname text,
  nachname text,
  aktiv boolean,
  minuten bigint,
  minuten_auftrag bigint,
  minuten_freigegeben bigint,
  arbeitstage int,
  urlaubstage int,
  krankheitstage int
)
language plpgsql stable set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.aktueller_betrieb_id() is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if p_von is not null and p_bis is not null and p_bis < p_von then
    raise exception 'Der Zeitraum passt nicht.' using errcode = 'P0001';
  end if;
  return query
  with z as (
    select ze.mitarbeiter_id as mid,
           sum(ze.minuten) as alle,
           sum(ze.minuten) filter (where ze.auftrag_id is not null) as auftrag,
           sum(ze.minuten) filter (where ze.status = 'freigegeben') as frei,
           count(distinct (ze.beginn at time zone 'Europe/Berlin')::date) as tage
    from public.zeiten ze
    where ze.ende is not null
      and (p_von is null or (ze.beginn at time zone 'Europe/Berlin')::date >= p_von)
      and (p_bis is null or (ze.beginn at time zone 'Europe/Berlin')::date <= p_bis)
    group by 1
  ),
  ab as (
    select tm.mitarbeiter_id as mid,
           count(distinct d.tag) filter (where te.art = 'urlaub') as urlaub,
           count(distinct d.tag) filter (where te.art = 'krankheit') as krank
    from public.termine te
    join public.termin_mitarbeiter tm on tm.termin_id = te.id
    cross join lateral generate_series(
      greatest((te.beginn at time zone 'Europe/Berlin')::date, p_von)::timestamp,
      least((te.ende at time zone 'Europe/Berlin')::date, p_bis)::timestamp,
      interval '1 day'
    ) as d(tag)
    where te.art in ('urlaub', 'krankheit')
      and (p_bis is null or te.beginn < (p_bis + 1)::timestamp at time zone 'Europe/Berlin')
      and (p_von is null or te.ende >= p_von::timestamp at time zone 'Europe/Berlin')
      -- Ein Eintrag über Jahre soll die Abfrage nicht aufblähen.
      and te.ende < te.beginn + interval '400 days'
      and extract(isodow from d.tag) < 6
      and te.beginn <= (d.tag + interval '12 hours') at time zone 'Europe/Berlin'
      and te.ende >= (d.tag + interval '12 hours') at time zone 'Europe/Berlin'
    group by 1
  )
  select m.id, m.vorname, m.nachname, m.aktiv,
         coalesce(z.alle, 0)::bigint, coalesce(z.auftrag, 0)::bigint, coalesce(z.frei, 0)::bigint,
         coalesce(z.tage, 0)::int, coalesce(ab.urlaub, 0)::int, coalesce(ab.krank, 0)::int
  from public.mitarbeiter m
  left join z on z.mid = m.id
  left join ab on ab.mid = m.id
  where m.aktiv or z.alle is not null or ab.mid is not null
  order by coalesce(z.alle, 0) desc, m.nachname, m.vorname;
end $$;

call intern.rechte_haerten();
