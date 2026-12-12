import { differenceInCalendarDays, parseISO } from 'date-fns'

// Offene Forderungen nach Alter und die Liquiditätsvorschau. Beides rechnet
// mit Kalendertagen in Ortszeit: Eine Rechnung, die heute fällig wird, ist
// noch nicht überfällig (wie in dashboard_kennzahlen: faellig_am < heute).

export type Altersklasse = 'nicht_faellig' | 'tage_1_30' | 'tage_31_60' | 'ueber_60'

export const ALTERSKLASSEN: { klasse: Altersklasse; label: string }[] = [
  { klasse: 'nicht_faellig', label: 'Nicht fällig' },
  { klasse: 'tage_1_30', label: '1–30 Tage' },
  { klasse: 'tage_31_60', label: '31–60 Tage' },
  { klasse: 'ueber_60', label: 'Über 60 Tage' },
]

export interface OffeneRechnung {
  faellig_am: string | null
  forderung_cents: number | null
  bezahlt_cents: number
}

export const offenerBetrag = (r: Pick<OffeneRechnung, 'forderung_cents' | 'bezahlt_cents'>): number => (r.forderung_cents ?? 0) - r.bezahlt_cents

/**
 * Tage über Fälligkeit: positiv überfällig, 0 heute fällig, negativ noch
 * Zeit. Ohne Fälligkeitsdatum gilt die Rechnung als heute fällig.
 */
export function tageUeberfaellig(faelligAm: string | null, heute: Date): number {
  return faelligAm ? differenceInCalendarDays(heute, parseISO(faelligAm)) : 0
}

export function altersklasse(tageUeber: number): Altersklasse {
  if (tageUeber <= 0) return 'nicht_faellig'
  if (tageUeber <= 30) return 'tage_1_30'
  if (tageUeber <= 60) return 'tage_31_60'
  return 'ueber_60'
}

export interface AltersSumme {
  klasse: Altersklasse
  label: string
  anzahl: number
  cents: number
}

/** Alle vier Klassen in fester Reihenfolge, auch leere. */
export function forderungenNachAlter(rechnungen: readonly OffeneRechnung[], heute: Date): AltersSumme[] {
  const summen = ALTERSKLASSEN.map((k) => ({ ...k, anzahl: 0, cents: 0 }))
  for (const r of rechnungen) {
    const s = summen.find((x) => x.klasse === altersklasse(tageUeberfaellig(r.faellig_am, heute)))!
    s.anzahl += 1
    s.cents += offenerBetrag(r)
  }
  return summen
}

// --- Liquidität -------------------------------------------------------------

export interface OffenerPosten {
  faellig_am: string | null
  cents: number
}

export interface LiquiditaetAbschnitt {
  /** Obergrenze des Abschnitts in Tagen ab heute */
  bis: 30 | 60 | 90
  label: string
  eingang_cents: number
  ausgang_cents: number
  /** davon schon überfällig (nur im ersten Abschnitt) */
  eingang_ueberfaellig_cents: number
  ausgang_ueberfaellig_cents: number
  saldo_cents: number
  kumuliert_cents: number
}

export interface Liquiditaet {
  abschnitte: LiquiditaetAbschnitt[]
  /** fällig nach mehr als 90 Tagen, nicht in den Abschnitten */
  spaeter_eingang_cents: number
  spaeter_ausgang_cents: number
}

const ABSCHNITTE: { bis: 30 | 60 | 90; label: string }[] = [
  { bis: 30, label: 'Bis 30 Tage' },
  { bis: 60, label: '31 bis 60 Tage' },
  { bis: 90, label: '61 bis 90 Tage' },
]

/**
 * Erwartete Eingänge (offene Ausgangsrechnungen) gegen offene
 * Eingangsrechnungen, sortiert nach Fälligkeit. Überfälliges zählt in den
 * ersten Abschnitt. Eine Vorschau aus offenen Posten, kein Kontostand.
 */
export function liquiditaet(eingaenge: readonly OffenerPosten[], ausgaenge: readonly OffenerPosten[], heute: Date): Liquiditaet {
  const abschnitte: LiquiditaetAbschnitt[] = ABSCHNITTE.map((a) => ({
    ...a,
    eingang_cents: 0,
    ausgang_cents: 0,
    eingang_ueberfaellig_cents: 0,
    ausgang_ueberfaellig_cents: 0,
    saldo_cents: 0,
    kumuliert_cents: 0,
  }))
  let spaeterEin = 0
  let spaeterAus = 0
  const einordnen = (posten: readonly OffenerPosten[], seite: 'eingang' | 'ausgang') => {
    for (const p of posten) {
      const tage = -tageUeberfaellig(p.faellig_am, heute)
      const abschnitt = abschnitte.find((a) => tage <= a.bis)
      if (!abschnitt) {
        if (seite === 'eingang') spaeterEin += p.cents
        else spaeterAus += p.cents
        continue
      }
      abschnitt[`${seite}_cents`] += p.cents
      if (tage < 0) abschnitt[`${seite}_ueberfaellig_cents`] += p.cents
    }
  }
  einordnen(eingaenge, 'eingang')
  einordnen(ausgaenge, 'ausgang')
  let summe = 0
  for (const a of abschnitte) {
    a.saldo_cents = a.eingang_cents - a.ausgang_cents
    summe += a.saldo_cents
    a.kumuliert_cents = summe
  }
  return { abschnitte, spaeter_eingang_cents: spaeterEin, spaeter_ausgang_cents: spaeterAus }
}
