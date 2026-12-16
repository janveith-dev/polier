import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { berichtFotosErneuern } from '#/features/abschlussbericht/abfragen'
import { daten, supabase } from '#/lib/supabase'

/** Alle Kundenlinks des Betriebs, neueste zuerst. */
export const kundenlinksAbfrage = queryOptions({
  queryKey: ['kundenlinks'],
  queryFn: async () =>
    daten(
      await supabase
        .from('portal_links')
        .select(
          '*, angebote(nummer, titel, status, kunden(anzeigename)), rechnungen(nummer, titel, status, kunden(anzeigename)), auftraege(nummer, titel, kunden(anzeigename)), bewertungen(sterne, abgegeben_am, kunden(anzeigename), auftraege(nummer, titel))',
        )
        .order('erstellt_am', { ascending: false })
        .limit(300),
    ),
})

export type Kundenlink = Awaited<ReturnType<NonNullable<typeof kundenlinksAbfrage.queryFn>>>[number]

export type LinkLage = 'aktiv' | 'abgelaufen' | 'gesperrt'

export function linkLage(link: Pick<Kundenlink, 'gueltig_bis' | 'widerrufen_am'>, jetzt: Date = new Date()): LinkLage {
  if (link.widerrufen_am) return 'gesperrt'
  return new Date(link.gueltig_bis) < jetzt ? 'abgelaufen' : 'aktiv'
}

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['kundenlinks'] })
    void queryClient.invalidateQueries({ queryKey: ['angebote'] })
    void queryClient.invalidateQueries({ queryKey: ['abschlussbericht'] })
    void queryClient.invalidateQueries({ queryKey: ['projektseite'] })
    void queryClient.invalidateQueries({ queryKey: ['bewertungen'] })
  }
}

/** Sperrt den Link. Wer ihn danach öffnet, sieht nur noch den Hinweis, sich zu melden. */
export function useLinkSperren() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('portal_links').update({ widerrufen_am: new Date().toISOString() }).eq('id', id).select('id').single()),
    onSuccess: auffrischen,
  })
}

/** Gibt den Link wieder frei und lässt ihn ab heute 90 Tage gelten. */
export function useLinkVerlaengern() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (link: Pick<Kundenlink, 'id' | 'auftrag_id' | 'projekt'>) => {
      // Fotos im Bericht tragen eine eigene Frist. Zuerst erneuern: Scheitert es, bleibt der Link, wie er war.
      if (link.auftrag_id && !link.projekt) await berichtFotosErneuern(link.auftrag_id)
      return daten(
        await supabase
          .from('portal_links')
          .update({ widerrufen_am: null, gueltig_bis: addDays(new Date(), 90).toISOString() })
          .eq('id', link.id)
          .select('id')
          .single(),
      )
    },
    onSuccess: auffrischen,
  })
}
