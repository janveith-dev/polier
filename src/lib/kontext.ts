import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'
import { supabase, type Enums, type Zeile } from './supabase'

export type Rolle = Enums['rolle']
export type Gewerk = Enums['gewerk']

export interface Abo {
  status: Enums['abo_status']
  test_endet_am: string
  intervall: 'monat' | 'jahr' | null
  plaetze: number
  periode_endet_am: string | null
  schreibbar: boolean
}

export interface Kontext {
  mitarbeiter: Zeile<'mitarbeiter'>
  betrieb: Zeile<'betriebe'>
  abo: Abo
}

/** Mitarbeiter, Betrieb und Abo des angemeldeten Nutzers. null, solange es keinen Betrieb gibt. */
export const kontextAbfrage = queryOptions({
  queryKey: ['kontext'],
  queryFn: async (): Promise<Kontext | null> => {
    const { data, error } = await supabase.rpc('mein_kontext')
    if (error) throw new Error(error.message)
    return (data as unknown as Kontext | null) ?? null
  },
  staleTime: 60_000,
})

/** Im App-Bereich ist der Kontext immer da (die Route _app stellt das sicher). */
export function useKontext(): Kontext {
  const { data } = useSuspenseQuery(kontextAbfrage)
  if (!data) throw new Error('Kein Betrieb zugeordnet.')
  return data
}

export function istBuero(rolle: Rolle): boolean {
  return rolle === 'admin' || rolle === 'buero'
}

/** beforeLoad für Routen, die Monteure nicht sehen. Die Daten schützt RLS, das hier ist nur Wegweisung. */
export function nurBuero({ context }: { context: { kontext?: Kontext } }): void {
  if (context.kontext && !istBuero(context.kontext.mitarbeiter.rolle)) {
    throw redirect({ to: '/meine-woche' })
  }
}

export function nurAdmin({ context }: { context: { kontext?: Kontext } }): void {
  const rolle = context.kontext?.mitarbeiter.rolle
  if (rolle && rolle !== 'admin') {
    throw redirect({ to: rolle === 'monteur' ? '/meine-woche' : '/dashboard' })
  }
}

export const ROLLEN_NAMEN: Record<Rolle, string> = {
  admin: 'Inhaber',
  buero: 'Büro',
  monteur: 'Monteur',
}

export const GEWERKE: Record<Gewerk, { name: string; spruch: string }> = {
  maler: { name: 'Maler', spruch: 'Zweimal messen, einmal streichen.' },
  shk: { name: 'SHK', spruch: 'Dicht ist dicht.' },
  elektro: { name: 'Elektro', spruch: 'Erst prüfen, dann anfassen.' },
  trockenbau: { name: 'Trockenbau', spruch: 'Gerade Wand, ruhiger Kunde.' },
}

export const TRIAL_TAGE = 30

/** Verbleibende Testtage, aufgerundet. 0, wenn der Test vorbei ist. */
export function testtageUebrig(abo: Abo, jetzt: Date = new Date()): number {
  if (abo.status !== 'test') return 0
  const ms = new Date(abo.test_endet_am).getTime() - jetzt.getTime()
  return Math.max(0, Math.ceil(ms / 86_400_000))
}
