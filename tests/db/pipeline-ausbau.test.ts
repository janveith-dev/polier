import { describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, type Client } from './helfer'

// Pipeline-Ausbau: Wahrscheinlichkeit je Anfrage, Anfrage entsteht mit dem
// Versand oder der Annahme eines Angebots, der Wert folgt dem Angebot.

/** Angebot mit einer Position. Netto = 10 × Einzelpreis. */
async function angebot(client: Client, kundeId: string, felder: { anfrage_id?: string; einzelpreis?: number; titel?: string; typ?: 'angebot' | 'nachtrag'; auftrag_id?: string } = {}) {
  const a = await client
    .from('angebote')
    .insert({ kunde_id: kundeId, anfrage_id: felder.anfrage_id, titel: felder.titel ?? 'Fassade streichen', typ: felder.typ, auftrag_id: felder.auftrag_id })
    .select('id, nummer')
    .single()
  if (a.error) throw a.error
  const p = await client.from('angebot_positionen').insert({ angebot_id: a.data.id, kurztext: 'Anstrich', menge: 10, einheit: 'm²', einzelpreis_cents: felder.einzelpreis ?? 1500 })
  if (p.error) throw p.error
  return a.data
}

const anfrageZu = async (client: Client, angebotId: string) => {
  const a = await client.from('angebote').select('anfrage_id, netto_cents').eq('id', angebotId).single()
  if (!a.data?.anfrage_id) return { angebot: a.data, anfrage: null }
  const anfrage = await client.from('anfragen').select('*').eq('id', a.data.anfrage_id).single()
  return { angebot: a.data, anfrage: anfrage.data }
}

describe('Wahrscheinlichkeit je Anfrage', () => {
  it('nimmt 0 bis 100 und leer, sonst nichts', async () => {
    const b = await betriebAnlegen()
    const buero = await kollegeAnlegen(b, 'buero')
    const monteur = await kollegeAnlegen(b, 'monteur')
    const kunde = await kundeAnlegen(b.client)

    const neu = await buero.client.from('anfragen').insert({ kunde_id: kunde.id, titel: 'Wohnung streichen', wert_cents: 210000 }).select('id, wahrscheinlichkeit').single()
    expect(neu.error).toBeNull()
    expect(neu.data?.wahrscheinlichkeit).toBeNull()

    for (const wert of [0, 75, 100]) {
      const ok = await buero.client.from('anfragen').update({ wahrscheinlichkeit: wert }).eq('id', neu.data!.id).select('wahrscheinlichkeit').single()
      expect(ok.data?.wahrscheinlichkeit).toBe(wert)
    }
    for (const wert of [-1, 101]) {
      const nein = await buero.client.from('anfragen').update({ wahrscheinlichkeit: wert }).eq('id', neu.data!.id)
      expect(fehlerVon(nein)).not.toBe('')
    }
    const leer = await buero.client.from('anfragen').update({ wahrscheinlichkeit: null }).eq('id', neu.data!.id).select('wahrscheinlichkeit').single()
    expect(leer.data?.wahrscheinlichkeit).toBeNull()

    // Die Pipeline bleibt Sache des Büros.
    expect((await monteur.client.from('anfragen').select('id')).data).toEqual([])
    const fremd = await monteur.client.from('anfragen').update({ wahrscheinlichkeit: 5 }).eq('id', neu.data!.id).select('id')
    expect(fremd.data ?? []).toEqual([])
  })
})

describe('Anfrage entsteht mit dem Angebot', () => {
  it('legt beim Versand eine Anfrage an, wenn noch keine dranhängt', async () => {
    const b = await betriebAnlegen()
    const buero = await kollegeAnlegen(b, 'buero')
    const fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const a = await angebot(buero.client, kunde.id, { titel: 'Treppenhaus streichen' })

    // Ein Entwurf allein steht noch nicht in der Pipeline.
    expect((await b.client.from('anfragen').select('id')).data).toEqual([])

    const versand = await buero.client.rpc('angebot_versenden', { p_angebot_id: a.id })
    expect(versand.error).toBeNull()

    const { anfrage } = await anfrageZu(b.client, a.id)
    expect(anfrage).toMatchObject({
      titel: 'Treppenhaus streichen',
      status: 'angebot',
      quelle: 'sonstiges',
      kunde_id: kunde.id,
      wert_cents: 15000,
      wahrscheinlichkeit: null,
      zustaendig_id: buero.mitarbeiterId,
    })

    // Aufgabe und Verlauf hängen an derselben Anfrage.
    const aufgabe = await b.client.from('aufgaben').select('anfrage_id').eq('angebot_id', a.id).single()
    expect(aufgabe.data?.anfrage_id).toBe(anfrage!.id)
    const verlauf = await b.client.from('aktivitaeten').select('anfrage_id, text').eq('angebot_id', a.id)
    expect(verlauf.data).toEqual([{ anfrage_id: anfrage!.id, text: `Angebot ${a.nummer} versendet` }])

    // Noch einmal versenden legt nichts doppelt an.
    await buero.client.rpc('angebot_versenden', { p_angebot_id: a.id })
    expect((await b.client.from('anfragen').select('id')).data).toHaveLength(1)

    // Und der Nachbarbetrieb sieht davon nichts.
    expect((await fremd.client.from('anfragen').select('id')).data).toEqual([])
  })

  it('zieht den Wert einer bestehenden Anfrage auf die Angebotssumme', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const anfrage = await b.client
      .from('anfragen')
      .insert({ kunde_id: kunde.id, titel: 'Büro streichen', wert_cents: 500000, wahrscheinlichkeit: 80, quelle: 'empfehlung', status: 'besichtigung' })
      .select('id')
      .single()
    const a = await angebot(b.client, kunde.id, { anfrage_id: anfrage.data!.id, einzelpreis: 42000 })

    // Solange das Angebot Entwurf ist, bleibt die Schätzung stehen.
    expect((await b.client.from('anfragen').select('wert_cents').eq('id', anfrage.data!.id).single()).data?.wert_cents).toBe(500000)

    await b.client.rpc('angebot_versenden', { p_angebot_id: a.id })
    const danach = await b.client.from('anfragen').select('status, wert_cents, wahrscheinlichkeit, quelle').eq('id', anfrage.data!.id).single()
    expect(danach.data).toEqual({ status: 'angebot', wert_cents: 420000, wahrscheinlichkeit: 80, quelle: 'empfehlung' })
    expect((await b.client.from('anfragen').select('id')).data).toHaveLength(1)
  })

  it('lässt eine verlorene Anfrage in Ruhe, wenn dazu noch ein Angebot rausgeht', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const anfrage = await b.client
      .from('anfragen')
      .insert({ kunde_id: kunde.id, titel: 'Zaun lackieren', wert_cents: 90000, status: 'verloren', verlust_grund: 'preis' })
      .select('id')
      .single()
    const a = await angebot(b.client, kunde.id, { anfrage_id: anfrage.data!.id })
    await b.client.rpc('angebot_versenden', { p_angebot_id: a.id })
    const danach = await b.client.from('anfragen').select('status, wert_cents, verlust_grund').eq('id', anfrage.data!.id).single()
    expect(danach.data).toEqual({ status: 'verloren', wert_cents: 90000, verlust_grund: 'preis' })
  })

  it('führt die Annahme ohne Versand als gewonnene Anfrage und kennt danach den Bestandskunden', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const erstes = await angebot(b.client, kunde.id, { einzelpreis: 2000 })
    const auftragId = (await b.client.rpc('angebot_annehmen', { p_angebot_id: erstes.id })).data

    const { anfrage } = await anfrageZu(b.client, erstes.id)
    expect(anfrage).toMatchObject({ status: 'gewonnen', wert_cents: 20000, quelle: 'sonstiges' })
    expect(anfrage!.abgeschlossen_am).not.toBeNull()
    const auftrag = await b.client.from('auftraege').select('anfrage_id').eq('id', auftragId!).single()
    expect(auftrag.data?.anfrage_id).toBe(anfrage!.id)

    // Zweites Angebot an denselben Kunden: Jetzt gibt es einen Auftrag.
    const zweites = await angebot(b.client, kunde.id, { titel: 'Keller streichen' })
    await b.client.rpc('angebot_versenden', { p_angebot_id: zweites.id })
    expect((await anfrageZu(b.client, zweites.id)).anfrage).toMatchObject({ status: 'angebot', quelle: 'bestandskunde' })
  })

  it('setzt bei der Annahme im Kundenportal Stufe und Wert', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const anfrage = await b.client.from('anfragen').insert({ kunde_id: kunde.id, titel: 'Bad streichen', wert_cents: 100000 }).select('id').single()
    const a = await angebot(b.client, kunde.id, { anfrage_id: anfrage.data!.id, einzelpreis: 3300 })
    const token = (await b.client.rpc('angebot_versenden', { p_angebot_id: a.id })).data!

    // Zwischen Versand und Annahme ändert das Büro die Schätzung von Hand.
    await b.client.from('anfragen').update({ wert_cents: 1 }).eq('id', anfrage.data!.id)

    const unterschrift = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const annahme = await anon().rpc('portal_angebot_entscheiden', { p_token: token, p_annehmen: true, p_name: 'Petra Wagner', p_unterschrift: unterschrift })
    expect(annahme.error).toBeNull()
    const danach = await b.client.from('anfragen').select('status, wert_cents').eq('id', anfrage.data!.id).single()
    expect(danach.data).toEqual({ status: 'gewonnen', wert_cents: 33000 })
  })

  it('lässt Nachträge außen vor', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const haupt = await angebot(b.client, kunde.id)
    const auftragId = (await b.client.rpc('angebot_annehmen', { p_angebot_id: haupt.id })).data!
    expect((await b.client.from('anfragen').select('id')).data).toHaveLength(1)

    const nachtrag = await angebot(b.client, kunde.id, { typ: 'nachtrag', auftrag_id: auftragId, titel: 'Zusätzlich Küche', einzelpreis: 900 })
    expect((await b.client.rpc('angebot_versenden', { p_angebot_id: nachtrag.id })).error).toBeNull()
    expect((await b.client.rpc('angebot_annehmen', { p_angebot_id: nachtrag.id })).data).toBe(auftragId)

    const alle = await b.client.from('anfragen').select('wert_cents, status')
    expect(alle.data).toEqual([{ wert_cents: 15000, status: 'gewonnen' }])
    expect((await b.client.from('angebote').select('anfrage_id').eq('id', nachtrag.id).single()).data?.anfrage_id).toBeNull()
  })
})

describe('Nachrichten-Vorlagen zur Anfrage', () => {
  it('kennt den Anlass Anfrage nur für Nachrichten', async () => {
    const b = await betriebAnlegen()
    const ok = await b.client.from('textbausteine').insert({ art: 'nachricht', beleg: 'anfrage', titel: 'Anfrage bestätigen', text: '{anrede},\n\nvielen Dank für Ihre Anfrage.' }).select('id')
    expect(ok.error).toBeNull()
    const falsch = await b.client.from('textbausteine').insert({ art: 'vortext', beleg: 'anfrage', titel: 'Einleitung', text: 'Text' }).select('id')
    expect(fehlerVon(falsch)).not.toBe('')
    // Die Regel für die Wartung gilt weiter.
    const wartung = await b.client.from('textbausteine').insert({ art: 'nachtext', beleg: 'wartung', titel: 'Schluss', text: 'Text' }).select('id')
    expect(fehlerVon(wartung)).not.toBe('')
  })
})
