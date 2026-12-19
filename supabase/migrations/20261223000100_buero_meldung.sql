-- Meldung ans Büro: Polier sagt dem Betrieb Bescheid, wenn online gebucht wird.
--
-- Bisher stand eine Online-Buchung nur in Polier. Wer nicht hineinschaut,
-- erfährt nicht, dass ein neuer Termin in der Plantafel steht oder dass ein
-- Kunde abgesagt hat. Jetzt geht dazu eine Mail an die Adresse des Betriebs:
--   buero_buchung  ein Kunde hat online gebucht
--   buero_absage   ein Kunde hat seinen Termin über den Link abgesagt
--
-- Für diese Mails gilt dasselbe wie für die an den Kunden:
--   - Der Betrieb schaltet sie ein, mit einem eigenen Schalter.
--   - Der Text ist fest. Wer gebucht hat und was er dazu schreibt, steht nicht
--     darin; sonst könnte jeder über das Buchungsformular Text in eine Mail
--     setzen, die von Polier kommt. Die Mail nennt Terminart und Zeit und
--     führt nach Polier.
--   - Sie haben eigene Tagesgrenzen, je Betrieb und je Adresse, getrennt von
--     den Mails an Kunden. Die Adresse des Betriebs hat niemand geprüft; ohne
--     Grenze ließe sich damit ein fremdes Postfach füllen.
--   - Sie verfallen, wenn sie bis zum Versand nicht mehr stimmen.
--
-- Dazu: Je Transaktion stößt die Datenbank den Versand nur noch einmal an.

alter table public.buchungsseiten
  add column buero_mails_an boolean not null default false;

alter table public.mails drop constraint mails_anlass_check;
alter table public.mails
  add constraint mails_anlass_check check (anlass in (
    'anfrage', 'angebot', 'rechnung', 'mahnung', 'wartung', 'bewertung', 'bericht', 'projekt', 'bestellung',
    'termin_bestaetigung', 'termin_erinnerung', 'termin_absage',
    'buero_buchung', 'buero_absage')),
  -- Was Polier von selbst verschickt, erkennt man am Anlass, und umgekehrt.
  add constraint mails_automatisch_anlass check (automatisch = (coalesce(anlass, '') ~ '^(termin|buero)_'));

-- ---------------------------------------------------------------------------
-- Wann Polier für einen Betrieb von selbst verschickt
-- ---------------------------------------------------------------------------

-- Die Voraussetzungen für jede automatische Mail: eingerichtet, nicht im
-- Lesemodus und mit einer Adresse des Betriebs.
create function intern.automatik_fuer(p_betrieb_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select intern.automatik_eingerichtet() and exists (
    select 1
    from public.abos a
    join public.betriebe b on b.id = a.betrieb_id
    where a.betrieb_id = p_betrieb_id
      and intern.abo_schreibbar(a.status, a.test_endet_am)
      and trim(coalesce(b.email, '')) ~ '^[^[:space:][:cntrl:]@<>,;]+@[^[:space:][:cntrl:]@<>,;]+\.[^[:space:][:cntrl:]@<>,;]+$'
      and length(trim(b.email)) <= 254)
$$;

create or replace function intern.termin_mails_an(p_betrieb_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select intern.automatik_fuer(p_betrieb_id)
    and exists (select 1 from public.buchungsseiten s where s.betrieb_id = p_betrieb_id and s.mails_an)
$$;

-- Die Adresse, an die Meldungen gehen: die des Betriebs, klein geschrieben,
-- damit die Tagesgrenze je Adresse nicht an der Schreibweise hängt. Null,
-- wenn ein Mailserver sie nicht annähme.
create function intern.buero_adresse(p_betrieb_id uuid)
returns text
language sql stable set search_path = ''
as $$
  select lower(trim(b.email))
  from public.betriebe b
  where b.id = p_betrieb_id and intern.mail_adresse_gueltig(lower(trim(b.email)))
$$;

create function intern.buero_mails_an(p_betrieb_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select intern.automatik_fuer(p_betrieb_id) and intern.buero_adresse(p_betrieb_id) is not null
    and exists (select 1 from public.buchungsseiten s where s.betrieb_id = p_betrieb_id and s.buero_mails_an)
$$;

-- Wie viele Meldungen ein Betrieb in 24 Stunden bekommen kann.
create function intern.mail_grenze_buero(p_betrieb_id uuid)
returns int
language sql stable set search_path = ''
as $$
  select case when (select a.status from public.abos a where a.betrieb_id = p_betrieb_id) = 'test' then 10 else 30 end
$$;

-- ---------------------------------------------------------------------------
-- Mails an den Kunden: wie bisher, nur zählen ihre Grenzen jetzt allein die
-- Mails an Kunden. Wer seine eigene Buchungsseite mit der Adresse des Betriebs
-- ausprobiert, bekommt Bestätigung und Meldung nebeneinander.
-- ---------------------------------------------------------------------------
create or replace function intern.termin_mail_vormerken(p_buchung public.buchungen, p_anlass text)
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
        where m.betrieb_id = p_buchung.betrieb_id and m.automatisch and m.anlass like 'termin\_%'
          and m.erstellt_am > now() - interval '24 hours')
     >= intern.mail_grenze_automatisch(p_buchung.betrieb_id) then
    return null;
  end if;
  -- Kein Kunde bekommt von Polier mehr als sechs automatische Mails am Tag, egal von wie vielen Betrieben.
  if (select count(*) from public.mails m
        where m.an = v_an and m.automatisch and m.anlass like 'termin\_%'
          and m.erstellt_am > now() - interval '24 hours') >= 6 then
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
-- Die Meldung ans Büro
-- ---------------------------------------------------------------------------

-- Legt eine Meldung in den Postausgang. Gibt null zurück, wenn keine
-- hinausgehen soll; die Buchung selbst hängt nie an der Mail.
--   p_anlass  buero_buchung | buero_absage
-- Als Absender steht Polier, nicht der Betrieb: Er schreibt sich nicht selbst.
-- Im Verlauf der Anfrage taucht die Meldung nicht auf.
create function intern.buero_mail_vormerken(p_buchung public.buchungen, p_anlass text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_an text := intern.buero_adresse(p_buchung.betrieb_id);
  v_tag text := to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY');
  v_uhr text := to_char(p_buchung.beginn at time zone 'Europe/Berlin', 'HH24:MI');
  v_termin text;
  v_link text := intern.einstellung('app_url') || '/online-termine';
  v_schluss text := 'Polier schickt dir diese Meldung von selbst. Abschalten kannst du sie bei den Online-Terminen unter Einstellungen.';
  v_betreff text;
  v_text text;
  v_id uuid;
begin
  if p_anlass not in ('buero_buchung', 'buero_absage') then
    raise exception 'buero_mail_vormerken: unbekannter Anlass %', p_anlass;
  end if;
  if p_buchung.beginn <= now() or not intern.buero_mails_an(p_buchung.betrieb_id) then
    return null;
  end if;

  -- Dieselbe Sperre wie bei den Mails an Kunden; gleichzeitige Aufrufe stellen sich an.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail-automatik:' || p_buchung.betrieb_id::text, 0));
  if (select count(*) from public.mails m
        where m.betrieb_id = p_buchung.betrieb_id and m.automatisch and m.anlass like 'buero\_%'
          and m.erstellt_am > now() - interval '24 hours')
     >= intern.mail_grenze_buero(p_buchung.betrieb_id) then
    return null;
  end if;
  -- Die Adresse des Betriebs hat niemand geprüft: Auch von mehreren Betrieben
  -- zusammen bekommt sie höchstens 30 Meldungen am Tag.
  if (select count(*) from public.mails m
        where m.an = v_an and m.automatisch and m.anlass like 'buero\_%'
          and m.erstellt_am > now() - interval '24 hours') >= 30 then
    return null;
  end if;

  v_termin := trim(regexp_replace(p_buchung.bezeichnung, '[[:cntrl:]]+', ' ', 'g'))
    || E'\n' || intern.termin_zeile(p_buchung.beginn, p_buchung.ende);
  if p_anlass = 'buero_buchung' then
    v_betreff := 'Neuer Online-Termin am ' || v_tag || ' um ' || v_uhr || ' Uhr';
    v_text := E'Hallo,\n\nein Kunde hat online einen Termin gebucht:\n\n' || v_termin
      || E'\n\nDer Termin steht in der Plantafel. Wer gebucht hat, siehst du in Polier:\n' || v_link
      || E'\n\n' || v_schluss;
  else
    v_betreff := 'Online-Termin am ' || v_tag || ' um ' || v_uhr || ' Uhr abgesagt';
    v_text := E'Hallo,\n\nein Kunde hat seinen Online-Termin abgesagt:\n\n' || v_termin
      || E'\n\nDer Termin ist aus der Plantafel gelöscht, die Zeit ist wieder frei. Die Buchung findest du in Polier:\n' || v_link
      || E'\n\n' || v_schluss;
  end if;

  insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an,
                            automatisch, verfaellt_am, buchung_id, termin_beginn)
  values (p_buchung.betrieb_id, p_anlass, v_an, v_betreff, v_text, 'Polier', v_an,
          true, least(p_buchung.beginn, now() + interval '12 hours'), p_buchung.id, p_buchung.beginn)
  on conflict (buchung_id, anlass, termin_beginn) where buchung_id is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Jede Online-Buchung meldet sich beim Büro, und jede Absage durch den Kunden.
-- Sagt der Betrieb selbst ab, weiß er es schon.
create function intern.buchung_buero_melden()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Buchung und Absage hängen nie an der Mail.
  begin
    if intern.buero_mail_vormerken(new, case tg_op when 'INSERT' then 'buero_buchung' else 'buero_absage' end) is not null then
      perform intern.versand_anstossen();
    end if;
  exception when others then
    raise warning 'Meldung ans Büro nicht vorgemerkt: %', sqlerrm;
  end;
  return new;
end $$;
create trigger buchungen_buero_buchung after insert on public.buchungen
  for each row when (new.status = 'gebucht')
  execute function intern.buchung_buero_melden();
create trigger buchungen_buero_absage after update of status on public.buchungen
  for each row when (old.status = 'gebucht' and new.status = 'storniert' and new.storniert_von = 'kunde')
  execute function intern.buchung_buero_melden();

-- Jeder Schalter räumt beim Ausschalten weg, was von seinen Mails noch wartet.
create or replace function intern.buchungsseite_mails_aus()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.mails set status = 'verfallen'
    where betrieb_id = new.betrieb_id and automatisch and status = 'wartet'
      and ((old.mails_an and not new.mails_an and anlass like 'termin\_%')
        or (old.buero_mails_an and not new.buero_mails_an and anlass like 'buero\_%'));
  return new;
end $$;
drop trigger buchungsseiten_mails_aus on public.buchungsseiten;
create trigger buchungsseiten_mails_aus after update of mails_an, buero_mails_an on public.buchungsseiten
  for each row when ((old.mails_an and not new.mails_an) or (old.buero_mails_an and not new.buero_mails_an))
  execute function intern.buchungsseite_mails_aus();

-- ---------------------------------------------------------------------------
-- Versand: ein Anstoß je Transaktion. Bestätigung und Meldung entstehen in
-- derselben Buchung; ein Lauf holt ohnehin alles, was wartet.
-- ---------------------------------------------------------------------------
create or replace function intern.versand_anstossen()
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
  if current_setting('polier.versand_angestossen', true) = pg_catalog.pg_current_xact_id()::text then
    return true;
  end if;
  perform set_config('polier.versand_angestossen', pg_catalog.pg_current_xact_id()::text, true);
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

-- Wie bisher, nur prüft der Lauf jede Mail gegen ihren eigenen Schalter. Eine
-- Meldung geht außerdem nur an die Adresse, die der Betrieb jetzt hat.
create or replace function public.mail_lauf_abholen(p_lauf text)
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

    if v_m.anlass like 'buero\_%' then
      v_stimmt := intern.buero_mails_an(v_m.betrieb_id) and intern.buero_adresse(v_m.betrieb_id) = v_m.an;
    else
      v_stimmt := intern.termin_mails_an(v_m.betrieb_id);
    end if;
    if v_stimmt and v_m.buchung_id is not null then
      select * into v_b from public.buchungen where id = v_m.buchung_id;
      v_stimmt := case
        when v_m.anlass in ('termin_absage', 'buero_absage') then v_b.status = 'storniert'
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

call intern.rechte_haerten();
