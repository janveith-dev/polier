import type { BadgeVariante } from '#/components/ui/bausteine'

// Freigabe der Zeiten in drei Schritten. Die Regeln selbst stehen im Trigger
// der Datenbank; hier steht, was die Oberfläche daraus anbietet.

export type ZeitStatus = 'offen' | 'eingereicht' | 'freigegeben'

export const ZEIT_STATUS: Record<ZeitStatus, { label: string; variante: BadgeVariante }> = {
  offen: { label: 'Offen', variante: 'neutral' },
  eingereicht: { label: 'Eingereicht', variante: 'stahl' },
  freigegeben: { label: 'Freigegeben', variante: 'erfolg' },
}

export const ZEIT_STATUS_FOLGE: readonly ZeitStatus[] = ['offen', 'eingereicht', 'freigegeben']

/** Die Spalte ist Text mit Check-Constraint. Alles Unbekannte behandeln wir wie offen. */
export function zeitStatus(status: string): ZeitStatus {
  return status === 'eingereicht' || status === 'freigegeben' ? status : 'offen'
}

interface ZeitKern {
  mitarbeiter_id: string
  ende: string | null
  minuten: number | null
  status: string
}

/** Was „Woche einreichen“ mitnimmt: eigene, offene Einträge. Eine laufende Uhr bleibt draußen. */
export function einreichbar<T extends ZeitKern>(zeiten: readonly T[], mitarbeiterId: string): T[] {
  return zeiten.filter((z) => z.mitarbeiter_id === mitarbeiterId && zeitStatus(z.status) === 'offen' && z.ende !== null)
}

/** Was das Büro freigeben kann: alles Beendete, das noch nicht freigegeben ist. */
export function freigebbar(z: Pick<ZeitKern, 'ende' | 'status'>): boolean {
  return z.ende !== null && zeitStatus(z.status) !== 'freigegeben'
}

/** Minuten je Status. Laufende Uhren haben noch keine Dauer und zählen nicht. */
export function summenJeStatus(zeiten: readonly Pick<ZeitKern, 'minuten' | 'status'>[]): Record<ZeitStatus, number> {
  const summen: Record<ZeitStatus, number> = { offen: 0, eingereicht: 0, freigegeben: 0 }
  for (const z of zeiten) summen[zeitStatus(z.status)] += z.minuten ?? 0
  return summen
}

/** Anzahl der Einträge je Status, für die Reiter. */
export function anzahlJeStatus(zeiten: readonly Pick<ZeitKern, 'status'>[]): Record<ZeitStatus, number> {
  const anzahl: Record<ZeitStatus, number> = { offen: 0, eingereicht: 0, freigegeben: 0 }
  for (const z of zeiten) anzahl[zeitStatus(z.status)] += 1
  return anzahl
}

/**
 * Warum sich ein Eintrag gerade nicht ändern lässt, als ein Satz für den
 * Dialog. null: Er lässt sich ändern.
 */
export function sperrgrund(status: string, buero: boolean): string | null {
  const s = zeitStatus(status)
  if (s === 'freigegeben') {
    return buero
      ? 'Die Zeit ist freigegeben und steht fest. Nimm die Freigabe zurück, wenn du etwas ändern willst.'
      : 'Die Zeit ist freigegeben und steht fest. Stimmt etwas nicht, sag im Büro Bescheid.'
  }
  if (s === 'eingereicht' && !buero) return 'Die Zeit liegt beim Büro. Hol sie zurück, wenn du noch etwas ändern willst.'
  return null
}

interface PositionKern {
  id: string
  leistungsart: string
}

/**
 * Positionen, auf die man Zeit bucht: alles außer reinem Material. Die schon
 * gewählte Position bleibt in der Liste, auch wenn sie Material ist.
 */
export function zeitPositionen<T extends PositionKern>(positionen: readonly T[], gewaehlt?: string | null): T[] {
  return positionen.filter((p) => p.leistungsart !== 'material' || p.id === gewaehlt)
}

/** Ist die Menge der Position in Stunden angegeben? Nur dann gibt es ein Soll in Stunden. */
export function istStundenEinheit(einheit: string | null | undefined): boolean {
  return /^(std|h|stunde|stunden)\.?$/i.test((einheit ?? '').trim())
}
