import type { AnfrageStatus } from './abfragen'

/**
 * Richtwerte je Stufe in Prozent: Wie oft wird aus einer Anfrage in dieser
 * Stufe ein Auftrag? Grobe Erfahrungswerte, bewusst rund. Wer es für eine
 * Anfrage besser weiß, trägt dort eine eigene Einschätzung ein.
 */
export const STUFEN_CHANCE: Record<AnfrageStatus, number> = {
  anfrage: 10,
  besichtigung: 30,
  angebot: 60,
  gewonnen: 100,
  verloren: 0,
}

interface MitChance {
  status: AnfrageStatus
  wahrscheinlichkeit: number | null
}

interface MitWert extends MitChance {
  wert_cents: number | null
}

/** Trägt die Anfrage eine eigene Einschätzung, die auch zählt? */
export function eigeneChance(a: MitChance): boolean {
  return a.wahrscheinlichkeit != null && a.status !== 'gewonnen' && a.status !== 'verloren'
}

/**
 * Wahrscheinlichkeit in Prozent. Entschiedene Anfragen stehen fest (100 oder
 * 0), sonst gilt die eigene Einschätzung, ersatzweise der Richtwert der Stufe.
 */
export function chance(a: MitChance): number {
  if (a.status === 'gewonnen') return 100
  if (a.status === 'verloren') return 0
  const eigene = a.wahrscheinlichkeit
  if (eigene == null || !Number.isFinite(eigene)) return STUFEN_CHANCE[a.status]
  return Math.min(100, Math.max(0, Math.round(eigene)))
}

/** Wert mal Wahrscheinlichkeit, auf den Cent gerundet. */
export function gewichteterWert(a: MitWert): number {
  return Math.round(((a.wert_cents ?? 0) * chance(a)) / 100)
}

export interface PipelineSumme {
  anzahl: number
  wert: number
  gewichtet: number
  ohneWert: number
}

/** Summe und gewichtete Summe einer Liste von Anfragen. */
export function pipelineSumme(liste: readonly MitWert[]): PipelineSumme {
  const s: PipelineSumme = { anzahl: 0, wert: 0, gewichtet: 0, ohneWert: 0 }
  for (const a of liste) {
    s.anzahl += 1
    s.wert += a.wert_cents ?? 0
    s.gewichtet += gewichteterWert(a)
    if (!a.wert_cents) s.ohneWert += 1
  }
  return s
}

/**
 * Liest die Eingabe im Formular: leer heißt „Richtwert nehmen“ (null), sonst
 * eine ganze Zahl von 0 bis 100. Alles andere ist ein Fehler (undefined).
 */
export function chanceLesen(eingabe: string): number | null | undefined {
  const text = eingabe.trim().replace(/\s*%$/, '')
  if (text === '') return null
  if (!/^\d{1,3}$/.test(text)) return undefined
  const zahl = Number(text)
  return zahl <= 100 ? zahl : undefined
}
