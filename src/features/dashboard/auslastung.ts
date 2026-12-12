import { addDays, startOfDay } from 'date-fns'
import { TAGESMINUTEN, beruehrtTag, geplanteMinuten } from '#/features/planung/woche'
import { wochenstart } from '#/lib/format'
import { istAbwesenheit } from '#/lib/status'

// Auslastung der nächsten Wochen. Das Datenmodell kennt keine Sollstunden je
// Mitarbeiter, deshalb gilt eine Annahme: Mo–Fr je 8 Stunden (so rechnet auch
// die Plantafel). Urlaub, Krankheit und sonstige Abwesenheit nehmen dem Tag
// die Stunden; Feiertage kennt die Rechnung nicht.

export interface AuslastungTermin {
  beginn: string
  ende: string
  ganztaegig: boolean
  art: Parameters<typeof istAbwesenheit>[0]
  mitarbeiter_ids: readonly string[]
}

export interface AuslastungWoche {
  /** Montag der Woche */
  start: Date
  geplant_minuten: number
  verfuegbar_minuten: number
  /** geplant / verfügbar; null, wenn nichts verfügbar ist */
  anteil: number | null
}

/** Mo–Fr der Woche ab dem Stichtag. Vergangene Tage der laufenden Woche zählen nicht mehr. */
function arbeitstage(montag: Date, heute: Date): Date[] {
  const ab = startOfDay(heute).getTime()
  return Array.from({ length: 5 }, (_, i) => addDays(montag, i)).filter((t) => t.getTime() >= ab)
}

/** Montag der ersten Woche: die laufende, außer am Wochenende, dann die kommende. */
export function auslastungStart(heute: Date): Date {
  const montag = wochenstart(heute)
  const tag = heute.getDay()
  return tag === 0 || tag === 6 ? addDays(montag, 7) : montag
}

export function auslastung(termine: readonly AuslastungTermin[], personen: readonly string[], heute: Date, wochen = 4): AuslastungWoche[] {
  const erste = auslastungStart(heute)
  return Array.from({ length: wochen }, (_, w) => {
    const start = addDays(erste, w * 7)
    const tage = arbeitstage(start, heute)
    let geplant = 0
    let verfuegbar = 0
    for (const id of personen) {
      const eigene = termine.filter((t) => t.mitarbeiter_ids.includes(id))
      const frei = eigene.filter((t) => istAbwesenheit(t.art))
      verfuegbar += tage.filter((tag) => !frei.some((f) => beruehrtTag(f, tag))).length * TAGESMINUTEN
      for (const t of eigene) if (!istAbwesenheit(t.art)) geplant += geplanteMinuten(t, tage)
    }
    return { start, geplant_minuten: geplant, verfuegbar_minuten: verfuegbar, anteil: verfuegbar > 0 ? geplant / verfuegbar : null }
  })
}
