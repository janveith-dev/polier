import { describe, expect, it } from 'vitest'
import { betriebAnlegen, fehlerVon, kundeAnlegen, sql, type Client } from './helfer'

// Nummernkreise über den Jahreswechsel: Jedes Jahr zählt für sich weiter,
// auch wenn Belege abwechselnd mit altem und neuem Datum entstehen.

async function rechnungFest(client: Client, kundeId: string, datum: string) {
  const r = await client.from('rechnungen').insert({ kunde_id: kundeId, datum }).select('id').single()
  if (r.error) throw r.error
  const p = await client.from('rechnung_positionen').insert({ rechnung_id: r.data.id, kurztext: 'Malerarbeiten', einzelpreis_cents: 10000 })
  if (p.error) throw p.error
  return client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data.id })
}

describe('Nummernkreise über den Jahreswechsel', () => {
  it('zählt jedes Jahr für sich weiter, auch im Wechsel', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const nummern: string[] = []
    for (const datum of ['2026-12-28', '2026-12-30', '2027-01-04', '2026-12-31', '2027-01-05', '2026-12-31', '2025-11-03', '2025-11-04', '2027-01-06']) {
      const fest = await rechnungFest(b.client, kunde.id, datum)
      expect(fest.error).toBeNull()
      nummern.push(fest.data!)
    }
    expect(nummern).toEqual(['RE-2026-0001', 'RE-2026-0002', 'RE-2027-0001', 'RE-2026-0003', 'RE-2027-0002', 'RE-2026-0004', 'RE-2025-0001', 'RE-2025-0002', 'RE-2027-0003'])
    // In den Einstellungen steht der Stand des jüngsten Jahres.
    expect((await b.client.from('nummernkreise').select('jahr, naechste').eq('art', 'rechnung').single()).data).toEqual({ jahr: 2027, naechste: 4 })
  })

  it('beachtet den eingestellten Start und führt ihn im alten Jahr fort', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    expect((await b.client.from('nummernkreise').update({ naechste: 147 }).eq('art', 'rechnung')).error).toBeNull()
    expect((await rechnungFest(b.client, kunde.id, '2026-12-30')).data).toBe('RE-2026-0147')
    expect((await rechnungFest(b.client, kunde.id, '2027-01-04')).data).toBe('RE-2027-0001')
    expect((await rechnungFest(b.client, kunde.id, '2026-12-31')).data).toBe('RE-2026-0148')
    // Wer den Zähler des neuen Jahres hochsetzt, ändert das alte nicht.
    expect((await b.client.from('nummernkreise').update({ naechste: 50 }).eq('art', 'rechnung')).error).toBeNull()
    expect((await rechnungFest(b.client, kunde.id, '2027-01-05')).data).toBe('RE-2027-0050')
    expect((await rechnungFest(b.client, kunde.id, '2026-12-31')).data).toBe('RE-2026-0149')
  })

  it('zählt ohne Jahr einfach durch', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    expect((await b.client.from('nummernkreise').update({ mit_jahr: false }).eq('art', 'rechnung')).error).toBeNull()
    expect((await rechnungFest(b.client, kunde.id, '2026-12-30')).data).toBe('RE-0001')
    expect((await rechnungFest(b.client, kunde.id, '2027-01-04')).data).toBe('RE-0002')
    expect((await rechnungFest(b.client, kunde.id, '2025-06-01')).data).toBe('RE-0003')
  })

  it('gilt genauso für Angebote und trennt die Betriebe', async () => {
    const a = await betriebAnlegen()
    const b = await betriebAnlegen()
    const angebot = async (client: Client, kundeId: string, datum: string) => {
      const antwort = await client.from('angebote').insert({ kunde_id: kundeId, titel: 'Fassade', datum }).select('nummer').single()
      expect(antwort.error).toBeNull()
      return antwort.data!.nummer
    }
    const ka = await kundeAnlegen(a.client)
    const kb = await kundeAnlegen(b.client)
    expect(await angebot(a.client, ka.id, '2026-12-29')).toBe('AN-2026-0001')
    expect(await angebot(a.client, ka.id, '2027-01-04')).toBe('AN-2027-0001')
    expect(await angebot(a.client, ka.id, '2026-12-30')).toBe('AN-2026-0002')
    // Der zweite Betrieb fängt in jedem Jahr bei 1 an.
    expect(await angebot(b.client, kb.id, '2027-01-04')).toBe('AN-2027-0001')
    expect(await angebot(b.client, kb.id, '2026-12-30')).toBe('AN-2026-0001')
  })

  it('gibt bei einem gescheiterten Festschreiben auch die Nummer des alten Jahres zurück', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    expect((await rechnungFest(b.client, kunde.id, '2026-12-30')).data).toBe('RE-2026-0001')
    expect((await rechnungFest(b.client, kunde.id, '2027-01-04')).data).toBe('RE-2027-0001')
    // Ohne Position lässt sich nichts festschreiben; die Nummer bleibt frei.
    const leer = await b.client.from('rechnungen').insert({ kunde_id: kunde.id, datum: '2026-12-31' }).select('id').single()
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: leer.data!.id }))).not.toBe('')
    expect((await rechnungFest(b.client, kunde.id, '2026-12-31')).data).toBe('RE-2026-0002')
  })

  it('hält die Stände früherer Jahre von der API fern', async () => {
    const rechte = await sql<{ rolle: string; schema: boolean; tabelle: boolean }>(
      `select r as rolle, has_schema_privilege(r, 'intern', 'usage') as schema, has_table_privilege(r, 'intern.nummernkreis_vorjahre', 'select, insert, update, delete') as tabelle
       from unnest(array['anon', 'authenticated']) r order by r`,
    )
    expect(rechte).toEqual([
      { rolle: 'anon', schema: false, tabelle: false },
      { rolle: 'authenticated', schema: false, tabelle: false },
    ])
  })
})
