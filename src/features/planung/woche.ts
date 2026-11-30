import { addDays, differenceInMinutes, parseISO, startOfDay } from 'date-fns'
import { isoDatum, uhrzeit, wochenstart } from '#/lib/format'

// Rechenregeln der Plantafel: an welchen Tagen ein Termin liegt, wie er dort
// beschriftet wird und wie viele Stunden er zur Auslastung beiträgt.

export interface TerminZeit {
  beginn: string
  ende: string
  ganztaegig: boolean
}

/** Stunden, die ein ganzer Einsatztag zur Auslastung zählt. */
export const TAGESMINUTEN = 8 * 60
/** Wochenstunden, gegen die die Auslastung gemessen wird. */
export const WOCHENMINUTEN = 40 * 60

function grenzen(tag: Date): [number, number] {
  const start = startOfDay(tag)
  return [start.getTime(), addDays(start, 1).getTime()]
}

/** Liegt der Termin ganz oder teilweise an diesem Kalendertag (Ortszeit)? */
export function beruehrtTag(termin: TerminZeit, tag: Date): boolean {
  const [start, ende] = grenzen(tag)
  const b = new Date(termin.beginn).getTime()
  const e = new Date(termin.ende).getTime()
  return b < ende && (e > start || b >= start)
}

/** Uhrzeit-Zeile des Termins an einem Tag: "07:00–16:00", "ab 07:00", "bis 12:00" oder "ganztägig". */
export function zeitAmTag(termin: TerminZeit, tag: Date): string {
  if (termin.ganztaegig) return 'ganztägig'
  const [start, ende] = grenzen(tag)
  const beginntHier = new Date(termin.beginn).getTime() >= start
  const endetHier = new Date(termin.ende).getTime() <= ende
  if (beginntHier && endetHier) return `${uhrzeit(termin.beginn)}–${uhrzeit(termin.ende)}`
  if (beginntHier) return `ab ${uhrzeit(termin.beginn)}`
  if (endetHier) return `bis ${uhrzeit(termin.ende)}`
  return 'ganztägig'
}

/**
 * Geplante Minuten eines Termins an den übergebenen Tagen. Ein Termin innerhalb
 * eines Tages zählt mit seiner Dauer, ganztägige und mehrtägige Termine zählen
 * je Tag als voller Einsatztag.
 */
export function geplanteMinuten(termin: TerminZeit, tage: readonly Date[]): number {
  const beginn = new Date(termin.beginn)
  const ende = new Date(termin.ende)
  const eintaegig = startOfDay(beginn).getTime() === startOfDay(ende).getTime()
  if (!termin.ganztaegig && eintaegig) {
    return tage.some((t) => beruehrtTag(termin, t)) ? Math.max(0, differenceInMinutes(ende, beginn)) : 0
  }
  return tage.filter((t) => beruehrtTag(termin, t)).length * TAGESMINUTEN
}

/** 1950 → "32,5 h" */
export function stunden(minuten: number): string {
  return `${(Math.round(minuten / 6) / 10).toLocaleString('de-DE')} h`
}

/** Montag der Woche aus dem Suchparameter (yyyy-MM-dd), sonst die laufende Woche. */
export function wocheAusParameter(wert: string | undefined): Date {
  if (wert && /^\d{4}-\d{2}-\d{2}$/.test(wert)) {
    const d = parseISO(wert)
    if (!Number.isNaN(d.getTime())) return wochenstart(d)
  }
  return wochenstart(new Date())
}

export function istHeute(tag: Date): boolean {
  return isoDatum(tag) === isoDatum(new Date())
}
