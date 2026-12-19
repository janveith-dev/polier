-- Automatische Mails: Polier schreibt dem Kunden von selbst.
--
-- Bisher ging jede Mail auf den Klick eines Mitarbeiters hinaus. Jetzt kommen
-- drei dazu, die niemand im Büro anstößt: die Bestätigung nach einer
-- Online-Buchung, die Erinnerung vor dem Termin und die Nachricht, wenn der
-- Termin abgesagt ist.
--
-- Die Adresse stammt von jemandem, der die Buchungsseite ohne Anmeldung
-- ausgefüllt hat. Deshalb gilt für diese Mails:
--   - Der Betrieb schaltet sie ein; von sich aus verschickt Polier nichts.
--   - Der Text ist fest. Nichts, was ein Besucher eingetippt hat, steht darin.
--   - Sie haben eine eigene Tagesgrenze je Betrieb und eine je Empfänger und
--     zehren nicht an dem, was das Büro am Tag verschicken darf.
--   - Jede Mail hat ein Verfallsdatum. Ist der Termin bis zum Versand abgesagt,
--     verschoben oder vorbei, geht sie nicht mehr hinaus.
--
-- Die Serverfunktion bleibt ein Bote ohne eigene Rechte. Für jeden Lauf gibt
-- die Datenbank ihr eine Kennung mit, die wenige Minuten gilt. Nur mit ihr
-- bekommt sie die wartenden automatischen Mails, eine nach der anderen.
--
--   intern.termin_mail_vormerken   legt eine Terminmail in den Postausgang
--   intern.automatik_lauf          merkt Erinnerungen vor und stößt den Versand an
--   mail_lauf_abholen              gibt dem Lauf die nächste Mail
--   mail_lauf_ergebnis             hält fest, was aus ihr geworden ist

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------------
-- Einstellungen der Installation. Sie stehen nur in der Datenbank:
--   app_url             Adresse der App, für die Links in den Mails
--   versand_url         Adresse der Serverfunktion mail-senden
--   versand_schluessel  öffentlicher Schlüssel der API, den die Datenbank der
--                       Serverfunktion mitgibt (kein Geheimnis)
-- Ohne app_url und versand_url merkt Polier keine automatische Mail vor.
-- ---------------------------------------------------------------------------
create table intern.einstellungen (
  name text primary key check (name in ('app_url', 'versand_url', 'versand_schluessel')),
  wert text not null check (length(wert) between 1 and 500 and wert !~ '[[:space:][:cntrl:]]'),
  check (name <> 'app_url' or wert ~ '^https?://[^/]+$'),
  check (name <> 'versand_url' or wert ~ '^https?://[^/]+/')
);

create function intern.einstellung(p_name text)
returns text
language sql stable set search_path = ''
as $$
  select e.wert from intern.einstellungen e where e.name = p_name
$$;

create function intern.automatik_eingerichtet()
returns boolean
language sql stable set search_path = ''
as $$
  select intern.einstellung('app_url') is not null and intern.einstellung('versand_url') is not null
$$;

-- Für die Oberfläche: Kann diese Installation von selbst verschicken?
create function public.mail_automatik_bereit()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select intern.automatik_eingerichtet()
$$;

create function intern.mail_adresse_gueltig(p_adresse text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    length(p_adresse) <= 254
    and p_adresse ~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[^[:space:][:cntrl:]@<>,;:"()\[\]\\]+\.[^[:space:][:cntrl:]@<>,;:"()\[\]\\.]+$',
    false)
$$;

-- ---------------------------------------------------------------------------
-- Der Schalter des Betriebs steht bei der Buchungsseite.
-- ---------------------------------------------------------------------------
alter table public.buchungsseiten
  add column mails_an boolean not null default false,
  add column erinnerung_stunden int not null default 24 check (erinnerung_stunden in (0, 24, 48, 72));

alter table public.buchungen
  add column storniert_von text check (storniert_von in ('kunde', 'betrieb'));
create index buchungen_anstehend_idx on public.buchungen (beginn) where status = 'gebucht' and email is not null;

-- ---------------------------------------------------------------------------
-- Der Postausgang kennt jetzt automatische Mails.
-- ---------------------------------------------------------------------------
alter table public.mails drop constraint mails_status_check;
alter table public.mails drop constraint mails_anlass_check;
alter table public.mails
  add constraint mails_status_check check (status in ('wartet', 'in_arbeit', 'gesendet', 'fehlgeschlagen', 'verfallen')),
  add constraint mails_anlass_check check (anlass in (
    'anfrage', 'angebot', 'rechnung', 'mahnung', 'wartung', 'bewertung', 'bericht', 'projekt', 'bestellung',
    'termin_bestaetigung', 'termin_erinnerung', 'termin_absage')),
  add column automatisch boolean not null default false,
  add column verfaellt_am timestamptz,
  add column buchung_id uuid,
  -- der Beginn, den die Mail nennt; verschiebt sich der Termin, stimmt sie nicht mehr
  add column termin_beginn timestamptz,
  -- der Lauf, der die Mail zuletzt abgeholt hat
  add column lauf_id uuid,
  add constraint mails_automatisch_ganz check (automatisch = (verfaellt_am is not null)),
  add constraint mails_buchung_ganz check ((buchung_id is null) = (termin_beginn is null)),
  add constraint mails_buchung_fk foreign key (buchung_id, betrieb_id) references public.buchungen (id, betrieb_id) on delete cascade;

-- Je Buchung, Anlass und Terminzeit höchstens eine Mail.
create unique index mails_buchung_einmal_idx on public.mails (buchung_id, anlass, termin_beginn) where buchung_id is not null;
create index mails_automatisch_an_idx on public.mails (an, erstellt_am) where automatisch;
create index mails_automatisch_offen_idx on public.mails (erstellt_am) where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen');

-- Wie viele automatische Mails ein Betrieb in 24 Stunden auslösen kann.
create function intern.mail_grenze_automatisch(p_betrieb_id uuid)
returns int
language sql stable set search_path = ''
as $$
  select case when (select a.status from public.abos a where a.betrieb_id = p_betrieb_id) = 'test' then 20 else 200 end
$$;

-- Ob Polier für diesen Betrieb Terminmails verschickt: eingeschaltet,
-- eingerichtet, nicht im Lesemodus und mit einer Adresse für Antworten.
create function intern.termin_mails_an(p_betrieb_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select intern.automatik_eingerichtet() and exists (
    select 1
    from public.buchungsseiten s
    join public.abos a on a.betrieb_id = s.betrieb_id
    join public.betriebe b on b.id = s.betrieb_id
    where s.betrieb_id = p_betrieb_id and s.mails_an
      and intern.abo_schreibbar(a.status, a.test_endet_am)
      and trim(coalesce(b.email, '')) ~ '^[^[:space:][:cntrl:]@<>,;]+@[^[:space:][:cntrl:]@<>,;]+\.[^[:space:][:cntrl:]@<>,;]+$'
      and length(trim(b.email)) <= 254)
$$;

create function intern.termin_zeile(p_beginn timestamptz, p_ende timestamptz)
returns text
language sql stable set search_path = ''
as $$
  select (array['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'])
           [extract(isodow from p_beginn at time zone 'Europe/Berlin')::int]
    || ', ' || to_char(p_beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY')
    || ', ' || to_char(p_beginn at time zone 'Europe/Berlin', 'HH24:MI')
    || ' bis ' || to_char(p_ende at time zone 'Europe/Berlin', 'HH24:MI') || ' Uhr'
$$;

-- Legt eine Terminmail in den Postausgang. Gibt null zurück, wenn keine
-- hinausgehen soll; die Buchung selbst hängt nie an der Mail.
--   p_anlass  termin_bestaetigung | termin_erinnerung | termin_absage
create function intern.termin_mail_vormerken(p_buchung public.buchungen, p_anlass text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_betrieb public.betriebe;
  v_slug text;
  v_app text := intern.einstellung('app_url');
  v_an text := p_buchung.email;
  v_name text;
  v_art text;
  v_telefon text;
  v_tag text := to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY');
  v_uhr text := to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'HH24:MI');
  v_termin text;
  v_link text;
  v_fragen text;
  v_neu text := '';
  v_betreff text;
  v_text text;
  v_verfall timestamptz;
  v_id uuid;
begin
  if v_an is null or p_buchung.beginn <= now() or not intern.mail_adresse_gueltig(v_an)
     or not intern.termin_mails_an(p_buchung.betrieb_id) then
    return null;
  end if;

  -- Die Grenzen zählen je Betrieb; gleichzeitige Aufrufe stellen sich an.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail-automatik:' || p_buchung.betrieb_id::text, 0));
  if (select count(*) from public.mails m
        where m.betrieb_id = p_buchung.betrieb_id and m.automatisch and m.erstellt_am > now() - interval '24 hours')
     >= intern.mail_grenze_automatisch(p_buchung.betrieb_id) then
    return null;
  end if;
  -- Niemand bekommt von Polier mehr als sechs automatische Mails am Tag, egal von wie vielen Betrieben.
  if (select count(*) from public.mails m
        where m.an = v_an and m.automatisch and m.erstellt_am > now() - interval '24 hours') >= 6 then
    return null;
  end if;

  select * into v_betrieb from public.betriebe where id = p_buchung.betrieb_id;
  select s.slug into v_slug from public.buchungsseiten s where s.betrieb_id = p_buchung.betrieb_id and s.aktiv;
  v_name := trim(regexp_replace(left(v_betrieb.name, 200), '[[:cntrl:]]+', ' ', 'g'));
  v_art := trim(regexp_replace(p_buchung.bezeichnung, '[[:cntrl:]]+', ' ', 'g'));
  v_telefon := nullif(trim(regexp_replace(left(coalesce(v_betrieb.telefon, ''), 40), '[[:cntrl:]]+', ' ', 'g')), '');
  v_termin := v_art || E'\n' || intern.termin_zeile(p_buchung.beginn, p_buchung.ende);
  v_link := v_app || '/buchung/' || p_buchung.token;
  v_fragen := 'Haben Sie Fragen? Antworten Sie einfach auf diese E-Mail'
    || coalesce(' oder rufen Sie an: ' || v_telefon, '') || '.';
  if v_slug is not null then
    v_neu := E'Einen neuen Termin können Sie hier buchen:\n' || v_app || '/termin/' || v_slug || E'\n\n';
  end if;

  if p_anlass = 'termin_bestaetigung' then
    v_betreff := 'Ihr Termin am ' || v_tag || ' um ' || v_uhr || ' Uhr';
    v_text := E'Guten Tag,\n\nIhr Termin bei ' || v_name || E' ist gebucht:\n\n' || v_termin
      || E'\n\nÜber diesen Link sehen Sie Ihren Termin und können ihn absagen, falls etwas dazwischenkommt:\n' || v_link
      || E'\n\n' || v_fragen
      || E'\n\nFreundliche Grüße\n' || v_name
      || E'\n\nSie erhalten diese E-Mail, weil mit Ihrer Adresse online ein Termin gebucht wurde. Das waren Sie nicht? Dann sagen Sie den Termin über den Link ab.';
    v_verfall := least(p_buchung.beginn, now() + interval '12 hours');
  elsif p_anlass = 'termin_erinnerung' then
    v_betreff := 'Erinnerung: Ihr Termin am ' || v_tag || ' um ' || v_uhr || ' Uhr';
    v_text := E'Guten Tag,\n\nwir erinnern Sie an Ihren Termin bei ' || v_name || E':\n\n' || v_termin
      || E'\n\nSie können nicht? Dann sagen Sie bitte über diesen Link ab:\n' || v_link
      || E'\n\n' || v_fragen
      || E'\n\nFreundliche Grüße\n' || v_name;
    v_verfall := p_buchung.beginn - interval '30 minutes';
  elsif p_anlass = 'termin_absage' and p_buchung.storniert_von = 'kunde' then
    v_betreff := 'Ihr Termin am ' || v_tag || ' ist abgesagt';
    v_text := E'Guten Tag,\n\nIhr Termin bei ' || v_name || E' ist abgesagt:\n\n' || v_termin
      || E'\n\n' || v_neu || v_fragen
      || E'\n\nFreundliche Grüße\n' || v_name;
    v_verfall := least(p_buchung.beginn, now() + interval '12 hours');
  elsif p_anlass = 'termin_absage' then
    v_betreff := 'Ihr Termin am ' || v_tag || ' findet nicht statt';
    v_text := E'Guten Tag,\n\nIhr Termin bei ' || v_name || E' findet leider nicht statt:\n\n' || v_termin
      || E'\n\n' || v_neu || v_fragen
      || E'\n\nFreundliche Grüße\n' || v_name;
    v_verfall := least(p_buchung.beginn, now() + interval '12 hours');
  else
    raise exception 'termin_mail_vormerken: unbekannter Anlass %', p_anlass;
  end if;
  if v_verfall <= now() then
    return null;
  end if;

  insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an,
                            anfrage_id, automatisch, verfaellt_am, buchung_id, termin_beginn)
  values (p_buchung.betrieb_id, p_anlass, v_an, v_betreff, v_text, v_name, trim(v_betrieb.email),
          p_buchung.anfrage_id, true, v_verfall, p_buchung.id, p_buchung.beginn)
  on conflict (buchung_id, anlass, termin_beginn) where buchung_id is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Läufe: Für jeden Anstoß gibt es eine Kennung, die wenige Minuten gilt.
-- Gespeichert wird nur ihr Hashwert.
-- ---------------------------------------------------------------------------
create table intern.mail_laeufe (
  id uuid primary key default gen_random_uuid(),
  kennung bytea not null unique,
  erstellt_am timestamptz not null default now(),
  gueltig_bis timestamptz not null,
  abgeholt int not null default 0
);

-- Was ein Lauf als Nächstes verschicken darf: wartende Mails, gescheiterte
-- nach fünf Minuten Pause, und abgeholte, zu denen zehn Minuten lang keine
-- Rückmeldung kam. Höchstens drei Versuche, nichts nach dem Verfallsdatum.
create function intern.mail_faellig(p_mail public.mails)
returns boolean
language sql stable set search_path = ''
as $$
  select p_mail.automatisch and p_mail.versuche < 3 and p_mail.verfaellt_am > now() and (
    p_mail.status = 'wartet'
    or (p_mail.status = 'fehlgeschlagen' and p_mail.abgeholt_am < now() - interval '5 minutes')
    or (p_mail.status = 'in_arbeit' and p_mail.abgeholt_am < now() - interval '10 minutes'))
$$;

-- Stößt die Serverfunktion an, wenn etwas zu verschicken ist. Der Aufruf geht
-- erst hinaus, wenn die laufende Transaktion abgeschlossen ist.
create function intern.versand_anstossen()
returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_url text := intern.einstellung('versand_url');
  v_schluessel text := intern.einstellung('versand_schluessel');
  v_kennung text;
begin
  if v_url is null or not intern.automatik_eingerichtet()
     or not exists (select 1 from public.mails m where m.automatisch and m.status in ('wartet', 'in_arbeit', 'fehlgeschlagen') and intern.mail_faellig(m)) then
    return false;
  end if;
  v_kennung := encode(extensions.gen_random_bytes(32), 'hex');
  insert into intern.mail_laeufe (kennung, gueltig_bis)
    values (sha256(convert_to(v_kennung, 'UTF8')), now() + interval '3 minutes');
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('lauf', v_kennung),
    headers := jsonb_build_object('Content-Type', 'application/json')
      || case when v_schluessel is null then '{}'::jsonb else jsonb_build_object('apikey', v_schluessel) end,
    timeout_milliseconds := 60000);
  return true;
end $$;

-- Erinnerungen: für gebuchte Termine, die in das Erinnerungsfenster des
-- Betriebs gerückt sind. Wer erst im Fenster gebucht hat, hat gerade die
-- Bestätigung bekommen und wird nicht noch einmal erinnert.
create function intern.termin_erinnerungen_vormerken()
returns int
language plpgsql set search_path = ''
as $$
declare
  v_b public.buchungen;
  v_zahl int := 0;
begin
  if not intern.automatik_eingerichtet() then
    return 0;
  end if;
  for v_b in
    select u.*
    from public.buchungen u
    join public.buchungsseiten s on s.betrieb_id = u.betrieb_id
    where u.status = 'gebucht' and u.email is not null
      and s.mails_an and s.erinnerung_stunden > 0
      and u.beginn > now() + interval '1 hour'
      and u.beginn <= now() + make_interval(hours => s.erinnerung_stunden)
      and u.erstellt_am < u.beginn - make_interval(hours => s.erinnerung_stunden)
      and not exists (
        select 1 from public.mails m
        where m.buchung_id = u.id and m.anlass = 'termin_erinnerung' and m.termin_beginn = u.beginn)
    order by u.beginn
    limit 200
  loop
    if intern.termin_mail_vormerken(v_b, 'termin_erinnerung') is not null then
      v_zahl := v_zahl + 1;
    end if;
  end loop;
  return v_zahl;
end $$;

-- Der Takt: alle fünf Minuten. Merkt Erinnerungen vor, räumt auf und stößt
-- den Versand an.
create function intern.automatik_lauf()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform intern.termin_erinnerungen_vormerken();
  update public.mails set status = 'verfallen'
    where automatisch and status = 'wartet' and verfaellt_am <= now();
  delete from intern.mail_laeufe where gueltig_bis < now() - interval '1 day';
  begin
    delete from cron.job_run_details where end_time < now() - interval '3 days';
  exception when others then
    null; -- das Protokoll des Zeitplans gehört nicht überall uns
  end;
  perform intern.versand_anstossen();
end $$;

select cron.schedule('polier-automatik', '*/5 * * * *', 'select intern.automatik_lauf()');

-- ---------------------------------------------------------------------------
-- Ergebnis eines Versandversuchs, für Mails aus dem Büro und für automatische.
-- Eine gesendete Mail steht danach im Verlauf des Vorgangs.
-- ---------------------------------------------------------------------------
create function intern.mail_ergebnis_festhalten(p_mail public.mails, p_gesendet boolean, p_fehler text)
returns void
language plpgsql set search_path = ''
as $$
declare
  v_text text := btrim(p_mail.text, E' \n\r\t');
begin
  if coalesce(p_gesendet, false) then
    update public.mails set status = 'gesendet', gesendet_am = now(), fehler = null where id = p_mail.id;
    if coalesce(p_mail.kunde_id, p_mail.anfrage_id, p_mail.angebot_id, p_mail.auftrag_id, p_mail.rechnung_id) is not null then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id, auftrag_id, rechnung_id, erstellt_von)
      values (p_mail.betrieb_id, 'email',
              case when p_mail.automatisch then 'Automatisch an ' else 'An ' end
                || p_mail.an || ' · ' || p_mail.betreff || coalesce(E'\nAnhang: ' || p_mail.anhang_name, '') || E'\n\n'
                || case when length(v_text) > 1500 then rtrim(left(v_text, 1500), E' \n\r\t') || ' …' else v_text end,
              p_mail.kunde_id, p_mail.anfrage_id, p_mail.angebot_id, p_mail.auftrag_id, p_mail.rechnung_id, p_mail.erstellt_von);
    end if;
  else
    update public.mails
      set status = 'fehlgeschlagen',
          fehler = coalesce(nullif(left(trim(regexp_replace(coalesce(p_fehler, ''), '[[:cntrl:]]+', ' ', 'g')), 500), ''), 'Der Versand hat nicht geklappt.')
      where id = p_mail.id;
  end if;
end $$;

create or replace function public.mail_ergebnis(p_mail_id uuid, p_gesendet boolean, p_fehler text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.mails;
begin
  select * into v_m from public.mails where id = p_mail_id for update;
  -- Kein Blick auf den Lesemodus: Was abgeholt ist, darf auch gemeldet werden.
  if v_m.id is null or v_m.betrieb_id is distinct from public.aktueller_betrieb_id() then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if v_m.status <> 'in_arbeit' or v_m.automatisch then
    raise exception 'Zu dieser Mail wird kein Ergebnis erwartet.' using errcode = 'P0001';
  end if;
  perform intern.mail_ergebnis_festhalten(v_m, p_gesendet, p_fehler);
end $$;

-- Automatische Mails holt nur ein Lauf ab, nie ein Mitarbeiter.
create or replace function public.mail_abholen(p_mail_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.mails;
begin
  select * into v_m from public.mails where id = p_mail_id for update;
  perform intern.buero_pruefen(v_m.betrieb_id);
  if v_m.automatisch then
    raise exception 'Diese Mail verschickt Polier von selbst.' using errcode = 'P0001';
  end if;
  if v_m.status = 'gesendet' then
    raise exception 'Diese Mail ist schon gesendet.' using errcode = 'P0001';
  end if;
  if v_m.status = 'in_arbeit' and v_m.abgeholt_am > now() - interval '2 minutes' then
    raise exception 'Diese Mail wird gerade gesendet.' using errcode = 'P0001';
  end if;
  if v_m.versuche >= 3 then
    raise exception 'Der Versand ist dreimal gescheitert. Schreib die Nachricht neu.' using errcode = 'P0001';
  end if;

  update public.mails
    set status = 'in_arbeit', versuche = versuche + 1, abgeholt_am = now(), fehler = null
    where id = v_m.id
    returning * into v_m;
  return jsonb_build_object(
    'id', v_m.id, 'versuch', v_m.versuche,
    'an', v_m.an, 'an_name', v_m.an_name,
    'betreff', v_m.betreff, 'text', v_m.text,
    'absender_name', v_m.absender_name, 'antwort_an', v_m.antwort_an,
    'anhang', (select jsonb_build_object('name', v_m.anhang_name, 'typ', h.typ, 'inhalt', h.inhalt)
                 from public.mail_anhaenge h where h.mail_id = v_m.id));
end $$;

-- Prüft die Kennung eines Laufs. p_nachlauf: wie lange nach Ablauf sie noch
-- für die Rückmeldung gilt.
create function intern.mail_lauf_pruefen(p_lauf text, p_nachlauf interval)
returns intern.mail_laeufe
language plpgsql set search_path = ''
as $$
declare
  v_lauf intern.mail_laeufe;
begin
  if p_lauf is null or p_lauf !~ '^[0-9a-f]{64}$' then
    raise exception 'Dieser Lauf ist nicht gültig.' using errcode = 'P0001';
  end if;
  select * into v_lauf from intern.mail_laeufe l
    where l.kennung = sha256(convert_to(p_lauf, 'UTF8')) and l.gueltig_bis + p_nachlauf > now()
    for update;
  if not found then
    raise exception 'Dieser Lauf ist nicht gültig.' using errcode = 'P0001';
  end if;
  return v_lauf;
end $$;

-- Gibt dem Lauf die nächste automatische Mail für genau einen Versandversuch,
-- oder null, wenn nichts mehr wartet. Vorher wird noch einmal geprüft, ob die
-- Mail noch stimmt: Der Betrieb hat die Mails eingeschaltet, der Termin steht
-- noch so da, wie die Mail ihn nennt.
create function public.mail_lauf_abholen(p_lauf text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_lauf intern.mail_laeufe;
  v_m public.mails;
  v_b public.buchungen;
  v_stimmt boolean;
begin
  v_lauf := intern.mail_lauf_pruefen(p_lauf, interval '0');
  if v_lauf.abgeholt >= 25 then
    return null;
  end if;

  loop
    select m.* into v_m
      from public.mails m
      where m.automatisch and m.status in ('wartet', 'in_arbeit', 'fehlgeschlagen') and intern.mail_faellig(m)
      -- Wer am längsten nicht an der Reihe war, kommt zuerst. So hält eine Mail,
      -- an der der Versand immer wieder hängt, die anderen nicht auf.
      order by coalesce(m.abgeholt_am, m.erstellt_am), m.erstellt_am
      limit 1
      for update skip locked;
    if not found then
      return null;
    end if;

    v_stimmt := intern.termin_mails_an(v_m.betrieb_id);
    if v_stimmt and v_m.buchung_id is not null then
      select * into v_b from public.buchungen where id = v_m.buchung_id;
      v_stimmt := case
        when v_m.anlass = 'termin_absage' then v_b.status = 'storniert'
        else v_b.status = 'gebucht' and v_b.beginn = v_m.termin_beginn
      end;
    end if;
    exit when v_stimmt;
    update public.mails set status = 'verfallen' where id = v_m.id;
  end loop;

  update public.mails
    set status = 'in_arbeit', versuche = versuche + 1, abgeholt_am = now(), fehler = null, lauf_id = v_lauf.id
    where id = v_m.id
    returning * into v_m;
  update intern.mail_laeufe set abgeholt = abgeholt + 1 where id = v_lauf.id;
  return jsonb_build_object(
    'id', v_m.id, 'versuch', v_m.versuche,
    'an', v_m.an, 'an_name', v_m.an_name,
    'betreff', v_m.betreff, 'text', v_m.text,
    'absender_name', v_m.absender_name, 'antwort_an', v_m.antwort_an,
    'anhang', null);
end $$;

-- Rückmeldung des Laufs zu einer Mail, die er abgeholt hat.
--   p_art  versuch     der Mailserver hat abgelehnt; es folgt ein weiterer Versuch
--          endgueltig  diese Mail wird nie ankommen (Adresse gibt es nicht)
--          stoerung    der Versand selbst ist gestört; der Versuch zählt nicht
create function public.mail_lauf_ergebnis(
  p_lauf text,
  p_mail_id uuid,
  p_gesendet boolean,
  p_fehler text default null,
  p_art text default 'versuch'
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lauf intern.mail_laeufe;
  v_m public.mails;
begin
  v_lauf := intern.mail_lauf_pruefen(p_lauf, interval '3 minutes');
  select * into v_m from public.mails where id = p_mail_id and automatisch and lauf_id = v_lauf.id for update;
  if not found then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_m.status <> 'in_arbeit' then
    raise exception 'Zu dieser Mail wird kein Ergebnis erwartet.' using errcode = 'P0001';
  end if;
  perform intern.mail_ergebnis_festhalten(v_m, p_gesendet, p_fehler);
  if not coalesce(p_gesendet, false) then
    if p_art = 'endgueltig' then
      update public.mails set versuche = 3 where id = v_m.id;
    elsif p_art = 'stoerung' then
      update public.mails set status = 'wartet', versuche = greatest(versuche - 1, 0) where id = v_m.id;
    end if;
  end if;
end $$;

insert into intern.oeffentliche_funktionen (name) values ('mail_lauf_abholen'), ('mail_lauf_ergebnis');

-- ---------------------------------------------------------------------------
-- Das Büro: Automatische Mails zehren nicht an seiner Tagesgrenze.
-- ---------------------------------------------------------------------------
create or replace function public.mail_vormerken(
  p_an text,
  p_betreff text,
  p_text text,
  p_an_name text default null,
  p_anlass text default null,
  p_kunde_id uuid default null,
  p_anfrage_id uuid default null,
  p_angebot_id uuid default null,
  p_auftrag_id uuid default null,
  p_rechnung_id uuid default null,
  p_bestellung_id uuid default null,
  p_erechnung text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_betrieb public.betriebe;
  v_an text := trim(coalesce(p_an, ''));
  v_betreff text := trim(regexp_replace(coalesce(p_betreff, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_antwort text;
  v_id uuid;
  v_nummer text;
  v_anhang text;
begin
  perform intern.buero_pruefen(public.aktueller_betrieb_id());
  select * into v_betrieb from public.betriebe where id = public.aktueller_betrieb_id();

  if not intern.mail_adresse_gueltig(v_an) then
    raise exception 'Das ist keine gültige E-Mail-Adresse.' using errcode = 'P0001';
  end if;
  if p_anlass like 'termin\_%' then
    raise exception 'Terminmails verschickt Polier von selbst.' using errcode = 'P0001';
  end if;
  if v_betreff = '' then
    raise exception 'Der Betreff fehlt.' using errcode = 'P0001';
  end if;
  if length(v_betreff) > 200 then
    raise exception 'Der Betreff ist zu lang (höchstens 200 Zeichen).' using errcode = 'P0001';
  end if;
  if p_text is null or p_text !~ '[^[:space:]]' then
    raise exception 'Die Nachricht ist leer.' using errcode = 'P0001';
  end if;
  if length(p_text) > 20000 then
    raise exception 'Die Nachricht ist zu lang (höchstens 20.000 Zeichen).' using errcode = 'P0001';
  end if;

  v_antwort := trim(coalesce(v_betrieb.email, ''));
  if v_antwort !~ '^[^[:space:][:cntrl:]@<>,;]+@[^[:space:][:cntrl:]@<>,;]+\.[^[:space:][:cntrl:]@<>,;]+$' or length(v_antwort) > 254 then
    raise exception 'Trag in den Einstellungen die E-Mail-Adresse deines Betriebs ein. An sie gehen die Antworten deiner Kunden.' using errcode = 'P0001';
  end if;

  -- Als Anhang geht nur die E-Rechnung zur eigenen, festgeschriebenen Rechnung
  -- mit. Den Namen der Datei vergibt die Datenbank.
  if p_erechnung is not null then
    select r.nummer into v_nummer
      from public.rechnungen r
      where r.id = p_rechnung_id and r.betrieb_id = v_betrieb.id and r.festgeschrieben_am is not null;
    if v_nummer is null then
      raise exception 'Die E-Rechnung lässt sich nur an die Mail zu einer festgeschriebenen Rechnung hängen.' using errcode = 'P0001';
    end if;
    if length(p_erechnung) > 300000 then
      raise exception 'Die E-Rechnung ist zu groß für einen Anhang.' using errcode = 'P0001';
    end if;
    if p_erechnung ~* '<!(doctype|entity)'
       or not pg_catalog.xml_is_well_formed_document(p_erechnung)
       or position('<rsm:CrossIndustryInvoice' in p_erechnung) = 0
       or position('<ram:ID>' || replace(replace(replace(replace(v_nummer, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') || '</ram:ID>' in p_erechnung) = 0 then
      raise exception 'Der Anhang ist nicht die E-Rechnung zu dieser Rechnung.' using errcode = 'P0001';
    end if;
    v_anhang := left(regexp_replace(v_nummer, '[^A-Za-z0-9._-]+', '_', 'g'), 100) || '_xrechnung.xml';
  end if;

  -- Die Tagesgrenze zählt je Betrieb; gleichzeitige Aufrufe stellen sich an.
  -- Gezählt wird, was das Büro verschickt. Automatische Mails haben ihre eigene Grenze.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail:' || v_betrieb.id::text, 0));
  if (select count(*) from public.mails m
        where m.betrieb_id = v_betrieb.id and not m.automatisch and m.erstellt_am > now() - interval '24 hours')
     >= intern.mail_grenze(v_betrieb.id) then
    raise exception 'Für heute ist die Grenze von % Mails erreicht. Morgen geht es weiter.', intern.mail_grenze(v_betrieb.id) using errcode = 'P0001';
  end if;

  insert into public.mails (betrieb_id, anlass, an, an_name, betreff, text, absender_name, antwort_an,
                            kunde_id, anfrage_id, angebot_id, auftrag_id, rechnung_id, bestellung_id, erstellt_von,
                            anhang_name, anhang_bytes)
  values (v_betrieb.id, p_anlass, v_an,
          nullif(trim(regexp_replace(left(coalesce(p_an_name, ''), 200), '[[:cntrl:]]+', ' ', 'g')), ''),
          v_betreff, p_text,
          trim(regexp_replace(left(v_betrieb.name, 200), '[[:cntrl:]]+', ' ', 'g')), v_antwort,
          p_kunde_id, p_anfrage_id, p_angebot_id, p_auftrag_id, p_rechnung_id, p_bestellung_id,
          public.aktueller_mitarbeiter_id(),
          v_anhang, octet_length(p_erechnung))
  returning id into v_id;
  if v_anhang is not null then
    insert into public.mail_anhaenge (mail_id, betrieb_id, typ, inhalt) values (v_id, v_betrieb.id, 'application/xml', p_erechnung);
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Buchungen: Bestätigung beim Buchen, Nachricht bei der Absage.
-- ---------------------------------------------------------------------------

-- Schaltet der Betrieb die Mails aus, geht nichts mehr hinaus, was noch wartet.
create function intern.buchungsseite_mails_aus()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.mails set status = 'verfallen'
    where betrieb_id = new.betrieb_id and automatisch and status = 'wartet';
  return new;
end $$;
create trigger buchungsseiten_mails_aus after update of mails_an on public.buchungsseiten
  for each row when (old.mails_an and not new.mails_an)
  execute function intern.buchungsseite_mails_aus();

-- Jede Absage schreibt dem Kunden, gleich auf welchem Weg sie kam.
create function intern.buchung_absage_melden()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Die Absage selbst hängt nie an der Mail.
  begin
    if intern.termin_mail_vormerken(new, 'termin_absage') is not null then
      perform intern.versand_anstossen();
    end if;
  exception when others then
    raise warning 'Terminmail zur Absage nicht vorgemerkt: %', sqlerrm;
  end;
  return new;
end $$;
create trigger buchungen_absage_melden after update of status on public.buchungen
  for each row when (old.status = 'gebucht' and new.status = 'storniert')
  execute function intern.buchung_absage_melden();

-- Die Plantafel führt: Wird der Termin dort gelöscht, hat der Betrieb abgesagt.
create or replace function intern.termin_buchung_abgleichen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.buchungen set status = 'storniert', storniert_am = now(), storniert_von = 'betrieb'
      where termin_id = old.id and status = 'gebucht';
    return old;
  end if;
  if (new.beginn, new.ende) is distinct from (old.beginn, old.ende) then
    update public.buchungen set beginn = new.beginn, ende = new.ende
      where termin_id = new.id and status = 'gebucht';
  end if;
  return new;
end $$;

drop function intern.buchung_absagen(public.buchungen, text);
create function intern.buchung_absagen(p_buchung public.buchungen, p_von text)
returns void language plpgsql set search_path = ''
as $$
begin
  update public.buchungen set status = 'storniert', storniert_am = now(), storniert_von = p_von where id = p_buchung.id;
  if p_buchung.termin_id is not null then
    delete from public.termine where id = p_buchung.termin_id;
  end if;
  if p_buchung.anfrage_id is not null then
    insert into public.aktivitaeten (betrieb_id, art, text, anfrage_id)
      values (p_buchung.betrieb_id, 'portal',
              case p_von when 'kunde' then 'Online-Termin vom Kunden abgesagt' else 'Online-Termin vom Betrieb abgesagt' end
                || ': ' || p_buchung.bezeichnung || ' am '
                || to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI'),
              p_buchung.anfrage_id);
  end if;
end $$;

create or replace function public.buchung_stornieren(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.buchungen;
begin
  if length(coalesce(p_token, '')) < 20 then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  select * into v_b from public.buchungen where token = p_token for update;
  if not found then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  if v_b.status = 'storniert' then
    return jsonb_build_object('status', 'storniert');
  end if;
  if v_b.beginn <= now() then
    raise exception 'Der Termin liegt in der Vergangenheit.' using errcode = 'P0001';
  end if;
  perform intern.buchung_absagen(v_b, 'kunde');
  return jsonb_build_object('status', 'storniert');
end $$;

create or replace function public.buchung_absagen(p_buchung_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_b public.buchungen;
begin
  select * into v_b from public.buchungen where id = p_buchung_id for update;
  perform intern.buero_pruefen(v_b.betrieb_id);
  if v_b.status = 'gebucht' then
    perform intern.buchung_absagen(v_b, 'betrieb');
  end if;
end $$;

-- Wie bisher, dazu am Ende die Bestätigung per Mail.
create or replace function public.buchung_anlegen(
  p_slug text,
  p_terminart_id uuid,
  p_beginn timestamptz,
  p_name text,
  p_email text default null,
  p_telefon text default null,
  p_strasse text default null,
  p_plz text default null,
  p_ort text default null,
  p_nachricht text default null
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.buchungsseiten;
  v_t public.terminarten;
  v_b public.buchungen;
  v_name text := trim(coalesce(p_name, ''));
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_telefon text := nullif(trim(coalesce(p_telefon, '')), '');
  v_strasse text := nullif(trim(coalesce(p_strasse, '')), '');
  v_plz text := nullif(trim(coalesce(p_plz, '')), '');
  v_ort text := nullif(trim(coalesce(p_ort, '')), '');
  v_nachricht text := nullif(trim(coalesce(p_nachricht, '')), '');
  v_adresse text;
  v_tag date;
  v_ende timestamptz;
  v_anfrage uuid;
  v_termin uuid;
  v_token text;
begin
  select s.* into v_s
    from public.buchungsseiten s
    join public.abos a on a.betrieb_id = s.betrieb_id
    where s.slug = lower(trim(coalesce(p_slug, ''))) and s.aktiv and intern.abo_schreibbar(a.status, a.test_endet_am);
  if not found then
    raise exception 'Die Terminbuchung ist gerade nicht verfügbar.' using errcode = 'P0002';
  end if;
  select * into v_t from public.terminarten
    where id = p_terminart_id and betrieb_id = v_s.betrieb_id and aktiv;
  if not found then
    raise exception 'Diese Terminart gibt es nicht mehr.' using errcode = 'P0002';
  end if;

  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Bitte geben Sie Ihren Namen an.' using errcode = 'P0001';
  end if;
  if v_email is null and v_telefon is null then
    raise exception 'Bitte geben Sie eine E-Mail-Adresse oder eine Telefonnummer an.' using errcode = 'P0001';
  end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'Bitte prüfen Sie die E-Mail-Adresse.' using errcode = 'P0001';
  end if;
  if length(coalesce(v_telefon, '')) > 40 or length(coalesce(v_strasse, '')) > 200 or length(coalesce(v_plz, '')) > 12
     or length(coalesce(v_ort, '')) > 120 or length(coalesce(v_nachricht, '')) > 2000 then
    raise exception 'Eine Angabe ist zu lang.' using errcode = 'P0001';
  end if;
  if p_beginn is null then
    raise exception 'Bitte wählen Sie einen Termin.' using errcode = 'P0001';
  end if;

  -- Eine Buchung nach der anderen je Betrieb: Kein Termin wird doppelt vergeben.
  perform pg_advisory_xact_lock(hashtextextended('buchung:' || v_s.betrieb_id::text, 0));

  -- Bremse gegen Missbrauch: Die Seite ist offen für jeden.
  if (select count(*) from public.buchungen
        where betrieb_id = v_s.betrieb_id and erstellt_am > now() - interval '1 hour') >= 12 then
    raise exception 'Im Moment gehen sehr viele Buchungen ein. Bitte rufen Sie uns an.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.buchungen
        where betrieb_id = v_s.betrieb_id and status = 'gebucht' and beginn > now()
          and ((v_email is not null and email = v_email) or (v_telefon is not null and telefon = v_telefon))) >= 3 then
    raise exception 'Sie haben bereits mehrere Termine gebucht. Bitte rufen Sie uns an.' using errcode = 'P0001';
  end if;

  v_tag := (p_beginn at time zone 'Europe/Berlin')::date;
  if not exists (
    select 1 from intern.buchung_freie_zeiten(v_s.betrieb_id, v_t.id, v_tag, v_tag) z where z.beginn = p_beginn
  ) then
    raise exception 'Dieser Termin ist leider nicht mehr frei. Bitte wählen Sie einen anderen.' using errcode = 'P0001';
  end if;

  v_ende := p_beginn + make_interval(mins => v_t.dauer_minuten);
  v_adresse := nullif(trim(concat_ws(', ', v_strasse, nullif(trim(concat_ws(' ', v_plz, v_ort)), ''))), '');

  if v_t.anfrage_anlegen then
    insert into public.anfragen (betrieb_id, titel, beschreibung, kontakt_name, kontakt_email, kontakt_telefon, ort,
                                 status, quelle, besichtigung_am, zustaendig_id)
      values (v_s.betrieb_id, v_t.bezeichnung || ' · ' || v_name, v_nachricht, v_name, v_email, v_telefon, v_adresse,
              'besichtigung', 'website', p_beginn, v_t.mitarbeiter_id)
      returning id into v_anfrage;
  end if;

  insert into public.termine (betrieb_id, art, titel, anfrage_id, beginn, ende, ort, notiz)
    values (v_s.betrieb_id, v_t.art, v_t.bezeichnung || ' · ' || v_name, v_anfrage, p_beginn, v_ende, v_adresse,
            nullif(concat_ws(E'\n',
              'Online gebucht',
              case when v_telefon is not null then 'Telefon: ' || v_telefon end,
              case when v_email is not null then 'E-Mail: ' || v_email end,
              v_nachricht), ''))
    returning id into v_termin;
  insert into public.termin_mitarbeiter (termin_id, mitarbeiter_id, betrieb_id)
    values (v_termin, v_t.mitarbeiter_id, v_s.betrieb_id);

  v_token := intern.portal_token();
  insert into public.buchungen (betrieb_id, terminart_id, termin_id, anfrage_id, token, bezeichnung, beginn, ende,
                                name, email, telefon, strasse, plz, ort, nachricht)
    values (v_s.betrieb_id, v_t.id, v_termin, v_anfrage, v_token, v_t.bezeichnung, p_beginn, v_ende,
            v_name, v_email, v_telefon, v_strasse, v_plz, v_ort, v_nachricht)
    returning * into v_b;

  if v_anfrage is not null then
    insert into public.aktivitaeten (betrieb_id, art, text, anfrage_id)
      values (v_s.betrieb_id, 'portal',
              'Online-Termin gebucht: ' || v_t.bezeichnung || ' am '
                || to_char(p_beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI'),
              v_anfrage);
  end if;

  -- Die Buchung hängt nie an der Mail.
  begin
    if intern.termin_mail_vormerken(v_b, 'termin_bestaetigung') is not null then
      perform intern.versand_anstossen();
    end if;
  exception when others then
    raise warning 'Terminbestätigung nicht vorgemerkt: %', sqlerrm;
  end;
  return v_token;
end $$;

-- Die Buchungsseite sagt, ob eine Bestätigung per Mail kommt.
create or replace function public.buchung_seite(p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'betrieb', jsonb_build_object(
      'name', b.name, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
      'telefon', b.telefon, 'email', b.email, 'website', b.website),
    'begruessung', s.begruessung,
    'horizont_tage', s.horizont_tage,
    'mail_bestaetigung', intern.termin_mails_an(s.betrieb_id),
    'terminarten', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'bezeichnung', t.bezeichnung, 'beschreibung', t.beschreibung, 'dauer_minuten', t.dauer_minuten)
        order by t.sortierung, t.bezeichnung)
      from public.terminarten t where t.betrieb_id = s.betrieb_id and t.aktiv), '[]'::jsonb))
  from public.buchungsseiten s
  join public.betriebe b on b.id = s.betrieb_id
  join public.abos a on a.betrieb_id = s.betrieb_id
  where s.slug = lower(trim(coalesce(p_slug, ''))) and s.aktiv and intern.abo_schreibbar(a.status, a.test_endet_am)
$$;

-- Unter dem Link steht, ob die Bestätigung per Mail unterwegs ist.
create or replace function public.buchung_ansicht(p_token text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'status', u.status,
    'bezeichnung', u.bezeichnung,
    'beginn', u.beginn,
    'ende', u.ende,
    'name', u.name,
    'adresse', nullif(trim(concat_ws(', ', u.strasse, nullif(trim(concat_ws(' ', u.plz, u.ort)), ''))), ''),
    'stornierbar', u.status = 'gebucht' and u.beginn > now(),
    'bestaetigung_per_mail', exists (
      select 1 from public.mails m
      where m.buchung_id = u.id and m.anlass = 'termin_bestaetigung' and m.status in ('wartet', 'in_arbeit', 'gesendet')),
    'slug', (select s.slug from public.buchungsseiten s where s.betrieb_id = u.betrieb_id and s.aktiv),
    'betrieb', jsonb_build_object(
      'name', b.name, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
      'telefon', b.telefon, 'email', b.email, 'website', b.website))
  from public.buchungen u
  join public.betriebe b on b.id = u.betrieb_id
  where length(coalesce(p_token, '')) >= 20 and u.token = p_token
$$;

call intern.rechte_haerten();
