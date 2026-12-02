import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Aufmaß nehmen alle Rollen auf. Fotos liegen im Storage unter dem Ordner des
// Betriebs; die Regeln dort und in der Tabelle dateien müssen zusammenpassen.

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const bild = () => new Blob([PNG], { type: 'image/png' })

describe('Aufmaß', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let kundeId: string
  let aufmassId: string
  let raumId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    kundeId = (await kundeAnlegen(chef.client)).id
  })

  it('lässt den Monteur ein Aufmaß mit Räumen und Abzügen aufnehmen', async () => {
    const aufmass = await monteur.client.from('aufmasse').insert({ kunde_id: kundeId, titel: 'Wohnung 2. OG' }).select('id, erstellt_von').single()
    expect(aufmass.error).toBeNull()
    expect(aufmass.data?.erstellt_von).toBe(monteur.mitarbeiterId)
    aufmassId = aufmass.data!.id
    const raum = await monteur.client
      .from('aufmass_raeume')
      .insert({ aufmass_id: aufmassId, sortierung: 1, bezeichnung: 'Wohnzimmer', laenge_m: 5.2, breite_m: 4.1, hoehe_m: 2.5 })
      .select('id, laenge_m')
      .single()
    expect(raum.data?.laenge_m).toBe(5.2)
    raumId = raum.data!.id
    const abzug = await monteur.client.from('aufmass_abzuege').insert({ raum_id: raumId, art: 'tuer', breite_m: 0.885, hoehe_m: 2.01 }).select('anzahl').single()
    expect(abzug.data?.anzahl).toBe(1)
    // Das Büro sieht dasselbe Aufmaß.
    expect((await chef.client.from('aufmasse').select('id')).data).toHaveLength(1)
  })

  it('weist unsinnige Maße zurück', async () => {
    expect(fehlerVon(await chef.client.from('aufmass_abzuege').insert({ raum_id: raumId, breite_m: 0, hoehe_m: 2 }))).toMatch(/check constraint/)
    expect(fehlerVon(await chef.client.from('aufmass_raeume').insert({ aufmass_id: aufmassId, laenge_m: -1 }))).toMatch(/check constraint/)
  })

  it('hält Aufmaße anderer Betriebe unsichtbar und unerreichbar', async () => {
    expect((await fremd.client.from('aufmasse').select('id')).data).toEqual([])
    expect((await fremd.client.from('aufmass_raeume').select('id')).data).toEqual([])
    const fremderRaum = await fremd.client.from('aufmass_raeume').insert({ aufmass_id: aufmassId, bezeichnung: 'Eingeschleust' })
    expect(fehlerVon(fremderRaum)).toMatch(/foreign key/)
    const fremderAbzug = await fremd.client.from('aufmass_abzuege').insert({ raum_id: raumId, breite_m: 1, hoehe_m: 1 })
    expect(fehlerVon(fremderAbzug)).toMatch(/foreign key/)
  })

  describe('Fotos', () => {
    const pfad = (b: TestBetrieb, name: string) => `${b.betriebId}/aufmass_raum/${raumId}/${name}`
    let buerofoto: string
    let monteurfoto: string

    it('lädt in den Ordner des eigenen Betriebs hoch und verweist darauf', async () => {
      monteurfoto = pfad(chef, 'monteur.png')
      const hoch = await monteur.client.storage.from('dateien').upload(monteurfoto, bild(), { contentType: 'image/png' })
      expect(hoch.error).toBeNull()
      const zeile = await monteur.client
        .from('dateien')
        .insert({ pfad: monteurfoto, name: 'monteur.png', mime: 'image/png', groesse: PNG.length, bezug: 'aufmass_raum', bezug_id: raumId })
        .select('erstellt_von')
        .single()
      expect(zeile.data?.erstellt_von).toBe(monteur.mitarbeiterId)

      buerofoto = pfad(chef, 'buero.png')
      await chef.client.storage.from('dateien').upload(buerofoto, bild(), { contentType: 'image/png' })
      const vomBuero = await chef.client.from('dateien').insert({ pfad: buerofoto, name: 'buero.png', mime: 'image/png', bezug: 'aufmass_raum', bezug_id: raumId })
      expect(vomBuero.error).toBeNull()

      const signiert = await monteur.client.storage.from('dateien').createSignedUrls([monteurfoto, buerofoto], 60)
      expect(signiert.data?.every((s) => s.signedUrl)).toBe(true)
      const abruf = await fetch(signiert.data![0].signedUrl!)
      expect(abruf.status).toBe(200)
      expect((await abruf.arrayBuffer()).byteLength).toBe(PNG.length)
    })

    it('verweigert fremde Ordner, fremde Betriebe und anonyme Zugriffe', async () => {
      const inFremdenOrdner = await monteur.client.storage.from('dateien').upload(pfad(fremd, 'x.png'), bild(), { contentType: 'image/png' })
      expect(inFremdenOrdner.error).not.toBeNull()
      const vonFremd = await fremd.client.storage.from('dateien').upload(pfad(chef, 'y.png'), bild(), { contentType: 'image/png' })
      expect(vonFremd.error).not.toBeNull()
      const anonym = await anon().storage.from('dateien').upload(pfad(chef, 'z.png'), bild(), { contentType: 'image/png' })
      expect(anonym.error).not.toBeNull()

      // Lesen: weder die Zeilen noch die Dateien selbst.
      expect((await fremd.client.from('dateien').select('id')).data).toEqual([])
      const fremdSigniert = await fremd.client.storage.from('dateien').createSignedUrls([monteurfoto], 60)
      expect(fremdSigniert.data?.[0]?.signedUrl ?? null).toBeNull()
      expect((await fremd.client.storage.from('dateien').download(monteurfoto)).error).not.toBeNull()
      expect((await anon().storage.from('dateien').download(monteurfoto)).error).not.toBeNull()

      // Ein Verweis auf einen Pfad außerhalb des eigenen Ordners geht nicht.
      const falscherPfad = await chef.client.from('dateien').insert({ pfad: pfad(fremd, 'fremd.png'), name: 'fremd.png', bezug: 'aufmass_raum', bezug_id: raumId })
      expect(fehlerVon(falscherPfad)).toMatch(/check constraint/)
      // Und niemand lädt im Namen eines Kollegen hoch.
      const gefaelscht = await monteur.client
        .from('dateien')
        .insert({ pfad: pfad(chef, 'gefaelscht.png'), name: 'gefaelscht.png', bezug: 'aufmass_raum', bezug_id: raumId, erstellt_von: chef.mitarbeiterId })
      expect(fehlerVon(gefaelscht)).toMatch(/row-level security/)
    })

    it('lässt Monteure nur eigene Fotos löschen, das Büro alle', async () => {
      expect((await monteur.client.from('dateien').delete().eq('pfad', buerofoto).select('id')).data).toEqual([])
      await monteur.client.storage.from('dateien').remove([buerofoto])
      expect((await chef.client.storage.from('dateien').download(buerofoto)).error).toBeNull()

      expect((await chef.client.from('dateien').delete().eq('pfad', monteurfoto).select('id')).data).toHaveLength(1)
      const entfernt = await chef.client.storage.from('dateien').remove([monteurfoto])
      expect(entfernt.data).toHaveLength(1)
      expect((await chef.client.storage.from('dateien').download(monteurfoto)).error).not.toBeNull()
    })

    it('sperrt das Hochladen im Lesemodus', async () => {
      await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [chef.betriebId])
      const hoch = await chef.client.storage.from('dateien').upload(pfad(chef, 'lesemodus.png'), bild(), { contentType: 'image/png' })
      expect(hoch.error).not.toBeNull()
      // Ansehen geht weiter.
      expect((await chef.client.storage.from('dateien').download(buerofoto)).error).toBeNull()
      await sql(`update public.abos set test_endet_am = now() + interval '30 days' where betrieb_id = $1`, [chef.betriebId])
    })

    it('räumt die Verweise weg, wenn der Raum gelöscht wird', async () => {
      expect((await chef.client.from('dateien').select('id').eq('bezug_id', raumId)).data).toHaveLength(1)
      expect((await chef.client.from('aufmass_raeume').delete().eq('id', raumId).select('id')).data).toHaveLength(1)
      expect((await chef.client.from('dateien').select('id').eq('bezug_id', raumId)).data).toEqual([])
      expect((await chef.client.from('aufmass_abzuege').select('id').eq('raum_id', raumId)).data).toEqual([])
    })
  })
})
