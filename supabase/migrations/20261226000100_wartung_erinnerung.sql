-- Erinnerung an die fällige Wartung, per E-Mail an den Kunden.
--
-- Bisher legt die Regel „Wartung ankündigen“ dem Büro einen Vorschlag vor, und
-- das Büro schreibt dem Kunden. Jetzt kann Polier das selbst tun: Die Regel
-- bekommt einen dritten Stand, „automatisch“.
--   wartung_erinnerung  Mail an den Kunden, dass die Wartung ansteht
--
-- Was gilt:
--   - Eingeschaltet wird je Betrieb, an der Regel. Einzelne Verträge lassen
--     sich ausnehmen (wartungsvertraege.erinnerung_per_mail).
--   - Die Mail geht hinaus, sobald die Fälligkeit im Abstand der Regel liegt,
--     und nicht mehr nach der Fälligkeit. Verschickt wird zwischen 8 und 18 Uhr.
--   - Der Text ist fest. Vom Vertrag stehen die Bezeichnung und das Datum der
--     Fälligkeit darin, nicht die Notiz. Bietet der Betrieb Wartungstermine
--     online an, steht der Link zur Buchungsseite dabei.
--   - Je Vertrag und Fälligkeit gibt es einen Versuch. Was nicht hinausgeht
--     (keine Adresse, Vertrag ausgenommen, Grenze erreicht, Versand
--     gescheitert), liegt am Tag danach wie bisher unter „Freigaben“.
--   - Nichts geht hinaus, wenn der Termin schon in der Plantafel steht, eine
--     Wiedervorlage zum Vertrag offen ist oder das Büro den Vorschlag schon
--     entschieden hat.
--   - Es gelten die Tagesgrenzen der Mails an Kunden, je Betrieb und je Adresse.
--   - Vor dem Versand prüft der Lauf noch einmal: Vertrag, Fälligkeit, Regel
--     und Adresse müssen noch stimmen.
--
-- Dazu, für beide Stände der Regel: Steht für die Wartung ein Termin in der
-- Plantafel, legt Polier die Ankündigung nicht mehr vor.

alter table public.regeln drop constraint regeln_modus_check;
alter table public.regeln
  -- Von selbst schreibt Polier nur dort, wo der Text fest ist.
  add constraint regeln_modus_check check (modus in ('aus', 'vorschlag') or (modus = 'automatisch' and art = 'wartung_ankuendigen'));

alter table public.wartungsvertraege
  add column erinnerung_per_mail boolean not null default true;

alter table public.mails drop constraint mails_anlass_check;
alter table public.mails drop constraint mails_automatisch_anlass;
alter table public.mails
  add column wartungsvertrag_id uuid,
  -- Die Fälligkeit, an die die Mail erinnert.
  add column stichtag date,
  add constraint mails_anlass_check check (anlass in (
    'anfrage', 'angebot', 'rechnung', 'mahnung', 'wartung', 'bewertung', 'bericht', 'projekt', 'bestellung',
    'termin_bestaetigung', 'termin_erinnerung', 'termin_absage', 'termin_plan_erinnerung',
    'buero_buchung', 'buero_absage', 'wartung_erinnerung')),
  -- Diese Anlässe gibt es nur an Mails, die Polier von selbst verschickt, und umgekehrt.
  add constraint mails_automatisch_anlass check (automatisch = (coalesce(anlass, '') ~ '^((termin|buero)_|wartung_erinnerung$)')),
  add constraint mails_wartung_ganz check (wartungsvertrag_id is null or stichtag is not null),
  -- Wird der Vertrag gelöscht, bleibt die Mail im Postausgang stehen.
  add constraint mails_wartung_fk foreign key (wartungsvertrag_id, betrieb_id) references public.wartungsvertraege (id, betrieb_id) on delete set null (wartungsvertrag_id);

-- Je Vertrag und Fälligkeit ein Versuch, auch wenn er entfällt oder scheitert:
-- Dann liegt die Ankündigung beim Büro.
create unique index mails_wartung_einmal_idx on public.mails (wartungsvertrag_id, anlass, stichtag)
  where wartungsvertrag_id is not null;

-- ---------------------------------------------------------------------------
-- Wem, wann und ob
-- ---------------------------------------------------------------------------

-- Die Adresse des Kunden, klein geschrieben. Null, wenn es keine gibt oder ein
-- Mailserver sie nicht annähme.
create function intern.wartung_adresse(p_kunde_id uuid)
returns text
language sql stable set search_path = ''
as $$
  select x.adresse
  from (select lower(trim(k.email)) as adresse from public.kunden k where k.id = p_kunde_id) x
  where intern.mail_adresse_gueltig(x.adresse)
$$;

-- Ob für die Wartung ein Termin in der Plantafel steht: einer, der noch kommt,
-- oder einer aus den letzten 14 Tagen, zu dem die Wartung noch nicht
-- eingetragen ist. So weit blickt auch die Wartungsliste zurück.
create function intern.wartung_termin_steht(p_vertrag_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.termine t
    where t.wartungsvertrag_id = p_vertrag_id and t.ende >= now() - interval '14 days'
      and not exists (select 1 from public.wartungen x where x.termin_id = t.id))
$$;

-- Ob Polier zu diesem Vertrag und seiner Fälligkeit von selbst schreiben soll.
-- Adresse, Uhrzeit und Tagesgrenzen prüft, wer vormerkt.
create function intern.wartung_erinnerung_an(p_vertrag public.wartungsvertraege, p_heute date)
returns boolean
language sql stable set search_path = ''
as $$
  select p_vertrag.aktiv and p_vertrag.erinnerung_per_mail
    and p_vertrag.naechste_faelligkeit >= p_heute
    and (p_vertrag.ende is null or p_vertrag.ende >= p_vertrag.naechste_faelligkeit)
    and exists (
      select 1 from public.regeln r
      where r.betrieb_id = p_vertrag.betrieb_id and r.art = 'wartung_ankuendigen' and r.modus = 'automatisch'
        and p_vertrag.naechste_faelligkeit - r.tage <= p_heute)
    and intern.automatik_fuer(p_vertrag.betrieb_id)
    -- Wozu eine Wiedervorlage offen ist, darum kümmert sich schon jemand.
    and not exists (select 1 from public.aufgaben a where a.wartungsvertrag_id = p_vertrag.id and a.erledigt_am is null)
    -- Was das Büro schon entschieden hat, bleibt entschieden.
    and not exists (
      select 1 from public.regel_entscheidungen e
      where e.betrieb_id = p_vertrag.betrieb_id and e.art = 'wartung_ankuendigen'
        and e.bezug_id = p_vertrag.id and e.stichtag = p_vertrag.naechste_faelligkeit)
    and not intern.wartung_termin_steht(p_vertrag.id)
$$;

-- ---------------------------------------------------------------------------
-- Der Text
-- ---------------------------------------------------------------------------

-- Legt die Erinnerung in den Postausgang. Gibt null zurück, wenn keine
-- hinausgehen soll. p_jetzt gibt es für die Tests; der Zeitplan lässt es weg.
create function intern.wartung_mail_vormerken(p_vertrag public.wartungsvertraege, p_jetzt timestamptz default now())
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_heute date := (p_jetzt at time zone 'Europe/Berlin')::date;
  v_stichtag date := p_vertrag.naechste_faelligkeit;
  v_an text := intern.wartung_adresse(p_vertrag.kunde_id);
  -- Einen Tag darf der Versand hängen, aber nicht über die Fälligkeit hinaus.
  v_verfall timestamptz := least(now() + interval '24 hours', (v_stichtag + 1)::timestamp at time zone 'Europe/Berlin');
  v_betrieb public.betriebe;
  v_name text;
  v_telefon text;
  v_was text;
  v_slug text;
  v_weg text;
  v_id uuid;
begin
  if v_an is null or v_verfall <= now() or not coalesce(intern.wartung_erinnerung_an(p_vertrag, v_heute), false) then
    return null;
  end if;

  -- Dieselbe Sperre wie bei den anderen Mails an Kunden; gleichzeitige Aufrufe stellen sich an.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail-automatik:' || p_vertrag.betrieb_id::text, 0));
  if not intern.kundenmail_frei(p_vertrag.betrieb_id, v_an) then
    return null;
  end if;

  select * into v_betrieb from public.betriebe where id = p_vertrag.betrieb_id;
  v_name := trim(regexp_replace(left(v_betrieb.name, 200), '[[:cntrl:]]+', ' ', 'g'));
  v_telefon := nullif(trim(regexp_replace(left(coalesce(v_betrieb.telefon, ''), 40), '[[:cntrl:]]+', ' ', 'g')), '');
  v_was := trim(regexp_replace(left(p_vertrag.bezeichnung, 120), '[[:cntrl:]]+', ' ', 'g'));
  -- Der Link zur Buchungsseite steht nur dabei, wenn sich dort eine Wartung buchen lässt.
  select s.slug into v_slug
    from public.buchungsseiten s
    where s.betrieb_id = p_vertrag.betrieb_id and s.aktiv
      and exists (select 1 from public.terminarten a where a.betrieb_id = s.betrieb_id and a.aktiv and a.art = 'wartung');
  v_weg := case when v_slug is not null
      then E'Einen Termin können Sie gleich online buchen:\n' || intern.einstellung('app_url') || '/termin/' || v_slug
        || E'\n\nOder antworten Sie einfach auf diese E-Mail'
      else 'Für einen Termin antworten Sie einfach auf diese E-Mail'
    end || coalesce(' oder rufen Sie an: ' || v_telefon, '') || '.';

  insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an,
                            kunde_id, automatisch, verfaellt_am, wartungsvertrag_id, stichtag)
  values (p_vertrag.betrieb_id, 'wartung_erinnerung', v_an,
          'Ihre Wartung ist am ' || to_char(v_stichtag, 'DD.MM.YYYY') || ' fällig',
          E'Guten Tag,\n\nbei Ihnen steht die nächste Wartung durch ' || v_name || E' an:\n\n' || v_was
            || E'\nfällig am ' || intern.tag_zeile((v_stichtag + time '12:00') at time zone 'Europe/Berlin')
            || E'\n\n' || v_weg
            || E'\n\nFreundliche Grüße\n' || v_name
            || E'\n\nSie erhalten diese E-Mail, weil Sie mit ' || v_name || ' eine regelmäßige Wartung vereinbart haben.',
          v_name, trim(v_betrieb.email),
          p_vertrag.kunde_id, true, v_verfall, p_vertrag.id, v_stichtag)
  on conflict (wartungsvertrag_id, anlass, stichtag) where wartungsvertrag_id is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Der Zeitplan
-- ---------------------------------------------------------------------------

-- Erinnerungen für Wartungen, deren Fälligkeit in den Abstand der Regel
-- gerückt ist. Wer die Regel erst danach auf „automatisch“ stellt, schickt
-- sie für alles los, was noch nicht fällig war. Je Lauf kommen höchstens 25
-- Verträge je Betrieb dran, und nur solche, für die gerade eine Mail
-- hinausgehen dürfte.
create function intern.wartung_erinnerungen_vormerken(p_jetzt timestamptz default now())
returns int
language plpgsql set search_path = ''
as $$
declare
  v_heute date := (p_jetzt at time zone 'Europe/Berlin')::date;
  v_w public.wartungsvertraege;
  v_zahl int := 0;
begin
  -- Nur tagsüber: Eine Fälligkeit hat keine Uhrzeit, und um Mitternacht soll
  -- niemand Post vom Handwerker bekommen.
  if not intern.automatik_eingerichtet()
     or extract(hour from p_jetzt at time zone 'Europe/Berlin') not between 8 and 17 then
    return 0;
  end if;
  for v_w in
    with im_fenster as materialized (
      select w as vertrag
      from public.regeln r
      join public.wartungsvertraege w on w.betrieb_id = r.betrieb_id
      where r.art = 'wartung_ankuendigen' and r.modus = 'automatisch'
        and w.aktiv and w.erinnerung_per_mail
        and w.naechste_faelligkeit >= v_heute
        and w.naechste_faelligkeit <= v_heute + r.tage
        and not exists (
          select 1 from public.mails m
          where m.wartungsvertrag_id = w.id and m.anlass = 'wartung_erinnerung' and m.stichtag = w.naechste_faelligkeit)
    ), dran as (
      select f.vertrag,
             row_number() over (partition by (f.vertrag).betrieb_id order by (f.vertrag).naechste_faelligkeit, (f.vertrag).id) as rang
      from im_fenster f
      where intern.wartung_erinnerung_an(f.vertrag, v_heute)
        and intern.wartung_adresse((f.vertrag).kunde_id) is not null
        and intern.kundenmail_frei((f.vertrag).betrieb_id, intern.wartung_adresse((f.vertrag).kunde_id))
    )
    select (d.vertrag).* from dran d where d.rang <= 25 order by (d.vertrag).naechste_faelligkeit
  loop
    if intern.wartung_mail_vormerken(v_w, p_jetzt) is not null then
      v_zahl := v_zahl + 1;
    end if;
  end loop;
  return v_zahl;
end $$;

create or replace function intern.automatik_lauf()
returns void
language plpgsql set search_path = ''
as $$
begin
  perform intern.termin_erinnerungen_vormerken();
  perform intern.plan_erinnerungen_vormerken();
  perform intern.wartung_erinnerungen_vormerken();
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

-- ---------------------------------------------------------------------------
-- Versand: Die Erinnerung an die Wartung geht nur hinaus, wenn der Vertrag
-- noch läuft, die Fälligkeit noch dieselbe ist, die Regel noch auf
-- „automatisch“ steht und der Kunde noch dieselbe Adresse hat.
-- ---------------------------------------------------------------------------
create or replace function public.mail_lauf_abholen(p_lauf text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_lauf intern.mail_laeufe;
  v_m public.mails;
  v_b public.buchungen;
  v_t public.termine;
  v_w public.wartungsvertraege;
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

    if v_m.anlass = 'wartung_erinnerung' then
      select * into v_w from public.wartungsvertraege where id = v_m.wartungsvertrag_id;
      v_stimmt := coalesce(
        v_w.naechste_faelligkeit = v_m.stichtag
        and intern.wartung_erinnerung_an(v_w, (now() at time zone 'Europe/Berlin')::date)
        and intern.wartung_adresse(v_w.kunde_id) = v_m.an,
        false);
    elsif v_m.anlass like 'termin\_plan\_%' then
      select * into v_t from public.termine where id = v_m.termin_id;
      v_stimmt := coalesce(
        v_t.beginn = v_m.termin_beginn and intern.plan_erinnerung_an(v_t) and intern.plan_adresse(v_t) = v_m.an,
        false);
    elsif v_m.anlass like 'buero\_%' then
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

-- ---------------------------------------------------------------------------
-- Freigaben: Was Polier von selbst angekündigt hat, liegt nicht mehr vor.
-- Dazu für beide Stände der Regel: nichts, wenn der Termin schon steht.
-- ---------------------------------------------------------------------------
create or replace function public.freigaben_offen()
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
    select g.art, g.tage, g.modus
    from public.regeln g
    where g.betrieb_id = (select public.aktueller_betrieb_id()) and g.modus in ('vorschlag', 'automatisch') and (select public.ist_buero())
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
    -- Schreibt Polier von selbst, liegt der Vorschlag einen Tag später vor:
    -- für alles, wozu bis dahin keine Mail hinausging.
    select r.art, w.id, w.naechste_faelligkeit,
           w.naechste_faelligkeit - r.tage + case when r.modus = 'automatisch' then 1 else 0 end, w.kunde_id, null,
           null, w.bezeichnung, null, w.naechste_faelligkeit
    from r
    join public.wartungsvertraege w on r.art = 'wartung_ankuendigen'
    where w.aktiv and (w.ende is null or w.ende >= current_date)
      and not exists (select 1 from public.aufgaben a where a.wartungsvertrag_id = w.id and a.erledigt_am is null)
      -- Steht der Termin schon in der Plantafel, ist nichts mehr anzukündigen.
      and not exists (
        select 1 from public.termine t
        where t.wartungsvertrag_id = w.id and t.ende >= now() - interval '14 days'
          and not exists (select 1 from public.wartungen x where x.termin_id = t.id))
      -- Was Polier von selbst angekündigt hat oder gerade verschickt.
      and not exists (
        select 1 from public.mails m
        where m.wartungsvertrag_id = w.id and m.anlass = 'wartung_erinnerung' and m.stichtag = w.naechste_faelligkeit
          and m.status in ('wartet', 'in_arbeit', 'gesendet'))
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
