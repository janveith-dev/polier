import { differenceInCalendarDays } from 'date-fns'
import { isoDatum } from '#/lib/format'

// Wartungstermine stehen in der Plantafel und zeigen auf ihren Vertrag. Ist die
// Wartung eingetragen, zeigt sie auf den Termin; damit ist er verbraucht.

export interface WartungsTermin {
  id: string
  beginn: string
  ende: string
}

/** So weit zurück sucht Polier nach einem Termin, zu dem eine eingetragene Wartung gehört. */
export const TERMIN_RUECKBLICK_TAGE = 14

const frei = <T extends WartungsTermin>(termine: readonly T[], verbraucht: readonly (string | null | undefined)[]): T[] => termine.filter((t) => !verbraucht.includes(t.id))

/** Der nächste Termin zum Vertrag, der noch aussteht. Ein Termin von heute zählt bis zum Abend. */
export function geplanterTermin<T extends WartungsTermin>(termine: readonly T[], verbraucht: readonly (string | null | undefined)[], jetzt: Date = new Date()): T | null {
  const heute = isoDatum(jetzt)
  return (
    frei(termine, verbraucht)
      .filter((t) => isoDatum(new Date(t.ende)) >= heute)
      .sort((a, b) => a.beginn.localeCompare(b.beginn))[0] ?? null
  )
}

/**
 * Der Termin, zu dem eine Wartung an diesem Tag gehört: der späteste noch
 * freie, der an dem Tag oder in den zwei Wochen davor begann.
 */
export function terminZurWartung<T extends WartungsTermin>(termine: readonly T[], verbraucht: readonly (string | null | undefined)[], datum: string): T | null {
  const tag = new Date(`${datum}T12:00:00`)
  return (
    frei(termine, verbraucht)
      .filter((t) => {
        const abstand = differenceInCalendarDays(tag, new Date(t.beginn))
        return abstand >= 0 && abstand <= TERMIN_RUECKBLICK_TAGE
      })
      .sort((a, b) => b.beginn.localeCompare(a.beginn))[0] ?? null
  )
}

export interface WartungsMail {
  status: string
  gesendet_am: string | null
  stichtag: string | null
}

/** Was Polier dem Kunden zu dieser Fälligkeit von selbst geschrieben hat: verschickt, unterwegs oder nichts. */
export function erinnerungStand(mails: readonly WartungsMail[], faellig: string): { art: 'gesendet'; am: string } | { art: 'unterwegs' } | null {
  const zurFaelligkeit = mails.filter((m) => m.stichtag === faellig)
  const gesendet = zurFaelligkeit.find((m) => m.status === 'gesendet' && m.gesendet_am)
  if (gesendet?.gesendet_am) return { art: 'gesendet', am: gesendet.gesendet_am }
  return zurFaelligkeit.some((m) => m.status === 'wartet' || m.status === 'in_arbeit') ? { art: 'unterwegs' } : null
}

/** Beginn und Ende aus Tag und Uhrzeiten in Ortszeit; null, wenn etwas fehlt oder das Ende nicht nach dem Beginn liegt. */
export function zeitraumAus(tag: string, von: string, bis: string): { beginn: string; ende: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag) || !/^\d{2}:\d{2}$/.test(von) || !/^\d{2}:\d{2}$/.test(bis)) return null
  const beginn = new Date(`${tag}T${von}:00`)
  const ende = new Date(`${tag}T${bis}:00`)
  if (Number.isNaN(beginn.getTime()) || Number.isNaN(ende.getTime()) || ende <= beginn) return null
  return { beginn: beginn.toISOString(), ende: ende.toISOString() }
}
