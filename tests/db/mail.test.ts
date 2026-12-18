// Postausgang: Wer darf Mails vormerken, abholen und als gesendet melden.
// Der Versand selbst (Serverfunktion und Mailserver) steht in tests/funktionen.
import { beforeAll, describe, expect, it } from 'vitest'
import { erechnungDaten } from '#/features/rechnungen/abfragen'
import { xrechnungXml } from '#/features/rechnungen/erechnung'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

let kett: TestBetrieb
let monteur: TestBetrieb
let fremd: TestBetrieb
let kundeId: string

const mail = { p_an: 'petra.wagner@example.org', p_betreff: 'Ihr Angebot', p_text: 'Guten Tag Frau Wagner,\n\nhier ist Ihr Angebot.' }

async function vormerken(betrieb: TestBetrieb, werte: Partial<typeof mail> & Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await betrieb.client.rpc('mail_vormerken', { ...mail, ...werte })
  if (error) throw error
  return data
}

const zeile = async (id: string) => (await sql<{ status: string; versuche: number; fehler: string | null; gesendet_am: Date | null }>('select status, versuche, fehler, gesendet_am from public.mails where id = $1', [id]))[0]

beforeAll(async () => {
  kett = await betriebAnlegen('Malermeister Kett & Söhne')
  fremd = await betriebAnlegen()
  monteur = await kollegeAnlegen(kett, 'monteur')
  for (const b of [kett, fremd]) {
    const r = await b.client.from('betriebe').update({ email: `buero-${b.betriebId.slice(0, 8)}@betrieb.example` }).eq('id', b.betriebId)
    if (r.error) throw r.error
  }
  kundeId = (await kundeAnlegen(kett.client)).id
})

describe('Vormerken', () => {
  it('legt die Mail mit Absender und Antwortadresse des Betriebs in den Postausgang', async () => {
    const id = await vormerken(kett, { p_an: '  petra.wagner@example.org ', p_an_name: 'Petra Wagner', p_anlass: 'angebot', p_kunde_id: kundeId })
    const { data } = await kett.client.from('mails').select('*').eq('id', id).single()
    expect(data).toMatchObject({
      betrieb_id: kett.betriebId,
      an: 'petra.wagner@example.org',
      an_name: 'Petra Wagner',
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: `buero-${kett.betriebId.slice(0, 8)}@betrieb.example`,
      status: 'wartet',
      versuche: 0,
      anlass: 'angebot',
      kunde_id: kundeId,
      erstellt_von: kett.mitarbeiterId,
    })
  })

  it('verlangt die E-Mail-Adresse des Betriebs', async () => {
    const ohne = await betriebAnlegen()
    // Beim Anlegen steht dort die Adresse, mit der sich der Inhaber angemeldet hat.
    expect((await ohne.client.from('betriebe').select('email').eq('id', ohne.betriebId).single()).data?.email).toBe(ohne.email)
    await ohne.client.from('betriebe').update({ email: null }).eq('id', ohne.betriebId)
    expect(fehlerVon(await ohne.client.rpc('mail_vormerken', mail))).toContain('E-Mail-Adresse deines Betriebs')
  })

  it.each([
    [{ p_an: 'petra' }, 'keine gültige E-Mail-Adresse'],
    [{ p_an: 'petra@example' }, 'keine gültige E-Mail-Adresse'],
    [{ p_an: 'a@example.org, b@example.org' }, 'keine gültige E-Mail-Adresse'],
    [{ p_an: 'a@example.org\nBcc: b@example.org' }, 'keine gültige E-Mail-Adresse'],
    [{ p_an: 'pétra@example.org' }, 'keine gültige E-Mail-Adresse'],
    [{ p_betreff: '   ' }, 'Betreff fehlt'],
    [{ p_betreff: 'x'.repeat(201) }, 'Betreff ist zu lang'],
    [{ p_text: ' \n ' }, 'Nachricht ist leer'],
    [{ p_text: 'x'.repeat(20001) }, 'Nachricht ist zu lang'],
  ])('weist %j ab', async (werte, grund) => {
    expect(fehlerVon(await kett.client.rpc('mail_vormerken', { ...mail, ...werte }))).toContain(grund)
  })

  it('lässt Umlaute in der Domain zu', async () => {
    await expect(vormerken(kett, { p_an: 'info@maler-müller.de' })).resolves.toEqual(expect.any(String))
  })

  it('macht aus Zeilenumbrüchen im Betreff und im Namen Leerzeichen', async () => {
    const id = await vormerken(kett, { p_betreff: 'Angebot\r\nBcc: fremd@example.org', p_an_name: 'Petra\nWagner' })
    const { data } = await kett.client.from('mails').select('betreff, an_name').eq('id', id).single()
    expect(data).toEqual({ betreff: 'Angebot Bcc: fremd@example.org', an_name: 'Petra Wagner' })
  })

  it('ist dem Büro vorbehalten', async () => {
    expect(fehlerVon(await monteur.client.rpc('mail_vormerken', mail))).toBe('Keine Berechtigung.')
    expect((await monteur.client.from('mails').select('id')).data).toEqual([])
  })

  it('hängt keine Mail an den Kunden eines anderen Betriebs', async () => {
    expect((await fremd.client.rpc('mail_vormerken', { ...mail, p_kunde_id: kundeId })).error).not.toBeNull()
  })

  it('lässt sich nicht an den Funktionen vorbei schreiben', async () => {
    const id = await vormerken(kett)
    const anlegen = await kett.client.from('mails').insert({ betrieb_id: kett.betriebId, an: 'x@example.org', betreff: 'x', text: 'x', absender_name: 'x', antwort_an: 'x@example.org' })
    expect(anlegen.error).not.toBeNull()
    const aendern = await kett.client.from('mails').update({ status: 'gesendet' }).eq('id', id).select('id')
    expect(aendern.error ?? aendern.data).not.toEqual([{ id }])
    const loeschen = await kett.client.from('mails').delete().eq('id', id).select('id')
    expect(loeschen.error ?? loeschen.data).not.toEqual([{ id }])
    expect((await zeile(id)).status).toBe('wartet')
  })

  it('zeigt anderen Betrieben nichts', async () => {
    const id = await vormerken(kett)
    expect((await fremd.client.from('mails').select('id').eq('id', id)).data).toEqual([])
    expect(fehlerVon(await fremd.client.rpc('mail_abholen', { p_mail_id: id }))).toBe('Datensatz nicht gefunden.')
    expect(fehlerVon(await fremd.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true }))).toBe('Datensatz nicht gefunden.')
  })
})

describe('Tagesgrenze', () => {
  it('lässt im Test 30 Mails in 24 Stunden zu, mit Abo 300', async () => {
    const b = await betriebAnlegen()
    await b.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', b.betriebId)
    await sql(
      `insert into public.mails (betrieb_id, an, betreff, text, absender_name, antwort_an, erstellt_am)
       select $1, 'a@example.org', 'x', 'x', 'x', 'b@example.org', now() - interval '1 hour' from generate_series(1, 29)`,
      [b.betriebId],
    )
    // Was älter als einen Tag ist, zählt nicht mehr.
    await sql(
      `insert into public.mails (betrieb_id, an, betreff, text, absender_name, antwort_an, erstellt_am)
       select $1, 'a@example.org', 'x', 'x', 'x', 'b@example.org', now() - interval '25 hours' from generate_series(1, 50)`,
      [b.betriebId],
    )
    await vormerken(b)
    expect(fehlerVon(await b.client.rpc('mail_vormerken', mail))).toBe('Für heute ist die Grenze von 30 Mails erreicht. Morgen geht es weiter.')
    await sql(`update public.abos set status = 'aktiv' where betrieb_id = $1`, [b.betriebId])
    await vormerken(b)
  })

  it('hält auch bei gleichzeitigen Aufrufen', async () => {
    const b = await betriebAnlegen()
    await b.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', b.betriebId)
    await sql(
      `insert into public.mails (betrieb_id, an, betreff, text, absender_name, antwort_an)
       select $1, 'a@example.org', 'x', 'x', 'x', 'b@example.org' from generate_series(1, 25)`,
      [b.betriebId],
    )
    const antworten = await Promise.all(Array.from({ length: 12 }, () => b.client.rpc('mail_vormerken', mail)))
    expect(antworten.filter((a) => !a.error)).toHaveLength(5)
    const [{ anzahl }] = await sql<{ anzahl: string }>('select count(*) as anzahl from public.mails where betrieb_id = $1', [b.betriebId])
    expect(Number(anzahl)).toBe(30)
  })
})

describe('Abholen und Ergebnis', () => {
  it('gibt eine Mail für genau einen Versuch frei', async () => {
    const id = await vormerken(kett, { p_an_name: 'Petra Wagner' })
    const { data, error } = await kett.client.rpc('mail_abholen', { p_mail_id: id })
    expect(error).toBeNull()
    expect(data).toEqual({
      id,
      versuch: 1,
      an: mail.p_an,
      an_name: 'Petra Wagner',
      betreff: mail.p_betreff,
      text: mail.p_text,
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: `buero-${kett.betriebId.slice(0, 8)}@betrieb.example`,
      anhang: null,
    })
    expect(await zeile(id)).toMatchObject({ status: 'in_arbeit', versuche: 1 })
    expect(fehlerVon(await kett.client.rpc('mail_abholen', { p_mail_id: id }))).toBe('Diese Mail wird gerade gesendet.')
  })

  it('gibt bei gleichzeitigen Anfragen nur einmal frei', async () => {
    const id = await vormerken(kett)
    const antworten = await Promise.all(Array.from({ length: 6 }, () => kett.client.rpc('mail_abholen', { p_mail_id: id })))
    expect(antworten.filter((a) => !a.error)).toHaveLength(1)
    expect((await zeile(id)).versuche).toBe(1)
  })

  it('hält einen gescheiterten Versuch fest und erlaubt höchstens drei', async () => {
    const id = await vormerken(kett, { p_kunde_id: kundeId })
    for (let versuch = 1; versuch <= 3; versuch++) {
      expect((await kett.client.rpc('mail_abholen', { p_mail_id: id })).error).toBeNull()
      expect((await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: false, p_fehler: `Versuch ${versuch}\r\nzweite Zeile` })).error).toBeNull()
      expect(await zeile(id)).toMatchObject({ status: 'fehlgeschlagen', versuche: versuch, fehler: `Versuch ${versuch} zweite Zeile`, gesendet_am: null })
    }
    expect(fehlerVon(await kett.client.rpc('mail_abholen', { p_mail_id: id }))).toContain('dreimal gescheitert')
    // Ein gescheiterter Versand steht nicht im Verlauf.
    const { data } = await kett.client.from('aktivitaeten').select('id').eq('kunde_id', kundeId).eq('art', 'email')
    expect(data).toEqual([])
  })

  it('schreibt eine gesendete Mail in den Verlauf und gibt sie nicht noch einmal frei', async () => {
    const kunde = await kundeAnlegen(kett.client)
    const lang = `Guten Tag,\n\n${'Zeile mit Text. '.repeat(120)}`
    const id = await vormerken(kett, { p_kunde_id: kunde.id, p_text: lang, p_betreff: 'Ihr Angebot AN-1' })
    await kett.client.rpc('mail_abholen', { p_mail_id: id })
    expect((await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true })).error).toBeNull()
    const z = await zeile(id)
    expect(z).toMatchObject({ status: 'gesendet', fehler: null })
    expect(z.gesendet_am).not.toBeNull()

    const { data } = await kett.client.from('aktivitaeten').select('art, text, erstellt_von').eq('kunde_id', kunde.id)
    expect(data).toHaveLength(1)
    expect(data![0]).toMatchObject({ art: 'email', erstellt_von: kett.mitarbeiterId })
    expect(data![0].text.startsWith(`An ${mail.p_an} · Ihr Angebot AN-1\n\nGuten Tag,`)).toBe(true)
    expect(data![0].text.endsWith(' …')).toBe(true)
    expect(data![0].text.length).toBeLessThan(1600)

    expect(fehlerVon(await kett.client.rpc('mail_abholen', { p_mail_id: id }))).toBe('Diese Mail ist schon gesendet.')
    expect(fehlerVon(await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: false }))).toBe('Zu dieser Mail wird kein Ergebnis erwartet.')
    expect((await zeile(id)).status).toBe('gesendet')
  })

  it('nimmt kein Ergebnis für eine Mail an, die niemand abgeholt hat', async () => {
    const id = await vormerken(kett)
    expect(fehlerVon(await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true }))).toBe('Zu dieser Mail wird kein Ergebnis erwartet.')
    expect((await zeile(id)).status).toBe('wartet')
  })

  it('gibt eine Mail wieder frei, wenn zwei Minuten lang keine Rückmeldung kam', async () => {
    const id = await vormerken(kett)
    await kett.client.rpc('mail_abholen', { p_mail_id: id })
    await sql(`update public.mails set abgeholt_am = now() - interval '3 minutes' where id = $1`, [id])
    const { data, error } = await kett.client.rpc('mail_abholen', { p_mail_id: id })
    expect(error).toBeNull()
    expect(data).toMatchObject({ versuch: 2 })
  })

  it('schreibt ohne Bezug nichts in den Verlauf', async () => {
    const vorher = await sql<{ anzahl: string }>('select count(*) as anzahl from public.aktivitaeten where betrieb_id = $1', [kett.betriebId])
    const id = await vormerken(kett)
    await kett.client.rpc('mail_abholen', { p_mail_id: id })
    await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true })
    const nachher = await sql<{ anzahl: string }>('select count(*) as anzahl from public.aktivitaeten where betrieb_id = $1', [kett.betriebId])
    expect(nachher[0].anzahl).toBe(vorher[0].anzahl)
  })

  it('hängt die Bestellmail an die Bestellung und lässt den Verlauf in Ruhe', async () => {
    const lieferant = await kett.client.from('lieferanten').insert({ name: 'Farben Großhandel Süd' }).select('id').single()
    const bestellung = await kett.client.from('bestellungen').insert({ lieferant_id: lieferant.data!.id }).select('id').single()
    expect(bestellung.error).toBeNull()
    const bestellungId = bestellung.data!.id

    // Die Bestellung eines anderen Betriebs lässt sich nicht anhängen.
    expect((await fremd.client.rpc('mail_vormerken', { ...mail, p_bestellung_id: bestellungId })).error).not.toBeNull()

    const vorher = await sql<{ anzahl: string }>('select count(*) as anzahl from public.aktivitaeten where betrieb_id = $1', [kett.betriebId])
    const id = await vormerken(kett, { p_an: 'bestellung@grosshandel.example', p_anlass: 'bestellung', p_bestellung_id: bestellungId })
    await kett.client.rpc('mail_abholen', { p_mail_id: id })
    expect((await kett.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true })).error).toBeNull()

    const { data } = await kett.client.from('mails').select('id, status, anlass').eq('bestellung_id', bestellungId)
    expect(data).toEqual([{ id, status: 'gesendet', anlass: 'bestellung' }])
    const nachher = await sql<{ anzahl: string }>('select count(*) as anzahl from public.aktivitaeten where betrieb_id = $1', [kett.betriebId])
    expect(nachher[0].anzahl).toBe(vorher[0].anzahl)

    // Mit der Bestellung verschwinden ihre Mails.
    expect((await kett.client.from('bestellungen').delete().eq('id', bestellungId)).error).toBeNull()
    expect(await zeile(id)).toBeUndefined()
  })

  it('kennt nur die Anlässe, zu denen Polier schreibt', async () => {
    await expect(vormerken(kett, { p_anlass: 'projekt' })).resolves.toEqual(expect.any(String))
    expect((await kett.client.rpc('mail_vormerken', { ...mail, p_anlass: 'werbung' })).error).not.toBeNull()
  })

  it('lässt den Monteur weder abholen noch melden', async () => {
    const id = await vormerken(kett)
    expect(fehlerVon(await monteur.client.rpc('mail_abholen', { p_mail_id: id }))).toBe('Keine Berechtigung.')
    await kett.client.rpc('mail_abholen', { p_mail_id: id })
    expect(fehlerVon(await monteur.client.rpc('mail_ergebnis', { p_mail_id: id, p_gesendet: true }))).toBe('Keine Berechtigung.')
    expect((await zeile(id)).status).toBe('in_arbeit')
  })
})

describe('Lesemodus', () => {
  it('merkt nichts vor und gibt nichts frei, hält aber ein Ergebnis noch fest', async () => {
    const b = await betriebAnlegen()
    await b.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', b.betriebId)
    const wartet = await vormerken(b)
    const unterwegs = await vormerken(b)
    await b.client.rpc('mail_abholen', { p_mail_id: unterwegs })
    await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [b.betriebId])

    expect(fehlerVon(await b.client.rpc('mail_vormerken', mail))).toContain('Lesemodus')
    expect(fehlerVon(await b.client.rpc('mail_abholen', { p_mail_id: wartet }))).toContain('Lesemodus')
    expect((await b.client.rpc('mail_ergebnis', { p_mail_id: unterwegs, p_gesendet: true })).error).toBeNull()
    expect((await zeile(unterwegs)).status).toBe('gesendet')
  })
})

describe('E-Rechnung als Anhang', () => {
  let b: TestBetrieb
  let kollege: TestBetrieb
  let anderer: TestBetrieb
  let rechnungId: string
  let nummer: string
  let xml: string
  let entwurfId: string
  let fremdeRechnungId: string

  /** Legt eine Rechnung an und schreibt sie fest. */
  async function rechnung(betrieb: TestBetrieb, festschreiben = true): Promise<{ id: string; nummer: string | null }> {
    const kunde = (await kundeAnlegen(betrieb.client, { art: 'firma', firma: 'Hausverwaltung Lindenhof GmbH', email: 'rechnung@lindenhof.example' })).id
    const r = (await betrieb.client.from('rechnungen').insert({ kunde_id: kunde, titel: 'Treppenhaus streichen' }).select('id').single()).data!
    await betrieb.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Wände & Decken', menge: 120, einheit: 'm²', einzelpreis_cents: 1450 })
    if (!festschreiben) return { id: r.id, nummer: null }
    const fest = await betrieb.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })
    if (fest.error) throw fest.error
    return { id: r.id, nummer: fest.data }
  }

  /** Die XRechnung, wie die App sie baut. */
  async function erechnung(betrieb: TestBetrieb, id: string): Promise<string> {
    const zeile = (await betrieb.client.from('rechnungen').select('*').eq('id', id).single()).data!
    const positionen = (await betrieb.client.from('rechnung_positionen').select('*').eq('rechnung_id', id).order('sortierung')).data!
    return xrechnungXml(erechnungDaten(zeile, positionen, 'Kai Kett'))
  }

  const mitAnhang = (werte: Record<string, unknown>) => b.client.rpc('mail_vormerken', { ...mail, p_betreff: 'Ihre Rechnung', p_anlass: 'rechnung', ...werte })
  const anzahl = async () => Number((await sql<{ n: string }>('select count(*) as n from public.mails where betrieb_id = $1', [b.betriebId]))[0].n)

  beforeAll(async () => {
    b = await betriebAnlegen()
    anderer = await betriebAnlegen()
    kollege = await kollegeAnlegen(b, 'monteur')
    for (const x of [b, anderer]) {
      const r = await x.client.from('betriebe').update({ email: `buero-${x.betriebId.slice(0, 8)}@betrieb.example`, telefon: '0621 4407710' }).eq('id', x.betriebId)
      if (r.error) throw r.error
    }
    const fest = await rechnung(b)
    rechnungId = fest.id
    nummer = fest.nummer!
    xml = await erechnung(b, rechnungId)
    entwurfId = (await rechnung(b, false)).id
    fremdeRechnungId = (await rechnung(anderer)).id
  })

  it('nimmt die E-Rechnung zur eigenen, festgeschriebenen Rechnung und vergibt den Dateinamen selbst', async () => {
    const { data: id, error } = await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: xml })
    expect(error).toBeNull()
    const zeile = (await b.client.from('mails').select('anhang_name, anhang_bytes, rechnung_id').eq('id', id!).single()).data
    expect(zeile).toEqual({ anhang_name: `${nummer}_xrechnung.xml`, anhang_bytes: Buffer.byteLength(xml, 'utf8'), rechnung_id: rechnungId })

    const abgeholt = (await b.client.rpc('mail_abholen', { p_mail_id: id! })).data as { anhang: { name: string; typ: string; inhalt: string } | null }
    expect(abgeholt.anhang).toEqual({ name: `${nummer}_xrechnung.xml`, typ: 'application/xml', inhalt: xml })

    expect((await b.client.rpc('mail_ergebnis', { p_mail_id: id!, p_gesendet: true })).error).toBeNull()
    const verlauf = await sql<{ text: string }>("select text from public.aktivitaeten where rechnung_id = $1 and art = 'email'", [rechnungId])
    expect(verlauf).toHaveLength(1)
    expect(verlauf[0].text.split('\n').slice(0, 3)).toEqual([`An ${mail.p_an} · Ihre Rechnung`, `Anhang: ${nummer}_xrechnung.xml`, ''])
  })

  it('gibt ohne Anhang keinen heraus', async () => {
    const { data: id } = await mitAnhang({ p_rechnung_id: rechnungId })
    expect((await b.client.from('mails').select('anhang_name, anhang_bytes').eq('id', id!).single()).data).toEqual({ anhang_name: null, anhang_bytes: null })
    const abgeholt = (await b.client.rpc('mail_abholen', { p_mail_id: id! })).data as { anhang: unknown }
    expect(abgeholt.anhang).toBeNull()
  })

  it('hängt nichts an, was nicht die E-Rechnung zu dieser Rechnung ist', async () => {
    const vorher = await anzahl()
    const nurFest = 'Die E-Rechnung lässt sich nur an die Mail zu einer festgeschriebenen Rechnung hängen.'
    const nichtDie = 'Der Anhang ist nicht die E-Rechnung zu dieser Rechnung.'
    // ohne Rechnung, zum Entwurf, zur Rechnung eines anderen Betriebs
    expect(fehlerVon(await mitAnhang({ p_erechnung: xml }))).toBe(nurFest)
    expect(fehlerVon(await mitAnhang({ p_rechnung_id: entwurfId, p_erechnung: xml }))).toBe(nurFest)
    expect(fehlerVon(await mitAnhang({ p_rechnung_id: fremdeRechnungId, p_erechnung: await erechnung(anderer, fremdeRechnungId) }))).toBe(nurFest)
    // die E-Rechnung zu einer anderen Nummer
    expect(fehlerVon(await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: xml.replaceAll(nummer, 'RE-1999-0001') }))).toBe(nichtDie)
    // kein XML, kaputtes XML, andere Art von XML, XML mit eigenen Zeichenketten-Definitionen
    for (const inhalt of [
      '',
      `Rechnung ${nummer} als Text`,
      xml.replace('</rsm:CrossIndustryInvoice>', ''),
      `<?xml version="1.0"?><html><ram:ID>${nummer}</ram:ID><!-- <rsm:CrossIndustryInvoice --></html>`.replace('<!-- <rsm:CrossIndustryInvoice -->', ''),
      xml.replace('<rsm:CrossIndustryInvoice', '<!DOCTYPE a [<!ENTITY b "c">]>\n<rsm:CrossIndustryInvoice'),
    ]) {
      expect(fehlerVon(await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: inhalt })), inhalt.slice(0, 40)).toBe(nichtDie)
    }
    // zu groß
    expect(fehlerVon(await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: xml.replace('</rsm:CrossIndustryInvoice>', `<!-- ${'x'.repeat(300_000)} --></rsm:CrossIndustryInvoice>`) }))).toBe('Die E-Rechnung ist zu groß für einen Anhang.')
    expect(await anzahl()).toBe(vorher)
  })

  it('zeigt den Inhalt des Anhangs über die API niemandem', async () => {
    expect(Number((await sql<{ n: string }>('select count(*) as n from public.mail_anhaenge where betrieb_id = $1', [b.betriebId]))[0].n)).toBe(1)
    for (const client of [b.client, kollege.client, anderer.client, anon()]) {
      const r = await client.from('mail_anhaenge').select('*')
      expect(r.data ?? []).toEqual([])
      expect(r.error).not.toBeNull()
      expect((await client.from('mail_anhaenge').insert({ mail_id: rechnungId, betrieb_id: b.betriebId, typ: 'application/xml', inhalt: '<a/>' })).error).not.toBeNull()
    }
  })

  it('gibt den Anhang nur dem Büro des eigenen Betriebs heraus', async () => {
    const { data: id } = await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: xml })
    for (const fremder of [kollege, anderer]) {
      const r = await fremder.client.rpc('mail_abholen', { p_mail_id: id! })
      expect(r.data).toBeNull()
      expect(r.error).not.toBeNull()
    }
    expect((await anon().rpc('mail_abholen', { p_mail_id: id! })).error).not.toBeNull()
  })

  it('löscht den Anhang mit der Mail', async () => {
    const { data: id } = await mitAnhang({ p_rechnung_id: rechnungId, p_erechnung: xml })
    const da = async () => Number((await sql<{ n: string }>('select count(*) as n from public.mail_anhaenge where mail_id = $1', [id]))[0].n)
    expect(await da()).toBe(1)
    await sql('delete from public.mails where id = $1', [id])
    expect(await da()).toBe(0)
  })
})
