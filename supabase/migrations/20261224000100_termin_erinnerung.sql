-- Erinnerung an Kunden für Termine aus der Plantafel.
--
-- Bisher erinnert Polier nur an Termine, die der Kunde selbst online gebucht
-- hat. Jetzt geht das auch für Termine, die das Büro in die Plantafel legt:
-- Am Termin steht, ob und wie lange vorher der Kunde eine Mail bekommt.
--   termin_plan_erinnerung  Erinnerung an einen Termin der Plantafel
--
-- Was gilt:
--   - Eingeschaltet wird je Termin, vom Büro. Ohne Eintrag geht nichts hinaus.
--   - Der Text ist fest. Titel, Ort und Notiz des Termins stehen nicht darin:
--     Sie sind für die Kollegen geschrieben, nicht für den Kunden.
--   - Empfänger ist der Kunde des Auftrags, sonst der Kunde des Termins, sonst
--     der Kontakt der Anfrage.
--   - Es gelten die Tagesgrenzen der Mails an Kunden, je Betrieb und je Adresse.
--   - Vor dem Versand prüft der Lauf noch einmal: Termin, Zeit, Schalter und
--     Adresse müssen noch stimmen.
--   - Online gebuchte Termine bleiben bei der Erinnerung der Buchungsseite.
--
-- Dazu: Der Zeitplan nimmt je Lauf von jedem Betrieb höchstens 25 Erinnerungen
-- und nur solche, die auch hinausgehen können. So hält kein Betrieb, der an
-- seiner Grenze steht, die Erinnerungen der anderen auf.

alter table public.termine
  add column erinnerung_stunden int,
  add constraint termine_erinnerung_stunden check (erinnerung_stunden in (24, 48, 72)),
  -- Wer fehlt, hat keinen Kunden, den man erinnern könnte.
  add constraint termine_erinnerung_art check (erinnerung_stunden is null or art not in ('abwesenheit', 'urlaub', 'krankheit'));
create index termine_erinnerung_idx on public.termine (beginn) where erinnerung_stunden is not null;

alter table public.mails drop constraint mails_anlass_check;
alter table public.mails drop constraint mails_buchung_ganz;
alter table public.mails
  add column termin_id uuid,
  add constraint mails_anlass_check check (anlass in (
    'anfrage', 'angebot', 'rechnung', 'mahnung', 'wartung', 'bewertung', 'bericht', 'projekt', 'bestellung',
    'termin_bestaetigung', 'termin_erinnerung', 'termin_absage', 'termin_plan_erinnerung',
    'buero_buchung', 'buero_absage')),
  -- Eine Mail zu einer Buchung oder einem Termin nennt dessen Beginn. Wird der
  -- Termin gelöscht, bleibt die Mail mit ihrem Beginn im Postausgang stehen.
  add constraint mails_termin_ganz check (
    (buchung_id is null or termin_beginn is not null)
    and (termin_id is null or termin_beginn is not null)
    and (buchung_id is null or termin_id is null)),
  add constraint mails_termin_fk foreign key (termin_id, betrieb_id) references public.termine (id, betrieb_id) on delete set null (termin_id);

-- Je Termin und Terminzeit höchstens eine Erinnerung. Eine entfallene zählt
-- nicht: Wer die Erinnerung aus- und wieder einschaltet oder die Adresse des
-- Kunden berichtigt, bekommt eine neue.
create unique index mails_termin_einmal_idx on public.mails (termin_id, anlass, termin_beginn)
  where termin_id is not null and status <> 'verfallen';

-- ---------------------------------------------------------------------------
-- Wem, wann und ob
-- ---------------------------------------------------------------------------

-- An wen die Erinnerung geht: die erste Adresse, die es gibt. Mit dem Kunden,
-- zu dem sie gehört, damit die Mail in seinem Verlauf landet.
create function intern.plan_empfaenger(p_termin public.termine, out adresse text, out kunde_id uuid)
language sql stable set search_path = ''
as $$
  select q.adresse, q.kunde_id
  from (
    select 1 as rang, k.email as adresse, k.id as kunde_id
      from public.auftraege a join public.kunden k on k.id = a.kunde_id
      where a.id = p_termin.auftrag_id
    union all
    select 2, k.email, k.id
      from public.kunden k
      where k.id = p_termin.kunde_id
    union all
    select 3, k.email, k.id
      from public.anfragen f join public.kunden k on k.id = f.kunde_id
      where f.id = p_termin.anfrage_id
    union all
    select 4, f.kontakt_email, null::uuid
      from public.anfragen f
      where f.id = p_termin.anfrage_id
  ) q
  where trim(coalesce(q.adresse, '')) <> ''
  order by q.rang
  limit 1
$$;

-- Die Adresse, klein geschrieben, damit die Tagesgrenze je Adresse nicht an
-- der Schreibweise hängt. Null, wenn es keine gibt oder ein Mailserver sie
-- nicht annähme.
create function intern.plan_adresse(p_termin public.termine)
returns text
language sql stable set search_path = ''
as $$
  select x.adresse
  from (select lower(trim((intern.plan_empfaenger(p_termin)).adresse)) as adresse) x
  where intern.mail_adresse_gueltig(x.adresse)
$$;

-- Der Zeitpunkt, von dem aus gerechnet wird: der Beginn. Ein ganztägiger
-- Termin beginnt um Mitternacht; dort zählt 8 Uhr am ersten Tag, sonst käme
-- die Erinnerung mitten in der Nacht.
create function intern.plan_bezug(p_termin public.termine)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case when p_termin.ganztaegig
    then ((p_termin.beginn at time zone 'Europe/Berlin')::date + time '08:00') at time zone 'Europe/Berlin'
    else p_termin.beginn
  end
$$;

-- Ob zu diesem Termin eine Erinnerung hinausgehen soll.
create function intern.plan_erinnerung_an(p_termin public.termine)
returns boolean
language sql stable set search_path = ''
as $$
  select p_termin.erinnerung_stunden is not null
    and p_termin.art not in ('abwesenheit', 'urlaub', 'krankheit')
    and intern.automatik_fuer(p_termin.betrieb_id)
    -- Wer online gebucht hat, wird über die Buchungsseite erinnert, nicht doppelt.
    and not exists (select 1 from public.buchungen u where u.termin_id = p_termin.id)
$$;

-- Ob ein Betrieb dieser Adresse heute noch von selbst schreiben kann: je
-- Betrieb die Tagesgrenze, je Adresse sechs Mails, egal von wie vielen
-- Betrieben. Dieselben Grenzen wie in intern.termin_mail_vormerken.
create function intern.kundenmail_frei(p_betrieb_id uuid, p_an text)
returns boolean
language sql stable set search_path = ''
as $$
  select (select count(*) from public.mails m
            where m.betrieb_id = p_betrieb_id and m.automatisch and m.anlass like 'termin\_%'
              and m.erstellt_am > now() - interval '24 hours') < intern.mail_grenze_automatisch(p_betrieb_id)
     and (select count(*) from public.mails m
            where m.an = p_an and m.automatisch and m.anlass like 'termin\_%'
              and m.erstellt_am > now() - interval '24 hours') < 6
$$;

-- ---------------------------------------------------------------------------
-- Der Text
-- ---------------------------------------------------------------------------

create function intern.tag_zeile(p_zeit timestamptz)
returns text
language sql stable set search_path = ''
as $$
  select (array['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'])
           [extract(isodow from p_zeit at time zone 'Europe/Berlin')::int]
    || ', ' || to_char(p_zeit at time zone 'Europe/Berlin', 'DD.MM.YYYY')
$$;

-- Wann der Termin ist, in einer Zeile: mit Uhrzeit, ganztägig oder über
-- mehrere Tage.
create function intern.plan_zeile(p_termin public.termine)
returns text
language sql stable set search_path = ''
as $$
  select case
    when p_termin.ganztaegig and z.ein_tag then intern.tag_zeile(p_termin.beginn)
    when p_termin.ganztaegig then intern.tag_zeile(p_termin.beginn) || ' bis ' || intern.tag_zeile(p_termin.ende)
    when p_termin.ende = p_termin.beginn then intern.tag_zeile(p_termin.beginn) || ', ' || z.von || ' Uhr'
    when z.ein_tag then intern.termin_zeile(p_termin.beginn, p_termin.ende)
    else intern.tag_zeile(p_termin.beginn) || ', ' || z.von || ' Uhr bis ' || intern.tag_zeile(p_termin.ende) || ', ' || z.bis || ' Uhr'
  end
  from (select
          (p_termin.beginn at time zone 'Europe/Berlin')::date = (p_termin.ende at time zone 'Europe/Berlin')::date as ein_tag,
          to_char(p_termin.beginn at time zone 'Europe/Berlin', 'HH24:MI') as von,
          to_char(p_termin.ende at time zone 'Europe/Berlin', 'HH24:MI') as bis) z
$$;

-- Legt die Erinnerung in den Postausgang. Gibt null zurück, wenn keine
-- hinausgehen soll.
create function intern.plan_mail_vormerken(p_termin public.termine)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_an text := intern.plan_adresse(p_termin);
  v_verfall timestamptz := intern.plan_bezug(p_termin) - interval '30 minutes';
  v_betrieb public.betriebe;
  v_name text;
  v_telefon text;
  -- Was für ein Termin es ist, sagt die Art. Den Titel hat das Büro für sich geschrieben.
  v_was text := case p_termin.art when 'besichtigung' then E'Besichtigung\n' when 'wartung' then E'Wartung\n' else '' end;
  v_id uuid;
begin
  if v_an is null or v_verfall <= now() or not intern.plan_erinnerung_an(p_termin) then
    return null;
  end if;

  -- Dieselbe Sperre wie bei den anderen Mails an Kunden; gleichzeitige Aufrufe stellen sich an.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mail-automatik:' || p_termin.betrieb_id::text, 0));
  if not intern.kundenmail_frei(p_termin.betrieb_id, v_an) then
    return null;
  end if;

  select * into v_betrieb from public.betriebe where id = p_termin.betrieb_id;
  v_name := trim(regexp_replace(left(v_betrieb.name, 200), '[[:cntrl:]]+', ' ', 'g'));
  v_telefon := nullif(trim(regexp_replace(left(coalesce(v_betrieb.telefon, ''), 40), '[[:cntrl:]]+', ' ', 'g')), '');

  insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an,
                            kunde_id, auftrag_id, anfrage_id, automatisch, verfaellt_am, termin_id, termin_beginn)
  values (p_termin.betrieb_id, 'termin_plan_erinnerung', v_an,
          'Erinnerung: Ihr Termin am ' || to_char(p_termin.beginn at time zone 'Europe/Berlin', 'DD.MM.YYYY')
            || case when p_termin.ganztaegig then ''
                 else ' um ' || to_char(p_termin.beginn at time zone 'Europe/Berlin', 'HH24:MI') || ' Uhr' end,
          E'Guten Tag,\n\nwir erinnern Sie an Ihren Termin mit ' || v_name || E':\n\n' || v_was || intern.plan_zeile(p_termin)
            || E'\n\nPasst der Termin nicht? Antworten Sie einfach auf diese E-Mail'
            || coalesce(' oder rufen Sie an: ' || v_telefon, '') || '.'
            || E'\n\nFreundliche Grüße\n' || v_name,
          v_name, trim(v_betrieb.email),
          (intern.plan_empfaenger(p_termin)).kunde_id, p_termin.auftrag_id, p_termin.anfrage_id,
          true, v_verfall, p_termin.id, p_termin.beginn)
  on conflict (termin_id, anlass, termin_beginn) where termin_id is not null and status <> 'verfallen' do nothing
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Der Zeitplan
-- ---------------------------------------------------------------------------

-- Erinnerungen für Termine der Plantafel, die in ihr Fenster gerückt sind.
-- Wer die Erinnerung erst im Fenster einschaltet, schickt sie gleich los.
create function intern.plan_erinnerungen_vormerken()
returns int
language plpgsql set search_path = ''
as $$
declare
  v_t public.termine;
  v_zahl int := 0;
begin
  if not intern.automatik_eingerichtet() then
    return 0;
  end if;
  for v_t in
    with im_fenster as materialized (
      select t as termin
      from public.termine t
      where t.erinnerung_stunden is not null
        -- grob über den Index, genau über den Bezug
        and t.beginn > now() - interval '8 hours'
        and t.beginn <= now() + interval '72 hours'
        and intern.plan_bezug(t) > now() + interval '1 hour'
        and intern.plan_bezug(t) <= now() + make_interval(hours => t.erinnerung_stunden)
        and not exists (
          select 1 from public.mails m
          where m.termin_id = t.id and m.anlass = 'termin_plan_erinnerung' and m.termin_beginn = t.beginn
            and m.status <> 'verfallen')
    ), dran as (
      select f.termin,
             row_number() over (partition by (f.termin).betrieb_id order by (f.termin).beginn, (f.termin).id) as rang
      from im_fenster f
      where intern.plan_erinnerung_an(f.termin)
        and intern.plan_adresse(f.termin) is not null
        and intern.kundenmail_frei((f.termin).betrieb_id, intern.plan_adresse(f.termin))
    )
    select (d.termin).* from dran d where d.rang <= 25 order by (d.termin).beginn
  loop
    if intern.plan_mail_vormerken(v_t) is not null then
      v_zahl := v_zahl + 1;
    end if;
  end loop;
  return v_zahl;
end $$;

-- Erinnerungen zu Online-Buchungen: wie bisher, nur mit derselben Verteilung.
-- Bisher nahm ein Lauf die 200 nächsten Termine, gleich von wem; ein Betrieb
-- an seiner Tagesgrenze konnte damit alle Plätze belegen.
create or replace function intern.termin_erinnerungen_vormerken()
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
    with im_fenster as materialized (
      select u as buchung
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
    ), dran as (
      select f.buchung,
             row_number() over (partition by (f.buchung).betrieb_id order by (f.buchung).beginn, (f.buchung).id) as rang
      from im_fenster f
      where intern.termin_mails_an((f.buchung).betrieb_id)
        and intern.mail_adresse_gueltig((f.buchung).email)
        and intern.kundenmail_frei((f.buchung).betrieb_id, (f.buchung).email)
    )
    select (d.buchung).* from dran d where d.rang <= 25 order by (d.buchung).beginn
  loop
    if intern.termin_mail_vormerken(v_b, 'termin_erinnerung') is not null then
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

-- Die Schalter der Buchungsseite räumen nur weg, was zu einer Buchung gehört.
-- Erinnerungen der Plantafel hängen am Termin, nicht an der Buchungsseite.
create or replace function intern.buchungsseite_mails_aus()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.mails set status = 'verfallen'
    where betrieb_id = new.betrieb_id and automatisch and status = 'wartet' and buchung_id is not null
      and ((old.mails_an and not new.mails_an and anlass like 'termin\_%')
        or (old.buero_mails_an and not new.buero_mails_an and anlass like 'buero\_%'));
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Versand: Der Lauf prüft jede Mail gegen das, woran sie hängt. Eine
-- Erinnerung der Plantafel geht nur hinaus, wenn es den Termin noch gibt, er
-- noch zur selben Zeit beginnt, die Erinnerung noch eingeschaltet ist und der
-- Kunde noch dieselbe Adresse hat.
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

    if v_m.anlass like 'termin\_plan\_%' then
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

call intern.rechte_haerten();
