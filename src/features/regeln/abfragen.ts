import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'
import { istRegelArt, type RegelArt, type RegelModus } from './regeln'

export const regelnAbfrage = queryOptions({
  queryKey: ['regeln', 'liste'],
  queryFn: async () => daten(await supabase.from('regeln').select('id, art, modus, tage')),
})

/** Was die Regeln gerade vorschlagen. Die Datenbank rechnet das bei jedem Aufruf neu. */
export const freigabenAbfrage = queryOptions({
  queryKey: ['regeln', 'freigaben'],
  queryFn: async () => daten(await supabase.rpc('freigaben_offen')).flatMap((z) => (istRegelArt(z.art) ? [{ ...z, art: z.art }] : [])),
  staleTime: 30_000,
})

export type Freigabe = Awaited<ReturnType<NonNullable<typeof freigabenAbfrage.queryFn>>>[number]

/** Schaltet eine Regel ein oder aus und setzt ihren Abstand. Je Betrieb gibt es jede Regel einmal. */
export function useRegelSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: { art: RegelArt; modus: RegelModus; tage: number }) =>
      daten(await supabase.from('regeln').upsert({ ...werte, aktualisiert_am: new Date().toISOString() }, { onConflict: 'betrieb_id,art' }).select('id').single()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['regeln'] }),
  })
}

/** Hält fest, was aus einem Vorschlag geworden ist. Er verschwindet damit für alle im Büro. */
export function useFreigabeEntscheiden() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ freigabe, entscheidung }: { freigabe: Pick<Freigabe, 'art' | 'bezug_id' | 'stichtag'>; entscheidung: 'erledigt' | 'verworfen' }) =>
      daten(await supabase.from('regel_entscheidungen').insert({ art: freigabe.art, bezug_id: freigabe.bezug_id, stichtag: freigabe.stichtag, entscheidung }).select('id').single()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['regeln', 'freigaben'] }),
  })
}

/** Nimmt eine Entscheidung zurück: Der Vorschlag liegt wieder vor. */
export function useEntscheidungZurueck() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('regel_entscheidungen').delete().eq('id', id).select('id')),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['regeln', 'freigaben'] }),
  })
}
