// Helfer für Integrationstests gegen die lokale Supabase.
// Jeder Test arbeitet mit frisch angelegten Betrieben und echten Anmeldungen,
// damit RLS genau so greift wie in der App.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import type { Database } from '../../src/lib/datenbank.typen'

function envLaden(): Record<string, string> {
  const werte: Record<string, string> = {}
  try {
    for (const zeile of readFileSync(new URL('../../.env', import.meta.url), 'utf8').split('\n')) {
      const treffer = zeile.match(/^([A-Z0-9_]+)=(.*)$/)
      if (treffer) werte[treffer[1]] = treffer[2]
    }
  } catch {
    // ohne .env gelten die Umgebungsvariablen
  }
  return { ...werte, ...(process.env as Record<string, string>) }
}

const env = envLaden()
export const URL_ = env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = env.VITE_SUPABASE_ANON_KEY
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY
const DB_URL = env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

if (!ANON || !SERVICE) {
  throw new Error('VITE_SUPABASE_ANON_KEY und SUPABASE_SERVICE_ROLE_KEY fehlen (.env anlegen, siehe .env.example).')
}

export type Client = SupabaseClient<Database>

const optionen = { auth: { persistSession: false, autoRefreshToken: false } }

export const admin: Client = createClient<Database>(URL_, SERVICE, optionen)
export const anon = (): Client => createClient<Database>(URL_, ANON, optionen)
/** Der öffentliche Schlüssel der lokalen API. */
export const ANON_SCHLUESSEL: string = ANON

let zaehler = 0
export function eindeutig(praefix = 't'): string {
  zaehler += 1
  return `${praefix}-${Date.now().toString(36)}-${zaehler}-${Math.random().toString(36).slice(2, 7)}`
}

export interface TestNutzer {
  client: Client
  userId: string
  email: string
}

/** Legt ein bestätigtes Konto an und meldet es an. */
export async function nutzerAnlegen(email = `${eindeutig('nutzer')}@test.polier.local`): Promise<TestNutzer> {
  const passwort = 'Test-Passwort-123!'
  const { data, error } = await admin.auth.admin.createUser({ email, password: passwort, email_confirm: true })
  if (error) throw error
  const client = anon()
  const anmeldung = await client.auth.signInWithPassword({ email, password: passwort })
  if (anmeldung.error) throw anmeldung.error
  return { client, userId: data.user.id, email }
}

export interface TestBetrieb extends TestNutzer {
  betriebId: string
  mitarbeiterId: string
}

/** Konto plus Betrieb mit vollständigen Stammdaten, so dass Rechnungen festgeschrieben werden können. */
export async function betriebAnlegen(name = `Malermeister ${eindeutig('Betrieb')}`): Promise<TestBetrieb> {
  const nutzer = await nutzerAnlegen()
  const { data: betriebId, error } = await nutzer.client.rpc('betrieb_anlegen', {
    p_name: name,
    p_gewerk: 'maler',
    p_vorname: 'Kai',
    p_nachname: 'Kett',
  })
  if (error) throw error
  const stammdaten = await nutzer.client
    .from('betriebe')
    .update({ strasse: 'Werkstr. 1', plz: '68219', ort: 'Mannheim', steuernummer: '38/123/45678', iban: 'DE02120300000000202051' })
    .eq('id', betriebId!)
  if (stammdaten.error) throw stammdaten.error
  const { data: m, error: mFehler } = await nutzer.client.from('mitarbeiter').select('id').eq('user_id', nutzer.userId).single()
  if (mFehler) throw mFehler
  return { ...nutzer, betriebId: betriebId!, mitarbeiterId: m.id }
}

/** Weiteres Konto im selben Betrieb, verknüpft über die Einladung per E-Mail. */
export async function kollegeAnlegen(betrieb: TestBetrieb, rolle: 'admin' | 'buero' | 'monteur'): Promise<TestBetrieb> {
  const email = `${eindeutig(rolle)}@test.polier.local`
  const einladung = await betrieb.client
    .from('mitarbeiter')
    .insert({ vorname: rolle === 'monteur' ? 'Mo' : 'Bea', nachname: 'Test', rolle, email })
    .select('id')
    .single()
  if (einladung.error) throw einladung.error
  const nutzer = await nutzerAnlegen(email)
  const kontext = await nutzer.client.rpc('mein_kontext')
  if (kontext.error) throw kontext.error
  if (!kontext.data) throw new Error('Einladung wurde nicht verknüpft.')
  return { ...nutzer, betriebId: betrieb.betriebId, mitarbeiterId: einladung.data.id }
}

export async function kundeAnlegen(client: Client, felder: Partial<Database['public']['Tables']['kunden']['Insert']> = {}) {
  const { data, error } = await client
    .from('kunden')
    .insert({ vorname: 'Petra', nachname: 'Wagner', strasse: 'Lindenstr. 4', plz: '68163', ort: 'Mannheim', ...felder })
    .select()
    .single()
  if (error) throw error
  return data
}

/**
 * Derselbe Nutzer, aber jede Anfrage läuft in der genannten Zeitzone. So lässt
 * sich zu jeder Uhrzeit prüfen, dass die Datenbank den Tag in Deutschland nimmt
 * und nicht den der Sitzung.
 */
export async function inZeitzone(nutzer: TestNutzer, zone: string): Promise<Client> {
  const { data } = await nutzer.client.auth.getSession()
  if (!data.session) throw new Error('Der Nutzer ist nicht angemeldet.')
  return createClient<Database>(URL_, ANON, { ...optionen, global: { headers: { Authorization: `Bearer ${data.session.access_token}`, Prefer: `timezone=${zone}` } } })
}

/** Direkter SQL-Zugriff als Datenbank-Eigentümer, für Vorbereitungen, die über die API nicht möglich sind. */
export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, werte: unknown[] = []): Promise<T[]> {
  const verbindung = new pg.Client({ connectionString: DB_URL })
  await verbindung.connect()
  try {
    const ergebnis = await verbindung.query<T>(text, werte)
    return ergebnis.rows
  } finally {
    await verbindung.end()
  }
}

/** Erwartet einen Fehler von der API und gibt dessen Meldung zurück. */
export function fehlerVon(antwort: { error: { message: string } | null }): string {
  if (!antwort.error) throw new Error('Erwarteter Fehler blieb aus.')
  return antwort.error.message
}

type Einstellung = 'app_url' | 'versand_url' | 'versand_schluessel'

/**
 * Setzt Einstellungen der Installation (null entfernt eine) und gibt eine
 * Funktion zurück, die den alten Stand wiederherstellt. Die Einstellungen
 * gelten für die ganze Datenbank: Tests, die sie ändern, laufen nacheinander.
 */
export async function einstellungenSetzen(werte: Partial<Record<Einstellung, string | null>>): Promise<() => Promise<void>> {
  const namen = Object.keys(werte) as Einstellung[]
  const vorher = await sql<{ name: Einstellung; wert: string }>('select name, wert from intern.einstellungen where name = any($1)', [namen])
  const schreiben = async (stand: Partial<Record<Einstellung, string | null>>) => {
    for (const name of namen) {
      const wert = stand[name] ?? null
      if (wert === null) await sql('delete from intern.einstellungen where name = $1', [name])
      else await sql('insert into intern.einstellungen (name, wert) values ($1, $2) on conflict (name) do update set wert = excluded.wert', [name, wert])
    }
  }
  await schreiben(werte)
  return () => schreiben(Object.fromEntries(vorher.map((z) => [z.name, z.wert])))
}

/** Eine eingeschaltete Buchungsseite, rund um die Uhr buchbar, mit einer Terminart von einer Stunde. */
export async function buchungsseiteAnlegen(
  betrieb: TestBetrieb,
  felder: Partial<Database['public']['Tables']['buchungsseiten']['Insert']> = {},
): Promise<{ slug: string; artId: string }> {
  const slug = eindeutig('seite').toLowerCase()
  const zeiten = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((t) => [String(t), [['00:00', '23:59']]]))
  const seite = await betrieb.client.from('buchungsseiten').insert({ slug, zeiten, vorlauf_stunden: 0, horizont_tage: 30, raster_minuten: 60, aktiv: true, ...felder })
  if (seite.error) throw seite.error
  const art = await betrieb.client
    .from('terminarten')
    .insert({ bezeichnung: 'Besichtigung vor Ort', dauer_minuten: 60, puffer_minuten: 0, mitarbeiter_id: betrieb.mitarbeiterId })
    .select('id')
    .single()
  if (art.error) throw art.error
  return { slug, artId: art.data.id }
}

/** Der erste freie Termin der Seite, der frühestens in so vielen Stunden beginnt. */
export async function freierTermin(slug: string, artId: string, abStunden: number): Promise<string> {
  const [tage] = await sql<{ von: string; bis: string }>(
    `select ((now() + make_interval(hours => $1)) at time zone 'Europe/Berlin')::date::text as von,
            ((now() + make_interval(hours => $1)) at time zone 'Europe/Berlin')::date + 3 as bis`,
    [abStunden],
  )
  const { data, error } = await anon().rpc('buchung_zeiten', { p_slug: slug, p_terminart_id: artId, p_von: tage.von, p_bis: tage.bis })
  if (error) throw error
  const grenze = Date.now() + abStunden * 3_600_000
  const frei = (data ?? []).map((z) => z.beginn).find((beginn) => new Date(beginn).getTime() >= grenze)
  if (!frei) throw new Error('Kein freier Termin gefunden.')
  return frei
}
