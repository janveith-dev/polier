import { formelRechnen, type FormelGroessen } from './formel'
import type { BlitzPosition, KatalogLeistung, Mengenquelle } from './blitz'
import type { RaumErgebnis, RaumMasse } from './rechnen'

// Leistungen je Raum: Jede Zeile nennt eine Leistung und die Quelle ihrer
// Menge. Die Menge selbst wird nicht gespeichert, sie folgt den Maßen.

export type ZeilenQuelle = 'wand' | 'decke' | 'boden' | 'umfang' | 'tueren' | 'fenster' | 'anzahl' | 'formel'

export const ZEILEN_QUELLEN: Record<ZeilenQuelle, string> = {
  wand: 'Wandfläche',
  decke: 'Deckenfläche',
  boden: 'Grundfläche',
  umfang: 'Umfang (ohne Türen)',
  tueren: 'Anzahl Türen',
  fenster: 'Anzahl Fenster',
  anzahl: 'Zählung',
  formel: 'Formel',
}

/** Der Vorschlag des Blitzangebots, übersetzt für eine Raumzeile. */
export function zeilenQuelle(vorschlag: Mengenquelle): ZeilenQuelle {
  return vorschlag === 'fest' || vorschlag === 'raeume' ? 'anzahl' : vorschlag
}

export interface ZeilenAngaben {
  quelle: ZeilenQuelle
  anzahl: number
  formel: string | null
}

export function formelGroessen(raum: RaumMasse, ergebnis: RaumErgebnis): FormelGroessen {
  return {
    laenge: raum.laenge_m,
    breite: raum.breite_m,
    hoehe: raum.hoehe_m,
    wand: ergebnis.wand,
    decke: ergebnis.decke,
    boden: ergebnis.boden,
    umfang: ergebnis.umfang,
    tueren: ergebnis.tueren,
    fenster: ergebnis.fenster,
  }
}

const runde3 = (wert: number) => Math.round((wert + Number.EPSILON) * 1000) / 1000

/** Menge einer Zeile aus den Maßen ihres Raums. Bei einer Formel, die sich nicht rechnen lässt, steht der Grund dabei. */
export function zeilenMenge(zeile: ZeilenAngaben, raum: RaumMasse, ergebnis: RaumErgebnis): { menge: number; fehler?: string } {
  if (zeile.quelle === 'anzahl') return { menge: Math.max(0, runde3(zeile.anzahl)) }
  if (zeile.quelle === 'formel') {
    const r = formelRechnen(zeile.formel ?? '', formelGroessen(raum, ergebnis))
    return r.ok ? { menge: r.wert } : { menge: 0, fehler: r.fehler }
  }
  return { menge: ergebnis[zeile.quelle] }
}

export interface AngebotsZeile {
  katalog_id: string | null
  kurztext: string
  einheit: string
  menge: number
}

export interface ZeilenRaum {
  bezeichnung: string
  zeilen: readonly AngebotsZeile[]
}

function position(zeile: AngebotsZeile, mengeWert: number, katalog: ReadonlyMap<string, KatalogLeistung>, standardUst: number): BlitzPosition {
  const leistung = zeile.katalog_id ? katalog.get(zeile.katalog_id) : undefined
  if (!leistung) {
    // Freie Zeile oder Leistung, die es im Katalog nicht mehr gibt: Der Preis wird im Angebot nachgetragen.
    return { art: 'position', kurztext: zeile.kurztext.trim(), menge: mengeWert, einheit: zeile.einheit.trim(), einzelpreis_cents: 0, ust_satz: standardUst, leistungsart: 'lohn' }
  }
  return {
    art: 'position',
    kurztext: leistung.kurztext,
    langtext: leistung.langtext,
    menge: mengeWert,
    einheit: leistung.einheit,
    einzelpreis_cents: leistung.preis_cents,
    // Weist der Betrieb keine Umsatzsteuer aus, gilt das auch für Katalogleistungen.
    ust_satz: standardUst === 0 ? 0 : leistung.ust_satz,
    leistungsart: leistung.leistungsart,
    katalog_id: leistung.id,
  }
}

const schluessel = (zeile: AngebotsZeile, katalog: ReadonlyMap<string, KatalogLeistung>) =>
  zeile.katalog_id && katalog.has(zeile.katalog_id) ? `k:${zeile.katalog_id}` : `f:${zeile.kurztext.trim().toLowerCase()}|${zeile.einheit.trim().toLowerCase()}`

/**
 * Angebotspositionen aus den Raumzeilen. Mit Gliederung ein Titel je Raum mit
 * seinen Zeilen. Ohne Gliederung steht jede Leistung einmal mit der Summe über
 * alle Räume da, in der Reihenfolge, in der sie zuerst vorkommt. Zeilen ohne
 * Menge fallen weg.
 */
export function zeilenPositionen(raeume: readonly ZeilenRaum[], katalog: ReadonlyMap<string, KatalogLeistung>, optionen: { jeRaum: boolean; standardUst: number }): BlitzPosition[] {
  if (optionen.jeRaum) {
    const positionen: BlitzPosition[] = []
    raeume.forEach((raum, i) => {
      const zeilen = raum.zeilen.filter((z) => z.menge > 0).map((z) => position(z, z.menge, katalog, optionen.standardUst))
      if (zeilen.length === 0) return
      positionen.push({ art: 'titel', kurztext: raum.bezeichnung.trim() || `Raum ${i + 1}` }, ...zeilen)
    })
    return positionen
  }
  const summen = new Map<string, { zeile: AngebotsZeile; menge: number }>()
  for (const raum of raeume) {
    for (const zeile of raum.zeilen) {
      if (!(zeile.menge > 0)) continue
      const s = schluessel(zeile, katalog)
      const bisher = summen.get(s)
      if (bisher) bisher.menge = runde3(bisher.menge + zeile.menge)
      else summen.set(s, { zeile, menge: zeile.menge })
    }
  }
  return [...summen.values()].map((s) => position(s.zeile, s.menge, katalog, optionen.standardUst))
}

/** Leistungen über alle Räume, für die Übersicht und das Aufmaßblatt. */
export function zeilenSummen(raeume: readonly ZeilenRaum[]): { kurztext: string; einheit: string; menge: number; raeume: number }[] {
  const summen = new Map<string, { kurztext: string; einheit: string; menge: number; raeume: number }>()
  for (const raum of raeume) {
    const gesehen = new Set<string>()
    for (const zeile of raum.zeilen) {
      const s = zeile.katalog_id ? `k:${zeile.katalog_id}` : `f:${zeile.kurztext.trim().toLowerCase()}|${zeile.einheit.trim().toLowerCase()}`
      const bisher = summen.get(s) ?? { kurztext: zeile.kurztext, einheit: zeile.einheit, menge: 0, raeume: 0 }
      bisher.menge = runde3(bisher.menge + zeile.menge)
      if (!gesehen.has(s)) bisher.raeume += 1
      gesehen.add(s)
      summen.set(s, bisher)
    }
  }
  return [...summen.values()]
}
