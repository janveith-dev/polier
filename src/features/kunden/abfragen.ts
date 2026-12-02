import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Neu, type Zeile } from '#/lib/supabase'

export type Kunde = Zeile<'kunden'>
export type Objekt = Zeile<'objekte'>

export const OBJEKT_TYPEN = {
  einfamilienhaus: 'Einfamilienhaus',
  mehrfamilienhaus: 'Mehrfamilienhaus',
  wohnung: 'Wohnung',
  gewerbe: 'Gewerbe',
  oeffentlich: 'Öffentliches Gebäude',
  sonstiges: 'Sonstiges',
} as const

export const kundenAbfrage = (archiv = false) =>
  queryOptions({
    queryKey: ['kunden', 'liste', { archiv }],
    queryFn: async () => {
      const abfrage = supabase.from('kunden').select('*').order('anzeigename')
      return daten(await (archiv ? abfrage.not('archiviert_am', 'is', null) : abfrage.is('archiviert_am', null)))
    },
  })

export const kundeAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['kunden', id],
    queryFn: async () => daten(await supabase.from('kunden').select('*').eq('id', id).single()),
  })

export const objekteAbfrage = (kundeId: string) =>
  queryOptions({
    queryKey: ['objekte', { kundeId }],
    queryFn: async () => daten(await supabase.from('objekte').select('*').eq('kunde_id', kundeId).is('archiviert_am', null).order('bezeichnung')),
  })

/** Kunden für Auswahlfelder: nur das Nötigste. */
export const kundenAuswahlAbfrage = queryOptions({
  queryKey: ['kunden', 'auswahl'],
  queryFn: async () => daten(await supabase.from('kunden').select('id, anzeigename, nummer, ort').is('archiviert_am', null).order('anzeigename')),
})

export function useKundeSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'kunden'> }) =>
      id
        ? daten(await supabase.from('kunden').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('kunden').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kunden'] }),
  })
}

export function useObjektSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'objekte'> }) =>
      id
        ? daten(await supabase.from('objekte').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('objekte').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['objekte'] }),
  })
}

export function useObjektLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('objekte').delete().eq('id', id).select('id')),
    onSuccess: (_, id) =>
      // Die Detailseite des gelöschten Objekts ist noch offen: ihre Abfragen nicht neu laden, sie fände nichts mehr.
      queryClient.invalidateQueries({ queryKey: ['objekte'], predicate: (q) => !q.queryKey.includes(id) }),
  })
}
