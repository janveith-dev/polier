-- Polier · Grundlagen
-- Mandant (Betrieb), Mitarbeiter und Rollen, Abo und Lesemodus, RLS-Helfer,
-- Nummernkreise, Änderungsprotokoll.
--
-- Leitlinien für das gesamte Schema:
--   * Jede Fachtabelle trägt betrieb_id. Mandantentrennung läuft über RLS.
--   * Kindtabellen referenzieren ihre Eltern über (id, betrieb_id). Damit kann
--     niemand einen Datensatz eines fremden Betriebs referenzieren, auch wenn
--     er dessen UUID kennt.
--   * Schreibrechte hängen zusätzlich an betrieb_schreibbar(): Nach Testende
--     ohne Abo ist der Betrieb im Lesemodus, und zwar in der Datenbank, nicht
--     nur in der Oberfläche.
--   * Geldbeträge sind ganze Cent (bigint), Mengen numeric(12,3).

create schema if not exists intern;
revoke all on schema intern from public;
revoke all on schema intern from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Typen
-- ---------------------------------------------------------------------------
create type public.rolle as enum ('admin', 'buero', 'monteur');
create type public.gewerk as enum ('maler', 'shk', 'elektro', 'trockenbau');
create type public.abo_status as enum ('test', 'aktiv', 'zahlung_offen', 'gekuendigt', 'abgelaufen');

-- ---------------------------------------------------------------------------
-- Betriebe (Mandanten)
-- ---------------------------------------------------------------------------
create table public.betriebe (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  inhaber text,
  strasse text,
  plz text,
  ort text,
  land text not null default 'DE',
  telefon text,
  email text,
  website text,
  steuernummer text,
  ust_id text,
  handelsregister text,
  bank_name text,
  iban text,
  bic text,
  kleinunternehmer boolean not null default false,
  gewerke public.gewerk[] not null default '{maler}',
  logo_pfad text,
  zahlungsziel_tage int not null default 14 check (zahlungsziel_tage between 0 and 365),
  angebot_gueltig_tage int not null default 30 check (angebot_gueltig_tage between 1 and 365),
  stundensatz_cents bigint not null default 5800 check (stundensatz_cents >= 0),
  angebot_vortext text,
  angebot_nachtext text,
  rechnung_vortext text,
  rechnung_nachtext text,
  mahngebuehren_cents bigint[] not null default '{0,500,1000}',
  kontenrahmen text not null default 'SKR03' check (kontenrahmen in ('SKR03', 'SKR04')),
  datev_berater_nr text,
  datev_mandant_nr text,
  pilot_kohorte text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Mitarbeiter: Personen im Betrieb. user_id ist gesetzt, sobald die Person
-- ein Konto hat. Monteure ohne Konto lassen sich trotzdem einplanen.
-- ---------------------------------------------------------------------------
create table public.mitarbeiter (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  user_id uuid unique references auth.users (id) on delete set null,
  rolle public.rolle not null default 'monteur',
  vorname text not null check (length(trim(vorname)) > 0),
  nachname text not null default '',
  email text,
  telefon text,
  farbe text not null default '#2C4A63',
  stundensatz_cents bigint check (stundensatz_cents >= 0),
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  unique (id, betrieb_id)
);
create index mitarbeiter_betrieb_idx on public.mitarbeiter (betrieb_id);
create unique index mitarbeiter_email_je_betrieb on public.mitarbeiter (betrieb_id, lower(email)) where email is not null;

-- ---------------------------------------------------------------------------
-- Abo: ein Datensatz je Betrieb. Nur Serverseite (service_role) und
-- Definer-Funktionen schreiben hier.
-- ---------------------------------------------------------------------------
create table public.abos (
  betrieb_id uuid primary key references public.betriebe (id) on delete cascade,
  status public.abo_status not null default 'test',
  test_endet_am timestamptz not null default (now() + interval '30 days'),
  intervall text check (intervall in ('monat', 'jahr')),
  plaetze int not null default 1 check (plaetze >= 1),
  stripe_kunde_id text unique,
  stripe_abo_id text unique,
  periode_endet_am timestamptz,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helfer für RLS. SECURITY DEFINER, damit sie mitarbeiter/abos unabhängig
-- von deren eigenen Policies lesen können. Sie geben nur Auskunft über den
-- angemeldeten Nutzer selbst.
-- ---------------------------------------------------------------------------
create function public.aktueller_betrieb_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.betrieb_id from public.mitarbeiter m
  where m.user_id = (select auth.uid()) and m.aktiv
$$;

create function public.aktueller_mitarbeiter_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.id from public.mitarbeiter m
  where m.user_id = (select auth.uid()) and m.aktiv
$$;

create function public.aktuelle_rolle()
returns public.rolle
language sql stable security definer set search_path = ''
as $$
  select m.rolle from public.mitarbeiter m
  where m.user_id = (select auth.uid()) and m.aktiv
$$;

create function public.ist_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.aktuelle_rolle() = 'admin', false)
$$;

create function public.ist_buero()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.aktuelle_rolle() in ('admin', 'buero'), false)
$$;

alter table public.mitarbeiter alter column betrieb_id set default public.aktueller_betrieb_id();

-- Lesemodus: schreibbar ist ein Betrieb mit laufendem Test oder Abo.
create function intern.abo_schreibbar(p_status public.abo_status, p_test_endet_am timestamptz)
returns boolean
language sql stable set search_path = ''
as $$
  select p_status in ('aktiv', 'zahlung_offen')
      or (p_status = 'test' and p_test_endet_am > now())
$$;

create function public.betrieb_schreibbar()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select intern.abo_schreibbar(a.status, a.test_endet_am)
    from public.abos a
    where a.betrieb_id = public.aktueller_betrieb_id()
  ), false)
$$;

-- ---------------------------------------------------------------------------
-- Gemeinsame Trigger
-- ---------------------------------------------------------------------------
create function intern.aktualisiert_setzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.aktualisiert_am := now();
  return new;
end $$;

create trigger betriebe_aktualisiert before update on public.betriebe
  for each row execute function intern.aktualisiert_setzen();
create trigger mitarbeiter_aktualisiert before update on public.mitarbeiter
  for each row execute function intern.aktualisiert_setzen();
create trigger abos_aktualisiert before update on public.abos
  for each row execute function intern.aktualisiert_setzen();

-- Wer direkt über die API schreibt (Rolle authenticated), darf Zuordnungen
-- nicht umhängen. Konten werden nur über mein_kontext() verknüpft.
create function intern.mitarbeiter_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
  v_admins int;
begin
  if tg_op = 'UPDATE' then
    if v_api and (new.user_id is distinct from old.user_id or new.betrieb_id <> old.betrieb_id) then
      raise exception 'Konto- und Betriebszuordnung lassen sich nicht direkt ändern.' using errcode = '42501';
    end if;
    -- Der letzte aktive Admin mit Konto bleibt Admin.
    if old.rolle = 'admin' and old.aktiv and old.user_id is not null
       and (new.rolle <> 'admin' or not new.aktiv or new.user_id is null) then
      select count(*) into v_admins from public.mitarbeiter
        where betrieb_id = old.betrieb_id and rolle = 'admin' and aktiv and user_id is not null and id <> old.id;
      if v_admins = 0 then
        raise exception 'Der letzte Admin kann nicht herabgestuft oder deaktiviert werden.' using errcode = 'P0001';
      end if;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.rolle = 'admin' and old.aktiv and old.user_id is not null then
      select count(*) into v_admins from public.mitarbeiter
        where betrieb_id = old.betrieb_id and rolle = 'admin' and aktiv and user_id is not null and id <> old.id;
      -- Beim Löschen des ganzen Betriebs (Kaskade) gibt es den Betrieb nicht mehr.
      if v_admins = 0 and exists (select 1 from public.betriebe where id = old.betrieb_id) and v_api then
        raise exception 'Der letzte Admin kann nicht gelöscht werden.' using errcode = 'P0001';
      end if;
    end if;
    return old;
  end if;
  return new;
end $$;

create trigger mitarbeiter_schutz before update or delete on public.mitarbeiter
  for each row execute function intern.mitarbeiter_schuetzen();

-- ---------------------------------------------------------------------------
-- RLS-Baukasten: einheitliche Policies für Fachtabellen mit betrieb_id.
--   p_lesen     alle | buero | admin
--   p_schreiben alle | buero | admin | keiner
-- ---------------------------------------------------------------------------
create procedure intern.rls_standard(p_tabelle text, p_lesen text default 'alle', p_schreiben text default 'buero')
language plpgsql set search_path = ''
as $$
declare
  v_mein constant text := 'betrieb_id = (select public.aktueller_betrieb_id())';
  v_lesen text;
  v_schreiben text;
begin
  v_lesen := case p_lesen
    when 'alle' then 'true'
    when 'buero' then '(select public.ist_buero())'
    when 'admin' then '(select public.ist_admin())'
  end;
  if v_lesen is null then
    raise exception 'rls_standard: unbekannter Lesemodus %', p_lesen;
  end if;

  execute format('alter table public.%I enable row level security', p_tabelle);
  execute format('create policy %I on public.%I for select to authenticated using (%s and %s)',
    p_tabelle || '_lesen', p_tabelle, v_mein, v_lesen);

  if p_schreiben = 'keiner' then
    return;
  end if;
  v_schreiben := case p_schreiben
    when 'alle' then 'true'
    when 'buero' then '(select public.ist_buero())'
    when 'admin' then '(select public.ist_admin())'
  end;
  if v_schreiben is null then
    raise exception 'rls_standard: unbekannter Schreibmodus %', p_schreiben;
  end if;
  v_schreiben := v_schreiben || ' and (select public.betrieb_schreibbar())';

  execute format('create policy %I on public.%I for insert to authenticated with check (%s and %s)',
    p_tabelle || '_anlegen', p_tabelle, v_mein, v_schreiben);
  execute format('create policy %I on public.%I for update to authenticated using (%s and %s) with check (%s)',
    p_tabelle || '_aendern', p_tabelle, v_mein, v_schreiben, v_mein);
  execute format('create policy %I on public.%I for delete to authenticated using (%s and %s)',
    p_tabelle || '_loeschen', p_tabelle, v_mein, v_schreiben);
end $$;

-- Rechte härten: nichts für anon, Funktionen nicht für PUBLIC. Wird am Ende
-- jeder Migration aufgerufen. Freigaben für anon (Kundenportal) folgen danach
-- ausdrücklich je Funktion.
create procedure intern.rechte_haerten()
language plpgsql set search_path = ''
as $$
declare
  r record;
begin
  revoke all on all tables in schema public from anon;
  revoke all on all sequences in schema public from anon;
  revoke truncate, references, trigger on all tables in schema public from authenticated;
  for r in
    select p.oid::regprocedure as sig
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind in ('f', 'p')
  loop
    execute format('revoke all on routine %s from public, anon', r.sig);
    execute format('grant execute on routine %s to authenticated, service_role', r.sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: Betriebe, Mitarbeiter, Abos
-- ---------------------------------------------------------------------------
alter table public.betriebe enable row level security;
create policy betriebe_lesen on public.betriebe for select to authenticated
  using (id = (select public.aktueller_betrieb_id()));
-- Stammdaten bleiben auch im Lesemodus pflegbar (Rechnungsadresse für das Abo).
create policy betriebe_aendern on public.betriebe for update to authenticated
  using (id = (select public.aktueller_betrieb_id()) and (select public.ist_admin()))
  with check (id = (select public.aktueller_betrieb_id()));

alter table public.mitarbeiter enable row level security;
create policy mitarbeiter_lesen on public.mitarbeiter for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));
create policy mitarbeiter_anlegen on public.mitarbeiter for insert to authenticated
  with check (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.ist_admin())
    and (select public.betrieb_schreibbar())
    and user_id is null
  );
create policy mitarbeiter_aendern on public.mitarbeiter for update to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_admin()))
  with check (betrieb_id = (select public.aktueller_betrieb_id()));
create policy mitarbeiter_loeschen on public.mitarbeiter for delete to authenticated
  using (
    betrieb_id = (select public.aktueller_betrieb_id())
    and (select public.ist_admin())
    and user_id is distinct from (select auth.uid())
  );

alter table public.abos enable row level security;
create policy abos_lesen on public.abos for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()));

-- ---------------------------------------------------------------------------
-- Nummernkreise
-- ---------------------------------------------------------------------------
create table public.nummernkreise (
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  art text not null check (art in ('kunde', 'angebot', 'auftrag', 'rechnung')),
  praefix text not null,
  mit_jahr boolean not null default true,
  stellen int not null default 4 check (stellen between 1 and 8),
  naechste int not null default 1 check (naechste >= 1),
  jahr int,
  primary key (betrieb_id, art)
);
alter table public.nummernkreise enable row level security;
create policy nummernkreise_lesen on public.nummernkreise for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_buero()));
create policy nummernkreise_aendern on public.nummernkreise for update to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_admin()))
  with check (betrieb_id = (select public.aktueller_betrieb_id()));

-- Der Zähler lässt sich über die API nur erhöhen. Sonst könnte eine bereits
-- vergebene Rechnungsnummer ein zweites Mal entstehen.
create function intern.nummernkreis_schuetzen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.naechste < old.naechste
     and new.jahr is not distinct from old.jahr then
    raise exception 'Die nächste Nummer lässt sich nur erhöhen.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger nummernkreise_schutz before update on public.nummernkreise
  for each row execute function intern.nummernkreis_schuetzen();

-- Vergibt die nächste Nummer. Läuft in der Transaktion des Aufrufers: Schlägt
-- diese fehl, wird auch der Zähler zurückgerollt, es entsteht keine Lücke.
create function intern.naechste_nummer(p_betrieb_id uuid, p_art text, p_datum date default current_date)
returns text
language plpgsql set search_path = ''
as $$
declare
  v public.nummernkreise;
  v_jahr int := extract(year from p_datum)::int;
  v_nr int;
begin
  select * into v from public.nummernkreise
    where betrieb_id = p_betrieb_id and art = p_art
    for update;
  if not found then
    raise exception 'Nummernkreis % fehlt für diesen Betrieb.', p_art;
  end if;
  -- Jahreswechsel: Zähler beginnt neu. Ein Kreis ohne Jahr (noch nie benutzt)
  -- startet mit dem eingestellten Zähler.
  if v.mit_jahr and v.jahr is not null and v.jahr <> v_jahr then
    v_nr := 1;
  else
    v_nr := v.naechste;
  end if;
  update public.nummernkreise
    set naechste = v_nr + 1, jahr = case when v.mit_jahr then v_jahr else jahr end
    where betrieb_id = p_betrieb_id and art = p_art;
  return v.praefix
    || case when v.mit_jahr then '-' || v_jahr::text else '' end
    || '-' || lpad(v_nr::text, v.stellen, '0');
end $$;

-- ---------------------------------------------------------------------------
-- Änderungsprotokoll für kaufmännisch relevante Tabellen
-- ---------------------------------------------------------------------------
create table public.protokoll (
  id bigint generated always as identity primary key,
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  zeit timestamptz not null default now(),
  user_id uuid,
  tabelle text not null,
  datensatz_id uuid,
  aktion text not null check (aktion in ('INSERT', 'UPDATE', 'DELETE')),
  alt jsonb,
  neu jsonb
);
create index protokoll_betrieb_zeit_idx on public.protokoll (betrieb_id, zeit desc);
create index protokoll_datensatz_idx on public.protokoll (datensatz_id);
call intern.rls_standard('protokoll', 'admin', 'keiner');

create function intern.protokollieren()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_alt jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_neu jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) end;
  v_betrieb uuid := coalesce((v_neu ->> 'betrieb_id')::uuid, (v_alt ->> 'betrieb_id')::uuid);
begin
  -- Beim Löschen des gesamten Betriebs gibt es nichts mehr zu protokollieren.
  if not exists (select 1 from public.betriebe where id = v_betrieb) then
    return coalesce(new, old);
  end if;
  insert into public.protokoll (betrieb_id, user_id, tabelle, datensatz_id, aktion, alt, neu)
  values (v_betrieb, (select auth.uid()), tg_table_name,
          coalesce((v_neu ->> 'id')::uuid, (v_alt ->> 'id')::uuid), tg_op, v_alt, v_neu);
  return coalesce(new, old);
end $$;

create trigger mitarbeiter_protokoll after insert or update or delete on public.mitarbeiter
  for each row execute function intern.protokollieren();

-- ---------------------------------------------------------------------------
-- Registrierung und Kontext
-- ---------------------------------------------------------------------------

-- Legt den Betrieb des angemeldeten Nutzers an und startet den 30-Tage-Test.
create function public.betrieb_anlegen(
  p_name text,
  p_gewerk public.gewerk,
  p_vorname text,
  p_nachname text default '',
  p_quelle text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_betrieb uuid;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet.' using errcode = '28000';
  end if;
  if exists (select 1 from public.mitarbeiter where user_id = v_uid) then
    raise exception 'Du gehörst bereits zu einem Betrieb.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 or length(trim(coalesce(p_vorname, ''))) = 0 then
    raise exception 'Betriebsname und Vorname sind Pflicht.' using errcode = 'P0001';
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;

  insert into public.betriebe (name, gewerke, email, inhaber, pilot_kohorte)
  values (trim(p_name), array[p_gewerk], v_email,
          nullif(trim(p_vorname || ' ' || coalesce(p_nachname, '')), ''),
          case when p_quelle = 'maler' then 'maler-pilot' end)
  returning id into v_betrieb;

  insert into public.abos (betrieb_id) values (v_betrieb);

  insert into public.mitarbeiter (betrieb_id, user_id, rolle, vorname, nachname, email, farbe)
  values (v_betrieb, v_uid, 'admin', trim(p_vorname), trim(coalesce(p_nachname, '')), v_email, '#2C4A63');

  insert into public.nummernkreise (betrieb_id, art, praefix, mit_jahr, stellen) values
    (v_betrieb, 'kunde', 'K', false, 4),
    (v_betrieb, 'angebot', 'AN', true, 4),
    (v_betrieb, 'auftrag', 'AU', true, 4),
    (v_betrieb, 'rechnung', 'RE', true, 4);

  return v_betrieb;
end $$;

-- Liefert Mitarbeiter, Betrieb und Abo des angemeldeten Nutzers. Hat der
-- Nutzer noch keine Zuordnung, wird eine offene Einladung (Mitarbeiter mit
-- gleicher, bestätigter E-Mail und ohne Konto) verknüpft.
create function public.mein_kontext()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_m public.mitarbeiter;
  v_email text;
  v_bestaetigt timestamptz;
begin
  if v_uid is null then
    return null;
  end if;
  select * into v_m from public.mitarbeiter where user_id = v_uid;
  if v_m.id is null then
    select u.email, u.email_confirmed_at into v_email, v_bestaetigt from auth.users u where u.id = v_uid;
    if v_bestaetigt is not null and v_email is not null then
      update public.mitarbeiter set user_id = v_uid
        where id = (
          select m.id from public.mitarbeiter m
          where m.user_id is null and m.aktiv and lower(m.email) = lower(v_email)
          order by m.erstellt_am
          limit 1
        )
        returning * into v_m;
    end if;
  end if;
  if v_m.id is null or not v_m.aktiv then
    return null;
  end if;
  return jsonb_build_object(
    'mitarbeiter', to_jsonb(v_m),
    'betrieb', (select to_jsonb(b) from public.betriebe b where b.id = v_m.betrieb_id),
    'abo', (
      select jsonb_build_object(
        'status', a.status,
        'test_endet_am', a.test_endet_am,
        'intervall', a.intervall,
        'plaetze', a.plaetze,
        'periode_endet_am', a.periode_endet_am,
        'schreibbar', intern.abo_schreibbar(a.status, a.test_endet_am)
      )
      from public.abos a where a.betrieb_id = v_m.betrieb_id
    )
  );
end $$;

call intern.rechte_haerten();
