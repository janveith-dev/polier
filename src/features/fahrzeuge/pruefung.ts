import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { datum } from '#/lib/format'

export const PRUEFUNG_WARNTAGE = 30

export interface PruefungAmpel {
  stufe: 'ohne' | 'ok' | 'bald' | 'ueberfaellig'
  variante: BadgeVariante | null
  /** Text im Badge; bei "ok" und "ohne" leer, dann steht nur das Datum da. */
  text: string | null
  tage: number | null
}

/** Ampel für das Prüfdatum (HU, UVV, Geräteprüfung): überfällig, in 30 Tagen fällig, sonst ruhig. */
export function pruefungAmpel(pruefungBis: string | null, heute: Date = new Date()): PruefungAmpel {
  if (!pruefungBis) return { stufe: 'ohne', variante: null, text: null, tage: null }
  const tage = differenceInCalendarDays(parseISO(pruefungBis), heute)
  if (tage < 0) return { stufe: 'ueberfaellig', variante: 'fehler', text: `überfällig seit ${datum(pruefungBis)}`, tage }
  if (tage <= PRUEFUNG_WARNTAGE) {
    return { stufe: 'bald', variante: 'hinweis', text: tage === 0 ? 'heute fällig' : `in ${tage} ${tage === 1 ? 'Tag' : 'Tagen'} fällig`, tage }
  }
  return { stufe: 'ok', variante: null, text: null, tage }
}
