import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { daten, fehlertext, supabase, type Aenderung, type Enums, type Neu, type Zeile } from '#/lib/supabase'

export type Anfrage = Zeile<'anfragen'>
export type AnfrageStatus = Enums['anfrage_status']
export type VerlustGrund = Enums['verlust_grund']

/** Abgeschlossene Anfragen bleiben so viele Tage auf dem Brett. */
export const BRETT_TAGE = 90

/**
 * Anfragen für das Brett: alle offenen, dazu gewonnene und verlorene der
 * letzten 90 Tage. Ältere Abschlüsse würden die letzten Spalten zuschütten.
 */
export const anfragenAbfrage = queryOptions({
  queryKey: ['anfragen', 'liste'],
  queryFn: async () => {
    const grenze = new Date(Date.now() - BRETT_TAGE * 86_400_000).toISOString()
    return daten(
      await supabase
        .from('anfragen')
        .select('*, kunden(anzeigename, ort), mitarbeiter(vorname, nachname, farbe), angebote(id)')
        .or(`status.in.(anfrage,besichtigung,angebot),abgeschlossen_am.gte.${grenze}`)
        .order('rang'),
    )
  },
})

export type AnfrageZeile = Awaited<ReturnType<NonNullable<typeof anfragenAbfrage.queryFn>>>[number]

export const anfrageAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['anfragen', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('anfragen')
        .select('*, kunden(*), objekte(id, bezeichnung), mitarbeiter(vorname, nachname)')
        .eq('id', id)
        .maybeSingle()
      // 22P02: Die Adresse enthält keine gültige ID. Für den Nutzer dasselbe wie „gibt es nicht“.
      if (error && error.code !== '22P02') throw new Error(fehlertext(error.message))
      if (!data) throw new Error('Diese Anfrage gibt es nicht. Vielleicht wurde sie gelöscht.')
      return data
    },
  })

export const anfrageAngeboteAbfrage = (anfrageId: string) =>
  queryOptions({
    queryKey: ['anfragen', anfrageId, 'angebote'],
    queryFn: async () =>
      daten(
        await supabase
          .from('angebote')
          .select('id, nummer, titel, status, netto_cents, brutto_cents, datum, gueltig_bis')
          .eq('anfrage_id', anfrageId)
          .order('datum', { ascending: false }),
      ),
  })

export function useAnfrageSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'anfragen'> }) =>
      id
        ? daten(await supabase.from('anfragen').update(werte as Aenderung<'anfragen'>).eq('id', id).select().single())
        : daten(await supabase.from('anfragen').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['anfragen'] }),
  })
}

export interface Verschiebung {
  id: string
  status: AnfrageStatus
  rang: number
  verlust_grund?: VerlustGrund | null
}

/** Zeigt die Verschiebung sofort im Brett, noch bevor der Server antwortet. */
export function verschiebungVorwegnehmen(queryClient: QueryClient, v: Verschiebung) {
  queryClient.setQueryData(anfragenAbfrage.queryKey, (alt) =>
    alt?.map((a) => (a.id === v.id ? { ...a, status: v.status, rang: v.rang, verlust_grund: v.status === 'verloren' ? (v.verlust_grund ?? a.verlust_grund) : null } : a)),
  )
}

/** Status und Reihenfolge einer Anfrage ändern (Ziehen im Brett, Auswahl in der Liste). */
export function useAnfrageVerschieben() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (v: Verschiebung) =>
      daten(
        await supabase
          .from('anfragen')
          .update({ status: v.status, rang: v.rang, ...(v.verlust_grund !== undefined ? { verlust_grund: v.verlust_grund } : {}) })
          .eq('id', v.id)
          .select('id')
          .single(),
      ),
    onError: (e) => toast.error(e.message),
    // Nach Erfolg wie nach Fehler gilt wieder der Stand der Datenbank.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['anfragen'] }),
  })
}

export function useAnfrageLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('anfragen').delete().eq('id', id).select('id')),
    // Nur die Liste auffrischen: Die Detailabfrage der gelöschten Anfrage liefe ins Leere.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: anfragenAbfrage.queryKey }),
  })
}

/** Rang für eine Karte zwischen zwei Nachbarn. Ohne Nachbarn zählt die Uhrzeit. */
export function rangZwischen(davor: number | undefined, danach: number | undefined): number {
  if (davor !== undefined && danach !== undefined) return (davor + danach) / 2
  if (davor !== undefined) return davor + 1
  if (danach !== undefined) return danach - 1
  return Date.now() / 1000
}

/** Name, unter dem eine Anfrage läuft: der Kunde, sonst der freie Kontakt. */
export function kontaktName(a: { kontakt_name: string | null; kunden: { anzeigename: string | null } | null }): string {
  return a.kunden?.anzeigename ?? a.kontakt_name ?? 'Ohne Kontakt'
}
