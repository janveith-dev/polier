-- Projektseite für den Kunden: ein Link je Auftrag mit Stand, nächsten
-- Terminen, freigegebenen Protokollen und auf Wunsch den Unterlagen.
--
-- Die Seite liest nur über portal_ansicht mit Token. Was sie zeigt, legt das
-- Büro fest: Termine und Unterlagen je Auftrag, Protokolle einzeln.

-- ---------------------------------------------------------------------------
-- Kundenlink der Art Projekt
-- ---------------------------------------------------------------------------
alter table public.portal_links add column projekt boolean not null default false;
alter table public.portal_links add constraint portal_links_projekt_check check (not projekt or auftrag_id is not null);

create table public.projektseiten (
  auftrag_id uuid primary key,
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  hinweis text check (hinweis is null or length(hinweis) <= 2000),
  termine_zeigen boolean not null default true,
  -- Angebot und Rechnungen zeigen Preise und Bankdaten. Deshalb erst auf Wunsch.
  unterlagen_zeigen boolean not null default false,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade
);
create function intern.projektseite_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.hinweis := nullif(trim(new.hinweis), '');
  new.aktualisiert_am := now();
  return new;
end $$;
create trigger projektseiten_pflege before insert or update on public.projektseiten
  for each row execute function intern.projektseite_pflegen();
call intern.rls_standard('projektseiten', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Protokolle: Freigabe nur nach dem Abschluss und nur durch das Büro
-- ---------------------------------------------------------------------------
-- Bisher prüfte der Trigger die Freigabe nur an abgeschlossenen Protokollen.
-- Ein Entwurf ließ sich schon freigegeben anlegen, und ein wieder geöffnetes
-- Protokoll blieb freigegeben.
create or replace function intern.protokoll_pflegen()
returns trigger language plpgsql set search_path = ''
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    new.abgeschlossen_am := case when new.status = 'abgeschlossen' then now() else null end;
    -- Freigegeben wird ein Protokoll erst nach dem Abschluss, in einem eigenen Schritt.
    new.portal_sichtbar := false;
    return new;
  end if;

  if old.status = 'abgeschlossen' then
    if new.status = 'entwurf' then
      if v_api and not public.ist_buero() then
        raise exception 'Ein abgeschlossenes Protokoll öffnet nur das Büro wieder.' using errcode = '42501';
      end if;
      new.abgeschlossen_am := null;
      -- Wieder geöffnet: Der Kunde sieht es erst wieder, wenn das Büro es neu freigibt.
      new.portal_sichtbar := false;
    else
      if (new.titel, new.durchgefuehrt_am, new.felder, new.werte, new.mit_maengelliste,
          new.monteur_name, new.monteur_unterschrift, new.kunde_name, new.kunde_unterschrift,
          new.vorlage_id, new.auftrag_id, new.kunde_id, new.objekt_id)
         is distinct from
         (old.titel, old.durchgefuehrt_am, old.felder, old.werte, old.mit_maengelliste,
          old.monteur_name, old.monteur_unterschrift, old.kunde_name, old.kunde_unterschrift,
          old.vorlage_id, old.auftrag_id, old.kunde_id, old.objekt_id) then
        raise exception 'Das Protokoll ist abgeschlossen. Zum Ändern erst wieder öffnen.' using errcode = 'P0001';
      end if;
      if v_api and new.portal_sichtbar is distinct from old.portal_sichtbar and not public.ist_buero() then
        raise exception 'Die Freigabe fürs Kundenportal setzt das Büro.' using errcode = '42501';
      end if;
      new.abgeschlossen_am := old.abgeschlossen_am;
    end if;
  elsif new.status = 'abgeschlossen' then
    new.abgeschlossen_am := now();
    new.portal_sichtbar := false;
  else
    new.abgeschlossen_am := null;
    new.portal_sichtbar := false;
  end if;

  new.aktualisiert_am := now();
  return new;
end $$;

update public.protokolle set portal_sichtbar = false where portal_sichtbar and status <> 'abgeschlossen';

-- ---------------------------------------------------------------------------
-- Inhalt der Projektseite
-- ---------------------------------------------------------------------------
-- Angebot, Rechnungen und Abschlussbericht des Auftrags, soweit es dafür einen
-- gültigen Kundenlink gibt. Neue Links entstehen hier nicht.
create function intern.portal_projekt_unterlagen(p_auftrag_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'art', u.art, 'nummer', u.nummer, 'titel', u.titel, 'datum', u.datum, 'token', u.token)
    order by u.datum, u.nummer), '[]'::jsonb)
  from (
    (select distinct on (an.id) case an.typ when 'nachtrag' then 'nachtrag' else 'angebot' end as art,
            an.nummer, an.titel, an.datum, l.token
       from public.angebote an
       join public.portal_links l on l.angebot_id = an.id
      where an.auftrag_id = p_auftrag_id and an.archiviert_am is null and an.status in ('versendet', 'angenommen')
        and l.widerrufen_am is null and l.gueltig_bis > now()
      order by an.id, l.erstellt_am desc)
    union all
    (select distinct on (r.id) 'rechnung', r.nummer, r.titel, r.datum, l.token
       from public.rechnungen r
       join public.portal_links l on l.rechnung_id = r.id
      where r.auftrag_id = p_auftrag_id and r.festgeschrieben_am is not null
        and l.widerrufen_am is null and l.gueltig_bis > now()
      order by r.id, l.erstellt_am desc)
    union all
    (select 'bericht', a.nummer, null, b.aktualisiert_am::date, l.token
       from public.auftraege a
       join public.abschlussberichte b on b.auftrag_id = a.id
       join public.portal_links l on l.auftrag_id = a.id and not l.projekt
      where a.id = p_auftrag_id and l.widerrufen_am is null and l.gueltig_bis > now()
      order by l.erstellt_am desc
      limit 1)
  ) u
$$;

create function intern.portal_projekt(p_auftrag_id uuid, p_kontakt jsonb)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'art', 'projekt',
    'betrieb', p_kontakt,
    'kunde', jsonb_build_object('name', k.anzeigename),
    'auftrag', jsonb_build_object(
      'nummer', a.nummer, 'titel', a.titel, 'status', a.status,
      -- Geplante Tage sind eine Zusage. Die sieht der Kunde nur zusammen mit den Einsätzen.
      'beginn', case when ps.termine_zeigen then coalesce(
        (select min(t.beginn at time zone 'Europe/Berlin')::date from public.termine t
          where t.auftrag_id = a.id and t.art = 'einsatz'),
        a.start_geplant) end,
      'ende', case when ps.termine_zeigen and a.abgeschlossen_am is null then a.ende_geplant end,
      'abgeschlossen_am', a.abgeschlossen_am,
      'objekt', (select jsonb_build_object('bezeichnung', o.bezeichnung, 'strasse', o.strasse, 'plz', o.plz, 'ort', o.ort)
                   from public.objekte o where o.id = a.objekt_id)),
    'hinweis', ps.hinweis,
    -- Nur wann jemand kommt. Titel und Notiz eines Termins sind für den Betrieb geschrieben.
    -- null heißt: Der Betrieb zeigt diesen Abschnitt nicht.
    'termine', case when ps.termine_zeigen then coalesce((
        select jsonb_agg(jsonb_build_object('beginn', t.beginn, 'ende', t.ende, 'ganztaegig', t.ganztaegig) order by t.beginn)
        from (select t.beginn, t.ende, t.ganztaegig from public.termine t
               where t.auftrag_id = a.id and t.art = 'einsatz' and t.ende >= now()
               order by t.beginn limit 12) t), '[]'::jsonb)
      end,
    'protokolle', coalesce((
        select jsonb_agg(jsonb_build_object(
          'titel', p.titel, 'durchgefuehrt_am', p.durchgefuehrt_am, 'felder', p.felder, 'werte', p.werte,
          -- Ohne den Verweis auf den Mangel am Auftrag: Der ist für den Betrieb.
          'maengel', case when p.mit_maengelliste and jsonb_typeof(p.maengel) = 'array' then coalesce((
              select jsonb_agg(m.wert - 'mangel_id' order by m.platz)
              from jsonb_array_elements(p.maengel) with ordinality as m(wert, platz)
              where jsonb_typeof(m.wert) = 'object'), '[]'::jsonb)
            else '[]'::jsonb end,
          'mit_maengelliste', p.mit_maengelliste,
          'monteur_name', p.monteur_name, 'monteur_unterschrift', p.monteur_unterschrift,
          'kunde_name', p.kunde_name, 'kunde_unterschrift', p.kunde_unterschrift)
          order by p.durchgefuehrt_am desc, p.abgeschlossen_am desc)
        from (select * from public.protokolle p
               where p.auftrag_id = a.id and p.portal_sichtbar and p.status = 'abgeschlossen'
               order by p.durchgefuehrt_am desc, p.abgeschlossen_am desc limit 12) p), '[]'::jsonb),
    'unterlagen', case when ps.unterlagen_zeigen then intern.portal_projekt_unterlagen(a.id) end)
  from public.auftraege a
  join public.kunden k on k.id = a.kunde_id
  join public.projektseiten ps on ps.auftrag_id = a.id
  where a.id = p_auftrag_id and a.archiviert_am is null
$$;

create or replace function public.portal_ansicht(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
  v_b jsonb;
  v_kontakt jsonb;
  v_erstmals boolean;
  v_vorschau boolean;
begin
  if v_l.id is null then
    return null;
  end if;
  v_vorschau := exists (
    select 1 from public.mitarbeiter m
    where m.betrieb_id = v_l.betrieb_id and m.user_id = (select auth.uid()) and m.aktiv);
  v_erstmals := v_l.erstmals_geoeffnet_am is null and not v_vorschau;
  if not v_vorschau then
    update public.portal_links set
      aufrufe = aufrufe + 1,
      erstmals_geoeffnet_am = coalesce(erstmals_geoeffnet_am, now()),
      zuletzt_geoeffnet_am = now()
    where id = v_l.id;
  end if;

  select jsonb_build_object(
    'name', b.name, 'inhaber', b.inhaber, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
    'telefon', b.telefon, 'email', b.email, 'website', b.website,
    'steuernummer', b.steuernummer, 'ust_id', b.ust_id,
    'bank_name', b.bank_name, 'iban', b.iban, 'bic', b.bic, 'kleinunternehmer', b.kleinunternehmer),
    -- Bericht und Bewertung brauchen keine Steuer- und Bankdaten.
    jsonb_build_object(
    'name', b.name, 'inhaber', b.inhaber, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
    'telefon', b.telefon, 'email', b.email, 'website', b.website)
    into v_b, v_kontakt from public.betriebe b where b.id = v_l.betrieb_id;

  if v_l.angebot_id is not null then
    if v_erstmals then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id)
      select a.betrieb_id, 'portal', 'Kunde hat Angebot ' || a.nummer || ' geöffnet', a.kunde_id, a.anfrage_id, a.id
      from public.angebote a where a.id = v_l.angebot_id;
    end if;
    return (
      select jsonb_build_object(
        'art', 'angebot',
        'betrieb', v_b,
        'angebot', jsonb_build_object(
          'nummer', a.nummer, 'typ', a.typ, 'status', a.status, 'titel', a.titel, 'datum', a.datum,
          'gueltig_bis', a.gueltig_bis, 'vortext', a.vortext, 'nachtext', a.nachtext,
          'netto_cents', a.netto_cents, 'ust_cents', a.ust_cents, 'brutto_cents', a.brutto_cents,
          'rabatt_prozent', a.rabatt_prozent, 'rabatt_cents', a.rabatt_cents,
          'angenommen_am', a.angenommen_am, 'abgelehnt_am', a.abgelehnt_am, 'unterschrift_name', a.unterschrift_name),
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', p.optional, 'alternativ', p.alternativ,
            'unter', p.eltern_id is not null) order by p.sortierung, p.id)
          from public.angebot_positionen p where p.angebot_id = a.id), '[]'::jsonb))
      from public.angebote a join public.kunden k on k.id = a.kunde_id
      where a.id = v_l.angebot_id
    );
  end if;

  if v_l.rechnung_id is not null then
    return (
      select jsonb_build_object(
        'art', 'rechnung',
        'betrieb', coalesce(r.absender, v_b),
        'rechnung', jsonb_build_object(
          'nummer', r.nummer, 'typ', r.typ, 'status', r.status, 'titel', r.titel, 'datum', r.datum,
          'leistung_von', r.leistung_von, 'leistung_bis', r.leistung_bis, 'faellig_am', r.faellig_am,
          'vortext', r.vortext, 'nachtext', r.nachtext, 'reverse_charge', r.reverse_charge,
          'netto_cents', r.netto_cents, 'ust_cents', r.ust_cents, 'brutto_cents', r.brutto_cents,
          'abschlaege_netto_cents', r.abschlaege_netto_cents, 'abschlaege_ust_cents', r.abschlaege_ust_cents,
          'forderung_cents', r.forderung_cents, 'bezahlt_cents', r.bezahlt_cents,
          'skonto_prozent', r.skonto_prozent, 'skonto_bis', r.skonto_bis,
          'einbehalt_cents', r.einbehalt_cents, 'einbehalt_faellig_am', r.einbehalt_faellig_am,
          'lohnanteil_zeigen', coalesce(r.lohnanteil_zeigen, false),
          'bezug', (select jsonb_build_object('nummer', o.nummer, 'datum', o.datum)
                      from public.rechnungen o where o.id = coalesce(r.bezug_rechnung_id, r.storno_von_id))),
        'kunde', r.empfaenger,
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', false, 'alternativ', false,
            'unter', p.eltern_id is not null) order by p.sortierung, p.id)
          from public.rechnung_positionen p where p.rechnung_id = r.id), '[]'::jsonb))
      from public.rechnungen r
      where r.id = v_l.rechnung_id and r.festgeschrieben_am is not null
    );
  end if;

  if v_l.auftrag_id is not null and v_l.projekt then
    if v_erstmals then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id)
      select a.betrieb_id, 'portal', 'Kunde hat die Projektseite zu ' || a.nummer || ' geöffnet', a.kunde_id, a.id
      from public.auftraege a where a.id = v_l.auftrag_id;
    end if;
    return intern.portal_projekt(v_l.auftrag_id, v_kontakt);
  end if;

  if v_l.auftrag_id is not null then
    if v_erstmals then
      insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id)
      select a.betrieb_id, 'portal', 'Kunde hat den Abschlussbericht zu ' || a.nummer || ' geöffnet', a.kunde_id, a.id
      from public.auftraege a where a.id = v_l.auftrag_id;
    end if;
    return (
      select jsonb_build_object(
        'art', 'bericht',
        'betrieb', v_kontakt,
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'auftrag', jsonb_build_object(
          'nummer', a.nummer, 'titel', a.titel,
          'beginn', coalesce(
            (select min(t.beginn at time zone 'Europe/Berlin')::date from public.termine t
              where t.auftrag_id = a.id and t.art = 'einsatz'),
            a.start_geplant),
          'ende', coalesce(a.abgeschlossen_am, a.ende_geplant),
          'abnahme_am', a.abnahme_am,
          'gewaehrleistung_ende', a.gewaehrleistung_ende,
          'gewaehrleistung_grundlage', a.gewaehrleistung_grundlage,
          'objekt', (select jsonb_build_object('bezeichnung', o.bezeichnung, 'strasse', o.strasse, 'plz', o.plz, 'ort', o.ort)
                       from public.objekte o where o.id = a.objekt_id)),
        'bericht', jsonb_build_object(
          'zusammenfassung', b.zusammenfassung, 'hinweise', b.hinweise, 'fotos', b.fotos, 'stand', b.aktualisiert_am),
        'leistungen', case when b.leistungen_zeigen then coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'menge', p.menge, 'einheit', p.einheit)
            order by an.datum, an.nummer, p.sortierung, p.id)
          from public.angebote an
          join public.angebot_positionen p on p.angebot_id = an.id
          where an.auftrag_id = a.id and an.status = 'angenommen'
            and p.art in ('position', 'titel') and not p.optional), '[]'::jsonb)
          else '[]'::jsonb end,
        'bautagebuch', case when b.bautagebuch_zeigen then coalesce((
          select jsonb_agg(jsonb_build_object('datum', t.datum, 'text', t.text, 'wetter', t.wetter)
            order by t.datum, t.erstellt_am)
          from public.bautagebuch t where t.auftrag_id = a.id), '[]'::jsonb)
          else '[]'::jsonb end)
      from public.auftraege a
      join public.kunden k on k.id = a.kunde_id
      join public.abschlussberichte b on b.auftrag_id = a.id
      where a.id = v_l.auftrag_id
    );
  end if;

  return (
    select jsonb_build_object(
      'art', 'bewertung',
      'betrieb', v_kontakt,
      'kunde', jsonb_build_object('name', k.anzeigename),
      'auftrag', (select jsonb_build_object('titel', a.titel) from public.auftraege a where a.id = w.auftrag_id),
      'bewertung', jsonb_build_object(
        'abgegeben', w.abgegeben_am is not null, 'sterne', w.sterne, 'text', w.text, 'name', w.name),
      -- Der Weg zu Google steht jedem offen, der bewertet hat, nicht nur den Zufriedenen.
      'google_url', case when w.abgegeben_am is not null then bt.bewertung_google_url end)
    from public.bewertungen w
    join public.kunden k on k.id = w.kunde_id
    join public.betriebe bt on bt.id = w.betrieb_id
    where w.id = v_l.bewertung_id
  );
end $$;

-- Der Bericht zum Auftrag hat seinen eigenen Link. Ein Projektlink zählt nicht dafür.
create or replace function public.abschlussbericht_freigeben(p_auftrag_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.auftraege;
  v_token text;
begin
  select * into v_a from public.auftraege where id = p_auftrag_id;
  perform intern.buero_pruefen(v_a.betrieb_id);
  if not exists (select 1 from public.abschlussberichte where auftrag_id = p_auftrag_id) then
    raise exception 'Schreib erst den Bericht, dann gib ihn frei.' using errcode = 'P0001';
  end if;
  select token into v_token from public.portal_links
    where auftrag_id = p_auftrag_id and not projekt and widerrufen_am is null and gueltig_bis > now()
    order by erstellt_am desc limit 1;
  if v_token is null then
    v_token := intern.portal_token();
    insert into public.portal_links (betrieb_id, token, auftrag_id, gueltig_bis, erstellt_von)
      values (v_a.betrieb_id, v_token, p_auftrag_id, now() + interval '180 days', public.aktueller_mitarbeiter_id());
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id, erstellt_von)
      values (v_a.betrieb_id, 'system', 'Abschlussbericht zu ' || v_a.nummer || ' freigegeben',
              v_a.kunde_id, v_a.id, public.aktueller_mitarbeiter_id());
  end if;
  return v_token;
end $$;

-- Projektseite freigeben: gibt den gültigen Link zurück oder legt einen an.
create function public.projektseite_freigeben(p_auftrag_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.auftraege;
  v_token text;
begin
  select * into v_a from public.auftraege where id = p_auftrag_id;
  perform intern.buero_pruefen(v_a.betrieb_id);
  insert into public.projektseiten (auftrag_id, betrieb_id) values (p_auftrag_id, v_a.betrieb_id)
    on conflict (auftrag_id) do nothing;
  select token into v_token from public.portal_links
    where auftrag_id = p_auftrag_id and projekt and widerrufen_am is null and gueltig_bis > now()
    order by erstellt_am desc limit 1;
  if v_token is null then
    v_token := intern.portal_token();
    insert into public.portal_links (betrieb_id, token, auftrag_id, projekt, gueltig_bis, erstellt_von)
      values (v_a.betrieb_id, v_token, p_auftrag_id, true, now() + interval '180 days', public.aktueller_mitarbeiter_id());
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, auftrag_id, erstellt_von)
      values (v_a.betrieb_id, 'system', 'Projektseite zu ' || v_a.nummer || ' freigegeben',
              v_a.kunde_id, v_a.id, public.aktueller_mitarbeiter_id());
  end if;
  return v_token;
end $$;

call intern.rechte_haerten();
