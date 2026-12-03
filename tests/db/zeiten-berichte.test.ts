import { beforeAll, describe, expect, it } from 'vitest'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, type TestBetrieb } from './helfer'

// Zeiten mit Freigabe, Zeit auf Position, Tagesbericht mit Unterschrift,
// Tagesrouten.

const UNTERSCHRIFT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

describe('Zeiten, Tagesbericht, Tagesrouten', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let kollege: TestBetrieb
  let fremd: TestBetrieb
  let auftragId: string
  let andererAuftragId: string
  let positionId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    kollege = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    const kundeId = (await kundeAnlegen(chef.client)).id
    const angebot = await chef.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Treppenhaus' }).select('id').single()
    if (angebot.error) throw angebot.error
    const positionen = await chef.client
      .from('angebot_positionen')
      .insert([
        { angebot_id: angebot.data.id, sortierung: 1, kurztext: 'Wände spachteln', menge: 16, einheit: 'Std', einzelpreis_cents: 5800 },
        { angebot_id: angebot.data.id, sortierung: 2, kurztext: 'Geländer lackieren', menge: 8, einheit: 'Std', einzelpreis_cents: 5800, optional: true },
      ], { defaultToNull: false })
      .select('id, kurztext')
    if (positionen.error) throw positionen.error
    positionId = positionen.data.find((p) => p.kurztext === 'Wände spachteln')!.id
    const annahme = await chef.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data.id })
    if (annahme.error) throw annahme.error
    auftragId = annahme.data!
    const anderer = await chef.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Keller' }).select('id').single()
    andererAuftragId = anderer.data!.id
  })

  describe('Freigabe', () => {
    let zeitId: string

    it('lässt den Monteur einreichen und zurückholen, aber nicht freigeben', async () => {
      const neu = await monteur.client
        .from('zeiten')
        .insert({ auftrag_id: auftragId, beginn: '2026-11-02T07:00:00+01:00', ende: '2026-11-02T15:30:00+01:00', pause_minuten: 30, taetigkeit: 'Spachteln' })
        .select('id, status, minuten')
        .single()
      expect(neu.data).toMatchObject({ status: 'offen', minuten: 480 })
      zeitId = neu.data!.id

      expect((await monteur.client.from('zeiten').update({ status: 'eingereicht' }).eq('id', zeitId)).error).toBeNull()
      expect(fehlerVon(await monteur.client.from('zeiten').update({ pause_minuten: 0 }).eq('id', zeitId))).toMatch(/eingereicht/)
      expect(fehlerVon(await monteur.client.from('zeiten').delete().eq('id', zeitId))).toMatch(/eingereicht/)
      expect(fehlerVon(await monteur.client.from('zeiten').update({ status: 'freigegeben' }).eq('id', zeitId))).toMatch(/nur das Büro/)

      expect((await monteur.client.from('zeiten').update({ status: 'offen' }).eq('id', zeitId)).error).toBeNull()
      expect((await monteur.client.from('zeiten').update({ pause_minuten: 45, status: 'eingereicht' }).eq('id', zeitId)).error).toBeNull()
    })

    it('hält freigegebene Zeiten fest, bis das Büro die Freigabe zurücknimmt', async () => {
      const frei = await chef.client.from('zeiten').update({ status: 'freigegeben' }).eq('id', zeitId).select('status, freigegeben_am, freigegeben_von').single()
      expect(frei.data).toMatchObject({ status: 'freigegeben', freigegeben_von: chef.mitarbeiterId })
      expect(frei.data!.freigegeben_am).not.toBeNull()

      expect(fehlerVon(await chef.client.from('zeiten').update({ pause_minuten: 0 }).eq('id', zeitId))).toMatch(/freigegeben/)
      expect(fehlerVon(await chef.client.from('zeiten').delete().eq('id', zeitId))).toMatch(/freigegeben/)
      expect(fehlerVon(await monteur.client.from('zeiten').update({ status: 'offen' }).eq('id', zeitId))).toMatch(/nur das Büro/)

      const offen = await chef.client.from('zeiten').update({ status: 'offen', pause_minuten: 30 }).eq('id', zeitId).select('status, freigegeben_am, minuten').single()
      expect(offen.data).toEqual({ status: 'offen', freigegeben_am: null, minuten: 480 })
    })

    it('reicht keine laufende Uhr ein und gibt nicht beim Anlegen frei', async () => {
      const uhr = await kollege.client.from('zeiten').insert({ auftrag_id: auftragId }).select('id').single()
      expect(fehlerVon(await kollege.client.from('zeiten').update({ status: 'eingereicht' }).eq('id', uhr.data!.id))).toMatch(/zeiten_laufend_offen_check/)
      await kollege.client.from('zeiten').delete().eq('id', uhr.data!.id)
      const direkt = await monteur.client.from('zeiten').insert({
        auftrag_id: auftragId, beginn: '2026-11-03T07:00:00+01:00', ende: '2026-11-03T09:00:00+01:00', status: 'freigegeben',
      })
      expect(fehlerVon(direkt)).toMatch(/nur das Büro/)
    })
  })

  describe('Zeit auf Position', () => {
    it('zeigt Monteuren die Positionen des Auftrags ohne Preise', async () => {
      const liste = await monteur.client.rpc('auftrag_positionen', { p_auftrag_id: auftragId })
      expect(liste.error).toBeNull()
      expect(liste.data).toHaveLength(1)
      expect(liste.data![0]).toMatchObject({ id: positionId, kurztext: 'Wände spachteln', einheit: 'Std', stunden_ist: 0 })
      expect(Object.keys(liste.data![0])).not.toContain('einzelpreis_cents')
      expect((await fremd.client.rpc('auftrag_positionen', { p_auftrag_id: auftragId })).data).toEqual([])
    })

    it('bucht nur auf Positionen des eigenen Auftrags', async () => {
      const falsch = await monteur.client.from('zeiten').insert({
        auftrag_id: andererAuftragId, beginn: '2026-11-04T07:00:00+01:00', ende: '2026-11-04T11:00:00+01:00', angebot_position_id: positionId,
      })
      expect(fehlerVon(falsch)).toMatch(/gehört nicht zu diesem Auftrag/)
      const richtig = await monteur.client.from('zeiten').insert({
        auftrag_id: auftragId, beginn: '2026-11-04T07:00:00+01:00', ende: '2026-11-04T11:00:00+01:00', angebot_position_id: positionId,
      })
      expect(richtig.error).toBeNull()
      const liste = await chef.client.rpc('auftrag_positionen', { p_auftrag_id: auftragId })
      expect(liste.data![0].stunden_ist).toBe(4)
    })
  })

  describe('Tagesbericht', () => {
    let berichtId: string

    beforeAll(async () => {
      await chef.client.from('zeiten').insert({
        auftrag_id: auftragId, mitarbeiter_id: kollege.mitarbeiterId, beginn: '2026-11-05T07:00:00+01:00', ende: '2026-11-05T12:00:00+01:00', taetigkeit: 'Abkleben',
      })
      await monteur.client.from('zeiten').insert({
        auftrag_id: auftragId, beginn: '2026-11-05T07:00:00+01:00', ende: '2026-11-05T15:00:00+01:00', pause_minuten: 30, taetigkeit: 'Spachteln',
      })
      await monteur.client.from('material_buchungen').insert({
        auftrag_id: auftragId, bezeichnung: 'Spachtelmasse', menge: 2, einheit: 'Sack', datum: '2026-11-05', erstellt_von: monteur.mitarbeiterId,
      })
    })

    it('zeigt Stunden aller Kollegen und das Material des Tages', async () => {
      const vorschau = await monteur.client.rpc('tagesbericht_vorschau', { p_auftrag_id: auftragId, p_datum: '2026-11-05' })
      const daten = vorschau.data as Record<string, any>
      // Beide beginnen um sieben und heißen gleich: Die Reihenfolge untereinander ist offen.
      const zeiten = daten.zeiten.map((z: any) => [z.name, z.minuten]).sort((x: [string, number], y: [string, number]) => x[1] - y[1])
      expect(zeiten).toEqual([['Mo Test', 300], ['Mo Test', 450]])
      expect(daten.minuten).toBe(750)
      expect(daten.material).toEqual([{ bezeichnung: 'Spachtelmasse', menge: 2, einheit: 'Sack' }])
      expect(fehlerVon(await fremd.client.rpc('tagesbericht_vorschau', { p_auftrag_id: auftragId, p_datum: '2026-11-05' }))).toMatch(/nicht gefunden/)
    })

    it('schließt nur mit Unterschrift ab und hält den Stand fest', async () => {
      const neu = await monteur.client
        .from('tagesberichte')
        .insert({ auftrag_id: auftragId, datum: '2026-11-05', arbeiten: 'Wände im 1. OG gespachtelt.', erstellt_von: monteur.mitarbeiterId })
        .select('id, status')
        .single()
      expect(neu.data?.status).toBe('entwurf')
      berichtId = neu.data!.id

      expect(fehlerVon(await monteur.client.from('tagesberichte').update({ status: 'abgeschlossen' }).eq('id', berichtId))).toMatch(/Unterschrift/)
      expect(fehlerVon(await monteur.client.rpc('tagesbericht_abschliessen', {
        p_tagesbericht_id: berichtId, p_monteur_name: 'Mo Test', p_monteur_unterschrift: null as unknown as string,
      }))).toMatch(/Unterschrift/)
      expect(fehlerVon(await monteur.client.rpc('tagesbericht_abschliessen', {
        p_tagesbericht_id: berichtId, p_monteur_name: 'Mo Test', p_monteur_unterschrift: 'https://boese.example/x.png',
      }))).toMatch(/check constraint/)
      expect(fehlerVon(await fremd.client.rpc('tagesbericht_abschliessen', {
        p_tagesbericht_id: berichtId, p_monteur_name: 'Fremd', p_monteur_unterschrift: UNTERSCHRIFT,
      }))).toMatch(/nicht gefunden/)

      const fertig = await monteur.client.rpc('tagesbericht_abschliessen', {
        p_tagesbericht_id: berichtId, p_monteur_name: 'Mo Test', p_monteur_unterschrift: UNTERSCHRIFT,
        p_kunde_name: 'P. Wagner', p_kunde_unterschrift: UNTERSCHRIFT,
      })
      expect(fertig.error).toBeNull()
      expect(fertig.data).toMatchObject({ status: 'abgeschlossen', kunde_name: 'P. Wagner' })
      expect((fertig.data!.inhalt as Record<string, any>).minuten).toBe(750)
    })

    it('bleibt danach, wie er unterschrieben wurde', async () => {
      // Eine spätere Zeit ändert den unterschriebenen Bericht nicht.
      await chef.client.from('zeiten').insert({
        auftrag_id: auftragId, mitarbeiter_id: kollege.mitarbeiterId, beginn: '2026-11-05T13:00:00+01:00', ende: '2026-11-05T15:00:00+01:00',
      })
      const stand = await chef.client.from('tagesberichte').select('inhalt').eq('id', berichtId).single()
      expect((stand.data!.inhalt as Record<string, any>).minuten).toBe(750)

      expect(fehlerVon(await monteur.client.from('tagesberichte').update({ arbeiten: 'Nachträglich geändert' }).eq('id', berichtId))).toMatch(/abgeschlossen/)
      expect(fehlerVon(await monteur.client.from('tagesberichte').update({ status: 'entwurf' }).eq('id', berichtId))).toMatch(/nur das Büro/)
      expect((await monteur.client.from('tagesberichte').delete().eq('id', berichtId).select()).data).toEqual([])

      const offen = await chef.client.from('tagesberichte').update({ status: 'entwurf' }).eq('id', berichtId).select('status, inhalt, abgeschlossen_am').single()
      expect(offen.data).toEqual({ status: 'entwurf', inhalt: null, abgeschlossen_am: null })
      expect((await fremd.client.from('tagesberichte').select('id')).data).toEqual([])
    })
  })

  describe('Tagesrouten', () => {
    it('plant der Monteur für sich, das Büro für alle', async () => {
      const eigene = await monteur.client.from('tagesrouten').insert({ mitarbeiter_id: monteur.mitarbeiterId, datum: '2026-11-06', reihenfolge: [auftragId] })
      expect(eigene.error).toBeNull()
      const fuerAnderen = await monteur.client.from('tagesrouten').insert({ mitarbeiter_id: kollege.mitarbeiterId, datum: '2026-11-06' })
      expect(fehlerVon(fuerAnderen)).toMatch(/row-level security/)
      expect((await kollege.client.from('tagesrouten').select('id')).data).toEqual([])
      expect((await chef.client.from('tagesrouten').insert({ mitarbeiter_id: kollege.mitarbeiterId, datum: '2026-11-06' })).error).toBeNull()
      expect((await chef.client.from('tagesrouten').select('id')).data).toHaveLength(2)
      expect((await fremd.client.from('tagesrouten').select('id')).data).toEqual([])
      expect(fehlerVon(await monteur.client.from('tagesrouten').insert({ mitarbeiter_id: monteur.mitarbeiterId, datum: '2026-11-06' }))).toMatch(/duplicate key/)
    })
  })
})
