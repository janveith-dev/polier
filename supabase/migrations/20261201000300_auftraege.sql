-- Polier · Aufträge, Plantafel, Zeiterfassung, Bautagebuch

create type public.auftrag_status as enum ('geplant', 'in_arbeit', 'abgeschlossen', 'abgerechnet', 'storniert');
create type public.gewaehrleistung_grundlage as enum ('bgb', 'vob');
create type public.termin_art as enum ('einsatz', 'besichtigung', 'wartung', 'abwesenheit', 'sonstiges');

-- ---------------------------------------------------------------------------
-- Aufträge
-- ---------------------------------------------------------------------------
create table public.auftraege (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  nummer text,
  status public.auftrag_status not null default 'geplant',
  kunde_id uuid not null,
  objekt_id uuid,
  anfrage_id uuid,
  titel text not null check (length(trim(titel)) > 0),
  beschreibung text,
  start_geplant date,
  ende_geplant date,
  abgeschlossen_am date,
  abnahme_am date,
  gewaehrleistung_grundlage public.gewaehrleistung_grundlage not null default 'bgb',
  gewaehrleistung_ende date,
  verantwortlich_id uuid,
  archiviert_am timestamptz,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  unique (betrieb_id, nummer),
  check (ende_geplant is null or start_geplant is null or ende_geplant >= start_geplant),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete restrict,
  foreign key (objekt_id, betrieb_id) references public.objekte (id, betrieb_id) on delete set null (objekt_id),
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete set null (anfrage_id),
  foreign key (verantwortlich_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (verantwortlich_id)
);
create index auftraege_betrieb_status_idx on public.auftraege (betrieb_id, status);
create index auftraege_kunde_idx on public.auftraege (kunde_id);

create function intern.auftrag_nummer_setzen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.nummer is null or trim(new.nummer) = '' then
    new.nummer := intern.naechste_nummer(new.betrieb_id, 'auftrag');
  end if;
  return new;
end $$;
create trigger auftraege_nummer before insert on public.auftraege
  for each row execute function intern.auftrag_nummer_setzen();

-- Gewährleistungsende aus Abnahme und Grundlage: BGB § 634a fünf Jahre bei
-- Bauwerken, VOB/B § 13 vier Jahre. Ein von Hand gesetztes Ende bleibt stehen.
create function intern.auftrag_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_jahre int := case new.gewaehrleistung_grundlage when 'vob' then 4 else 5 end;
begin
  new.aktualisiert_am := now();
  if new.abnahme_am is null then
    new.gewaehrleistung_ende := null;
  elsif tg_op = 'INSERT' then
    new.gewaehrleistung_ende := coalesce(new.gewaehrleistung_ende, (new.abnahme_am + make_interval(years => v_jahre))::date);
  elsif new.abnahme_am is distinct from old.abnahme_am
     or new.gewaehrleistung_grundlage is distinct from old.gewaehrleistung_grundlage then
    if new.gewaehrleistung_ende is not distinct from old.gewaehrleistung_ende then
      new.gewaehrleistung_ende := (new.abnahme_am + make_interval(years => v_jahre))::date;
    end if;
  end if;
  if new.status in ('abgeschlossen', 'abgerechnet') and new.abgeschlossen_am is null then
    new.abgeschlossen_am := current_date;
  end if;
  return new;
end $$;
create trigger auftraege_pflegen before insert or update on public.auftraege
  for each row execute function intern.auftrag_pflegen();

call intern.rls_standard('auftraege', 'alle', 'buero');

alter table public.angebote
  add foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id);

-- Angebote: Annahme läuft nur über angebot_annehmen(), angenommene Angebote
-- lassen sich nicht löschen.
create function intern.angebot_status_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.status = 'angenommen' then
      raise exception 'Ein angenommenes Angebot lässt sich nicht löschen.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' and new.status = 'angenommen' then
    raise exception 'Angebote werden über die Annahme-Funktion angenommen.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.status = 'angenommen' and old.status <> 'angenommen' then
    raise exception 'Angebote werden über die Annahme-Funktion angenommen.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger angebote_status_schutz before insert or update or delete on public.angebote
  for each row execute function intern.angebot_status_schuetzen();

-- Annahme eines Angebots: legt den Auftrag an (bei Nachträgen wird der
-- bestehende Auftrag verwendet) und setzt die Anfrage auf gewonnen.
create function intern.angebot_annehmen(p_angebot_id uuid, p_name text, p_bild text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_a public.angebote;
  v_auftrag uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id for update;
  if not found then
    raise exception 'Angebot nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_a.status = 'angenommen' then
    return v_a.auftrag_id;
  end if;
  if v_a.status not in ('entwurf', 'versendet') then
    raise exception 'Dieses Angebot kann nicht mehr angenommen werden.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.angebot_positionen where angebot_id = p_angebot_id and art = 'position' and not optional) then
    raise exception 'Das Angebot hat keine Positionen.' using errcode = 'P0001';
  end if;

  v_auftrag := v_a.auftrag_id;
  if v_auftrag is null then
    insert into public.auftraege (betrieb_id, kunde_id, objekt_id, anfrage_id, titel)
    values (v_a.betrieb_id, v_a.kunde_id, v_a.objekt_id, v_a.anfrage_id, v_a.titel)
    returning id into v_auftrag;
  end if;

  update public.angebote set
    status = 'angenommen',
    angenommen_am = now(),
    versendet_am = coalesce(versendet_am, now()),
    unterschrift_name = nullif(trim(coalesce(p_name, '')), ''),
    unterschrift_bild = p_bild,
    auftrag_id = v_auftrag
  where id = p_angebot_id;

  if v_a.anfrage_id is not null then
    update public.anfragen set status = 'gewonnen' where id = v_a.anfrage_id and status <> 'gewonnen';
  end if;
  return v_auftrag;
end $$;

create function public.angebot_annehmen(p_angebot_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.ist_buero() or not public.betrieb_schreibbar() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.angebote where id = p_angebot_id and betrieb_id = public.aktueller_betrieb_id()) then
    raise exception 'Angebot nicht gefunden.' using errcode = 'P0002';
  end if;
  return intern.angebot_annehmen(p_angebot_id, null, null);
end $$;

-- ---------------------------------------------------------------------------
-- Termine (Plantafel)
-- ---------------------------------------------------------------------------
create table public.termine (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art public.termin_art not null default 'einsatz',
  titel text not null check (length(trim(titel)) > 0),
  auftrag_id uuid,
  kunde_id uuid,
  anfrage_id uuid,
  beginn timestamptz not null,
  ende timestamptz not null,
  ganztaegig boolean not null default false,
  ort text,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (ende >= beginn),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete set null (kunde_id),
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete set null (anfrage_id)
);
create index termine_betrieb_zeit_idx on public.termine (betrieb_id, beginn, ende);
create index termine_auftrag_idx on public.termine (auftrag_id);
create trigger termine_aktualisiert before update on public.termine
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('termine', 'alle', 'buero');

create table public.termin_mitarbeiter (
  termin_id uuid not null,
  mitarbeiter_id uuid not null,
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  primary key (termin_id, mitarbeiter_id),
  foreign key (termin_id, betrieb_id) references public.termine (id, betrieb_id) on delete cascade,
  foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete cascade
);
create index termin_mitarbeiter_mitarbeiter_idx on public.termin_mitarbeiter (mitarbeiter_id);
call intern.rls_standard('termin_mitarbeiter', 'alle', 'buero');

-- ---------------------------------------------------------------------------
-- Zeiterfassung. Ein Eintrag ohne Ende ist eine laufende Stempeluhr.
-- ---------------------------------------------------------------------------
create table public.zeiten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  mitarbeiter_id uuid not null default public.aktueller_mitarbeiter_id(),
  auftrag_id uuid,
  beginn timestamptz not null default now(),
  ende timestamptz,
  pause_minuten int not null default 0 check (pause_minuten >= 0),
  minuten int generated always as (
    case when ende is null then null
      else greatest(0, (extract(epoch from (ende - beginn)) / 60)::int - pause_minuten)
    end
  ) stored,
  taetigkeit text,
  notiz text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check (ende is null or ende > beginn),
  -- Gebuchte Zeiten gehen nicht verloren: Wer Zeiten hat, wird deaktiviert statt gelöscht.
  constraint zeiten_mitarbeiter_fkey foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete restrict,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete set null (auftrag_id)
);
create index zeiten_betrieb_beginn_idx on public.zeiten (betrieb_id, beginn desc);
create index zeiten_auftrag_idx on public.zeiten (auftrag_id);
create unique index zeiten_eine_laufende_uhr on public.zeiten (mitarbeiter_id) where ende is null;
create trigger zeiten_aktualisiert before update on public.zeiten
  for each row execute function intern.aktualisiert_setzen();

-- Büro sieht und pflegt alle Zeiten, Monteure nur die eigenen.
alter table public.zeiten enable row level security;
create policy zeiten_lesen on public.zeiten for select to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
create policy zeiten_anlegen on public.zeiten for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
-- Eine laufende eigene Uhr lässt sich immer stoppen, auch im Lesemodus.
create policy zeiten_aendern on public.zeiten for update to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (
      ((select public.betrieb_schreibbar())
        and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id())))
      or (ende is null and mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
    )
  )
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
create policy zeiten_loeschen on public.zeiten for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );

-- ---------------------------------------------------------------------------
-- Bautagebuch
-- ---------------------------------------------------------------------------
create table public.bautagebuch (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null,
  datum date not null default current_date,
  wetter text,
  text text not null check (length(trim(text)) > 0),
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index bautagebuch_auftrag_idx on public.bautagebuch (auftrag_id, datum desc);
create trigger bautagebuch_aktualisiert before update on public.bautagebuch
  for each row execute function intern.aktualisiert_setzen();
-- Jeder im Betrieb liest und schreibt ins Bautagebuch. Ändern und löschen
-- darf das Büro alles, Monteure nur ihre eigenen Einträge.
alter table public.bautagebuch enable row level security;
create policy bautagebuch_lesen on public.bautagebuch for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));
create policy bautagebuch_anlegen on public.bautagebuch for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );
create policy bautagebuch_aendern on public.bautagebuch for update to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  )
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );
create policy bautagebuch_loeschen on public.bautagebuch for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );

-- ---------------------------------------------------------------------------
-- Mängel
-- ---------------------------------------------------------------------------
create table public.maengel (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null,
  titel text not null check (length(trim(titel)) > 0),
  beschreibung text,
  frist date,
  behoben_am date,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index maengel_auftrag_idx on public.maengel (auftrag_id);
create trigger maengel_aktualisiert before update on public.maengel
  for each row execute function intern.aktualisiert_setzen();
-- Mängel legt jeder an und jeder hakt sie ab (auch der Monteur, der den
-- Mangel behebt). Löschen darf das Büro alles, Monteure nur eigene.
alter table public.maengel enable row level security;
create policy maengel_lesen on public.maengel for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));
create policy maengel_anlegen on public.maengel for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );
create policy maengel_aendern on public.maengel for update to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.betrieb_schreibbar()))
  with check (betrieb_id = (select public.aktueller_betrieb_id()));
create policy maengel_loeschen on public.maengel for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or erstellt_von = (select public.aktueller_mitarbeiter_id()))
  );

call intern.rechte_haerten();
