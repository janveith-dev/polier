-- Polier · Querschnitt
-- Verlauf (Aktivitäten), Aufgaben und Nachfassen, Dateien, Kundenportal.

-- ---------------------------------------------------------------------------
-- Aktivitäten: Zeitleiste je Kunde, Anfrage, Angebot, Auftrag, Rechnung
-- ---------------------------------------------------------------------------
create table public.aktivitaeten (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null default 'notiz' check (art in ('notiz', 'anruf', 'email', 'whatsapp', 'termin', 'portal', 'system')),
  text text not null check (length(trim(text)) > 0),
  kunde_id uuid,
  anfrage_id uuid,
  angebot_id uuid,
  auftrag_id uuid,
  rechnung_id uuid,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete cascade,
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete cascade,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade,
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index aktivitaeten_kunde_idx on public.aktivitaeten (kunde_id, erstellt_am desc);
create index aktivitaeten_anfrage_idx on public.aktivitaeten (anfrage_id, erstellt_am desc);
create index aktivitaeten_angebot_idx on public.aktivitaeten (angebot_id, erstellt_am desc);
create index aktivitaeten_auftrag_idx on public.aktivitaeten (auftrag_id, erstellt_am desc);
create index aktivitaeten_rechnung_idx on public.aktivitaeten (rechnung_id, erstellt_am desc);
call intern.rls_standard('aktivitaeten', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Aufgaben (Nachfassen, Rückrufe, To-dos)
-- ---------------------------------------------------------------------------
create table public.aufgaben (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  art text not null default 'aufgabe' check (art in ('aufgabe', 'nachfassen', 'rueckruf')),
  titel text not null check (length(trim(titel)) > 0),
  notiz text,
  faellig_am date not null default current_date,
  erledigt_am timestamptz,
  zugewiesen_an uuid,
  kunde_id uuid,
  anfrage_id uuid,
  angebot_id uuid,
  auftrag_id uuid,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  foreign key (zugewiesen_an, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (zugewiesen_an),
  foreign key (kunde_id, betrieb_id) references public.kunden (id, betrieb_id) on delete cascade,
  foreign key (anfrage_id, betrieb_id) references public.anfragen (id, betrieb_id) on delete cascade,
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete cascade,
  foreign key (auftrag_id, betrieb_id) references public.auftraege (id, betrieb_id) on delete cascade
);
create index aufgaben_offen_idx on public.aufgaben (betrieb_id, faellig_am) where erledigt_am is null;
create index aufgaben_angebot_idx on public.aufgaben (angebot_id);
create trigger aufgaben_aktualisiert before update on public.aufgaben
  for each row execute function intern.aktualisiert_setzen();
call intern.rls_standard('aufgaben', 'buero', 'buero');

-- ---------------------------------------------------------------------------
-- Dateien: Metadaten zu Objekten im Storage-Bucket "dateien".
-- Pfadschema: <betrieb_id>/<bezug>/<bezug_id>/<uuid>-<name>
-- ---------------------------------------------------------------------------
create table public.dateien (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  pfad text not null unique,
  name text not null,
  mime text,
  groesse bigint,
  bezug text not null check (bezug in ('betrieb', 'kunde', 'objekt', 'anfrage', 'angebot', 'auftrag', 'bautagebuch', 'mangel', 'rechnung')),
  bezug_id uuid not null,
  erstellt_von uuid default public.aktueller_mitarbeiter_id(),
  erstellt_am timestamptz not null default now(),
  check (pfad like betrieb_id::text || '/%'),
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index dateien_bezug_idx on public.dateien (betrieb_id, bezug, bezug_id);
call intern.rls_standard('dateien', 'alle', 'alle');

insert into storage.buckets (id, name, public, file_size_limit)
values ('dateien', 'dateien', false, 26214400)
on conflict (id) do nothing;

create policy dateien_lesen on storage.objects for select to authenticated
  using (bucket_id = 'dateien' and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text);
create policy dateien_hochladen on storage.objects for insert to authenticated
  with check (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and (select public.betrieb_schreibbar())
  );
create policy dateien_loeschen on storage.objects for delete to authenticated
  using (
    bucket_id = 'dateien'
    and (storage.foldername(name))[1] = (select public.aktueller_betrieb_id())::text
    and (select public.betrieb_schreibbar())
  );

-- ---------------------------------------------------------------------------
-- Kundenportal: Zugriff per Link, ohne Konto. Das Token ist ein Zufallswert
-- mit 192 Bit. Nur Büro-Rollen sehen die Links ihres Betriebs.
-- ---------------------------------------------------------------------------
create table public.portal_links (
  id uuid primary key default gen_random_uuid(),
  betrieb_id uuid not null default public.aktueller_betrieb_id() references public.betriebe (id) on delete cascade,
  token text not null unique,
  angebot_id uuid,
  rechnung_id uuid,
  gueltig_bis timestamptz not null default (now() + interval '90 days'),
  widerrufen_am timestamptz,
  aufrufe int not null default 0,
  erstmals_geoeffnet_am timestamptz,
  zuletzt_geoeffnet_am timestamptz,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  check ((angebot_id is not null)::int + (rechnung_id is not null)::int = 1),
  foreign key (angebot_id, betrieb_id) references public.angebote (id, betrieb_id) on delete cascade,
  foreign key (rechnung_id, betrieb_id) references public.rechnungen (id, betrieb_id) on delete cascade,
  foreign key (erstellt_von, betrieb_id) references public.mitarbeiter (id, betrieb_id) on delete set null (erstellt_von)
);
create index portal_links_angebot_idx on public.portal_links (angebot_id);
create index portal_links_rechnung_idx on public.portal_links (rechnung_id);
alter table public.portal_links enable row level security;
create policy portal_links_lesen on public.portal_links for select to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_buero()));
-- Widerrufen und Verlängern über die API, Anlegen nur über die Fachfunktion.
create policy portal_links_aendern on public.portal_links for update to authenticated
  using (betrieb_id = (select public.aktueller_betrieb_id()) and (select public.ist_buero()) and (select public.betrieb_schreibbar()))
  with check (betrieb_id = (select public.aktueller_betrieb_id()));

create function intern.portal_token()
returns text language sql volatile set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_')
$$;

-- Angebot versenden: Status auf versendet, Portal-Link anlegen oder den
-- bestehenden gültigen Link zurückgeben, Nachfass-Aufgabe einstellen.
create function public.angebot_versenden(p_angebot_id uuid, p_nachfassen_in_tagen int default 5)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.angebote;
  v_token text;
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
    update public.angebote set status = 'versendet', versendet_am = now() where id = p_angebot_id;
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id, erstellt_von)
    values (v_a.betrieb_id, 'system', 'Angebot ' || v_a.nummer || ' versendet', v_a.kunde_id, v_a.anfrage_id, p_angebot_id,
            public.aktueller_mitarbeiter_id());
    if v_a.anfrage_id is not null then
      update public.anfragen set status = 'angebot' where id = v_a.anfrage_id and status in ('anfrage', 'besichtigung');
    end if;
    if coalesce(p_nachfassen_in_tagen, 0) > 0 then
      insert into public.aufgaben (betrieb_id, art, titel, faellig_am, zugewiesen_an, kunde_id, anfrage_id, angebot_id)
      values (v_a.betrieb_id, 'nachfassen', 'Nachfassen: Angebot ' || v_a.nummer || ' · ' || v_a.titel,
              current_date + p_nachfassen_in_tagen, public.aktueller_mitarbeiter_id(),
              v_a.kunde_id, v_a.anfrage_id, p_angebot_id);
    end if;
  end if;
  return v_token;
end $$;

-- Portal-Link für eine festgeschriebene Rechnung.
create function public.rechnung_portal_link(p_rechnung_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.rechnungen;
  v_token text;
begin
  select * into v_r from public.rechnungen where id = p_rechnung_id;
  perform intern.buero_pruefen(v_r.betrieb_id);
  if v_r.festgeschrieben_am is null then
    raise exception 'Nur festgeschriebene Rechnungen lassen sich teilen.' using errcode = 'P0001';
  end if;
  select token into v_token from public.portal_links
    where rechnung_id = p_rechnung_id and widerrufen_am is null and gueltig_bis > now()
    order by erstellt_am desc limit 1;
  if v_token is null then
    v_token := intern.portal_token();
    insert into public.portal_links (betrieb_id, token, rechnung_id, gueltig_bis, erstellt_von)
    values (v_r.betrieb_id, v_token, p_rechnung_id, now() + interval '180 days', public.aktueller_mitarbeiter_id());
  end if;
  return v_token;
end $$;

create function intern.portal_link_aufloesen(p_token text)
returns public.portal_links
language plpgsql set search_path = ''
as $$
declare
  v_l public.portal_links;
begin
  if p_token is null or length(p_token) < 20 then
    return null;
  end if;
  select * into v_l from public.portal_links
    where token = p_token and widerrufen_am is null and gueltig_bis > now();
  if not found then
    return null;
  end if;
  return v_l;
end $$;

-- Öffentliche Ansicht: liefert genau das, was der Kunde sehen darf.
create function public.portal_ansicht(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
  v_b jsonb;
  v_erstmals boolean;
begin
  if v_l.id is null then
    return null;
  end if;
  v_erstmals := v_l.erstmals_geoeffnet_am is null;
  update public.portal_links set
    aufrufe = aufrufe + 1,
    erstmals_geoeffnet_am = coalesce(erstmals_geoeffnet_am, now()),
    zuletzt_geoeffnet_am = now()
  where id = v_l.id;

  select jsonb_build_object(
    'name', b.name, 'inhaber', b.inhaber, 'strasse', b.strasse, 'plz', b.plz, 'ort', b.ort,
    'telefon', b.telefon, 'email', b.email, 'website', b.website,
    'steuernummer', b.steuernummer, 'ust_id', b.ust_id,
    'bank_name', b.bank_name, 'iban', b.iban, 'bic', b.bic, 'kleinunternehmer', b.kleinunternehmer)
    into v_b from public.betriebe b where b.id = v_l.betrieb_id;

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
          'angenommen_am', a.angenommen_am, 'abgelehnt_am', a.abgelehnt_am, 'unterschrift_name', a.unterschrift_name),
        'kunde', jsonb_build_object('name', k.anzeigename, 'strasse', k.strasse, 'plz', k.plz, 'ort', k.ort),
        'positionen', coalesce((
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', p.optional) order by p.sortierung, p.id)
          from public.angebot_positionen p where p.angebot_id = a.id), '[]'::jsonb))
      from public.angebote a join public.kunden k on k.id = a.kunde_id
      where a.id = v_l.angebot_id
    );
  end if;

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
        'forderung_cents', r.forderung_cents, 'bezahlt_cents', r.bezahlt_cents),
      'kunde', r.empfaenger,
      'positionen', coalesce((
        select jsonb_agg(jsonb_build_object(
          'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
          'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
          'leistungsart', p.leistungsart, 'optional', false) order by p.sortierung, p.id)
        from public.rechnung_positionen p where p.rechnung_id = r.id), '[]'::jsonb))
    from public.rechnungen r
    where r.id = v_l.rechnung_id and r.festgeschrieben_am is not null
  );
end $$;

-- Entscheidung des Kunden im Portal. Annahme braucht Name und Unterschrift.
create function public.portal_angebot_entscheiden(
  p_token text,
  p_annehmen boolean,
  p_name text default null,
  p_unterschrift text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_l public.portal_links := intern.portal_link_aufloesen(p_token);
  v_a public.angebote;
begin
  if v_l.id is null or v_l.angebot_id is null then
    raise exception 'Dieser Link ist nicht mehr gültig.' using errcode = 'P0002';
  end if;
  select * into v_a from public.angebote where id = v_l.angebot_id for update;
  if v_a.status <> 'versendet' then
    raise exception 'Dieses Angebot ist bereits entschieden.' using errcode = 'P0001';
  end if;
  if v_a.gueltig_bis is not null and v_a.gueltig_bis < current_date then
    raise exception 'Die Gültigkeit dieses Angebots ist abgelaufen. Bitte wenden Sie sich an den Betrieb.' using errcode = 'P0001';
  end if;

  if p_annehmen then
    if length(trim(coalesce(p_name, ''))) < 2 then
      raise exception 'Bitte geben Sie Ihren Namen an.' using errcode = 'P0001';
    end if;
    if p_unterschrift is null or p_unterschrift not like 'data:image/png;base64,%' or length(p_unterschrift) > 400000 then
      raise exception 'Bitte unterschreiben Sie im Feld.' using errcode = 'P0001';
    end if;
    perform intern.angebot_annehmen(v_a.id, p_name, p_unterschrift);
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id)
    values (v_a.betrieb_id, 'portal', 'Angebot ' || v_a.nummer || ' online angenommen von ' || trim(p_name),
            v_a.kunde_id, v_a.anfrage_id, v_a.id);
  else
    update public.angebote set status = 'abgelehnt', abgelehnt_am = now() where id = v_a.id;
    insert into public.aktivitaeten (betrieb_id, art, text, kunde_id, anfrage_id, angebot_id)
    values (v_a.betrieb_id, 'portal', 'Angebot ' || v_a.nummer || ' online abgelehnt'
              || case when nullif(trim(coalesce(p_name, '')), '') is not null then ' (' || trim(p_name) || ')' else '' end,
            v_a.kunde_id, v_a.anfrage_id, v_a.id);
  end if;

  -- Offene Nachfass-Aufgaben zu diesem Angebot sind damit erledigt.
  update public.aufgaben set erledigt_am = now()
    where angebot_id = v_a.id and art = 'nachfassen' and erledigt_am is null;

  return jsonb_build_object('status', case when p_annehmen then 'angenommen' else 'abgelehnt' end);
end $$;

call intern.rechte_haerten();

-- Das Kundenportal ist ohne Anmeldung erreichbar.
grant execute on function public.portal_ansicht(text) to anon;
grant execute on function public.portal_angebot_entscheiden(text, boolean, text, text) to anon;
