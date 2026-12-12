import type { Rolle } from '#/lib/kontext'
import { ZEITRAUM_ARTEN, type ZeitraumArt } from './zeitraum'

// Was ein Mitarbeiter am Dashboard eingestellt hat, liegt als jsonb in
// mitarbeiter_einstellungen.dashboard: { ansicht, zeitraum, aus: [kachel, …] }.
// Gelesen wird defensiv: Was nicht (mehr) bekannt ist, fällt weg.

export type Ansicht = 'baustelle' | 'buero' | 'inhaber'

export const ANSICHTEN: Record<Ansicht, { label: string; rollen: readonly Rolle[] }> = {
  baustelle: { label: 'Baustelle', rollen: ['admin', 'buero', 'monteur'] },
  buero: { label: 'Büro', rollen: ['admin', 'buero'] },
  inhaber: { label: 'Inhaber', rollen: ['admin'] },
}

const REIHENFOLGE: Ansicht[] = ['baustelle', 'buero', 'inhaber']

export function ansichtenFuer(rolle: Rolle): Ansicht[] {
  return REIHENFOLGE.filter((a) => ANSICHTEN[a].rollen.includes(rolle))
}

export function vorgabeAnsicht(rolle: Rolle): Ansicht {
  return rolle === 'admin' ? 'inhaber' : rolle === 'buero' ? 'buero' : 'baustelle'
}

interface KachelDefinition {
  ansicht: Ansicht
  label: string
  /** Wer die Kachel überhaupt bekommt; ohne Angabe jeder, der die Ansicht sieht. */
  rollen?: readonly Rolle[]
}

export const KACHELN = {
  uhr: { ansicht: 'baustelle', label: 'Stempeluhr' },
  heute: { ansicht: 'baustelle', label: 'Heute' },
  woche: { ansicht: 'baustelle', label: 'Diese Woche' },
  meine_auftraege: { ansicht: 'baustelle', label: 'Meine Aufträge' },
  aufgaben: { ansicht: 'baustelle', label: 'Meine Aufgaben', rollen: ['admin', 'buero'] },
  schnellzugriff_baustelle: { ansicht: 'baustelle', label: 'Schnellzugriffe' },
  fokus: { ansicht: 'buero', label: 'Im Fokus' },
  pipeline: { ansicht: 'buero', label: 'Pipeline und Angebotsquote' },
  forderungen_alter: { ansicht: 'buero', label: 'Forderungen nach Alter' },
  wartung: { ansicht: 'buero', label: 'Wartung' },
  schnellaktionen: { ansicht: 'buero', label: 'Schnellaktionen' },
  aktivitaeten: { ansicht: 'buero', label: 'Letzte Aktivitäten' },
  kennzahlen: { ansicht: 'inhaber', label: 'Kennzahlen im Zeitraum' },
  verlauf: { ansicht: 'inhaber', label: 'Umsatzverlauf' },
  auftraege_ampel: { ansicht: 'inhaber', label: 'Aufträge mit Ampel' },
  zahlungsmoral: { ansicht: 'inhaber', label: 'Zahlungsmoral' },
  liquiditaet: { ansicht: 'inhaber', label: 'Liquidität' },
  auslastung: { ansicht: 'inhaber', label: 'Auslastung' },
  guthaben: { ansicht: 'inhaber', label: 'Guthaben und Einbehalte' },
} as const satisfies Record<string, KachelDefinition>

export type KachelSchluessel = keyof typeof KACHELN

const BEKANNT = Object.keys(KACHELN) as KachelSchluessel[]
const alsDefinition = (k: KachelSchluessel): KachelDefinition => KACHELN[k]

/** Die Kacheln einer Ansicht, die diese Rolle bekommen kann (in fester Reihenfolge). */
export function kachelnFuer(ansicht: Ansicht, rolle: Rolle): KachelSchluessel[] {
  return BEKANNT.filter((k) => {
    const d = alsDefinition(k)
    return d.ansicht === ansicht && (!d.rollen || d.rollen.includes(rolle))
  })
}

export interface DashboardEinstellungen {
  ansicht: Ansicht
  zeitraum: ZeitraumArt
  /** ausgeblendete Kacheln */
  aus: KachelSchluessel[]
}

const istObjekt = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/**
 * Liest gespeicherte Einstellungen mit Vorgaben. Unbekannte Schlüssel,
 * unbekannte Kacheln und Ansichten, die die Rolle nicht sehen darf, werden
 * ignoriert.
 */
export function einstellungenLesen(roh: unknown, rolle: Rolle): DashboardEinstellungen {
  const o = istObjekt(roh) ? roh : {}
  const erlaubt = ansichtenFuer(rolle)
  const ansicht = erlaubt.find((a) => a === o.ansicht) ?? vorgabeAnsicht(rolle)
  const zeitraum = (Object.keys(ZEITRAUM_ARTEN) as ZeitraumArt[]).find((z) => z === o.zeitraum) ?? 'monat'
  const aus = Array.isArray(o.aus) ? BEKANNT.filter((k) => (o.aus as unknown[]).includes(k)) : []
  return { ansicht, zeitraum, aus }
}

/**
 * Das Objekt, das gespeichert wird: die bisherigen Werte bleiben erhalten
 * (auch Schlüssel, die diese Version nicht kennt), die geänderten kommen
 * obenauf.
 */
export function einstellungenSchreiben(roh: unknown, aenderung: Partial<DashboardEinstellungen>): Record<string, unknown> {
  return { ...(istObjekt(roh) ? roh : {}), ...aenderung }
}
