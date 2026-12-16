import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { fotoPfad, istSchonHochgeladen } from '../../src/lib/puffer'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Ohne Netz merkt sich das Gerät Einträge ins Bautagebuch und Fotos und trägt
// sie später nach (src/lib/puffer.ts). Das Nachtragen verlässt sich darauf,
// dass ein wiederholter Versuch nichts doppelt anlegt und dass der Server
// weiterhin alles prüft, was das Gerät schickt. Genau das steht hier.

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const bild = () => new Blob([PNG], { type: 'image/png' })

describe('Nachtragen aus dem Zwischenspeicher', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let auftragId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(chef.client)
    const auftrag = await chef.client.from('auftraege').insert({ kunde_id: kunde.id, titel: 'Treppenhaus streichen' }).select('id').single()
    expect(auftrag.error).toBeNull()
    auftragId = auftrag.data!.id
  })

  describe('Eintrag ins Bautagebuch', () => {
    const id = randomUUID()
    const werte = () => ({ id, auftrag_id: auftragId, datum: '2026-12-03', wetter: null, text: 'Decke im Flur gespachtelt.' })

    it('legt den Eintrag mit der Kennung des Geräts an und nennt den Monteur als Verfasser', async () => {
      expect((await monteur.client.from('bautagebuch').insert(werte())).error).toBeNull()
      const zeile = await chef.client.from('bautagebuch').select('id, erstellt_von, betrieb_id').eq('id', id).single()
      expect(zeile.data).toEqual({ id, erstellt_von: monteur.mitarbeiterId, betrieb_id: chef.betriebId })
    })

    it('meldet beim zweiten Versuch die schon vorhandene Zeile, statt sie doppelt anzulegen', async () => {
      const nochmal = await monteur.client.from('bautagebuch').insert(werte())
      expect(nochmal.error?.code).toBe('23505')
      expect(nochmal.error?.message).toMatch(/bautagebuch_pkey/)
      expect((await chef.client.from('bautagebuch').select('id').eq('auftrag_id', auftragId)).data).toHaveLength(1)
    })

    it('nennt den fehlenden Auftrag beim Namen', async () => {
      const ohneAuftrag = await monteur.client.from('bautagebuch').insert({ ...werte(), id: randomUUID(), auftrag_id: randomUUID() })
      expect(fehlerVon(ohneAuftrag)).toMatch(/bautagebuch_auftrag_id_betrieb_id_fkey/)
    })

    it('lässt sich weder einem anderen Betrieb noch einer anderen Person unterschieben', async () => {
      const fremderAuftrag = await fremd.client.from('bautagebuch').insert({ ...werte(), id: randomUUID() })
      expect(fehlerVon(fremderAuftrag)).toMatch(/foreign key|row-level security/)
      // Ein Monteur schreibt nur im eigenen Namen und nur im eigenen Betrieb.
      const alsChef = randomUUID()
      expect(fehlerVon(await monteur.client.from('bautagebuch').insert({ ...werte(), id: alsChef, erstellt_von: chef.mitarbeiterId }))).toMatch(/row-level security/)
      const imFremdenBetrieb = randomUUID()
      expect(fehlerVon(await monteur.client.from('bautagebuch').insert({ ...werte(), id: imFremdenBetrieb, betrieb_id: fremd.betriebId }))).toMatch(/row-level security|foreign key/)
      expect(await sql('select 1 from public.bautagebuch where id = any($1::uuid[])', [[alsChef, imFremdenBetrieb]])).toEqual([])
      expect((await fremd.client.from('bautagebuch').select('id')).data).toEqual([])
    })
  })

  describe('Foto', () => {
    const id = randomUUID()
    const vorgang = () => ({
      art: 'foto_anlegen' as const,
      id,
      werte: { betrieb_id: chef.betriebId, bezug: 'auftrag' as const, bezug_id: auftragId, name: 'IMG_0412.png', mime: 'image/png', groesse: PNG.length },
    })
    const verweis = (pfad: string) => ({ id, pfad, name: 'IMG_0412.png', mime: 'image/png', groesse: PNG.length, bezug: 'auftrag', bezug_id: auftragId })

    it('lädt hoch und legt den Verweis mit der Kennung des Geräts an', async () => {
      const pfad = fotoPfad(vorgang(), 'IMG_0412.png')
      const hoch = await monteur.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png', upsert: false })
      expect(hoch.error).toBeNull()
      expect((await monteur.client.from('dateien').insert(verweis(pfad))).error).toBeNull()
      const zeile = await chef.client.from('dateien').select('id, erstellt_von').eq('id', id).single()
      expect(zeile.data).toEqual({ id, erstellt_von: monteur.mitarbeiterId })
    })

    it('erkennt beim zweiten Versuch die Datei und den Verweis als schon angekommen', async () => {
      const pfad = fotoPfad(vorgang(), 'IMG_0412.png')
      const hoch = await monteur.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png', upsert: false })
      expect(hoch.error).not.toBeNull()
      expect(istSchonHochgeladen(hoch.error as { message: string; status?: number; statusCode?: string })).toBe(true)
      const nochmal = await monteur.client.from('dateien').insert(verweis(pfad))
      expect(nochmal.error?.code).toBe('23505')
      expect(nochmal.error?.message).toMatch(/dateien_(pkey|pfad_key)/)
      expect((await chef.client.from('dateien').select('id').eq('bezug', 'auftrag').eq('bezug_id', auftragId)).data).toHaveLength(1)
    })

    it('hält eine echte Absage des Speichers nicht für eine angekommene Datei', async () => {
      const fremderPfad = fotoPfad({ ...vorgang(), id: randomUUID(), werte: { ...vorgang().werte, betrieb_id: fremd.betriebId } }, 'x.png')
      const hoch = await monteur.client.storage.from('dateien').upload(fremderPfad, bild(), { contentType: 'image/png', upsert: false })
      expect(hoch.error).not.toBeNull()
      expect(istSchonHochgeladen(hoch.error as { message: string; status?: number; statusCode?: string })).toBe(false)
      // Auch der Verweis in einen fremden Ordner scheitert.
      const fremderVerweis = await monteur.client.from('dateien').insert({ ...verweis(fremderPfad), id: randomUUID() })
      expect(fehlerVon(fremderVerweis)).toMatch(/check constraint|row-level security/)
    })
  })

  it('nimmt im Lesemodus nichts mehr an, auch nicht nachgetragen', async () => {
    await sql(`update public.abos set status = 'abgelaufen', test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [chef.betriebId])
    const eintrag = await monteur.client.from('bautagebuch').insert({ id: randomUUID(), auftrag_id: auftragId, datum: '2026-12-04', wetter: null, text: 'Nach Ablauf.' })
    expect(fehlerVon(eintrag)).toMatch(/row-level security/)
    const id = randomUUID()
    const pfad = `${chef.betriebId}/auftrag/${auftragId}/${id}-spaet.png`
    const hoch = await monteur.client.storage.from('dateien').upload(pfad, bild(), { contentType: 'image/png', upsert: false })
    expect(hoch.error).not.toBeNull()
    expect(istSchonHochgeladen(hoch.error as { message: string; status?: number; statusCode?: string })).toBe(false)
  })
})
