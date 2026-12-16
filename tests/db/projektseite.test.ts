import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Projektseite für den Kunden: ein Link je Auftrag. Gelesen wird nur über
// portal_ansicht mit Token, gezeigt nur, was das Büro freigibt.

type Ansicht = Record<string, any>
const ansicht = async (token: string) => (await anon().rpc('portal_ansicht', { p_token: token })).data as Ansicht | null

describe('Projektseite', () => {
  let chef: TestBetrieb
  let buero: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let kundeId: string
  let auftragId: string
  let auftragNummer: string
  let angebotToken: string
  let token: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    buero = await kollegeAnlegen(chef, 'buero')
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    kundeId = (await kundeAnlegen(chef.client)).id

    const angebot = await chef.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Bad sanieren' }).select('id').single()
    if (angebot.error) throw angebot.error
    await chef.client.from('angebot_positionen').insert({ angebot_id: angebot.data.id, kurztext: 'Fliesen', menge: 12, einheit: 'm²', einzelpreis_cents: 8000 })
    const versand = await chef.client.rpc('angebot_versenden', { p_angebot_id: angebot.data.id })
    if (versand.error) throw versand.error
    angebotToken = (await chef.client.from('portal_links').select('token').eq('angebot_id', angebot.data.id).single()).data!.token
    const annahme = await chef.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data.id })
    if (annahme.error) throw annahme.error
    auftragId = annahme.data!
    auftragNummer = (await chef.client.from('auftraege').select('nummer').eq('id', auftragId).single()).data!.nummer!
  })

  describe('Freigabe', () => {
    it('ist Sache des Büros und bleibt im eigenen Betrieb', async () => {
      expect(fehlerVon(await monteur.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId }))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await fremd.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId }))).toMatch(/nicht gefunden/)
      expect((await anon().rpc('projektseite_freigeben', { p_auftrag_id: auftragId })).error).not.toBeNull()
      expect((await chef.client.from('portal_links').select('id').eq('auftrag_id', auftragId)).data).toEqual([])
    })

    it('legt Link und Einstellungen einmal an', async () => {
      const erster = await buero.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId })
      expect(erster.error).toBeNull()
      token = erster.data!
      expect(token.length).toBeGreaterThanOrEqual(32)
      expect((await buero.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId })).data).toBe(token)

      const links = await chef.client.from('portal_links').select('projekt, auftrag_id, widerrufen_am').eq('auftrag_id', auftragId)
      expect(links.data).toEqual([{ projekt: true, auftrag_id: auftragId, widerrufen_am: null }])
      // Preise zeigt die Seite erst auf Wunsch.
      expect((await chef.client.from('projektseiten').select('termine_zeigen, unterlagen_zeigen, hinweis').eq('auftrag_id', auftragId).single()).data).toEqual({
        termine_zeigen: true,
        unterlagen_zeigen: false,
        hinweis: null,
      })
      const verlauf = await chef.client.from('aktivitaeten').select('text').eq('auftrag_id', auftragId).like('text', 'Projektseite%')
      expect(verlauf.data).toEqual([{ text: `Projektseite zu ${auftragNummer} freigegeben` }])
    })

    it('hält die Einstellungen vom Monteur und von fremden Betrieben fern', async () => {
      expect((await monteur.client.from('projektseiten').select('auftrag_id')).data).toEqual([])
      expect((await fremd.client.from('projektseiten').select('auftrag_id')).data).toEqual([])
      expect((await monteur.client.from('projektseiten').update({ unterlagen_zeigen: true }).eq('auftrag_id', auftragId).select()).data).toEqual([])
      expect((await anon().from('projektseiten').select('auftrag_id')).error).not.toBeNull()
      // Ein Projektlink braucht einen Auftrag.
      let fehler = ''
      try {
        await sql(`update public.portal_links set projekt = true where token = $1`, [angebotToken])
      } catch (e) {
        fehler = String((e as Error).message)
      }
      expect(fehler).toMatch(/portal_links_projekt_check/)
    })
  })

  describe('Was der Kunde sieht', () => {
    it('zeigt Auftrag, Betrieb und Hinweis, aber keine Preise und nichts Internes', async () => {
      await chef.client.from('projektseiten').update({ hinweis: '  Bitte den Flur bis Montag freiräumen.  ' }).eq('auftrag_id', auftragId)
      const a = (await ansicht(token))!
      expect(a.art).toBe('projekt')
      expect(a.auftrag).toMatchObject({ nummer: auftragNummer, titel: 'Bad sanieren', status: 'geplant' })
      expect(a.kunde).toEqual({ name: 'Petra Wagner' })
      expect(a.hinweis).toBe('Bitte den Flur bis Montag freiräumen.')
      // Ausgeblendet ist null, nicht die leere Liste: Die Seite lässt den Abschnitt dann ganz weg.
      expect(a.unterlagen).toBeNull()
      expect(a.termine).toEqual([])
      expect(a.protokolle).toEqual([])
      // Kontakt ja, Steuer- und Bankdaten nein.
      expect(Object.keys(a.betrieb).sort()).toEqual(['email', 'inhaber', 'name', 'ort', 'plz', 'strasse', 'telefon', 'website'])
      const text = JSON.stringify(a)
      expect(text).not.toMatch(/cents|iban|steuernummer|kostensatz/i)
    })

    it('nennt nur kommende Einsätze und nur die Zeit', async () => {
      const termin = (art: 'einsatz' | 'besichtigung', beginn: string, ende: string, titel: string) =>
        chef.client.from('termine').insert({ art, auftrag_id: auftragId, titel, notiz: 'Schlüssel liegt beim Nachbarn Müller', beginn, ende })
      expect((await termin('einsatz', '2020-03-02T07:00:00Z', '2020-03-02T15:00:00Z', 'Längst vorbei')).error).toBeNull()
      expect((await termin('einsatz', '2099-03-03T07:00:00Z', '2099-03-03T15:00:00Z', 'Zweiter Tag')).error).toBeNull()
      expect((await termin('einsatz', '2099-03-02T07:00:00Z', '2099-03-02T15:00:00Z', 'Erster Tag, Kunde schwierig')).error).toBeNull()
      expect((await termin('besichtigung', '2099-03-01T07:00:00Z', '2099-03-01T08:00:00Z', 'Besichtigung')).error).toBeNull()

      const a = (await ansicht(token))!
      expect(a.termine).toEqual([
        { beginn: '2099-03-02T07:00:00+00:00', ende: '2099-03-02T15:00:00+00:00', ganztaegig: false },
        { beginn: '2099-03-03T07:00:00+00:00', ende: '2099-03-03T15:00:00+00:00', ganztaegig: false },
      ])
      expect(JSON.stringify(a)).not.toMatch(/Nachbarn|schwierig/)

      // Der geplante Zeitraum ist eine Zusage: Er steht und fällt mit den Terminen.
      await chef.client.from('auftraege').update({ ende_geplant: '2099-03-06' }).eq('id', auftragId)
      expect((await ansicht(token))!.auftrag).toMatchObject({ beginn: '2020-03-02', ende: '2099-03-06', abgeschlossen_am: null })

      await chef.client.from('projektseiten').update({ termine_zeigen: false }).eq('auftrag_id', auftragId)
      const ohne = (await ansicht(token))!
      expect(ohne.termine).toBeNull()
      expect(ohne.auftrag).toMatchObject({ beginn: null, ende: null })
    })

    it('zeigt ein Protokoll erst nach Abschluss und Freigabe durch das Büro', async () => {
      // Schon beim Anlegen freigegeben? Das nimmt die Datenbank nicht ab.
      const p = await monteur.client
        .from('protokolle')
        .insert({
          auftrag_id: auftragId,
          kunde_id: kundeId,
          titel: 'Abnahme Bad',
          portal_sichtbar: true,
          felder: [{ schluessel: 'dicht', label: 'Dichtheit geprüft', typ: 'ja_nein' }],
          werte: { dicht: true },
          mit_maengelliste: true,
          maengel: [{ id: 'm1', beschreibung: 'Silikonfuge nacharbeiten', behoben: false, mangel_id: '00000000-0000-4000-8000-000000000001' }],
        })
        .select('id, portal_sichtbar')
        .single()
      expect(p.error).toBeNull()
      expect(p.data!.portal_sichtbar).toBe(false)
      const id = p.data!.id
      // Auch das Büro gibt keinen Entwurf frei.
      expect((await chef.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', id).select('portal_sichtbar').single()).data).toEqual({ portal_sichtbar: false })
      expect((await ansicht(token))!.protokolle).toEqual([])

      // Abschließen und im selben Zug freigeben geht nicht, auch nicht fürs Büro.
      const zu = await chef.client
        .from('protokolle')
        .update({ status: 'abgeschlossen', portal_sichtbar: true, monteur_name: 'Mo Test', kunde_name: 'Petra Wagner', kunde_unterschrift: 'data:image/png;base64,iVBORw0KGgo=' })
        .eq('id', id)
        .select('status, portal_sichtbar')
        .single()
      expect(zu.data).toEqual({ status: 'abgeschlossen', portal_sichtbar: false })
      expect((await ansicht(token))!.protokolle).toEqual([])
      expect(fehlerVon(await monteur.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', id))).toMatch(/Büro/)

      expect((await buero.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', id)).error).toBeNull()
      const sichtbar = (await ansicht(token))!.protokolle
      expect(sichtbar).toHaveLength(1)
      expect(sichtbar[0]).toMatchObject({
        titel: 'Abnahme Bad',
        werte: { dicht: true },
        mit_maengelliste: true,
        kunde_name: 'Petra Wagner',
        kunde_unterschrift: 'data:image/png;base64,iVBORw0KGgo=',
      })

      // Der Verweis auf den Mangel am Auftrag bleibt im Betrieb.
      expect(sichtbar[0].maengel).toEqual([{ id: 'm1', beschreibung: 'Silikonfuge nacharbeiten', behoben: false }])

      // Wieder geöffnet ist es weg und bleibt weg, bis das Büro es neu freigibt.
      expect((await chef.client.from('protokolle').update({ status: 'entwurf' }).eq('id', id).select('portal_sichtbar').single()).data).toEqual({ portal_sichtbar: false })
      expect((await ansicht(token))!.protokolle).toEqual([])
      await monteur.client.from('protokolle').update({ status: 'abgeschlossen' }).eq('id', id)
      expect((await ansicht(token))!.protokolle).toEqual([])
      await buero.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', id)
      expect((await ansicht(token))!.protokolle).toHaveLength(1)
    })

    it('zeigt keine Protokolle anderer Aufträge', async () => {
      const anderer = await chef.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Küche streichen' }).select('id').single()
      const p = await chef.client.from('protokolle').insert({ auftrag_id: anderer.data!.id, titel: 'Abnahme Küche', status: 'abgeschlossen' }).select('id').single()
      expect((await chef.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', p.data!.id)).error).toBeNull()
      const titel = (await ansicht(token))!.protokolle.map((x: Ansicht) => x.titel)
      expect(titel).toEqual(['Abnahme Bad'])
    })

    it('führt Unterlagen nur auf Wunsch und nur mit gültigem Link', async () => {
      const r = await chef.client.from('rechnungen').insert({ kunde_id: kundeId, auftrag_id: auftragId, titel: 'Bad sanieren' }).select('id').single()
      await chef.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Fliesen', menge: 12, einheit: 'm²', einzelpreis_cents: 8000 })
      const nummer = (await chef.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).data!
      // Eine zweite Rechnung ohne Kundenlink taucht nicht auf.
      const ohne = await chef.client.from('rechnungen').insert({ kunde_id: kundeId, auftrag_id: auftragId }).select('id').single()
      await chef.client.from('rechnung_positionen').insert({ rechnung_id: ohne.data!.id, kurztext: 'Anfahrt', einzelpreis_cents: 4500 })
      await chef.client.rpc('rechnung_festschreiben', { p_rechnung_id: ohne.data!.id })
      const rechnungToken = (await chef.client.rpc('rechnung_portal_link', { p_rechnung_id: r.data!.id })).data!

      expect((await ansicht(token))!.unterlagen).toBeNull()
      expect((await buero.client.from('projektseiten').update({ unterlagen_zeigen: true }).eq('auftrag_id', auftragId)).error).toBeNull()
      const u = (await ansicht(token))!.unterlagen as Ansicht[]
      expect(u.map((x) => [x.art, x.token])).toEqual(
        expect.arrayContaining([
          ['angebot', angebotToken],
          ['rechnung', rechnungToken],
        ]),
      )
      expect(u).toHaveLength(2)
      expect(u.find((x) => x.art === 'rechnung')).toMatchObject({ nummer, titel: 'Bad sanieren' })
      expect(Object.keys(u[0]).sort()).toEqual(['art', 'datum', 'nummer', 'titel', 'token'])
      // Der Link aus der Liste führt zur Rechnung.
      expect((await ansicht(rechnungToken))!.art).toBe('rechnung')

      // Gesperrte und abgelaufene Links fallen heraus.
      await chef.client.from('portal_links').update({ widerrufen_am: new Date().toISOString() }).eq('token', rechnungToken)
      await sql(`update public.portal_links set gueltig_bis = now() - interval '1 day' where token = $1`, [angebotToken])
      expect((await ansicht(token))!.unterlagen).toEqual([])
    })
  })

  describe('Neben dem Abschlussbericht', () => {
    it('hat der Bericht seinen eigenen Link', async () => {
      expect(fehlerVon(await chef.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId }))).toMatch(/Schreib erst den Bericht/)
      expect((await chef.client.from('abschlussberichte').insert({ auftrag_id: auftragId, zusammenfassung: 'Bad ist fertig.' })).error).toBeNull()
      const berichtToken = (await chef.client.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId })).data!
      expect(berichtToken).not.toBe(token)
      expect((await ansicht(berichtToken))!.art).toBe('bericht')
      expect((await ansicht(token))!.art).toBe('projekt')
      // Die Projektseite bleibt, wie sie war, und führt den Bericht als Unterlage.
      expect((await buero.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId })).data).toBe(token)
      const u = (await ansicht(token))!.unterlagen as Ansicht[]
      expect(u.map((x) => [x.art, x.token])).toEqual([['bericht', berichtToken]])
    })
  })

  describe('Zugriffe, Sperren, Lesemodus', () => {
    it('zählt die Aufrufe des Kunden, nicht die Vorschau aus dem Büro', async () => {
      const vorher = (await chef.client.from('portal_links').select('aufrufe').eq('token', token).single()).data!.aufrufe
      expect(vorher).toBeGreaterThan(0)
      expect(((await buero.client.rpc('portal_ansicht', { p_token: token })).data as Ansicht).art).toBe('projekt')
      expect((await chef.client.from('portal_links').select('aufrufe').eq('token', token).single()).data!.aufrufe).toBe(vorher)
      const geoeffnet = await chef.client.from('aktivitaeten').select('text').eq('auftrag_id', auftragId).like('text', 'Kunde hat die Projektseite%')
      expect(geoeffnet.data).toHaveLength(1)
    })

    it('zeigt nach dem Sperren nichts mehr und legt auf Wunsch einen neuen Link an', async () => {
      expect((await buero.client.from('portal_links').update({ widerrufen_am: new Date().toISOString() }).eq('token', token)).error).toBeNull()
      expect(await ansicht(token)).toBeNull()
      const neu = (await buero.client.rpc('projektseite_freigeben', { p_auftrag_id: auftragId })).data!
      expect(neu).not.toBe(token)
      expect((await ansicht(neu))!.art).toBe('projekt')
      token = neu
    })

    it('verschwindet mit dem Auftrag im Papierkorb und lässt sich im Lesemodus nicht freigeben', async () => {
      const zweiter = await chef.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Flur streichen' }).select('id').single()
      const t = (await chef.client.rpc('projektseite_freigeben', { p_auftrag_id: zweiter.data!.id })).data!
      expect((await ansicht(t))!.auftrag.titel).toBe('Flur streichen')
      await sql(`update public.auftraege set archiviert_am = now() where id = $1`, [zweiter.data!.id])
      expect(await ansicht(t)).toBeNull()

      await sql(`update public.abos set status = 'abgelaufen', test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [chef.betriebId])
      const dritter = await sql<{ id: string }>(`insert into public.auftraege (betrieb_id, kunde_id, titel) values ($1, $2, 'Nach dem Test') returning id`, [chef.betriebId, kundeId])
      expect(fehlerVon(await chef.client.rpc('projektseite_freigeben', { p_auftrag_id: dritter[0].id }))).toMatch(/Lesemodus/)
      // Der Kunde kann seine Seite weiter lesen.
      expect((await ansicht(token))!.art).toBe('projekt')
    })
  })
})
