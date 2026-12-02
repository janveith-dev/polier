import type { AufmassSummen, RaumErgebnis } from './rechnen'

// Blitzangebot: aus Aufmaß und Katalog werden Angebotspositionen. Jede
// gewählte Leistung bekommt ihre Menge aus einer Größe des Aufmaßes.

export type Mengenquelle = 'wand' | 'decke' | 'boden' | 'umfang' | 'tueren' | 'fenster' | 'raeume' | 'fest'

export const MENGENQUELLEN: Record<Mengenquelle, string> = {
  wand: 'Wandfläche',
  decke: 'Deckenfläche',
  boden: 'Bodenfläche',
  umfang: 'Umfang (ohne Türen)',
  tueren: 'Anzahl Türen',
  fenster: 'Anzahl Fenster',
  raeume: 'Anzahl Räume',
  fest: 'Feste Menge',
}

/** Quellen, die sich je Raum aufteilen lassen. */
const JE_RAUM: readonly Mengenquelle[] = ['wand', 'decke', 'boden', 'umfang', 'tueren', 'fenster']

export interface KatalogLeistung {
  id: string
  kurztext: string
  langtext: string | null
  einheit: string
  preis_cents: number
  ust_satz: number
  leistungsart: 'lohn' | 'material' | 'fremd' | 'geraet' | 'sonstiges'
}

/** Vorschlag, woher die Menge einer Leistung kommt: aus Einheit und Bezeichnung. */
export function quelleVorschlagen(k: Pick<KatalogLeistung, 'kurztext' | 'einheit'>): Mengenquelle {
  const text = k.kurztext.toLowerCase()
  const einheit = k.einheit.trim().toLowerCase()
  if (einheit === 'm²' || einheit === 'm2' || einheit === 'qm') {
    if (/decke/.test(text)) return 'decke'
    if (/boden|estrich|teppich|laminat|parkett|fliesen/.test(text) && !/wand/.test(text)) return 'boden'
    return 'wand'
  }
  if (einheit === 'lfm' || einheit === 'm') return 'umfang'
  if (einheit === 'stk' || einheit === 'stück') {
    if (/tür/.test(text)) return 'tueren'
    if (/fenster/.test(text)) return 'fenster'
  }
  return 'fest'
}

export interface BlitzAuswahl {
  leistung: KatalogLeistung
  quelle: Mengenquelle
  /** Menge bei fester Menge */
  menge?: number
}

export interface BlitzRaum {
  bezeichnung: string
  ergebnis: RaumErgebnis
}

export interface BlitzPosition {
  art: 'position' | 'titel'
  kurztext: string
  langtext?: string | null
  menge?: number
  einheit?: string
  einzelpreis_cents?: number
  ust_satz?: number
  leistungsart?: KatalogLeistung['leistungsart']
  katalog_id?: string
}

function menge(quelle: Mengenquelle, e: RaumErgebnis | AufmassSummen, fest: number | undefined, raeume: number): number {
  if (quelle === 'fest') return fest ?? 1
  if (quelle === 'raeume') return raeume
  return e[quelle]
}

function position(a: BlitzAuswahl, mengeWert: number, standardUst: number): BlitzPosition {
  return {
    art: 'position',
    kurztext: a.leistung.kurztext,
    langtext: a.leistung.langtext,
    menge: mengeWert,
    einheit: a.leistung.einheit,
    einzelpreis_cents: a.leistung.preis_cents,
    // Weist der Betrieb keine Umsatzsteuer aus, gilt das auch für Katalogleistungen.
    ust_satz: standardUst === 0 ? 0 : a.leistung.ust_satz,
    leistungsart: a.leistung.leistungsart,
    katalog_id: a.leistung.id,
  }
}

/**
 * Positionen für das Angebot. Ohne Gliederung eine Position je Leistung über
 * die Summe aller Räume. Mit Gliederung ein Titel je Raum mit den Leistungen,
 * die dort eine Menge haben; Leistungen ohne Raumbezug folgen unter „Allgemein".
 */
export function blitzPositionen(raeume: readonly BlitzRaum[], summen: AufmassSummen, auswahl: readonly BlitzAuswahl[], optionen: { jeRaum: boolean; standardUst: number }): BlitzPosition[] {
  if (!optionen.jeRaum) {
    return auswahl.map((a) => position(a, menge(a.quelle, summen, a.menge, summen.raeume), optionen.standardUst)).filter((p) => (p.menge ?? 0) !== 0)
  }
  const positionen: BlitzPosition[] = []
  const raumbezogen = auswahl.filter((a) => JE_RAUM.includes(a.quelle))
  const allgemein = auswahl.filter((a) => !JE_RAUM.includes(a.quelle))
  raeume.forEach((raum, i) => {
    const zeilen = raumbezogen.map((a) => position(a, menge(a.quelle, raum.ergebnis, a.menge, 1), optionen.standardUst)).filter((p) => (p.menge ?? 0) !== 0)
    if (zeilen.length === 0) return
    positionen.push({ art: 'titel', kurztext: raum.bezeichnung.trim() || `Raum ${i + 1}` }, ...zeilen)
  })
  const rest = allgemein.map((a) => position(a, menge(a.quelle, summen, a.menge, summen.raeume), optionen.standardUst)).filter((p) => (p.menge ?? 0) !== 0)
  if (rest.length > 0) {
    if (positionen.length > 0) positionen.push({ art: 'titel', kurztext: 'Allgemein' })
    positionen.push(...rest)
  }
  return positionen
}
