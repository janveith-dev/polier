import type { Enums } from '#/lib/supabase'
import { zeilenSumme } from '#/lib/geld'

/** Gemeinsame Form der Positionen von Angeboten und Rechnungen. */
export interface BelegPosition {
  id: string
  sortierung: number
  art: Enums['position_art']
  kurztext: string
  langtext: string | null
  menge: number
  einheit: string
  einzelpreis_cents: number
  rabatt_prozent: number
  ust_satz: number
  leistungsart: Enums['leistungsart']
  optional?: boolean
  katalog_id: string | null
}

export type PositionAenderung = Partial<Omit<BelegPosition, 'id'>>

/** Schreibzugriffe, die das jeweilige Modul (Angebot, Rechnung) für seine Tabelle bereitstellt. */
export interface PositionenApi {
  anlegen: (werte: PositionAenderung & { sortierung: number }) => Promise<BelegPosition>
  aendern: (id: string, werte: PositionAenderung) => Promise<unknown>
  loeschen: (id: string) => Promise<unknown>
}

export interface NummerierteZeile<T extends Pick<BelegPosition, 'art'>> {
  zeile: T
  /** "1", "1.2" oder leer bei Textzeilen */
  nummer: string
}

/**
 * Positionsnummern wie auf dem Papier: Titel zählen durch (1, 2, 3),
 * Positionen darunter als 1.1, 1.2. Ohne Titel einfach 1, 2, 3.
 */
export function nummerieren<T extends Pick<BelegPosition, 'art'>>(zeilen: readonly T[]): NummerierteZeile<T>[] {
  let titel = 0
  let position = 0
  return zeilen.map((zeile) => {
    if (zeile.art === 'titel') {
      titel += 1
      position = 0
      return { zeile, nummer: String(titel) }
    }
    if (zeile.art === 'position') {
      position += 1
      return { zeile, nummer: titel > 0 ? `${titel}.${position}` : String(position) }
    }
    return { zeile, nummer: '' }
  })
}

export function positionSumme(p: Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent'>): number {
  return p.art === 'position' ? zeilenSumme(p.menge, p.einzelpreis_cents, p.rabatt_prozent) : 0
}

/** Zwischensumme je Titel: alle Positionen bis zum nächsten Titel, ohne Bedarfspositionen. */
export function titelSummen<T extends Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent' | 'optional'> & { id: string }>(
  zeilen: readonly T[],
): Map<string, number> {
  const summen = new Map<string, number>()
  let aktuell: string | null = null
  for (const z of zeilen) {
    if (z.art === 'titel') {
      aktuell = z.id
      summen.set(z.id, 0)
    } else if (z.art === 'position' && aktuell && !z.optional) {
      summen.set(aktuell, (summen.get(aktuell) ?? 0) + positionSumme(z))
    }
  }
  return summen
}

/** Nettobetrag der Lohnpositionen, für den Ausweis nach § 35a EStG. */
export function lohnanteil(zeilen: readonly Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent' | 'leistungsart' | 'optional'>[]): number {
  return zeilen.filter((z) => z.art === 'position' && z.leistungsart === 'lohn' && !z.optional).reduce((s, z) => s + positionSumme(z), 0)
}
