import { addYears, differenceInCalendarDays, parseISO } from 'date-fns'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { isoDatum } from '#/lib/format'

export const GRUNDLAGEN = { bgb: 'BGB', vob: 'VOB/B' } as const
export type Grundlage = keyof typeof GRUNDLAGEN

export const GEWAEHRLEISTUNG_WARNTAGE = 90

export interface GewaehrleistungAmpel {
  stufe: 'abgelaufen' | 'bald' | 'laeuft'
  variante: BadgeVariante | null
  /** Text im Badge; bei "laeuft" leer, dann steht nur das Datum da. */
  text: string | null
  tage: number
}

/** Abgelaufen: neutral. Endet in höchstens 90 Tagen: Hinweis mit Resttagen. Sonst ruhig. */
export function gewaehrleistungAmpel(fristBis: string | null, heute: Date = new Date()): GewaehrleistungAmpel {
  if (!fristBis) return { stufe: 'laeuft', variante: null, text: null, tage: Number.POSITIVE_INFINITY }
  const tage = differenceInCalendarDays(parseISO(fristBis), heute)
  if (tage < 0) return { stufe: 'abgelaufen', variante: 'neutral', text: 'abgelaufen', tage }
  if (tage <= GEWAEHRLEISTUNG_WARNTAGE) {
    return { stufe: 'bald', variante: 'hinweis', text: tage === 0 ? 'endet heute' : `noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'}`, tage }
  }
  return { stufe: 'laeuft', variante: null, text: null, tage }
}

/**
 * Vorschlag für das Fristende: fünf Jahre nach BGB (§ 634a Abs. 1 Nr. 2, Arbeiten an Bauwerken),
 * vier Jahre nach VOB/B (§ 13 Abs. 4). Für andere Arbeiten können kürzere Fristen gelten.
 */
export function fristVorschlag(abnahmeAm: string, grundlage: Grundlage): string {
  return isoDatum(addYears(parseISO(abnahmeAm), grundlage === 'vob' ? 4 : 5))
}
