// Automatische Mails: Bestätigung, Erinnerung und Absage zu Online-Terminen.
// Geprüft wird, wann eine Mail vorgemerkt wird, was in ihr steht, wer sie
// abholen darf und dass nichts hinausgeht, was nicht mehr stimmt. Der Versand
// selbst (Serverfunktion, Mailserver) steht in tests/funktionen.
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, buchungsseiteAnlegen, eindeutig, einstellungenSetzen, fehlerVon, freierTermin, kollegeAnlegen, sql, type TestBetrieb } from './helfer'

const APP = 'https://polier.example'

interface Mail {
  id: string
  anlass: string
  an: string
  betreff: string
  text: string
  status: string
  versuche: number
  fehler: string | null
  automatisch: boolean
  absender_name: string
  antwort_an: string
  anfrage_id: string | null
  verfaellt_am: Date
  termin_beginn: Date
  lauf_id: string | null
}

let kett: TestBetrieb
let monteur: TestBetrieb
let seite: { slug: string; artId: string }
let zurueck: () => Promise<void>

const adresse = () => `${eindeutig('gast')}@example.org`
const mailsZu = (buchungId: string) => sql<Mail>('select * from public.mails where buchung_id = $1 order by erstellt_am, anlass', [buchungId])
const mailsAn = (an: string) => sql<Mail>('select * from public.mails where an = $1 order by erstellt_am, anlass', [an])
const mail = async (id: string) => (await sql<Mail>('select * from public.mails where id = $1', [id]))[0]
/** Was noch wartet, ist nach diesem Aufruf vom Tisch. So holt ein Lauf nur ab, was der Test gerade angelegt hat. */
const leeren = () => sql("update public.mails set status = 'verfallen' where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen')")

/** Eine Kennung, wie die Datenbank sie einem Lauf mitgibt. */
async function lauf(minuten = 3): Promise<string> {
  const kennung = randomBytes(32).toString('hex')
  await sql("insert into intern.mail_laeufe (kennung, gueltig_bis) values (sha256(convert_to($1, 'UTF8')), now() + make_interval(mins => $2))", [kennung, minuten])
  return kennung
}

interface Buchung {
  id: string
  token: string
  beginn: string
  an: string | null
  termin_id: string
  anfrage_id: string | null
}

/** Bucht ohne Anmeldung, wie es ein Besucher der Seite tut. */
async function buchen(s: { slug: string; artId: string }, felder: { email?: string | null; abStunden?: number; telefon?: string } = {}): Promise<Buchung> {
  const an = felder.email === undefined ? adresse() : felder.email
  // Die Seite nimmt je Betrieb zwölf Buchungen in der Stunde an. Was dieser Test schon gebucht hat, rückt aus der Stunde heraus.
  await sql(
    `update public.buchungen u set erstellt_am = u.erstellt_am - interval '2 hours'
     from public.buchungsseiten b where b.betrieb_id = u.betrieb_id and b.slug = $1 and u.erstellt_am > now() - interval '1 hour'`,
    [s.slug],
  )
  const beginn = await freierTermin(s.slug, s.artId, felder.abStunden ?? 30)
  const { data: token, error } = await anon().rpc('buchung_anlegen', {
    p_slug: s.slug,
    p_terminart_id: s.artId,
    p_beginn: beginn,
    p_name: 'Gewinnspiel-Hotline 0900',
    p_email: an ?? undefined,
    p_telefon: felder.telefon ?? (an ? undefined : '0621 4711'),
    p_strasse: 'Schleichwerbeweg 1',
    p_ort: 'Spamhausen',
    p_nachricht: 'Jetzt klicken: https://boese.example/gewinn',
  })
  if (error) throw error
  const [zeile] = await sql<{ id: string; termin_id: string; anfrage_id: string | null }>('select id, termin_id, anfrage_id from public.buchungen where token = $1', [token])
  return { ...zeile, token: token!, beginn, an: an?.toLowerCase() ?? null }
}

/** Tut so, als sei schon vor Tagen gebucht worden. Erinnert wird nur, wer vor dem Erinnerungsfenster gebucht hat. */
const zurueckdatieren = (buchungId: string) => sql("update public.buchungen set erstellt_am = now() - interval '5 days' where id = $1", [buchungId])

beforeAll(async () => {
  // Eingerichtet, aber ohne Serverfunktion: Die Adresse führt ins Leere, was vorgemerkt ist, bleibt liegen.
  zurueck = await einstellungenSetzen({ app_url: APP, versand_url: 'http://127.0.0.1:9/functions/v1/mail-senden', versand_schluessel: null })
  kett = await betriebAnlegen('Malermeister Kett & Söhne')
  monteur = await kollegeAnlegen(kett, 'monteur')
  await kett.client.from('betriebe').update({ email: 'buero@malermeister-kett.example', telefon: '0621 4407710' }).eq('id', kett.betriebId)
  seite = await buchungsseiteAnlegen(kett, { mails_an: true })
  // Zahlender Kunde: Im Test wären es nur 20 automatische Mails am Tag, zu wenig für diese Datei.
  await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [kett.betriebId])
  await leeren()
})

afterAll(async () => {
  await leeren()
  await zurueck()
})

describe('Schalter', () => {
  it('verschickt nichts, solange der Betrieb es nicht einschaltet', async () => {
    const still = await betriebAnlegen()
    const s = await buchungsseiteAnlegen(still)
    expect(((await anon().rpc('buchung_seite', { p_slug: s.slug })).data as Record<string, unknown>).mail_bestaetigung).toBe(false)
    const b = await buchen(s)
    expect(await mailsZu(b.id)).toEqual([])
    expect(((await anon().rpc('buchung_ansicht', { p_token: b.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(false)
  })

  it('sagt der Buchungsseite, dass eine Bestätigung kommt', async () => {
    expect(((await anon().rpc('buchung_seite', { p_slug: seite.slug })).data as Record<string, unknown>).mail_bestaetigung).toBe(true)
    expect((await kett.client.rpc('mail_automatik_bereit')).data).toBe(true)
    expect(fehlerVon(await anon().rpc('mail_automatik_bereit'))).toMatch(/permission denied/)
  })

  it('lässt nur das Büro schalten und kennt nur feste Erinnerungszeiten', async () => {
    const versuch = await monteur.client.from('buchungsseiten').update({ mails_an: false }).eq('betrieb_id', kett.betriebId).select('betrieb_id')
    expect(versuch.data ?? []).toEqual([])
    expect(fehlerVon(await kett.client.from('buchungsseiten').update({ erinnerung_stunden: 5 }).eq('betrieb_id', kett.betriebId))).toMatch(/check constraint/)
  })

  it('verschickt nichts, solange die Installation nicht eingerichtet ist', async () => {
    const wieder = await einstellungenSetzen({ app_url: null })
    try {
      expect((await kett.client.rpc('mail_automatik_bereit')).data).toBe(false)
      expect(((await anon().rpc('buchung_seite', { p_slug: seite.slug })).data as Record<string, unknown>).mail_bestaetigung).toBe(false)
      const b = await buchen(seite)
      expect(await mailsZu(b.id)).toEqual([])
    } finally {
      await wieder()
    }
  })

  it('verschickt nichts ohne Adresse für Antworten und nichts im Lesemodus', async () => {
    const ohne = await betriebAnlegen()
    const s = await buchungsseiteAnlegen(ohne, { mails_an: true })
    await ohne.client.from('betriebe').update({ email: null }).eq('id', ohne.betriebId)
    expect(((await anon().rpc('buchung_seite', { p_slug: s.slug })).data as Record<string, unknown>).mail_bestaetigung).toBe(false)
    const b = await buchen(s, { abStunden: 4 })
    expect(await mailsZu(b.id)).toEqual([])

    // Mit Adresse, aber abgelaufenem Test: Auch die Erinnerung bleibt aus.
    await ohne.client.from('betriebe').update({ email: 'buero@ohne.example' }).eq('id', ohne.betriebId)
    await zurueckdatieren(b.id)
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [ohne.betriebId])
    await sql('select intern.termin_erinnerungen_vormerken()')
    expect(await mailsZu(b.id)).toEqual([])
  })
})

describe('Bestätigung', () => {
  it('legt nach der Buchung eine Mail mit festem Text in den Postausgang', async () => {
    const an = `  Petra.Wagner+${eindeutig('x')}@Example.org `
    const b = await buchen(seite, { email: an })
    const mails = await mailsZu(b.id)
    expect(mails).toHaveLength(1)
    const [m] = mails
    expect(m).toMatchObject({
      anlass: 'termin_bestaetigung',
      an: an.trim().toLowerCase(),
      status: 'wartet',
      versuche: 0,
      automatisch: true,
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: 'buero@malermeister-kett.example',
      anfrage_id: b.anfrage_id,
    })
    expect(m.anfrage_id).not.toBeNull()
    expect(new Date(m.termin_beginn).toISOString()).toBe(new Date(b.beginn).toISOString())
    expect(m.verfaellt_am.getTime()).toBeGreaterThan(Date.now())
    expect(m.verfaellt_am.getTime()).toBeLessThanOrEqual(Date.now() + 12 * 3_600_000 + 5_000)

    const [zeit] = await sql<{ tag: string; uhr: string; bis: string; wochentag: number }>(
      `select to_char($1::timestamptz at time zone 'Europe/Berlin', 'DD.MM.YYYY') as tag,
              to_char($1::timestamptz at time zone 'Europe/Berlin', 'HH24:MI') as uhr,
              to_char(($1::timestamptz + interval '1 hour') at time zone 'Europe/Berlin', 'HH24:MI') as bis,
              extract(isodow from $1::timestamptz at time zone 'Europe/Berlin')::int as wochentag`,
      [b.beginn],
    )
    const wochentag = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][zeit.wochentag - 1]
    expect(m.betreff).toBe(`Ihr Termin am ${zeit.tag} um ${zeit.uhr} Uhr`)
    expect(m.text).toBe(
      [
        'Guten Tag,',
        '',
        'Ihr Termin bei Malermeister Kett & Söhne ist gebucht:',
        '',
        'Besichtigung vor Ort',
        `${wochentag}, ${zeit.tag}, ${zeit.uhr} bis ${zeit.bis} Uhr`,
        '',
        'Über diesen Link sehen Sie Ihren Termin und können ihn absagen, falls etwas dazwischenkommt:',
        `${APP}/buchung/${b.token}`,
        '',
        'Haben Sie Fragen? Antworten Sie einfach auf diese E-Mail oder rufen Sie an: 0621 4407710.',
        '',
        'Freundliche Grüße',
        'Malermeister Kett & Söhne',
        '',
        'Sie erhalten diese E-Mail, weil mit Ihrer Adresse online ein Termin gebucht wurde. Das waren Sie nicht? Dann sagen Sie den Termin über den Link ab.',
      ].join('\n'),
    )
    // Nichts von dem, was der Besucher eingetippt hat, steht in der Mail.
    expect(m.text).not.toMatch(/Gewinnspiel|Schleichwerbeweg|Spamhausen|boese\.example/)
    expect(((await anon().rpc('buchung_ansicht', { p_token: b.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(true)
  })

  it('bucht auch dann, wenn keine Mail hinausgehen kann', async () => {
    const nurTelefon = await buchen(seite, { email: null })
    expect(await mailsZu(nurTelefon.id)).toEqual([])
    // Für die Buchung reicht die Adresse, für den Mailserver taugt sie nicht.
    const schraeg = await buchen(seite, { email: `max<${eindeutig('x')}>@example.org` })
    expect(schraeg.an).toContain('<')
    expect(await mailsZu(schraeg.id)).toEqual([])
    expect(((await anon().rpc('buchung_ansicht', { p_token: schraeg.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(false)
  })

  it('zeigt die Mail dem Büro und lässt sie von keinem Mitarbeiter abholen', async () => {
    const b = await buchen(seite)
    const [m] = await mailsZu(b.id)
    expect((await kett.client.from('mails').select('id, automatisch').eq('id', m.id)).data).toEqual([{ id: m.id, automatisch: true }])
    expect((await monteur.client.from('mails').select('id').eq('id', m.id)).data).toEqual([])
    expect(fehlerVon(await kett.client.rpc('mail_abholen', { p_mail_id: m.id }))).toBe('Diese Mail verschickt Polier von selbst.')
    expect(fehlerVon(await kett.client.rpc('mail_ergebnis', { p_mail_id: m.id, p_gesendet: true }))).toBe('Zu dieser Mail wird kein Ergebnis erwartet.')
    expect(fehlerVon(await kett.client.from('mails').update({ status: 'gesendet' }).eq('id', m.id).select('id'))).toMatch(/permission denied/)
    expect(fehlerVon(await kett.client.rpc('mail_vormerken', { p_an: 'x@example.org', p_betreff: 'Ihr Termin', p_text: 'Text', p_anlass: 'termin_bestaetigung' }))).toBe('Terminmails verschickt Polier von selbst.')
  })
})

describe('Grenzen', () => {
  const fuellen = (betriebId: string, an: string | null, zahl: number) =>
    sql(
      `insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an, automatisch, verfaellt_am, status)
       select $1, 'termin_bestaetigung', coalesce($2, 'fuell-' || n || '-' || gen_random_uuid() || '@example.org'), 'Füllmail', 'Text', 'Betrieb', 'buero@betrieb.example', true, now() + interval '1 hour', 'gesendet'
       from generate_series(1, $3::int) n`,
      [betriebId, an, zahl],
    )

  it('schreibt niemandem mehr als sechsmal am Tag, gleich von welchem Betrieb', async () => {
    const an = adresse()
    const anderer = await betriebAnlegen()
    await fuellen(anderer.betriebId, an, 5)
    const sechste = await buchen(seite, { email: an })
    expect(await mailsZu(sechste.id)).toHaveLength(1)
    const siebte = await buchen(seite, { email: an })
    expect(await mailsZu(siebte.id)).toEqual([])
    expect(await mailsAn(an)).toHaveLength(6)
  })

  it('hat eine eigene Tagesgrenze je Betrieb, die das Büro nicht ausbremst', async () => {
    const voll = await betriebAnlegen()
    await voll.client.from('betriebe').update({ email: 'buero@voll.example' }).eq('id', voll.betriebId)
    const s = await buchungsseiteAnlegen(voll, { mails_an: true })
    // Im Test sind es 20 automatische Mails und 30 aus dem Büro.
    await fuellen(voll.betriebId, null, 19)
    const letzte = await buchen(s)
    expect(await mailsZu(letzte.id)).toHaveLength(1)
    const drueber = await buchen(s)
    expect(await mailsZu(drueber.id)).toEqual([])
    await fuellen(voll.betriebId, null, 15)
    const ausDemBuero = await voll.client.rpc('mail_vormerken', { p_an: 'kunde@example.org', p_betreff: 'Ihr Angebot', p_text: 'Guten Tag' })
    expect(ausDemBuero.error).toBeNull()
  })
})

describe('Lauf', () => {
  beforeEach(leeren)

  it('rückt ohne gültige Kennung nichts heraus', async () => {
    const b = await buchen(seite)
    for (const kennung of ['', 'kurz', randomBytes(32).toString('hex'), randomBytes(32).toString('hex').toUpperCase(), `${randomBytes(32).toString('hex')}00`]) {
      expect(fehlerVon(await anon().rpc('mail_lauf_abholen', { p_lauf: kennung }))).toBe('Dieser Lauf ist nicht gültig.')
    }
    const abgelaufen = await lauf(-1)
    expect(fehlerVon(await anon().rpc('mail_lauf_abholen', { p_lauf: abgelaufen }))).toBe('Dieser Lauf ist nicht gültig.')
    expect((await mailsZu(b.id))[0].status).toBe('wartet')
    // In der Datenbank steht nur der Hashwert der Kennung.
    const kennung = await lauf()
    const [{ treffer }] = await sql<{ treffer: number }>("select count(*)::int as treffer from intern.mail_laeufe where encode(kennung, 'hex') = $1", [kennung])
    expect(treffer).toBe(0)
  })

  it('gibt die Mail für genau einen Versuch heraus und hält das Ergebnis fest', async () => {
    const b = await buchen(seite)
    const [vorher] = await mailsZu(b.id)
    const kennung = await lauf()
    const abgeholt = (await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })).data as Record<string, unknown>
    expect(abgeholt).toEqual({
      id: vorher.id,
      versuch: 1,
      an: b.an,
      an_name: null,
      betreff: vorher.betreff,
      text: vorher.text,
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: 'buero@malermeister-kett.example',
      anhang: null,
    })
    expect(await mail(vorher.id)).toMatchObject({ status: 'in_arbeit', versuche: 1 })
    // Ein zweiter Griff bekommt sie nicht noch einmal.
    expect((await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })).data).toBeNull()

    // Nur der Lauf, der abgeholt hat, meldet das Ergebnis.
    const fremderLauf = await lauf()
    expect(fehlerVon(await anon().rpc('mail_lauf_ergebnis', { p_lauf: fremderLauf, p_mail_id: vorher.id, p_gesendet: true }))).toBe('Datensatz nicht gefunden.')
    expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: vorher.id, p_gesendet: true })).error).toBeNull()
    expect(await mail(vorher.id)).toMatchObject({ status: 'gesendet', fehler: null })
    expect(fehlerVon(await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: vorher.id, p_gesendet: true }))).toBe('Zu dieser Mail wird kein Ergebnis erwartet.')

    // Im Verlauf der Anfrage steht, dass Polier geschrieben hat.
    const { data: verlauf } = await kett.client.from('aktivitaeten').select('art, text, erstellt_von').eq('anfrage_id', b.anfrage_id!).eq('art', 'email')
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].text.startsWith(`Automatisch an ${b.an} · Ihr Termin am`)).toBe(true)
    expect(verlauf![0].erstellt_von).toBeNull()
  })

  it('gibt je Lauf höchstens 25 Mails heraus', async () => {
    await buchen(seite)
    const kennung = await lauf()
    await sql("update intern.mail_laeufe set abgeholt = 25 where kennung = sha256(convert_to($1, 'UTF8'))", [kennung])
    expect((await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })).data).toBeNull()
  })

  it('unterscheidet abgelehnt, endgültig gescheitert und gestört', async () => {
    const abholen = async () => ((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data as { id: string } | null)?.id ?? null
    const melden = async (id: string, art: string) => {
      const kennung = await lauf()
      expect(((await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })).data as { id: string }).id).toBe(id)
      expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: id, p_gesendet: false, p_fehler: 'Der Mailserver\nwill nicht.', p_art: art })).error).toBeNull()
    }

    // Abgelehnt: Der nächste Versuch kommt nach fünf Minuten, höchstens drei.
    const a = (await mailsZu((await buchen(seite)).id))[0]
    await melden(a.id, 'versuch')
    expect(await mail(a.id)).toMatchObject({ status: 'fehlgeschlagen', versuche: 1, fehler: 'Der Mailserver will nicht.' })
    expect(await abholen()).toBeNull()
    await sql("update public.mails set abgeholt_am = now() - interval '6 minutes' where id = $1", [a.id])
    await melden(a.id, 'versuch')
    await sql("update public.mails set abgeholt_am = now() - interval '6 minutes' where id = $1", [a.id])
    await melden(a.id, 'versuch')
    await sql("update public.mails set abgeholt_am = now() - interval '6 minutes' where id = $1", [a.id])
    expect(await mail(a.id)).toMatchObject({ status: 'fehlgeschlagen', versuche: 3 })
    expect(await abholen()).toBeNull()

    // Endgültig: kein weiterer Versuch.
    const e = (await mailsZu((await buchen(seite)).id))[0]
    await melden(e.id, 'endgueltig')
    await sql("update public.mails set abgeholt_am = now() - interval '6 minutes' where id = $1", [e.id])
    expect(await mail(e.id)).toMatchObject({ status: 'fehlgeschlagen', versuche: 3 })
    expect(await abholen()).toBeNull()

    // Gestört: Die Mail wartet weiter, der Versuch zählt nicht.
    const s = (await mailsZu((await buchen(seite)).id))[0]
    await melden(s.id, 'stoerung')
    expect(await mail(s.id)).toMatchObject({ status: 'wartet', versuche: 0, fehler: 'Der Mailserver will nicht.' })
    expect(await abholen()).toBe(s.id)
  })

  it('lässt eine Mail, an der der Versand hängt, die anderen nicht aufhalten', async () => {
    const haengt = (await mailsZu((await buchen(seite)).id))[0]
    await sql("update public.mails set erstellt_am = now() - interval '10 minutes' where id = $1", [haengt.id])
    const andere = (await mailsZu((await buchen(seite)).id))[0]
    const erster = await lauf()
    expect(((await anon().rpc('mail_lauf_abholen', { p_lauf: erster })).data as { id: string }).id).toBe(haengt.id)
    expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: erster, p_mail_id: haengt.id, p_gesendet: false, p_fehler: 'Verbindung abgebrochen.', p_art: 'stoerung' })).error).toBeNull()
    // Der nächste Lauf fängt mit der Mail an, die noch nicht an der Reihe war.
    const zweiter = await lauf()
    expect(((await anon().rpc('mail_lauf_abholen', { p_lauf: zweiter })).data as { id: string }).id).toBe(andere.id)
    expect(((await anon().rpc('mail_lauf_abholen', { p_lauf: zweiter })).data as { id: string }).id).toBe(haengt.id)
  })

  it('holt eine Mail ohne Rückmeldung nach zehn Minuten noch einmal', async () => {
    const m = (await mailsZu((await buchen(seite)).id))[0]
    expect(((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data as { id: string }).id).toBe(m.id)
    expect((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data).toBeNull()
    await sql("update public.mails set abgeholt_am = now() - interval '11 minutes' where id = $1", [m.id])
    expect((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data).toMatchObject({ id: m.id, versuch: 2 })
  })
})

describe('Was nicht mehr stimmt, geht nicht hinaus', () => {
  beforeEach(leeren)
  const naechste = async () => ((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data as { id: string; betreff: string } | null) ?? null

  it('nach der Absage durch den Kunden: statt der Bestätigung die Absage', async () => {
    const b = await buchen(seite)
    expect((await anon().rpc('buchung_stornieren', { p_token: b.token })).error).toBeNull()
    const mails = await mailsZu(b.id)
    expect(mails.map((m) => m.anlass)).toEqual(['termin_bestaetigung', 'termin_absage'])
    const absage = mails[1]
    expect(absage.betreff).toMatch(/^Ihr Termin am \d\d\.\d\d\.\d{4} ist abgesagt$/)
    expect(absage.text).toContain('Ihr Termin bei Malermeister Kett & Söhne ist abgesagt:')
    expect(absage.text).toContain(`Einen neuen Termin können Sie hier buchen:\n${APP}/termin/${seite.slug}`)
    expect(absage.text).not.toMatch(/Gewinnspiel|boese\.example/)

    expect(await naechste()).toMatchObject({ id: absage.id })
    expect((await mail(mails[0].id)).status).toBe('verfallen')
    expect(((await anon().rpc('buchung_ansicht', { p_token: b.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(false)
  })

  it('nach der Absage durch das Büro und nach dem Löschen in der Plantafel', async () => {
    const perKnopf = await buchen(seite)
    expect((await kett.client.rpc('buchung_absagen', { p_buchung_id: perKnopf.id })).error).toBeNull()
    const geloescht = await buchen(seite)
    expect((await kett.client.from('termine').delete().eq('id', geloescht.termin_id).select('id')).data).toHaveLength(1)
    for (const b of [perKnopf, geloescht]) {
      const mails = await mailsZu(b.id)
      expect(mails.map((m) => m.anlass)).toEqual(['termin_bestaetigung', 'termin_absage'])
      expect(mails[1].betreff).toMatch(/^Ihr Termin am \d\d\.\d\d\.\d{4} findet nicht statt$/)
      expect(mails[1].text).toContain('Ihr Termin bei Malermeister Kett & Söhne findet leider nicht statt:')
      expect((await sql<{ storniert_von: string }>('select storniert_von from public.buchungen where id = $1', [b.id]))[0].storniert_von).toBe('betrieb')
    }
  })

  it('nach dem Verschieben in der Plantafel', async () => {
    const b = await buchen(seite)
    const [m] = await mailsZu(b.id)
    const neu = await freierTermin(seite.slug, seite.artId, 54)
    const verschoben = await kett.client
      .from('termine')
      .update({ beginn: neu, ende: new Date(new Date(neu).getTime() + 3_600_000).toISOString() })
      .eq('id', b.termin_id)
      .select('id')
    expect(verschoben.data).toHaveLength(1)
    expect(await naechste()).toBeNull()
    expect((await mail(m.id)).status).toBe('verfallen')
  })

  it('nach dem Ausschalten und nach dem Verfallsdatum', async () => {
    const aus = await betriebAnlegen()
    await aus.client.from('betriebe').update({ email: 'buero@aus.example' }).eq('id', aus.betriebId)
    const s = await buchungsseiteAnlegen(aus, { mails_an: true })
    const b = await buchen(s)
    await aus.client.from('buchungsseiten').update({ mails_an: false }).eq('betrieb_id', aus.betriebId)
    expect((await mailsZu(b.id))[0].status).toBe('verfallen')

    const spaet = await buchen(seite)
    const [m] = await mailsZu(spaet.id)
    await sql("update public.mails set verfaellt_am = now() - interval '1 minute' where id = $1", [m.id])
    expect(await naechste()).toBeNull()
    await sql('select intern.automatik_lauf()')
    expect((await mail(m.id)).status).toBe('verfallen')
  })

  it('schreibt keine Absage zu einem Termin, der schon vorbei ist', async () => {
    const b = await buchen(seite, { abStunden: 3 })
    await leeren()
    // Der Termin liegt inzwischen in der Vergangenheit.
    await sql("update public.buchungen set beginn = now() - interval '2 hours', ende = now() - interval '1 hour' where id = $1", [b.id])
    expect((await kett.client.rpc('buchung_absagen', { p_buchung_id: b.id })).error).toBeNull()
    expect((await mailsZu(b.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])
  })
})

describe('Erinnerung', () => {
  it('erinnert einmal, wenn der Termin ins Fenster rückt', async () => {
    const b = await buchen(seite, { abStunden: 4 })
    // Frisch gebucht: Die Bestätigung ist gerade erst hinausgegangen.
    await sql('select intern.termin_erinnerungen_vormerken()')
    expect((await mailsZu(b.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])

    await zurueckdatieren(b.id)
    await sql('select intern.termin_erinnerungen_vormerken()')
    await sql('select intern.automatik_lauf()')
    const mails = await mailsZu(b.id)
    expect(mails.map((m) => m.anlass)).toEqual(['termin_bestaetigung', 'termin_erinnerung'])
    const erinnerung = mails[1]
    expect(erinnerung.betreff).toMatch(/^Erinnerung: Ihr Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr$/)
    expect(erinnerung.text).toContain('wir erinnern Sie an Ihren Termin bei Malermeister Kett & Söhne:')
    expect(erinnerung.text).toContain(`Sie können nicht? Dann sagen Sie bitte über diesen Link ab:\n${APP}/buchung/${b.token}`)
    expect(erinnerung.text).not.toMatch(/Gewinnspiel|boese\.example/)
    // Eine halbe Stunde vor dem Termin ist Schluss.
    expect(erinnerung.verfaellt_am.getTime()).toBe(new Date(b.beginn).getTime() - 30 * 60_000)
  })

  it('erinnert nicht an Termine außerhalb des Fensters, nicht ohne Adresse und nicht, wenn die Erinnerung aus ist', async () => {
    const weit = await buchen(seite, { abStunden: 30 })
    const ohneAdresse = await buchen(seite, { abStunden: 5, email: null })
    const still = await betriebAnlegen()
    await still.client.from('betriebe').update({ email: 'buero@still.example' }).eq('id', still.betriebId)
    const s = await buchungsseiteAnlegen(still, { mails_an: true, erinnerung_stunden: 0 })
    const ohneErinnerung = await buchen(s, { abStunden: 5 })
    for (const b of [weit, ohneAdresse, ohneErinnerung]) await zurueckdatieren(b.id)
    await sql('select intern.termin_erinnerungen_vormerken()')
    expect((await mailsZu(weit.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])
    expect(await mailsZu(ohneAdresse.id)).toEqual([])
    expect((await mailsZu(ohneErinnerung.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])

    // Mit 72 Stunden Vorlauf ist der weite Termin dran. 48 reichen nicht sicher: Der nächste freie Termin
    // nach 30 Stunden liegt je nach Uhrzeit des Laufs knapp dahinter, weil andere Tests davor schon gebucht haben.
    await kett.client.from('buchungsseiten').update({ erinnerung_stunden: 72 }).eq('betrieb_id', kett.betriebId)
    try {
      await sql('select intern.termin_erinnerungen_vormerken()')
      expect((await mailsZu(weit.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung', 'termin_erinnerung'])
    } finally {
      await kett.client.from('buchungsseiten').update({ erinnerung_stunden: 24 }).eq('betrieb_id', kett.betriebId)
    }
  })

  it('erinnert nach dem Verschieben an die neue Zeit', async () => {
    const b = await buchen(seite, { abStunden: 6 })
    await zurueckdatieren(b.id)
    await sql('select intern.termin_erinnerungen_vormerken()')
    const neu = await freierTermin(seite.slug, seite.artId, 9)
    await kett.client
      .from('termine')
      .update({ beginn: neu, ende: new Date(new Date(neu).getTime() + 3_600_000).toISOString() })
      .eq('id', b.termin_id)
    await sql('select intern.termin_erinnerungen_vormerken()')
    const erinnerungen = (await mailsZu(b.id)).filter((m) => m.anlass === 'termin_erinnerung')
    expect(erinnerungen).toHaveLength(2)
    expect(erinnerungen.map((m) => new Date(m.termin_beginn).toISOString()).sort()).toEqual([new Date(b.beginn).toISOString(), new Date(neu).toISOString()].sort())
    // Die alte nennt eine Zeit, die nicht mehr gilt, und bleibt liegen.
    await leeren()
  })
})

describe('Meldung ans Büro', () => {
  let brandt: TestBetrieb
  /** Nur die Meldung ans Büro ist an. */
  let nurBuero: { slug: string; artId: string }

  /** Ein Betrieb, der zahlt und Meldungen bekommt; auf Wunsch auch mit Mails an Kunden. */
  async function betriebMitMeldung(email: string, felder: { mails_an?: boolean } = {}) {
    const betrieb = await betriebAnlegen()
    await betrieb.client.from('betriebe').update({ email }).eq('id', betrieb.betriebId)
    await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [betrieb.betriebId])
    return { betrieb, s: await buchungsseiteAnlegen(betrieb, { buero_mails_an: true, ...felder }) }
  }

  const fuellen = (betriebId: string, anlass: string, an: string | null, zahl: number) =>
    sql(
      `insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an, automatisch, verfaellt_am, status)
       select $1, $2, coalesce($3, 'fuell-' || n || '-' || gen_random_uuid() || '@example.org'), 'Füllmail', 'Text', 'Polier', 'buero@betrieb.example', true, now() + interval '1 hour', 'gesendet'
       from generate_series(1, $4::int) n`,
      [betriebId, anlass, an, zahl],
    )

  const naechste = async () => ((await anon().rpc('mail_lauf_abholen', { p_lauf: await lauf() })).data as Record<string, unknown> | null) ?? null

  // Je Lauf eine eigene Adresse: Die Grenze je Adresse zählt frühere Läufe mit, auch wenn deren Betriebe gelöscht sind.
  const BRANDT = `Info.${eindeutig('B')}@Elektro-Brandt.example`
  const brandtAn = BRANDT.toLowerCase()

  beforeAll(async () => {
    const angelegt = await betriebMitMeldung(BRANDT)
    brandt = angelegt.betrieb
    nurBuero = angelegt.s
  })

  it('meldet die Buchung mit festem Text an die Adresse des Betriebs', async () => {
    const b = await buchen(nurBuero)
    const mails = await mailsZu(b.id)
    expect(mails).toHaveLength(1)
    const [m] = mails
    expect(m).toMatchObject({
      anlass: 'buero_buchung',
      // klein geschrieben, damit die Grenze je Adresse nicht an der Schreibweise hängt
      an: brandtAn,
      status: 'wartet',
      versuche: 0,
      automatisch: true,
      absender_name: 'Polier',
      antwort_an: brandtAn,
      // Die Meldung gehört nicht in den Verlauf der Anfrage.
      anfrage_id: null,
    })
    expect(b.anfrage_id).not.toBeNull()
    expect(new Date(m.termin_beginn).toISOString()).toBe(new Date(b.beginn).toISOString())
    expect(m.verfaellt_am.getTime()).toBeGreaterThan(Date.now())
    expect(m.verfaellt_am.getTime()).toBeLessThanOrEqual(Date.now() + 12 * 3_600_000 + 5_000)

    const [zeit] = await sql<{ tag: string; uhr: string; bis: string; wochentag: number }>(
      `select to_char($1::timestamptz at time zone 'Europe/Berlin', 'DD.MM.YYYY') as tag,
              to_char($1::timestamptz at time zone 'Europe/Berlin', 'HH24:MI') as uhr,
              to_char(($1::timestamptz + interval '1 hour') at time zone 'Europe/Berlin', 'HH24:MI') as bis,
              extract(isodow from $1::timestamptz at time zone 'Europe/Berlin')::int as wochentag`,
      [b.beginn],
    )
    const wochentag = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][zeit.wochentag - 1]
    expect(m.betreff).toBe(`Neuer Online-Termin am ${zeit.tag} um ${zeit.uhr} Uhr`)
    expect(m.text).toBe(
      [
        'Hallo,',
        '',
        'ein Kunde hat online einen Termin gebucht:',
        '',
        'Besichtigung vor Ort',
        `${wochentag}, ${zeit.tag}, ${zeit.uhr} bis ${zeit.bis} Uhr`,
        '',
        'Der Termin steht in der Plantafel. Wer gebucht hat, siehst du in Polier:',
        `${APP}/online-termine`,
        '',
        'Polier schickt dir diese Meldung von selbst. Abschalten kannst du sie bei den Online-Terminen unter Einstellungen.',
      ].join('\n'),
    )
    // Nichts von dem, was der Besucher eingetippt hat, steht in der Mail: auch nicht seine Adresse.
    expect(`${m.betreff}\n${m.text}`).not.toMatch(/Gewinnspiel|Schleichwerbeweg|Spamhausen|boese\.example|example\.org/)
    // Dem Kunden schreibt dieser Betrieb nicht.
    expect(((await anon().rpc('buchung_ansicht', { p_token: b.token })).data as Record<string, unknown>).bestaetigung_per_mail).toBe(false)

    // Auch wer nur eine Telefonnummer angibt, wird gemeldet.
    const nurTelefon = await buchen(nurBuero, { email: null })
    expect((await mailsZu(nurTelefon.id)).map((x) => x.anlass)).toEqual(['buero_buchung'])
  })

  it('meldet nichts ohne Schalter, ohne taugliche Adresse und im Lesemodus', async () => {
    // Der Betrieb aus den Tests oben schreibt nur seinen Kunden.
    const b = await buchen(seite)
    expect((await mailsZu(b.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])

    // Für Antworten reicht diese Adresse, als Empfänger nimmt sie kein Mailserver.
    const schraeg = await betriebMitMeldung('büro@schräg.example', { mails_an: true })
    const c = await buchen(schraeg.s)
    expect((await mailsZu(c.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])

    const abgelaufen = await betriebMitMeldung('buero@abgelaufen.example')
    await sql("update public.abos set status = 'test', test_endet_am = now() + interval '1 hour' where betrieb_id = $1", [abgelaufen.betrieb.betriebId])
    const d = await buchen(abgelaufen.s)
    expect((await mailsZu(d.id)).map((m) => m.anlass)).toEqual(['buero_buchung'])
    // Im Lesemodus meldet Polier auch die Absage nicht mehr.
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [abgelaufen.betrieb.betriebId])
    expect((await anon().rpc('buchung_stornieren', { p_token: d.token })).error).toBeNull()
    expect((await mailsZu(d.id)).map((m) => m.anlass)).toEqual(['buero_buchung'])
  })

  it('lässt nur das Büro schalten und Meldungen nicht von Hand anlegen', async () => {
    const versuch = await monteur.client.from('buchungsseiten').update({ buero_mails_an: true }).eq('betrieb_id', kett.betriebId).select('betrieb_id')
    expect(versuch.data ?? []).toEqual([])
    expect((await sql<{ an: boolean }>('select buero_mails_an as an from public.buchungsseiten where betrieb_id = $1', [kett.betriebId]))[0].an).toBe(false)
    expect(fehlerVon(await brandt.client.rpc('mail_vormerken', { p_an: 'x@example.org', p_betreff: 'Neuer Online-Termin', p_text: 'Text', p_anlass: 'buero_buchung' }))).toMatch(/mails_automatisch_anlass/)
  })

  it('meldet die Absage durch den Kunden, nicht die durch das Büro', async () => {
    const vomKunden = await buchen(nurBuero)
    expect((await anon().rpc('buchung_stornieren', { p_token: vomKunden.token })).error).toBeNull()
    const mails = await mailsZu(vomKunden.id)
    expect(mails.map((m) => m.anlass)).toEqual(['buero_buchung', 'buero_absage'])
    const absage = mails[1]
    expect(absage).toMatchObject({ an: brandtAn, absender_name: 'Polier', automatisch: true, anfrage_id: null })
    expect(absage.betreff).toMatch(/^Online-Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr abgesagt$/)
    expect(absage.text).toContain('ein Kunde hat seinen Online-Termin abgesagt:\n\nBesichtigung vor Ort\n')
    expect(absage.text).toContain(`Der Termin ist aus der Plantafel gelöscht, die Zeit ist wieder frei. Die Buchung findest du in Polier:\n${APP}/online-termine`)
    expect(absage.text).not.toMatch(/Gewinnspiel|boese\.example|example\.org/)

    const perKnopf = await buchen(nurBuero)
    expect((await brandt.client.rpc('buchung_absagen', { p_buchung_id: perKnopf.id })).error).toBeNull()
    const geloescht = await buchen(nurBuero)
    expect((await brandt.client.from('termine').delete().eq('id', geloescht.termin_id).select('id')).data).toHaveLength(1)
    for (const b of [perKnopf, geloescht]) expect((await mailsZu(b.id)).map((m) => m.anlass)).toEqual(['buero_buchung'])
  })

  it('stößt den Versand je Buchung nur einmal an, auch wenn Bestätigung und Meldung entstehen', async () => {
    const beide = await betriebMitMeldung('buero@beide.example', { mails_an: true })
    const [{ vorher }] = await sql<{ vorher: Date }>('select clock_timestamp() as vorher')
    const b = await buchen(beide.s)
    expect((await mailsZu(b.id)).map((m) => m.anlass).sort()).toEqual(['buero_buchung', 'termin_bestaetigung'])
    const [{ laeufe }] = await sql<{ laeufe: number }>('select count(*)::int as laeufe from intern.mail_laeufe where erstellt_am >= $1', [vorher])
    expect(laeufe).toBe(1)
    // Sagt der Kunde ab, gehen wieder zwei Mails hinaus, mit einem Anstoß.
    const [{ dazwischen }] = await sql<{ dazwischen: Date }>('select clock_timestamp() as dazwischen')
    expect((await anon().rpc('buchung_stornieren', { p_token: b.token })).error).toBeNull()
    expect((await mailsZu(b.id)).map((m) => m.anlass).sort()).toEqual(['buero_absage', 'buero_buchung', 'termin_absage', 'termin_bestaetigung'])
    expect((await sql<{ laeufe: number }>('select count(*)::int as laeufe from intern.mail_laeufe where erstellt_am >= $1', [dazwischen]))[0].laeufe).toBe(1)
  })

  it('zählt getrennt von den Mails an Kunden', async () => {
    // Der Inhaber probiert seine Seite mit der eigenen Adresse aus: Bestätigung und Meldung gehen an dieselbe Adresse.
    const eigene = `${eindeutig('inhaber')}@example.org`
    const selbst = await betriebMitMeldung(eigene, { mails_an: true })
    const erste = await buchen(selbst.s, { email: eigene })
    expect((await mailsZu(erste.id)).map((m) => m.anlass).sort()).toEqual(['buero_buchung', 'termin_bestaetigung'])

    // Hat die Adresse als Kunde schon sechs Mails bekommen, kommt die Meldung trotzdem.
    const anderer = await betriebAnlegen()
    await fuellen(anderer.betriebId, 'termin_bestaetigung', eigene, 5)
    const zweite = await buchen(selbst.s, { email: eigene })
    expect((await mailsZu(zweite.id)).map((m) => m.anlass)).toEqual(['buero_buchung'])

    // Umgekehrt: Sind die Meldungen des Betriebs für heute verbraucht, bekommt der Kunde seine Bestätigung weiter.
    await fuellen(selbst.betrieb.betriebId, 'buero_buchung', null, 28)
    const dritte = await buchen(selbst.s)
    expect((await mailsZu(dritte.id)).map((m) => m.anlass)).toEqual(['termin_bestaetigung'])
  })

  it('hat eine Tagesgrenze je Betrieb und eine je Adresse', async () => {
    // Im Test sind es zehn Meldungen am Tag.
    const test = await betriebMitMeldung(`${eindeutig('test')}@example.org`)
    await sql("update public.abos set status = 'test', test_endet_am = now() + interval '5 days' where betrieb_id = $1", [test.betrieb.betriebId])
    await fuellen(test.betrieb.betriebId, 'buero_buchung', null, 9)
    const zehnte = await buchen(test.s)
    expect(await mailsZu(zehnte.id)).toHaveLength(1)
    const elfte = await buchen(test.s)
    expect(await mailsZu(elfte.id)).toEqual([])

    // Eine Adresse bekommt höchstens 30 Meldungen am Tag, gleich von wie vielen Betrieben und in welcher Schreibweise.
    const opfer = `${eindeutig('opfer')}@example.org`
    const fremd = await betriebAnlegen()
    await fuellen(fremd.betriebId, 'buero_buchung', opfer, 29)
    const a = await betriebMitMeldung(opfer.toUpperCase())
    const letzte = await buchen(a.s)
    expect((await mailsZu(letzte.id)).map((m) => m.an)).toEqual([opfer])
    const drueber = await buchen(a.s)
    expect(await mailsZu(drueber.id)).toEqual([])
  })

  describe('beim Abholen', () => {
    beforeEach(leeren)

    it('gibt die Meldung mit Polier als Absender heraus und schreibt nichts in den Verlauf', async () => {
      const b = await buchen(nurBuero)
      const [m] = await mailsZu(b.id)
      const kennung = await lauf()
      expect((await anon().rpc('mail_lauf_abholen', { p_lauf: kennung })).data).toEqual({
        id: m.id,
        versuch: 1,
        an: brandtAn,
        an_name: null,
        betreff: m.betreff,
        text: m.text,
        absender_name: 'Polier',
        antwort_an: brandtAn,
        anhang: null,
      })
      expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: m.id, p_gesendet: true })).error).toBeNull()
      expect(await mail(m.id)).toMatchObject({ status: 'gesendet' })
      expect((await brandt.client.from('aktivitaeten').select('id').eq('anfrage_id', b.anfrage_id!).eq('art', 'email')).data).toEqual([])
      // Im Postausgang des Betriebs steht sie.
      expect((await brandt.client.from('mails').select('anlass, automatisch').eq('id', m.id)).data).toEqual([{ anlass: 'buero_buchung', automatisch: true }])
    })

    it('räumt je Schalter nur die eigenen Mails weg', async () => {
      const beide = await betriebMitMeldung('buero@schalter.example', { mails_an: true })
      const b = await buchen(beide.s)
      const stand = async () => Object.fromEntries((await mailsZu(b.id)).map((m) => [m.anlass, m.status]))
      expect(await stand()).toEqual({ termin_bestaetigung: 'wartet', buero_buchung: 'wartet' })
      await beide.betrieb.client.from('buchungsseiten').update({ buero_mails_an: false }).eq('betrieb_id', beide.betrieb.betriebId)
      expect(await stand()).toEqual({ termin_bestaetigung: 'wartet', buero_buchung: 'verfallen' })

      const c = await buchen(beide.s)
      await beide.betrieb.client.from('buchungsseiten').update({ buero_mails_an: true }).eq('betrieb_id', beide.betrieb.betriebId)
      const d = await buchen(beide.s)
      await beide.betrieb.client.from('buchungsseiten').update({ mails_an: false }).eq('betrieb_id', beide.betrieb.betriebId)
      expect((await mailsZu(c.id)).map((m) => `${m.anlass} ${m.status}`)).toEqual(['termin_bestaetigung verfallen'])
      expect((await mailsZu(d.id)).map((m) => `${m.anlass} ${m.status}`).sort()).toEqual(['buero_buchung wartet', 'termin_bestaetigung verfallen'])
    })

    it('schickt nichts an eine Adresse, die der Betrieb inzwischen geändert hat', async () => {
      const umzug = await betriebMitMeldung('alt@umzug.example')
      const b = await buchen(umzug.s)
      const [m] = await mailsZu(b.id)
      await umzug.betrieb.client.from('betriebe').update({ email: 'neu@umzug.example' }).eq('id', umzug.betrieb.betriebId)
      expect(await naechste()).toBeNull()
      expect((await mail(m.id)).status).toBe('verfallen')
    })

    it('meldet nur die Absage, wenn der Kunde vor dem Versand abgesagt hat', async () => {
      const b = await buchen(nurBuero)
      expect((await anon().rpc('buchung_stornieren', { p_token: b.token })).error).toBeNull()
      const mails = await mailsZu(b.id)
      expect(await naechste()).toMatchObject({ id: mails[1].id })
      expect((await mail(mails[0].id)).status).toBe('verfallen')
      expect(await naechste()).toBeNull()
    })
  })
})
