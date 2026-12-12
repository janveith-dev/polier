-- Welle 2, Nachzüge am Dashboard.
--
-- Offene Forderungen und offenes Guthaben sind zwei Dinge: Eine Gutschrift,
-- die noch nicht verrechnet oder ausgezahlt ist, mindert nicht stillschweigend
-- die Summe der Forderungen. Einbehalte stehen für sich, sie sind erst nach
-- der Gewährleistung fällig.

create or replace function public.dashboard_kennzahlen()
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'forderungen_offen_cents', (
      select coalesce(sum(forderung_cents - bezahlt_cents), 0) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and typ <> 'gutschrift'),
    'forderungen_ueberfaellig_cents', (
      select coalesce(sum(forderung_cents - bezahlt_cents), 0) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and typ <> 'gutschrift' and faellig_am < current_date),
    'rechnungen_ueberfaellig', (
      select count(*) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and typ <> 'gutschrift' and faellig_am < current_date),
    'guthaben_offen_cents', (
      select coalesce(sum(bezahlt_cents - forderung_cents), 0) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and typ = 'gutschrift'),
    'einbehalte_offen_cents', (
      select coalesce(sum(einbehalt_cents - einbehalt_bezahlt_cents), 0) from public.rechnungen
      where festgeschrieben_am is not null and status <> 'storniert' and einbehalt_cents > einbehalt_bezahlt_cents),
    'umsatz_monat_cents', (
      select coalesce(sum(netto_cents - abschlaege_netto_cents), 0) from public.rechnungen
      where festgeschrieben_am is not null and date_trunc('month', datum) = date_trunc('month', current_date)),
    'umsatz_vormonat_cents', (
      select coalesce(sum(netto_cents - abschlaege_netto_cents), 0) from public.rechnungen
      where festgeschrieben_am is not null
        and date_trunc('month', datum) = date_trunc('month', current_date - interval '1 month')),
    'angebote_offen', (
      select count(*) from public.angebote where status = 'versendet' and archiviert_am is null),
    'angebote_offen_cents', (
      select coalesce(sum(netto_cents), 0) from public.angebote where status = 'versendet' and archiviert_am is null),
    'anfragen_offen', (
      select count(*) from public.anfragen where status in ('anfrage', 'besichtigung', 'angebot')),
    'anfragen_neu', (
      select count(*) from public.anfragen where status = 'anfrage'),
    'auftraege_aktiv', (
      select count(*) from public.auftraege where status in ('geplant', 'in_arbeit') and archiviert_am is null),
    'aufgaben_faellig', (
      select count(*) from public.aufgaben where erledigt_am is null and faellig_am <= current_date),
    'wartungen_faellig', (
      select count(*) from public.wartungsvertraege where aktiv and naechste_faelligkeit <= current_date + 30)
  )
$$;

call intern.rechte_haerten();
