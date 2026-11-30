import { createClient } from '@supabase/supabase-js'
import type { Database } from './datenbank.typen'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const schluessel = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !schluessel) {
  throw new Error('VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY fehlen. Lege eine .env an (siehe .env.example).')
}

const imBrowser = typeof window !== 'undefined'

// Die Sitzung lebt im Browser. Beim Server-Rendering der öffentlichen Seiten
// gibt es keine Anmeldung, der App-Bereich rendert nur im Browser.
export const supabase = createClient<Database>(url, schluessel, {
  auth: {
    persistSession: imBrowser,
    autoRefreshToken: imBrowser,
    detectSessionInUrl: imBrowser,
  },
})

export type Tabellen = Database['public']['Tables']
export type Zeile<T extends keyof Tabellen> = Tabellen[T]['Row']
export type Neu<T extends keyof Tabellen> = Tabellen[T]['Insert']
export type Aenderung<T extends keyof Tabellen> = Tabellen[T]['Update']
export type Enums = Database['public']['Enums']

/** Wirft den Fehler einer Supabase-Antwort oder gibt die Daten zurück. */
export function daten<T>(antwort: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (antwort.error) throw new Error(fehlertext(antwort.error.message))
  return antwort.data as NonNullable<T>
}

/** Technische Meldungen der Datenbank in Sprache für den Betrieb. */
export function fehlertext(meldung: string): string {
  if (/row-level security/i.test(meldung)) {
    return 'Das ist gerade nicht möglich. Entweder fehlt dir die Berechtigung oder Polier ist im Lesemodus.'
  }
  if (/violates foreign key constraint/i.test(meldung) && /is still referenced|update or delete/i.test(meldung)) {
    return 'Der Datensatz wird noch verwendet und lässt sich deshalb nicht löschen.'
  }
  if (/duplicate key value/i.test(meldung)) {
    return 'Diesen Eintrag gibt es schon.'
  }
  if (/Failed to fetch|NetworkError/i.test(meldung)) {
    return 'Keine Verbindung. Prüfe dein Netz und versuch es noch einmal.'
  }
  return meldung
}
