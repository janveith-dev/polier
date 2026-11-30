import { queryOptions } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'

/** Laufende Aufträge für Auswahlfelder (Termine, Zeiten). */
export const auftraegeAuswahlAbfrage = queryOptions({
  queryKey: ['auftraege', 'auswahl'],
  queryFn: async () =>
    daten(
      await supabase
        .from('auftraege')
        .select('id, nummer, titel, status, kunde_id, kunden(anzeigename, strasse, plz, ort)')
        .in('status', ['geplant', 'in_arbeit', 'abgeschlossen'])
        .is('archiviert_am', null)
        .order('erstellt_am', { ascending: false }),
    ),
  staleTime: 30_000,
})
