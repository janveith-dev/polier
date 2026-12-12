// Stunden und Material eines Tagesberichts. Beides kommt als jsonb aus der
// Datenbank: als Vorschau (Entwurf) oder als festgehaltener Stand (abgeschlossen).
// Hier wird es in feste Typen gelesen; was nicht passt, fällt weg.

export interface BerichtZeit {
  name: string
  beginn: string
  ende: string
  pause_minuten: number
  minuten: number
  taetigkeit: string | null
}

export interface BerichtMaterial {
  bezeichnung: string
  menge: number
  einheit: string
}

export interface BerichtInhalt {
  zeiten: BerichtZeit[]
  material: BerichtMaterial[]
  minuten: number
}

export const LEERER_INHALT: BerichtInhalt = { zeiten: [], material: [], minuten: 0 }

const istObjekt = (wert: unknown): wert is Record<string, unknown> => typeof wert === 'object' && wert !== null && !Array.isArray(wert)
const zahl = (wert: unknown): number => (typeof wert === 'number' && Number.isFinite(wert) ? wert : 0)
const text = (wert: unknown): string => (typeof wert === 'string' ? wert : '')

export function inhaltLesen(json: unknown): BerichtInhalt {
  if (!istObjekt(json)) return LEERER_INHALT
  const zeiten: BerichtZeit[] = []
  for (const z of Array.isArray(json.zeiten) ? json.zeiten : []) {
    if (!istObjekt(z) || typeof z.beginn !== 'string' || typeof z.ende !== 'string') continue
    zeiten.push({
      name: text(z.name).trim() || 'Ohne Namen',
      beginn: z.beginn,
      ende: z.ende,
      pause_minuten: zahl(z.pause_minuten),
      minuten: zahl(z.minuten),
      taetigkeit: text(z.taetigkeit).trim() || null,
    })
  }
  const material: BerichtMaterial[] = []
  for (const m of Array.isArray(json.material) ? json.material : []) {
    if (!istObjekt(m) || text(m.bezeichnung).trim() === '') continue
    material.push({ bezeichnung: text(m.bezeichnung).trim(), menge: zahl(m.menge), einheit: text(m.einheit).trim() })
  }
  // Die Summe steht dabei. Fehlt sie, zählt, was in den Zeilen steht.
  const minuten = typeof json.minuten === 'number' ? zahl(json.minuten) : zeiten.reduce((s, z) => s + z.minuten, 0)
  return { zeiten, material, minuten }
}

/** Stunden je Person, in der Reihenfolge des ersten Auftretens. */
export function minutenJePerson(zeiten: readonly BerichtZeit[]): { name: string; minuten: number }[] {
  const summen = new Map<string, number>()
  for (const z of zeiten) summen.set(z.name, (summen.get(z.name) ?? 0) + z.minuten)
  return [...summen.entries()].map(([name, minuten]) => ({ name, minuten }))
}
