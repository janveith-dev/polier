// Der ganze Weg einer Mail: vormerken, Serverfunktion, Mailserver, Postfach.
// Braucht die lokale Supabase (pnpm db:start) und die Serverfunktionen
// (pnpm funktionen). Der Mailserver ist das Mailpit der lokalen Supabase.
import { domainToASCII } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { mailBereit, mailSenden, mailUebergeben } from '../../src/features/mail/versand'
import { erechnungDaten } from '../../src/features/rechnungen/abfragen'
import { xrechnungXml } from '../../src/features/rechnungen/erechnung'
import { anon, betriebAnlegen, eindeutig, kollegeAnlegen, kundeAnlegen, sql, URL_, type TestBetrieb } from '../db/helfer'

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324'

interface Postfachmail {
  ID: string
  From: { Name: string; Address: string }
  To: { Name: string; Address: string }[]
  ReplyTo: { Name: string; Address: string }[]
  Subject: string
  Text: string
  MessageID: string
  Attachments: { PartID: string; FileName: string; ContentType: string; Size: number }[]
}

/** Alle Mails im Postfach an diese Adresse, vollständig gelesen. */
async function postfach(adresse: string): Promise<Postfachmail[]> {
  const liste = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${adresse}`)}`)).json()) as { messages: { ID: string }[] }
  return Promise.all(liste.messages.map(async (m) => (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as Postfachmail))
}

/** Der Anhang, wie ihn das Postfach ausliefert. */
const anhang = async (mail: Postfachmail, partId: string) => (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}/part/${partId}`)).text()

const adresse = () => `${eindeutig('kunde')}@example.org`
const status = async (id: string) => (await sql<{ status: string; fehler: string | null; versuche: number }>('select status, fehler, versuche from public.mails where id = $1', [id]))[0]

let kett: TestBetrieb
let monteur: TestBetrieb
let fremd: TestBetrieb

beforeAll(async () => {
  const erreichbar = await fetch(`${URL_}/functions/v1/mail-senden`).then((r) => r.ok).catch(() => false)
  if (!erreichbar) throw new Error('Die Serverfunktion mail-senden antwortet nicht. Starte sie mit: pnpm funktionen')
  kett = await betriebAnlegen('Malermeister Kett & Söhne')
  fremd = await betriebAnlegen()
  monteur = await kollegeAnlegen(kett, 'monteur')
  await kett.client.from('betriebe').update({ email: 'buero@malermeister-kett.example' }).eq('id', kett.betriebId)
})

describe('mail-senden', () => {
  it('meldet sich bereit', async () => {
    expect(await mailBereit(kett.client)).toBe(true)
    expect(await mailBereit(anon())).toBe(true)
  })

  it('bringt eine Mail mit Umlauten unverändert ins Postfach', async () => {
    const kunde = await kundeAnlegen(kett.client)
    const an = adresse()
    const text = [
      'Sehr geehrte Frau Wagner,',
      '',
      'Ihr Angebot über 1.234,56 € für „Küche & Flur“ liegt bereit: https://polier.example/portal/abc=def?x=1',
      '',
      '.',
      '.Zeile mit Punkt am Anfang',
      `Eine sehr lange Zeile: ${'Größenänderung der Fußbodenfläche, '.repeat(12)}Ende.`,
      'Leerzeichen am Ende   ',
      '',
      'Freundliche Grüße',
      'Kai Kett',
    ].join('\n')
    const ergebnis = await mailSenden(kett.client, {
      an,
      anName: 'Petra Wagner-Müller',
      betreff: 'Ihr Angebot AN-2026-0012 für die Küche – gültig bis 31.12.',
      text,
      anlass: 'angebot',
      kundeId: kunde.id,
    })
    expect(ergebnis).toMatchObject({ status: 'gesendet' })
    expect(ergebnis).not.toHaveProperty('unbestaetigt')

    const mails = await postfach(an)
    expect(mails).toHaveLength(1)
    const [mail] = mails
    expect(mail.From).toEqual({ Name: 'Malermeister Kett & Söhne', Address: 'versand@polier.test' })
    expect(mail.To).toEqual([{ Name: 'Petra Wagner-Müller', Address: an }])
    expect(mail.ReplyTo).toEqual([{ Name: 'Malermeister Kett & Söhne', Address: 'buero@malermeister-kett.example' }])
    expect(mail.Subject).toBe('Ihr Angebot AN-2026-0012 für die Küche – gültig bis 31.12.')
    expect(mail.Text.replace(/\r\n/g, '\n').trimEnd()).toBe(text.trimEnd())
    expect(mail.MessageID).toBe(`${ergebnis.id}.1@polier.test`)

    expect(await status(ergebnis.id)).toMatchObject({ status: 'gesendet', fehler: null, versuche: 1 })
    const { data: verlauf } = await kett.client.from('aktivitaeten').select('art, text').eq('kunde_id', kunde.id)
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].art).toBe('email')
    expect(verlauf![0].text.startsWith(`An ${an} · Ihr Angebot AN-2026-0012`)).toBe(true)
  })

  it('hängt die E-Rechnung an die Rechnungsmail', async () => {
    await kett.client.from('betriebe').update({ telefon: '0621 4407710' }).eq('id', kett.betriebId)
    const kunde = await kundeAnlegen(kett.client, { art: 'firma', firma: 'Hausverwaltung Lindenhof GmbH', email: 'rechnung@lindenhof.example' })
    const r = (await kett.client.from('rechnungen').insert({ kunde_id: kunde.id, titel: 'Treppenhaus streichen' }).select('id').single()).data!
    await kett.client.from('rechnung_positionen').insert({ rechnung_id: r.id, sortierung: 1, kurztext: 'Wände & Decken „Größe L“ <innen>', menge: 120, einheit: 'm²', einzelpreis_cents: 1450 })
    const fest = await kett.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.id })
    expect(fest.error).toBeNull()
    const nummer = fest.data as string
    const zeile = (await kett.client.from('rechnungen').select('*').eq('id', r.id).single()).data!
    const positionen = (await kett.client.from('rechnung_positionen').select('*').eq('rechnung_id', r.id).order('sortierung')).data!
    const xml = xrechnungXml(erechnungDaten(zeile, positionen, 'Kai Kett'))
    expect(xml).toContain('Größe L')

    const an = adresse()
    const text = `Guten Tag,\n\nanbei Ihre Rechnung ${nummer}.\n\nFreundliche Grüße\nKai Kett`
    const ergebnis = await mailSenden(kett.client, { an, betreff: `Ihre Rechnung ${nummer}`, text, anlass: 'rechnung', kundeId: kunde.id, rechnungId: r.id, erechnung: xml })
    expect(ergebnis).toMatchObject({ status: 'gesendet' })

    const mails = await postfach(an)
    expect(mails).toHaveLength(1)
    const [mail] = mails
    expect(mail.Subject).toBe(`Ihre Rechnung ${nummer}`)
    expect(mail.Text.replace(/\r\n/g, '\n').trimEnd()).toBe(text)
    expect(mail.Attachments).toHaveLength(1)
    expect(mail.Attachments[0].FileName).toBe(`${nummer}_xrechnung.xml`)
    expect(mail.Attachments[0].ContentType).toBe('application/xml')
    expect(mail.Attachments[0].Size).toBe(new TextEncoder().encode(xml).length)
    expect(await anhang(mail, mail.Attachments[0].PartID)).toBe(xml)

    const { data: verlauf } = await kett.client.from('aktivitaeten').select('text').eq('rechnung_id', r.id)
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].text.split('\n').slice(0, 2)).toEqual([`An ${an} · Ihre Rechnung ${nummer}`, `Anhang: ${nummer}_xrechnung.xml`])
  })

  it('schickt ohne E-Rechnung eine Mail ohne Anhang', async () => {
    const an = adresse()
    await mailSenden(kett.client, { an, betreff: 'Ohne Anhang', text: 'Nur Text.' })
    const [mail] = await postfach(an)
    expect(mail.Attachments).toHaveLength(0)
  })

  it('verschickt dieselbe Mail kein zweites Mal', async () => {
    const an = adresse()
    const { id } = await mailSenden(kett.client, { an, betreff: 'Einmal', text: 'Nur einmal.' })
    await expect(mailUebergeben(kett.client, id)).rejects.toThrow('Diese Mail ist schon gesendet.')
    expect(await postfach(an)).toHaveLength(1)
  })

  it('verschickt bei gleichzeitigen Aufrufen nur einmal', async () => {
    const an = adresse()
    const { data: id } = await kett.client.rpc('mail_vormerken', { p_an: an, p_betreff: 'Gleichzeitig', p_text: 'Nur einmal.' })
    const antworten = await Promise.allSettled(Array.from({ length: 5 }, () => mailUebergeben(kett.client, id!)))
    expect(antworten.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    expect(await postfach(an)).toHaveLength(1)
    expect(await status(id!)).toMatchObject({ status: 'gesendet', versuche: 1 })
  })

  it('schreibt an Adressen mit Umlauten in der Domain', async () => {
    const domain = `${eindeutig('maler')}-müller.example`
    const ergebnis = await mailSenden(kett.client, { an: `info@${domain}`, betreff: 'Umlaut', text: 'Hallo.' })
    expect(ergebnis.status).toBe('gesendet')
    const ascii = `info@${domainToASCII(domain)}`
    expect(ascii).toContain('@xn--')
    expect(await postfach(ascii)).toHaveLength(1)
  })

  it('hält fest, wenn eine Adresse nicht versendbar ist, und verschickt nichts', async () => {
    const an = `${eindeutig('kunde')}@exam%70le.org`
    const ergebnis = await mailSenden(kett.client, { an, betreff: 'Geht nicht', text: 'Hallo.' })
    expect(ergebnis).toMatchObject({ status: 'fehlgeschlagen', fehler: 'An diese Adresse kann Polier nicht schreiben. Prüf die Schreibweise.' })
    expect(await status(ergebnis.id)).toMatchObject({ status: 'fehlgeschlagen', fehler: 'An diese Adresse kann Polier nicht schreiben. Prüf die Schreibweise.', versuche: 1 })
    const alle = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent('subject:"Geht nicht"')}`)).json()) as { messages: unknown[] }
    expect(alle.messages).toHaveLength(0)
  })

  it('verschickt nichts für den Monteur, für Fremde und ohne Anmeldung', async () => {
    const an = adresse()
    const { data: id } = await kett.client.rpc('mail_vormerken', { p_an: an, p_betreff: 'Nur fürs Büro', p_text: 'Hallo.' })
    await expect(mailUebergeben(monteur.client, id!)).rejects.toThrow('Keine Berechtigung.')
    await expect(mailUebergeben(fremd.client, id!)).rejects.toThrow('Datensatz nicht gefunden.')
    await expect(mailUebergeben(anon(), id!)).rejects.toThrow()
    const ohneKopf = await fetch(`${URL_}/functions/v1/mail-senden`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mail_id: id }) })
    expect(ohneKopf.status).toBe(401)
    expect(await postfach(an)).toHaveLength(0)
    expect(await status(id!)).toMatchObject({ status: 'wartet', versuche: 0 })
  })

  it('weist Anfragen ohne brauchbare Kennung ab', async () => {
    for (const body of [{}, { mail_id: 'x' }, { mail_id: "'; drop table mails; --" }, { mail_id: 42 }]) {
      const { error } = await kett.client.functions.invoke('mail-senden', { body })
      expect(error).not.toBeNull()
    }
    const { error } = await kett.client.functions.invoke('mail-senden', { body: { mail_id: crypto.randomUUID() } })
    expect(error).not.toBeNull()
  })

  it('antwortet auf die Vorabfrage des Browsers', async () => {
    const r = await fetch(`${URL_}/functions/v1/mail-senden`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info' } })
    expect(r.status).toBeLessThan(300)
    expect(r.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('authorization')
  })
})
