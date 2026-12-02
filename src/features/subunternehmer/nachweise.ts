import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { BadgeVariante } from '#/components/ui/bausteine'

export const NACHWEIS_ARTEN = {
  freistellung_48b: 'Freistellung § 48b EStG',
  a1: 'A1-Bescheinigung',
  unbedenklichkeit: 'Unbedenklichkeitsbescheinigung',
  haftpflicht: 'Haftpflichtversicherung',
  gewerbeanmeldung: 'Gewerbeanmeldung',
  sonstiges: 'Sonstiges',
} as const
export type NachweisArt = keyof typeof NACHWEIS_ARTEN

export const NACHWEIS_WARNTAGE = 30

export type NachweisStatus = 'gueltig' | 'laeuft_ab' | 'abgelaufen'

/** Rangfolge: höher ist schlechter. */
const RANG: Record<NachweisStatus, number> = { gueltig: 0, laeuft_ab: 1, abgelaufen: 2 }

export const NACHWEIS_STATUS: Record<NachweisStatus, { label: string; variante: BadgeVariante }> = {
  gueltig: { label: 'gültig', variante: 'erfolg' },
  laeuft_ab: { label: 'läuft ab', variante: 'hinweis' },
  abgelaufen: { label: 'abgelaufen', variante: 'fehler' },
}

export interface NachweisKern {
  art: string
  gueltig_bis: string | null
}

/** Status eines Nachweises. Ohne Datum gilt er als unbefristet gültig. */
export function nachweisStatus(gueltigBis: string | null, heute: Date = new Date()): NachweisStatus {
  if (!gueltigBis) return 'gueltig'
  const tage = differenceInCalendarDays(parseISO(gueltigBis), heute)
  if (tage < 0) return 'abgelaufen'
  if (tage <= NACHWEIS_WARNTAGE) return 'laeuft_ab'
  return 'gueltig'
}

/** Schlechtester Einzelstatus. null, wenn es keinen Nachweis gibt. */
export function gesamtStatus(nachweise: readonly NachweisKern[], heute: Date = new Date()): NachweisStatus | null {
  let schlechtester: NachweisStatus | null = null
  for (const n of nachweise) {
    const s = nachweisStatus(n.gueltig_bis, heute)
    if (schlechtester === null || RANG[s] > RANG[schlechtester]) schlechtester = s
  }
  return schlechtester
}

/** Fehlt eine nicht abgelaufene Freistellungsbescheinigung nach § 48b EStG ganz? */
export function freistellungFehlt(nachweise: readonly NachweisKern[], heute: Date = new Date()): boolean {
  return !nachweise.some((n) => n.art === 'freistellung_48b' && nachweisStatus(n.gueltig_bis, heute) !== 'abgelaufen')
}

export interface SubAmpel {
  status: NachweisStatus | null
  freistellungFehlt: boolean
}

export function subAmpel(nachweise: readonly NachweisKern[], heute: Date = new Date()): SubAmpel {
  return { status: gesamtStatus(nachweise, heute), freistellungFehlt: freistellungFehlt(nachweise, heute) }
}
