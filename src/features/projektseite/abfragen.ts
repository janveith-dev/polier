import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { portalUrl } from '#/features/angebote/abfragen'
import { daten, fehlertext, supabase, type Zeile } from '#/lib/supabase'

// Die Projektseite: ein Kundenlink je Auftrag. Der Kunde sieht dort den Stand,
// kommende Einsätze und die Protokolle, die das Büro freigibt.

export type Projektseite = Zeile<'projektseiten'>

export const projektseiteAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['projektseite', auftragId],
    queryFn: async (): Promise<Projektseite | null> => {
      const antwort = await supabase.from('projektseiten').select('*').eq('auftrag_id', auftragId).maybeSingle()
      if (antwort.error) throw new Error(fehlertext(antwort.error.message))
      return antwort.data
    },
  })

export const projektLinksAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['projektseite', auftragId, 'links'],
    queryFn: async () => daten(await supabase.from('portal_links').select('*').eq('auftrag_id', auftragId).eq('projekt', true).order('erstellt_am', { ascending: false }).limit(20)),
  })

/** Legt die Projektseite an, falls es sie noch nicht gibt, und liefert den gültigen Link. Ist keiner mehr gültig, entsteht ein neuer. */
export function useProjektseiteFreigeben(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => portalUrl(daten(await supabase.rpc('projektseite_freigeben', { p_auftrag_id: auftragId }))),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projektseite', auftragId] })
      void queryClient.invalidateQueries({ queryKey: ['kundenlinks'] })
      void queryClient.invalidateQueries({ queryKey: ['verlauf'] })
    },
  })
}

export interface ProjektseiteWerte {
  hinweis: string | null
  termine_zeigen: boolean
  unterlagen_zeigen: boolean
}

export function useProjektseiteSpeichern(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: ProjektseiteWerte) => daten(await supabase.from('projektseiten').update(werte).eq('auftrag_id', auftragId).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projektseite', auftragId] }),
  })
}
