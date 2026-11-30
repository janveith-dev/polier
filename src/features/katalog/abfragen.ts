import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Neu, type Zeile } from '#/lib/supabase'

export type KatalogPosition = Zeile<'katalog'>

/** Alle aktiven Leistungen und Materialien des Betriebs. */
export const katalogAbfrage = (nurAktive = true) =>
  queryOptions({
    queryKey: ['katalog', { nurAktive }],
    queryFn: async () => {
      const abfrage = supabase.from('katalog').select('*').order('kategorie', { nullsFirst: false }).order('kurztext')
      return daten(await (nurAktive ? abfrage.eq('aktiv', true) : abfrage))
    },
    staleTime: 60_000,
  })

export function useKatalogSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'katalog'> }) =>
      id
        ? daten(await supabase.from('katalog').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('katalog').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

export function useKatalogLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('katalog').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

/** Fügt die Starter-Positionen für ein Gewerk ein (nur sinnvoll bei leerem Katalog). */
export function useStarterKatalogLaden() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ positionen }: { positionen: Neu<'katalog'>[] }) =>
      daten(await supabase.from('katalog').insert(positionen, { defaultToNull: false }).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

/** Marge in Prozent vom Verkaufspreis. null, wenn kein Einkaufspreis hinterlegt ist. */
export function marge(position: Pick<KatalogPosition, 'preis_cents' | 'ek_cents'>): number | null {
  if (position.ek_cents === null || position.preis_cents <= 0) return null
  return ((position.preis_cents - position.ek_cents) / position.preis_cents) * 100
}
