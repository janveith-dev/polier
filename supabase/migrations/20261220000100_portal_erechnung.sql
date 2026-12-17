-- E-Rechnung im Kundenportal: Der Kunde lädt die XRechnung zu seiner Rechnung
-- selbst herunter. Das XML baut der Browser aus denselben Daten, aus denen er
-- die Rechnung anzeigt; dafür liefert `portal_ansicht` drei Angaben mehr
-- (Leitweg-ID, Bestellreferenz, Skontotage) und sagt je Position, zu welcher
-- sie gehört. Die Positionen bekommen dafür eine laufende Nummer innerhalb der
-- Rechnung: Die Kennungen aus der Datenbank verlassen sie weiterhin nicht.
--
-- Die Funktion ist sonst unverändert aus `…_projektseite.sql` übernommen.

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
          -- Für die E-Rechnung, die der Kunde auf der Seite herunterlädt.
          'leitweg_id', r.leitweg_id, 'bestellreferenz', r.bestellreferenz, 'skonto_tage', r.skonto_tage,
          'bezug', (select jsonb_build_object('nummer', o.nummer, 'datum', o.datum)
                      from public.rechnungen o where o.id = coalesce(r.bezug_rechnung_id, r.storno_von_id))),
        'kunde', r.empfaenger,
        'positionen', coalesce((
          with nummeriert as (
            select q.*, row_number() over (order by q.sortierung, q.id) as nr
            from public.rechnung_positionen q where q.rechnung_id = r.id)
          select jsonb_agg(jsonb_build_object(
            'art', p.art, 'kurztext', p.kurztext, 'langtext', p.langtext, 'menge', p.menge, 'einheit', p.einheit,
            'einzelpreis_cents', p.einzelpreis_cents, 'rabatt_prozent', p.rabatt_prozent, 'ust_satz', p.ust_satz,
            'leistungsart', p.leistungsart, 'optional', false, 'alternativ', false,
            'unter', p.eltern_id is not null,
            'nr', p.nr, 'eltern_nr', (select e.nr from nummeriert e where e.id = p.eltern_id)) order by p.nr)
          from nummeriert p), '[]'::jsonb))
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

call intern.rechte_haerten();
