// Der ganze Weg einer automatischen Mail: Buchung ohne Anmeldung, Datenbank
// stößt die Serverfunktion an, Mailserver, Postfach. Braucht die lokale
// Supabase (pnpm db:start) und die Serverfunktionen (pnpm funktionen).
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anon, ANON_SCHLUESSEL, betriebAnlegen, buchungsseiteAnlegen, eindeutig, einstellungenSetzen, freierTermin, kundeAnlegen, sql, URL_, type TestBetrieb } from '../db/helfer'

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324'
const APP = 'http://localhost:3000'
/** So erreicht die Datenbank der lokalen Supabase die Serverfunktionen. */
const VERSAND = process.env.VERSAND_URL ?? 'http://kong:8000/functions/v1/mail-senden'
const FUNKTION = `${URL_}/functions/v1/mail-senden`

interface Postfachmail {
  From: { Name: string; Address: string }
  To: { Name: string; Address: string }[]
  ReplyTo: { Name: string; Address: string }[]
  Subject: string
  Text: string
  Attachments: unknown[]
}

async function postfach(adresse: string): Promise<Postfachmail[]> {
  const liste = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${adresse}`)}`)).json()) as { messages: { ID: string }[] }
  return Promise.all(liste.messages.map(async (m) => (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as Postfachmail))
}

/** Wartet, bis im Postfach so viele Mails an die Adresse liegen. Die Datenbank ruft die Serverfunktion erst nach dem Abschluss der Buchung. */
async function warten(adresse: string, zahl: number, sekunden = 20): Promise<Postfachmail[]> {
  const ende = Date.now() + sekunden * 1000
  for (;;) {
    const mails = await postfach(adresse)
    if (mails.length >= zahl || Date.now() > ende) return mails
    await new Promise((r) => setTimeout(r, 300))
  }
}

const adresse = () => `${eindeutig('gast')}@example.org`
const stand = (buchungId: string) => sql<{ anlass: string; status: string; versuche: number; fehler: string | null }>('select anlass, status, versuche, fehler from public.mails where buchung_id = $1 order by erstellt_am', [buchungId])

let kett: TestBetrieb
let seite: { slug: string; artId: string }
let zurueck: () => Promise<void>

async function buchen(an: string, abStunden = 30) {
  const beginn = await freierTermin(seite.slug, seite.artId, abStunden)
  const { data: token, error } = await anon().rpc('buchung_anlegen', { p_slug: seite.slug, p_terminart_id: seite.artId, p_beginn: beginn, p_name: 'Jana Roth', p_email: an, p_nachricht: 'Bitte klingeln bei Roth.' })
  if (error) throw error
  const [zeile] = await sql<{ id: string; anfrage_id: string }>('select id, anfrage_id from public.buchungen where token = $1', [token])
  return { ...zeile, token: token!, beginn }
}

beforeAll(async () => {
  const erreichbar = await fetch(FUNKTION).then((r) => r.ok).catch(() => false)
  if (!erreichbar) throw new Error('Die Serverfunktion mail-senden antwortet nicht. Starte sie mit: pnpm funktionen')
  zurueck = await einstellungenSetzen({ app_url: APP, versand_url: VERSAND, versand_schluessel: ANON_SCHLUESSEL })
  // Was aus früheren Läufen noch wartet, soll nicht in diesem Test hinausgehen.
  await sql("update public.mails set status = 'verfallen' where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen')")
  kett = await betriebAnlegen('Malermeister Kett & Söhne')
  await kett.client.from('betriebe').update({ email: 'buero@malermeister-kett.example', telefon: '0621 4407710' }).eq('id', kett.betriebId)
  seite = await buchungsseiteAnlegen(kett, { mails_an: true })
})

afterAll(async () => {
  await zurueck?.()
})

describe('mail-senden, automatisch', () => {
  it('lässt sich ohne gültige Kennung nicht anstoßen', async () => {
    const senden = (inhalt: unknown, kopf: Record<string, string> = { apikey: ANON_SCHLUESSEL }) =>
      fetch(FUNKTION, { method: 'POST', headers: { 'Content-Type': 'application/json', ...kopf }, body: JSON.stringify(inhalt) })
    const kaputt = await senden({ lauf: 'abc' })
    expect(kaputt.status).toBe(400)
    const fremd = await senden({ lauf: randomBytes(32).toString('hex') })
    expect(fremd.status).toBe(400)
    expect(await fremd.json()).toEqual({ fehler: 'Dieser Lauf ist nicht gültig.' })
  })

  it('schickt die Bestätigung nach der Buchung von selbst', async () => {
    const an = adresse()
    const b = await buchen(an)
    const mails = await warten(an, 1)
    expect(mails).toHaveLength(1)
    const [mail] = mails
    expect(mail.From).toEqual({ Name: 'Malermeister Kett & Söhne', Address: 'versand@polier.test' })
    expect(mail.To).toEqual([{ Name: '', Address: an }])
    expect(mail.ReplyTo).toEqual([{ Name: 'Malermeister Kett & Söhne', Address: 'buero@malermeister-kett.example' }])
    expect(mail.Subject).toMatch(/^Ihr Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr$/)
    const text = mail.Text.replace(/\r\n/g, '\n')
    expect(text).toContain('Ihr Termin bei Malermeister Kett & Söhne ist gebucht:\n\nBesichtigung vor Ort\n')
    expect(text).toContain(`${APP}/buchung/${b.token}`)
    expect(text).not.toMatch(/Jana|klingeln/)
    expect(mail.Attachments).toEqual([])

    // Das Ergebnis steht fest, sobald die Serverfunktion es gemeldet hat.
    await expect.poll(async () => (await stand(b.id))[0], { timeout: 10_000 }).toMatchObject({ anlass: 'termin_bestaetigung', status: 'gesendet', versuche: 1, fehler: null })
    const { data: verlauf } = await kett.client.from('aktivitaeten').select('text').eq('anfrage_id', b.anfrage_id).eq('art', 'email')
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].text.startsWith(`Automatisch an ${an} · Ihr Termin am`)).toBe(true)
    expect(((await anon().rpc('buchung_ansicht', { p_token: b.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(true)
  })

  it('schickt die Absage, wenn der Kunde über seinen Link absagt', async () => {
    const an = adresse()
    const b = await buchen(an)
    expect(await warten(an, 1)).toHaveLength(1)
    expect((await anon().rpc('buchung_stornieren', { p_token: b.token })).error).toBeNull()
    const mails = await warten(an, 2)
    expect(mails).toHaveLength(2)
    const absage = mails.find((m) => m.Subject.endsWith('ist abgesagt'))!
    expect(absage.Subject).toMatch(/^Ihr Termin am \d\d\.\d\d\.\d{4} ist abgesagt$/)
    expect(absage.Text.replace(/\r\n/g, '\n')).toContain(`Einen neuen Termin können Sie hier buchen:\n${APP}/termin/${seite.slug}`)
    await expect.poll(async () => (await stand(b.id)).map((m) => `${m.anlass} ${m.status}`), { timeout: 10_000 }).toEqual(['termin_bestaetigung gesendet', 'termin_absage gesendet'])
  })

  it('schickt die Erinnerung mit dem Takt der Datenbank', async () => {
    const an = adresse()
    const b = await buchen(an, 5)
    expect(await warten(an, 1)).toHaveLength(1)
    // Als wäre schon vor Tagen gebucht worden: Jetzt liegt der Termin im Erinnerungsfenster.
    await sql("update public.buchungen set erstellt_am = now() - interval '5 days' where id = $1", [b.id])
    await sql('select intern.automatik_lauf()')
    const mails = await warten(an, 2)
    expect(mails).toHaveLength(2)
    const erinnerung = mails.find((m) => m.Subject.startsWith('Erinnerung:'))!
    expect(erinnerung.Text.replace(/\r\n/g, '\n')).toContain('wir erinnern Sie an Ihren Termin bei Malermeister Kett & Söhne:')
    // Ein zweiter Takt schickt nichts doppelt.
    await sql('select intern.automatik_lauf()')
    await new Promise((r) => setTimeout(r, 1500))
    expect(await postfach(an)).toHaveLength(2)
  })

  it('schickt nichts, was bis zum Versand nicht mehr stimmt', async () => {
    // Ohne erreichbare Serverfunktion bleibt die Bestätigung liegen …
    const ohne = await einstellungenSetzen({ versand_url: 'http://127.0.0.1:9/functions/v1/mail-senden' })
    const an = adresse()
    let b: Awaited<ReturnType<typeof buchen>>
    try {
      b = await buchen(an)
      expect((await stand(b.id)).map((m) => m.status)).toEqual(['wartet'])
      // … und in der Zwischenzeit sagt das Büro ab.
      expect((await kett.client.rpc('buchung_absagen', { p_buchung_id: b.id })).error).toBeNull()
    } finally {
      await ohne()
    }
    await sql('select intern.automatik_lauf()')
    const mails = await warten(an, 1)
    await new Promise((r) => setTimeout(r, 1000))
    expect((await postfach(an)).map((m) => m.Subject)).toEqual([expect.stringMatching(/findet nicht statt$/)])
    expect(mails).toHaveLength(1)
    await expect.poll(async () => (await stand(b.id)).map((m) => `${m.anlass} ${m.status}`), { timeout: 10_000 }).toEqual(['termin_bestaetigung verfallen', 'termin_absage gesendet'])
  })

  it('meldet dem Büro die Buchung und die Absage des Kunden', async () => {
    const buero = `${eindeutig('buero')}@example.org`.toLowerCase()
    const brandt = await betriebAnlegen('Elektro Brandt')
    await brandt.client.from('betriebe').update({ email: buero }).eq('id', brandt.betriebId)
    const s = await buchungsseiteAnlegen(brandt, { mails_an: true, buero_mails_an: true })
    const an = adresse()
    const beginn = await freierTermin(s.slug, s.artId, 30)
    const { data: token, error } = await anon().rpc('buchung_anlegen', { p_slug: s.slug, p_terminart_id: s.artId, p_beginn: beginn, p_name: 'Jana Roth', p_email: an, p_nachricht: 'Bitte klingeln bei Roth.' })
    expect(error).toBeNull()
    const [{ id }] = await sql<{ id: string }>('select id from public.buchungen where token = $1', [token])

    const meldungen = await warten(buero, 1)
    expect(meldungen).toHaveLength(1)
    const [meldung] = meldungen
    // Absender ist Polier, nicht der Betrieb: Er schreibt sich nicht selbst.
    expect(meldung.From).toEqual({ Name: 'Polier', Address: 'versand@polier.test' })
    expect(meldung.To).toEqual([{ Name: '', Address: buero }])
    expect(meldung.ReplyTo).toEqual([{ Name: 'Polier', Address: buero }])
    expect(meldung.Subject).toMatch(/^Neuer Online-Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr$/)
    const text = meldung.Text.replace(/\r\n/g, '\n')
    expect(text).toContain('ein Kunde hat online einen Termin gebucht:\n\nBesichtigung vor Ort\n')
    expect(text).toContain(`Wer gebucht hat, siehst du in Polier:\n${APP}/online-termine`)
    expect(text).not.toMatch(/Jana|klingeln|example\.org/)
    // Der Kunde bekommt daneben seine Bestätigung.
    expect((await warten(an, 1)).map((m) => m.Subject)).toEqual([expect.stringMatching(/^Ihr Termin am /)])
    await expect.poll(async () => (await stand(id)).map((m) => `${m.anlass} ${m.status}`).sort(), { timeout: 10_000 }).toEqual(['buero_buchung gesendet', 'termin_bestaetigung gesendet'])

    expect((await anon().rpc('buchung_stornieren', { p_token: token! })).error).toBeNull()
    const danach = await warten(buero, 2)
    expect(danach.map((m) => m.Subject).filter((betreff) => betreff.endsWith('Uhr abgesagt'))).toHaveLength(1)
    expect(danach.find((m) => m.Subject.endsWith('Uhr abgesagt'))!.Text.replace(/\r\n/g, '\n')).toContain('ein Kunde hat seinen Online-Termin abgesagt:')
    await expect
      .poll(async () => (await stand(id)).map((m) => `${m.anlass} ${m.status}`).sort(), { timeout: 10_000 })
      .toEqual(['buero_absage gesendet', 'buero_buchung gesendet', 'termin_absage gesendet', 'termin_bestaetigung gesendet'])
  })

  it('erinnert an einen Termin, den das Büro in der Plantafel angelegt hat', async () => {
    const an = adresse().toLowerCase()
    const kunde = await kundeAnlegen(kett.client, { email: an })
    const beginn = new Date(Date.now() + 5 * 3_600_000)
    const { data: termin, error } = await kett.client
      .from('termine')
      .insert({
        titel: 'Wohnzimmer streichen',
        notiz: 'Schlüssel beim Nachbarn',
        ort: 'Hinterhaus',
        kunde_id: kunde.id,
        beginn: beginn.toISOString(),
        ende: new Date(beginn.getTime() + 3_600_000).toISOString(),
        erinnerung_stunden: 24,
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    const erinnerungen = () => sql<{ status: string; versuche: number }>('select status, versuche from public.mails where termin_id = $1 order by erstellt_am', [termin!.id])

    await sql('select intern.automatik_lauf()')
    const mails = await warten(an, 1)
    expect(mails).toHaveLength(1)
    const [mail] = mails
    expect(mail.From).toEqual({ Name: 'Malermeister Kett & Söhne', Address: 'versand@polier.test' })
    expect(mail.To).toEqual([{ Name: '', Address: an }])
    expect(mail.ReplyTo).toEqual([{ Name: 'Malermeister Kett & Söhne', Address: 'buero@malermeister-kett.example' }])
    expect(mail.Subject).toMatch(/^Erinnerung: Ihr Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr$/)
    const text = mail.Text.replace(/\r\n/g, '\n')
    expect(text).toContain('wir erinnern Sie an Ihren Termin mit Malermeister Kett & Söhne:')
    expect(text).toContain('rufen Sie an: 0621 4407710.')
    // Was das Büro für sich an den Termin schreibt, geht nicht hinaus.
    expect(text).not.toMatch(/Wohnzimmer|Schlüssel|Hinterhaus/)
    expect(mail.Attachments).toEqual([])

    await expect.poll(erinnerungen, { timeout: 10_000 }).toEqual([{ status: 'gesendet', versuche: 1 }])
    const { data: verlauf } = await kett.client.from('aktivitaeten').select('text').eq('kunde_id', kunde.id).eq('art', 'email')
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].text.startsWith(`Automatisch an ${an} · Erinnerung: Ihr Termin am`)).toBe(true)

    // Ein zweiter Takt schickt nichts doppelt.
    await sql('select intern.automatik_lauf()')
    await new Promise((r) => setTimeout(r, 1500))
    expect(await postfach(an)).toHaveLength(1)
    expect(await erinnerungen()).toHaveLength(1)
  })

  it('erinnert den Kunden an die fällige Wartung', async () => {
    const an = adresse().toLowerCase()
    const kunde = await kundeAnlegen(kett.client, { email: an })
    const regel = (modus: 'automatisch' | 'vorschlag') => kett.client.from('regeln').upsert({ art: 'wartung_ankuendigen', tage: 14, modus } as never, { onConflict: 'betrieb_id,art' })
    expect((await regel('automatisch')).error).toBeNull()
    // Mit einer Terminart für Wartungen steht der Link zur Buchungsseite in der Mail.
    expect((await kett.client.from('terminarten').insert({ bezeichnung: 'Wartung', art: 'wartung', dauer_minuten: 60, puffer_minuten: 0, mitarbeiter_id: kett.mitarbeiterId })).error).toBeNull()
    const [tage] = await sql<{ beginn: string; faellig: string }>("select ((now() at time zone 'Europe/Berlin')::date - 355)::text as beginn, ((now() at time zone 'Europe/Berlin')::date + 10)::text as faellig")
    const { data: vertrag, error } = await kett.client
      .from('wartungsvertraege')
      .insert({ kunde_id: kunde.id, bezeichnung: 'Wartung Gastherme', intervall_monate: 12, beginn: tage.beginn, naechste_faelligkeit: tage.faellig, notiz: 'Schlüssel liegt beim Nachbarn' })
      .select('id')
      .single()
    expect(error).toBeNull()
    const erinnerungen = () => sql<{ status: string; versuche: number }>('select status, versuche from public.mails where wartungsvertrag_id = $1 order by erstellt_am', [vertrag!.id])

    try {
      // Vorgemerkt wird nur tagsüber. Der Test läuft auch nachts, deshalb bekommt der Zeitplan hier seine Uhrzeit gesagt.
      await sql("select intern.wartung_erinnerungen_vormerken((((now() at time zone 'Europe/Berlin')::date + time '10:00') at time zone 'Europe/Berlin'))")
      await sql('select intern.automatik_lauf()')
      const mails = await warten(an, 1)
      expect(mails).toHaveLength(1)
      const [mail] = mails
      expect(mail.From).toEqual({ Name: 'Malermeister Kett & Söhne', Address: 'versand@polier.test' })
      expect(mail.To).toEqual([{ Name: '', Address: an }])
      expect(mail.ReplyTo).toEqual([{ Name: 'Malermeister Kett & Söhne', Address: 'buero@malermeister-kett.example' }])
      expect(mail.Subject).toMatch(/^Ihre Wartung ist am \d\d\.\d\d\.\d{4} fällig$/)
      const text = mail.Text.replace(/\r\n/g, '\n')
      expect(text).toContain('bei Ihnen steht die nächste Wartung durch Malermeister Kett & Söhne an:')
      expect(text).toMatch(/Wartung Gastherme\nfällig am (Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d\d\.\d\d\.\d{4}\n/)
      expect(text).toContain(`Einen Termin können Sie gleich online buchen:\n${APP}/termin/${seite.slug}\n`)
      expect(text).toContain('rufen Sie an: 0621 4407710.')
      // Was das Büro für sich an den Vertrag schreibt, geht nicht hinaus.
      expect(text).not.toMatch(/Schlüssel|Nachbar/)
      expect(mail.Attachments).toEqual([])

      await expect.poll(erinnerungen, { timeout: 10_000 }).toEqual([{ status: 'gesendet', versuche: 1 }])
      const { data: verlauf } = await kett.client.from('aktivitaeten').select('text').eq('kunde_id', kunde.id).eq('art', 'email')
      expect(verlauf).toHaveLength(1)
      expect(verlauf![0].text.startsWith(`Automatisch an ${an} · Ihre Wartung ist am`)).toBe(true)

      // Zu einer Fälligkeit schreibt Polier ein einziges Mal.
      await sql("select intern.wartung_erinnerungen_vormerken((((now() at time zone 'Europe/Berlin')::date + time '11:00') at time zone 'Europe/Berlin'))")
      await sql('select intern.automatik_lauf()')
      await new Promise((r) => setTimeout(r, 1500))
      expect(await postfach(an)).toHaveLength(1)
      expect(await erinnerungen()).toHaveLength(1)
    } finally {
      // Andere Tests rechnen damit, dass diese Regel nur vorschlägt.
      await regel('vorschlag')
    }
  })
})
