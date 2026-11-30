import { queryOptions } from '@tanstack/react-query'
import { daten, supabase, type Zeile } from '#/lib/supabase'

export type Mitarbeiter = Zeile<'mitarbeiter'>

/** Alle Mitarbeiter des Betriebs, Aktive zuerst. */
export const mitarbeiterAbfrage = queryOptions({
  queryKey: ['mitarbeiter'],
  queryFn: async () => daten(await supabase.from('mitarbeiter').select('*').order('aktiv', { ascending: false }).order('vorname')),
  staleTime: 60_000,
})

export function name(m: Pick<Mitarbeiter, 'vorname' | 'nachname'> | null | undefined): string {
  return m ? `${m.vorname} ${m.nachname}`.trim() : '–'
}
