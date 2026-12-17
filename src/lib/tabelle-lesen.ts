// Liest Tabellen aus CSV-Dateien oder aus Excel kopiertem Text. Reine Funktionen,
// damit Kunden- und Katalog-Import dasselbe Fundament haben. Excel-Dateien
// liest `xlsx-lesen.ts` und reicht die Zeilen an `tabelleAusZeilen` weiter.

export const MAX_DATENZEILEN = 2000
export const MAX_DATEI_BYTES = 2 * 1024 * 1024

export class TabellenFehler extends Error {
  constructor(meldung: string) {
    super(meldung)
    this.name = 'TabellenFehler'
  }
}

export interface Tabelle {
  kopf: string[]
  zeilen: string[][]
}

const TRENNER = ['\t', ';', ','] as const

/** Zerlegt Text nach CSV-Regeln. maxZeilen bricht früh ab (für die Erkennung des Trennzeichens). */
function zerlegen(text: string, trenner: string, maxZeilen = Infinity): string[][] {
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let inAnfuehrung = false
  let feldAnfang = true

  const feldAbschliessen = () => {
    zeile.push(feld)
    feld = ''
    feldAnfang = true
  }
  const zeileAbschliessen = () => {
    feldAbschliessen()
    zeilen.push(zeile)
    zeile = []
  }

  for (let i = 0; i < text.length; i++) {
    const z = text[i]
    if (inAnfuehrung) {
      if (z === '"') {
        if (text[i + 1] === '"') {
          feld += '"'
          i++
        } else {
          inAnfuehrung = false
        }
      } else {
        feld += z
      }
      continue
    }
    if (z === '"' && feldAnfang) {
      inAnfuehrung = true
      feldAnfang = false
    } else if (z === trenner) {
      feldAbschliessen()
    } else if (z === '\n' || z === '\r') {
      if (z === '\r' && text[i + 1] === '\n') i++
      zeileAbschliessen()
      if (zeilen.length >= maxZeilen) return zeilen
    } else {
      feld += z
      // Leerzeichen vor einem Anführungszeichen gelten noch als Feldanfang.
      if (!/\s/.test(z)) feldAnfang = false
    }
  }
  if (feld !== '' || zeile.length > 0) zeileAbschliessen()
  return zeilen
}

const leer = (zeile: string[]) => zeile.every((z) => z.trim() === '')

/** Das Trennzeichen, bei dem die ersten Zeilen am gleichmäßigsten in mehrere Spalten zerfallen. */
function trennerErkennen(text: string): string {
  let bester: string = TRENNER[0]
  let bestePunkte = -1
  for (const t of TRENNER) {
    const probe = zerlegen(text, t, 8).filter((z) => !leer(z))
    if (probe.length === 0) continue
    const breite = probe[0].length
    const gleich = probe.filter((z) => z.length === breite).length
    const punkte = breite > 1 ? gleich * 1000 + breite : 0
    if (punkte > bestePunkte) {
      bestePunkte = punkte
      bester = t
    }
  }
  return bester
}

/** Liest CSV oder aus Excel kopierten Text. Die erste Zeile ist die Kopfzeile. */
export function tabelleLesen(text: string): Tabelle {
  if (text.length > MAX_DATEI_BYTES) {
    throw new TabellenFehler('Die Datei ist zu groß. Erlaubt sind höchstens 2 MB. Teil sie in mehrere Dateien auf.')
  }
  const sauber = text.replace(/^﻿/, '')
  if (sauber.trim() === '') throw new TabellenFehler('Da steht nichts drin. Wähle eine Datei mit Inhalt oder füge Text ein.')

  return tabelleAusZeilen(zerlegen(sauber, trennerErkennen(sauber)))
}

/** Macht aus rohen Zeilen eine Tabelle: Zellen getrimmt, leere Zeilen weg, erste Zeile als Kopf, alle gleich breit. */
export function tabelleAusZeilen(roh: string[][]): Tabelle {
  const alle = roh.map((z) => z.map((c) => c.trim())).filter((z) => !leer(z))
  if (alle.length === 0) throw new TabellenFehler('Da steht nichts drin. Wähle eine Datei mit Inhalt oder füge Text ein.')

  const [kopf, ...zeilen] = alle
  if (zeilen.length > MAX_DATENZEILEN) {
    throw new TabellenFehler(`Die Tabelle hat ${zeilen.length.toLocaleString('de-DE')} Zeilen. Erlaubt sind höchstens ${MAX_DATENZEILEN.toLocaleString('de-DE')} je Import. Teil sie in mehrere Dateien auf.`)
  }
  // Alle Zeilen auf dieselbe Breite bringen, damit nichts verrutscht.
  const breite = Math.max(kopf.length, ...zeilen.map((z) => z.length))
  const auffuellen = (z: string[]) => (z.length < breite ? [...z, ...Array<string>(breite - z.length).fill('')] : z)
  return { kopf: auffuellen(kopf), zeilen: zeilen.map(auffuellen) }
}

/** Dateiinhalt als Text: erst UTF-8 streng, sonst Windows-1252 (Excel-Export in Deutschland). */
export function dateiText(bytes: ArrayBuffer): string {
  if (bytes.byteLength > MAX_DATEI_BYTES) {
    throw new TabellenFehler('Die Datei ist zu groß. Erlaubt sind höchstens 2 MB. Teil sie in mehrere Dateien auf.')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/**
 * Zahl aus deutscher oder englischer Schreibweise: „1.234,50“, „1,234.50“, „1234.5“,
 * „12,5 %“, „49 €“. Leer oder unlesbar ergibt null. Ein einzelnes Komma ist immer
 * ein Dezimalkomma; ein einzelner Punkt mit genau drei Ziffern danach („1.800“) gilt
 * als Tausenderpunkt, wie in den Eingabefeldern der App.
 */
export function zahlLesen(text: string): number | null {
  const t = text
    .replace(/eur(o)?$/i, '')
    .replace(/[€%\s  ]/g, '')
    .replace(/^eur(o)?/i, '')
  if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(t)) return null
  const vorzeichen = t.startsWith('-') ? -1 : 1
  let z = t.replace(/^[+-]/, '')

  const punkt = z.lastIndexOf('.')
  const komma = z.lastIndexOf(',')
  if (punkt >= 0 && komma >= 0) {
    // Das hintere Zeichen ist der Dezimaltrenner, das andere der Tausendertrenner.
    const dezimal = punkt > komma ? '.' : ','
    const tausender = dezimal === '.' ? ',' : '.'
    if (z.split(dezimal).length > 2) return null
    z = z.split(tausender).join('').replace(dezimal, '.')
  } else if (komma >= 0) {
    const teile = z.split(',')
    z = teile.length > 2 ? teile.join('') : z.replace(',', '.')
  } else if (punkt >= 0) {
    const teile = z.split('.')
    if (teile.length > 2 || (/^[1-9]\d{0,2}\.\d{3}$/.test(z) && teile.length === 2)) z = teile.join('')
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(z)) return null
  const zahl = Number(z)
  return Number.isFinite(zahl) ? vorzeichen * zahl : null
}

// --- Spalten erkennen --------------------------------------------------------

/** Kopfzeile zum Vergleichen: klein, Umlaute aufgelöst, nur Buchstaben und Ziffern. */
export function kopfNormal(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

export interface Aliase {
  /** Ganze Kopfzeile (normalisiert) gleich einem dieser Wörter. */
  genau: string[]
  /** Kopfzeile enthält eines dieser Wörter (nur nehmen, wenn das Ziel noch frei ist). */
  teil?: string[]
}

/**
 * Ordnet jeder Spalte höchstens ein Ziel zu, jedes Ziel höchstens einer Spalte.
 * Erst gelten nur ganze Treffer, dann Teiltreffer in der Reihenfolge der Ziele.
 */
export function spaltenZuordnen<Z extends string>(kopf: string[], aliase: Record<Z, Aliase>): (Z | null)[] {
  const ziele = Object.keys(aliase) as Z[]
  const norm = kopf.map(kopfNormal)
  const ergebnis: (Z | null)[] = kopf.map(() => null)
  const vergeben = new Set<Z>()
  norm.forEach((n, i) => {
    if (n === '') return
    const ziel = ziele.find((z) => !vergeben.has(z) && aliase[z].genau.map(kopfNormal).includes(n))
    if (ziel) {
      ergebnis[i] = ziel
      vergeben.add(ziel)
    }
  })
  norm.forEach((n, i) => {
    if (n === '' || ergebnis[i] !== null) return
    const ziel = ziele.find((z) => !vergeben.has(z) && (aliase[z].teil ?? []).some((w) => n.includes(kopfNormal(w))))
    if (ziel) {
      ergebnis[i] = ziel
      vergeben.add(ziel)
    }
  })
  return ergebnis
}

/** Wert einer Zeile für ein Ziel, getrimmt; null bei leer oder nicht zugeordnet. */
export function zelle<Z extends string>(zeile: string[], zuordnung: (Z | null)[], ziel: Z): string | null {
  const i = zuordnung.indexOf(ziel)
  if (i < 0) return null
  const wert = (zeile[i] ?? '').trim()
  return wert === '' ? null : wert
}
