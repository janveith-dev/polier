// Regeln und Freigaben: Was eine Regel vorschlägt, wer es sieht und was eine
// Entscheidung bewirkt. Die Vorschläge rechnet freigaben_offen bei jedem Aufruf.
import { beforeAll, describe, expect, it } from 'vitest'
import { betriebAnlegen, fehlerVon, inZeitzone, kollegeAnlegen, kundeAnlegen, sql, type Client, type TestBetrieb } from './helfer'

const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
/** Der Tag in Deutschland, um so viele Tage verschoben. */
function tag(versatz: number): string {
  const d = new Date(`${heute()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + versatz)
  return d.toISOString().slice(0, 10)
}

type Art = 'zahlung_erinnern' | 'angebot_nachfassen' | 'anfrage_beantworten' | 'bewertung_anfragen' | 'wartung_ankuendigen'

async function regel(client: Client, art: Art, tage: number, modus: 'aus' | 'vorschlag' = 'vorschlag') {
  const r = await client.from('regeln').upsert({ art, tage, modus }, { onConflict: 'betrieb_id,art' }).select('id').single()
  if (r.error) throw r.error
  return r.data.id
}

async function offen(client: Client, art?: Art) {
  const { data, error } = await client.rpc('freigaben_offen')
  if (error) throw error
  return art ? data.filter((z) => z.art === art) : data
}

/** Festgeschriebene Rechnung über 100 € netto, fällig am genannten Tag. */
async function rechnung(client: Client, kundeId: string, faellig: string): Promise<string> {
  const datum = new Date(`${faellig}T12:00:00Z`)
  datum.setUTCDate(datum.getUTCDate() - 7)
  const r = await client.from('rechnungen').insert({ kunde_id: kundeId, titel: 'Flur streichen', datum: datum.toISOString().slice(0, 10), zahlungsziel_tage: 7 }).select('id').single()
  if (r.error) throw r.error
  await client.from('rechnung_positionen').insert({ rechnung_id: r.data.id, kurztext: 'Malerarbeiten', einzelpreis_cents: 10000 })
  const fest = await client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data.id })
  if (fest.error) throw fest.error
  return r.data.id
}

/** Versendetes Angebot; der Versand liegt so viele Tage zurück. */
async function angebot(client: Client, kundeId: string, vorTagen: number): Promise<string> {
  const a = await client.from('angebote').insert({ kunde_id: kundeId, titel: 'Fassade streichen' }).select('id').single()
  if (a.error) throw a.error
  await client.from('angebot_positionen').insert({ angebot_id: a.data.id, kurztext: 'Fassade', einzelpreis_cents: 250000 })
  // Ohne die Wiedervorlage, die der Versand sonst anlegt: Was geplant ist, legt die Regel nicht vor.
  const v = await client.rpc('angebot_versenden', { p_angebot_id: a.data.id, p_nachfassen_in_tagen: 0 })
  if (v.error) throw v.error
  await sql(`update public.angebote set versendet_am = now() - make_interval(days => $2) where id = $1`, [a.data.id, vorTagen])
  return a.data.id
}

let kett: TestBetrieb
let buero: TestBetrieb
let monteur: TestBetrieb
let fremd: TestBetrieb
let kundeId: string

beforeAll(async () => {
  kett = await betriebAnlegen()
  buero = await kollegeAnlegen(kett, 'buero')
  monteur = await kollegeAnlegen(kett, 'monteur')
  fremd = await betriebAnlegen()
  kundeId = (await kundeAnlegen(kett.client, { nachname: 'Wagner', vorname: 'Petra' })).id
})

describe('Regeln', () => {
  it('schlagen ohne Eintrag nichts vor', async () => {
    await rechnung(kett.client, kundeId, tag(-30))
    expect(await offen(kett.client)).toEqual([])
  })

  it('gehören dem Büro: Der Monteur sieht und ändert sie nicht', async () => {
    const id = await regel(buero.client, 'zahlung_erinnern', 3)
    expect((await monteur.client.from('regeln').select('id')).data).toEqual([])
    expect(fehlerVon(await monteur.client.from('regeln').insert({ art: 'angebot_nachfassen', tage: 7 }))).toMatch(/row-level security/)
    const aendern = await monteur.client.from('regeln').update({ modus: 'aus' }).eq('id', id).select('id')
    expect(aendern.data).toEqual([])
    expect(await offen(monteur.client)).toEqual([])
  })

  it('gibt es je Betrieb und Art nur einmal, mit sinnvollem Abstand', async () => {
    expect(fehlerVon(await kett.client.from('regeln').insert({ art: 'zahlung_erinnern', tage: 5 }))).toMatch(/duplicate key/)
    expect((await kett.client.from('regeln').insert({ art: 'angebot_nachfassen', tage: -1 })).error).not.toBeNull()
    expect((await kett.client.from('regeln').insert({ art: 'angebot_nachfassen', tage: 400 })).error).not.toBeNull()
    expect((await kett.client.from('regeln').insert({ art: 'werbung' as Art, tage: 1 })).error).not.toBeNull()
    expect((await kett.client.from('regeln').insert({ art: 'angebot_nachfassen', tage: 7, modus: 'automatisch' })).error).not.toBeNull()
  })

  it('bleiben im Betrieb', async () => {
    expect((await fremd.client.from('regeln').select('id')).data).toEqual([])
    expect(await offen(fremd.client)).toEqual([])
    await regel(fremd.client, 'zahlung_erinnern', 0)
    expect(await offen(fremd.client)).toEqual([])
  })
})

describe('Zahlung erinnern', () => {
  let ueberfaellig: string

  it('legt die Rechnung vor, sobald sie so lange fällig ist wie eingestellt', async () => {
    await regel(kett.client, 'zahlung_erinnern', 3)
    ueberfaellig = await rechnung(kett.client, kundeId, tag(-3))
    const knapp = await rechnung(kett.client, kundeId, tag(-2))
    const liste = await offen(buero.client, 'zahlung_erinnern')
    const ids = liste.map((z) => z.bezug_id)
    expect(ids).toContain(ueberfaellig)
    expect(ids).not.toContain(knapp)
    expect(liste.find((z) => z.bezug_id === ueberfaellig)).toMatchObject({
      stichtag: tag(-3),
      seit: tag(0),
      datum: tag(-3),
      kunde_id: kundeId,
      kunde: 'Petra Wagner',
      titel: 'Flur streichen',
      betrag_cents: 11900,
    })
    expect(liste.find((z) => z.bezug_id === ueberfaellig)!.nummer).toMatch(/^RE-/)
  })

  it('rechnet den Tag nach deutscher Zeit, egal welche Zone die Anfrage mitbringt', async () => {
    for (const zone of ['Pacific/Kiritimati', 'Etc/GMT+12']) {
      const ids = (await offen(await inZeitzone(buero, zone), 'zahlung_erinnern')).map((z) => z.bezug_id)
      expect(ids).toContain(ueberfaellig)
    }
  })

  it('nennt nach einer Teilzahlung den Rest und schweigt, wenn bezahlt oder gemahnt ist', async () => {
    const teil = await rechnung(kett.client, kundeId, tag(-10))
    const bezahlt = await rechnung(kett.client, kundeId, tag(-10))
    const gemahnt = await rechnung(kett.client, kundeId, tag(-10))
    expect((await kett.client.from('zahlungen').insert({ rechnung_id: teil, betrag_cents: 5000 })).error).toBeNull()
    expect((await kett.client.from('zahlungen').insert({ rechnung_id: bezahlt, betrag_cents: 11900 })).error).toBeNull()
    expect((await kett.client.rpc('mahnung_erstellen', { p_rechnung_id: gemahnt, p_frist_tage: 7 })).error).toBeNull()
    const liste = await offen(kett.client, 'zahlung_erinnern')
    expect(liste.find((z) => z.bezug_id === teil)?.betrag_cents).toBe(6900)
    expect(liste.map((z) => z.bezug_id)).not.toContain(bezahlt)
    expect(liste.map((z) => z.bezug_id)).not.toContain(gemahnt)
  })

  it('legt nichts vor, wozu schon eine Wiedervorlage offen ist', async () => {
    const id = await rechnung(kett.client, kundeId, tag(-10))
    const aufgabe = await kett.client.from('aufgaben').insert({ titel: 'Frau Wagner anrufen', art: 'nachfassen', rechnung_id: id, kunde_id: kundeId }).select('id').single()
    expect(aufgabe.error).toBeNull()
    expect((await offen(kett.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).not.toContain(id)
    await kett.client.from('aufgaben').update({ erledigt_am: new Date().toISOString() }).eq('id', aufgabe.data!.id)
    expect((await offen(kett.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).toContain(id)
  })

  it('schweigt, solange die Regel aus ist', async () => {
    await regel(kett.client, 'zahlung_erinnern', 3, 'aus')
    expect(await offen(kett.client, 'zahlung_erinnern')).toEqual([])
    await regel(kett.client, 'zahlung_erinnern', 3)
    expect((await offen(kett.client, 'zahlung_erinnern')).length).toBeGreaterThan(0)
  })
})

describe('Entscheidungen', () => {
  it('nehmen den Vorschlag vom Tisch, für alle im Büro', async () => {
    const id = await rechnung(kett.client, kundeId, tag(-20))
    const zeile = (await offen(buero.client, 'zahlung_erinnern')).find((z) => z.bezug_id === id)!
    const e = await buero.client.from('regel_entscheidungen').insert({ art: zeile.art, bezug_id: zeile.bezug_id, stichtag: zeile.stichtag, entscheidung: 'verworfen' }).select('id, entschieden_von').single()
    expect(e.error).toBeNull()
    expect(e.data!.entschieden_von).toBe(buero.mitarbeiterId)
    expect((await offen(kett.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).not.toContain(id)

    // Zweimal entscheiden geht nicht, zurücknehmen schon.
    expect(fehlerVon(await kett.client.from('regel_entscheidungen').insert({ art: zeile.art, bezug_id: zeile.bezug_id, stichtag: zeile.stichtag, entscheidung: 'erledigt' }))).toMatch(/duplicate key/)
    expect((await kett.client.from('regel_entscheidungen').delete().eq('id', e.data!.id)).error).toBeNull()
    expect((await offen(kett.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).toContain(id)
  })

  it('gehören dem Büro und dem eigenen Betrieb', async () => {
    const id = await rechnung(kett.client, kundeId, tag(-20))
    const werte = { art: 'zahlung_erinnern', bezug_id: id, stichtag: tag(-20), entscheidung: 'verworfen' }
    expect(fehlerVon(await monteur.client.from('regel_entscheidungen').insert(werte))).toMatch(/row-level security/)
    // Ein fremder Betrieb kann für sich etwas eintragen, bei uns ändert das nichts.
    expect((await fremd.client.from('regel_entscheidungen').insert(werte)).error).toBeNull()
    expect(fehlerVon(await fremd.client.from('regel_entscheidungen').insert({ ...werte, betrieb_id: kett.betriebId, stichtag: tag(-19) }))).toMatch(/row-level security/)
    expect((await offen(kett.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).toContain(id)
    expect((await kett.client.from('regel_entscheidungen').select('id').eq('bezug_id', id)).data).toEqual([])
  })
})

describe('Angebot nachfassen', () => {
  it('legt versendete Angebote vor und vergisst alte', async () => {
    await regel(kett.client, 'angebot_nachfassen', 7)
    const reif = await angebot(kett.client, kundeId, 8)
    const frisch = await angebot(kett.client, kundeId, 2)
    const uralt = await angebot(kett.client, kundeId, 120)
    const angenommen = await angebot(kett.client, kundeId, 10)
    await sql(`update public.angebote set status = 'angenommen', angenommen_am = now() where id = $1`, [angenommen])
    const liste = await offen(kett.client, 'angebot_nachfassen')
    expect(liste.map((z) => z.bezug_id)).toEqual([reif])
    expect(liste[0]).toMatchObject({ stichtag: tag(-8), seit: tag(-1), betrag_cents: 297500, titel: 'Fassade streichen' })
    expect([frisch, uralt, angenommen]).not.toContain(liste[0].bezug_id)
  })

  it('legt nichts vor, wenn der Versand schon eine Wiedervorlage angelegt hat', async () => {
    const a = await kett.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Zaun streichen' }).select('id').single()
    await kett.client.from('angebot_positionen').insert({ angebot_id: a.data!.id, kurztext: 'Zaun', einzelpreis_cents: 80000 })
    expect((await kett.client.rpc('angebot_versenden', { p_angebot_id: a.data!.id })).error).toBeNull()
    await sql(`update public.angebote set versendet_am = now() - interval '20 days' where id = $1`, [a.data!.id])
    expect((await offen(kett.client, 'angebot_nachfassen')).map((z) => z.bezug_id)).not.toContain(a.data!.id)
  })

  it('legt ein Angebot nach neuem Versand noch einmal vor', async () => {
    const id = await angebot(kett.client, kundeId, 30)
    const erste = (await offen(kett.client, 'angebot_nachfassen')).find((z) => z.bezug_id === id)!
    await kett.client.from('regel_entscheidungen').insert({ art: erste.art, bezug_id: id, stichtag: erste.stichtag, entscheidung: 'erledigt' })
    expect((await offen(kett.client, 'angebot_nachfassen')).map((z) => z.bezug_id)).not.toContain(id)
    await sql(`update public.angebote set versendet_am = now() - interval '9 days' where id = $1`, [id])
    expect((await offen(kett.client, 'angebot_nachfassen')).find((z) => z.bezug_id === id)?.stichtag).toBe(tag(-9))
  })
})

describe('Anfrage, Bewertung, Wartung', () => {
  it('legt Anfragen vor, auf die noch niemand reagiert hat', async () => {
    await regel(kett.client, 'anfrage_beantworten', 2)
    const alt = await kett.client.from('anfragen').insert({ titel: 'Wohnzimmer streichen', kontakt_name: 'Frau Scholz', kontakt_email: 'scholz@example.org' }).select('id').single()
    const neu = await kett.client.from('anfragen').insert({ titel: 'Zaun lasieren' }).select('id').single()
    const weiter = await kett.client.from('anfragen').insert({ titel: 'Büro tapezieren', status: 'besichtigung' }).select('id').single()
    expect(alt.error ?? neu.error ?? weiter.error).toBeNull()
    await sql(`update public.anfragen set eingegangen_am = now() - interval '3 days' where id = any($1)`, [[alt.data!.id, weiter.data!.id]])
    const liste = await offen(kett.client, 'anfrage_beantworten')
    expect(liste.map((z) => z.bezug_id)).toEqual([alt.data!.id])
    expect(liste[0]).toMatchObject({ kunde_id: null, kunde: 'Frau Scholz', nummer: null, titel: 'Wohnzimmer streichen', seit: tag(-1) })
  })

  it('schlägt die Bewertung nach dem Abschluss vor, bis eine angefragt ist', async () => {
    await regel(kett.client, 'bewertung_anfragen', 2)
    const fertig = await kett.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Praxis streichen' }).select('id').single()
    const laeuft = await kett.client.from('auftraege').insert({ kunde_id: kundeId, titel: 'Treppenhaus' }).select('id').single()
    expect(fertig.error ?? laeuft.error).toBeNull()
    await sql(`update public.auftraege set status = 'abgeschlossen', abgeschlossen_am = $2 where id = $1`, [fertig.data!.id, tag(-3)])
    const liste = await offen(kett.client, 'bewertung_anfragen')
    expect(liste.map((z) => z.bezug_id)).toEqual([fertig.data!.id])
    expect(liste[0]).toMatchObject({ stichtag: tag(-3), seit: tag(-1), titel: 'Praxis streichen', kunde: 'Petra Wagner' })

    const anfrage = await kett.client.rpc('bewertung_anfragen', { p_kunde_id: kundeId, p_auftrag_id: fertig.data!.id })
    expect(anfrage.error).toBeNull()
    expect(await offen(kett.client, 'bewertung_anfragen')).toEqual([])
  })

  it('kündigt die Wartung vor der Fälligkeit an, jedes Mal neu', async () => {
    await regel(kett.client, 'wartung_ankuendigen', 14)
    const bald = await kett.client.from('wartungsvertraege').insert({ kunde_id: kundeId, bezeichnung: 'Fassadenpflege', intervall_monate: 12, naechste_faelligkeit: tag(10), beginn: tag(-355) }).select('id').single()
    const fern = await kett.client.from('wartungsvertraege').insert({ kunde_id: kundeId, bezeichnung: 'Holzschutz', intervall_monate: 12, naechste_faelligkeit: tag(40), beginn: tag(-325) }).select('id').single()
    const ruht = await kett.client.from('wartungsvertraege').insert({ kunde_id: kundeId, bezeichnung: 'Alt', intervall_monate: 12, naechste_faelligkeit: tag(5), beginn: tag(-360), aktiv: false }).select('id').single()
    expect(bald.error ?? fern.error ?? ruht.error).toBeNull()
    const liste = await offen(kett.client, 'wartung_ankuendigen')
    expect(liste.map((z) => z.bezug_id)).toEqual([bald.data!.id])
    expect(liste[0]).toMatchObject({ stichtag: tag(10), seit: tag(-4), datum: tag(10), titel: 'Fassadenpflege' })

    await kett.client.from('regel_entscheidungen').insert({ art: 'wartung_ankuendigen', bezug_id: bald.data!.id, stichtag: tag(10), entscheidung: 'erledigt' })
    expect(await offen(kett.client, 'wartung_ankuendigen')).toEqual([])
    // Nächstes Jahr ist es ein neuer Vorschlag.
    await sql(`update public.wartungsvertraege set naechste_faelligkeit = $2 where id = $1`, [bald.data!.id, tag(12)])
    expect((await offen(kett.client, 'wartung_ankuendigen')).map((z) => z.stichtag)).toEqual([tag(12)])
  })
})

describe('Lesemodus', () => {
  it('zeigt die Vorschläge weiter, nimmt aber keine Entscheidung und keine Regel mehr an', async () => {
    const b = await betriebAnlegen()
    const k = (await kundeAnlegen(b.client)).id
    await regel(b.client, 'zahlung_erinnern', 0)
    const id = await rechnung(b.client, k, tag(-5))
    await sql(`update public.abos set status = 'test', test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [b.betriebId])
    expect((await offen(b.client, 'zahlung_erinnern')).map((z) => z.bezug_id)).toEqual([id])
    expect(fehlerVon(await b.client.from('regel_entscheidungen').insert({ art: 'zahlung_erinnern', bezug_id: id, stichtag: tag(-5), entscheidung: 'verworfen' }))).toMatch(/row-level security/)
    expect((await b.client.from('regeln').update({ modus: 'aus' }).eq('art', 'zahlung_erinnern').select('id')).data).toEqual([])
  })
})
