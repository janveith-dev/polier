import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Neu, type Zeile } from '#/lib/supabase'
import type { Nachkalkulation } from './rechnen'

export type Kostenbuchung = Zeile<'kostenbuchungen'>

/** Soll und Ist eines Auftrags. Die Datenbank rechnet und gibt nur dem Büro Auskunft. */
export const nachkalkulationAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['nachkalkulation', auftragId],
    queryFn: async () => daten(await supabase.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftragId })) as unknown as Nachkalkulation,
  })

/** Von Hand gebuchte Kosten und Wareneingänge am Auftrag. */
export const kostenbuchungenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['kostenbuchungen', auftragId],
    queryFn: async () =>
      daten(
        await supabase
          .from('kostenbuchungen')
          .select('*, bestellungen(nummer)')
          .eq('auftrag_id', auftragId)
          .order('datum', { ascending: false })
          .order('erstellt_am', { ascending: false }),
      ),
  })

export type KostenbuchungZeile = Awaited<ReturnType<NonNullable<ReturnType<typeof kostenbuchungenAbfrage>['queryFn']>>>[number]

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['kostenbuchungen'] })
    void queryClient.invalidateQueries({ queryKey: ['nachkalkulation'] })
    void queryClient.invalidateQueries({ queryKey: ['auswertung'] })
  }
}

export function useKostenbuchungSpeichern(auftragId: string) {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Pick<Neu<'kostenbuchungen'>, 'datum' | 'kostenart' | 'bezeichnung' | 'betrag_cents'> }) =>
      id
        ? daten(await supabase.from('kostenbuchungen').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('kostenbuchungen').insert({ ...werte, auftrag_id: auftragId }).select('id').single()),
    onSuccess: auffrischen,
  })
}

export function useKostenbuchungLoeschen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('kostenbuchungen').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}

/** Alle Aufträge und die Betriebskosten eines Zeitraums. */
export const auswertungAbfrage = (von: string | null, bis: string | null) =>
  queryOptions({
    queryKey: ['auswertung', von, bis],
    queryFn: async () => {
      const zeit = { ...(von ? { p_von: von } : {}), ...(bis ? { p_bis: bis } : {}) }
      const [auftraege, betriebskosten] = await Promise.all([supabase.rpc('auswertung_auftraege', zeit), supabase.rpc('auswertung_betriebskosten', zeit)])
      return { auftraege: daten(auftraege), betriebskosten: daten(betriebskosten) }
    },
  })

export type AuswertungAuftrag = Awaited<ReturnType<NonNullable<ReturnType<typeof auswertungAbfrage>['queryFn']>>>['auftraege'][number]

// --- Kostensätze (nur Inhaber) ----------------------------------------------

export const kostensaetzeAbfrage = queryOptions({
  queryKey: ['kostensaetze'],
  queryFn: async () => daten(await supabase.from('kostensaetze').select('*')),
})

/** Setzt den Kostensatz eines Mitarbeiters oder (ohne Mitarbeiter) den Standard. Leer löscht ihn. */
export function useKostensatzSetzen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ mitarbeiterId, cents }: { mitarbeiterId: string | null; cents: number | null }) => {
      if (cents === null) {
        const abfrage = supabase.from('kostensaetze').delete()
        return daten(await (mitarbeiterId ? abfrage.eq('mitarbeiter_id', mitarbeiterId) : abfrage.is('mitarbeiter_id', null)).select('id'))
      }
      const vorhanden = supabase.from('kostensaetze').select('id')
      const treffer = daten(await (mitarbeiterId ? vorhanden.eq('mitarbeiter_id', mitarbeiterId) : vorhanden.is('mitarbeiter_id', null)))
      return treffer.length > 0
        ? daten(await supabase.from('kostensaetze').update({ kostensatz_cents: cents }).eq('id', treffer[0].id).select('id'))
        : daten(await supabase.from('kostensaetze').insert({ mitarbeiter_id: mitarbeiterId, kostensatz_cents: cents }).select('id'))
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['kostensaetze'] })
      void queryClient.invalidateQueries({ queryKey: ['nachkalkulation'] })
      void queryClient.invalidateQueries({ queryKey: ['auswertung'] })
    },
  })
}
