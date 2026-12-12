import { format } from 'date-fns'
import { de } from 'date-fns/locale'

// Zeiträume des Dashboards: Monat, Quartal, Jahr nach Kalender, in Ortszeit.
// Gerechnet wird mit Date-Konstruktoren statt mit ISO-Strings, damit um
// Mitternacht nichts über die UTC-Grenze rutscht.

export type ZeitraumArt = 'monat' | 'quartal' | 'jahr'

export const ZEITRAUM_ARTEN: Record<ZeitraumArt, string> = { monat: 'Monat', quartal: 'Quartal', jahr: 'Jahr' }

export interface Zeitraum {
  art: ZeitraumArt
  /** 0 = der laufende Zeitraum, -1 = der davor. In die Zukunft geht es nicht. */
  versatz: number
  /** erster und letzter Tag (einschließlich) als yyyy-MM-dd */
  von: string
  bis: string
  label: string
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

export function zeitraumBestimmen(art: ZeitraumArt, versatz = 0, heute: Date = new Date()): Zeitraum {
  const v = Math.min(0, Math.trunc(versatz))
  const jahr = heute.getFullYear()
  const monat = heute.getMonth()
  let start: Date
  let ende: Date
  let label: string
  if (art === 'monat') {
    start = new Date(jahr, monat + v, 1)
    ende = new Date(start.getFullYear(), start.getMonth() + 1, 0)
    label = format(start, 'MMMM yyyy', { locale: de })
  } else if (art === 'quartal') {
    start = new Date(jahr, (Math.floor(monat / 3) + v) * 3, 1)
    ende = new Date(start.getFullYear(), start.getMonth() + 3, 0)
    label = `${Math.floor(start.getMonth() / 3) + 1}. Quartal ${start.getFullYear()}`
  } else {
    start = new Date(jahr + v, 0, 1)
    ende = new Date(jahr + v, 11, 31)
    label = String(start.getFullYear())
  }
  return { art, versatz: v, von: iso(start), bis: iso(ende), label }
}

/** Der Zeitraum gleicher Länge direkt davor, für den Vergleich. */
export function vorzeitraum(z: Zeitraum, heute: Date = new Date()): Zeitraum {
  return zeitraumBestimmen(z.art, z.versatz - 1, heute)
}

/**
 * Veränderung in ganzen Prozent. Ohne sinnvollen Vorwert (0 oder negativ)
 * gibt es keine Prozentzahl: null, die Oberfläche zeigt dann „–“.
 */
export function veraenderung(neu: number, alt: number): number | null {
  if (!(alt > 0)) return null
  return Math.round(((neu - alt) / alt) * 100)
}

/** „+12 %“, „−3 %“, „±0 %“ oder „–“ */
export function veraenderungText(prozent: number | null): string {
  if (prozent === null) return '–'
  if (prozent === 0) return '±0 %'
  return `${prozent > 0 ? '+' : '−'}${Math.abs(prozent)} %`
}

/**
 * Angebotsquote in ganzen Prozent: angenommen von allen entschiedenen
 * Angeboten (angenommen plus abgelehnt). Ohne Entscheidung null, nicht 0 %.
 */
export function angebotsquote(angenommen: number, abgelehnt: number): number | null {
  const entschieden = angenommen + abgelehnt
  return entschieden > 0 ? Math.round((angenommen / entschieden) * 100) : null
}
