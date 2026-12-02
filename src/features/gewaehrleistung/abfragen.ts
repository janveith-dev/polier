import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { Database } from '#/lib/datenbank.typen'
import { daten, supabase, type Neu, type Zeile } from '#/lib/supabase'

export type Gewaehrleistung = Zeile<'gewaehrleistungen'>

/** Beide Quellen (Aufträge mit Abnahme und manuelle Einträge) nach Fristende. */
export const gewaehrleistungUebersichtAbfrage = queryOptions({
  queryKey: ['gewaehrleistung', 'uebersicht'],
  queryFn: async () => daten(await supabase.from('gewaehrleistung_uebersicht').select('*').order('frist_bis')),
})
export type UebersichtZeile = Database['public']['Views']['gewaehrleistung_uebersicht']['Row']

function useInvalidieren() {
  const queryClient = useQueryClient()
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ['gewaehrleistung'] }), queryClient.invalidateQueries({ queryKey: ['objekte', 'bezuege'] })])
}

export function useGewaehrleistungSpeichern() {
  const invalidieren = useInvalidieren()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'gewaehrleistungen'> }) =>
      id
        ? daten(await supabase.from('gewaehrleistungen').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('gewaehrleistungen').insert(werte).select().single()),
    onSuccess: invalidieren,
  })
}

export function useGewaehrleistungLoeschen() {
  const invalidieren = useInvalidieren()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('gewaehrleistungen').delete().eq('id', id).select('id')),
    onSuccess: invalidieren,
  })
}
