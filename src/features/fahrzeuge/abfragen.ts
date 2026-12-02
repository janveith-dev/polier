import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Neu, type Zeile } from '#/lib/supabase'

export type Fahrzeug = Zeile<'fahrzeuge'>

export const FAHRZEUG_ARTEN = { fahrzeug: 'Fahrzeug', geraet: 'Gerät' } as const
export const FAHRZEUG_STATUS = {
  verfuegbar: { label: 'Verfügbar', variante: 'erfolg' },
  in_wartung: { label: 'In Wartung', variante: 'hinweis' },
  ausgemustert: { label: 'Ausgemustert', variante: 'neutral' },
} as const

export const fahrzeugeAbfrage = queryOptions({
  queryKey: ['fahrzeuge'],
  queryFn: async () => daten(await supabase.from('fahrzeuge').select('*').order('name')),
})

export function useFahrzeugSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'fahrzeuge'> }) =>
      id
        ? daten(await supabase.from('fahrzeuge').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('fahrzeuge').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fahrzeuge'] }),
  })
}

export function useFahrzeugLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('fahrzeuge').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fahrzeuge'] }),
  })
}
