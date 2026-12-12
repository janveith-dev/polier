// Rechenregeln der Tagesroute: in welcher Reihenfolge die Stopps stehen und
// wie daraus die Adresse für Google Maps wird.

export interface RoutenTermin {
  id: string
  beginn: string
}

/** Nach Uhrzeit. Bei gleichem Beginn entscheidet die ID, damit die Reihenfolge stabil bleibt. */
export function nachUhrzeit<T extends RoutenTermin>(termine: readonly T[]): T[] {
  return termine.slice().sort((a, b) => new Date(a.beginn).getTime() - new Date(b.beginn).getTime() || a.id.localeCompare(b.id))
}

/**
 * Stopps in der gespeicherten Reihenfolge. Termine, die seit dem Speichern
 * dazugekommen sind, hängen nach Uhrzeit hinten an; gelöschte fallen weg.
 * Ohne gespeicherte Reihenfolge gilt die Uhrzeit.
 */
export function routeOrdnen<T extends RoutenTermin>(termine: readonly T[], gespeichert: readonly string[] | null | undefined): T[] {
  const zeitlich = nachUhrzeit(termine)
  if (!gespeichert || gespeichert.length === 0) return zeitlich
  const jeId = new Map(zeitlich.map((t) => [t.id, t]))
  const geordnet: T[] = []
  for (const id of gespeichert) {
    const termin = jeId.get(id)
    if (!termin) continue
    geordnet.push(termin)
    // Steht eine ID doppelt in der Liste, zählt das erste Vorkommen.
    jeId.delete(id)
  }
  return [...geordnet, ...zeitlich.filter((t) => jeId.has(t.id))]
}

/** Schiebt den Eintrag an der Stelle `index` eins nach oben (-1) oder unten (1). */
export function verschieben<T>(liste: readonly T[], index: number, richtung: -1 | 1): T[] {
  const ziel = index + richtung
  if (index < 0 || index >= liste.length || ziel < 0 || ziel >= liste.length) return liste.slice()
  const neu = liste.slice()
  ;[neu[index], neu[ziel]] = [neu[ziel], neu[index]]
  return neu
}

export function gleicheFolge(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

/**
 * Was in die Datenbank kommt: die Reihenfolge, oder eine leere Liste, wenn sie
 * der Uhrzeit entspricht. Dann sortieren sich spätere Termine von selbst ein.
 */
export function zuSpeichern(reihenfolge: readonly string[], zeitlich: readonly string[]): string[] {
  return gleicheFolge(reihenfolge, zeitlich) ? [] : reihenfolge.slice()
}

/** Google Maps nimmt in einer Adresse ein Ziel und höchstens neun Zwischenstopps. */
export const MAPS_MAX_STOPPS = 10

export interface MapsRoute {
  /** null, wenn kein Stopp eine Adresse hat */
  url: string | null
  /** Stopps ohne Adresse: Sie fehlen in der Route. */
  ohneAdresse: string[]
  /** Stopps mit Adresse, die nicht mehr in die Route gepasst haben. */
  zuViele: string[]
}

/**
 * Adresse für Google Maps mit allen Stopps in der gegebenen Reihenfolge. Der
 * letzte Stopp ist das Ziel, die davor sind Zwischenstopps. Ohne Start nimmt
 * Google den eigenen Standort.
 */
export function mapsRoute(start: string | null | undefined, stopps: readonly { id: string; adresse: string | null | undefined }[]): MapsRoute {
  const mit = stopps.filter((s) => (s.adresse ?? '').trim() !== '')
  const ohneAdresse = stopps.filter((s) => (s.adresse ?? '').trim() === '').map((s) => s.id)
  const gefahren = mit.slice(0, MAPS_MAX_STOPPS)
  const zuViele = mit.slice(MAPS_MAX_STOPPS).map((s) => s.id)
  if (gefahren.length === 0) return { url: null, ohneAdresse, zuViele }

  const adressen = gefahren.map((s) => (s.adresse ?? '').trim())
  const ziel = adressen[adressen.length - 1]
  const zwischen = adressen.slice(0, -1)
  const teile = ['api=1']
  const von = (start ?? '').trim()
  if (von) teile.push(`origin=${encodeURIComponent(von)}`)
  teile.push(`destination=${encodeURIComponent(ziel)}`)
  // Zwischenstopps trennt Google mit dem senkrechten Strich, kodiert als %7C.
  if (zwischen.length > 0) teile.push(`waypoints=${zwischen.map(encodeURIComponent).join('%7C')}`)
  teile.push('travelmode=driving')
  return { url: `https://www.google.com/maps/dir/?${teile.join('&')}`, ohneAdresse, zuViele }
}
