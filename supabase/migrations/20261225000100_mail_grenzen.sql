-- Tagesgrenzen für Mails, die das Löschen überstehen.
--
-- Bisher zählten die Grenzen, was im Postausgang steht. Eine Mail verschwindet
-- aber mit dem Kunden, der Anfrage, dem Auftrag oder der Buchung, an der sie
-- hängt. Wer löschte, hatte wieder Platz, auch für Mails mit freiem Text.
--
-- Jetzt schreibt jede Mail beim Anlegen eine Zeile in ein Zählbuch, und die
-- Grenzen zählen dort. Das Zählbuch hängt an nichts, was sich löschen lässt.
--   - Es steht im Schema intern und ist über die Schnittstelle nicht erreichbar.
--   - Statt der Adresse steht ihr Hash darin: Wird ein Kunde gelöscht, bleibt
--     seine Adresse nicht im Klartext zurück.
--   - Nach zwei Tagen räumt der Zeitplan die Zeilen weg.
--
-- Die Grenzen selbst bleiben, wie sie sind:
--   hand   Mails, die das Büro verschickt: 300 je Betrieb in 24 Stunden (im Test 30)
--   kunde  automatische Mails an Kunden: 200 je Betrieb (im Test 20), 6 je Adresse
--   buero  Meldungen an den Betrieb: 30 je Betrieb (im Test 10), 30 je Adresse
-- Je Adresse zählt jetzt unabhängig von Groß- und Kleinschreibung.

create table intern.mail_zaehler (
  id bigint generated always as identity primary key,
  -- Ohne Fremdschlüssel: Die Zeile zählt weiter, auch wenn es den Betrieb nicht mehr gibt.
  betrieb_id uuid not null,
  art text not null check (art in ('hand', 'kunde', 'buero')),
  an_hash bytea not null,
  erstellt_am timestamptz not null default now()
);
create index mail_zaehler_betrieb_idx on intern.mail_zaehler (betrieb_id, art, erstellt_am);
create index mail_zaehler_an_idx on intern.mail_zaehler (an_hash, art, erstellt_am);

create function intern.adresse_hash(p_an text)
returns bytea
language sql immutable set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(lower(trim(coalesce(p_an, ''))), 'UTF8'))
$$;

-- Zu welcher Grenze eine Mail zählt.
create function intern.mail_art(p_automatisch boolean, p_anlass text)
returns text
language sql immutable set search_path = ''
as $$
  select case when not p_automatisch then 'hand' when p_anlass like 'buero\_%' then 'buero' else 'kunde' end
$$;

-- Jede neue Mail zählt, gleich was später aus ihr wird: verschickt, gescheitert,
-- entfallen oder mit ihrem Kunden gelöscht.
create function intern.mail_zaehlen()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into intern.mail_zaehler (betrieb_id, art, an_hash, erstellt_am)
  values (new.betrieb_id, intern.mail_art(new.automatisch, new.anlass), intern.adresse_hash(new.an), new.erstellt_am);
  return new;
end $$;
create trigger mails_zaehlen after insert on public.mails
  for each row execute function intern.mail_zaehlen();

-- Was schon im Postausgang steht, zählt von Anfang an mit.
insert into intern.mail_zaehler (betrieb_id, art, an_hash, erstellt_am)
  select m.betrieb_id, intern.mail_art(m.automatisch, m.anlass), intern.adresse_hash(m.an), m.erstellt_am
  from public.mails m
  where m.erstellt_am > now() - interval '2 days';

-- Wie viele Mails dieser Art ein Betrieb in den letzten 24 Stunden angelegt hat.
create function intern.mails_heute(p_betrieb_id uuid, p_art text)
returns bigint
language sql stable set search_path = ''
as $$
  select count(*) from intern.mail_zaehler z
  where z.betrieb_id = p_betrieb_id and z.art = p_art and z.erstellt_am > now() - interval '24 hours'
$$;

-- Wie viele Mails dieser Art in den letzten 24 Stunden an diese Adresse gingen,
-- egal von wie vielen Betrieben.
create function intern.mails_heute_an(p_an text, p_art text)
returns bigint
language sql stable set search_path = ''
as $$
  select count(*) from intern.mail_zaehler z
  where z.an_hash = intern.adresse_hash(p_an) and z.art = p_art and z.erstellt_am > now() - interval '24 hours'
$$;

-- Ob ein Betrieb dieser Adresse heute noch von selbst schreiben kann.
create or replace function intern.kundenmail_frei(p_betrieb_id uuid, p_an text)
returns boolean
language sql stable set search_path = ''
as $$
  select intern.mails_heute(p_betrieb_id, 'kunde') < intern.mail_grenze_automatisch(p_betrieb_id)
     and intern.mails_heute_an(p_an, 'kunde') < 6
$$;

-- ---------------------------------------------------------------------------
-- Die drei Stellen, die Mails anlegen: wie bisher, nur zählen sie im Zählbuch.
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
  if intern.mails_heute(v_betrieb.id, 'hand') >= intern.mail_grenze(v_betrieb.id) then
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
  -- Je Betrieb die Tagesgrenze, und kein Kunde bekommt von Polier mehr als sechs
  -- automatische Mails am Tag, egal von wie vielen Betrieben.
  if not intern.kundenmail_frei(p_buchung.betrieb_id, v_an) then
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

create or replace function intern.buero_mail_vormerken(p_buchung public.buchungen, p_anlass text)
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
  if intern.mails_heute(p_buchung.betrieb_id, 'buero') >= intern.mail_grenze_buero(p_buchung.betrieb_id) then
    return null;
  end if;
  -- Die Adresse des Betriebs hat niemand geprüft: Auch von mehreren Betrieben
  -- zusammen bekommt sie höchstens 30 Meldungen am Tag.
  if intern.mails_heute_an(v_an, 'buero') >= 30 then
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

-- Der Zeitplan räumt auch das Zählbuch auf.
create or replace function intern.automatik_lauf()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform intern.termin_erinnerungen_vormerken();
  perform intern.plan_erinnerungen_vormerken();
  update public.mails set status = 'verfallen'
    where automatisch and status = 'wartet' and verfaellt_am <= now();
  delete from intern.mail_laeufe where gueltig_bis < now() - interval '1 day';
  delete from intern.mail_zaehler where erstellt_am < now() - interval '2 days';
  begin
    delete from cron.job_run_details where end_time < now() - interval '3 days';
  exception when others then
    null; -- das Protokoll des Zeitplans gehört nicht überall uns
  end;
  perform intern.versand_anstossen();
end $$;

call intern.rechte_haerten();
