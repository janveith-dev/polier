import { addDays, differenceInCalendarDays, format, getISOWeek, parseISO, startOfISOWeek } from 'date-fns'
import { de } from 'date-fns/locale'

type Datumswert = string | Date | null | undefined

function alsDatum(wert: Datumswert): Date | null {
  if (!wert) return null
  return typeof wert === 'string' ? parseISO(wert) : wert
}

/** 2026-12-01 → 01.12.2026 */
export function datum(wert: Datumswert): string {
  const d = alsDatum(wert)
  return d ? format(d, 'dd.MM.yyyy') : '–'
}

/** Mo., 01.12. */
export function datumKurz(wert: Datumswert): string {
  const d = alsDatum(wert)
  return d ? format(d, 'EEEEEE, dd.MM.', { locale: de }) : '–'
}

/** 01.12.2026, 14:30 */
export function datumZeit(wert: Datumswert): string {
  const d = alsDatum(wert)
  return d ? format(d, 'dd.MM.yyyy, HH:mm') : '–'
}

export function uhrzeit(wert: Datumswert): string {
  const d = alsDatum(wert)
  return d ? format(d, 'HH:mm') : '–'
}

/** Datum für <input type="date"> und die Datenbank. */
export function isoDatum(wert: Date = new Date()): string {
  return format(wert, 'yyyy-MM-dd')
}

/**
 * Der heutige Tag in Deutschland, egal wo Gerät oder Server stehen. Fristen
 * und Fälligkeiten zählen nach diesem Tag, wie in der Datenbank.
 */
export function heuteInDeutschland(jetzt: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt)
}

/** Wert für <input type="datetime-local"> in Ortszeit. */
export function lokalDatumZeit(wert: Datumswert): string {
  const d = alsDatum(wert)
  return d ? format(d, "yyyy-MM-dd'T'HH:mm") : ''
}

export function wochenstart(wert: Date = new Date()): Date {
  return startOfISOWeek(wert)
}

export function wochentage(start: Date, anzahl = 7): Date[] {
  return Array.from({ length: anzahl }, (_, i) => addDays(start, i))
}

export function kalenderwoche(wert: Date): number {
  return getISOWeek(wert)
}

/** Tage bis zum Datum, negativ wenn es in der Vergangenheit liegt. */
export function tageBis(wert: Datumswert): number | null {
  const d = alsDatum(wert)
  return d ? differenceInCalendarDays(d, new Date()) : null
}

/** "heute", "morgen", "in 9 Tagen", "seit 11 Tagen" */
export function relativ(wert: Datumswert): string {
  const tage = tageBis(wert)
  if (tage === null) return '–'
  if (tage === 0) return 'heute'
  if (tage === 1) return 'morgen'
  if (tage === -1) return 'gestern'
  return tage > 0 ? `in ${tage} Tagen` : `seit ${-tage} Tagen`
}

/** 495 → "8:15 h" */
export function dauer(minuten: number | null | undefined): string {
  if (minuten == null) return '–'
  const h = Math.floor(minuten / 60)
  const m = minuten % 60
  return `${h}:${String(m).padStart(2, '0')} h`
}

export function initialen(vorname?: string | null, nachname?: string | null): string {
  return `${vorname?.trim()[0] ?? ''}${nachname?.trim()[0] ?? ''}`.toUpperCase() || '?'
}

/** Mehrzeilige Anschrift aus Einzelteilen, leere Teile fallen weg. */
export function anschrift(teile: { strasse?: string | null; plz?: string | null; ort?: string | null }): string {
  const ortszeile = [teile.plz, teile.ort].filter(Boolean).join(' ')
  return [teile.strasse, ortszeile].filter(Boolean).join(', ')
}
