/** Altersklassen offener Rechnungen nach Tagen über der Fälligkeit. */
export type Altersklasse = 'nicht_faellig' | 'bis30' | 'bis60' | 'ueber60'

export const ALTERSKLASSEN: Record<Altersklasse, string> = {
  nicht_faellig: 'Noch nicht fällig',
  bis30: '1 bis 30 Tage überfällig',
  bis60: '31 bis 60 Tage überfällig',
  ueber60: 'Über 60 Tage überfällig',
}

/** Tage seit Fälligkeit. Negativ oder null heißt: noch nicht fällig. Ohne Fälligkeit 0. */
export function tageUeberfaellig(faelligAm: string | null, heute: string): number {
  if (!faelligAm) return 0
  return Math.round((Date.parse(`${heute}T00:00:00Z`) - Date.parse(`${faelligAm}T00:00:00Z`)) / 86_400_000)
}

export function altersklasse(faelligAm: string | null, heute: string): Altersklasse {
  const tage = tageUeberfaellig(faelligAm, heute)
  if (tage <= 0) return 'nicht_faellig'
  if (tage <= 30) return 'bis30'
  if (tage <= 60) return 'bis60'
  return 'ueber60'
}

export interface Posten {
  kunde_id: string
  kunde_name: string
  offen_cents: number
  faellig_am: string | null
}

export interface KundenSumme<T extends Posten> {
  kunde_id: string
  kunde_name: string
  offen_cents: number
  ueberfaellig_cents: number
  /** Tage der ältesten überfälligen Rechnung */
  aelteste_tage: number
  posten: T[]
}

/** Offene Posten je Kunde, der Kunde mit dem ältesten Rückstand zuerst. */
export function jeKunde<T extends Posten>(posten: readonly T[], heute: string): KundenSumme<T>[] {
  const kunden = new Map<string, KundenSumme<T>>()
  for (const p of posten) {
    const tage = Math.max(0, tageUeberfaellig(p.faellig_am, heute))
    const k = kunden.get(p.kunde_id) ?? { kunde_id: p.kunde_id, kunde_name: p.kunde_name, offen_cents: 0, ueberfaellig_cents: 0, aelteste_tage: 0, posten: [] }
    k.offen_cents += p.offen_cents
    if (tage > 0) k.ueberfaellig_cents += p.offen_cents
    k.aelteste_tage = Math.max(k.aelteste_tage, tage)
    k.posten.push(p)
    kunden.set(p.kunde_id, k)
  }
  return [...kunden.values()].sort((a, b) => b.aelteste_tage - a.aelteste_tage || b.offen_cents - a.offen_cents)
}
