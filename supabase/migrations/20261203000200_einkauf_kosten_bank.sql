-- Polier · Einkauf, Kosten, Bank
-- Lieferanten, Lager, Bestellungen mit Wareneingang, Material am Auftrag,
-- Eingangsrechnungen, Kostensätze, Nachkalkulation, Kontoauszug.

-- ---------------------------------------------------------------------------
-- Lieferanten
-- ---------------------------------------------------------------------------
create table public.lieferanten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- unsere Kundennummer beim Lieferanten
  kundennummer text,
  ansprechpartner text,
  strasse text,
  plz text,
  ort text,
  telefon text,
  email text,
  notiz text,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index lieferanten_betrieb_idx on public.lieferanten (betrieb_id, name);
create trigger lieferanten_aktualisiert before update on public.lieferanten
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('lieferanten', 'buero', 'buero');

-- Katalog: bei wem der Artikel bestellt wird und unter welcher Nummer.
alter table public.katalog
  add column lieferant_id uuid,
  add column lieferant_artikelnummer text,
  add foreign key (lieferant_id, betrieb_id) references public.lieferanten (id, betrieb_id) on delete set null (lieferant_id);
create index katalog_lieferant_idx on public.katalog (lieferant_id) where lieferant_id is not null;

-- ---------------------------------------------------------------------------
-- Lager: ein Bestand je Katalogartikel. Der Bestand darf ins Minus laufen –
-- auf der Baustelle wird entnommen, auch wenn die Zahl im Büro nicht stimmt.
-- ---------------------------------------------------------------------------
create table public.lagerbestand (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  katalog_id uuid not null,
  lagerort text,
  menge numeric(12, 3) not null default 0,
  mindestmenge numeric(12, 3) not null default 0 check (mindestmenge >= 0),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, katalog_id),
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete cascade
);
create trigger lagerbestand_aktualisiert before update on public.lagerbestand
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('lagerbestand', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Bestellungen
-- ---------------------------------------------------------------------------
alter table public.nummernkreise drop constraint nummernkreise_art_check;
alter table public.nummernkreise add constraint nummernkreise_art_check
  check (art in ('kunde', 'angebot', 'auftrag', 'rechnung', 'bestellung'));
insert into public.nummernkreise (betrieb_id, art, praefix, mit_jahr, stellen)
  select id, 'bestellung', 'B', true, 4 from public.betriebe
  on conflict do nothing;

create table public.bestellungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  nummer text,
  lieferant_id uuid not null,
  -- mit Auftrag: Ware geht auf die Baustelle und zählt dort als Kosten.
  -- ohne Auftrag: Ware geht ins Lager.
  auftrag_id uuid,
  status text not null default 'entwurf' check (status in ('entwurf', 'bestellt', 'teilgeliefert', 'geliefert', 'storniert')),
  bestellt_am date,
  liefertermin date,
  notiz text,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, nummer),
  constraint bestellungen_lieferant_fkey foreign key (lieferant_id, betrieb_id)
    references public.lieferanten (id, betrieb_id) on delete restrict,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index bestellungen_betrieb_idx on public.bestellungen (betrieb_id, erstellt_am desc);
create index bestellungen_auftrag_idx on public.bestellungen (auftrag_id) where auftrag_id is not null;
create index bestellungen_lieferant_idx on public.bestellungen (lieferant_id);

create function intern.bestellung_pflegen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.nummer is null or trim(new.nummer) = '' then
      -- Betriebe aus der Zeit vor dem Bestellwesen haben den Kreis noch nicht.
      insert into public.nummernkreise (betrieb_id, art, praefix, mit_jahr, stellen)
        values (new.betrieb_id, 'bestellung', 'B', true, 4)
        on conflict do nothing;
      new.nummer := intern.naechste_nummer(new.betrieb_id, 'bestellung');
    end if;
  else
    new.aktualisiert_am := now();
  end if;
  if new.status <> 'entwurf' and new.status <> 'storniert' and new.bestellt_am is null then
    new.bestellt_am := current_date;
  end if;
  return new;
end $$;
create trigger bestellungen_pflege before insert or update on public.bestellungen
  for each row execute function intern.bestellung_pflegen();
call intern.rls_standard('bestellungen', 'buero', 'buero');

create table public.bestell_positionen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  bestellung_id uuid not null,
  sortierung int not null default 0,
  katalog_id uuid,
  artikelnummer text,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  menge numeric(12, 3) not null check (menge > 0),
  einheit text not null default 'Stk',
  -- Einkaufspreis netto je Einheit
  ek_cents bigint not null default 0 check (ek_cents >= 0),
  geliefert numeric(12, 3) not null default 0 check (geliefert >= 0),
  erstellt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (bestellung_id, betrieb_id) references public.bestellungen (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete set null (katalog_id)
);
create index bestell_positionen_bestellung_idx on public.bestell_positionen (bestellung_id, sortierung);

-- Ist die Bestellung raus, stehen die Positionen fest. Gelieferte Mengen
-- bucht nur der Wareneingang.
create function intern.bestell_position_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_status text;
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  select status into v_status from public.bestellungen
    where id = coalesce(new.bestellung_id, old.bestellung_id);
  if v_status is distinct from 'entwurf' then
    raise exception 'Die Bestellung ist schon raus. Positionen lassen sich nur im Entwurf ändern.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and new.geliefert <> 0 then
    raise exception 'Gelieferte Mengen bucht der Wareneingang.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.geliefert is distinct from old.geliefert then
    raise exception 'Gelieferte Mengen bucht der Wareneingang.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger bestell_positionen_schutz before insert or update or delete on public.bestell_positionen
  for each row execute function intern.bestell_position_schuetzen();
call intern.rls_standard('bestell_positionen', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Material am Auftrag: was auf der Baustelle verbraucht wurde.
-- Kommt es aus dem Lager, sinkt der Bestand und der Auftrag bekommt die Kosten.
-- Menge und Artikel stehen nach dem Buchen fest; korrigiert wird durch Löschen
-- und neu Buchen.
-- ---------------------------------------------------------------------------
create table public.material_buchungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null,
  katalog_id uuid,
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  menge numeric(12, 3) not null check (menge > 0),
  einheit text not null default 'Stk',
  datum date not null default current_date,
  aus_lager boolean not null default false,
  notiz text,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (katalog_id, betrieb_id) references public.katalog (id, betrieb_id) on delete set null (katalog_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index material_buchungen_auftrag_idx on public.material_buchungen (auftrag_id, datum desc);

alter table public.material_buchungen enable row level security;
create policy material_buchungen_lesen on public.material_buchungen for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));
create policy material_buchungen_anlegen on public.material_buchungen for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and erstellt_von = (select public.aktueller_mitarbeiter_id())
  );
create policy material_buchungen_aendern on public.material_buchungen for update to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  )
  with check (betrieb_id = (select public.aktueller_betrieb_id()));
create policy material_buchungen_loeschen on public.material_buchungen for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );

-- ---------------------------------------------------------------------------
-- Kostenbuchungen: Kosten am Auftrag, die nicht über eine Eingangsrechnung
-- kommen (Wareneingang, Lagerentnahme, Barauslagen, Korrekturen). Netto.
-- ---------------------------------------------------------------------------
create table public.kostenbuchungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null,
  datum date not null default current_date,
  kostenart public.leistungsart not null default 'material',
  bezeichnung text not null check (length(trim(bezeichnung)) > 0),
  betrag_cents bigint not null,
  bestellung_id uuid,
  material_buchung_id uuid,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (bestellung_id, betrieb_id) references public.bestellungen (id, betrieb_id) on delete set null (bestellung_id),
  foreign key (material_buchung_id, betrieb_id) references public.material_buchungen (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index kostenbuchungen_auftrag_idx on public.kostenbuchungen (auftrag_id, datum desc);
create index kostenbuchungen_bestellung_idx on public.kostenbuchungen (bestellung_id) where bestellung_id is not null;
create index kostenbuchungen_material_idx on public.kostenbuchungen (material_buchung_id) where material_buchung_id is not null;
create trigger kostenbuchungen_aktualisiert before update on public.kostenbuchungen
  for each row execute function intern.aktualisiert_setzen();

-- Buchungen aus einer Lagerentnahme gehören zur Materialbuchung und werden
-- mit ihr gelöscht, nicht einzeln.
create function intern.kostenbuchung_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.material_buchung_id is not null then
        raise exception 'Kosten aus dem Lager entstehen über die Materialbuchung.' using errcode = 'P0001';
      end if;
    elsif old.material_buchung_id is not null then
      raise exception 'Diese Kosten stammen aus einer Lagerentnahme. Ändere oder lösch die Materialbuchung.' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger kostenbuchungen_schutz before insert or update or delete on public.kostenbuchungen
  for each row execute function intern.kostenbuchung_schuetzen();
call intern.rls_standard('kostenbuchungen', 'buero', 'buero');

create function intern.material_buchung_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.menge, new.katalog_id, new.aus_lager, new.auftrag_id, new.einheit, new.erstellt_von)
         is distinct from
         (old.menge, old.katalog_id, old.aus_lager, old.auftrag_id, old.einheit, old.erstellt_von) then
    raise exception 'Menge und Artikel stehen fest. Lösch die Buchung und leg sie neu an.' using errcode = 'P0001';
  end if;
  new.aktualisiert_am := now();
  return new;
end $$;
create trigger material_buchungen_schutz before update on public.material_buchungen
  for each row execute function intern.material_buchung_schuetzen();

create function intern.material_buchung_wirken()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_ek bigint;
begin
  if tg_op = 'INSERT' then
    if new.aus_lager then
      if new.katalog_id is null then
        raise exception 'Aus dem Lager lässt sich nur ein Artikel aus dem Katalog buchen.' using errcode = 'P0001';
      end if;
      insert into public.lagerbestand (betrieb_id, katalog_id, menge)
        values (new.betrieb_id, new.katalog_id, -new.menge)
        on conflict (betrieb_id, katalog_id) do update set menge = public.lagerbestand.menge + excluded.menge;
      select ek_cents into v_ek from public.katalog where id = new.katalog_id and betrieb_id = new.betrieb_id;
      if v_ek is not null and v_ek > 0 then
        insert into public.kostenbuchungen (betrieb_id, auftrag_id, datum, kostenart, bezeichnung, betrag_cents, material_buchung_id, erstellt_von)
          values (new.betrieb_id, new.auftrag_id, new.datum, 'material', 'Lager: ' || new.bezeichnung,
                  round(new.menge * v_ek)::bigint, new.id, new.erstellt_von);
      end if;
    end if;
    return null;
  end if;

  -- DELETE: Entnahme zurück ins Lager. Die Kostenbuchung geht über den
  -- Fremdschlüssel mit.
  if old.aus_lager and old.katalog_id is not null then
    update public.lagerbestand set menge = menge + old.menge
      where betrieb_id = old.betrieb_id and katalog_id = old.katalog_id;
  end if;
  return null;
end $$;
create trigger material_buchungen_wirkung after insert or delete on public.material_buchungen
  for each row execute function intern.material_buchung_wirken();

-- Artikel für die Materialbuchung, ohne Preise, für alle im Betrieb.
create function public.katalog_namen()
returns table (id uuid, nummer text, kurztext text, einheit text, leistungsart public.leistungsart, lager_menge numeric)
language sql stable security definer set search_path = ''
as $$
  select k.id, k.nummer, k.kurztext, k.einheit, k.leistungsart, l.menge
  from public.katalog k
  left join public.lagerbestand l on l.katalog_id = k.id and l.betrieb_id = k.betrieb_id
  where k.betrieb_id = public.aktueller_betrieb_id() and k.aktiv
  order by k.kurztext
$$;

-- Wareneingang: bucht die jetzt gelieferten Mengen.
--   p_mengen: [{ "position_id": "<uuid>", "menge": 3 }]
-- Mit Auftrag entstehen Materialkosten am Auftrag, ohne Auftrag wächst das Lager.
create function public.wareneingang_buchen(p_bestellung_id uuid, p_mengen jsonb)
returns public.bestellungen
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.bestellungen;
  v_lieferant text;
  v_eintrag jsonb;
  v_pos public.bestell_positionen;
  v_menge numeric;
  v_kosten bigint := 0;
  v_gebucht int := 0;
begin
  select * into v_b from public.bestellungen where id = p_bestellung_id for update;
  perform intern.buero_pruefen(v_b.betrieb_id);
  if v_b.status = 'storniert' then
    raise exception 'Die Bestellung ist storniert.' using errcode = 'P0001';
  end if;
  if p_mengen is null or jsonb_typeof(p_mengen) <> 'array' then
    raise exception 'Keine Mengen übergeben.' using errcode = 'P0001';
  end if;

  for v_eintrag in select * from jsonb_array_elements(p_mengen) loop
    v_menge := (v_eintrag ->> 'menge')::numeric;
    if v_menge is null or v_menge = 0 then
      continue;
    end if;
    if v_menge < 0 then
      raise exception 'Gelieferte Mengen sind positiv.' using errcode = 'P0001';
    end if;
    select * into v_pos from public.bestell_positionen
      where id = (v_eintrag ->> 'position_id')::uuid and bestellung_id = v_b.id
      for update;
    if not found then
      raise exception 'Position gehört nicht zu dieser Bestellung.' using errcode = 'P0001';
    end if;
    update public.bestell_positionen set geliefert = geliefert + v_menge where id = v_pos.id;
    v_gebucht := v_gebucht + 1;
    if v_b.auftrag_id is not null then
      v_kosten := v_kosten + round(v_menge * v_pos.ek_cents)::bigint;
    elsif v_pos.katalog_id is not null then
      insert into public.lagerbestand (betrieb_id, katalog_id, menge)
        values (v_b.betrieb_id, v_pos.katalog_id, v_menge)
        on conflict (betrieb_id, katalog_id) do update set menge = public.lagerbestand.menge + excluded.menge;
    end if;
  end loop;

  if v_gebucht = 0 then
    raise exception 'Trag mindestens eine gelieferte Menge ein.' using errcode = 'P0001';
  end if;

  if v_b.auftrag_id is not null and v_kosten > 0 then
    select name into v_lieferant from public.lieferanten where id = v_b.lieferant_id;
    insert into public.kostenbuchungen (betrieb_id, auftrag_id, kostenart, bezeichnung, betrag_cents, bestellung_id)
      values (v_b.betrieb_id, v_b.auftrag_id, 'material',
              'Wareneingang ' || coalesce(v_lieferant, '') || ' (' || v_b.nummer || ')', v_kosten, v_b.id);
  end if;

  update public.bestellungen b set
    status = case
      when not exists (select 1 from public.bestell_positionen p where p.bestellung_id = b.id and p.geliefert < p.menge)
        then 'geliefert' else 'teilgeliefert' end
    where b.id = v_b.id
    returning * into v_b;
  return v_b;
end $$;

-- ---------------------------------------------------------------------------
-- Eingangsrechnungen. Mit Auftrag zählen sie in dessen Nachkalkulation, ohne
-- Auftrag sind es Betriebskosten nach Kategorie. Gutschriften sind negativ.
-- ---------------------------------------------------------------------------
create table public.eingangsrechnungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  lieferant_id uuid,
  lieferant_name text not null default '',
  -- Rechnungsnummer des Lieferanten
  nummer text,
  rechnungsdatum date not null default current_date,
  faellig_am date,
  netto_cents bigint not null,
  ust_satz numeric(4, 2) not null default 19 check (ust_satz >= 0 and ust_satz <= 30),
  ust_cents bigint not null default 0,
  brutto_cents bigint not null,
  status text not null default 'neu' check (status in ('neu', 'geprueft', 'bezahlt')),
  bezahlt_am date,
  auftrag_id uuid,
  bestellung_id uuid,
  kostenart public.leistungsart not null default 'material',
  kategorie text not null default 'sonstiges'
    check (kategorie in ('material', 'fahrzeug', 'werkzeug', 'versicherung', 'miete', 'buero', 'sonstiges')),
  notiz text,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (brutto_cents = netto_cents + ust_cents),
  check ((status = 'bezahlt') = (bezahlt_am is not null)),
  foreign key (lieferant_id, betrieb_id) references public.lieferanten (id, betrieb_id) on delete set null (lieferant_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id),
  foreign key (bestellung_id, betrieb_id) references public.bestellungen (id, betrieb_id) on delete set null (bestellung_id),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index eingangsrechnungen_betrieb_idx on public.eingangsrechnungen (betrieb_id, rechnungsdatum desc);
create index eingangsrechnungen_auftrag_idx on public.eingangsrechnungen (auftrag_id) where auftrag_id is not null;
create index eingangsrechnungen_bestellung_idx on public.eingangsrechnungen (bestellung_id) where bestellung_id is not null;
-- Dieselbe Rechnung desselben Lieferanten nicht zweimal erfassen.
create unique index eingangsrechnungen_doppelt_idx
  on public.eingangsrechnungen (betrieb_id, lower(trim(lieferant_name)), lower(trim(nummer)))
  where nummer is not null and trim(nummer) <> '';

create function intern.eingangsrechnung_pflegen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.lieferant_id is not null and trim(coalesce(new.lieferant_name, '')) = '' then
    select name into new.lieferant_name from public.lieferanten
      where id = new.lieferant_id and betrieb_id = new.betrieb_id;
  end if;
  if trim(coalesce(new.lieferant_name, '')) = '' then
    raise exception 'Von wem ist die Rechnung? Trag den Lieferanten ein.' using errcode = 'P0001';
  end if;
  if new.status = 'bezahlt' then
    new.bezahlt_am := coalesce(new.bezahlt_am, current_date);
  else
    new.bezahlt_am := null;
  end if;
  if tg_op = 'UPDATE' then
    new.aktualisiert_am := now();
  end if;
  return new;
end $$;
create trigger eingangsrechnungen_pflege before insert or update on public.eingangsrechnungen
  for each row execute function intern.eingangsrechnung_pflegen();
call intern.rls_standard('eingangsrechnungen', 'buero', 'buero');

create trigger eingangsrechnungen_dateien after delete on public.eingangsrechnungen
  for each row execute function intern.dateien_aufraeumen('eingangsrechnung');
create trigger bestellungen_dateien after delete on public.bestellungen
  for each row execute function intern.dateien_aufraeumen('bestellung');

-- ---------------------------------------------------------------------------
-- Kostensätze: was eine Arbeitsstunde den Betrieb kostet (Lohn mit
-- Nebenkosten). Zeile ohne Mitarbeiter = Standard des Betriebs. Sieht nur der
-- Inhaber; das Büro bekommt in der Nachkalkulation die Summe.
-- ---------------------------------------------------------------------------
create table public.kostensaetze (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  mitarbeiter_id uuid,
  kostensatz_cents bigint not null check (kostensatz_cents >= 0),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique nulls not distinct (betrieb_id, mitarbeiter_id),
  foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete cascade
);
create trigger kostensaetze_aktualisiert before update on public.kostensaetze
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('kostensaetze', 'admin', 'admin');

-- ---------------------------------------------------------------------------
-- Nachkalkulation
-- Soll kommt aus den angenommenen Angeboten und Nachträgen, Ist aus Zeiten,
-- Kostenbuchungen und Eingangsrechnungen. Alles netto.
--
-- Lohn im Soll: Positionen mit Einkaufspreis zählen Menge mal Einkaufspreis.
-- Ohne Einkaufspreis werden Stunden abgeleitet (Stundenpositionen direkt,
-- sonst Positionswert durch Verrechnungssatz) und mit dem Standard-Kostensatz
-- bewertet.
-- Wareneingang und Rechnung zur selben Bestellung zählen nicht doppelt: Ist
-- die Rechnung am Auftrag erfasst, gilt die Rechnung.
-- ---------------------------------------------------------------------------
create function intern.nachkalkulation(p_betrieb_id uuid, p_auftrag_ids uuid[])
returns table (
  auftrag_id uuid,
  erloes_cents bigint,
  fakturiert_cents bigint,
  soll_lohn_cents bigint,
  soll_material_cents bigint,
  soll_fremd_cents bigint,
  soll_geraet_cents bigint,
  soll_sonstiges_cents bigint,
  ist_lohn_cents bigint,
  ist_material_cents bigint,
  ist_fremd_cents bigint,
  ist_geraet_cents bigint,
  ist_sonstiges_cents bigint,
  stunden_soll numeric,
  stunden_ist numeric,
  ek_fehlt int,
  kostensatz_fehlt boolean
)
language sql stable set search_path = ''
as $$
  with a as (
    select au.id from public.auftraege au
    where au.betrieb_id = p_betrieb_id and au.id = any (p_auftrag_ids)
  ),
  betrieb as (
    select b.stundensatz_cents,
           (select k.kostensatz_cents from public.kostensaetze k
             where k.betrieb_id = b.id and k.mitarbeiter_id is null) as kostensatz_cents
    from public.betriebe b where b.id = p_betrieb_id
  ),
  erloes as (
    select an.auftrag_id, sum(an.netto_cents)::bigint as cents
    from public.angebote an
    where an.betrieb_id = p_betrieb_id and an.status = 'angenommen' and an.auftrag_id in (select id from a)
    group by an.auftrag_id
  ),
  positionen as (
    select an.auftrag_id, p.leistungsart, p.menge, p.ek_cents, p.gesamt_cents,
           case when p.leistungsart = 'lohn' then
             case when lower(trim(p.einheit)) in ('std', 'std.', 'h', 'stunde', 'stunden') then p.menge
                  else p.gesamt_cents::numeric / nullif(b.stundensatz_cents, 0) end
           end as stunden,
           b.kostensatz_cents
    from public.angebote an
    join public.angebot_positionen p on p.angebot_id = an.id
    cross join betrieb b
    where an.betrieb_id = p_betrieb_id and an.status = 'angenommen' and an.auftrag_id in (select id from a)
      and p.art = 'position' and not p.optional
  ),
  soll as (
    select auftrag_id, leistungsart,
           sum(case
             when ek_cents is not null then round(menge * ek_cents)
             when leistungsart = 'lohn' then round(coalesce(stunden, 0) * coalesce(kostensatz_cents, 0))
             else 0 end)::bigint as cents,
           sum(coalesce(stunden, 0)) as stunden,
           count(*) filter (where ek_cents is null and leistungsart <> 'lohn')::int as ek_fehlt,
           bool_or(leistungsart = 'lohn' and ek_cents is null and kostensatz_cents is null) as satz_fehlt
    from positionen group by auftrag_id, leistungsart
  ),
  zeit as (
    select z.auftrag_id,
           sum(z.minuten) / 60.0 as stunden,
           sum(round(z.minuten / 60.0 * coalesce(ks.kostensatz_cents, b.kostensatz_cents, 0)))::bigint as cents,
           bool_or(ks.kostensatz_cents is null and b.kostensatz_cents is null) as satz_fehlt
    from public.zeiten z
    cross join betrieb b
    left join public.kostensaetze ks on ks.betrieb_id = z.betrieb_id and ks.mitarbeiter_id = z.mitarbeiter_id
    where z.betrieb_id = p_betrieb_id and z.minuten is not null and z.auftrag_id in (select id from a)
    group by z.auftrag_id
  ),
  buchungen as (
    select kb.auftrag_id, kb.kostenart, sum(kb.betrag_cents)::bigint as cents
    from public.kostenbuchungen kb
    where kb.betrieb_id = p_betrieb_id and kb.auftrag_id in (select id from a)
      and not (kb.bestellung_id is not null and exists (
        select 1 from public.eingangsrechnungen er
        where er.bestellung_id = kb.bestellung_id and er.auftrag_id = kb.auftrag_id))
    group by kb.auftrag_id, kb.kostenart
  ),
  belege as (
    select er.auftrag_id, er.kostenart, sum(er.netto_cents)::bigint as cents
    from public.eingangsrechnungen er
    where er.betrieb_id = p_betrieb_id and er.auftrag_id in (select id from a)
    group by er.auftrag_id, er.kostenart
  ),
  ist as (
    select auftrag_id, kostenart, sum(cents)::bigint as cents
    from (select * from buchungen union all select * from belege) x
    group by auftrag_id, kostenart
  ),
  faktura as (
    select r.auftrag_id, sum(r.netto_cents - r.abschlaege_netto_cents)::bigint as cents
    from public.rechnungen r
    where r.betrieb_id = p_betrieb_id and r.festgeschrieben_am is not null and r.status <> 'storniert'
      and r.auftrag_id in (select id from a)
    group by r.auftrag_id
  )
  select
    a.id,
    coalesce((select cents from erloes e where e.auftrag_id = a.id), 0),
    coalesce((select cents from faktura f where f.auftrag_id = a.id), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'lohn'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'material'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'fremd'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'geraet'), 0),
    coalesce((select cents from soll s where s.auftrag_id = a.id and s.leistungsart = 'sonstiges'), 0),
    coalesce((select cents from zeit z where z.auftrag_id = a.id), 0)
      + coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'lohn'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'material'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'fremd'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'geraet'), 0),
    coalesce((select cents from ist i where i.auftrag_id = a.id and i.kostenart = 'sonstiges'), 0),
    round(coalesce((select sum(stunden) from soll s where s.auftrag_id = a.id), 0), 2),
    round(coalesce((select stunden from zeit z where z.auftrag_id = a.id), 0), 2),
    coalesce((select sum(ek_fehlt) from soll s where s.auftrag_id = a.id), 0)::int,
    coalesce((select bool_or(satz_fehlt) from soll s where s.auftrag_id = a.id), false)
      or coalesce((select satz_fehlt from zeit z where z.auftrag_id = a.id), false)
  from a
$$;

-- Ein Auftrag. Nur fürs Büro.
create function public.auftrag_nachkalkulation(p_auftrag_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
  v jsonb;
begin
  if v_betrieb is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  select to_jsonb(n) into v from intern.nachkalkulation(v_betrieb, array[p_auftrag_id]) n;
  if v is null then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  return v;
end $$;

-- Alle Aufträge eines Zeitraums. Maßgeblich ist der Abschluss, sonst das
-- Anlagedatum. Stornierte Aufträge bleiben draußen.
create function public.auswertung_auftraege(p_von date default null, p_bis date default null)
returns table (
  auftrag_id uuid,
  nummer text,
  titel text,
  status public.auftrag_status,
  kunde_name text,
  stichtag date,
  erloes_cents bigint,
  fakturiert_cents bigint,
  soll_cents bigint,
  ist_cents bigint,
  stunden_soll numeric,
  stunden_ist numeric,
  kostensatz_fehlt boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
begin
  if v_betrieb is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  return query
  with auswahl as (
    select au.id, au.nummer, au.titel, au.status, au.kunde_id,
           coalesce(au.abgeschlossen_am, au.erstellt_am::date) as stichtag
    from public.auftraege au
    where au.betrieb_id = v_betrieb and au.status <> 'storniert'
      and (p_von is null or coalesce(au.abgeschlossen_am, au.erstellt_am::date) >= p_von)
      and (p_bis is null or coalesce(au.abgeschlossen_am, au.erstellt_am::date) <= p_bis)
  )
  select s.id, s.nummer, s.titel, s.status, k.anzeigename, s.stichtag,
         n.erloes_cents, n.fakturiert_cents,
         n.soll_lohn_cents + n.soll_material_cents + n.soll_fremd_cents + n.soll_geraet_cents + n.soll_sonstiges_cents,
         n.ist_lohn_cents + n.ist_material_cents + n.ist_fremd_cents + n.ist_geraet_cents + n.ist_sonstiges_cents,
         n.stunden_soll, n.stunden_ist, n.kostensatz_fehlt
  from auswahl s
  join public.kunden k on k.id = s.kunde_id
  join intern.nachkalkulation(v_betrieb, (select array_agg(id) from auswahl)) n on n.auftrag_id = s.id
  order by s.stichtag desc, s.nummer desc;
end $$;

-- Betriebskosten: Eingangsrechnungen ohne Auftrag, nach Kategorie.
create function public.auswertung_betriebskosten(p_von date default null, p_bis date default null)
returns table (kategorie text, netto_cents bigint, anzahl int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
begin
  if v_betrieb is null or not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  return query
  select er.kategorie, sum(er.netto_cents)::bigint, count(*)::int
  from public.eingangsrechnungen er
  where er.betrieb_id = v_betrieb and er.auftrag_id is null
    and (p_von is null or er.rechnungsdatum >= p_von)
    and (p_bis is null or er.rechnungsdatum <= p_bis)
  group by er.kategorie
  order by 2 desc;
end $$;

-- ---------------------------------------------------------------------------
-- Kontoauszug: importierte Umsätze. Eine Zuordnung erzeugt die Zahlung an der
-- Rechnung; wird die Zahlung gelöscht, ist der Umsatz wieder offen.
-- ---------------------------------------------------------------------------
create table public.bank_buchungen (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  datum date not null,
  -- Eingang positiv, Ausgang negativ
  betrag_cents bigint not null check (betrag_cents <> 0),
  name text,
  iban text,
  verwendungszweck text,
  -- Schlüssel gegen doppelten Import derselben Zeile
  referenz text not null check (length(referenz) between 8 and 200),
  quelle text not null default 'import' check (quelle in ('import', 'bankabruf')),
  zahlung_id uuid,
  ignoriert boolean not null default false,
  erstellt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, referenz),
  foreign key (zahlung_id, betrieb_id) references public.zahlungen (id, betrieb_id) on delete set null (zahlung_id)
);
create index bank_buchungen_betrieb_idx on public.bank_buchungen (betrieb_id, datum desc);
create index bank_buchungen_zahlung_idx on public.bank_buchungen (zahlung_id) where zahlung_id is not null;

-- Die Verknüpfung zur Zahlung setzt nur die Zuordnung.
create function intern.bank_buchung_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and new.zahlung_id is not null then
      raise exception 'Zahlungen entstehen über die Zuordnung.' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' and (new.zahlung_id, new.betrag_cents, new.datum, new.referenz)
        is distinct from (old.zahlung_id, old.betrag_cents, old.datum, old.referenz) then
      raise exception 'Ein importierter Umsatz lässt sich nicht ändern.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger bank_buchungen_schutz before insert or update on public.bank_buchungen
  for each row execute function intern.bank_buchung_schuetzen();
call intern.rls_standard('bank_buchungen', 'buero', 'buero');

create function public.bankbuchung_zuordnen(p_buchung_id uuid, p_rechnung_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.bank_buchungen;
  v_r public.rechnungen;
  v_zahlung uuid;
begin
  select * into v_b from public.bank_buchungen where id = p_buchung_id for update;
  perform intern.buero_pruefen(v_b.betrieb_id);
  if v_b.zahlung_id is not null then
    raise exception 'Der Umsatz ist schon einer Rechnung zugeordnet.' using errcode = 'P0001';
  end if;
  if v_b.betrag_cents <= 0 then
    raise exception 'Nur Zahlungseingänge lassen sich einer Rechnung zuordnen.' using errcode = 'P0001';
  end if;
  select * into v_r from public.rechnungen where id = p_rechnung_id and betrieb_id = v_b.betrieb_id for update;
  if not found then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;

  insert into public.zahlungen (betrieb_id, rechnung_id, datum, betrag_cents, art, referenz, notiz)
    values (v_b.betrieb_id, v_r.id, v_b.datum, v_b.betrag_cents, 'ueberweisung',
            nullif(left(coalesce(v_b.verwendungszweck, ''), 140), ''), 'Aus Kontoauszug')
    returning id into v_zahlung;
  update public.bank_buchungen set zahlung_id = v_zahlung, ignoriert = false where id = v_b.id;
  return v_zahlung;
end $$;

-- ---------------------------------------------------------------------------
-- Protokoll der Änderungen an kaufmännisch relevanten Tabellen
-- ---------------------------------------------------------------------------
create trigger eingangsrechnungen_protokoll after insert or update or delete on public.eingangsrechnungen
  for each row execute function intern.protokollieren();
create trigger kostenbuchungen_protokoll after insert or update or delete on public.kostenbuchungen
  for each row execute function intern.protokollieren();
create trigger kostensaetze_protokoll after insert or update or delete on public.kostensaetze
  for each row execute function intern.protokollieren();

call intern.rechte_haerten();

grant execute on function public.portal_ansicht(text) to anon;
grant execute on function public.portal_angebot_entscheiden(text, boolean, text, text) to anon;
