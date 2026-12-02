import { beforeAll, describe, expect, it } from 'vitest'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Fahrzeuge, Subunternehmer, Protokolle, Gewährleistung und die Regel, dass
// Dateien zu Büro-Vorgängen beim Büro bleiben.

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const bild = () => new Blob([PNG], { type: 'image/png' })

describe('Baustelle erweitert', () => {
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
    const auftrag = await chef.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Bad sanieren' }).select('id').single()
    if (auftrag.error) throw auftrag.error
    auftragId = auftrag.data.id
  })

  describe('Fahrzeuge', () => {
    let fahrzeugId: string

    it('legt das Büro an, der Monteur sieht sie nur', async () => {
      const neu = await chef.client
        .from('fahrzeuge')
        .insert({ name: 'Sprinter 1', kennzeichen: 'MA-PL 101', pruefung_bis: '2027-03-31' })
        .select('id, art, status')
        .single()
      expect(neu.data).toMatchObject({ art: 'fahrzeug', status: 'verfuegbar' })
      fahrzeugId = neu.data!.id
      expect((await monteur.client.from('fahrzeuge').select('id')).data).toHaveLength(1)
      expect(fehlerVon(await monteur.client.from('fahrzeuge').insert({ name: 'Eingeschleust' }))).toMatch(/row-level security/)
      expect((await monteur.client.from('fahrzeuge').update({ status: 'ausgemustert' }).eq('id', fahrzeugId).select()).data).toEqual([])
    })

    it('bleibt für andere Betriebe unsichtbar und nicht verknüpfbar', async () => {
      expect((await fremd.client.from('fahrzeuge').select('id')).data).toEqual([])
      const termin = await fremd.client.from('termine').insert({
        titel: 'Fremdes Fahrzeug',
        beginn: '2027-01-11T07:00:00Z',
        ende: '2027-01-11T15:00:00Z',
        fahrzeug_id: fahrzeugId,
      })
      expect(fehlerVon(termin)).toMatch(/foreign key/)
    })

    it('lässt sich auf der Plantafel einem Termin zuweisen, Urlaub ist eine eigene Art', async () => {
      const termin = await chef.client
        .from('termine')
        .insert({ titel: 'Bad Meier', auftrag_id: auftragId, beginn: '2027-01-11T07:00:00Z', ende: '2027-01-11T15:00:00Z', fahrzeug_id: fahrzeugId })
        .select('id, fahrzeug_id')
        .single()
      expect(termin.data?.fahrzeug_id).toBe(fahrzeugId)
      const urlaub = await chef.client
        .from('termine')
        .insert({ titel: 'Urlaub', art: 'urlaub', beginn: '2027-02-01T00:00:00Z', ende: '2027-02-05T23:59:00Z', ganztaegig: true })
        .select('art')
        .single()
      expect(urlaub.data?.art).toBe('urlaub')
      // Fahrzeug weg: der Termin bleibt, nur die Zuweisung geht.
      expect((await chef.client.from('fahrzeuge').delete().eq('id', fahrzeugId)).error).toBeNull()
      expect((await chef.client.from('termine').select('fahrzeug_id').eq('id', termin.data!.id).single()).data?.fahrzeug_id).toBeNull()
    })
  })

  describe('Subunternehmer', () => {
    let subId: string

    it('führt das Büro mit Nachweisen und Einsätzen', async () => {
      const sub = await chef.client.from('subunternehmer').insert({ name: 'Fliesen Krause', gewerk: 'Fliesenleger', stundensatz_cents: 5200 }).select('id').single()
      expect(sub.error).toBeNull()
      subId = sub.data!.id
      const nachweis = await chef.client
        .from('subunternehmer_nachweise')
        .insert({ subunternehmer_id: subId, art: 'freistellung_48b', ausgestellt_am: '2026-01-10', gueltig_bis: '2026-12-31' })
        .select('id')
        .single()
      expect(nachweis.error).toBeNull()
      const verdreht = await chef.client.from('subunternehmer_nachweise').insert({ subunternehmer_id: subId, art: 'a1', ausgestellt_am: '2026-05-01', gueltig_bis: '2026-01-01' })
      expect(fehlerVon(verdreht)).toMatch(/check constraint/)
      const einsatz = await chef.client
        .from('subunternehmer_einsaetze')
        .insert({ subunternehmer_id: subId, auftrag_id: auftragId, bezeichnung: 'Fliesen Bad', soll_cents: 240000 })
        .select('status')
        .single()
      expect(einsatz.data?.status).toBe('geplant')
    })

    it('zeigt dem Monteur nichts davon', async () => {
      expect((await monteur.client.from('subunternehmer').select('id')).data).toEqual([])
      expect((await monteur.client.from('subunternehmer_nachweise').select('id')).data).toEqual([])
      expect((await monteur.client.from('subunternehmer_einsaetze').select('id')).data).toEqual([])
      expect(fehlerVon(await monteur.client.from('subunternehmer').insert({ name: 'Eingeschleust' }))).toMatch(/row-level security/)
    })

    it('trennt Betriebe und löscht keinen Subunternehmer mit Einsätzen', async () => {
      expect((await fremd.client.from('subunternehmer').select('id')).data).toEqual([])
      const eingeschleust = await fremd.client.from('subunternehmer_nachweise').insert({ subunternehmer_id: subId, art: 'a1' })
      expect(fehlerVon(eingeschleust)).toMatch(/foreign key/)
      expect(fehlerVon(await chef.client.from('subunternehmer').delete().eq('id', subId))).toMatch(/subunternehmer_einsaetze_sub_fkey/)
      expect((await chef.client.from('subunternehmer').update({ aktiv: false }).eq('id', subId)).error).toBeNull()
    })
  })

  describe('Protokolle', () => {
    const felder = [
      { schluessel: 'druck', label: 'Prüfdruck', typ: 'zahl', einheit: 'bar', pflicht: true },
      { schluessel: 'dicht', label: 'Anlage dicht', typ: 'ja_nein', pflicht: true },
    ]
    let protokollId: string

    it('lässt den Monteur ein Protokoll ausfüllen und abschließen', async () => {
      const vorlage = await chef.client.from('protokoll_vorlagen').insert({ bezeichnung: 'Dichtheitsprüfung', gewerk: 'shk', felder }).select('id').single()
      expect(vorlage.error).toBeNull()
      expect(fehlerVon(await monteur.client.from('protokoll_vorlagen').insert({ bezeichnung: 'Eigene Vorlage' }))).toMatch(/row-level security/)

      const neu = await monteur.client
        .from('protokolle')
        .insert({ vorlage_id: vorlage.data!.id, auftrag_id: auftragId, kunde_id: kundeId, titel: 'Dichtheitsprüfung Bad', felder })
        .select('id, status, erstellt_von, abgeschlossen_am')
        .single()
      expect(neu.data).toMatchObject({ status: 'entwurf', erstellt_von: monteur.mitarbeiterId, abgeschlossen_am: null })
      protokollId = neu.data!.id

      // Als Unterschrift geht nur ein gezeichnetes PNG, keine fremde Bildadresse.
      for (const bild of ['https://example.test/pixel.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)']) {
        expect(fehlerVon(await monteur.client.from('protokolle').update({ kunde_unterschrift: bild }).eq('id', protokollId))).toMatch(/check constraint/)
      }

      const fertig = await monteur.client
        .from('protokolle')
        .update({
          werte: { druck: 6, dicht: true },
          maengel: [{ id: 'm1', beschreibung: 'Silikonfuge Wanne offen', behoben: false }],
          monteur_name: 'Mo Test',
          monteur_unterschrift: 'data:image/png;base64,iVBORw0KGgo=',
          status: 'abgeschlossen',
        })
        .eq('id', protokollId)
        .select('status, abgeschlossen_am')
        .single()
      expect(fertig.data?.status).toBe('abgeschlossen')
      expect(fertig.data?.abgeschlossen_am).not.toBeNull()
    })

    it('hält den Inhalt nach dem Abschluss fest, die Mängelliste lebt weiter', async () => {
      expect(fehlerVon(await monteur.client.from('protokolle').update({ werte: { druck: 9, dicht: true } }).eq('id', protokollId))).toMatch(/abgeschlossen/)
      const behoben = await monteur.client
        .from('protokolle')
        .update({ maengel: [{ id: 'm1', beschreibung: 'Silikonfuge Wanne offen', behoben: true }] })
        .eq('id', protokollId)
        .select('maengel')
        .single()
      expect(behoben.error).toBeNull()
      expect(fehlerVon(await monteur.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', protokollId))).toMatch(/Büro/)
      expect((await chef.client.from('protokolle').update({ portal_sichtbar: true }).eq('id', protokollId)).error).toBeNull()
    })

    it('öffnet nur das Büro wieder, und Monteure löschen nur eigene Entwürfe', async () => {
      expect(fehlerVon(await monteur.client.from('protokolle').update({ status: 'entwurf' }).eq('id', protokollId))).toMatch(/nur das Büro/)
      expect((await monteur.client.from('protokolle').delete().eq('id', protokollId).select()).data).toEqual([])
      const offen = await chef.client.from('protokolle').update({ status: 'entwurf' }).eq('id', protokollId).select('status, abgeschlossen_am').single()
      expect(offen.data).toEqual({ status: 'entwurf', abgeschlossen_am: null })

      const vomBuero = await chef.client.from('protokolle').insert({ titel: 'Abnahme', kunde_id: kundeId }).select('id').single()
      expect((await monteur.client.from('protokolle').delete().eq('id', vomBuero.data!.id).select()).data).toEqual([])
      const eigenes = await monteur.client.from('protokolle').insert({ titel: 'Verworfen' }).select('id').single()
      expect((await monteur.client.from('protokolle').delete().eq('id', eigenes.data!.id).select()).data).toHaveLength(1)
    })

    it('trennt Betriebe', async () => {
      expect((await fremd.client.from('protokolle').select('id')).data).toEqual([])
      expect((await fremd.client.from('protokoll_vorlagen').select('id')).data).toEqual([])
      expect((await fremd.client.from('protokolle').update({ titel: 'Gekapert' }).eq('id', protokollId).select()).data).toEqual([])
      expect(fehlerVon(await fremd.client.from('protokolle').insert({ titel: 'Fremd', auftrag_id: auftragId }))).toMatch(/foreign key/)
    })
  })

  describe('Gewährleistung', () => {
    it('zeigt Aufträge mit Abnahme und Einträge ohne Auftrag in einer Liste', async () => {
      await chef.client.from('auftraege').update({ abnahme_am: '2026-06-01', gewaehrleistung_ende: '2031-06-01' }).eq('id', auftragId)
      await chef.client.from('maengel').insert({ auftrag_id: auftragId, titel: 'Fuge reißt' })
      const hand = await chef.client
        .from('gewaehrleistungen')
        .insert({ kunde_id: kundeId, gegenstand: 'Heizung Altbau 2023', abnahme_am: '2023-09-15', grundlage: 'vob', frist_bis: '2027-09-15' })
        .select('id')
        .single()
      expect(hand.error).toBeNull()
      expect(fehlerVon(await chef.client.from('gewaehrleistungen').insert({ kunde_id: kundeId, gegenstand: 'Verdreht', abnahme_am: '2026-01-01', frist_bis: '2025-01-01' }))).toMatch(/check constraint/)

      const liste = await chef.client.from('gewaehrleistung_uebersicht').select('quelle, gegenstand, frist_bis, maengel_offen, kunde_name').order('frist_bis')
      expect(liste.data).toEqual([
        { quelle: 'manuell', gegenstand: 'Heizung Altbau 2023', frist_bis: '2027-09-15', maengel_offen: 0, kunde_name: 'Petra Wagner' },
        { quelle: 'auftrag', gegenstand: 'Bad sanieren', frist_bis: '2031-06-01', maengel_offen: 1, kunde_name: 'Petra Wagner' },
      ])
      expect((await monteur.client.from('gewaehrleistung_uebersicht').select('id')).data).toHaveLength(2)
      expect(fehlerVon(await monteur.client.from('gewaehrleistungen').insert({ kunde_id: kundeId, gegenstand: 'X', abnahme_am: '2026-01-01', frist_bis: '2028-01-01' }))).toMatch(/row-level security/)
      expect((await fremd.client.from('gewaehrleistung_uebersicht').select('id')).data).toEqual([])
    })
  })

  describe('Dateien zu Büro-Vorgängen', () => {
    it('bleiben für Monteure unsichtbar, in der Tabelle und im Speicher', async () => {
      const angebot = await chef.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Vertraulich' }).select('id').single()
      const pfad = `${chef.betriebId}/angebot/${angebot.data!.id}/kalkulation.png`
      expect((await chef.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png' })).error).toBeNull()
      const zeile = await chef.client
        .from('dateien')
        .insert({ pfad, name: 'kalkulation.png', mime: 'image/png', groesse: PNG.length, bezug: 'angebot', bezug_id: angebot.data!.id })
        .select('id')
        .single()
      expect(zeile.error).toBeNull()

      expect((await monteur.client.from('dateien').select('id').eq('bezug', 'angebot')).data).toEqual([])
      expect((await monteur.client.storage.from('dateien').download(pfad)).error).not.toBeNull()
      expect((await monteur.client.storage.from('dateien').createSignedUrl(pfad, 60)).error).not.toBeNull()
      expect((await chef.client.storage.from('dateien').download(pfad)).error).toBeNull()
    })

    it('lassen sich vom Monteur auch nicht anlegen', async () => {
      const bezugId = crypto.randomUUID()
      const pfad = `${chef.betriebId}/eingangsrechnung/${bezugId}/beleg.png`
      expect((await monteur.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png' })).error).not.toBeNull()
      const zeile = await monteur.client.from('dateien').insert({ pfad, name: 'beleg.png', bezug: 'eingangsrechnung', bezug_id: bezugId })
      expect(fehlerVon(zeile)).toMatch(/row-level security/)
    })

    it('verlangen, dass Pfad und Bezug zusammenpassen', async () => {
      // Sonst ließe sich eine Rechnung unter einem harmlosen Bezug ablegen.
      const bezugId = crypto.randomUUID()
      const getarnt = await chef.client
        .from('dateien')
        .insert({ pfad: `${chef.betriebId}/rechnung/${bezugId}/r.pdf`, name: 'r.pdf', bezug: 'auftrag', bezug_id: bezugId })
      expect(fehlerVon(getarnt)).toMatch(/dateien_pfad_bezug_check/)
    })

    it('räumt Dateien mit dem Protokoll ab und lässt Monteure Protokollfotos sehen', async () => {
      const protokoll = await monteur.client.from('protokolle').insert({ titel: 'Mit Foto' }).select('id').single()
      const pfad = `${chef.betriebId}/protokoll/${protokoll.data!.id}/foto.png`
      expect((await monteur.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png' })).error).toBeNull()
      const zeile = await monteur.client.from('dateien').insert({ pfad, name: 'foto.png', bezug: 'protokoll', bezug_id: protokoll.data!.id }).select('id').single()
      expect(zeile.error).toBeNull()
      expect((await chef.client.from('protokolle').delete().eq('id', protokoll.data!.id)).error).toBeNull()
      expect((await chef.client.from('dateien').select('id').eq('id', zeile.data!.id)).data).toEqual([])
    })
  })

  it('sperrt im Lesemodus auch die neuen Tabellen', async () => {
    const betrieb = await betriebAnlegen()
    await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [betrieb.betriebId])
    expect(fehlerVon(await betrieb.client.from('fahrzeuge').insert({ name: 'Zu spät' }))).toMatch(/row-level security/)
    expect(fehlerVon(await betrieb.client.from('subunternehmer').insert({ name: 'Zu spät' }))).toMatch(/row-level security/)
    expect(fehlerVon(await betrieb.client.from('protokolle').insert({ titel: 'Zu spät' }))).toMatch(/row-level security/)
  })
})
