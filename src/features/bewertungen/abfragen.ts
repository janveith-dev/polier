import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { portalUrl } from '#/features/angebote/abfragen'
import { daten, supabase } from '#/lib/supabase'

/** Alle Anfragen und Bewertungen, neueste zuerst. */
export const bewertungenAbfrage = queryOptions({
  queryKey: ['bewertungen', 'liste'],
  queryFn: async () =>
    daten(
      await supabase
        .from('bewertungen')
        .select('*, kunden(anzeigename), auftraege(nummer, titel)')
        .order('angefragt_am', { ascending: false })
        .limit(500),
    ),
})
export type BewertungZeile = Awaited<ReturnType<NonNullable<typeof bewertungenAbfrage.queryFn>>>[number]

/** Links der Anfragen: bewertung_id → Token, nur solange der Link gilt. */
export const bewertungLinksAbfrage = queryOptions({
  queryKey: ['bewertungen', 'links'],
  queryFn: async () => {
    const zeilen = daten(
      await supabase
        .from('portal_links')
        .select('bewertung_id, token, gueltig_bis, widerrufen_am, erstellt_am')
        .not('bewertung_id', 'is', null)
        .order('erstellt_am', { ascending: false })
        .limit(500),
    )
    const jetzt = Date.now()
    const links: Record<string, string> = {}
    for (const z of zeilen) {
      if (!z.bewertung_id || z.widerrufen_am || new Date(z.gueltig_bis).getTime() < jetzt) continue
      links[z.bewertung_id] ??= z.token
    }
    return links
  },
})

/** Aufträge eines Kunden für die Auswahl im Dialog. */
export const kundenAuftraegeAbfrage = (kundeId: string | null) =>
  queryOptions({
    queryKey: ['bewertungen', 'auftraege', kundeId],
    enabled: kundeId !== null,
    queryFn: async () =>
      daten(
        await supabase
          .from('auftraege')
          .select('id, nummer, titel, status')
          .eq('kunde_id', kundeId!)
          .neq('status', 'storniert')
          .order('erstellt_am', { ascending: false }),
      ),
  })

export function bewertungsLink(token: string): string {
  return portalUrl(token)
}

/** Fragt eine Bewertung an und gibt den Link zurück. Eine offene Anfrage derselben Art kommt wieder. */
export function useBewertungAnfragen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ kundeId, auftragId }: { kundeId: string; auftragId?: string | null }) => {
      const token = daten(await supabase.rpc('bewertung_anfragen', { p_kunde_id: kundeId, p_auftrag_id: auftragId ?? undefined }))
      return bewertungsLink(token)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bewertungen'] })
      void queryClient.invalidateQueries({ queryKey: ['kundenlinks'] })
    },
  })
}

/** Zieht eine offene Anfrage zurück oder löscht (Inhaber) eine abgegebene Bewertung. */
export function useBewertungLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const geloescht = daten(await supabase.from('bewertungen').delete().eq('id', id).select('id'))
      if (geloescht.length === 0) throw new Error('Das darfst du nicht löschen. Abgegebene Bewertungen löscht nur der Inhaber.')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bewertungen'] })
      void queryClient.invalidateQueries({ queryKey: ['kundenlinks'] })
    },
  })
}
