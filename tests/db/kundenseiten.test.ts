import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, eindeutig, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, URL_, type TestBetrieb } from './helfer'

// Seiten ohne Anmeldung: Bewertung, Abschlussbericht, Terminbuchung. Geprüft
// wird vor allem, was ein Fremder mit Link oder Kurzname darf und was nicht.

describe('Kundenseiten', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let kundeId: string
  let auftragId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    kundeId = (await kundeAnlegen(chef.client)).id
    const angebot = await chef.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Wohnzimmer streichen' }).select('id').single()
    if (angebot.error) throw angebot.error
    const positionen = await chef.client.from('angebot_positionen').insert([
      { angebot_id: angebot.data.id, sortierung: 1, art: 'titel', kurztext: 'Wohnzimmer' },
      { angebot_id: angebot.data.id, sortierung: 2, kurztext: 'Wände streichen', menge: 62, einheit: 'm²', einzelpreis_cents: 1450 },
      { angebot_id: angebot.data.id, sortierung: 3, kurztext: 'Decke (bei Bedarf)', menge: 20, einheit: 'm²', einzelpreis_cents: 1600, optional: true },
    ], { defaultToNull: false })
    if (positionen.error) throw positionen.error
    const annahme = await chef.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data.id })
    if (annahme.error) throw annahme.error
    auftragId = annahme.data!
  })

  it('gibt anon genau die Portal- und Buchungsfunktionen frei, keine Tabelle', async () => {
    const funktionen = await sql<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
      order by 1`)
    expect(funktionen.map((z) => z.proname)).toEqual([
      'buchung_anlegen', 'buchung_ansicht', 'buchung_seite', 'buchung_stornieren', 'buchung_zeiten',
      // nur mit der Kennung eines Laufs, siehe mail-automatik.test.ts
      'mail_lauf_abholen', 'mail_lauf_ergebnis',
      'portal_angebot_entscheiden', 'portal_ansicht', 'portal_bewertung_abgeben', 'portal_bewertung_google',
    ])
    for (const tabelle of ['bewertungen', 'abschlussberichte', 'buchungen', 'buchungsseiten', 'terminarten'] as const) {
      expect((await anon().from(tabelle).select('*')).data ?? []).toEqual([])
    }
  })

  describe('Bewertung', () => {
    let token: string

    it('fragt das Büro an, ein zweiter Klick gibt denselben Link', async () => {
      const erste = await chef.client.rpc('bewertung_anfragen', { p_kunde_id: kundeId, p_auftrag_id: auftragId })
      expect(erste.error).toBeNull()
      token = erste.data!
      expect(token.length).toBeGreaterThanOrEqual(32)
      const zweite = await chef.client.rpc('bewertung_anfragen', { p_kunde_id: kundeId, p_auftrag_id: auftragId })
      expect(zweite.data).toBe(token)
      expect(fehlerVon(await monteur.client.rpc('bewertung_anfragen', { p_kunde_id: kundeId }))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await fremd.client.rpc('bewertung_anfragen', { p_kunde_id: kundeId }))).toMatch(/nicht gefunden/)
    })

    it('nimmt als Google-Adresse nur https', async () => {
      expect(fehlerVon(await chef.client.from('betriebe').update({ bewertung_google_url: 'javascript:alert(1)' }).eq('id', chef.betriebId))).toMatch(/check constraint/)
      expect((await chef.client.from('betriebe').update({ bewertung_google_url: 'https://g.page/r/beispiel/review' }).eq('id', chef.betriebId)).error).toBeNull()
    })

    it('zeigt dem Kunden die Anfrage, den Weg zu Google erst nach der Bewertung', async () => {
      const ansicht = await anon().rpc('portal_ansicht', { p_token: token })
      const daten = ansicht.data as Record<string, any>
      expect(daten.art).toBe('bewertung')
      expect(daten.bewertung.abgegeben).toBe(false)
      expect(daten.google_url).toBeNull()
      expect(daten.betrieb.iban).toBeUndefined()
      expect(daten.auftrag.titel).toBe('Wohnzimmer streichen')
    })

    it('nimmt ein bis fünf Sterne, genau einmal, und stellt bei Unzufriedenen einen Rückruf ein', async () => {
      expect(fehlerVon(await anon().rpc('portal_bewertung_abgeben', { p_token: token, p_sterne: 6 }))).toMatch(/ein bis fünf Sterne/)
      expect(fehlerVon(await anon().rpc('portal_bewertung_abgeben', { p_token: 'x'.repeat(32), p_sterne: 5 }))).toMatch(/nicht mehr gültig/)
      const abgabe = await anon().rpc('portal_bewertung_abgeben', {
        p_token: token, p_sterne: 2, p_text: 'Farbe an der Fußleiste.', p_name: 'P. Wagner',
      })
      expect(abgabe.error).toBeNull()
      // Der Link zu Google steht auch dem Unzufriedenen offen.
      expect(abgabe.data).toMatchObject({ status: 'abgegeben', google_url: 'https://g.page/r/beispiel/review' })
      expect(fehlerVon(await anon().rpc('portal_bewertung_abgeben', { p_token: token, p_sterne: 5 }))).toMatch(/bereits bewertet/)

      const zeile = await chef.client.from('bewertungen').select('sterne, text, name, abgegeben_am').eq('auftrag_id', auftragId).single()
      expect(zeile.data).toMatchObject({ sterne: 2, text: 'Farbe an der Fußleiste.', name: 'P. Wagner' })
      const rueckruf = await chef.client.from('aufgaben').select('titel, art').eq('auftrag_id', auftragId).eq('art', 'rueckruf')
      expect(rueckruf.data).toHaveLength(1)

      await anon().rpc('portal_bewertung_google', { p_token: token })
      expect((await chef.client.from('bewertungen').select('google_geklickt_am').eq('auftrag_id', auftragId).single()).data?.google_geklickt_am).not.toBeNull()
    })

    it('lässt den Betrieb Sterne weder ändern noch selbst vergeben', async () => {
      const geaendert = await chef.client.from('bewertungen').update({ sterne: 5 }).eq('auftrag_id', auftragId).select()
      expect(geaendert.data ?? []).toEqual([])
      expect(fehlerVon(await chef.client.from('bewertungen').insert({ kunde_id: kundeId, sterne: 5, abgegeben_am: new Date().toISOString() }))).toMatch(/row-level security/)
      expect((await monteur.client.from('bewertungen').select('id')).data).toEqual([])
      expect((await fremd.client.from('bewertungen').select('id')).data).toEqual([])
    })
  })

  describe('Abschlussbericht', () => {
    const foto = (betriebId: string) => `${URL_}/storage/v1/object/sign/dateien/${betriebId}/auftrag/${auftragId}/nachher.jpg?token=abc`

    it('nimmt Fotos nur aus dem eigenen Ordner', async () => {
      const fremdeAdresse = await chef.client.from('abschlussberichte').insert({
        auftrag_id: auftragId, fotos: [{ url: 'https://boese.example/pixel.png', titel: 'x' }],
      })
      expect(fehlerVon(fremdeAdresse)).toMatch(/Foto im Bericht ist ungültig/)
      const fremderOrdner = await chef.client.from('abschlussberichte').insert({
        auftrag_id: auftragId, fotos: [{ url: foto(fremd.betriebId), titel: 'x' }],
      })
      expect(fehlerVon(fremderOrdner)).toMatch(/Foto im Bericht ist ungültig/)
    })

    it('gibt es erst frei, wenn er geschrieben ist', async () => {
      expect(fehlerVon(await chef.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId }))).toMatch(/Schreib erst den Bericht/)
      const bericht = await chef.client.from('abschlussberichte').insert({
        auftrag_id: auftragId,
        zusammenfassung: 'Wohnzimmer zweimal gestrichen, Farbton Alpinaweiß.',
        hinweise: 'Die Wände sind nach drei Tagen wischfest.',
        fotos: [{ url: foto(chef.betriebId), titel: 'Nachher' }],
      })
      expect(bericht.error).toBeNull()
      expect((await monteur.client.from('abschlussberichte').select('id')).data).toEqual([])
      expect(fehlerVon(await monteur.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId }))).toMatch(/Keine Berechtigung/)
    })

    it('zeigt dem Kunden Leistungen ohne Preise und das Bautagebuch nur auf Wunsch', async () => {
      await chef.client.from('bautagebuch').insert({ auftrag_id: auftragId, text: 'Interner Vermerk: Kunde schwierig.' })
      const token = (await chef.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId })).data!
      expect((await chef.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId })).data).toBe(token)

      const daten = (await anon().rpc('portal_ansicht', { p_token: token })).data as Record<string, any>
      expect(daten.art).toBe('bericht')
      expect(daten.bericht.zusammenfassung).toMatch(/Alpinaweiß/)
      expect(daten.bericht.fotos).toHaveLength(1)
      expect(daten.leistungen.map((l: any) => l.kurztext)).toEqual(['Wohnzimmer', 'Wände streichen'])
      expect(JSON.stringify(daten)).not.toMatch(/einzelpreis|netto_cents|iban|steuernummer/)
      expect(daten.bautagebuch).toEqual([])

      await chef.client.from('abschlussberichte').update({ bautagebuch_zeigen: true, leistungen_zeigen: false }).eq('auftrag_id', auftragId)
      const danach = (await anon().rpc('portal_ansicht', { p_token: token })).data as Record<string, any>
      expect(danach.bautagebuch).toHaveLength(1)
      expect(danach.leistungen).toEqual([])

      // Gesperrt heißt zu.
      await chef.client.from('portal_links').update({ widerrufen_am: new Date().toISOString() }).eq('token', token)
      expect((await anon().rpc('portal_ansicht', { p_token: token })).data).toBeNull()
    })
  })

  describe('Online-Termine', () => {
    const slug = eindeutig('maler').toLowerCase()
    let artId: string
    let morgen: { tag: string; acht: string; neun: string; zehn: string; elf: string }

    beforeAll(async () => {
      const [zeiten] = await sql<{ tag: string; acht: string; neun: string; zehn: string; elf: string }>(`
        with t as (select (now() at time zone 'Europe/Berlin')::date + 1 as tag)
        select tag::text as tag,
          to_char(((tag + time '08:00') at time zone 'Europe/Berlin') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') as acht,
          to_char(((tag + time '09:00') at time zone 'Europe/Berlin') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') as neun,
          to_char(((tag + time '10:00') at time zone 'Europe/Berlin') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') as zehn,
          to_char(((tag + time '11:00') at time zone 'Europe/Berlin') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"') as elf
        from t`)
      morgen = zeiten
    })

    const freie = async (bis = morgen.tag) =>
      ((await anon().rpc('buchung_zeiten', { p_slug: slug, p_terminart_id: artId, p_von: morgen.tag, p_bis: bis })).data ?? []).map((z) => z.beginn)

    it('richtet das Büro ein, der Wochenplan wird geprüft', async () => {
      const jedenTag = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((t) => [String(t), [['08:00', '12:00']]]))
      const kaputt = await chef.client.from('buchungsseiten').insert({ slug, zeiten: { '1': [['12:00', '08:00']] } })
      expect(fehlerVon(kaputt)).toMatch(/Ende vor dem Beginn/)
      expect(fehlerVon(await chef.client.from('buchungsseiten').insert({ slug: 'Mit Leerzeichen' }))).toMatch(/check constraint/)
      const seite = await chef.client.from('buchungsseiten').insert({ slug, zeiten: jedenTag, vorlauf_stunden: 0, horizont_tage: 14, raster_minuten: 60 })
      expect(seite.error).toBeNull()
      expect(fehlerVon(await fremd.client.from('buchungsseiten').insert({ slug }))).toMatch(/duplicate key/)
      expect(fehlerVon(await monteur.client.from('terminarten').insert({ bezeichnung: 'x', mitarbeiter_id: monteur.mitarbeiterId }))).toMatch(/row-level security/)
      const art = await chef.client
        .from('terminarten')
        .insert({ bezeichnung: 'Besichtigung vor Ort', dauer_minuten: 60, puffer_minuten: 0, mitarbeiter_id: chef.mitarbeiterId })
        .select('id')
        .single()
      expect(art.error).toBeNull()
      artId = art.data!.id
    })

    it('ist erst sichtbar, wenn sie eingeschaltet ist', async () => {
      expect((await anon().rpc('buchung_seite', { p_slug: slug })).data).toBeNull()
      expect(await freie()).toEqual([])
      await chef.client.from('buchungsseiten').update({ aktiv: true }).eq('betrieb_id', chef.betriebId)
      const seite = (await anon().rpc('buchung_seite', { p_slug: slug })).data as Record<string, any>
      expect(seite.terminarten).toEqual([expect.objectContaining({ id: artId, bezeichnung: 'Besichtigung vor Ort', dauer_minuten: 60 })])
      expect(JSON.stringify(seite)).not.toMatch(/iban|steuernummer|mitarbeiter/)
    })

    it('bietet nur Zeiten im Wochenplan an, ohne das, was in der Plantafel belegt ist', async () => {
      expect((await freie()).map((z) => new Date(z).toISOString())).toEqual([morgen.acht, morgen.neun, morgen.zehn, morgen.elf].map((z) => new Date(z).toISOString()))
      const termin = await chef.client.from('termine').insert({ titel: 'Baustelle', beginn: morgen.neun, ende: morgen.zehn }).select('id').single()
      await chef.client.from('termin_mitarbeiter').insert({ termin_id: termin.data!.id, mitarbeiter_id: chef.mitarbeiterId })
      expect((await freie()).map((z) => new Date(z).toISOString())).toEqual([morgen.acht, morgen.zehn, morgen.elf].map((z) => new Date(z).toISOString()))
      // Mit Puffer fallen auch die Nachbarn weg.
      await chef.client.from('terminarten').update({ puffer_minuten: 30 }).eq('id', artId)
      expect((await freie()).map((z) => new Date(z).toISOString())).toEqual([new Date(morgen.elf).toISOString()])
      await chef.client.from('terminarten').update({ puffer_minuten: 0 }).eq('id', artId)
      // Der Termin eines Kollegen blockiert nicht.
      const anderer = await chef.client.from('termine').insert({ titel: 'Monteur unterwegs', beginn: morgen.acht, ende: morgen.neun }).select('id').single()
      await chef.client.from('termin_mitarbeiter').insert({ termin_id: anderer.data!.id, mitarbeiter_id: monteur.mitarbeiterId })
      expect(await freie()).toHaveLength(3)
    })

    let token: string

    it('bucht einen freien Termin genau einmal: Plantafel, Anfrage und Link zum Verwalten', async () => {
      const ohneKontakt = await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.elf, p_name: 'Jana Roth' })
      expect(fehlerVon(ohneKontakt)).toMatch(/E-Mail-Adresse oder eine Telefonnummer/)
      const belegt = await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.neun, p_name: 'Jana Roth', p_telefon: '0621 123' })
      expect(fehlerVon(belegt)).toMatch(/nicht mehr frei/)

      const buchung = await anon().rpc('buchung_anlegen', {
        p_slug: slug, p_terminart_id: artId, p_beginn: morgen.elf, p_name: 'Jana Roth',
        p_email: 'Jana@Example.org', p_strasse: 'Seckenheimer Str. 12', p_plz: '68165', p_ort: 'Mannheim', p_nachricht: 'Flur und Küche.',
      })
      expect(buchung.error).toBeNull()
      token = buchung.data!
      const nochmal = await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.elf, p_name: 'Zweiter', p_telefon: '0621 999' })
      expect(fehlerVon(nochmal)).toMatch(/nicht mehr frei/)

      const zeile = await chef.client.from('buchungen').select('status, email, termin_id, anfrage_id, bezeichnung').eq('token', token).single()
      expect(zeile.data).toMatchObject({ status: 'gebucht', email: 'jana@example.org', bezeichnung: 'Besichtigung vor Ort' })
      const termin = await chef.client.from('termine').select('art, titel, ort, termin_mitarbeiter(mitarbeiter_id)').eq('id', zeile.data!.termin_id!).single()
      expect(termin.data).toMatchObject({ art: 'besichtigung', titel: 'Besichtigung vor Ort · Jana Roth', ort: 'Seckenheimer Str. 12, 68165 Mannheim' })
      expect(termin.data!.termin_mitarbeiter).toEqual([{ mitarbeiter_id: chef.mitarbeiterId }])
      const anfrage = await chef.client.from('anfragen').select('status, quelle, kontakt_name, kontakt_email').eq('id', zeile.data!.anfrage_id!).single()
      expect(anfrage.data).toMatchObject({ status: 'besichtigung', quelle: 'website', kontakt_name: 'Jana Roth', kontakt_email: 'jana@example.org' })

      expect((await fremd.client.from('buchungen').select('id')).data).toEqual([])
      expect((await monteur.client.from('buchungen').select('id')).data).toEqual([])
      expect(fehlerVon(await chef.client.from('buchungen').update({ name: 'Anders' }).eq('token', token).select().single())).toBeTruthy()
    })

    it('folgt der Plantafel beim Verschieben und lässt den Kunden absagen', async () => {
      const zeile = await chef.client.from('buchungen').select('termin_id').eq('token', token).single()
      const ansicht = (await anon().rpc('buchung_ansicht', { p_token: token })).data as Record<string, any>
      expect(ansicht).toMatchObject({ status: 'gebucht', stornierbar: true, name: 'Jana Roth', slug })
      expect((await anon().rpc('buchung_ansicht', { p_token: 'y'.repeat(32) })).data).toBeNull()

      await chef.client.from('termine').update({ beginn: morgen.zehn, ende: morgen.elf }).eq('id', zeile.data!.termin_id!)
      const verschoben = (await anon().rpc('buchung_ansicht', { p_token: token })).data as Record<string, any>
      expect(new Date(verschoben.beginn).toISOString()).toBe(new Date(morgen.zehn).toISOString())

      expect((await anon().rpc('buchung_stornieren', { p_token: token })).data).toEqual({ status: 'storniert' })
      expect((await chef.client.from('termine').select('id').eq('id', zeile.data!.termin_id!)).data).toEqual([])
      expect((await chef.client.from('buchungen').select('status, termin_id').eq('token', token).single()).data).toEqual({ status: 'storniert', termin_id: null })
      // Zweimal absagen ist kein Fehler.
      expect((await anon().rpc('buchung_stornieren', { p_token: token })).data).toEqual({ status: 'storniert' })
    })

    it('sagt ab, wenn das Büro den Termin in der Plantafel löscht', async () => {
      const neu = (await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.elf, p_name: 'Tom Berg', p_telefon: '0621 555' })).data!
      const zeile = await chef.client.from('buchungen').select('id, termin_id').eq('token', neu).single()
      expect((await chef.client.from('termine').delete().eq('id', zeile.data!.termin_id!)).error).toBeNull()
      expect((await chef.client.from('buchungen').select('status').eq('id', zeile.data!.id).single()).data?.status).toBe('storniert')

      const dritte = (await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.elf, p_name: 'Ina Kurz', p_telefon: '0621 777' })).data!
      const id = (await chef.client.from('buchungen').select('id').eq('token', dritte).single()).data!.id
      expect(fehlerVon(await monteur.client.rpc('buchung_absagen', { p_buchung_id: id }))).toMatch(/Keine Berechtigung/)
      expect((await chef.client.rpc('buchung_absagen', { p_buchung_id: id })).error).toBeNull()
      expect((await chef.client.from('buchungen').select('status').eq('id', id).single()).data?.status).toBe('storniert')
    })

    it('bucht auch für Gäste, die selbst in einem anderen Betrieb bei Polier angemeldet sind', async () => {
      const [frei] = await freie()
      expect(frei).toBeTruthy()
      const buchung = await fremd.client.rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: frei, p_name: 'Ina Kraft', p_telefon: '0621 777' })
      expect(buchung.error).toBeNull()
      expect((await fremd.client.rpc('buchung_ansicht', { p_token: buchung.data! })).data).toMatchObject({ status: 'gebucht' })
      expect((await fremd.client.rpc('buchung_stornieren', { p_token: buchung.data! })).data).toEqual({ status: 'storniert' })
      // Im eigenen Betrieb des Gasts kommt davon nichts an.
      expect((await fremd.client.from('anfragen').select('id')).data).toEqual([])
      expect((await fremd.client.from('termine').select('id')).data).toEqual([])
    })

    it('ist im Lesemodus zu', async () => {
      await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [chef.betriebId])
      expect((await anon().rpc('buchung_seite', { p_slug: slug })).data).toBeNull()
      expect(await freie()).toEqual([])
      const buchung = await anon().rpc('buchung_anlegen', { p_slug: slug, p_terminart_id: artId, p_beginn: morgen.acht, p_name: 'Zu spät', p_telefon: '0621 1' })
      expect(fehlerVon(buchung)).toMatch(/nicht verfügbar/)
      await sql(`update public.abos set test_endet_am = now() + interval '20 days' where betrieb_id = $1`, [chef.betriebId])
    })
  })
})
