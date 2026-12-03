-- Polier · Zeiten mit Freigabe, Tagesbericht, Tagesrouten

-- ---------------------------------------------------------------------------
-- Zeiten: Freigabe in drei Schritten und Buchung auf eine Angebotsposition.
--   offen        der Mitarbeiter kann ändern
--   eingereicht  liegt beim Büro; der Mitarbeiter kann sie zurückholen
--   freigegeben  steht fest; nur das Büro nimmt die Freigabe zurück
-- ---------------------------------------------------------------------------
alter table public.angebot_positionen
  add constraint angebot_positionen_id_betrieb_key unique (id, betrieb_id);

alter table public.zeiten
  add column status text not null default 'offen' check (status in ('offen', 'eingereicht', 'freigegeben')),
  add column freigegeben_am timestamptz,
  add column freigegeben_von uuid,
  add column angebot_position_id uuid,
  add foreign key (freigegeben_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (freigegeben_von),
  add foreign key (angebot_position_id, betrieb_id) references public.angebot_positionen (id, betrieb_id) on delete set null (angebot_position_id),
  add constraint zeiten_laufend_offen_check check (status = 'offen' or ende is not null);
create index zeiten_status_idx on public.zeiten (betrieb_id, status) where status <> 'freigegeben';
create index zeiten_position_idx on public.zeiten (angebot_position_id) where angebot_position_id is not null;

-- Bewusst kein SECURITY DEFINER: current_user ist hier die API-Rolle.
create function intern.zeit_freigabe_pruefen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
  v_inhalt boolean;
begin
  if tg_op = 'DELETE' then
    if v_api then
      if old.status = 'freigegeben' then
        raise exception 'Die Zeit ist freigegeben. Nimm erst die Freigabe zurück.' using errcode = 'P0001';
      end if;
      if old.status = 'eingereicht' and not public.ist_buero() then
        raise exception 'Die Zeit ist eingereicht. Hol sie erst zurück.' using errcode = 'P0001';
      end if;
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if v_api and new.status = 'freigegeben' and not public.ist_buero() then
      raise exception 'Freigeben kann nur das Büro.' using errcode = '42501';
    end if;
  else
    v_inhalt := (new.mitarbeiter_id, new.auftrag_id, new.beginn, new.ende, new.pause_minuten,
                 new.taetigkeit, new.notiz, new.angebot_position_id)
      is distinct from
                (old.mitarbeiter_id, old.auftrag_id, old.beginn, old.ende, old.pause_minuten,
                 old.taetigkeit, old.notiz, old.angebot_position_id);
    if v_api then
      if old.status = 'freigegeben' and new.status = 'freigegeben' and v_inhalt then
        raise exception 'Die Zeit ist freigegeben. Nimm erst die Freigabe zurück.' using errcode = 'P0001';
      end if;
      if not public.ist_buero() then
        if old.status = 'freigegeben' or new.status = 'freigegeben' then
          raise exception 'Freigeben und zurücknehmen kann nur das Büro.' using errcode = '42501';
        end if;
        if old.status = 'eingereicht' and v_inhalt then
          raise exception 'Die Zeit ist eingereicht. Hol sie erst zurück.' using errcode = 'P0001';
        end if;
      end if;
    end if;
  end if;

  if new.status = 'freigegeben' then
    if tg_op = 'INSERT' or old.status <> 'freigegeben' then
      new.freigegeben_am := now();
      new.freigegeben_von := public.aktueller_mitarbeiter_id();
    else
      new.freigegeben_am := old.freigegeben_am;
      new.freigegeben_von := old.freigegeben_von;
    end if;
  else
    new.freigegeben_am := null;
    new.freigegeben_von := null;
  end if;
  return new;
end $$;
create trigger zeiten_freigabe before insert or update or delete on public.zeiten
  for each row execute function intern.zeit_freigabe_pruefen();

-- Die Position muss zum Auftrag der Zeit gehören. Mit den Rechten des
-- Eigentümers, weil Monteure Angebote nicht lesen.
create function intern.zeit_position_pruefen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.angebot_position_id is not null
     and (tg_op = 'INSERT'
       or new.angebot_position_id is distinct from old.angebot_position_id
       or new.auftrag_id is distinct from old.auftrag_id)
     and not exists (
       select 1
       from public.angebot_positionen p
       join public.angebote a on a.id = p.angebot_id
       where p.id = new.angebot_position_id and a.betrieb_id = new.betrieb_id
         and a.auftrag_id = new.auftrag_id and a.status = 'angenommen' and p.art = 'position'
     ) then
    raise exception 'Die Position gehört nicht zu diesem Auftrag.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger zeiten_position before insert or update on public.zeiten
  for each row execute function intern.zeit_position_pruefen();

-- Positionen eines Auftrags zum Buchen von Zeit, ohne Preise, für alle im
-- Betrieb. Dazu, was auf die Position schon gebucht ist.
create function public.auftrag_positionen(p_auftrag_id uuid)
returns table (
  id uuid,
  angebot_nummer text,
  kurztext text,
  menge numeric,
  einheit text,
  leistungsart public.leistungsart,
  stunden_ist numeric
)
language sql stable security definer set search_path = ''
as $$
  select p.id, an.nummer, p.kurztext, p.menge, p.einheit, p.leistungsart,
         coalesce((select round(sum(z.minuten) / 60.0, 2) from public.zeiten z
                    where z.angebot_position_id = p.id and z.betrieb_id = p.betrieb_id), 0)
  from public.angebote an
  join public.angebot_positionen p on p.angebot_id = an.id
  where an.betrieb_id = public.aktueller_betrieb_id() and an.auftrag_id = p_auftrag_id
    and an.status = 'angenommen' and p.art = 'position' and not p.optional
  order by an.datum, an.nummer, p.sortierung, p.id
$$;

-- ---------------------------------------------------------------------------
-- Tagesbericht: was an einem Tag auf einem Auftrag geleistet wurde, mit
-- Unterschrift. Stunden und Material kommen aus der Zeiterfassung und den
-- Materialbuchungen. Mit der Unterschrift wird der Stand festgehalten:
--   inhalt: { "zeiten": [{ name, beginn, ende, pause_minuten, minuten, taetigkeit }],
--             "material": [{ bezeichnung, menge, einheit }], "minuten": 480 }
-- ---------------------------------------------------------------------------
create table public.tagesberichte (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  auftrag_id uuid not null,
  datum date not null default current_date,
  arbeiten text check (length(arbeiten) <= 8000),
  bemerkung text check (length(bemerkung) <= 4000),
  status text not null default 'entwurf' check (status in ('entwurf', 'abgeschlossen')),
  inhalt jsonb,
  monteur_name text check (length(monteur_name) <= 120),
  -- Nur ein gezeichnetes PNG, keine fremde Adresse: das Bild landet im <img> der Kollegen.
  monteur_unterschrift text check (monteur_unterschrift is null
    or (length(monteur_unterschrift) <= 400000 and monteur_unterschrift like 'data:image/png;base64,%')),
  kunde_name text check (length(kunde_name) <= 120),
  kunde_unterschrift text check (kunde_unterschrift is null
    or (length(kunde_unterschrift) <= 400000 and kunde_unterschrift like 'data:image/png;base64,%')),
  abgeschlossen_am timestamptz,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id),
  check ((status = 'abgeschlossen') = (abgeschlossen_am is not null)),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index tagesberichte_auftrag_idx on public.tagesberichte (auftrag_id, datum desc);
create index tagesberichte_betrieb_idx on public.tagesberichte (betrieb_id, datum desc);

-- Abschließen geht nur über die Funktion, die den Stand festhält. Danach steht
-- der Bericht; nur das Büro öffnet ihn wieder.
create function intern.tagesbericht_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if v_api then
      if new.status <> 'entwurf' then
        raise exception 'Zum Abschließen braucht der Bericht eine Unterschrift.' using errcode = 'P0001';
      end if;
      new.inhalt := null;
      new.abgeschlossen_am := null;
    end if;
    return new;
  end if;

  if v_api then
    if old.status = 'abgeschlossen' then
      if new.status = 'entwurf' then
        if not public.ist_buero() then
          raise exception 'Einen abgeschlossenen Tagesbericht öffnet nur das Büro wieder.' using errcode = '42501';
        end if;
        new.inhalt := null;
        new.abgeschlossen_am := null;
      elsif (to_jsonb(new) - 'aktualisiert_am') is distinct from (to_jsonb(old) - 'aktualisiert_am') then
        raise exception 'Der Tagesbericht ist abgeschlossen. Zum Ändern erst wieder öffnen.' using errcode = 'P0001';
      end if;
    else
      if new.status = 'abgeschlossen' then
        raise exception 'Zum Abschließen braucht der Bericht eine Unterschrift.' using errcode = 'P0001';
      end if;
      new.inhalt := null;
      new.abgeschlossen_am := null;
    end if;
  end if;
  new.aktualisiert_am := now();
  return new;
end $$;
create trigger tagesberichte_pflege before insert or update on public.tagesberichte
  for each row execute function intern.tagesbericht_pflegen();

-- Alle im Betrieb schreiben Tagesberichte. Löschen darf das Büro alles,
-- Monteure nur eigene Entwürfe.
call intern.rls_standard('tagesberichte', 'alle', 'alle');
drop policy tagesberichte_loeschen on public.tagesberichte;
create policy tagesberichte_loeschen on public.tagesberichte for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and (
      (select public.ist_buero())
      or (status = 'entwurf' and erstellt_von = (select public.aktueller_mitarbeiter_id()))
    )
  );

create function intern.tagesbericht_inhalt(p_betrieb_id uuid, p_auftrag_id uuid, p_datum date)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'zeiten', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', trim(m.vorname || ' ' || m.nachname),
        'beginn', z.beginn, 'ende', z.ende, 'pause_minuten', z.pause_minuten,
        'minuten', z.minuten, 'taetigkeit', z.taetigkeit) order by z.beginn, m.vorname, z.id)
      from public.zeiten z
      join public.mitarbeiter m on m.id = z.mitarbeiter_id
      where z.betrieb_id = p_betrieb_id and z.auftrag_id = p_auftrag_id and z.ende is not null
        and (z.beginn at time zone 'Europe/Berlin')::date = p_datum), '[]'::jsonb),
    'material', coalesce((
      select jsonb_agg(jsonb_build_object(
        'bezeichnung', b.bezeichnung, 'menge', b.menge, 'einheit', b.einheit) order by b.erstellt_am, b.id)
      from public.material_buchungen b
      where b.betrieb_id = p_betrieb_id and b.auftrag_id = p_auftrag_id and b.datum = p_datum), '[]'::jsonb),
    'minuten', coalesce((
      select sum(z.minuten)
      from public.zeiten z
      where z.betrieb_id = p_betrieb_id and z.auftrag_id = p_auftrag_id and z.ende is not null
        and (z.beginn at time zone 'Europe/Berlin')::date = p_datum), 0))
$$;

-- Stunden und Material eines Tages auf einem Auftrag, für alle im Betrieb.
-- Zeigt auch die Stunden der Kollegen: Der Kunde unterschreibt für alle.
create function public.tagesbericht_vorschau(p_auftrag_id uuid, p_datum date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_betrieb uuid := public.aktueller_betrieb_id();
begin
  if v_betrieb is null or not exists (
    select 1 from public.auftraege where id = p_auftrag_id and betrieb_id = v_betrieb
  ) then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  return intern.tagesbericht_inhalt(v_betrieb, p_auftrag_id, p_datum);
end $$;

-- Abschließen: hält Stunden und Material fest und nimmt die Unterschriften.
-- Die des Monteurs ist Pflicht, die des Kunden nicht (er ist nicht immer da).
create function public.tagesbericht_abschliessen(
  p_tagesbericht_id uuid,
  p_monteur_name text,
  p_monteur_unterschrift text,
  p_kunde_name text default null,
  p_kunde_unterschrift text default null
)
returns public.tagesberichte
language plpgsql security definer set search_path = ''
as $$
declare
  v_t public.tagesberichte;
begin
  select * into v_t from public.tagesberichte where id = p_tagesbericht_id for update;
  if v_t.id is null or v_t.betrieb_id is distinct from public.aktueller_betrieb_id() then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.betrieb_schreibbar() then
    raise exception 'Dein Test ist beendet. Polier ist im Lesemodus.' using errcode = '42501';
  end if;
  if v_t.status = 'abgeschlossen' then
    raise exception 'Der Tagesbericht ist schon abgeschlossen.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_monteur_name, ''))) < 2 or p_monteur_unterschrift is null then
    raise exception 'Zum Abschließen braucht der Bericht deinen Namen und deine Unterschrift.' using errcode = 'P0001';
  end if;
  if (p_kunde_unterschrift is null) <> (nullif(trim(coalesce(p_kunde_name, '')), '') is null) then
    raise exception 'Zur Unterschrift des Kunden gehört sein Name.' using errcode = 'P0001';
  end if;

  update public.tagesberichte set
    status = 'abgeschlossen',
    abgeschlossen_am = now(),
    inhalt = intern.tagesbericht_inhalt(v_t.betrieb_id, v_t.auftrag_id, v_t.datum),
    monteur_name = trim(p_monteur_name),
    monteur_unterschrift = p_monteur_unterschrift,
    kunde_name = nullif(trim(coalesce(p_kunde_name, '')), ''),
    kunde_unterschrift = p_kunde_unterschrift
  where id = v_t.id
  returning * into v_t;
  return v_t;
end $$;

-- ---------------------------------------------------------------------------
-- Tagesrouten: die Reihenfolge, in der jemand seine Termine eines Tages
-- anfährt. Ohne Eintrag gilt die Reihenfolge nach Uhrzeit.
-- ---------------------------------------------------------------------------
create table public.tagesrouten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  mitarbeiter_id uuid not null,
  datum date not null,
  reihenfolge uuid[] not null default '{}' check (cardinality(reihenfolge) <= 40),
  start_adresse text check (length(start_adresse) <= 300),
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (betrieb_id, mitarbeiter_id, datum),
  foreign key (mitarbeiter_id, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete cascade
);
create trigger tagesrouten_aktualisiert before update on public.tagesrouten
  for each row execute function intern.aktualisiert_setzen();

-- Das Büro plant für alle, Monteure nur die eigene Route.
alter table public.tagesrouten enable row level security;
create policy tagesrouten_lesen on public.tagesrouten for select to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
create policy tagesrouten_anlegen on public.tagesrouten for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
create policy tagesrouten_aendern on public.tagesrouten for update to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  )
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );
create policy tagesrouten_loeschen on public.tagesrouten for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.betrieb_schreibbar())
    and ((select public.ist_buero()) or mitarbeiter_id = (select public.aktueller_mitarbeiter_id()))
  );

call intern.rechte_haerten();
