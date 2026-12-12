import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Zeile } from '#/lib/supabase'
import type { Json } from '#/lib/datenbank.typen'
import { felderDesBereichs, type FeldBereich, type FeldTyp, type FeldWert } from './felder'

export type EigenesFeld = Zeile<'eigene_felder'>

export const eigeneFelderAbfrage = queryOptions({
  queryKey: ['eigene-felder'],
  queryFn: async () => daten(await supabase.from('eigene_felder').select('*').order('sortierung').order('bezeichnung')),
  staleTime: 60_000,
})

export interface FeldAngaben {
  bezeichnung: string
  optionen: string[]
  hilfe: string | null
  aktiv: boolean
}

export function useFeldAnlegen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: FeldAngaben & { bereich: FeldBereich; schluessel: string; typ: FeldTyp; sortierung: number }) =>
      daten(await supabase.from('eigene_felder').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: eigeneFelderAbfrage.queryKey }),
  })
}

/** Bezeichnung, Auswahlwerte, Hilfe und Sichtbarkeit. Schlüssel, Bereich und Typ bleiben. */
export function useFeldAendern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id: string; werte: Partial<FeldAngaben> }) => daten(await supabase.from('eigene_felder').update(werte).eq('id', id).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: eigeneFelderAbfrage.queryKey }),
  })
}

export function useFeldLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('eigene_felder').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: eigeneFelderAbfrage.queryKey }),
  })
}

/** Zwei Nachbarn tauschen den Platz. Liefert, welche Felder eine neue Nummer brauchen. */
export function feldVerschoben(alle: readonly EigenesFeld[], id: string, richtung: -1 | 1): { id: string; sortierung: number }[] {
  const feld = alle.find((f) => f.id === id)
  if (!feld) return []
  const gruppe = felderDesBereichs(alle, feld.bereich as FeldBereich, false)
  const i = gruppe.findIndex((f) => f.id === id)
  const ziel = i + richtung
  if (ziel < 0 || ziel >= gruppe.length) return []
  const neu = [...gruppe]
  ;[neu[i], neu[ziel]] = [neu[ziel], neu[i]]
  return neu.map((f, n) => ({ id: f.id, sortierung: n + 1, alt: f.sortierung })).filter((f) => f.alt !== f.sortierung).map(({ id: feldId, sortierung }) => ({ id: feldId, sortierung }))
}

export function useFelderOrdnen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (aenderungen: { id: string; sortierung: number }[]) =>
      Promise.all(aenderungen.map(async (a) => daten(await supabase.from('eigene_felder').update({ sortierung: a.sortierung }).eq('id', a.id).select('id')))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: eigeneFelderAbfrage.queryKey }),
  })
}

const TABELLEN = { kunde: 'kunden', objekt: 'objekte', auftrag: 'auftraege' } as const

/** Speichert die Werte der eigenen Felder an einem Kunden, Objekt oder Auftrag. */
export function useFeldwerteSpeichern(bereich: FeldBereich, id: string) {
  const queryClient = useQueryClient()
  const tabelle = TABELLEN[bereich]
  return useMutation({
    mutationFn: async (felder: Record<string, FeldWert>) => daten(await supabase.from(tabelle).update({ felder: felder as NonNullable<Json> }).eq('id', id).select('id').single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [tabelle] }),
  })
}
