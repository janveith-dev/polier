// Rechenregeln und Bezeichnungen für Eingangsrechnungen.
import type { BadgeVariante } from '#/components/ui/bausteine'
import { ustBetrag } from '#/lib/geld'

export type ErStatus = 'neu' | 'geprueft' | 'bezahlt'

export const ER_STATUS: Record<ErStatus, { label: string; badge: BadgeVariante }> = {
  neu: { label: 'Neu', badge: 'stahl' },
  geprueft: { label: 'Geprüft', badge: 'hinweis' },
  bezahlt: { label: 'Bezahlt', badge: 'erfolg' },
}

/** Betriebskosten, wenn die Rechnung zu keinem Auftrag gehört. */
export const KATEGORIEN = {
  material: 'Material und Lager',
  fahrzeug: 'Fahrzeuge',
  werkzeug: 'Werkzeug und Geräte',
  versicherung: 'Versicherungen',
  miete: 'Miete und Nebenkosten',
  buero: 'Büro und Software',
  sonstiges: 'Sonstiges',
} as const

export type Kategorie = keyof typeof KATEGORIEN

export interface Betraege {
  netto_cents: number
  ust_cents: number
  brutto_cents: number
}

/** Netto und Satz geben Steuer und Brutto. */
export function ausNetto(nettoCents: number, satz: number): Betraege {
  const ust = ustBetrag(nettoCents, satz)
  return { netto_cents: nettoCents, ust_cents: ust, brutto_cents: nettoCents + ust }
}

/** Brutto und Satz geben Netto und Steuer. Die Summe stimmt immer auf den Cent. */
export function ausBrutto(bruttoCents: number, satz: number): Betraege {
  const netto = Math.round(bruttoCents / (1 + satz / 100))
  return { netto_cents: netto, ust_cents: bruttoCents - netto, brutto_cents: bruttoCents }
}

export type Faelligkeit = 'bezahlt' | 'ueberfaellig' | 'bald' | 'offen'

/** Bald heißt: in den nächsten sieben Tagen fällig. */
export function faelligkeit(r: { status: string; faellig_am: string | null }, heute: string): Faelligkeit {
  if (r.status === 'bezahlt') return 'bezahlt'
  if (!r.faellig_am) return 'offen'
  if (r.faellig_am < heute) return 'ueberfaellig'
  const tage = (Date.parse(r.faellig_am) - Date.parse(heute)) / 86_400_000
  return tage <= 7 ? 'bald' : 'offen'
}
