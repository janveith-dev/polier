import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Leistungen je Raum: Alle Rollen tragen sie ein, den Katalog dazu sehen
// Monteure nur ohne Preise. Die Zeile hängt am Raum und am Betrieb.

describe('Aufmaß: Leistungen je Raum', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let raumId: string
  let zweiterRaumId: string
  let wandId: string
  let altId: string
  let fremdeLeistungId: string
  let fremderRaumId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(chef.client)
    const aufmass = await chef.client.from('aufmasse').insert({ kunde_id: kunde.id, titel: 'Wohnung 1. OG' }).select('id').single()
    const raeume = await chef.client
      .from('aufmass_raeume')
      .insert([
        { aufmass_id: aufmass.data!.id, sortierung: 1, bezeichnung: 'Wohnzimmer', laenge_m: 5.2, breite_m: 4.1 },
        { aufmass_id: aufmass.data!.id, sortierung: 2, bezeichnung: 'Flur', laenge_m: 3.6, breite_m: 1.4 },
      ])
      .select('id, sortierung')
      .order('sortierung')
    raumId = raeume.data![0].id
    zweiterRaumId = raeume.data![1].id
    const katalog = await chef.client
      .from('katalog')
      .insert([
        { kurztext: 'Wände streichen', einheit: 'm²', preis_cents: 890, ek_cents: 310, aktiv: true },
        { kurztext: 'Altanstrich entfernen', einheit: 'm²', preis_cents: 650, ek_cents: 200, aktiv: false },
      ])
      .select('id, kurztext')
    wandId = katalog.data!.find((k) => k.kurztext === 'Wände streichen')!.id
    altId = katalog.data!.find((k) => k.kurztext === 'Altanstrich entfernen')!.id

    fremdeLeistungId = (await fremd.client.from('katalog').insert({ kurztext: 'Fremde Leistung', einheit: 'm²', preis_cents: 100 }).select('id').single()).data!.id
    const fremderKunde = await kundeAnlegen(fremd.client)
    const fremdesAufmass = await fremd.client.from('aufmasse').insert({ kunde_id: fremderKunde.id, titel: 'Fremd' }).select('id').single()
    fremderRaumId = (await fremd.client.from('aufmass_raeume').insert({ aufmass_id: fremdesAufmass.data!.id }).select('id').single()).data!.id
  })

  it('zeigt dem Monteur den Katalog ohne Preise und nur die aktiven Leistungen', async () => {
    expect((await monteur.client.from('katalog').select('id')).data).toEqual([])
    const namen = await monteur.client.rpc('katalog_namen')
    expect(namen.error).toBeNull()
    expect(namen.data!.map((k) => k.kurztext)).toEqual(['Wände streichen'])
    expect(Object.keys(namen.data![0]).sort()).toEqual(['einheit', 'id', 'kurztext', 'lager_menge', 'leistungsart', 'nummer'])
    // Niemand ohne Anmeldung, niemand aus einem anderen Betrieb.
    expect(fehlerVon(await anon().rpc('katalog_namen'))).toMatch(/permission denied/)
    expect((await fremd.client.rpc('katalog_namen')).data!.map((k) => k.kurztext)).toEqual(['Fremde Leistung'])
  })

  it('lässt den Monteur Zeilen mit und ohne Katalog eintragen', async () => {
    const zeilen = await monteur.client
      .from('aufmass_zeilen')
      .insert(
        [
          { raum_id: raumId, sortierung: 1, katalog_id: wandId, kurztext: 'Wände streichen', einheit: 'm²', quelle: 'wand' },
          { raum_id: raumId, sortierung: 2, kurztext: 'Stuckleiste ausbessern', einheit: 'lfm', quelle: 'formel', formel: '(L + B) × 2 − 0,9' },
          { raum_id: raumId, sortierung: 3, kurztext: 'Heizkörper lackieren', einheit: 'Stk', quelle: 'anzahl', anzahl: 2 },
        ],
        { defaultToNull: false },
      )
      .select('sortierung, betrieb_id, katalog_id, quelle, anzahl, formel')
      .order('sortierung')
    expect(zeilen.error).toBeNull()
    expect(zeilen.data).toEqual([
      { sortierung: 1, betrieb_id: chef.betriebId, katalog_id: wandId, quelle: 'wand', anzahl: 1, formel: null },
      { sortierung: 2, betrieb_id: chef.betriebId, katalog_id: null, quelle: 'formel', anzahl: 1, formel: '(L + B) × 2 − 0,9' },
      { sortierung: 3, betrieb_id: chef.betriebId, katalog_id: null, quelle: 'anzahl', anzahl: 2, formel: null },
    ])
    // Das Büro sieht und ändert dieselben Zeilen.
    expect((await chef.client.from('aufmass_zeilen').select('id').eq('raum_id', raumId)).data).toHaveLength(3)
    const geaendert = await chef.client.from('aufmass_zeilen').update({ quelle: 'decke' }).eq('raum_id', raumId).eq('sortierung', 1).select('quelle')
    expect(geaendert.data).toEqual([{ quelle: 'decke' }])
  })

  it('weist unsinnige Angaben zurück', async () => {
    const neu = (werte: Record<string, unknown>) => chef.client.from('aufmass_zeilen').insert({ raum_id: raumId, kurztext: 'Test', einheit: 'm²', ...werte } as never)
    expect(fehlerVon(await neu({ quelle: 'dach' }))).toMatch(/aufmass_zeilen_quelle_check/)
    expect(fehlerVon(await neu({ kurztext: '   ' }))).toMatch(/aufmass_zeilen_kurztext_check/)
    expect(fehlerVon(await neu({ einheit: '' }))).toMatch(/aufmass_zeilen_einheit_check/)
    expect(fehlerVon(await neu({ anzahl: -1 }))).toMatch(/aufmass_zeilen_anzahl_check/)
    expect(fehlerVon(await neu({ formel: 'L * B; drop table kunden' }))).toMatch(/aufmass_zeilen_formel_check/)
    expect(fehlerVon(await neu({ formel: '<script>' }))).toMatch(/aufmass_zeilen_formel_check/)
    expect(fehlerVon(await neu({ formel: '1+'.repeat(101) }))).toMatch(/aufmass_zeilen_formel_check/)
    expect((await chef.client.from('aufmass_zeilen').select('id').eq('raum_id', raumId)).data).toHaveLength(3)
  })

  it('hält Zeilen anderer Betriebe unsichtbar und nimmt keine fremden Räume oder Leistungen an', async () => {
    expect((await fremd.client.from('aufmass_zeilen').select('id')).data).toEqual([])
    expect((await anon().from('aufmass_zeilen').select('id')).data ?? []).toEqual([])
    // Fremder Betrieb schreibt in unseren Raum.
    expect(fehlerVon(await fremd.client.from('aufmass_zeilen').insert({ raum_id: raumId, kurztext: 'Eingeschleust', einheit: 'm²' }))).toMatch(/foreign key/)
    // Eigener Betrieb verweist auf Raum oder Leistung eines anderen.
    expect(fehlerVon(await chef.client.from('aufmass_zeilen').insert({ raum_id: fremderRaumId, kurztext: 'Fremder Raum', einheit: 'm²' }))).toMatch(/foreign key/)
    expect(fehlerVon(await chef.client.from('aufmass_zeilen').insert({ raum_id: raumId, katalog_id: fremdeLeistungId, kurztext: 'Fremde Leistung', einheit: 'm²' }))).toMatch(/foreign key/)
    // Den Betrieb der Zeile bestimmt die Anmeldung, nicht die Anfrage.
    const untergeschoben = await chef.client.from('aufmass_zeilen').insert({ raum_id: raumId, betrieb_id: fremd.betriebId, kurztext: 'Untergeschoben', einheit: 'm²' })
    expect(fehlerVon(untergeschoben)).toMatch(/row-level security|foreign key/)
    // Ändern und Löschen fremder Zeilen trifft nichts.
    expect((await fremd.client.from('aufmass_zeilen').update({ kurztext: 'Gekapert' }).eq('raum_id', raumId).select('id')).data).toEqual([])
    expect((await fremd.client.from('aufmass_zeilen').delete().eq('raum_id', raumId).select('id')).data).toEqual([])
    expect((await chef.client.from('aufmass_zeilen').select('id').eq('raum_id', raumId)).data).toHaveLength(3)
  })

  it('behält die Zeile, wenn die Leistung aus dem Katalog verschwindet', async () => {
    const zeile = await chef.client.from('aufmass_zeilen').insert({ raum_id: zweiterRaumId, katalog_id: altId, kurztext: 'Altanstrich entfernen', einheit: 'm²' }).select('id').single()
    expect(zeile.error).toBeNull()
    expect((await chef.client.from('katalog').delete().eq('id', altId).select('id')).data).toHaveLength(1)
    const danach = await chef.client.from('aufmass_zeilen').select('katalog_id, kurztext, einheit, betrieb_id').eq('id', zeile.data!.id).single()
    expect(danach.data).toEqual({ katalog_id: null, kurztext: 'Altanstrich entfernen', einheit: 'm²', betrieb_id: chef.betriebId })
  })

  it('löscht die Zeilen mit ihrem Raum', async () => {
    expect((await monteur.client.from('aufmass_raeume').delete().eq('id', zweiterRaumId).select('id')).data).toHaveLength(1)
    expect(await sql(`select 1 from public.aufmass_zeilen where raum_id = $1`, [zweiterRaumId])).toEqual([])
    expect(await sql(`select 1 from public.aufmass_zeilen where raum_id = $1`, [raumId])).toHaveLength(3)
  })

  it('lässt im Lesemodus lesen, aber nichts mehr ändern', async () => {
    await sql(`update public.abos set status = 'abgelaufen', test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [chef.betriebId])
    expect((await monteur.client.from('aufmass_zeilen').select('id').eq('raum_id', raumId)).data).toHaveLength(3)
    expect(fehlerVon(await monteur.client.from('aufmass_zeilen').insert({ raum_id: raumId, kurztext: 'Zu spät', einheit: 'm²' }))).toMatch(/row-level security/)
    expect((await chef.client.from('aufmass_zeilen').update({ anzahl: 5 }).eq('raum_id', raumId).select('id')).data).toEqual([])
    expect((await chef.client.from('aufmass_zeilen').delete().eq('raum_id', raumId).select('id')).data).toEqual([])
    expect(await sql(`select 1 from public.aufmass_zeilen where raum_id = $1`, [raumId])).toHaveLength(3)
  })
})
