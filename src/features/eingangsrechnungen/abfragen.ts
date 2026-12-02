import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { dateiHochladen } from '#/features/dateien/abfragen'
import { daten, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'
import type { ErStatus } from './rechnen'

export type Eingangsrechnung = Zeile<'eingangsrechnungen'>

const SPALTEN = '*, lieferanten(name), auftraege(nummer, titel), bestellungen(nummer)' as const

export const eingangsrechnungenAbfrage = queryOptions({
  queryKey: ['eingangsrechnungen', 'liste'],
  queryFn: async () =>
    daten(await supabase.from('eingangsrechnungen').select(SPALTEN).order('rechnungsdatum', { ascending: false }).order('erstellt_am', { ascending: false })),
})

export type EingangsrechnungZeile = Awaited<ReturnType<NonNullable<typeof eingangsrechnungenAbfrage.queryFn>>>[number]

export const auftragEingangsrechnungenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['eingangsrechnungen', 'auftrag', auftragId],
    queryFn: async () => daten(await supabase.from('eingangsrechnungen').select(SPALTEN).eq('auftrag_id', auftragId).order('rechnungsdatum', { ascending: false })),
  })

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['eingangsrechnungen'] })
    void queryClient.invalidateQueries({ queryKey: ['nachkalkulation'] })
    void queryClient.invalidateQueries({ queryKey: ['auswertung'] })
  }
}

function sprechend(meldung: string): string {
  if (/eingangsrechnungen_doppelt_idx/.test(meldung)) return 'Diese Rechnung ist schon erfasst: gleicher Lieferant, gleiche Rechnungsnummer.'
  return meldung
}

/** Speichert die Rechnung und lädt, falls gewählt, den Beleg dazu hoch. */
export function useEingangsrechnungSpeichern(betriebId: string) {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, werte, beleg }: { id?: string; werte: Neu<'eingangsrechnungen'>; beleg?: File | null }) => {
      const antwort = id
        ? await supabase.from('eingangsrechnungen').update(werte as Aenderung<'eingangsrechnungen'>).eq('id', id).select('id').single()
        : await supabase.from('eingangsrechnungen').insert(werte).select('id').single()
      if (antwort.error) throw new Error(sprechend(antwort.error.message))
      const zeile = daten(antwort)
      if (beleg) await dateiHochladen(beleg, 'eingangsrechnung', zeile.id, betriebId)
      return zeile
    },
    onSuccess: auffrischen,
  })
}

export function useEingangsrechnungStatus() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: ErStatus }) =>
      daten(await supabase.from('eingangsrechnungen').update({ status }).eq('id', id).select('id').single()),
    onSuccess: auffrischen,
  })
}

export function useEingangsrechnungLoeschen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('eingangsrechnungen').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}
