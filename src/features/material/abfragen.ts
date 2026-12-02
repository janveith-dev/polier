import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'

/** Katalogartikel mit Lagerbestand, ohne Preise. Für alle Rollen. */
export const katalogNamenAbfrage = queryOptions({
  queryKey: ['katalog-namen'],
  queryFn: async () => daten(await supabase.rpc('katalog_namen')),
  staleTime: 30_000,
})

export type KatalogName = Awaited<ReturnType<NonNullable<typeof katalogNamenAbfrage.queryFn>>>[number]

/** Was auf dem Auftrag verbraucht wurde. */
export const materialBuchungenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['material', auftragId],
    queryFn: async () =>
      daten(
        await supabase
          .from('material_buchungen')
          .select('*, mitarbeiter(vorname, nachname)')
          .eq('auftrag_id', auftragId)
          .order('datum', { ascending: false })
          .order('erstellt_am', { ascending: false }),
      ),
  })

export type MaterialBuchung = Awaited<ReturnType<NonNullable<ReturnType<typeof materialBuchungenAbfrage>['queryFn']>>>[number]

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['material'] })
    void queryClient.invalidateQueries({ queryKey: ['lager'] })
    void queryClient.invalidateQueries({ queryKey: ['katalog-namen'] })
    void queryClient.invalidateQueries({ queryKey: ['nachkalkulation'] })
    void queryClient.invalidateQueries({ queryKey: ['kostenbuchungen'] })
  }
}

export interface MaterialWerte {
  katalog_id: string | null
  bezeichnung: string
  menge: number
  einheit: string
  datum: string
  aus_lager: boolean
  notiz: string | null
}

/** Bucht Verbrauch. Lagerabgang und Kosten entstehen in der Datenbank. */
export function useMaterialBuchen(auftragId: string) {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (werte: MaterialWerte) => daten(await supabase.from('material_buchungen').insert({ ...werte, auftrag_id: auftragId }).select('id').single()),
    onSuccess: auffrischen,
  })
}

/** Löscht die Buchung. Was aus dem Lager kam, liegt danach wieder dort. */
export function useMaterialLoeschen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('material_buchungen').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}
