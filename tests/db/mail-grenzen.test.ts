// Tagesgrenzen für Mails. Geprüft wird, dass sie halten, wenn die Mails aus
// dem Postausgang verschwinden: Eine Mail geht mit dem Kunden, der Anfrage,
// dem Auftrag oder der Buchung, an der sie hängt. Gezählt wird deshalb in
// einem eigenen Zählbuch (intern.mail_zaehler).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, buchungsseiteAnlegen, eindeutig, einstellungenSetzen, fehlerVon, freierTermin, kundeAnlegen, sql, type TestBetrieb } from './helfer'

const VOLL = 'Für heute ist die Grenze von 30 Mails erreicht. Morgen geht es weiter.'

let zurueck: () => Promise<void>

const adresse = () => `${eindeutig('kunde')}@example.org`.toLowerCase()
const zahl = async (abfrage: string, werte: unknown[]) => (await sql<{ zahl: number }>(`select count(*)::int as zahl from ${abfrage}`, werte))[0].zahl
const mailsVon = (betriebId: string) => zahl('public.mails where betrieb_id = $1', [betriebId])
const gezaehlt = (betriebId: string, art: string) => zahl('intern.mail_zaehler where betrieb_id = $1 and art = $2', [betriebId, art])
const einenTagSpaeter = (betriebId: string) => sql("update intern.mail_zaehler set erstellt_am = erstellt_am - interval '25 hours' where betrieb_id = $1", [betriebId])
const vormerken = (b: TestBetrieb, felder: Record<string, unknown> = {}) => b.client.rpc('mail_vormerken', { p_an: 'kunde@example.org', p_betreff: 'Ihr Angebot', p_text: 'Guten Tag', ...felder } as never)

/** Mails, wie sie das Büro verschickt, am Kunden. */
const vonHand = (betriebId: string, kundeId: string, an: string, menge: number) =>
  sql(
    `insert into public.mails (betrieb_id, an, betreff, text, absender_name, antwort_an, kunde_id)
     select $1, $3, 'Ihr Angebot', 'Text', 'Betrieb', 'buero@betrieb.example', $2 from generate_series(1, $4::int)`,
    [betriebId, kundeId, an, menge],
  )

/** Mails, wie Polier sie von selbst verschickt. Ohne Adresse bekommt jede ihre eigene. */
const automatisch = (betriebId: string, anlass: string, an: string | null, menge: number, kundeId: string | null = null) =>
  sql(
    `insert into public.mails (betrieb_id, anlass, an, betreff, text, absender_name, antwort_an, automatisch, verfaellt_am, status, kunde_id)
     select $1, $2, coalesce($3, 'fuell-' || n || '-' || gen_random_uuid() || '@example.org'), 'Füllmail', 'Text', 'Betrieb', 'buero@betrieb.example', true, now() + interval '1 hour', 'gesendet', $5
     from generate_series(1, $4::int) n`,
    [betriebId, anlass, an, menge, kundeId],
  )

/** Ein Betrieb mit Adresse für Antworten. Ohne Angabe im Test, sonst mit Abo. */
async function betrieb(abo: 'test' | 'aktiv' = 'test'): Promise<TestBetrieb> {
  const b = await betriebAnlegen()
  await b.client.from('betriebe').update({ email: `${eindeutig('buero')}@betrieb.example`.toLowerCase() }).eq('id', b.betriebId)
  if (abo === 'aktiv') await sql("update public.abos set status = 'aktiv' where betrieb_id = $1", [b.betriebId])
  return b
}

/** Ein Termin der Plantafel in fünf Stunden, mit Erinnerung einen Tag vorher. */
async function termin(b: TestBetrieb, kundeId: string): Promise<string> {
  const beginn = new Date(Date.now() + 5 * 3_600_000)
  const { data, error } = await b.client
    .from('termine')
    .insert({ titel: 'Einsatz', kunde_id: kundeId, beginn: beginn.toISOString(), ende: new Date(beginn.getTime() + 3_600_000).toISOString(), erinnerung_stunden: 24 })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}
const erinnern = () => sql('select intern.plan_erinnerungen_vormerken()')
const erinnerungen = (terminId: string) => zahl('public.mails where termin_id = $1', [terminId])

beforeAll(async () => {
  // Eingerichtet, aber ohne Serverfunktion: Was vorgemerkt ist, bleibt liegen.
  zurueck = await einstellungenSetzen({ app_url: 'https://polier.example', versand_url: 'http://127.0.0.1:9/functions/v1/mail-senden', versand_schluessel: null })
})

afterAll(async () => {
  // Kein Termin dieser Datei soll in einem späteren Lauf noch eine Erinnerung auslösen.
  await sql('update public.termine set erinnerung_stunden = null where erinnerung_stunden is not null')
  await sql("update public.mails set status = 'verfallen' where automatisch and status in ('wartet', 'in_arbeit', 'fehlgeschlagen')")
  await zurueck()
})

describe('Mails von Hand', () => {
  it('haben nach dem Löschen des Kunden nicht wieder Platz', async () => {
    const b = await betrieb()
    const an = adresse()
    const kunde = await kundeAnlegen(b.client, { email: an })
    await vonHand(b.betriebId, kunde.id, an, 29)
    expect((await vormerken(b, { p_an: an, p_kunde_id: kunde.id })).error).toBeNull()
    expect(fehlerVon(await vormerken(b))).toBe(VOLL)

    // Mit dem Kunden gehen seine Mails aus dem Postausgang.
    const { data: geloescht } = await b.client.from('kunden').delete().eq('id', kunde.id).select('id')
    expect(geloescht).toHaveLength(1)
    expect(await mailsVon(b.betriebId)).toBe(0)
    // Gezählt bleiben sie.
    expect(await gezaehlt(b.betriebId, 'hand')).toBe(30)
    expect(fehlerVon(await vormerken(b))).toBe(VOLL)

    // Am nächsten Tag geht es weiter.
    await einenTagSpaeter(b.betriebId)
    expect((await vormerken(b)).error).toBeNull()
    expect(await gezaehlt(b.betriebId, 'hand')).toBe(31)
  })

  it('zählen getrennt von den automatischen Mails', async () => {
    const b = await betrieb()
    await automatisch(b.betriebId, 'termin_bestaetigung', null, 20)
    await automatisch(b.betriebId, 'buero_buchung', null, 10)
    expect(await gezaehlt(b.betriebId, 'kunde')).toBe(20)
    expect(await gezaehlt(b.betriebId, 'buero')).toBe(10)
    expect((await vormerken(b)).error).toBeNull()
    expect(await gezaehlt(b.betriebId, 'hand')).toBe(1)
  })
})

describe('Automatische Mails an Kunden', () => {
  it('halten die Grenze je Adresse, auch wenn der Kunde gelöscht und neu angelegt wird', async () => {
    const b = await betrieb('aktiv')
    const an = adresse()
    const alt = await kundeAnlegen(b.client, { email: an })
    await automatisch(b.betriebId, 'termin_bestaetigung', an, 6, alt.id)
    await sql('delete from public.kunden where id = $1', [alt.id])
    expect(await mailsVon(b.betriebId)).toBe(0)

    // Derselbe Empfänger, neu angelegt und anders geschrieben: Für heute ist Schluss.
    const neu = await kundeAnlegen(b.client, { email: an.toUpperCase() })
    const t = await termin(b, neu.id)
    await erinnern()
    expect(await erinnerungen(t)).toBe(0)

    // Ein anderer Betrieb bekommt für diese Adresse auch keinen Platz.
    const fremd = await betrieb('aktiv')
    const dort = await termin(fremd, (await kundeAnlegen(fremd.client, { email: an })).id)
    await erinnern()
    expect(await erinnerungen(dort)).toBe(0)

    await sql("update intern.mail_zaehler set erstellt_am = now() - interval '25 hours' where an_hash = intern.adresse_hash($1)", [an])
    await erinnern()
    expect(await erinnerungen(t)).toBe(1)
    expect(await erinnerungen(dort)).toBe(1)
  })

  it('halten die Grenze je Betrieb, auch wenn die Mails verschwunden sind', async () => {
    const b = await betrieb()
    const kunde = await kundeAnlegen(b.client, { email: adresse() })
    await automatisch(b.betriebId, 'termin_bestaetigung', null, 20, kunde.id)
    await sql('delete from public.kunden where id = $1', [kunde.id])
    expect(await mailsVon(b.betriebId)).toBe(0)

    const t = await termin(b, (await kundeAnlegen(b.client, { email: adresse() })).id)
    await erinnern()
    expect(await erinnerungen(t)).toBe(0)
    await einenTagSpaeter(b.betriebId)
    await erinnern()
    expect(await erinnerungen(t)).toBe(1)
  })
})

describe('Meldungen ans Büro', () => {
  it('halten die Grenze, auch wenn die Mails verschwunden sind', async () => {
    const b = await betrieb()
    const seite = await buchungsseiteAnlegen(b, { buero_mails_an: true })
    await automatisch(b.betriebId, 'buero_buchung', null, 10)
    await sql('delete from public.mails where betrieb_id = $1', [b.betriebId])

    const buchen = async () => {
      const beginn = await freierTermin(seite.slug, seite.artId, 30)
      const { data: token, error } = await anon().rpc('buchung_anlegen', { p_slug: seite.slug, p_terminart_id: seite.artId, p_beginn: beginn, p_name: 'Jana Roth', p_email: adresse(), p_nachricht: null as never })
      if (error) throw error
      const [{ id }] = await sql<{ id: string }>('select id from public.buchungen where token = $1', [token])
      return id
    }
    const voll = await buchen()
    expect(await zahl('public.mails where buchung_id = $1', [voll])).toBe(0)
    await einenTagSpaeter(b.betriebId)
    const frei = await buchen()
    expect(await zahl("public.mails where buchung_id = $1 and anlass = 'buero_buchung'", [frei])).toBe(1)
  })
})

describe('Zählbuch', () => {
  it('kennt die Adresse nur als Hash und bleibt, wenn der Betrieb geht', async () => {
    const b = await betrieb()
    const an = adresse()
    await automatisch(b.betriebId, 'termin_bestaetigung', an.toUpperCase(), 1)
    const spalten = await sql<{ column_name: string; data_type: string }>(
      "select column_name, data_type from information_schema.columns where table_schema = 'intern' and table_name = 'mail_zaehler' order by ordinal_position",
    )
    expect(spalten.map((s) => `${s.column_name} ${s.data_type}`)).toEqual(['id bigint', 'betrieb_id uuid', 'art text', 'an_hash bytea', 'erstellt_am timestamp with time zone'])
    const [zeile] = await sql<{ hash: string; erwartet: string }>(
      "select encode(z.an_hash, 'hex') as hash, encode(sha256(convert_to($2, 'UTF8')), 'hex') as erwartet from intern.mail_zaehler z where z.betrieb_id = $1",
      [b.betriebId, an],
    )
    expect(zeile.hash).toBe(zeile.erwartet)

    await sql('delete from public.betriebe where id = $1', [b.betriebId])
    expect(await mailsVon(b.betriebId)).toBe(0)
    expect(await gezaehlt(b.betriebId, 'kunde')).toBe(1)
  })

  it('zählt nicht, was schon im Postausgang steht und nicht neu angelegt wird', async () => {
    const b = await betrieb('aktiv')
    const an = adresse()
    const t = await termin(b, (await kundeAnlegen(b.client, { email: an })).id)
    await erinnern()
    await erinnern()
    expect(await erinnerungen(t)).toBe(1)
    expect(await gezaehlt(b.betriebId, 'kunde')).toBe(1)
    // Was aus der Mail wird, ändert die Zählung nicht.
    await sql("update public.mails set status = 'verfallen' where termin_id = $1", [t])
    expect(await gezaehlt(b.betriebId, 'kunde')).toBe(1)
  })

  it('ist über die Schnittstelle nicht erreichbar', async () => {
    const b = await betrieb()
    for (const client of [anon(), b.client]) {
      const { data, error } = await client.schema('intern' as never).from('mail_zaehler' as never).select('*')
      expect(data).toBeNull()
      expect(error).not.toBeNull()
    }
    for (const funktion of ['mails_heute', 'mails_heute_an', 'adresse_hash']) {
      expect((await b.client.rpc(funktion as never, {} as never)).error).not.toBeNull()
    }
  })

  it('wird nach zwei Tagen vom Zeitplan aufgeräumt', async () => {
    const b = await betrieb()
    await sql(
      `insert into intern.mail_zaehler (betrieb_id, art, an_hash, erstellt_am)
       values ($1, 'hand', intern.adresse_hash('a@example.org'), now() - interval '49 hours'),
              ($1, 'hand', intern.adresse_hash('a@example.org'), now() - interval '47 hours')`,
      [b.betriebId],
    )
    await sql('select intern.automatik_lauf()')
    expect(await gezaehlt(b.betriebId, 'hand')).toBe(1)
  })
})
