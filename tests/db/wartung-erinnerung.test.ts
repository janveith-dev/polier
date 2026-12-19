// Erinnerung an die fällige Wartung. Geprüft wird, wann Polier dem Kunden von
// selbst schreibt, was in der Mail steht, dass nichts hinausgeht, was nicht
// mehr stimmt, und was dem Büro unter „Freigaben“ bleibt. Der Versand selbst
// steht in tests/funktionen.
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, buchungsseiteAnlegen, eindeutig, einstellungenSetzen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

const APP = 'https://polier.example'
const ANLASS = 'wartung_erinnerung'
const TAG = '(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \\d\\d\\.\\d\\d\\.\\d{4}'

interface Mail {
  id: string
  anlass: string
  an: string
  betreff: string
  text: string
  status: string
  automatisch: boolean
  absender_name: string
  antwort_an: string
  kunde_id: string | null
  wartungsvertrag_id: string | null
  stichtag: string
  verfaellt_am: Date
}

let kett: TestBetrieb
let zurueck: () => Promise<void>

const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
/** Der Tag in Deutschland, um so viele Tage verschoben. */
function tag(versatz: number): string {
  const d = new Date(`${heute()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + versatz)
  return d.toISOString().slice(0, 10)
}
const adresse = () => `${eindeutig('kunde')}@example.org`.toLowerCase()
const mailsZu = (vertragId: string) => sql<Mail>('select *, stichtag::text as stichtag from public.mails where wartungsvertrag_id = $1 order by erstellt_am', [vertragId])

/** Der Zeitplan, als wäre es heute um diese Uhrzeit in Deutschland. Die Tests laufen auch nachts. */
const vormerken = (uhrzeit = '10:00') =>
  sql("select intern.wartung_erinnerungen_vormerken((((now() at time zone 'Europe/Berlin')::date + $1::time) at time zone 'Europe/Berlin'))", [uhrzeit])

/** Was noch wartet, ist nach diesem Aufruf vom Tisch: So holt ein Lauf nur ab, was der Test gerade angelegt hat. */
const leeren = () => sql("update public.mails set status = 'verfallen' where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen')")

async function lauf(): Promise<string> {
  const kennung = randomBytes(32).toString('hex')
  await sql("insert into intern.mail_laeufe (kennung, gueltig_bis) values (sha256(convert_to($1, 'UTF8')), now() + interval '3 minutes')", [kennung])
  return kennung
}
const naechste = async () => ((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data as Record<string, unknown> | null) ?? null

type Modus = 'aus' | 'vorschlag' | 'automatisch'
async function regel(b: TestBetrieb, modus: Modus, tage = 14) {
  const r = await b.client.from('regeln').upsert({ art: 'wartung_ankuendigen', tage, modus } as never, { onConflict: 'betrieb_id,art' }).select('id').single()
  if (r.error) throw r.error
}

/** Ein Betrieb mit Adresse für Antworten, der Mails verschicken kann und die Wartung von selbst ankündigt. */
async function betrieb(modus: Modus = 'automatisch', abo: 'aktiv' | 'test' = 'aktiv'): Promise<TestBetrieb> {
  const b = await betriebAnlegen()
  await b.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', b.betriebId)
  if (abo === 'aktiv') await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [b.betriebId])
  await regel(b, modus)
  return b
}

/** Ein Wartungsvertrag mit jährlichem Intervall, fällig in so vielen Tagen. Ohne Angabe bekommt er einen neuen Kunden mit Adresse. */
async function vertrag(b: TestBetrieb, inTagen: number, felder: Record<string, unknown> = {}): Promise<{ id: string; kunde_id: string; an: string | null }> {
  const an = 'email' in felder ? (felder.email as string | null) : adresse()
  const kundeId = (felder.kunde_id as string | undefined) ?? (await kundeAnlegen(b.client, { email: an })).id
  const { email: _, ...rest } = felder
  const werte = { bezeichnung: 'Wartung Gastherme', intervall_monate: 12, beginn: tag(inTagen - 365), notiz: 'Schlüssel liegt beim Nachbarn', ...rest, kunde_id: kundeId, naechste_faelligkeit: tag(inTagen) }
  const { data, error } = await b.client.from('wartungsvertraege').insert(werte as never).select('id, kunde_id').single()
  if (error) throw error
  return { ...data, an }
}

/** Ein Wartungstermin in der Plantafel, der zum Vertrag gehört, so viele Tage von jetzt. */
async function termin(b: TestBetrieb, vertragId: string, inTagen: number): Promise<string> {
  const beginn = new Date(Date.now() + inTagen * 86_400_000)
  const { data, error } = await b.client
    .from('termine')
    .insert({ titel: 'Wartung', art: 'wartung', wartungsvertrag_id: vertragId, beginn: beginn.toISOString(), ende: new Date(beginn.getTime() + 3_600_000).toISOString() })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

const freigaben = async (b: TestBetrieb) => {
  const { data, error } = await b.client.rpc('freigaben_offen')
  if (error) throw error
  return data.filter((z) => z.art === 'wartung_ankuendigen').map((z) => z.bezug_id)
}

/** Kein Betrieb aus einem früheren Lauf soll später noch von selbst schreiben. */
const regelnAus = () => sql("update public.regeln set modus = 'vorschlag' where modus = 'automatisch'")

beforeAll(async () => {
  // Eingerichtet, aber ohne Serverfunktion: Die Adresse führt ins Leere, was vorgemerkt ist, bleibt liegen.
  zurueck = await einstellungenSetzen({ app_url: APP, versand_url: 'http://127.0.0.1:9/functions/v1/mail-senden', versand_schluessel: null })
  await regelnAus()
  await leeren()
  kett = await betriebAnlegen('Heizungsbau Kett & Söhne')
  await kett.client.from('betriebe').update({ email: 'buero@heizung-kett.example', telefon: '0621 4407710' }).eq('id', kett.betriebId)
  await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [kett.betriebId])
  await regel(kett, 'automatisch')
})

afterAll(async () => {
  await regelnAus()
  await leeren()
  await zurueck()
})

describe('Erinnerung', () => {
  it('schreibt dem Kunden mit festem Text, sobald die Fälligkeit im Abstand der Regel liegt', async () => {
    const gross = `Petra.Wagner.${eindeutig('K')}@Example.org`
    const v = await vertrag(kett, 10, { email: gross })
    await vormerken()
    const mails = await mailsZu(v.id)
    expect(mails).toHaveLength(1)
    const [m] = mails
    expect(m).toMatchObject({
      anlass: ANLASS,
      // klein geschrieben, damit die Grenze je Adresse nicht an der Schreibweise hängt
      an: gross.toLowerCase(),
      status: 'wartet',
      automatisch: true,
      absender_name: 'Heizungsbau Kett & Söhne',
      antwort_an: 'buero@heizung-kett.example',
      kunde_id: v.kunde_id,
      stichtag: tag(10),
    })
    expect(m.betreff).toMatch(/^Ihre Wartung ist am \d\d\.\d\d\.\d{4} fällig$/)
    expect(m.text).toMatch(
      new RegExp(
        `^Guten Tag,\\n\\nbei Ihnen steht die nächste Wartung durch Heizungsbau Kett & Söhne an:\\n\\nWartung Gastherme\\nfällig am ${TAG}\\n\\n` +
          'Für einen Termin antworten Sie einfach auf diese E-Mail oder rufen Sie an: 0621 4407710\\.\\n\\nFreundliche Grüße\\nHeizungsbau Kett & Söhne\\n\\n' +
          'Sie erhalten diese E-Mail, weil Sie mit Heizungsbau Kett & Söhne eine regelmäßige Wartung vereinbart haben\\.$',
      ),
    )
    // Die Notiz am Vertrag schreibt das Büro für sich.
    expect(m.text).not.toMatch(/Schlüssel|Nachbarn/)
    // Einen Tag darf der Versand hängen.
    expect(m.verfaellt_am.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000)
    expect(m.verfaellt_am.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 3_600_000)

    // Der nächste Lauf schreibt nicht noch einmal.
    await vormerken()
    expect(await mailsZu(v.id)).toHaveLength(1)
  })

  it('nennt die Buchungsseite nur, wenn sich dort eine Wartung buchen lässt', async () => {
    const b = await betrieb()
    const seite = await buchungsseiteAnlegen(b)
    const ohne = await vertrag(b, 5)
    await vormerken()
    expect((await mailsZu(ohne.id))[0].text).not.toContain('/termin/')

    await b.client.from('terminarten').insert({ bezeichnung: 'Wartung', art: 'wartung', dauer_minuten: 60, puffer_minuten: 0, mitarbeiter_id: b.mitarbeiterId })
    const mit = await vertrag(b, 5)
    await vormerken()
    const [m] = await mailsZu(mit.id)
    expect(m.text).toContain(`Einen Termin können Sie gleich online buchen:\n${APP}/termin/${seite.slug}\n\nOder antworten Sie einfach auf diese E-Mail.\n\n`)

    // Ist die Seite abgeschaltet, steht der Link nicht mehr drin.
    await b.client.from('buchungsseiten').update({ aktiv: false }).eq('betrieb_id', b.betriebId)
    const danach = await vertrag(b, 5)
    await vormerken()
    expect((await mailsZu(danach.id))[0].text).toContain('Für einen Termin antworten Sie einfach auf diese E-Mail.\n\n')
  })

  it('kürzt die Bezeichnung und nimmt Steuerzeichen heraus', async () => {
    const v = await vertrag(kett, 3, { bezeichnung: `Wartung\tGastherme ${'x'.repeat(200)}` })
    await vormerken()
    const [m] = await mailsZu(v.id)
    expect(m.text).toContain(`\n\nWartung Gastherme ${'x'.repeat(102)}\nfällig am `)
  })

  it('schreibt nur im Abstand der Regel und nicht mehr nach der Fälligkeit', async () => {
    const b = await betrieb()
    const frueh = await vertrag(b, 15)
    const grenze = await vertrag(b, 14)
    const heuteFaellig = await vertrag(b, 0)
    const vorbei = await vertrag(b, -1)
    await vormerken()
    expect(await mailsZu(frueh.id)).toHaveLength(0)
    expect(await mailsZu(grenze.id)).toHaveLength(1)
    expect(await mailsZu(vorbei.id)).toHaveLength(0)
    // Am Tag der Fälligkeit verfällt die Mail um Mitternacht.
    const [m] = await mailsZu(heuteFaellig.id)
    expect(m.verfaellt_am.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 3_600_000)
    const [{ mitternacht }] = await sql<{ mitternacht: Date }>("select (((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin') as mitternacht")
    expect(m.verfaellt_am.getTime()).toBe(mitternacht.getTime())

    // Ein größerer Abstand holt den frühen Vertrag herein.
    await regel(b, 'automatisch', 30)
    await vormerken()
    expect(await mailsZu(frueh.id)).toHaveLength(1)
  })

  it('schreibt nur zwischen 8 und 18 Uhr', async () => {
    const b = await betrieb()
    const v = await vertrag(b, 5)
    for (const uhrzeit of ['00:05', '07:59', '18:00', '23:30']) {
      await vormerken(uhrzeit)
      expect(await mailsZu(v.id)).toHaveLength(0)
    }
    await vormerken('08:00')
    expect(await mailsZu(v.id)).toHaveLength(1)
    const spaet = await vertrag(b, 5)
    await vormerken('17:59')
    expect(await mailsZu(spaet.id)).toHaveLength(1)
  })

  it('schreibt nur, wenn die Regel auf „automatisch“ steht', async () => {
    const vorschlag = await betrieb('vorschlag')
    const aus = await betrieb('aus')
    const ohneRegel = await betriebAnlegen()
    await ohneRegel.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', ohneRegel.betriebId)
    const vertraege = [await vertrag(vorschlag, 5), await vertrag(aus, 5), await vertrag(ohneRegel, 5)]
    await vormerken()
    for (const v of vertraege) expect(await mailsZu(v.id)).toHaveLength(0)

    await regel(vorschlag, 'automatisch')
    await vormerken()
    expect(await mailsZu(vertraege[0].id)).toHaveLength(1)
  })

  it('lässt aus, was nicht erinnert werden soll oder kann', async () => {
    const b = await betrieb()
    const beendet = await vertrag(b, 5, { aktiv: false })
    const endetVorher = await vertrag(b, 5, { ende: tag(3) })
    const endetDanach = await vertrag(b, 5, { ende: tag(5) })
    const ausgenommen = await vertrag(b, 5, { erinnerung_per_mail: false })
    const ohneAdresse = await vertrag(b, 5, { email: null })
    const leereAdresse = await vertrag(b, 5, { email: '  ' })
    await vormerken()
    for (const v of [beendet, endetVorher, ausgenommen, ohneAdresse, leereAdresse]) expect(await mailsZu(v.id)).toHaveLength(0)
    expect(await mailsZu(endetDanach.id)).toHaveLength(1)

    // Wer den Vertrag wieder hereinnimmt, bekommt die Erinnerung beim nächsten Lauf.
    await b.client.from('wartungsvertraege').update({ erinnerung_per_mail: true } as never).eq('id', ausgenommen.id)
    await vormerken()
    expect(await mailsZu(ausgenommen.id)).toHaveLength(1)
  })

  it('schreibt nicht, wenn der Termin schon steht', async () => {
    const b = await betrieb()
    const geplant = await vertrag(b, 5)
    const gerade = await vertrag(b, 5)
    const lange = await vertrag(b, 5)
    await termin(b, geplant.id, 4)
    // Der Termin war vor ein paar Tagen, die Wartung ist nur noch nicht eingetragen.
    await termin(b, gerade.id, -10)
    // Ein Termin von vor Wochen gehört nicht mehr zu dieser Fälligkeit.
    await termin(b, lange.id, -20)
    await vormerken()
    expect(await mailsZu(geplant.id)).toHaveLength(0)
    expect(await mailsZu(gerade.id)).toHaveLength(0)
    expect(await mailsZu(lange.id)).toHaveLength(1)
  })

  it('schreibt nicht, wenn eine Wiedervorlage offen ist oder das Büro schon entschieden hat', async () => {
    const b = await betrieb()
    const mitAufgabe = await vertrag(b, 5)
    const entschieden = await vertrag(b, 5)
    const aufgabe = await b.client.from('aufgaben').insert({ titel: 'Wegen Wartung anrufen', art: 'nachfassen', wartungsvertrag_id: mitAufgabe.id, kunde_id: mitAufgabe.kunde_id }).select('id').single()
    expect(aufgabe.error).toBeNull()
    expect((await b.client.from('regel_entscheidungen').insert({ art: 'wartung_ankuendigen', bezug_id: entschieden.id, stichtag: tag(5), entscheidung: 'erledigt' })).error).toBeNull()
    await vormerken()
    expect(await mailsZu(mitAufgabe.id)).toHaveLength(0)
    expect(await mailsZu(entschieden.id)).toHaveLength(0)

    // Ist die Wiedervorlage erledigt, schreibt Polier.
    await b.client.from('aufgaben').update({ erledigt_am: new Date().toISOString() }).eq('id', aufgabe.data!.id)
    await vormerken()
    expect(await mailsZu(mitAufgabe.id)).toHaveLength(1)
    expect(await mailsZu(entschieden.id)).toHaveLength(0)
  })

  it('schreibt nichts ohne Einrichtung, ohne Adresse für Antworten und nichts im Lesemodus', async () => {
    const ohneAntwort = await betrieb()
    await ohneAntwort.client.from('betriebe').update({ email: null }).eq('id', ohneAntwort.betriebId)
    const abgelaufen = await betrieb('automatisch', 'test')
    const imTest = await betrieb('automatisch', 'test')
    const vertraege = [await vertrag(ohneAntwort, 5), await vertrag(abgelaufen, 5)]
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [abgelaufen.betriebId])
    const erlaubt = await vertrag(imTest, 5)
    await vormerken()
    for (const v of vertraege) expect(await mailsZu(v.id)).toHaveLength(0)
    expect(await mailsZu(erlaubt.id)).toHaveLength(1)

    const nichtEingerichtet = await vertrag(kett, 5)
    const wieder = await einstellungenSetzen({ app_url: null })
    try {
      await vormerken()
      expect(await mailsZu(nichtEingerichtet.id)).toHaveLength(0)
    } finally {
      await wieder()
    }
  })

  it('hält die Tagesgrenzen der Mails an Kunden', async () => {
    const b = await betrieb()
    const v = await vertrag(b, 5)
    await sql(
      `insert into intern.mail_zaehler (betrieb_id, art, an_hash) select gen_random_uuid(), 'kunde', intern.adresse_hash($1) from generate_series(1, 6)`,
      [v.an],
    )
    await vormerken()
    expect(await mailsZu(v.id)).toHaveLength(0)
    await sql("update intern.mail_zaehler set erstellt_am = now() - interval '25 hours' where an_hash = intern.adresse_hash($1)", [v.an])
    await vormerken()
    expect(await mailsZu(v.id)).toHaveLength(1)

    // Im Test höchstens 20 automatische Mails an Kunden am Tag.
    const klein = await betrieb('automatisch', 'test')
    const kundeId = (await kundeAnlegen(klein.client, { email: adresse() })).id
    await sql(`insert into intern.mail_zaehler (betrieb_id, art, an_hash) select $1, 'kunde', intern.adresse_hash(gen_random_uuid()::text) from generate_series(1, 20)`, [klein.betriebId])
    const zuViel = await vertrag(klein, 5, { kunde_id: kundeId })
    await vormerken()
    expect(await mailsZu(zuViel.id)).toHaveLength(0)
  })

  it('nimmt je Lauf höchstens 25 Verträge eines Betriebs', async () => {
    const b = await betrieb()
    const kundeIds = await Promise.all(Array.from({ length: 27 }, async () => (await kundeAnlegen(b.client, { email: adresse() })).id))
    for (const id of kundeIds) await vertrag(b, 5, { kunde_id: id })
    const zahl = () => sql<{ zahl: number }>('select count(*)::int as zahl from public.mails where betrieb_id = $1', [b.betriebId]).then((z) => z[0].zahl)
    await vormerken()
    expect(await zahl()).toBe(25)
    await vormerken()
    expect(await zahl()).toBe(27)
  })
})

describe('Vor dem Versand', () => {
  /** Ein Betrieb mit einer wartenden Erinnerung; alles andere ist vom Tisch. */
  async function wartend(abo: 'aktiv' | 'test' = 'aktiv') {
    const b = await betrieb('automatisch', abo)
    const v = await vertrag(b, 5)
    await leeren()
    await vormerken()
    const [m] = await mailsZu(v.id)
    expect(m.status).toBe('wartet')
    return { b, v, m }
  }
  const stand = async (id: string) => (await sql<{ status: string }>('select status from public.mails where id = $1', [id]))[0].status

  it('gibt die Mail heraus, wenn alles noch stimmt, und schreibt sie beim Kunden in den Verlauf', async () => {
    const { v, m } = await wartend()
    const kennung = await lauf()
    const { data } = await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })
    expect(data).toMatchObject({ id: m.id, an: v.an, betreff: m.betreff, text: m.text, anhang: null })
    expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: m.id, p_gesendet: true })).error).toBeNull()
    expect(await stand(m.id)).toBe('gesendet')
    const verlauf = await sql<{ text: string }>("select text from public.aktivitaeten where kunde_id = $1 and art = 'email'", [v.kunde_id])
    expect(verlauf).toHaveLength(1)
    expect(verlauf[0].text).toMatch(/^Automatisch an .* · Ihre Wartung ist am /)
  })

  it('schickt nichts, wenn die Regel nicht mehr auf „automatisch“ steht', async () => {
    const { b, m } = await wartend()
    await regel(b, 'vorschlag')
    expect(await naechste()).toBeNull()
    expect(await stand(m.id)).toBe('verfallen')
  })

  it('schickt nichts nach geänderter Fälligkeit, und schreibt zur neuen eine neue Mail', async () => {
    const { v, m } = await wartend()
    await sql('update public.wartungsvertraege set naechste_faelligkeit = $2 where id = $1', [v.id, tag(7)])
    expect(await naechste()).toBeNull()
    expect(await stand(m.id)).toBe('verfallen')
    await vormerken()
    const mails = await mailsZu(v.id)
    expect(mails.map((x) => [x.stichtag, x.status])).toEqual([
      [tag(5), 'verfallen'],
      [tag(7), 'wartet'],
    ])
  })

  it('schickt nichts an eine geänderte Adresse, und versucht es zur selben Fälligkeit nicht noch einmal', async () => {
    const { b, v, m } = await wartend()
    await b.client.from('kunden').update({ email: adresse() }).eq('id', v.kunde_id)
    expect(await naechste()).toBeNull()
    expect(await stand(m.id)).toBe('verfallen')
    // Ein Versuch je Fälligkeit: Der Rest liegt beim Büro.
    await vormerken()
    expect(await mailsZu(v.id)).toHaveLength(1)
  })

  it('schickt nichts, wenn der Vertrag beendet, ausgenommen oder gelöscht ist', async () => {
    const beendet = await wartend()
    await beendet.b.client.from('wartungsvertraege').update({ aktiv: false }).eq('id', beendet.v.id)
    expect(await naechste()).toBeNull()
    expect(await stand(beendet.m.id)).toBe('verfallen')

    const ausgenommen = await wartend()
    await ausgenommen.b.client.from('wartungsvertraege').update({ erinnerung_per_mail: false } as never).eq('id', ausgenommen.v.id)
    expect(await naechste()).toBeNull()
    expect(await stand(ausgenommen.m.id)).toBe('verfallen')

    const geloescht = await wartend()
    await geloescht.b.client.from('wartungsvertraege').delete().eq('id', geloescht.v.id)
    // Die Mail bleibt im Postausgang stehen, ohne ihren Vertrag.
    const [rest] = await sql<{ wartungsvertrag_id: string | null; stichtag: string }>('select wartungsvertrag_id, stichtag::text as stichtag from public.mails where id = $1', [geloescht.m.id])
    expect(rest).toEqual({ wartungsvertrag_id: null, stichtag: tag(5) })
    expect(await naechste()).toBeNull()
    expect(await stand(geloescht.m.id)).toBe('verfallen')
  })

  it('schickt nichts, wenn inzwischen der Termin steht, die Wartung eingetragen ist oder der Betrieb im Lesemodus ist', async () => {
    const geplant = await wartend()
    await termin(geplant.b, geplant.v.id, 3)
    expect(await naechste()).toBeNull()
    expect(await stand(geplant.m.id)).toBe('verfallen')

    const erledigt = await wartend()
    expect((await erledigt.b.client.from('wartungen').insert({ vertrag_id: erledigt.v.id, datum: tag(0) })).error).toBeNull()
    expect(await naechste()).toBeNull()
    expect(await stand(erledigt.m.id)).toBe('verfallen')

    const abgelaufen = await wartend('test')
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [abgelaufen.b.betriebId])
    expect(await naechste()).toBeNull()
    expect(await stand(abgelaufen.m.id)).toBe('verfallen')
  })
})

describe('Freigaben', () => {
  it('legt dem Büro nur noch vor, wozu keine Mail hinausging, und das einen Tag später', async () => {
    const b = await betrieb()
    const erreicht = await vertrag(b, 5)
    const ohneAdresse = await vertrag(b, 5, { email: null })
    const ausgenommen = await vertrag(b, 5, { erinnerung_per_mail: false })
    // Heute erst in den Abstand gerückt: Polier bekommt den Tag für die Mail.
    const neu = await vertrag(b, 14, { email: null })
    await vormerken()
    expect(await mailsZu(erreicht.id)).toHaveLength(1)
    const offen = await freigaben(b)
    expect(offen).toContain(ohneAdresse.id)
    expect(offen).toContain(ausgenommen.id)
    expect(offen).not.toContain(erreicht.id)
    expect(offen).not.toContain(neu.id)

    // Als Vorschlag liegt derselbe Vertrag schon heute vor.
    await regel(b, 'vorschlag')
    expect(await freigaben(b)).toContain(neu.id)
  })

  it('legt wieder vor, was entfallen oder gescheitert ist, und nie, was verschickt wurde', async () => {
    const b = await betrieb()
    const v = await vertrag(b, 5)
    await vormerken()
    const [m] = await mailsZu(v.id)
    for (const [status, liegtVor] of [['wartet', false], ['in_arbeit', false], ['verfallen', true], ['fehlgeschlagen', true], ['gesendet', false]] as const) {
      await sql('update public.mails set status = $2 where id = $1', [m.id, status])
      expect((await freigaben(b)).includes(v.id)).toBe(liegtVor)
    }
    // Verschickt ist verschickt, auch wenn die Regel danach nur noch vorschlägt.
    await regel(b, 'vorschlag')
    expect(await freigaben(b)).not.toContain(v.id)
    // Zur nächsten Fälligkeit liegt der Vertrag wieder vor.
    await sql('update public.wartungsvertraege set naechste_faelligkeit = $2 where id = $1', [v.id, tag(8)])
    expect(await freigaben(b)).toContain(v.id)
  })

  it('legt nichts vor, wenn der Termin schon steht, auch nicht als Vorschlag', async () => {
    const b = await betrieb('vorschlag')
    const geplant = await vertrag(b, 5)
    const offen = await vertrag(b, 5)
    const terminId = await termin(b, geplant.id, 4)
    const vorgelegt = await freigaben(b)
    expect(vorgelegt).toContain(offen.id)
    expect(vorgelegt).not.toContain(geplant.id)
    // Ohne den Termin liegt die Ankündigung wieder vor.
    await b.client.from('termine').delete().eq('id', terminId)
    expect(await freigaben(b)).toContain(geplant.id)
  })
})

describe('Rechte', () => {
  it('lässt „automatisch“ nur für die Wartung zu und nur vom Büro einschalten', async () => {
    const b = await betrieb('vorschlag')
    const monteur = await kollegeAnlegen(b, 'monteur')
    for (const art of ['zahlung_erinnern', 'angebot_nachfassen', 'anfrage_beantworten', 'bewertung_anfragen']) {
      expect(fehlerVon(await b.client.from('regeln').upsert({ art, tage: 3, modus: 'automatisch' } as never, { onConflict: 'betrieb_id,art' }))).toMatch(/regeln_modus_check/)
    }
    expect(fehlerVon(await monteur.client.from('regeln').update({ modus: 'automatisch' } as never).eq('art', 'wartung_ankuendigen').select('id').single())).toBeTruthy()
    expect((await sql<{ modus: string }>("select modus from public.regeln where betrieb_id = $1 and art = 'wartung_ankuendigen'", [b.betriebId]))[0].modus).toBe('vorschlag')
    expect((await b.client.from('regeln').update({ modus: 'automatisch' } as never).eq('art', 'wartung_ankuendigen')).error).toBeNull()
  })

  it('lässt das Büro keine Erinnerung von Hand anlegen, abholen oder melden', async () => {
    const b = await betrieb()
    const v = await vertrag(b, 5)
    expect(fehlerVon(await b.client.rpc('mail_vormerken', { p_an: v.an!, p_betreff: 'Ihre Wartung', p_text: 'Freier Text', p_anlass: ANLASS, p_kunde_id: v.kunde_id }))).toMatch(/mails_automatisch_anlass/)
    await vormerken()
    const [m] = await mailsZu(v.id)
    expect(fehlerVon(await b.client.rpc('mail_abholen', { p_mail_id: m.id }))).toBeTruthy()
    expect(fehlerVon(await b.client.rpc('mail_ergebnis', { p_mail_id: m.id, p_gesendet: true }))).toBeTruthy()
    expect((await b.client.from('mails').update({ status: 'gesendet' } as never).eq('id', m.id).select('id')).data ?? []).toEqual([])
    expect((await mailsZu(v.id))[0].status).toBe('wartet')
  })

  it('zeigt die Erinnerung nur dem eigenen Büro', async () => {
    const b = await betrieb()
    const monteur = await kollegeAnlegen(b, 'monteur')
    const fremd = await betrieb()
    const v = await vertrag(b, 5)
    await vormerken()
    const sicht = async (wer: TestBetrieb) => ((await wer.client.from('mails').select('id').eq('wartungsvertrag_id' as never, v.id)).data ?? []).length
    expect(await sicht(b)).toBe(1)
    expect(await sicht(monteur)).toBe(0)
    expect(await sicht(fremd)).toBe(0)
  })
})
