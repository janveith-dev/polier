// Rechenkern für Belege. Alle Beträge sind ganze Cent.
//
// Die Datenbank ist die Quelle der Wahrheit (generierte Spalte gesamt_cents,
// Summen-Trigger). Diese Funktionen rechnen identisch, damit der Editor die
// Summen sofort zeigen kann. tests/db/rechenkern.test.ts prüft die Gleichheit.

export type UstSatz = 0 | 7 | 19

export interface RechenPosition {
  art: 'position' | 'titel' | 'text'
  menge: number
  einzelpreis_cents: number
  rabatt_prozent: number
  ust_satz: number
  optional?: boolean
}

export interface SteuerZeile {
  satz: number
  netto: number
  ust: number
}

export interface BelegSummen {
  /** Nettosumme nach Rabatt auf den Beleg. */
  netto: number
  ust: number
  brutto: number
  /** Summe der Positionen vor dem Rabatt auf den Beleg. */
  positionen: number
  /** Rabatt auf den Beleg in Cent (positiv). */
  rabatt: number
  jeSatz: SteuerZeile[]
}

/** Kaufmännisches Runden einer rationalen Zahl z/n: halbe Einheiten weg von null. */
function rundeBruch(zaehler: bigint, nenner: bigint): number {
  const negativ = zaehler < 0n
  const betrag = negativ ? -zaehler : zaehler
  const quotient = (betrag * 2n + nenner) / (nenner * 2n)
  return Number(negativ ? -quotient : quotient)
}

/** Gesamtpreis einer Zeile: Menge (3 Nachkommastellen) × Einzelpreis, abzüglich Rabatt. */
export function zeilenSumme(menge: number, einzelpreisCents: number, rabattProzent = 0): number {
  const mengeTausendstel = BigInt(Math.round(menge * 1000))
  const rabattHundertstel = BigInt(Math.round(rabattProzent * 100))
  const zaehler = mengeTausendstel * BigInt(Math.round(einzelpreisCents)) * (10000n - rabattHundertstel)
  return rundeBruch(zaehler, 10_000_000n)
}

/** Umsatzsteuer auf eine Nettosumme. */
export function ustBetrag(nettoCents: number, satz: number): number {
  return rundeBruch(BigInt(nettoCents) * BigInt(Math.round(satz * 100)), 10000n)
}

/** Anteil in Prozent (zwei Nachkommastellen) von einem Betrag, etwa Rabatt, Skonto oder Einbehalt. */
export function prozentVon(cents: number, prozent: number): number {
  return rundeBruch(BigInt(Math.round(cents)) * BigInt(Math.round(prozent * 100)), 10000n)
}

/**
 * Summen eines Belegs. Die Umsatzsteuer wird je Steuersatz auf die Nettosumme
 * gerechnet, nicht je Zeile (EN 16931, BR-CO-17). Bedarfs- und
 * Alternativpositionen zählen nicht. Ein Rabatt auf den Beleg geht je
 * Steuersatz von der Nettosumme ab, die Umsatzsteuer rechnet auf den Rest.
 */
export function belegSummen(positionen: readonly RechenPosition[], rabattProzent = 0): BelegSummen {
  const nettoJeSatz = new Map<number, number>()
  for (const p of positionen) {
    if (p.art !== 'position' || p.optional) continue
    const zeile = zeilenSumme(p.menge, p.einzelpreis_cents, p.rabatt_prozent)
    nettoJeSatz.set(p.ust_satz, (nettoJeSatz.get(p.ust_satz) ?? 0) + zeile)
  }
  let positionenNetto = 0
  let rabatt = 0
  const jeSatz = [...nettoJeSatz.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([satz, summe]) => {
      const nachlass = rabattProzent ? prozentVon(summe, rabattProzent) : 0
      positionenNetto += summe
      rabatt += nachlass
      const netto = summe - nachlass
      return { satz, netto, ust: ustBetrag(netto, satz) }
    })
  const netto = jeSatz.reduce((s, z) => s + z.netto, 0)
  const ust = jeSatz.reduce((s, z) => s + z.ust, 0)
  return { netto, ust, brutto: netto + ust, positionen: positionenNetto, rabatt, jeSatz }
}

const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const ZAHL2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MENGE = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 })

/** 123450 → "1.234,50 €" */
export function euro(cents: number | null | undefined): string {
  return EURO.format((cents ?? 0) / 100)
}

/** 123450 → "1.234,50" (ohne Währungszeichen, für Eingabefelder und Tabellen) */
export function betrag(cents: number | null | undefined): string {
  return ZAHL2.format((cents ?? 0) / 100)
}

export function menge(wert: number | null | undefined): string {
  return MENGE.format(wert ?? 0)
}

/**
 * Liest eine Zahleneingabe in deutscher Schreibweise: "1.234,5" → 1234.5,
 * "12,5" → 12.5, "1.800" → 1800. Ein Komma ist immer der Dezimaltrenner.
 * Ohne Komma gilt ein Punkt als Tausendertrenner, wenn danach genau drei
 * Ziffern stehen und davor keine führende Null ("1.800", "12.500.000");
 * sonst als Dezimalpunkt ("12.5", "0.125").
 */
export function zahlAusEingabe(eingabe: string): number | null {
  let text = eingabe.trim().replace(/\s|€/g, '')
  if (text === '') return null
  if (text.includes(',')) {
    text = text.replace(/\./g, '').replace(',', '.')
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '')
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return null
  const zahl = Number(text)
  return Number.isFinite(zahl) ? zahl : null
}

/** "1.234,50" → 123450 */
export function centsAusEingabe(eingabe: string): number | null {
  const zahl = zahlAusEingabe(eingabe)
  return zahl === null ? null : Math.round(zahl * 100)
}
