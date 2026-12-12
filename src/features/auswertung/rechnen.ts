// Rechenlogik der Auswertung: Zeiträume für den Verlauf, Anteile je Kunde,
// Kennzahlen der Stunden, CSV. Ohne Datenbank und ohne Oberfläche.

const iso = (jahr: number, monat: number, tag: number) => `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`
const letzterTag = (jahr: number, monat: number) => new Date(jahr, monat, 0).getDate()

// --- Verlauf ----------------------------------------------------------------

export type VerlaufWahl = 'zwoelf' | 'jahr' | 'vorjahr' | 'zwei'

export const VERLAUF_ZEITRAEUME: Record<VerlaufWahl, string> = {
  zwoelf: 'Letzte 12 Monate',
  jahr: 'Dieses Jahr',
  vorjahr: 'Letztes Jahr',
  zwei: 'Letzte 24 Monate',
}

/** Erster Tag des ersten und letzter Tag des letzten Monats, einschließlich. */
export function verlaufZeitraum(wahl: VerlaufWahl, heute: Date = new Date()): { von: string; bis: string } {
  const jahr = heute.getFullYear()
  const monat = heute.getMonth() + 1
  const zurueck = (monate: number) => {
    const start = new Date(jahr, monat - 1 - monate, 1)
    return iso(start.getFullYear(), start.getMonth() + 1, 1)
  }
  const endeLaufend = iso(jahr, monat, letzterTag(jahr, monat))
  switch (wahl) {
    case 'zwoelf':
      return { von: zurueck(11), bis: endeLaufend }
    case 'zwei':
      return { von: zurueck(23), bis: endeLaufend }
    case 'jahr':
      // Bis zum laufenden Monat: Leere Säulen für die Zukunft sagen nichts.
      return { von: iso(jahr, 1, 1), bis: endeLaufend }
    case 'vorjahr':
      return { von: iso(jahr - 1, 1, 1), bis: iso(jahr - 1, 12, 31) }
  }
}

export interface MonatZeile {
  monat: string
  umsatz_cents: number
  auftragseingang_cents: number
  zahlungseingang_cents: number
  kosten_cents: number
  arbeitsminuten: number
}

export type Messgroesse = 'umsatz' | 'auftragseingang' | 'zahlungseingang' | 'kosten' | 'stunden'

export const MESSGROESSEN: Record<
  Messgroesse,
  {
    label: string
    feld: keyof Omit<MonatZeile, 'monat'>
    einheit: 'euro' | 'stunden'
    erklaerung: string
  }
> = {
  umsatz: {
    label: 'Umsatz',
    feld: 'umsatz_cents',
    einheit: 'euro',
    erklaerung: 'Festgeschriebene Rechnungen nach Rechnungsdatum, netto.',
  },
  auftragseingang: {
    label: 'Auftragseingang',
    feld: 'auftragseingang_cents',
    einheit: 'euro',
    erklaerung: 'Angenommene Angebote und Nachträge nach dem Tag der Annahme, netto.',
  },
  zahlungseingang: {
    label: 'Zahlungseingang',
    feld: 'zahlungseingang_cents',
    einheit: 'euro',
    erklaerung: 'Eingegangene Zahlungen nach Zahlungsdatum, brutto, ohne Skonto.',
  },
  kosten: {
    label: 'Eingangsrechnungen',
    feld: 'kosten_cents',
    einheit: 'euro',
    erklaerung: 'Rechnungen von Lieferanten nach Rechnungsdatum, netto. Löhne stecken nicht darin.',
  },
  stunden: {
    label: 'Arbeitsstunden',
    feld: 'arbeitsminuten',
    einheit: 'stunden',
    erklaerung: 'Gebuchte Arbeitszeit aller Mitarbeiter.',
  },
}

export interface VerlaufSumme {
  summe: number
  schnitt: number
  /** Monat mit dem höchsten Wert; null, wenn überall 0 steht. */
  spitze: { monat: string; wert: number } | null
}

export function verlaufSumme(zeilen: readonly MonatZeile[], feld: keyof Omit<MonatZeile, 'monat'>): VerlaufSumme {
  let summe = 0
  let spitze: VerlaufSumme['spitze'] = null
  for (const z of zeilen) {
    const wert = z[feld]
    summe += wert
    if (wert > 0 && (!spitze || wert > spitze.wert)) spitze = { monat: z.monat, wert }
  }
  return {
    summe,
    schnitt: zeilen.length === 0 ? 0 : Math.round(summe / zeilen.length),
    spitze,
  }
}

// --- Kunden -----------------------------------------------------------------

export interface KundeZeile {
  kunde_id: string
  name: string | null
  nummer: string | null
  umsatz_cents: number
  rechnungen: number
  auftraege: number
  offen_cents: number
  letzte_rechnung: string | null
}

export interface KundeMitAnteil extends KundeZeile {
  /** Anteil am Umsatz des Zeitraums in Prozent, eine Nachkommastelle; null ohne Umsatz. */
  anteil: number | null
}

/** Ab diesem Anteil eines einzelnen Kunden gibt es einen Hinweis. */
export const KLUMPEN_AB = 30

export interface KundenAuswertung {
  zeilen: KundeMitAnteil[]
  umsatz: number
  offen: number
  /** Wie viele Kunden zusammen 80 % des Umsatzes bringen. */
  achtzig: number
  /** Der größte Kunde, wenn er allein den Schwellenwert erreicht. */
  klumpen: KundeMitAnteil | null
}

export function kundenAuswertung(roh: readonly KundeZeile[]): KundenAuswertung {
  const sortiert = [...roh].sort((a, b) => b.umsatz_cents - a.umsatz_cents || (a.name ?? '').localeCompare(b.name ?? '', 'de'))
  const umsatz = sortiert.reduce((s, z) => s + Math.max(0, z.umsatz_cents), 0)
  const zeilen = sortiert.map((z) => ({
    ...z,
    anteil: umsatz > 0 && z.umsatz_cents > 0 ? Math.round((z.umsatz_cents / umsatz) * 1000) / 10 : null,
  }))
  let laufend = 0
  let achtzig = 0
  for (const z of zeilen) {
    if (umsatz === 0 || laufend >= umsatz * 0.8) break
    laufend += Math.max(0, z.umsatz_cents)
    achtzig += 1
  }
  const mitUmsatz = zeilen.filter((z) => z.umsatz_cents > 0).length
  const erster = zeilen[0]
  return {
    zeilen,
    umsatz,
    offen: zeilen.reduce((s, z) => s + z.offen_cents, 0),
    achtzig,
    // Bei ein, zwei Kunden ist ein hoher Anteil keine Nachricht.
    klumpen: erster && mitUmsatz >= 3 && (erster.anteil ?? 0) >= KLUMPEN_AB ? erster : null,
  }
}

// --- Stunden ----------------------------------------------------------------

export interface StundenZeile {
  mitarbeiter_id: string
  vorname: string
  nachname: string
  aktiv: boolean
  minuten: number
  minuten_auftrag: number
  minuten_freigegeben: number
  arbeitstage: number
  urlaubstage: number
  krankheitstage: number
}

export interface StundenKennzahl {
  /** Anteil der Zeit auf Aufträgen in Prozent, ganze Zahl; null ohne Zeiten. */
  anteilAuftrag: number | null
  /** Minuten, die noch nicht freigegeben sind. */
  offen: number
  /** Minuten je Tag mit Buchung; null ohne Arbeitstage. */
  jeTag: number | null
}

export function stundenKennzahl(z: Pick<StundenZeile, 'minuten' | 'minuten_auftrag' | 'minuten_freigegeben' | 'arbeitstage'>): StundenKennzahl {
  return {
    anteilAuftrag: z.minuten > 0 ? Math.round((z.minuten_auftrag / z.minuten) * 100) : null,
    offen: Math.max(0, z.minuten - z.minuten_freigegeben),
    jeTag: z.arbeitstage > 0 ? Math.round(z.minuten / z.arbeitstage) : null,
  }
}

export function stundenSumme(zeilen: readonly StundenZeile[]) {
  const s = {
    minuten: 0,
    minuten_auftrag: 0,
    minuten_freigegeben: 0,
    arbeitstage: 0,
    urlaubstage: 0,
    krankheitstage: 0,
  }
  for (const z of zeilen) {
    s.minuten += z.minuten
    s.minuten_auftrag += z.minuten_auftrag
    s.minuten_freigegeben += z.minuten_freigegeben
    s.arbeitstage += z.arbeitstage
    s.urlaubstage += z.urlaubstage
    s.krankheitstage += z.krankheitstage
  }
  return { ...s, ...stundenKennzahl(s) }
}

/** Minuten als Stunden mit einer Nachkommastelle, deutsch: 2355 → „39,3“. */
export function stundenZahl(minuten: number): string {
  return (Math.round(minuten / 6) / 10).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
}

// --- CSV --------------------------------------------------------------------

/**
 * CSV für Excel: Semikolon, CRLF, BOM. Felder mit Trennzeichen kommen in
 * Anführungszeichen. Texte, die Excel als Formel lesen würde, bekommen ein
 * Hochkomma davor – Kundennamen sind fremde Eingaben.
 */
export function csvText(kopf: readonly string[], reihen: readonly (readonly (string | number | null)[])[]): string {
  const feld = (wert: string | number | null) => {
    if (wert === null) return ''
    if (typeof wert === 'number') return String(wert)
    const sicher = /^[=+\-@\t\r]/.test(wert) && !/^-?\d[\d.,]*$/.test(wert) ? `'${wert}` : wert
    return /[";\r\n]/.test(sicher) ? `"${sicher.replace(/"/g, '""')}"` : sicher
  }
  return '﻿' + [kopf, ...reihen].map((r) => r.map(feld).join(';')).join('\r\n')
}
