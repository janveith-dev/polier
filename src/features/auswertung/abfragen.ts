import { queryOptions } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'

const zeit = (von: string | null, bis: string | null) => ({
  ...(von ? { p_von: von } : {}),
  ...(bis ? { p_bis: bis } : {}),
})

/** Umsatz, Auftragseingang, Zahlungseingang, Eingangsrechnungen und Stunden je Monat. */
export const monateAbfrage = (von: string, bis: string) =>
  queryOptions({
    queryKey: ['auswertung', 'monate', von, bis],
    queryFn: async () => daten(await supabase.rpc('auswertung_monate', { p_von: von, p_bis: bis })),
  })

/** Umsatz, Rechnungen, Aufträge und offene Posten je Kunde. */
export const kundenAuswertungAbfrage = (von: string | null, bis: string | null) =>
  queryOptions({
    queryKey: ['auswertung', 'kunden', von, bis],
    queryFn: async () => daten(await supabase.rpc('auswertung_kunden', zeit(von, bis))),
  })

/** Stunden, Anteil auf Aufträgen, Freigabe, Urlaub und Krankheit je Mitarbeiter. */
export const stundenAuswertungAbfrage = (von: string | null, bis: string | null) =>
  queryOptions({
    queryKey: ['auswertung', 'stunden', von, bis],
    queryFn: async () => daten(await supabase.rpc('auswertung_stunden', zeit(von, bis))),
  })
