-- Mailversand: Postausgang.
--
-- Polier verschickt E-Mails an Kunden über eine Serverfunktion. Die Datenbank
-- bleibt die Stelle, an der entschieden wird: Wer darf schreiben, an wen, wie
-- viel am Tag. Die Serverfunktion ist nur der Bote. Sie arbeitet mit den
-- Rechten des angemeldeten Mitarbeiters, holt eine vorgemerkte Mail ab,
-- übergibt sie dem Mailserver und meldet das Ergebnis zurück.
--
--   mail_vormerken   legt die Mail in den Postausgang (Büro, nicht im Lesemodus)
--   mail_abholen     gibt sie genau einem Versandversuch frei
--   mail_ergebnis    hält fest, ob der Mailserver sie angenommen hat
--
-- Absender ist immer die Adresse von Polier, Antworten gehen an die Adresse
-- des Betriebs. Beides wird beim Vormerken festgeschrieben.

create table public.mails (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null references public.betriebe (id) on delete cascade,
  anlass text check (anlass in ('anfrage', 'angebot', 'rechnung', 'mahnung', 'wartung', 'bewertung', 'bericht', 'projekt', 'bestellung')),
  an text not null check (
    length(an) <= 254
    and an ~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[^[:space:][:cntrl:]@<>,;:"()\[\]\\]+\.[^[:space:][:cntrl:]@<>,;:"()\[\]\\.]+$'
  ),
  an_name text check (length(an_name) <= 200 and an_name !~ '[[:cntrl:]]'),
  betreff text not null check (length(trim(betreff)) between 1 and 200 and betreff !~ '[[:cntrl:]]'),
  text text not null check (text ~ '[^[:space:]]' and length(text) <= 20000),
  absender_name text not null check (length(absender_name) between 1 and 200 and absender_name !~ '[[:cntrl:]]'),
  antwort_an text not null check (length(antwort_an) <= 254 and antwort_an !~ '[[:space:][:cntrl:]<>,;]'),
  status text not null default 'wartet' check (status in ('wartet', 'in_arbeit', 'gesendet', 'fehlgeschlagen')),
  versuche int not null default 0 check (versuche >= 0),
  abgeholt_am timestamptz,
  gesendet_am timestamptz,
  fehler text check (length(fehler) <= 500),
  kunde_id uuid,
  anfrage_id uuid,
  angebot_id uuid,
  auftrag_id uuid,
  rechnung_id uuid,
  bestellung_id uuid,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  unique (id, betrieb_id),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete cascade,
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete cascade,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete cascade,
  foreign key (bestellung_id, betrieb_id) references public.bestellungen (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index mails_betrieb_idx on public.mails (betrieb_id, erstellt_am desc);
create index mails_kunde_idx on public.mails (kunde_id) where kunde_id is not null;
create index mails_anfrage_idx on public.mails (anfrage_id) where anfrage_id is not null;
create index mails_angebot_idx on public.mails (angebot_id) where angebot_id is not null;
create index mails_auftrag_idx on public.mails (auftrag_id) where auftrag_id is not null;
create index mails_rechnung_idx on public.mails (rechnung_id) where rechnung_id is not null;
create index mails_bestellung_idx on public.mails (bestellung_id) where bestellung_id is not null;
create index mails_erstellt_von_idx on public.mails (erstellt_von) where erstellt_von is not null;

-- Das Büro liest den Postausgang. Geschrieben wird nur über die Funktionen unten.
call intern.rls_standard('mails', 'buero', 'keiner');
revoke insert, update, delete on public.mails from authenticated;

-- Wie viele Mails ein Betrieb in 24 Stunden vormerken darf. Im Test weniger:
-- Ein frisch angelegter Zugang soll sich nicht als Massenversender eignen.
create function intern.mail_grenze(p_betrieb_id uuid)
returns int
language sql stable set search_path = ''
as $$
  select case when (select a.status from public.abos a where a.betrieb_id = p_betrieb_id) = 'test' then 30 else 300 end
$$;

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
  p_bestellung_id uuid default null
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

  -- Die Tagesgrenze zählt je Betrieb; gleichzeitige Aufrufe stellen sich an.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail:' || v_betrieb.id::text, 0));
  if (select count(*) from public.mails m where m.betrieb_id = v_betrieb.id and m.erstellt_am > now() - interval '24 hours')
     >= intern.mail_grenze(v_betrieb.id) then
    raise exception 'Für heute ist die Grenze von % Mails erreicht. Morgen geht es weiter.', intern.mail_grenze(v_betrieb.id) using errcode = 'P0001';
  end if;

  insert into public.mails (betrieb_id, anlass, an, an_name, betreff, text, absender_name, antwort_an,
                            kunde_id, anfrage_id, angebot_id, auftrag_id, rechnung_id, bestellung_id, erstellt_von)
  values (v_betrieb.id, p_anlass, v_an,
          nullif(trim(regexp_replace(left(coalesce(p_an_name, ''), 200), '[[:cntrl:]]+', ' ', 'g')), ''),
          v_betreff, p_text,
          trim(regexp_replace(left(v_betrieb.name, 200), '[[:cntrl:]]+', ' ', 'g')), v_antwort,
          p_kunde_id, p_anfrage_id, p_angebot_id, p_auftrag_id, p_rechnung_id, p_bestellung_id,
          public.aktueller_mitarbeiter_id())
  returning id into v_id;
  return v_id;
end $$;

-- Gibt eine Mail für genau einen Versandversuch frei. Wer zweimal fragt,
-- bekommt sie kein zweites Mal: Erst ein gemeldeter Fehler oder zwei Minuten
-- ohne Rückmeldung machen den nächsten Versuch möglich, höchstens drei.
create function public.mail_abholen(p_mail_id uuid)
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
    'absender_name', v_m.absender_name, 'antwort_an', v_m.antwort_an);
end $$;

-- Hält das Ergebnis eines Versandversuchs fest. Eine gesendete Mail steht
-- danach im Verlauf des Kunden und des Vorgangs. Die Bestellung an einen
-- Lieferanten hat keinen Verlauf: Sie zeigt ihre Mails aus dieser Tabelle.
create function public.mail_ergebnis(p_mail_id uuid, p_gesendet boolean, p_fehler text default null)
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
              'An ' || v_m.an || ' · ' || v_m.betreff || E'\n\n'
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
