-- Mailversand: die E-Rechnung als Anhang.
--
-- Zur Mail über eine Rechnung kann die XRechnung als Datei mitgehen. Mehr
-- hängt Polier nicht an: Die Datenbank nimmt nur wohlgeformtes XML, das die
-- Nummer der eigenen, festgeschriebenen Rechnung trägt, und vergibt den Namen
-- der Datei selbst. So wird aus dem Postausgang kein Weg, beliebige Dateien
-- im Namen von Polier zu verschicken.
--
-- Der Inhalt liegt in einer eigenen Tabelle, die über die API niemand liest.
-- Nur mail_abholen gibt ihn heraus, an genau einen Versandversuch.

alter table public.mails
  add column anhang_name text check (anhang_name ~ '^[A-Za-z0-9._-]{1,120}$'),
  add column anhang_bytes int check (anhang_bytes > 0),
  add constraint mails_anhang_ganz check ((anhang_name is null) = (anhang_bytes is null));

create table public.mail_anhaenge (
  mail_id uuid primary key,
  betrieb_id uuid not null,
  typ text not null check (typ = 'application/xml'),
  inhalt text not null check (length(inhalt) between 1 and 300000),
  foreign key (mail_id, betrieb_id) references public.mails (id, betrieb_id) on delete cascade
);
-- Keine Richtlinie und keine Rechte: gelesen und geschrieben wird nur in den Funktionen unten.
alter table public.mail_anhaenge enable row level security;
revoke all on public.mail_anhaenge from anon, authenticated;

-- Ein Wert mehr in der Liste der Angaben, also eine neue Funktion statt der alten.
drop function public.mail_vormerken(text, text, text, text, text, uuid, uuid, uuid, uuid, uuid, uuid);

create function public.mail_vormerken(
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

  if v_an !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[^[:space:][:cntrl:]@<>,;:"()\[\]\\]+\.[^[:space:][:cntrl:]@<>,;:"()\[\]\\.]+$' or length(v_an) > 254 then
    raise exception 'Das ist keine gültige E-Mail-Adresse.' using errcode = 'P0001';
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
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail:' || v_betrieb.id::text, 0));
  if (select count(*) from public.mails m where m.betrieb_id = v_betrieb.id and m.erstellt_am > now() - interval '24 hours')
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

-- Gibt den Anhang mit heraus, wenn die Mail einen hat.
create or replace function public.mail_abholen(p_mail_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.mails;
begin
  select * into v_m from public.mails where id = p_mail_id for update;
  perform intern.buero_pruefen(v_m.betrieb_id);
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

-- Im Verlauf steht, welche Datei mitging.
create or replace function public.mail_ergebnis(p_mail_id uuid, p_gesendet boolean, p_fehler text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.mails;
  v_text text;
begin
  select * into v_m from public.mails where id = p_mail_id for update;
  v_text := btrim(v_m.text, E' \n\r\t');
  -- Kein Blick auf den Lesemodus: Was abgeholt ist, darf auch gemeldet werden.
  if v_m.id is null or v_m.betrieb_id is distinct from public.aktueller_betrieb_id() then
    raise exception 'Datensatz nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.ist_buero() then
    raise exception 'Keine Berechtigung.' using errcode = '42501';
  end if;
  if v_m.status <> 'in_arbeit' then
    raise exception 'Zu dieser Mail wird kein Ergebnis erwartet.' using errcode = 'P0001';
  end if;

  if coalesce(p_gesendet, false) then
    update public.mails set status = 'gesendet', gesendet_am = now(), fehler = null where id = v_m.id;
    if coalesce(v_m.kunde_id, v_m.anfrage_id, v_m.angebot_id, v_m.auftrag_id, v_m.rechnung_id) is not null then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id, auftrag_id, rechnung_id, erstellt_von)
      values (v_m.betrieb_id, 'email',
              'An ' || v_m.an || ' · ' || v_m.betreff || coalesce(E'\nAnhang: ' || v_m.anhang_name, '') || E'\n\n'
                || case when length(v_text) > 1500 then rtrim(left(v_text, 1500), E' \n\r\t') || ' …' else v_text end,
              v_m.kunde_id, v_m.anfrage_id, v_m.angebot_id, v_m.auftrag_id, v_m.rechnung_id, v_m.erstellt_von);
    end if;
  else
    update public.mails
      set status = 'fehlgeschlagen',
          fehler = coalesce(nullif(left(trim(regexp_replace(coalesce(p_fehler, ''), '[[:cntrl:]]+', ' ', 'g')), 500), ''), 'Der Versand hat nicht geklappt.')
      where id = v_m.id;
  end if;
end $$;

call intern.rechte_haerten();
