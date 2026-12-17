import { beforeAll, describe, expect, it } from 'vitest'
import { portalERechnung, portalERechnungBereit, type PortalRechnungDaten } from '#/features/portal/erechnung'
import { erechnungDaten } from '#/features/rechnungen/abfragen'
import { erechnungPruefen, xrechnungXml } from '#/features/rechnungen/erechnung'
import { anon, betriebAnlegen, kundeAnlegen, type Client, type TestBetrieb } from './helfer'

// Die E-Rechnung im Kundenportal: Der Kunde bekommt dasselbe XML wie das Büro,
// gebaut aus dem, was `portal_ansicht` ohne Anmeldung herausgibt.

const KENNUNG = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

/** XML, wie die App es für das Büro baut: aus der ganzen Zeile und den Positionen mit ihren Kennungen. */
async function xmlBuero(client: Client, rechnungId: string): Promise<string> {
  const rechnung = (await client.from('rechnungen').select('*').eq('id', rechnungId).single()).data!
  const andere = async (id: string | null) => (id ? (await client.from('rechnungen').select('nummer, datum').eq('id', id).single()).data : null)
  const storno_von = await andere(rechnung.storno_von_id)
  const bezug = await andere(rechnung.bezug_rechnung_id)
  const positionen = (await client.from('rechnung_positionen').select('*').eq('rechnung_id', rechnungId).order('sortierung').order('id')).data!
  return xrechnungXml(erechnungDaten({ ...rechnung, storno_von, bezug }, positionen, 'Wird nicht gebraucht'))
}

async function ansichtKunde(client: Client, rechnungId: string): Promise<PortalRechnungDaten & { art: string }> {
  const token = (await client.rpc('rechnung_portal_link', { p_rechnung_id: rechnungId })).data!
  return (await anon().rpc('portal_ansicht', { p_token: token })).data as unknown as PortalRechnungDaten & { art: string }
}

describe('E-Rechnung im Kundenportal', () => {
  let b: TestBetrieb
  let kundeId: string
  let rechnungId: string

  beforeAll(async () => {
    b = await betriebAnlegen()
    const betrieb = await b.client
      .from('betriebe')
      .update({
        inhaber: 'Kai Kett',
        strasse: 'Werkstraße 4',
        plz: '50667',
        ort: 'Köln',
        telefon: '0221 555010',
        email: 'buero@kett.test',
        steuernummer: '215/5555/0101',
        ust_id: 'DE123456789',
        iban: 'DE02120300000000202051',
        bic: 'BYLADEM1001',
      })
      .eq('id', b.betriebId)
    expect(betrieb.error).toBeNull()
    kundeId = (await kundeAnlegen(b.client, { art: 'firma', firma: 'Hausverwaltung Lindenhof GmbH', email: 'rechnung@lindenhof.test', strasse: 'Lindenhof 1', plz: '01067', ort: 'Dresden' })).id

    const r = (
      await b.client
        .from('rechnungen')
        .insert({ kunde_id: kundeId, titel: 'Treppenhaus streichen', leitweg_id: '04011000-1234512345-06', bestellreferenz: 'B-4711', skonto_prozent: 2, skonto_tage: 7, leistung_von: '2026-12-01', leistung_bis: '2026-12-05' })
        .select()
        .single()
    ).data!
    rechnungId = r.id
    const oben = (await b.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Treppenhaus', menge: 1 }).select().single()).data!
    const zeilen = await b.client.from('rechnung_positionen').insert(
      [
        { rechnung_id: r.id, sortierung: 2, eltern_id: oben.id, kurztext: 'Wände und Decken', menge: 120, einheit: 'm²', einzelpreis_cents: 1450 },
        { rechnung_id: r.id, sortierung: 3, eltern_id: oben.id, kurztext: 'Geländer lackieren', menge: 18.5, einheit: 'm', einzelpreis_cents: 2200, rabatt_prozent: 10 },
        { rechnung_id: r.id, sortierung: 4, art: 'text', kurztext: 'Farbton nach Absprache: RAL 9010' },
        { rechnung_id: r.id, sortierung: 5, kurztext: 'Anfahrt', menge: 1, einheit: 'psch', einzelpreis_cents: 4500 },
      ],
      { defaultToNull: false },
    )
    expect(zeilen.error).toBeNull()
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).error).toBeNull()
  })

  it('liefert dem Kunden dasselbe XML wie dem Büro', async () => {
    const ansicht = await ansichtKunde(b.client, rechnungId)
    expect(ansicht.art).toBe('rechnung')
    const daten = portalERechnung(ansicht)
    expect(erechnungPruefen(daten)).toEqual([])
    const xml = xrechnungXml(daten)
    expect(xml).toBe(await xmlBuero(b.client, rechnungId))
    // Was drinstehen muss, steht drin.
    expect(xml).toContain('04011000-1234512345-06')
    expect(xml).toContain('B-4711')
    expect(xml).toContain('Hausverwaltung Lindenhof GmbH')
    expect(xml).toContain('DE02120300000000202051')
    expect(xml).toContain('Geländer lackieren')
    expect(portalERechnungBereit(ansicht)).toEqual(daten)
  })

  it('gibt Positionen mit laufender Nummer heraus, ohne Kennungen aus der Datenbank', async () => {
    const ansicht = await ansichtKunde(b.client, rechnungId)
    expect(ansicht.positionen.map((p) => [p.kurztext, p.nr, p.eltern_nr])).toEqual([
      ['Treppenhaus', 1, null],
      ['Wände und Decken', 2, 1],
      ['Geländer lackieren', 3, 1],
      ['Farbton nach Absprache: RAL 9010', 4, null],
      ['Anfahrt', 5, null],
    ])
    expect(JSON.stringify(ansicht.positionen)).not.toMatch(KENNUNG)
    expect(JSON.stringify(ansicht.rechnung)).not.toMatch(KENNUNG)
  })

  it('nennt bei der Stornorechnung die ursprüngliche Rechnung, im Portal wie im Büro', async () => {
    const r = (await b.client.from('rechnungen').insert({ kunde_id: kundeId, titel: 'Fenster lackieren' }).select('id').single()).data!
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Fenster', menge: 4, einheit: 'Stk', einzelpreis_cents: 9000 })
    const nummer = (await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).data!
    const storno = await b.client.rpc('rechnung_stornieren', { p_rechnung_id: r.id, p_grund: 'Falscher Empfänger' })
    expect(storno.error).toBeNull()
    const stornoId = (await b.client.from('rechnungen').select('id').eq('storno_von_id', r.id).single()).data!.id

    const ansicht = await ansichtKunde(b.client, stornoId)
    const xml = xrechnungXml(portalERechnung(ansicht))
    expect(xml).toBe(await xmlBuero(b.client, stornoId))
    expect(xml).toContain(nummer)
  })

  it('bietet keine E-Rechnung an, wenn eine Pflichtangabe fehlt', async () => {
    const ohne = await betriebAnlegen()
    expect((await ohne.client.from('betriebe').update({ iban: null }).eq('id', ohne.betriebId)).error).toBeNull()
    const kunde = (await kundeAnlegen(ohne.client, { email: 'kunde@ohne.test' })).id
    const r = (await ohne.client.from('rechnungen').insert({ kunde_id: kunde, titel: 'Ohne Bankverbindung' }).select('id').single()).data!
    await ohne.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Arbeit', menge: 1, einzelpreis_cents: 10000 })
    expect((await ohne.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })).error).toBeNull()
    const ansicht = await ansichtKunde(ohne.client, r.id)
    expect(erechnungPruefen(portalERechnung(ansicht))).toContain('IBAN des Betriebs')
    expect(portalERechnungBereit(ansicht)).toBeNull()
  })
})
