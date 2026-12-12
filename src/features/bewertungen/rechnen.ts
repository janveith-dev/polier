export interface BewertungKern {
  sterne: number | null
  abgegeben_am: string | null
  google_geklickt_am: string | null
}

export interface Kennzahlen {
  /** Abgegebene Bewertungen */
  anzahl: number
  /** Durchschnitt der Sterne, null ohne Bewertung */
  durchschnitt: number | null
  /** Anzahl je Sterne, Index 0 = 5 Sterne bis Index 4 = 1 Stern */
  verteilung: { sterne: number; anzahl: number }[]
  /** Angefragt, noch nicht beantwortet */
  offen: number
  /** Nach der Bewertung zu Google weitergegangen */
  google: number
}

export function kennzahlen(zeilen: readonly BewertungKern[]): Kennzahlen {
  const verteilung = [5, 4, 3, 2, 1].map((sterne) => ({ sterne, anzahl: 0 }))
  let summe = 0
  let anzahl = 0
  let offen = 0
  let google = 0
  for (const z of zeilen) {
    if (z.abgegeben_am === null || z.sterne === null) {
      offen += 1
      continue
    }
    const eintrag = verteilung.find((v) => v.sterne === z.sterne)
    if (!eintrag) continue
    eintrag.anzahl += 1
    anzahl += 1
    summe += z.sterne
    if (z.google_geklickt_am) google += 1
  }
  return { anzahl, durchschnitt: anzahl === 0 ? null : summe / anzahl, verteilung, offen, google }
}

/** 4,6 statt 4.6; ohne Bewertung ein Strich. */
export function durchschnittText(wert: number | null): string {
  return wert === null ? '–' : wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}
