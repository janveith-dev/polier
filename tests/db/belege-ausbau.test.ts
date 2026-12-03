import { beforeAll, describe, expect, it } from 'vitest'
import { belegSummen, prozentVon } from '../../src/lib/geld'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type Client, type TestBetrieb } from './helfer'

// Angebote und Rechnungen auf dem Stand der Produktion: Rabatt auf den Beleg,
// Unterpositionen, Alternativen, Vorlagen, Papierkorb, Teilrechnung,
// Gutschrift, Skonto, Einbehalt und der Verlauf je Rechnung.

async function angebot(client: Client, kundeId: string, titel = 'Bad sanieren') {
  const a = await client.from('angebote').insert({ kunde_id: kundeId, titel }).select().single()
  if (a.error) throw a.error
  return a.data
}

async function position(client: Client, angebotId: string, werte: Record<string, unknown>) {
  const p = await client
    .from('angebot_positionen')
    .insert({ angebot_id: angebotId, kurztext: 'Position', ...werte } as never)
    .select()
    .single()
  if (p.error) throw p.error
  return p.data
}

const summen = async (client: Client, angebotId: string) =>
  (await client.from('angebote').select('netto_cents, rabatt_cents, ust_cents, brutto_cents').eq('id', angebotId).single()).data!

describe('Angebot: Rabatt, Unterpositionen, Alternativen', () => {
  let b: TestBetrieb
  let kundeId: string

  beforeAll(async () => {
    b = await betriebAnlegen()
    kundeId = (await kundeAnlegen(b.client)).id
  })

  it('rechnet den Rabatt auf den Beleg wie der Editor, auch wenn er später kommt', async () => {
    const a = await angebot(b.client, kundeId)
    const zeilen = [
      { art: 'position' as const, menge: 12.5, einzelpreis_cents: 4590, rabatt_prozent: 0, ust_satz: 19, sortierung: 1 },
      { art: 'position' as const, menge: 3, einzelpreis_cents: 12999, rabatt_prozent: 10, ust_satz: 19, sortierung: 2 },
      { art: 'position' as const, menge: 7.333, einzelpreis_cents: 777, rabatt_prozent: 0, ust_satz: 7, sortierung: 3 },
      { art: 'position' as const, menge: 1, einzelpreis_cents: 50000, rabatt_prozent: 0, ust_satz: 19, sortierung: 4, optional: true },
    ]
    for (const z of zeilen) await position(b.client, a.id, z)
    const ohne = belegSummen(zeilen)
    expect(await summen(b.client, a.id)).toEqual({ netto_cents: ohne.netto, rabatt_cents: 0, ust_cents: ohne.ust, brutto_cents: ohne.brutto })

    for (const rabatt of [3, 12.75, 33.33]) {
      expect((await b.client.from('angebote').update({ rabatt_prozent: rabatt }).eq('id', a.id)).error).toBeNull()
      const mit = belegSummen(zeilen, rabatt)
      expect(await summen(b.client, a.id), `Rabatt ${rabatt}`).toEqual({
        netto_cents: mit.netto,
        rabatt_cents: mit.rabatt,
        ust_cents: mit.ust,
        brutto_cents: mit.brutto,
      })
    }
    // Eine neue Zeile rechnet den Rabatt gleich mit.
    const neu = { art: 'position' as const, menge: 2, einzelpreis_cents: 10001, rabatt_prozent: 0, ust_satz: 19, sortierung: 5 }
    await position(b.client, a.id, neu)
    const mit = belegSummen([...zeilen, neu], 33.33)
    expect((await summen(b.client, a.id)).brutto_cents).toBe(mit.brutto)
    expect(fehlerVon(await b.client.from('angebote').update({ rabatt_prozent: 101 }).eq('id', a.id))).toMatch(/check/)
  })

  it('führt Unterpositionen: eine Ebene, der Preis liegt unten, Bedarf vererbt sich', async () => {
    const a = await angebot(b.client, kundeId)
    const oben = await position(b.client, a.id, { sortierung: 1, kurztext: 'Bad komplett', menge: 1, einheit: 'psch', einzelpreis_cents: 99900 })
    const k1 = await position(b.client, a.id, { sortierung: 2, eltern_id: oben.id, kurztext: 'Fliesen legen', menge: 12, einheit: 'm²', einzelpreis_cents: 6500 })
    await position(b.client, a.id, { sortierung: 3, eltern_id: oben.id, kurztext: 'Silikonfugen', menge: 18, einheit: 'm', einzelpreis_cents: 450 })

    // Die Position darüber hat keinen eigenen Preis mehr.
    const obenJetzt = (await b.client.from('angebot_positionen').select('einzelpreis_cents, gesamt_cents').eq('id', oben.id).single()).data
    expect(obenJetzt).toEqual({ einzelpreis_cents: 0, gesamt_cents: 0 })
    expect((await summen(b.client, a.id)).netto_cents).toBe(12 * 6500 + 18 * 450)
    await b.client.from('angebot_positionen').update({ einzelpreis_cents: 5000 }).eq('id', oben.id)
    expect((await b.client.from('angebot_positionen').select('einzelpreis_cents').eq('id', oben.id).single()).data?.einzelpreis_cents).toBe(0)

    // Keine zweite Ebene, kein fremder Beleg, kein Titel als Unterposition.
    const tiefer = await b.client.from('angebot_positionen').insert({ angebot_id: a.id, eltern_id: k1.id, kurztext: 'zu tief' })
    expect(fehlerVon(tiefer)).toMatch(/eine Ebene tief/)
    const anderes = await angebot(b.client, kundeId, 'Anderes Angebot')
    const fremd = await b.client.from('angebot_positionen').insert({ angebot_id: anderes.id, eltern_id: oben.id, kurztext: 'fremd' })
    expect(fehlerVon(fremd)).toMatch(/eine Ebene tief/)
    const titel = await b.client.from('angebot_positionen').insert({ angebot_id: a.id, eltern_id: oben.id, art: 'titel', kurztext: 'Titel' })
    expect(titel.error).not.toBeNull()

    // Bedarf an der Position gilt für alles darunter, die Summe fällt weg.
    expect((await b.client.from('angebot_positionen').update({ optional: true }).eq('id', oben.id)).error).toBeNull()
    const kinder = (await b.client.from('angebot_positionen').select('optional').eq('eltern_id', oben.id)).data
    expect(kinder).toEqual([{ optional: true }, { optional: true }])
    expect((await summen(b.client, a.id)).netto_cents).toBe(0)
    await b.client.from('angebot_positionen').update({ optional: false }).eq('id', oben.id)
    expect((await summen(b.client, a.id)).netto_cents).toBe(12 * 6500 + 18 * 450)

    // Mit der Position gehen ihre Unterpositionen.
    expect((await b.client.from('angebot_positionen').delete().eq('id', oben.id)).error).toBeNull()
    expect((await b.client.from('angebot_positionen').select('id').eq('angebot_id', a.id)).data).toEqual([])
    expect((await summen(b.client, a.id)).netto_cents).toBe(0)
  })

  it('kennt Alternativpositionen nur als Positionen außerhalb der Summe', async () => {
    const a = await angebot(b.client, kundeId)
    await position(b.client, a.id, { sortierung: 1, kurztext: 'Standardfliese', menge: 10, einzelpreis_cents: 4000 })
    await position(b.client, a.id, { sortierung: 2, kurztext: 'Alternative: Feinsteinzeug', menge: 10, einzelpreis_cents: 6500, optional: true, alternativ: true })
    expect((await summen(b.client, a.id)).netto_cents).toBe(40000)
    const falsch = await b.client.from('angebot_positionen').insert({ angebot_id: a.id, kurztext: 'falsch', alternativ: true })
    expect(fehlerVon(falsch)).toMatch(/alternativ/)
  })

  it('kopiert ein Angebot samt Aufbau und Rabatt in einen neuen Entwurf', async () => {
    const a = await angebot(b.client, kundeId, 'Vorlage Bad')
    await position(b.client, a.id, { sortierung: 1, art: 'titel', kurztext: 'Fliesen' })
    const oben = await position(b.client, a.id, { sortierung: 2, kurztext: 'Wand', menge: 1, einheit: 'psch' })
    await position(b.client, a.id, { sortierung: 3, eltern_id: oben.id, kurztext: 'Fliesen legen', menge: 8, einzelpreis_cents: 6500, ek_cents: 2100, aufschlag_prozent: 25, minuten: 45 })
    await position(b.client, a.id, { sortierung: 4, kurztext: 'Alternative', menge: 8, einzelpreis_cents: 9000, optional: true, alternativ: true })
    await b.client.from('angebote').update({ rabatt_prozent: 5 }).eq('id', a.id)
    const original = await summen(b.client, a.id)

    const kopie = await b.client.rpc('angebot_kopieren', { p_angebot_id: a.id })
    expect(kopie.error).toBeNull()
    expect(kopie.data).not.toBe(a.id)
    const neu = (await b.client.from('angebote').select('nummer, status, rabatt_prozent').eq('id', kopie.data!).single()).data!
    expect(neu.status).toBe('entwurf')
    expect(neu.rabatt_prozent).toBe(5)
    expect(neu.nummer).not.toBe(a.nummer)
    expect(await summen(b.client, kopie.data!)).toEqual(original)
    const zeilen = (await b.client.from('angebot_positionen').select('id, eltern_id, kurztext, minuten, alternativ').eq('angebot_id', kopie.data!).order('sortierung')).data!
    expect(zeilen.map((z) => z.kurztext)).toEqual(['Fliesen', 'Wand', 'Fliesen legen', 'Alternative'])
    expect(zeilen[2].eltern_id).toBe(zeilen[1].id)
    expect(zeilen[2].eltern_id).not.toBe(oben.id)
    expect(zeilen[2].minuten).toBe(45)
    expect(zeilen[3].alternativ).toBe(true)

    const monteur = await kollegeAnlegen(b, 'monteur')
    expect((await monteur.client.rpc('angebot_kopieren', { p_angebot_id: a.id })).error).not.toBeNull()
  })

  it('speichert Vorlagen und baut daraus Angebote, nur im eigenen Betrieb', async () => {
    const a = await angebot(b.client, kundeId, 'Gäste-WC')
    const oben = await position(b.client, a.id, { sortierung: 1, kurztext: 'WC komplett', menge: 1, einheit: 'psch' })
    await position(b.client, a.id, { sortierung: 2, eltern_id: oben.id, kurztext: 'Montage', menge: 4, einheit: 'Std', einzelpreis_cents: 6200 })
    await position(b.client, a.id, { sortierung: 3, kurztext: 'Anfahrt', menge: 1, einheit: 'psch', einzelpreis_cents: 4500 })
    await b.client.from('angebote').update({ rabatt_prozent: 2, vortext: 'Gern bieten wir an:' }).eq('id', a.id)
    const original = await summen(b.client, a.id)

    const ohneName = await b.client.rpc('angebot_vorlage_speichern', { p_angebot_id: a.id, p_bezeichnung: '  ' })
    expect(fehlerVon(ohneName)).toMatch(/braucht einen Namen/)
    const vorlage = await b.client.rpc('angebot_vorlage_speichern', { p_angebot_id: a.id, p_bezeichnung: 'Gäste-WC Standard' })
    expect(vorlage.error).toBeNull()
    const gespeichert = (await b.client.from('angebot_vorlagen').select('bezeichnung, netto_cents, positionen').eq('id', vorlage.data!).single()).data!
    expect(gespeichert.netto_cents).toBe(original.netto_cents)
    expect((gespeichert.positionen as unknown[]).length).toBe(3)

    const kunde2 = await kundeAnlegen(b.client, { nachname: 'Neu' })
    const neu = await b.client.rpc('angebot_aus_vorlage', { p_vorlage_id: vorlage.data!, p_kunde_id: kunde2.id })
    expect(neu.error).toBeNull()
    expect(await summen(b.client, neu.data!)).toEqual(original)
    const kopf = (await b.client.from('angebote').select('kunde_id, titel, vortext, status').eq('id', neu.data!).single()).data
    expect(kopf).toEqual({ kunde_id: kunde2.id, titel: 'Gäste-WC', vortext: 'Gern bieten wir an:', status: 'entwurf' })
    const zeilen = (await b.client.from('angebot_positionen').select('id, eltern_id, kurztext').eq('angebot_id', neu.data!).order('sortierung')).data!
    expect(zeilen[1].eltern_id).toBe(zeilen[0].id)

    const fremd = await betriebAnlegen()
    const fremdKunde = await kundeAnlegen(fremd.client)
    expect((await fremd.client.from('angebot_vorlagen').select('id').eq('id', vorlage.data!)).data).toEqual([])
    expect((await fremd.client.rpc('angebot_aus_vorlage', { p_vorlage_id: vorlage.data!, p_kunde_id: fremdKunde.id })).error).not.toBeNull()
    expect((await b.client.rpc('angebot_aus_vorlage', { p_vorlage_id: vorlage.data!, p_kunde_id: fremdKunde.id })).error).not.toBeNull()
  })

  it('legt Angebote in den Papierkorb: Kundenlink erlischt, Annahme gesperrt, Wiederherstellen geht', async () => {
    const a = await angebot(b.client, kundeId, 'Für den Papierkorb')
    await position(b.client, a.id, { sortierung: 1, menge: 1, einzelpreis_cents: 10000 })
    const token = (await b.client.rpc('angebot_versenden', { p_angebot_id: a.id })).data!
    expect((await anon().rpc('portal_ansicht', { p_token: token })).data).not.toBeNull()

    expect((await b.client.from('angebote').update({ archiviert_am: new Date().toISOString() }).eq('id', a.id)).error).toBeNull()
    expect((await anon().rpc('portal_ansicht', { p_token: token })).data).toBeNull()
    expect(fehlerVon(await b.client.rpc('angebot_annehmen', { p_angebot_id: a.id }))).toMatch(/Papierkorb/)

    expect((await b.client.from('angebote').update({ archiviert_am: null }).eq('id', a.id)).error).toBeNull()
    const auftrag = await b.client.rpc('angebot_annehmen', { p_angebot_id: a.id })
    expect(auftrag.error).toBeNull()
    const weg = await b.client.from('angebote').update({ archiviert_am: new Date().toISOString() }).eq('id', a.id)
    expect(fehlerVon(weg)).toMatch(/gehört zum Auftrag/)
  })

  it('gibt Textbausteine, Sets und Vorlagen nur dem Büro', async () => {
    const baustein = await b.client.from('textbausteine').insert({ art: 'vortext', titel: 'Standard', text: 'Vielen Dank für Ihre Anfrage.' }).select('id').single()
    expect(baustein.error).toBeNull()
    const katalog = await b.client.from('katalog').insert({ kurztext: 'Wand streichen', einheit: 'm²', preis_cents: 1250, ek_cents: 300, aufschlag_prozent: 30, minuten: 12 }).select('id').single()
    expect(katalog.error).toBeNull()
    const set = await b.client.from('katalog_sets').insert({ bezeichnung: 'Zimmer streichen' }).select('id').single()
    expect(set.error).toBeNull()
    expect((await b.client.from('katalog_set_positionen').insert({ set_id: set.data!.id, katalog_id: katalog.data!.id, menge: 40 })).error).toBeNull()

    const monteur = await kollegeAnlegen(b, 'monteur')
    expect((await monteur.client.from('textbausteine').select('id')).data).toEqual([])
    expect((await monteur.client.from('katalog_sets').select('id')).data).toEqual([])
    expect((await monteur.client.from('angebot_vorlagen').select('id')).data).toEqual([])
    expect((await monteur.client.from('textbausteine').insert({ art: 'vortext', titel: 'x', text: 'y' })).error).not.toBeNull()

    const fremd = await betriebAnlegen()
    const fremdSet = await fremd.client.from('katalog_sets').insert({ bezeichnung: 'Fremd' }).select('id').single()
    const quer = await fremd.client.from('katalog_set_positionen').insert({ set_id: fremdSet.data!.id, katalog_id: katalog.data!.id })
    expect(quer.error).not.toBeNull()
  })

  it('zeigt dem Kunden Rabatt, Alternativen und Unterpositionen', async () => {
    const a = await angebot(b.client, kundeId, 'Portal mit Rabatt')
    const oben = await position(b.client, a.id, { sortierung: 1, kurztext: 'Bad', menge: 1 })
    await position(b.client, a.id, { sortierung: 2, eltern_id: oben.id, kurztext: 'Fliesen', menge: 10, einzelpreis_cents: 5000 })
    await position(b.client, a.id, { sortierung: 3, kurztext: 'Alternative', menge: 10, einzelpreis_cents: 7000, optional: true, alternativ: true })
    await b.client.from('angebote').update({ rabatt_prozent: 10 }).eq('id', a.id)
    const token = (await b.client.rpc('angebot_versenden', { p_angebot_id: a.id })).data!
    const ansicht = (await anon().rpc('portal_ansicht', { p_token: token })).data as {
      angebot: { netto_cents: number; rabatt_prozent: number; rabatt_cents: number }
      positionen: { kurztext: string; unter: boolean; alternativ: boolean; optional: boolean }[]
    }
    expect(ansicht.angebot).toMatchObject({ netto_cents: 45000, rabatt_prozent: 10, rabatt_cents: 5000 })
    expect(ansicht.positionen.map((p) => [p.kurztext, p.unter, p.alternativ])).toEqual([
      ['Bad', false, false],
      ['Fliesen', true, false],
      ['Alternative', false, true],
    ])
  })
})

describe('Teilrechnung, Einbehalt, Skonto', () => {
  let b: TestBetrieb
  let kundeId: string
  let auftragId: string
  let angebotId: string
  let pos: Record<string, string>

  beforeAll(async () => {
    b = await betriebAnlegen()
    kundeId = (await kundeAnlegen(b.client)).id
    const a = await angebot(b.client, kundeId, 'Fassade')
    angebotId = a.id
    const titel = await position(b.client, a.id, { sortierung: 1, art: 'titel', kurztext: 'Gerüst' })
    const geruest = await position(b.client, a.id, { sortierung: 2, kurztext: 'Gerüst stellen', menge: 120, einheit: 'm²', einzelpreis_cents: 900 })
    const titel2 = await position(b.client, a.id, { sortierung: 3, art: 'titel', kurztext: 'Anstrich' })
    const oben = await position(b.client, a.id, { sortierung: 4, kurztext: 'Fassade streichen', menge: 1, einheit: 'psch' })
    const grund = await position(b.client, a.id, { sortierung: 5, eltern_id: oben.id, kurztext: 'Grundierung', menge: 100, einheit: 'm²', einzelpreis_cents: 450, minuten: 6 })
    const deck = await position(b.client, a.id, { sortierung: 6, eltern_id: oben.id, kurztext: 'Deckanstrich', menge: 100, einheit: 'm²', einzelpreis_cents: 1150, ek_cents: 200, minuten: 9 })
    const hinweis = await position(b.client, a.id, { sortierung: 7, art: 'text', kurztext: 'Farbton nach Absprache' })
    await position(b.client, a.id, { sortierung: 8, kurztext: 'Sockel absetzen (bei Bedarf)', menge: 20, einzelpreis_cents: 800, optional: true })
    await b.client.from('angebote').update({ rabatt_prozent: 5 }).eq('id', a.id)
    pos = { titel: titel.id, geruest: geruest.id, titel2: titel2.id, oben: oben.id, grund: grund.id, deck: deck.id, hinweis: hinweis.id }
    auftragId = (await b.client.rpc('angebot_annehmen', { p_angebot_id: a.id })).data!
  })

  const zeilenVon = async (rechnungId: string) =>
    (
      await b.client
        .from('rechnung_positionen')
        .select('id, art, kurztext, menge, einzelpreis_cents, gesamt_cents, eltern_id, angebot_position_id')
        .eq('rechnung_id', rechnungId)
        .order('sortierung')
    ).data!

  let teilId: string
  it('baut eine Teilrechnung mit allen offenen Positionen und dem Nachlass als Zeile', async () => {
    const entwurf = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'teil' })
    expect(entwurf.error).toBeNull()
    teilId = entwurf.data!
    const kopf = (await b.client.from('rechnungen').select('typ, titel, einbehalt_prozent, leistung_bis').eq('id', teilId).single()).data
    expect(kopf).toEqual({ typ: 'teil', titel: '1. Teilrechnung', einbehalt_prozent: 0, leistung_bis: null })

    const zeilen = await zeilenVon(teilId)
    expect(zeilen.map((z) => z.kurztext)).toEqual([
      'Gerüst',
      'Gerüst stellen',
      'Anstrich',
      'Fassade streichen',
      'Grundierung',
      'Deckanstrich',
      'Farbton nach Absprache',
      'Nachlass 5 %',
    ])
    expect(zeilen[4].eltern_id).toBe(zeilen[3].id)
    expect(zeilen[1].angebot_position_id).toBe(pos.geruest)
    // 108.000 + 45.000 + 115.000 = 268.000 Cent, davon 5 %
    expect(zeilen[7]).toMatchObject({ menge: -1, einzelpreis_cents: 13400, gesamt_cents: -13400 })
    const s = (await b.client.from('rechnungen').select('netto_cents').eq('id', teilId).single()).data
    expect(s?.netto_cents).toBe((await summen(b.client, angebotId)).netto_cents)
  })

  it('rechnet in der Teilrechnung nur ab, was fertig ist, und lässt den Auftrag offen', async () => {
    const zeilen = await zeilenVon(teilId)
    // Fertig: das Gerüst ganz, die Grundierung zu 60 %. Der Deckanstrich kommt später.
    await b.client.from('rechnung_positionen').update({ menge: 60 }).eq('id', zeilen[4].id)
    await b.client.from('rechnung_positionen').delete().eq('id', zeilen[5].id)
    // Nachlass auf das, was bleibt: 5 % von 108.000 + 27.000
    await b.client.from('rechnung_positionen').update({ einzelpreis_cents: 6750 }).eq('id', zeilen[7].id)
    const fest = await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: teilId })
    expect(fest.error).toBeNull()
    const r = (await b.client.from('rechnungen').select('status, netto_cents, einbehalt_cents').eq('id', teilId).single()).data
    expect(r).toEqual({ status: 'offen', netto_cents: 108000 + 27000 - 6750, einbehalt_cents: 0 })
    expect((await b.client.from('auftraege').select('status').eq('id', auftragId).single()).data?.status).not.toBe('abgerechnet')
  })

  let schlussId: string
  it('bringt in der Schlussrechnung den Rest: ohne erledigte Titel und Texte, mit Einbehalt vom Auftrag', async () => {
    await b.client.from('auftraege').update({ einbehalt_prozent: 5, abnahme_am: '2026-11-20', gewaehrleistung_ende: '2031-11-20' }).eq('id', auftragId)
    const entwurf = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'schluss' })
    expect(entwurf.error).toBeNull()
    schlussId = entwurf.data!
    const zeilen = await zeilenVon(schlussId)
    expect(zeilen.map((z) => [z.kurztext, z.menge])).toEqual([
      ['Anstrich', 1],
      ['Fassade streichen', 1],
      ['Grundierung', 40],
      ['Deckanstrich', 100],
      ['Nachlass 5 %', -1],
    ])
    // 18.000 + 115.000 = 133.000 Cent, davon 5 %
    expect(zeilen[4].einzelpreis_cents).toBe(6650)
    const kopf = (await b.client.from('rechnungen').select('einbehalt_prozent, einbehalt_faellig_am, einbehalt_cents').eq('id', schlussId).single()).data
    expect(kopf).toEqual({ einbehalt_prozent: 5, einbehalt_faellig_am: '2031-11-20', einbehalt_cents: 0 })

    // Teil und Schluss zusammen ergeben die Auftragssumme.
    const netto = (await b.client.from('rechnungen').select('netto_cents').in('id', [teilId, schlussId])).data!.reduce((s, r) => s + r.netto_cents, 0)
    expect(netto).toBe((await summen(b.client, angebotId)).netto_cents)
  })

  it('zieht den Einbehalt beim Festschreiben ab und führt ihn für sich', async () => {
    const vonHand = await b.client.from('rechnungen').update({ einbehalt_cents: 1 }).eq('id', schlussId)
    expect(fehlerVon(vonHand)).toMatch(/setzt Polier beim Festschreiben/)
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: schlussId })).error).toBeNull()
    const r = (await b.client.from('rechnungen').select('brutto_cents, einbehalt_cents, forderung_cents, status, einbehalt_faellig_am').eq('id', schlussId).single()).data!
    expect(r.einbehalt_cents).toBe(prozentVon(r.brutto_cents, 5))
    expect(r.forderung_cents).toBe(r.brutto_cents - r.einbehalt_cents)
    expect(r.einbehalt_faellig_am).toBe('2031-11-20')
    expect((await b.client.from('auftraege').select('status').eq('id', auftragId).single()).data?.status).toBe('abgerechnet')

    // Der fällige Teil ist bezahlt, der Einbehalt steht noch aus.
    expect((await b.client.from('zahlungen').insert({ rechnung_id: schlussId, betrag_cents: r.forderung_cents! })).error).toBeNull()
    let stand = (await b.client.from('rechnungen').select('status, bezahlt_cents, einbehalt_bezahlt_cents').eq('id', schlussId).single()).data
    expect(stand).toEqual({ status: 'bezahlt', bezahlt_cents: r.forderung_cents, einbehalt_bezahlt_cents: 0 })

    const zuviel = await b.client.from('zahlungen').insert({ rechnung_id: schlussId, betrag_cents: r.einbehalt_cents + 1, art: 'einbehalt' })
    expect(fehlerVon(zuviel)).toMatch(/höher als der offene Einbehalt/)
    expect((await b.client.from('zahlungen').insert({ rechnung_id: schlussId, betrag_cents: r.einbehalt_cents, art: 'einbehalt' })).error).toBeNull()
    stand = (await b.client.from('rechnungen').select('status, bezahlt_cents, einbehalt_bezahlt_cents').eq('id', schlussId).single()).data
    expect(stand).toEqual({ status: 'bezahlt', bezahlt_cents: r.forderung_cents, einbehalt_bezahlt_cents: r.einbehalt_cents })
    const ohne = await b.client.from('zahlungen').insert({ rechnung_id: teilId, betrag_cents: 100, art: 'einbehalt' })
    expect(fehlerVon(ohne)).toMatch(/keinen Einbehalt/)
  })

  it('meldet, wenn am Auftrag nichts mehr abzurechnen ist', async () => {
    const nochmal = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'rechnung' })
    expect(fehlerVon(nochmal)).toMatch(/schon abgerechnet/)
    // Nach dem Storno der Teilrechnung ist ihr Anteil wieder offen.
    expect((await b.client.rpc('rechnung_stornieren', { p_rechnung_id: teilId })).error).toBeNull()
    const rest = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'rechnung' })
    expect(rest.error).toBeNull()
    expect((await zeilenVon(rest.data!)).map((z) => [z.kurztext, z.menge])).toEqual([
      ['Gerüst', 1],
      ['Gerüst stellen', 120],
      ['Anstrich', 1],
      ['Fassade streichen', 1],
      ['Grundierung', 60],
      ['Nachlass 5 %', -1],
    ])
  })

  it('rechnet Soll-Stunden aus den Minuten je Einheit', async () => {
    const n = (await b.client.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftragId })).data as { stunden_soll: number; soll_lohn_cents: number }
    // 100 m² × 6 min + 100 m² × 9 min = 25 Stunden, das Gerüst als Lohn über den Stundensatz: 1.080 € / 58 €
    expect(n.stunden_soll).toBeCloseTo(25 + 108000 / 5800, 1)
  })

  it('übernimmt Skonto vom Betrieb, schreibt die Frist fest und prüft den Abzug', async () => {
    await b.client.from('betriebe').update({ skonto_prozent: 2, skonto_tage: 10 }).eq('id', b.betriebId)
    const r = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, titel: 'Rechnung mit Skonto' }).select().single()).data!
    expect([r.skonto_prozent, r.skonto_tage, r.skonto_bis]).toEqual([2, 10, null])
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.id, kurztext: 'Leistung', menge: 1, einzelpreis_cents: 100000 })

    await b.client.from('rechnungen').update({ skonto_tage: 30, zahlungsziel_tage: 14 }).eq('id', r.id)
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id }))).toMatch(/Skontofrist/)
    await b.client.from('rechnungen').update({ skonto_tage: 10, datum: '2026-12-01' }).eq('id', r.id)
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).error).toBeNull()
    const fest = (await b.client.from('rechnungen').select('skonto_bis, faellig_am, forderung_cents').eq('id', r.id).single()).data!
    expect(fest).toEqual({ skonto_bis: '2026-12-11', faellig_am: '2026-12-15', forderung_cents: 119000 })

    const abzug = prozentVon(119000, 2)
    expect((await b.client.from('zahlungen').insert({ rechnung_id: r.id, betrag_cents: 119000 - abzug })).error).toBeNull()
    expect((await b.client.from('rechnungen').select('status').eq('id', r.id).single()).data?.status).toBe('teilbezahlt')
    expect(fehlerVon(await b.client.from('zahlungen').insert({ rechnung_id: r.id, betrag_cents: abzug + 1, art: 'skonto' }))).toMatch(/höher als vereinbart/)
    expect((await b.client.from('zahlungen').insert({ rechnung_id: r.id, betrag_cents: abzug, art: 'skonto' })).error).toBeNull()
    expect((await b.client.from('rechnungen').select('status').eq('id', r.id).single()).data?.status).toBe('bezahlt')

    // Ohne Skonto auf der Rechnung gibt es keinen Skontoabzug.
    await b.client.from('betriebe').update({ skonto_prozent: 0, skonto_tage: 0 }).eq('id', b.betriebId)
    const ohne = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, titel: 'Ohne Skonto' }).select().single()).data!
    await b.client.from('rechnung_positionen').insert({ rechnung_id: ohne.id, kurztext: 'Leistung', menge: 1, einzelpreis_cents: 5000 })
    await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: ohne.id })
    expect(fehlerVon(await b.client.from('zahlungen').insert({ rechnung_id: ohne.id, betrag_cents: 100, art: 'skonto' }))).toMatch(/kein Skonto vereinbart/)
  })

  it('weist den Lohnanteil nach § 35a bei Privatkunden vor und lässt ihn sonst weg', async () => {
    const privat = (await b.client.from('rechnungen').insert({ kunde_id: kundeId }).select('lohnanteil_zeigen').single()).data
    expect(privat?.lohnanteil_zeigen).toBe(true)
    const firma = await kundeAnlegen(b.client, { art: 'firma', firma: 'Hausverwaltung Nord GmbH' })
    const gewerblich = (await b.client.from('rechnungen').insert({ kunde_id: firma.id }).select('lohnanteil_zeigen').single()).data
    expect(gewerblich?.lohnanteil_zeigen).toBe(false)
    const bewusst = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, lohnanteil_zeigen: false }).select('lohnanteil_zeigen').single()).data
    expect(bewusst?.lohnanteil_zeigen).toBe(false)
  })
})

describe('Gutschrift und Verlauf', () => {
  let b: TestBetrieb
  let kundeId: string
  let rechnungId: string
  let rechnungNummer: string
  let gutschriftId: string

  beforeAll(async () => {
    b = await betriebAnlegen()
    kundeId = (await kundeAnlegen(b.client)).id
    const r = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, titel: 'Malerarbeiten' }).select().single()).data!
    rechnungId = r.id
    const oben = (await b.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Wohnzimmer', menge: 1 }).select().single()).data!
    await b.client.from('rechnung_positionen').insert([
      { rechnung_id: r.id, sortierung: 2, eltern_id: oben.id, kurztext: 'Wände', menge: 40, einheit: 'm²', einzelpreis_cents: 1500 },
      { rechnung_id: r.id, sortierung: 3, kurztext: 'Farbe', menge: 4, einheit: 'Eimer', einzelpreis_cents: 10000, leistungsart: 'material' },
    ], { defaultToNull: false })
    rechnungNummer = (await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).data!
  })

  it('entsteht nur an einer festgeschriebenen Rechnung', async () => {
    const direkt = await b.client.from('rechnungen').insert({ kunde_id: kundeId, typ: 'gutschrift' })
    expect(fehlerVon(direkt)).toMatch(/entstehen an der Rechnung/)
    const entwurf = (await b.client.from('rechnungen').insert({ kunde_id: kundeId }).select('id').single()).data!
    expect(fehlerVon(await b.client.rpc('gutschrift_erstellen', { p_rechnung_id: entwurf.id }))).toMatch(/festgeschriebenen Rechnungen/)
    expect(fehlerVon(await b.client.from('rechnungen').update({ typ: 'gutschrift' }).eq('id', entwurf.id))).toMatch(/entstehen an der Rechnung/)
    expect(fehlerVon(await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: entwurf.id, p_typ: 'gutschrift' }))).toBeTruthy()
  })

  it('bringt die Positionen der Rechnung mit Minus-Mengen mit', async () => {
    const g = await b.client.rpc('gutschrift_erstellen', { p_rechnung_id: rechnungId })
    expect(g.error).toBeNull()
    gutschriftId = g.data!
    // Ein zweiter Aufruf öffnet denselben Entwurf.
    expect((await b.client.rpc('gutschrift_erstellen', { p_rechnung_id: rechnungId })).data).toBe(gutschriftId)
    const kopf = (await b.client.from('rechnungen').select('typ, status, titel, bezug_rechnung_id, brutto_cents, skonto_prozent, lohnanteil_zeigen').eq('id', gutschriftId).single()).data
    expect(kopf).toEqual({
      typ: 'gutschrift',
      status: 'entwurf',
      titel: `Gutschrift zu ${rechnungNummer}`,
      bezug_rechnung_id: rechnungId,
      brutto_cents: -119000,
      skonto_prozent: 0,
      lohnanteil_zeigen: false,
    })
    const zeilen = (await b.client.from('rechnung_positionen').select('id, kurztext, menge, eltern_id').eq('rechnung_id', gutschriftId).order('sortierung')).data!
    expect(zeilen.map((z) => [z.kurztext, z.menge])).toEqual([['Wohnzimmer', -1], ['Wände', -40], ['Farbe', -4]])
    expect(zeilen[1].eltern_id).toBe(zeilen[0].id)
    expect(fehlerVon(await b.client.from('rechnungen').update({ bezug_rechnung_id: null }).eq('id', gutschriftId))).toMatch(/entstehen an der Rechnung/)
  })

  it('schreibt nur Beträge im Minus fest und nie mehr als die Rechnung', async () => {
    const zeilen = (await b.client.from('rechnung_positionen').select('id, kurztext').eq('rechnung_id', gutschriftId).order('sortierung')).data!
    // Gutgeschrieben wird ein Eimer Farbe: Rest raus.
    await b.client.from('rechnung_positionen').delete().eq('id', zeilen[0].id)
    await b.client.from('rechnung_positionen').update({ menge: 1 }).eq('id', zeilen[2].id)
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: gutschriftId }))).toMatch(/Betrag im Minus/)
    await b.client.from('rechnung_positionen').update({ menge: -20 }).eq('id', zeilen[2].id)
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: gutschriftId }))).toMatch(/höher als der Rest der Rechnung/)
    await b.client.from('rechnung_positionen').update({ menge: -1 }).eq('id', zeilen[2].id)
    const fest = await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: gutschriftId })
    expect(fest.error).toBeNull()
    const g = (await b.client.from('rechnungen').select('status, nummer, faellig_am, brutto_cents, forderung_cents').eq('id', gutschriftId).single()).data
    expect(g).toEqual({ status: 'offen', nummer: fest.data, faellig_am: null, brutto_cents: -11900, forderung_cents: -11900 })
    expect(fehlerVon(await b.client.rpc('mahnung_erstellen', { p_rechnung_id: gutschriftId }))).toMatch(/nur offene Rechnungen/)
  })

  it('verrechnet das Guthaben mit der Rechnung, und nimmt beide Buchungen zusammen zurück', async () => {
    const vonHand = await b.client.from('zahlungen').insert({ rechnung_id: rechnungId, betrag_cents: 11900, art: 'verrechnung' })
    expect(fehlerVon(vonHand)).toMatch(/bucht Polier an der Gutschrift/)
    expect(fehlerVon(await b.client.rpc('rechnung_stornieren', { p_rechnung_id: rechnungId }))).toMatch(/zuerst die Gutschrift/)

    const betrag = await b.client.rpc('gutschrift_verrechnen', { p_gutschrift_id: gutschriftId })
    expect(betrag.error).toBeNull()
    expect(betrag.data).toBe(11900)
    const stand = async () =>
      (await b.client.from('rechnungen').select('id, status, bezahlt_cents').in('id', [rechnungId, gutschriftId])).data!.reduce(
        (m, r) => ({ ...m, [r.id === rechnungId ? 'rechnung' : 'gutschrift']: [r.status, r.bezahlt_cents] }),
        {} as Record<string, unknown>,
      )
    expect(await stand()).toEqual({ rechnung: ['teilbezahlt', 11900], gutschrift: ['bezahlt', -11900] })
    expect(fehlerVon(await b.client.rpc('gutschrift_verrechnen', { p_gutschrift_id: gutschriftId }))).toMatch(/schon ausgeglichen/)
    expect(fehlerVon(await b.client.rpc('rechnung_stornieren', { p_rechnung_id: gutschriftId }))).toMatch(/schon verrechnet/)

    // Der Rest der Rechnung wird bezahlt.
    expect((await b.client.from('zahlungen').insert({ rechnung_id: rechnungId, betrag_cents: 119000 - 11900 })).error).toBeNull()
    expect((await stand()).rechnung).toEqual(['bezahlt', 119000])

    // Eine Hälfte der Verrechnung löschen nimmt die andere mit.
    const buchung = (await b.client.from('zahlungen').select('id').eq('rechnung_id', gutschriftId).single()).data!
    expect(fehlerVon(await b.client.from('zahlungen').update({ betrag_cents: -1 }).eq('id', buchung.id))).toMatch(/bucht Polier an der Gutschrift/)
    expect((await b.client.from('zahlungen').delete().eq('id', buchung.id)).error).toBeNull()
    expect(await stand()).toEqual({ rechnung: ['teilbezahlt', 119000 - 11900], gutschrift: ['offen', 0] })
  })

  it('zeigt den Verlauf der Rechnung dem Büro, sonst niemandem', async () => {
    const verlauf = await b.client.rpc('rechnung_verlauf', { p_rechnung_id: rechnungId })
    expect(verlauf.error).toBeNull()
    const ereignisse = verlauf.data!.map((e) => e.ereignis)
    expect(ereignisse).toContain('angelegt')
    expect(ereignisse).toContain('festgeschrieben')
    expect(ereignisse.filter((e) => e === 'zahlung').length).toBe(2)
    expect(ereignisse).toContain('zahlung_geloescht')
    expect(verlauf.data!.every((e) => e.wer === 'Kai Kett')).toBe(true)
    const fest = verlauf.data!.find((e) => e.ereignis === 'festgeschrieben')!
    expect((fest.details as { nummer: string }).nummer).toBe(rechnungNummer)
    // Neueste zuerst
    const zeiten = verlauf.data!.map((e) => new Date(e.zeit).getTime())
    expect([...zeiten].sort((x, y) => y - x)).toEqual(zeiten)

    const monteur = await kollegeAnlegen(b, 'monteur')
    expect((await monteur.client.rpc('rechnung_verlauf', { p_rechnung_id: rechnungId })).error).not.toBeNull()
    const fremd = await betriebAnlegen()
    expect(fehlerVon(await fremd.client.rpc('rechnung_verlauf', { p_rechnung_id: rechnungId }))).toMatch(/nicht gefunden/)
    expect((await anon().rpc('rechnung_verlauf', { p_rechnung_id: rechnungId })).error).not.toBeNull()
  })

  it('storniert erst die Gutschrift, dann die Rechnung', async () => {
    const storno = await b.client.rpc('rechnung_stornieren', { p_rechnung_id: gutschriftId, p_grund: 'Irrtum' })
    expect(storno.error).toBeNull()
    const s = (await b.client.from('rechnungen').select('typ, brutto_cents, vortext').eq('id', storno.data!).single()).data!
    expect(s.typ).toBe('storno')
    expect(s.brutto_cents).toBe(11900)
    expect(s.vortext).toMatch(/stornieren wir die Gutschrift/)
    // Ohne gültige Gutschrift lässt sich die Rechnung stornieren, mit Unterpositionen.
    const ganz = await b.client.rpc('rechnung_stornieren', { p_rechnung_id: rechnungId })
    expect(ganz.error).toBeNull()
    const zeilen = (await b.client.from('rechnung_positionen').select('id, kurztext, menge, eltern_id').eq('rechnung_id', ganz.data!).order('sortierung')).data!
    expect(zeilen.map((z) => [z.kurztext, z.menge])).toEqual([['Wohnzimmer', -1], ['Wände', -40], ['Farbe', -4]])
    expect(zeilen[1].eltern_id).toBe(zeilen[0].id)
  })

  it('zeigt dem Kunden Skonto, Einbehalt und den Bezug der Gutschrift', async () => {
    await b.client.from('betriebe').update({ skonto_prozent: 3, skonto_tage: 7 }).eq('id', b.betriebId)
    const r = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, einbehalt_prozent: 10, einbehalt_faellig_am: '2030-01-31' }).select('id').single()).data!
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.id, kurztext: 'Leistung', menge: 1, einzelpreis_cents: 100000 })
    const nummer = (await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).data!
    const g = (await b.client.rpc('gutschrift_erstellen', { p_rechnung_id: r.id })).data!
    await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: g })
    const tokens = await sql<{ token: string; rechnung_id: string }>(
      `insert into public.portal_links (betrieb_id, token, rechnung_id, gueltig_bis)
       select $1, encode(extensions.gen_random_bytes(24), 'base64'), id, now() + interval '1 day'
       from public.rechnungen where id = any($2) returning token, rechnung_id`,
      [b.betriebId, [r.id, g]],
    )
    const ansicht = async (id: string) =>
      ((await anon().rpc('portal_ansicht', { p_token: tokens.find((t) => t.rechnung_id === id)!.token })).data as { rechnung: Record<string, unknown> }).rechnung
    expect(await ansicht(r.id)).toMatchObject({ skonto_prozent: 3, einbehalt_cents: 11900, einbehalt_faellig_am: '2030-01-31', forderung_cents: 107100, bezug: null })
    expect(await ansicht(g)).toMatchObject({ typ: 'gutschrift', brutto_cents: -119000, bezug: { nummer } })
  })
})
