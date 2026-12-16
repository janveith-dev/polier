import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { entwurfLage, type ServerStand } from '../../src/features/protokolle/entwurf'
import { fotoPfad } from '../../src/lib/puffer'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, sql, type TestBetrieb } from './helfer'

// Eingaben in ein Protokoll, die ohne Netz auf dem Gerät gewartet haben,
// gehen nur raus, wenn das Protokoll noch den Stand von damals hat
// (src/features/protokolle/entwurf.ts). Das Nachtragen verlässt sich darauf,
// dass die Datenbank bei einem anderen Stand nichts schreibt, dass ein
// wiederholter Versuch als angekommen erkennbar ist und dass der Server
// weiterhin alles prüft, was das Gerät schickt. Genau das steht hier.

const SPALTEN = 'status, aktualisiert_am, werte, maengel, monteur_name, monteur_unterschrift, kunde_name, kunde_unterschrift'
const BILD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const PNG = Uint8Array.from(atob(BILD.slice(BILD.indexOf(',') + 1)), (c) => c.charCodeAt(0))

describe('Protokoll-Entwurf vom Gerät nachtragen', () => {
  let chef: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb

  async function protokollAnlegen(wer: TestBetrieb = monteur, titel = 'Dichtheitsprüfung Bad OG') {
    const zeile = await wer.client.from('protokolle').insert({ titel, felder: [], mit_maengelliste: true }).select('id, aktualisiert_am').single()
    expect(zeile.error).toBeNull()
    return zeile.data!
  }

  async function stand(wer: TestBetrieb, id: string): Promise<ServerStand | null> {
    const zeile = await wer.client.from('protokolle').select(SPALTEN).eq('id', id).maybeSingle()
    expect(zeile.error).toBeNull()
    return zeile.data
  }

  /** So trägt das Gerät nach: nur wenn die Zeile noch den Stand von damals hat. */
  const nachtragen = (wer: TestBetrieb, id: string, basis: string, aenderung: object) =>
    wer.client
      .from('protokolle')
      // Bewusst ohne Typprüfung: Hier kommt auch an, was ein Gerät nie schicken dürfte.
      .update(aenderung as never)
      .eq('id', id)
      .eq('aktualisiert_am', basis)
      .select('id, aktualisiert_am')

  beforeAll(async () => {
    chef = await betriebAnlegen()
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
  })

  it('schreibt, solange niemand das Protokoll angefasst hat, und der Stand rückt weiter', async () => {
    const p = await protokollAnlegen()
    const aenderung = { werte: { anlagenteil: 'Bad OG', dicht: true }, monteur_name: 'Mo Aydin', monteur_unterschrift: BILD }
    const antwort = await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)
    expect(antwort.error).toBeNull()
    expect(antwort.data).toHaveLength(1)
    expect(antwort.data![0].aktualisiert_am).not.toBe(p.aktualisiert_am)
    expect(await stand(chef, p.id)).toMatchObject({ status: 'entwurf', werte: { anlagenteil: 'Bad OG', dicht: true }, monteur_name: 'Mo Aydin', monteur_unterschrift: BILD })
  })

  it('schreibt nichts, wenn das Protokoll inzwischen geändert wurde, und meldet das ohne Fehler', async () => {
    const p = await protokollAnlegen()
    // Das Büro trägt etwas ein, während der Monteur ohne Netz ausfüllt.
    expect((await chef.client.from('protokolle').update({ werte: { dicht: false } }).eq('id', p.id)).error).toBeNull()
    const aenderung = { werte: { dicht: true }, kunde_name: 'Frau Berger' }
    const antwort = await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)
    expect(antwort.error).toBeNull()
    expect(antwort.data).toEqual([])
    const jetzt = await stand(monteur, p.id)
    expect(jetzt).toMatchObject({ werte: { dicht: false }, kunde_name: null })
    expect(entwurfLage(aenderung, p.aktualisiert_am, jetzt)).toBe('geaendert')
  })

  it('erkennt beim zweiten Versuch, dass der erste angekommen ist', async () => {
    const p = await protokollAnlegen()
    // Die Datenbank sortiert die Schlüssel um: Der Vergleich darf daran nicht hängen.
    const aenderung = { werte: { z_notiz: 'Fuge nachgezogen', anlagenteil: 'Bad OG', pruefdruck: 11.5, dicht: true }, maengel: [{ id: 'm1', beschreibung: 'Silikonfuge offen', erledigt: false }], kunde_unterschrift: BILD }
    expect((await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)).data).toHaveLength(1)
    const nochmal = await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)
    expect(nochmal.error).toBeNull()
    expect(nochmal.data).toEqual([])
    expect(entwurfLage(aenderung, p.aktualisiert_am, await stand(monteur, p.id))).toBe('erledigt')
  })

  it('schließt mit den Eingaben zusammen ab, und der Abschluss lässt sich gefahrlos wiederholen', async () => {
    const p = await protokollAnlegen()
    const aenderung = { status: 'abgeschlossen', werte: { dicht: true }, monteur_name: 'Mo Aydin', monteur_unterschrift: BILD, kunde_name: null }
    expect((await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)).data).toHaveLength(1)
    const zu = await sql<{ status: string; zu: boolean }>('select status, abgeschlossen_am is not null as zu from public.protokolle where id = $1', [p.id])
    expect(zu).toEqual([{ status: 'abgeschlossen', zu: true }])
    expect((await nachtragen(monteur, p.id, p.aktualisiert_am, aenderung)).data).toEqual([])
    expect(entwurfLage(aenderung, p.aktualisiert_am, await stand(monteur, p.id))).toBe('erledigt')
  })

  it('lässt am Inhalt nichts mehr nachtragen, wenn inzwischen jemand abgeschlossen hat', async () => {
    const p = await protokollAnlegen()
    const zu = await chef.client.from('protokolle').update({ status: 'abgeschlossen', monteur_name: 'Kai Kett' }).eq('id', p.id).select('aktualisiert_am').single()
    expect(zu.error).toBeNull()
    const aenderung = { werte: { dicht: true }, maengel: [{ id: 'm1', beschreibung: 'Fuge offen' }] }
    const jetzt = await stand(monteur, p.id)
    expect(entwurfLage(aenderung, p.aktualisiert_am, jetzt)).toBe('abgeschlossen')
    // Auch mit dem neuen Stand nimmt die Datenbank den Inhalt nicht mehr an.
    expect(fehlerVon(await nachtragen(monteur, p.id, zu.data!.aktualisiert_am, aenderung))).toMatch(/abgeschlossen/)
    expect(await stand(chef, p.id)).toMatchObject({ status: 'abgeschlossen', werte: {}, maengel: [] })
    // Die Mängelliste lebt weiter.
    const nurMaengel = { maengel: aenderung.maengel }
    expect(entwurfLage(nurMaengel, zu.data!.aktualisiert_am, jetzt)).toBe('uebernehmen')
    expect((await nachtragen(monteur, p.id, zu.data!.aktualisiert_am, nurMaengel)).data).toHaveLength(1)
  })

  it('öffnet für einen Monteur kein abgeschlossenes Protokoll wieder', async () => {
    const p = await protokollAnlegen()
    const zu = await monteur.client.from('protokolle').update({ status: 'abgeschlossen', monteur_name: 'Mo Aydin' }).eq('id', p.id).select('aktualisiert_am').single()
    expect(zu.error).toBeNull()
    expect(fehlerVon(await nachtragen(monteur, p.id, zu.data!.aktualisiert_am, { status: 'entwurf' }))).toMatch(/Büro/)
    expect((await stand(chef, p.id))?.status).toBe('abgeschlossen')
  })

  it('nimmt als Unterschrift nur ein gezeichnetes Bild an', async () => {
    const p = await protokollAnlegen()
    expect(fehlerVon(await nachtragen(monteur, p.id, p.aktualisiert_am, { kunde_unterschrift: 'https://example.org/unterschrift.png' }))).toMatch(/check constraint/)
    expect((await stand(chef, p.id))?.kunde_unterschrift).toBeNull()
  })

  it('setzt weder Freigabe noch Betrieb, auch wenn ein Gerät das mitschickt', async () => {
    const p = await protokollAnlegen()
    const zu = await monteur.client.from('protokolle').update({ status: 'abgeschlossen', monteur_name: 'Mo Aydin' }).eq('id', p.id).select('aktualisiert_am').single()
    expect(fehlerVon(await nachtragen(monteur, p.id, zu.data!.aktualisiert_am, { portal_sichtbar: true }))).toMatch(/Büro/)
    const verschoben = await nachtragen(monteur, p.id, zu.data!.aktualisiert_am, { betrieb_id: fremd.betriebId })
    expect(verschoben.error !== null || verschoben.data?.length === 0).toBe(true)
    expect(await sql('select betrieb_id, portal_sichtbar from public.protokolle where id = $1', [p.id])).toEqual([{ betrieb_id: chef.betriebId, portal_sichtbar: false }])
  })

  it('kommt an ein Protokoll eines anderen Betriebs nicht heran', async () => {
    const p = await protokollAnlegen()
    const antwort = await nachtragen(fremd, p.id, p.aktualisiert_am, { werte: { dicht: false } })
    expect(antwort.error).toBeNull()
    expect(antwort.data).toEqual([])
    // Für den Fremden gibt es das Protokoll nicht: Der Entwurf gälte dort als verwaist.
    expect(entwurfLage({ werte: { dicht: false } }, p.aktualisiert_am, await stand(fremd, p.id))).toBe('weg')
    expect((await stand(chef, p.id))?.werte).toEqual({})
  })

  it('meldet ein gelöschtes Protokoll als weg', async () => {
    const p = await protokollAnlegen()
    expect((await chef.client.from('protokolle').delete().eq('id', p.id)).error).toBeNull()
    expect((await nachtragen(monteur, p.id, p.aktualisiert_am, { werte: { dicht: true } })).data).toEqual([])
    expect(entwurfLage({ werte: { dicht: true } }, p.aktualisiert_am, await stand(monteur, p.id))).toBe('weg')
  })

  it('nimmt ein Foto zum Protokoll mit der Kennung des Geräts an', async () => {
    const p = await protokollAnlegen()
    const id = randomUUID()
    const vorgang = { art: 'foto_anlegen' as const, id, werte: { betrieb_id: chef.betriebId, bezug: 'protokoll' as const, bezug_id: p.id, name: 'zaehler.png', mime: 'image/png', groesse: PNG.length } }
    const pfad = fotoPfad(vorgang, 'zaehler.png')
    expect((await monteur.client.storage.from('dateien').upload(pfad, new Blob([PNG], { type: 'image/png' }), { contentType: 'image/png', upsert: false })).error).toBeNull()
    const verweis = { id, pfad, name: 'zaehler.png', mime: 'image/png', groesse: PNG.length, bezug: 'protokoll', bezug_id: p.id }
    expect((await monteur.client.from('dateien').insert(verweis)).error).toBeNull()
    const nochmal = await monteur.client.from('dateien').insert(verweis)
    expect(nochmal.error?.code).toBe('23505')
    expect((await chef.client.from('dateien').select('id').eq('bezug', 'protokoll').eq('bezug_id', p.id)).data).toEqual([{ id }])
  })

  it('schreibt im Lesemodus nichts und meldet dabei keinen Fehler', async () => {
    const zu = await betriebAnlegen()
    const p = await protokollAnlegen(zu, 'Abnahme Heizung')
    await sql("update public.abos set status = 'abgelaufen', test_endet_am = now() - interval '1 day' where betrieb_id = $1", [zu.betriebId])
    const aenderung = { werte: { dicht: true } }
    const antwort = await nachtragen(zu, p.id, p.aktualisiert_am, aenderung)
    expect(antwort.error).toBeNull()
    expect(antwort.data).toEqual([])
    const jetzt = await stand(zu, p.id)
    expect(jetzt?.werte).toEqual({})
    // Unverändert und trotzdem nichts geschrieben: Daran erkennt das Gerät, dass gerade nicht geschrieben werden darf.
    expect(entwurfLage(aenderung, p.aktualisiert_am, jetzt)).toBe('uebernehmen')
  })
})
