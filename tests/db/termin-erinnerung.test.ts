// Erinnerung an Kunden für Termine aus der Plantafel. Geprüft wird, wann
// Polier eine Erinnerung vormerkt, an wen sie geht, was in ihr steht und dass
// nichts hinausgeht, was nicht mehr stimmt. Der Versand selbst steht in
// tests/funktionen.
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, buchungsseiteAnlegen, eindeutig, einstellungenSetzen, fehlerVon, freierTermin, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

const APP = 'https://polier.example'
const ANLASS = 'termin_plan_erinnerung'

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
  auftrag_id: string | null
  anfrage_id: string | null
  termin_id: string | null
  verfaellt_am: Date
  termin_beginn: Date
}

let kett: TestBetrieb
let monteur: TestBetrieb
let zurueck: () => Promise<void>

const adresse = () => `${eindeutig('kunde')}@example.org`.toLowerCase()
const mailsZu = (terminId: string) => sql<Mail>('select * from public.mails where termin_id = $1 order by erstellt_am', [terminId])
const mailsAn = (an: string) => sql<Mail>('select * from public.mails where an = $1 order by erstellt_am', [an])
const vormerken = () => sql('select intern.plan_erinnerungen_vormerken()')
/**
 * Was noch wartet, ist nach diesem Aufruf vom Tisch, und kein älterer Termin will mehr eine Erinnerung.
 * So holt ein Lauf nur ab, was der Test gerade angelegt hat: Eine verfallene Erinnerung sperrt keine neue.
 */
async function leeren() {
  await sql('update public.termine set erinnerung_stunden = null where erinnerung_stunden is not null')
  await sql("update public.mails set status = 'verfallen' where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen')")
}
const inStunden = (stunden: number) => new Date(Date.now() + stunden * 3_600_000)

/** Eine Uhrzeit in Deutschland, so viele Tage nach heute. Ohne Angabe Mitternacht. */
async function tag(inTagen: number, uhrzeit = '00:00'): Promise<Date> {
  const [zeile] = await sql<{ zeit: Date }>("select (((now() at time zone 'Europe/Berlin')::date + $1::int + $2::time) at time zone 'Europe/Berlin') as zeit", [inTagen, uhrzeit])
  return zeile.zeit
}

async function lauf(): Promise<string> {
  const kennung = randomBytes(32).toString('hex')
  await sql("insert into intern.mail_laeufe (kennung, gueltig_bis) values (sha256(convert_to($1, 'UTF8')), now() + interval '3 minutes')", [kennung])
  return kennung
}
const naechste = async (kennung?: string) => ((await anon().rpc('mail_lauf_abholen', { p_lauf: kennung ?? (await lauf()) })).data as Record<string, unknown> | null) ?? null

type TerminFelder = Record<string, unknown>

/** Ein Termin der Plantafel, eine Stunde lang, mit Erinnerung einen Tag vorher. */
async function termin(betrieb: TestBetrieb, felder: TerminFelder = {}): Promise<{ id: string; beginn: string }> {
  const beginn = (felder.beginn as Date | undefined) ?? inStunden(5)
  const werte = {
    titel: 'Wagner, Vorsicht: zahlt schleppend',
    notiz: 'Schlüssel liegt unter der Matte',
    ort: 'Hinterhof, zweite Tür',
    erinnerung_stunden: 24,
    ...felder,
    beginn: beginn.toISOString(),
    ende: ((felder.ende as Date | undefined) ?? new Date(beginn.getTime() + 3_600_000)).toISOString(),
  }
  const { data, error } = await betrieb.client.from('termine').insert(werte as never).select('id, beginn').single()
  if (error) throw error
  return data
}

async function kunde(betrieb: TestBetrieb, email: string | null = adresse()) {
  return kundeAnlegen(betrieb.client, { email })
}

/** Ein Betrieb mit Adresse für Antworten, der Mails verschicken kann. */
async function betrieb(abo: 'aktiv' | 'test' = 'aktiv'): Promise<TestBetrieb> {
  const b = await betriebAnlegen()
  await b.client.from('betriebe').update({ email: 'buero@betrieb.example' }).eq('id', b.betriebId)
  if (abo === 'aktiv') await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [b.betriebId])
  return b
}

beforeAll(async () => {
  // Eingerichtet, aber ohne Serverfunktion: Die Adresse führt ins Leere, was vorgemerkt ist, bleibt liegen.
  zurueck = await einstellungenSetzen({ app_url: APP, versand_url: 'http://127.0.0.1:9/functions/v1/mail-senden', versand_schluessel: null })
  kett = await betriebAnlegen('Malermeister Kett & Söhne')
  monteur = await kollegeAnlegen(kett, 'monteur')
  await kett.client.from('betriebe').update({ email: 'buero@malermeister-kett.example', telefon: '0621 4407710' }).eq('id', kett.betriebId)
  await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [kett.betriebId])
  await leeren()
})

afterAll(async () => {
  await leeren()
  await zurueck()
})

describe('Erinnerung', () => {
  it('legt für einen Termin im Fenster eine Mail mit festem Text in den Postausgang', async () => {
    // Jeder Lauf mit eigener Adresse, sonst zählt die Grenze je Empfänger frühere Läufe mit.
    const gross = `Petra.Wagner.${eindeutig('K')}@Example.org`
    const k = await kunde(kett, gross)
    const t = await termin(kett, { kunde_id: k.id })
    await vormerken()
    const mails = await mailsZu(t.id)
    expect(mails).toHaveLength(1)
    const [m] = mails
    expect(m).toMatchObject({
      anlass: ANLASS,
      // klein geschrieben, damit die Grenze je Adresse nicht an der Schreibweise hängt
      an: gross.toLowerCase(),
      status: 'wartet',
      automatisch: true,
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: 'buero@malermeister-kett.example',
      kunde_id: k.id,
      auftrag_id: null,
      anfrage_id: null,
    })
    expect(m.betreff).toMatch(/^Erinnerung: Ihr Termin am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr$/)
    expect(m.text).toMatch(
      /^Guten Tag,\n\nwir erinnern Sie an Ihren Termin mit Malermeister Kett & Söhne:\n\n(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d\d\.\d\d\.\d{4}, \d\d:\d\d bis \d\d:\d\d Uhr\n\nPasst der Termin nicht\? Antworten Sie einfach auf diese E-Mail oder rufen Sie an: 0621 4407710\.\n\nFreundliche Grüße\nMalermeister Kett & Söhne$/,
    )
    // Was das Büro für sich an den Termin schreibt, steht nicht in der Mail.
    expect(m.text).not.toMatch(/Wagner|schleppend|Schlüssel|Hinterhof/)
    expect(new Date(m.termin_beginn).toISOString()).toBe(new Date(t.beginn).toISOString())
    // Eine halbe Stunde vor dem Termin ist Schluss.
    expect(m.verfaellt_am.getTime()).toBe(new Date(t.beginn).getTime() - 30 * 60_000)

    // Ein zweiter Lauf des Zeitplans legt keine zweite an.
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
    // Von Hand lässt sich so eine Mail nicht anlegen.
    expect(fehlerVon(await kett.client.rpc('mail_vormerken', { p_an: 'x@example.org', p_betreff: 'Erinnerung', p_text: 'Text', p_anlass: ANLASS }))).toBe('Terminmails verschickt Polier von selbst.')
  })

  it('nennt Besichtigung und Wartung beim Namen', async () => {
    const k = await kunde(kett)
    const besichtigung = await termin(kett, { kunde_id: k.id, art: 'besichtigung' })
    const wartung = await termin(kett, { kunde_id: (await kunde(kett)).id, art: 'wartung', beginn: inStunden(6) })
    await vormerken()
    expect((await mailsZu(besichtigung.id))[0].text).toMatch(/Söhne:\n\nBesichtigung\n(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), /)
    expect((await mailsZu(wartung.id))[0].text).toMatch(/Söhne:\n\nWartung\n(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), /)
  })

  it('schreibt ganztägige und mehrtägige Termine ohne Uhrzeit und rechnet von 8 Uhr an', async () => {
    const morgen = await tag(1)
    const endeMorgen = new Date((await tag(2)).getTime() - 1)
    const endeInDrei = new Date((await tag(4)).getTime() - 1)
    const einTag = await termin(kett, { kunde_id: (await kunde(kett)).id, ganztaegig: true, beginn: morgen, ende: endeMorgen, erinnerung_stunden: 48 })
    const mehrere = await termin(kett, { kunde_id: (await kunde(kett)).id, ganztaegig: true, beginn: morgen, ende: endeInDrei, erinnerung_stunden: 48 })
    // In drei Tagen, einen Tag vorher: noch nicht dran.
    const spaeter = await termin(kett, { kunde_id: (await kunde(kett)).id, ganztaegig: true, beginn: await tag(3), ende: endeInDrei, erinnerung_stunden: 24 })
    await vormerken()

    const [m] = await mailsZu(einTag.id)
    expect(m.betreff).toMatch(/^Erinnerung: Ihr Termin am \d\d\.\d\d\.\d{4}$/)
    expect(m.text).toMatch(/Söhne:\n\n(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag), \d\d\.\d\d\.\d{4}\n\nPasst der Termin nicht\?/)
    // 8 Uhr am Tag des Termins, abzüglich der halben Stunde.
    expect(m.verfaellt_am.getTime()).toBe((await tag(1, '07:30')).getTime())

    const [n] = await mailsZu(mehrere.id)
    expect(n.text).toMatch(/Söhne:\n\n\w+, \d\d\.\d\d\.\d{4} bis \w+, \d\d\.\d\d\.\d{4}\n\nPasst/)
    expect(await mailsZu(spaeter.id)).toEqual([])
  })

  it('schreibt Termine über mehrere Tage mit Uhrzeit aus', async () => {
    const beginn = inStunden(5)
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id, beginn, ende: new Date(beginn.getTime() + 50 * 3_600_000) })
    const punkt = await termin(kett, { kunde_id: (await kunde(kett)).id, beginn, ende: beginn })
    await vormerken()
    expect((await mailsZu(t.id))[0].text).toMatch(/Söhne:\n\n\w+, \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr bis \w+, \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\n\nPasst/)
    expect((await mailsZu(punkt.id))[0].text).toMatch(/Söhne:\n\n\w+, \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\n\nPasst/)
  })

  it('nimmt die Adresse vom Auftrag, sonst vom Termin, sonst von der Anfrage', async () => {
    const auftraggeber = await kunde(kett)
    const anderer = await kunde(kett)
    const auftrag = await kett.client.from('auftraege').insert({ kunde_id: auftraggeber.id, titel: 'Praxis streichen' }).select('id').single()
    const mitAuftrag = await termin(kett, { auftrag_id: auftrag.data!.id, kunde_id: anderer.id })

    const kontakt = adresse()
    const anfrage = await kett.client.from('anfragen').insert({ titel: 'Zaun lasieren', kontakt_name: 'Frau Scholz', kontakt_email: kontakt }).select('id').single()
    const mitAnfrage = await termin(kett, { anfrage_id: anfrage.data!.id, art: 'besichtigung' })

    // Hat die Anfrage einen Kunden mit Adresse, gilt dessen Adresse.
    const interessent = await kunde(kett)
    const zugeordnet = await kett.client.from('anfragen').insert({ titel: 'Flur tapezieren', kunde_id: interessent.id, kontakt_email: adresse() }).select('id').single()
    const mitKunde = await termin(kett, { anfrage_id: zugeordnet.data!.id })

    await vormerken()
    expect(await mailsZu(mitAuftrag.id)).toMatchObject([{ an: auftraggeber.email, kunde_id: auftraggeber.id, auftrag_id: auftrag.data!.id }])
    expect(await mailsZu(mitAnfrage.id)).toMatchObject([{ an: kontakt, kunde_id: null, anfrage_id: anfrage.data!.id }])
    expect(await mailsZu(mitKunde.id)).toMatchObject([{ an: interessent.email, kunde_id: interessent.id, anfrage_id: zugeordnet.data!.id }])
  })

  it('erinnert nicht ohne Eintrag, nicht ohne taugliche Adresse und nicht außerhalb des Fensters', async () => {
    const k = await kunde(kett)
    const ohneEintrag = await termin(kett, { kunde_id: k.id, erinnerung_stunden: null })
    const ohneKunde = await termin(kett)
    const ohneAdresse = await termin(kett, { kunde_id: (await kunde(kett, null)).id })
    const schraeg = await termin(kett, { kunde_id: (await kunde(kett, 'kein at zeichen')).id })
    const zuFrueh = await termin(kett, { kunde_id: (await kunde(kett)).id, beginn: inStunden(30) })
    const zuSpaet = await termin(kett, { kunde_id: (await kunde(kett)).id, beginn: new Date(Date.now() + 45 * 60_000) })
    const vorbei = await termin(kett, { kunde_id: (await kunde(kett)).id, beginn: inStunden(-2) })
    await vormerken()
    for (const t of [ohneEintrag, ohneKunde, ohneAdresse, schraeg, zuFrueh, zuSpaet, vorbei]) expect(await mailsZu(t.id)).toEqual([])

    // Mit zwei Tagen Vorlauf ist der frühe Termin dran.
    await kett.client.from('termine').update({ erinnerung_stunden: 48 }).eq('id', zuFrueh.id)
    await vormerken()
    expect(await mailsZu(zuFrueh.id)).toHaveLength(1)
  })

  it('kennt nur feste Zeiten und keine Erinnerung an Urlaub oder Krankheit', async () => {
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id })
    expect(fehlerVon(await kett.client.from('termine').update({ erinnerung_stunden: 5 }).eq('id', t.id))).toMatch(/termine_erinnerung_stunden/)
    for (const art of ['urlaub', 'krankheit', 'abwesenheit'] as const) {
      expect(fehlerVon(await kett.client.from('termine').update({ art }).eq('id', t.id))).toMatch(/termine_erinnerung_art/)
    }
    expect((await kett.client.from('termine').update({ art: 'urlaub', erinnerung_stunden: null }).eq('id', t.id)).error).toBeNull()
  })

  it('lässt nur das Büro einschalten', async () => {
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id, erinnerung_stunden: null })
    const versuch = await monteur.client.from('termine').update({ erinnerung_stunden: 24 }).eq('id', t.id).select('id')
    expect(versuch.data ?? []).toEqual([])
    await vormerken()
    expect(await mailsZu(t.id)).toEqual([])
  })

  it('überlässt online gebuchte Termine der Erinnerung der Buchungsseite', async () => {
    const b = await betrieb()
    const seite = await buchungsseiteAnlegen(b, { mails_an: false })
    const beginn = await freierTermin(seite.slug, seite.artId, 5)
    const gast = adresse()
    const { error } = await anon().rpc('buchung_anlegen', { p_slug: seite.slug, p_terminart_id: seite.artId, p_beginn: beginn, p_name: 'Frau Roth', p_email: gast })
    expect(error).toBeNull()
    const [buchung] = await sql<{ termin_id: string }>('select termin_id from public.buchungen where email = $1', [gast])
    // Selbst wenn am Termin eine Erinnerung steht und er einen Kunden mit Adresse hat.
    await b.client.from('termine').update({ erinnerung_stunden: 24, kunde_id: (await kunde(b)).id }).eq('id', buchung.termin_id)
    await vormerken()
    expect(await mailsZu(buchung.termin_id)).toEqual([])
  })
})

describe('Voraussetzungen', () => {
  it('verschickt nichts, solange die Installation nicht eingerichtet ist', async () => {
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id })
    const wieder = await einstellungenSetzen({ versand_url: null })
    try {
      await vormerken()
      expect(await mailsZu(t.id)).toEqual([])
    } finally {
      await wieder()
    }
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
  })

  it('verschickt nichts ohne Adresse für Antworten und nichts im Lesemodus', async () => {
    const ohne = await betriebAnlegen()
    await ohne.client.from('betriebe').update({ email: null }).eq('id', ohne.betriebId)
    const stumm = await termin(ohne, { kunde_id: (await kunde(ohne)).id })
    const abgelaufen = await betrieb('test')
    const lesend = await termin(abgelaufen, { kunde_id: (await kunde(abgelaufen)).id })
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [abgelaufen.betriebId])
    await vormerken()
    expect(await mailsZu(stumm.id)).toEqual([])
    expect(await mailsZu(lesend.id)).toEqual([])
  })

  it('braucht die Schalter der Buchungsseite nicht', async () => {
    // Kett hat keine Buchungsseite; ein Betrieb mit ausgeschalteten Terminmails erinnert trotzdem.
    const b = await betrieb()
    await buchungsseiteAnlegen(b, { mails_an: false })
    const t = await termin(b, { kunde_id: (await kunde(b)).id })
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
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

  it('schreibt niemandem mehr als sechsmal am Tag, die Mails zu Online-Terminen eingerechnet', async () => {
    const an = adresse()
    const fremd = await betrieb()
    await fuellen(fremd.betriebId, an, 6)
    const t = await termin(kett, { kunde_id: (await kunde(kett, an)).id })
    await vormerken()
    expect(await mailsZu(t.id)).toEqual([])
    // Am nächsten Tag ist wieder Platz.
    await sql("update intern.mail_zaehler set erstellt_am = now() - interval '25 hours' where an_hash = intern.adresse_hash($1)", [an])
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
  })

  it('teilt die Tagesgrenze des Betriebs mit den Mails zu Online-Terminen', async () => {
    const b = await betrieb('test')
    await fuellen(b.betriebId, null, 19)
    const erster = await termin(b, { kunde_id: (await kunde(b)).id })
    const zweiter = await termin(b, { kunde_id: (await kunde(b)).id, beginn: inStunden(6) })
    await vormerken()
    expect(await mailsZu(erster.id)).toHaveLength(1)
    expect(await mailsZu(zweiter.id)).toEqual([])
  })

  it('lässt einen Betrieb an seiner Grenze die anderen nicht aufhalten', async () => {
    const voll = await betrieb('test')
    const marke = eindeutig('masse').toLowerCase()
    // 230 Termine mit Erinnerung, alle früher als der Termin des anderen Betriebs.
    await sql(
      `with k as (
         insert into public.kunden (betrieb_id, nachname, email)
         select $1, 'Kunde ' || n, $2 || '-' || n || '@example.org' from generate_series(1, 230) n
         returning id)
       insert into public.termine (betrieb_id, titel, kunde_id, beginn, ende, erinnerung_stunden)
       select $1, 'Termin', k.id, now() + interval '3 hours', now() + interval '4 hours', 24 from k`,
      [voll.betriebId, marke],
    )
    const anderer = await betrieb()
    const t = await termin(anderer, { kunde_id: (await kunde(anderer)).id, beginn: inStunden(8) })
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
    const zaehlen = async () => Number((await sql<{ zahl: string }>("select count(*) as zahl from public.mails where betrieb_id = $1 and anlass = 'termin_plan_erinnerung'", [voll.betriebId]))[0].zahl)
    // Im Test sind es 20 am Tag, mehr werden es auch beim nächsten Lauf nicht.
    expect(await zaehlen()).toBe(20)
    await vormerken()
    expect(await zaehlen()).toBe(20)
    await sql("update public.mails set status = 'verfallen' where betrieb_id = $1", [voll.betriebId])
  })
})

describe('Beim Abholen', () => {
  beforeEach(leeren)

  it('gibt die Erinnerung heraus und schreibt sie in den Verlauf des Kunden', async () => {
    const k = await kunde(kett)
    const t = await termin(kett, { kunde_id: k.id })
    await vormerken()
    const [m] = await mailsZu(t.id)
    const kennung = await lauf()
    expect(await naechste(kennung)).toEqual({
      id: m.id,
      versuch: 1,
      an: k.email,
      an_name: null,
      betreff: m.betreff,
      text: m.text,
      absender_name: 'Malermeister Kett & Söhne',
      antwort_an: 'buero@malermeister-kett.example',
      anhang: null,
    })
    expect((await anon().rpc('mail_lauf_ergebnis', { p_lauf: kennung, p_mail_id: m.id, p_gesendet: true })).error).toBeNull()
    expect((await mailsZu(t.id))[0].status).toBe('gesendet')
    const { data: verlauf } = await kett.client.from('aktivitaeten').select('text, erstellt_von').eq('kunde_id', k.id).eq('art', 'email')
    expect(verlauf).toHaveLength(1)
    expect(verlauf![0].text.startsWith(`Automatisch an ${k.email} · Erinnerung: Ihr Termin am`)).toBe(true)
    // Das Büro sieht sie im Postausgang, verschicken kann es sie nicht.
    expect((await kett.client.from('mails').select('anlass, automatisch').eq('id', m.id)).data).toEqual([{ anlass: ANLASS, automatisch: true }])
    expect((await monteur.client.from('mails').select('id').eq('id', m.id)).data).toEqual([])
    expect(fehlerVon(await kett.client.rpc('mail_abholen', { p_mail_id: m.id }))).toBe('Diese Mail verschickt Polier von selbst.')
  })

  it('schickt nichts zu einem gelöschten Termin und lässt die Mail im Postausgang stehen', async () => {
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id })
    await vormerken()
    const [m] = await mailsZu(t.id)
    expect((await kett.client.from('termine').delete().eq('id', t.id)).error).toBeNull()
    expect(await naechste()).toBeNull()
    const [danach] = await sql<Mail>('select * from public.mails where id = $1', [m.id])
    expect(danach).toMatchObject({ status: 'verfallen', termin_id: null })
    expect(new Date(danach.termin_beginn).toISOString()).toBe(new Date(t.beginn).toISOString())
  })

  it('schickt nach dem Verschieben nur die Erinnerung an die neue Zeit', async () => {
    const t = await termin(kett, { kunde_id: (await kunde(kett)).id })
    await vormerken()
    const neu = inStunden(7)
    await kett.client
      .from('termine')
      .update({ beginn: neu.toISOString(), ende: new Date(neu.getTime() + 3_600_000).toISOString() })
      .eq('id', t.id)
    await vormerken()
    const mails = await mailsZu(t.id)
    expect(mails).toHaveLength(2)
    const abgeholt = await naechste()
    expect(abgeholt?.id).toBe(mails.find((m) => new Date(m.termin_beginn).getTime() === neu.getTime())?.id)
    expect((await mailsZu(t.id)).map((m) => m.status).sort()).toEqual(['in_arbeit', 'verfallen'])
  })

  it('schickt nichts, wenn die Erinnerung ausgeschaltet oder die Adresse geändert wurde', async () => {
    const aus = await termin(kett, { kunde_id: (await kunde(kett)).id })
    const k = await kunde(kett)
    const umgezogen = await termin(kett, { kunde_id: k.id, beginn: inStunden(6) })
    await vormerken()
    await kett.client.from('termine').update({ erinnerung_stunden: null }).eq('id', aus.id)
    const neu = adresse()
    await kett.client.from('kunden').update({ email: neu }).eq('id', k.id)
    expect(await naechste()).toBeNull()
    expect((await mailsZu(aus.id)).map((m) => m.status)).toEqual(['verfallen'])
    expect((await mailsZu(umgezogen.id)).map((m) => m.status)).toEqual(['verfallen'])
    // Eine verfallene Erinnerung sperrt keine neue: An die neue Adresse geht eine, an den ausgeschalteten Termin keine.
    await vormerken()
    expect((await mailsZu(aus.id)).map((m) => m.status)).toEqual(['verfallen'])
    expect((await mailsZu(umgezogen.id)).map((m) => [m.an, m.status])).toEqual([
      [k.email, 'verfallen'],
      [neu, 'wartet'],
    ])
    expect((await naechste())?.an).toBe(neu)
  })

  it('merkt neu vor, wenn die Erinnerung wieder eingeschaltet wird, und nie zwei zugleich', async () => {
    const k = await kunde(kett)
    const t = await termin(kett, { kunde_id: k.id })
    await vormerken()
    // Aus und gleich wieder an: Die wartende Mail bleibt die eine.
    await kett.client.from('termine').update({ erinnerung_stunden: null }).eq('id', t.id)
    await kett.client.from('termine').update({ erinnerung_stunden: 48 }).eq('id', t.id)
    await vormerken()
    expect((await mailsZu(t.id)).map((m) => m.status)).toEqual(['wartet'])
    // Aus, verfallen, wieder an: Jetzt gibt es eine neue.
    await kett.client.from('termine').update({ erinnerung_stunden: null }).eq('id', t.id)
    expect(await naechste()).toBeNull()
    await kett.client.from('termine').update({ erinnerung_stunden: 24 }).eq('id', t.id)
    await vormerken()
    await vormerken()
    expect((await mailsZu(t.id)).map((m) => m.status)).toEqual(['verfallen', 'wartet'])
    // Verschickt ist verschickt: Danach kommt für diese Zeit keine weitere.
    expect((await naechste())?.an).toBe(k.email)
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(2)
  })

  it('schickt nichts im Lesemodus', async () => {
    const b = await betrieb('test')
    const t = await termin(b, { kunde_id: (await kunde(b)).id })
    await vormerken()
    expect(await mailsZu(t.id)).toHaveLength(1)
    await sql("update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1", [b.betriebId])
    expect(await naechste()).toBeNull()
    expect((await mailsZu(t.id)).map((m) => m.status)).toEqual(['verfallen'])
  })

  it('bleibt stehen, wenn die Mails der Buchungsseite ausgeschaltet werden', async () => {
    const b = await betrieb()
    await buchungsseiteAnlegen(b, { mails_an: true, buero_mails_an: true })
    const k = await kunde(b)
    const t = await termin(b, { kunde_id: k.id })
    await vormerken()
    await b.client.from('buchungsseiten').update({ mails_an: false, buero_mails_an: false }).eq('betrieb_id', b.betriebId)
    expect((await mailsZu(t.id)).map((m) => m.status)).toEqual(['wartet'])
    expect((await naechste())?.an).toBe(k.email)
    expect(await mailsAn(k.email!)).toHaveLength(1)
  })
})
