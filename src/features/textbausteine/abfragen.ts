import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Zeile } from '#/lib/supabase'
import { durchnummeriert, verschoben } from '#/features/belege/typen'

export type Textbaustein = Zeile<'textbausteine'>
export type BausteinArt = 'vortext' | 'nachtext' | 'position' | 'hinweis' | 'nachricht'
/** Bausteine für Belege kennen Angebot und Rechnung, Nachrichten zusätzlich Anfrage und Wartung. */
export type BausteinBeleg = 'alle' | 'angebot' | 'rechnung' | 'wartung' | 'anfrage'
type NurNachricht = 'wartung' | 'anfrage'

/** Wo ein Baustein hingehört, in der Reihenfolge der Verwaltung. */
export const BAUSTEIN_ARTEN: Record<BausteinArt, { label: string; text: string }> = {
  vortext: { label: 'Einleitung', text: 'Steht vor den Positionen.' },
  nachtext: { label: 'Schlusstext', text: 'Steht nach den Positionen.' },
  position: { label: 'Positionstext', text: 'Für die Beschreibung einer Position.' },
  hinweis: { label: 'Hinweis', text: 'Passt überall: Einleitung, Schlusstext und Position.' },
  nachricht: { label: 'Nachricht an Kunden', text: 'Für E-Mail und WhatsApp, zum Beispiel beim Nachfassen.' },
}
export const BAUSTEIN_ART_FOLGE: BausteinArt[] = ['vortext', 'nachtext', 'position', 'hinweis', 'nachricht']

export const BAUSTEIN_BELEGE: Record<Exclude<BausteinBeleg, NurNachricht>, string> = {
  alle: 'Angebot und Rechnung',
  angebot: 'Nur Angebot',
  rechnung: 'Nur Rechnung',
}

/** Wozu eine Nachricht passt. */
export const NACHRICHT_ANLAESSE: Record<BausteinBeleg, string> = {
  alle: 'Jeder Anlass',
  anfrage: 'Zur Anfrage',
  angebot: 'Zum Angebot',
  rechnung: 'Zur Rechnung',
  wartung: 'Zur Wartung',
}

/** Wie der Bezug eines Bausteins in der Liste heißt; null, wenn er überall passt. */
export function belegLabel(b: Pick<Textbaustein, 'art' | 'beleg'>): string | null {
  if (b.beleg === 'alle') return null
  const beleg = b.beleg as BausteinBeleg
  return b.art === 'nachricht' ? NACHRICHT_ANLAESSE[beleg] : beleg === 'wartung' || beleg === 'anfrage' ? null : BAUSTEIN_BELEGE[beleg]
}

export const textbausteineAbfrage = queryOptions({
  queryKey: ['textbausteine'],
  queryFn: async () => daten(await supabase.from('textbausteine').select('*').order('sortierung').order('titel')),
  staleTime: 60_000,
})

type Passend = Pick<Textbaustein, 'art' | 'beleg' | 'sortierung' | 'titel'>

/**
 * Die Bausteine für ein Feld: erst die der passenden Art, dann die Hinweise,
 * jeweils in der Reihenfolge der Verwaltung. Bausteine für den anderen Beleg
 * bleiben draußen.
 */
export function passendeBausteine<T extends Passend>(alle: readonly T[], art: 'vortext' | 'nachtext' | 'position', beleg: 'angebot' | 'rechnung'): T[] {
  const rang = (b: T) => (b.art === art ? 0 : 1)
  return alle
    .filter((b) => (b.art === art || b.art === 'hinweis') && (b.beleg === 'alle' || b.beleg === beleg))
    .sort((a, b) => rang(a) - rang(b) || a.sortierung - b.sortierung || a.titel.localeCompare(b.titel, 'de'))
}

/** Setzt einen Baustein in ein Textfeld: hinten an den vorhandenen Text oder an seine Stelle. */
export function bausteinEinsetzen(vorhanden: string | null | undefined, baustein: string, modus: 'anhaengen' | 'ersetzen', trenner = '\n\n'): string {
  const alt = (vorhanden ?? '').trimEnd()
  return modus === 'ersetzen' || alt === '' ? baustein : `${alt}${trenner}${baustein}`
}

/** Höhe eines Textfelds nach seinem Inhalt, damit ein eingesetzter Baustein nicht unter dem Rand verschwindet. */
export function zeilenFuer(text: string, mindestens: number): number {
  const zeilen = text.split('\n').reduce((n, zeile) => n + Math.max(1, Math.ceil(zeile.length / 90)), 0)
  return Math.min(10, Math.max(mindestens, zeilen))
}

export interface BausteinWerte {
  art: BausteinArt
  beleg: BausteinBeleg
  titel: string
  text: string
}

export function useTextbausteinSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte, sortierung }: { id?: string; werte: BausteinWerte; sortierung?: number }) =>
      id
        ? daten(await supabase.from('textbausteine').update({ ...werte, ...(sortierung === undefined ? {} : { sortierung }) }).eq('id', id).select().single())
        : daten(await supabase.from('textbausteine').insert({ ...werte, sortierung: sortierung ?? 0 }).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: textbausteineAbfrage.queryKey }),
  })
}

export function useTextbausteinLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('textbausteine').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: textbausteineAbfrage.queryKey }),
  })
}

/** Die Bausteine einer Art in ihrer Reihenfolge. */
export function bausteineDerArt<T extends Pick<Textbaustein, 'art' | 'sortierung' | 'titel'>>(alle: readonly T[], art: BausteinArt): T[] {
  return alle.filter((b) => b.art === art).sort((a, b) => a.sortierung - b.sortierung || a.titel.localeCompare(b.titel, 'de'))
}

/**
 * Ein Baustein in seiner Art eins nach oben oder unten. Liefert, welche
 * Bausteine eine neue Nummer brauchen; leer, wenn es am Rand nicht weitergeht.
 */
export function bausteinVerschoben<T extends Pick<Textbaustein, 'id' | 'art' | 'sortierung' | 'titel'>>(alle: readonly T[], id: string, richtung: -1 | 1): { id: string; sortierung: number }[] {
  const baustein = alle.find((b) => b.id === id)
  if (!baustein) return []
  const gruppe = bausteineDerArt(alle, baustein.art as BausteinArt)
  const neu = verschoben(gruppe, id, richtung)
  if (!neu) return []
  const vorher = new Map(gruppe.map((b) => [b.id, b.sortierung]))
  return durchnummeriert(neu)
    .filter((b) => vorher.get(b.id) !== b.sortierung)
    .map((b) => ({ id: b.id, sortierung: b.sortierung }))
}

export function useTextbausteineOrdnen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (aenderungen: { id: string; sortierung: number }[]) =>
      Promise.all(aenderungen.map(async (a) => daten(await supabase.from('textbausteine').update({ sortierung: a.sortierung }).eq('id', a.id).select('id')))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: textbausteineAbfrage.queryKey }),
  })
}
