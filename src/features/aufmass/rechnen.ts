// Rechenregeln des Aufmaßes. Polier rechnet aus den eingegebenen Maßen,
// geprüft und verantwortet werden sie vom Betrieb.
//
// Jeder Raum ist ein Rechteck aus Länge, Breite und Höhe. Was nicht
// rechteckig ist (Nischen, Schrägen, Vorsprünge), kommt als Zuschlag in m²
// dazu, negative Zuschläge ziehen ab. Ergebnisse je Raum stehen auf zwei
// Nachkommastellen, Summen addieren die gerundeten Raumwerte, so wie man es
// auf dem Aufmaßblatt nachrechnet.

export type AbzugArt = 'tuer' | 'fenster' | 'sonstiges'

export interface AbzugMasse {
  art: AbzugArt
  breite_m: number
  hoehe_m: number
  anzahl: number
}

export interface RaumMasse {
  laenge_m: number
  breite_m: number
  hoehe_m: number
  zusatz_wand_m2: number
  zusatz_decke_m2: number
  abzuege: readonly AbzugMasse[]
}

export interface RaumErgebnis {
  /** Wandfläche ohne Abzüge, m² */
  wand_brutto: number
  /** abgezogene Öffnungen, m² */
  abzug: number
  /** Wandfläche nach Abzügen, m² */
  wand: number
  decke: number
  boden: number
  /** Raumumfang abzüglich Türbreiten, lfm (Sockelleisten) */
  umfang: number
  tueren: number
  fenster: number
}

/** VOB/C DIN 18363: Öffnungen bis zu dieser Einzelgröße werden übermessen, also nicht abgezogen. */
export const UEBERMESSEN_BIS_M2 = 2.5

const runde2 = (wert: number) => Math.round((wert + Number.EPSILON) * 100) / 100

export function raumRechnen(raum: RaumMasse, vobUebermessen = false): RaumErgebnis {
  const { laenge_m: l, breite_m: b, hoehe_m: h } = raum
  const wand_brutto = runde2(2 * (l + b) * h + raum.zusatz_wand_m2)
  let abzug = 0
  let tuerbreiten = 0
  let tueren = 0
  let fenster = 0
  for (const a of raum.abzuege) {
    const einzel = a.breite_m * a.hoehe_m
    if (!(vobUebermessen && einzel <= UEBERMESSEN_BIS_M2)) abzug += einzel * a.anzahl
    if (a.art === 'tuer') {
      tueren += a.anzahl
      tuerbreiten += a.breite_m * a.anzahl
    } else if (a.art === 'fenster') {
      fenster += a.anzahl
    }
  }
  abzug = runde2(abzug)
  const grund = l * b
  return {
    wand_brutto,
    abzug,
    wand: Math.max(0, runde2(wand_brutto - abzug)),
    decke: Math.max(0, runde2(grund + raum.zusatz_decke_m2)),
    boden: runde2(grund),
    umfang: Math.max(0, runde2(2 * (l + b) - tuerbreiten)),
    tueren,
    fenster,
  }
}

export interface AufmassSummen extends RaumErgebnis {
  raeume: number
}

export function aufmassSummen(ergebnisse: readonly RaumErgebnis[]): AufmassSummen {
  const summe = (feld: keyof RaumErgebnis) => runde2(ergebnisse.reduce((s, e) => s + e[feld], 0))
  return {
    wand_brutto: summe('wand_brutto'),
    abzug: summe('abzug'),
    wand: summe('wand'),
    decke: summe('decke'),
    boden: summe('boden'),
    umfang: summe('umfang'),
    tueren: summe('tueren'),
    fenster: summe('fenster'),
    raeume: ergebnisse.length,
  }
}

const FLAECHE = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 34.5 → "34,50" */
export function flaeche(wert: number): string {
  return FLAECHE.format(wert)
}

/** Übliche Maße als Startwert für neue Abzüge. */
export const STANDARD_ABZUG: Record<AbzugArt, { bezeichnung: string; breite_m: number; hoehe_m: number }> = {
  tuer: { bezeichnung: 'Tür', breite_m: 0.885, hoehe_m: 2.01 },
  fenster: { bezeichnung: 'Fenster', breite_m: 1.2, hoehe_m: 1.4 },
  sonstiges: { bezeichnung: 'Öffnung', breite_m: 1, hoehe_m: 1 },
}
