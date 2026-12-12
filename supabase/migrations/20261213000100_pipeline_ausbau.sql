-- Pipeline-Ausbau
--
-- 1. Wahrscheinlichkeit je Anfrage. Leer heißt: der Richtwert der Stufe gilt
--    (den rechnet die Anwendung, nicht die Datenbank).
-- 2. Jedes Angebot hat einen Platz in der Pipeline: Wird ein Angebot ohne
--    Anfrage versendet oder angenommen, legt die Datenbank die Anfrage dazu
--    an. Beim Anlegen eines Entwurfs passiert das noch nicht – sonst stünden
--    verworfene Entwürfe und Kopien als Karteileichen im Brett.
-- 3. Der Wert der Anfrage folgt dem Angebot: Beim Versand und bei der Annahme
--    ersetzt die Netto-Summe des Angebots die Schätzung.
--
-- 4. Nachrichten-Vorlagen kennen den Anlass „Anfrage“.
--
-- Nachträge gehören zu einem laufenden Auftrag und bleiben außen vor.

alter table public.anfragen
  add column wahrscheinlichkeit smallint
  constraint anfragen_wahrscheinlichkeit_check check (wahrscheinlichkeit between 0 and 100);

comment on column public.anfragen.wahrscheinlichkeit is
  'Eigene Einschätzung in Prozent. Leer: Richtwert der Stufe.';

-- Legt die Anfrage zu einem Angebot an und verknüpft beide. Gibt die Kennung
-- der Anfrage zurück; bei Nachträgen und bereits verknüpften Angeboten
-- passiert nichts.
create function intern.anfrage_zum_angebot(p_angebot public.angebote, p_status public.anfrage_status)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_anfrage uuid;
  v_bestand boolean;
begin
  if p_angebot.anfrage_id is not null or p_angebot.typ <> 'angebot' then
    return p_angebot.anfrage_id;
  end if;

  v_bestand := exists (
    select 1 from public.auftraege
    where kunde_id = p_angebot.kunde_id and betrieb_id = p_angebot.betrieb_id
  );

  insert into public.anfragen (betrieb_id, kunde_id, objekt_id, titel, status, quelle, wert_cents, zustaendig_id)
  values (
    p_angebot.betrieb_id, p_angebot.kunde_id, p_angebot.objekt_id, p_angebot.titel, p_status,
    case when v_bestand then 'bestandskunde' else 'sonstiges' end::public.anfrage_quelle,
    greatest(p_angebot.netto_cents, 0),
    coalesce(public.aktueller_mitarbeiter_id(), p_angebot.erstellt_von)
  )
  returning id into v_anfrage;

  update public.angebote set anfrage_id = v_anfrage where id = p_angebot.id;
  return v_anfrage;
end $$;

create or replace function public.angebot_versenden(p_angebot_id uuid, p_nachfassen_in_tagen int default 5)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.angebote;
  v_token text;
  v_anfrage uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id for update;
  perform intern.buero_pruefen(v_a.betrieb_id);
  if v_a.status not in ('entwurf', 'versendet') then
    raise exception 'Dieses Angebot ist bereits entschieden.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.angebot_positionen where angebot_id = p_angebot_id and art = 'position') then
    raise exception 'Das Angebot hat keine Positionen.' using errcode = 'P0001';
  end if;

  select token into v_token from public.portal_links
    where angebot_id = p_angebot_id and widerrufen_am is null and gueltig_bis > now()
    order by erstellt_am desc limit 1;
  if v_token is null then
    v_token := intern.portal_token();
    insert into public.portal_links (betrieb_id, token, angebot_id, gueltig_bis, erstellt_von)
    values (v_a.betrieb_id, v_token, p_angebot_id,
            greatest(now() + interval '30 days', (coalesce(v_a.gueltig_bis, current_date) + 14)::timestamptz),
            public.aktueller_mitarbeiter_id());
  end if;

  if v_a.status = 'entwurf' then
    v_anfrage := v_a.anfrage_id;
    if v_anfrage is null then
      v_anfrage := intern.anfrage_zum_angebot(v_a, 'angebot');
    elsif v_a.typ = 'angebot' then
      update public.anfragen set
        status = case when status in ('anfrage', 'besichtigung') then 'angebot'::public.anfrage_status else status end,
        wert_cents = case when status in ('gewonnen', 'verloren') then wert_cents else greatest(v_a.netto_cents, 0) end
      where id = v_anfrage;
    end if;

    update public.angebote set status = 'versendet', versendet_am = now() where id = p_angebot_id;
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id, erstellt_von)
    values (v_a.betrieb_id, 'system', 'Angebot ' || v_a.nummer || ' versendet', v_a.kunde_id, v_anfrage, p_angebot_id,
            public.aktueller_mitarbeiter_id());
    if coalesce(p_nachfassen_in_tagen, 0) > 0 then
      insert into public.aufgaben (betrieb_id, art, titel, faellig_am, zugewiesen_an, kunde_id, anfrage_id, angebot_id)
      values (v_a.betrieb_id, 'nachfassen', 'Nachfassen: Angebot ' || v_a.nummer || ' · ' || v_a.titel,
              current_date + p_nachfassen_in_tagen, public.aktueller_mitarbeiter_id(),
              v_a.kunde_id, v_anfrage, p_angebot_id);
    end if;
  end if;
  return v_token;
end $$;

create or replace function intern.angebot_annehmen(p_angebot_id uuid, p_name text, p_bild text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_a public.angebote;
  v_auftrag uuid;
  v_anfrage uuid;
begin
  select * into v_a from public.angebote where id = p_angebot_id for update;
  if not found then
    raise exception 'Angebot nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_a.status = 'angenommen' then
    return v_a.auftrag_id;
  end if;
  if v_a.archiviert_am is not null then
    raise exception 'Dieses Angebot liegt im Papierkorb.' using errcode = 'P0001';
  end if;
  if v_a.status not in ('entwurf', 'versendet') then
    raise exception 'Dieses Angebot kann nicht mehr angenommen werden.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.angebot_positionen where angebot_id = p_angebot_id and art = 'position' and not optional) then
    raise exception 'Das Angebot hat keine Positionen.' using errcode = 'P0001';
  end if;

  v_anfrage := v_a.anfrage_id;
  if v_anfrage is null then
    v_anfrage := intern.anfrage_zum_angebot(v_a, 'gewonnen');
  elsif v_a.typ = 'angebot' then
    update public.anfragen set status = 'gewonnen', wert_cents = greatest(v_a.netto_cents, 0)
    where id = v_anfrage;
  end if;

  v_auftrag := v_a.auftrag_id;
  if v_auftrag is null then
    insert into public.auftraege (betrieb_id, kunde_id, objekt_id, anfrage_id, titel)
    values (v_a.betrieb_id, v_a.kunde_id, v_a.objekt_id, v_anfrage, v_a.titel)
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

  return v_auftrag;
end $$;

-- Nachrichten-Vorlagen bekommen einen eigenen Anlass für die Anfrage: die
-- erste Rückmeldung an jemanden, der noch kein Angebot hat.
alter table public.textbausteine drop constraint textbausteine_beleg_check;
alter table public.textbausteine drop constraint textbausteine_wartung_check;
alter table public.textbausteine
  add constraint textbausteine_beleg_check check (beleg in ('alle', 'angebot', 'rechnung', 'wartung', 'anfrage')),
  add constraint textbausteine_anlass_check check (beleg not in ('wartung', 'anfrage') or art = 'nachricht');

call intern.rechte_haerten();
