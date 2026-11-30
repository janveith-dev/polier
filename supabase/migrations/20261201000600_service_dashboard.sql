-- Polier · Service und Dashboard
-- Anlagen (Objektakte), Wartungsverträge mit Fälligkeitsautomatik,
-- Kennzahlen für das Dashboard.

create table public.anlagen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  objekt_id uuid,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  hersteller text,
  typ text,
  seriennummer text,
  baujahr int check (baujahr between 1900 and 2100),
  standort text,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id)
);
create index anlagen_kunde_idx on public.anlagen (kunde_id);
create trigger anlagen_aktualisiert before update on public.anlagen
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('anlagen', 'alle', 'buero');

create table public.wartungsvertraege (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  kunde_id uuid not null,
  objekt_id uuid,
  anlage_id uuid,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  intervall_monate int not null default 12 check (intervall_monate between 1 and 120),
  naechste_faelligkeit date not null,
  preis_cents bigint not null default 0 check (preis_cents >= 0),
  beginn date not null default current_date,
  ende date,
  aktiv boolean not null default true,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (anlage_id, betrieb_id) references public.anlagen (id, betrieb_id) on delete set null (anlage_id)
);
create index wartungsvertraege_faellig_idx on public.wartungsvertraege (betrieb_id, naechste_faelligkeit) where aktiv;
create trigger wartungsvertraege_aktualisiert before update on public.wartungsvertraege
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('wartungsvertraege', 'alle', 'buero');

-- Durchgeführte Wartungen. Auch Monteure tragen ein. Jeder Eintrag schiebt
-- die nächste Fälligkeit des Vertrags um das Intervall weiter.
create table public.wartungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  vertrag_id uuid not null,
  datum date not null default current_date,
  notiz text,
  durchgefuehrt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  foreign key (vertrag_id, betrieb_id) references public.wartungsvertraege (id, betrieb_id) on delete cascade,
  foreign key (durchgefuehrt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (durchgefuehrt_von)
);
create index wartungen_vertrag_idx on public.wartungen (vertrag_id, datum desc);
call intern.rls_standard('wartungen', 'alle', 'alle');

create function intern.wartung_faelligkeit_fortschreiben()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.wartungsvertraege v set
    naechste_faelligkeit = (new.datum + make_interval(months => v.intervall_monate))::date
  where v.id = new.vertrag_id
    and (new.datum + make_interval(months => v.intervall_monate))::date > v.naechste_faelligkeit;
  return null;
end $$;
create trigger wartungen_faelligkeit after insert on public.wartungen
  for each row execute function intern.wartung_faelligkeit_fortschreiben();

-- ---------------------------------------------------------------------------
-- Dashboard. SECURITY INVOKER: Es zählt nur, was der Aufrufer selbst lesen
-- darf. Ein Monteur bekommt für kaufmännische Kennzahlen null.
-- ---------------------------------------------------------------------------
create function public.dashboard_kennzahlen()
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'forderungen_offen_cents', (
      select coalesce(sum(forderung_cents - bezahlt_cents), 0) from public.rechnungen
      where status in ('offen', 'teilbezahlt')),
    'forderungen_ueberfaellig_cents', (
      select coalesce(sum(forderung_cents - bezahlt_cents), 0) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and faellig_am < current_date),
    'rechnungen_ueberfaellig', (
      select count(*) from public.rechnungen
      where status in ('offen', 'teilbezahlt') and faellig_am < current_date),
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

-- Netto-Umsatz der letzten Monate (festgeschriebene Rechnungen, Stornos
-- mindern, Abschläge zählen im Monat ihrer Rechnung).
create function public.umsatz_verlauf(p_monate int default 6)
returns table (monat date, netto_cents bigint)
language sql stable set search_path = ''
as $$
  select m::date as monat,
         coalesce((
           select sum(r.netto_cents - r.abschlaege_netto_cents) from public.rechnungen r
           where r.festgeschrieben_am is not null and date_trunc('month', r.datum) = m
         ), 0)::bigint as netto_cents
  from generate_series(
    date_trunc('month', current_date) - make_interval(months => greatest(least(p_monate, 24), 1) - 1),
    date_trunc('month', current_date),
    interval '1 month'
  ) as m
  order by m
$$;

call intern.rechte_haerten();

-- Das Kundenportal bleibt ohne Anmeldung erreichbar (rechte_haerten setzt
-- alle Funktionen zurück).
grant execute on function public.portal_ansicht(text) to anon;
grant execute on function public.portal_angebot_entscheiden(text, boolean, text, text) to anon;
