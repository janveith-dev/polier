-- Regeln und Freigaben.
--
-- Eine Regel sagt, wann Polier dem Büro etwas vorschlägt: an die offene
-- Rechnung erinnern, beim Angebot nachfassen, die Anfrage beantworten, um
-- eine Bewertung bitten, die Wartung ankündigen. Was eine Regel vorschlägt,
-- wartet unter „Freigaben“ auf ein Ja oder Nein. Polier verschickt nichts von
-- selbst: Jede Nachricht geht erst raus, wenn jemand aus dem Büro sie abschickt.
--
-- Die Vorschläge werden nicht gespeichert, sondern bei jedem Aufruf aus dem
-- Stand der Daten berechnet (freigaben_offen). Gespeichert wird nur, was
-- entschieden ist. So gibt es keinen Lauf, der ausfallen kann, und ein
-- Vorschlag verschwindet von selbst, wenn sich die Sache erledigt hat
-- (Rechnung bezahlt, Angebot angenommen).

create table public.regeln (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null check (art in ('zahlung_erinnern', 'angebot_nachfassen', 'anfrage_beantworten', 'bewertung_anfragen', 'wartung_ankuendigen')),
  -- „automatisch“ gibt es noch nicht: Dafür müsste Polier ohne Zutun verschicken.
  modus text not null default 'vorschlag' check (modus in ('aus', 'vorschlag')),
  -- Abstand in Tagen zum Stichtag der Regel (nach Fälligkeit, nach Versand, vor der Wartung).
  tage int not null check (tage between 0 and 365),
  aktualisiert_am timestamptz not null default now(),
  unique (betrieb_id, art),
  unique (id, betrieb_id)
);

call intern.rls_standard('regeln', 'buero', 'buero');

-- Was zu einem Vorschlag entschieden wurde. Der Stichtag gehört dazu: Eine
-- Wartung kommt jedes Jahr wieder, ein neu versendetes Angebot darf noch
-- einmal vorgelegt werden. bezug_id zeigt je nach Regel auf Rechnung, Angebot,
-- Anfrage, Auftrag oder Wartungsvertrag und hat deshalb keinen Fremdschlüssel;
-- gelesen wird sie nur zusammen mit den Daten des eigenen Betriebs.
create table public.regel_entscheidungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null check (art in ('zahlung_erinnern', 'angebot_nachfassen', 'anfrage_beantworten', 'bewertung_anfragen', 'wartung_ankuendigen')),
  bezug_id uuid not null,
  stichtag date not null,
  entscheidung text not null check (entscheidung in ('erledigt', 'verworfen')),
  entschieden_von uuid default public.aktueller_mitarbeiter_id(),
  entschieden_am timestamptz not null default now(),
  unique (betrieb_id, art, bezug_id, stichtag),
  foreign key (entschieden_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (entschieden_von)
);
create index regel_entscheidungen_von_idx on public.regel_entscheidungen (entschieden_von) where entschieden_von is not null;

call intern.rls_standard('regel_entscheidungen', 'buero', 'buero');

-- Die offenen Vorschläge des eigenen Betriebs. Läuft mit den Rechten des
-- Aufrufers: Wer Rechnungen oder Regeln nicht lesen darf, bekommt nichts.
--
--   stichtag  der Tag, an dem die Sache hängt (fällig am, versendet am, …)
--   seit      ab wann der Vorschlag gilt (Stichtag und Abstand der Regel)
--   datum     was die Nachricht nennt (fällig am, gültig bis)
--   kunde     Name des Kunden; bei einer Anfrage ohne Kunden der Name des Kontakts
--
-- Angebote, Anfragen und abgeschlossene Aufträge werden nur vorgelegt, wenn
-- der Vorschlag höchstens 90 Tage alt ist: Wer eine Regel einschaltet, soll
-- nicht die Vorgänge der letzten Jahre auf dem Tisch haben. Offene Rechnungen
-- und fällige Wartungen bleiben, bis sie erledigt sind. Wozu schon eine
-- Wiedervorlage offen ist, das ist geplant und wird nicht noch einmal vorgelegt.
create function public.freigaben_offen()
returns table (
  art text,
  bezug_id uuid,
  stichtag date,
  seit date,
  kunde_id uuid,
  kunde text,
  nummer text,
  titel text,
  betrag_cents bigint,
  datum date
)
language sql stable security invoker set search_path = '' set timezone to 'Europe/Berlin'
as $$
  with r as (
    select g.art, g.tage
    from public.regeln g
    where g.betrieb_id = (select public.aktueller_betrieb_id()) and g.modus = 'vorschlag' and (select public.ist_buero())
  ),
  kandidaten as (
    select r.art, re.id as bezug_id, re.faellig_am as stichtag, re.faellig_am + r.tage as seit, re.kunde_id, null::text as kontakt,
           re.nummer, re.titel, (re.forderung_cents - re.bezahlt_cents)::bigint as betrag_cents, re.faellig_am as datum
    from r
    join public.rechnungen re on r.art = 'zahlung_erinnern'
    where re.status in ('offen', 'teilbezahlt') and re.mahnstufe = 0 and re.faellig_am is not null
      and re.forderung_cents - re.bezahlt_cents > 0
      and not exists (select 1 from public.aufgaben a where a.rechnung_id = re.id and a.erledigt_am is null)
    union all
    select r.art, a.id, (a.versendet_am at time zone 'Europe/Berlin')::date, (a.versendet_am at time zone 'Europe/Berlin')::date + r.tage, a.kunde_id, null,
           a.nummer, a.titel, a.brutto_cents::bigint, a.gueltig_bis
    from r
    join public.angebote a on r.art = 'angebot_nachfassen'
    where a.status = 'versendet' and a.archiviert_am is null and a.versendet_am is not null
      and (a.versendet_am at time zone 'Europe/Berlin')::date + r.tage > current_date - 90
      and not exists (select 1 from public.aufgaben f where f.angebot_id = a.id and f.erledigt_am is null)
    union all
    select r.art, f.id, (f.eingegangen_am at time zone 'Europe/Berlin')::date, (f.eingegangen_am at time zone 'Europe/Berlin')::date + r.tage, f.kunde_id, f.kontakt_name,
           null, f.titel, f.wert_cents::bigint, null
    from r
    join public.anfragen f on r.art = 'anfrage_beantworten'
    where f.status = 'anfrage'
      and (f.eingegangen_am at time zone 'Europe/Berlin')::date + r.tage > current_date - 90
      and not exists (select 1 from public.aufgaben a where a.anfrage_id = f.id and a.erledigt_am is null)
    union all
    select r.art, au.id, au.abgeschlossen_am, au.abgeschlossen_am + r.tage, au.kunde_id, null,
           au.nummer, au.titel, null, null
    from r
    join public.auftraege au on r.art = 'bewertung_anfragen'
    where au.status in ('abgeschlossen', 'abgerechnet') and au.archiviert_am is null and au.abgeschlossen_am is not null
      and au.abgeschlossen_am + r.tage > current_date - 90
      and not exists (select 1 from public.bewertungen b where b.auftrag_id = au.id)
    union all
    select r.art, w.id, w.naechste_faelligkeit, w.naechste_faelligkeit - r.tage, w.kunde_id, null,
           null, w.bezeichnung, null, w.naechste_faelligkeit
    from r
    join public.wartungsvertraege w on r.art = 'wartung_ankuendigen'
    where w.aktiv and (w.ende is null or w.ende >= current_date)
      and not exists (select 1 from public.aufgaben a where a.wartungsvertrag_id = w.id and a.erledigt_am is null)
  )
  select k.art, k.bezug_id, k.stichtag, k.seit, k.kunde_id, coalesce(ku.anzeigename, k.kontakt), k.nummer, k.titel, k.betrag_cents, k.datum
  from kandidaten k
  left join public.kunden ku on ku.id = k.kunde_id
  where k.seit <= current_date
    and not exists (
      select 1 from public.regel_entscheidungen e
      where e.art = k.art and e.bezug_id = k.bezug_id and e.stichtag = k.stichtag
    )
  order by k.seit, k.art, k.bezug_id
$$;

call intern.rechte_haerten();
