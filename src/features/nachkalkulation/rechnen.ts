import type { Enums } from '#/lib/supabase'

export type Kostenart = Enums['leistungsart']

export const KOSTENARTEN: Kostenart[] = ['lohn', 'material', 'fremd', 'geraet', 'sonstiges']

/** Was `auftrag_nachkalkulation` liefert. Alles netto in Cent. */
export interface Nachkalkulation {
  auftrag_id: string
  erloes_cents: number
  fakturiert_cents: number
  soll_lohn_cents: number
  soll_material_cents: number
  soll_fremd_cents: number
  soll_geraet_cents: number
  soll_sonstiges_cents: number
  ist_lohn_cents: number
  ist_material_cents: number
  ist_fremd_cents: number
  ist_geraet_cents: number
  ist_sonstiges_cents: number
  stunden_soll: number
  stunden_ist: number
  /** Angebotspositionen ohne Einkaufspreis (außer Lohn): fehlen im Soll. */
  ek_fehlt: number
  /** Es gibt Stunden, aber keinen Kostensatz: Lohn ist dann zu niedrig. */
  kostensatz_fehlt: boolean
}

export type Ampel = 'gruen' | 'gelb' | 'rot' | 'ohne'

/**
 * Wie das Ist zum Soll steht: bis 5 % drüber grün, bis 15 % gelb, darüber rot.
 * Ohne Soll gibt es keinen Vergleich.
 */
export function ampel(sollCents: number, istCents: number): Ampel {
  if (sollCents <= 0) return 'ohne'
  if (istCents > sollCents * 1.15) return 'rot'
  if (istCents > sollCents * 1.05) return 'gelb'
  return 'gruen'
}

/** Abweichung Ist zu Soll in Prozent, eine Nachkommastelle. Ohne Soll null. */
export function abweichung(sollCents: number, istCents: number): number | null {
  if (sollCents <= 0) return null
  return Math.round(((istCents - sollCents) / sollCents) * 1000) / 10
}

/** Anteil des Solls, der schon verbraucht ist, in ganzen Prozent. Ohne Soll null. */
export function verbraucht(sollCents: number, istCents: number): number | null {
  if (sollCents <= 0) return null
  return Math.round((istCents / sollCents) * 100)
}

/**
 * Solange ein Auftrag läuft, ist „Ist unter Soll" kein Gewinn, sondern ein
 * Zwischenstand. Fertig ist er ab „abgeschlossen".
 */
export function laeuftNoch(status: string): boolean {
  return status === 'geplant' || status === 'in_arbeit'
}

export function zeilen(n: Nachkalkulation): { art: Kostenart; soll: number; ist: number; ampel: Ampel }[] {
  return KOSTENARTEN.map((art) => {
    const soll = n[`soll_${art}_cents`]
    const ist = n[`ist_${art}_cents`]
    return { art, soll, ist, ampel: ampel(soll, ist) }
  })
}

export interface Ergebnis {
  /** Womit gerechnet wird: Auftragswert, oder das Abgerechnete, wenn es höher ist. */
  erloes: number
  soll: number
  ist: number
  /** Deckungsbeitrag nach Plan und nach Stand heute. */
  dbSoll: number
  dbIst: number
  /** Marge in Prozent vom Erlös, eine Nachkommastelle. Ohne Erlös null. */
  margeSoll: number | null
  margeIst: number | null
  ampel: Ampel
}

function marge(db: number, erloes: number): number | null {
  return erloes > 0 ? Math.round((db / erloes) * 1000) / 10 : null
}

/**
 * Deckungsbeitrag = Erlös minus Kosten. Erlös ist der Auftragswert aus den
 * angenommenen Angeboten; ist mehr abgerechnet als angeboten (oder gab es kein
 * Angebot), zählt das Abgerechnete.
 */
export function ergebnis(werte: { erloes_cents: number; fakturiert_cents: number; soll: number; ist: number }): Ergebnis {
  const erloes = Math.max(werte.erloes_cents, werte.fakturiert_cents)
  const dbSoll = erloes - werte.soll
  const dbIst = erloes - werte.ist
  return {
    erloes,
    soll: werte.soll,
    ist: werte.ist,
    dbSoll,
    dbIst,
    margeSoll: marge(dbSoll, erloes),
    margeIst: marge(dbIst, erloes),
    ampel: ampel(werte.soll, werte.ist),
  }
}

export function auftragErgebnis(n: Nachkalkulation): Ergebnis {
  const z = zeilen(n)
  return ergebnis({
    erloes_cents: n.erloes_cents,
    fakturiert_cents: n.fakturiert_cents,
    soll: z.reduce((s, x) => s + x.soll, 0),
    ist: z.reduce((s, x) => s + x.ist, 0),
  })
}

/**
 * Kosten, mit denen ein laufender Auftrag voraussichtlich endet: je Kostenart
 * das Soll, oder das Ist, wenn es schon darüber liegt.
 */
export function prognoseKosten(n: Nachkalkulation): number {
  return zeilen(n).reduce((s, x) => s + Math.max(x.soll, x.ist), 0)
}

/** Prozent mit deutschem Komma, z. B. „12,5 %“. */
export function prozent(wert: number | null): string {
  if (wert === null) return '–'
  return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
}

/** Stunden mit einer Nachkommastelle, z. B. „12,5 Std“. */
export function stunden(wert: number): string {
  return `${wert.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: 1 })} Std`
}

/** Zeitraum-Vorgaben der Auswertung als ISO-Datum (von, bis einschließlich). */
export type Zeitraum = 'monat' | 'quartal' | 'jahr' | 'vorjahr' | 'alle'

export const ZEITRAEUME: Record<Zeitraum, string> = {
  monat: 'Dieser Monat',
  quartal: 'Dieses Quartal',
  jahr: 'Dieses Jahr',
  vorjahr: 'Letztes Jahr',
  alle: 'Alles',
}

const iso = (jahr: number, monat: number, tag: number) => `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`
const letzterTag = (jahr: number, monat: number) => new Date(jahr, monat, 0).getDate()

export function zeitraum(wahl: Zeitraum, heute: Date = new Date()): { von: string | null; bis: string | null } {
  const jahr = heute.getFullYear()
  const monat = heute.getMonth() + 1
  switch (wahl) {
    case 'monat':
      return { von: iso(jahr, monat, 1), bis: iso(jahr, monat, letzterTag(jahr, monat)) }
    case 'quartal': {
      const start = Math.floor((monat - 1) / 3) * 3 + 1
      return { von: iso(jahr, start, 1), bis: iso(jahr, start + 2, letzterTag(jahr, start + 2)) }
    }
    case 'jahr':
      return { von: iso(jahr, 1, 1), bis: iso(jahr, 12, 31) }
    case 'vorjahr':
      return { von: iso(jahr - 1, 1, 1), bis: iso(jahr - 1, 12, 31) }
    case 'alle':
      return { von: null, bis: null }
  }
}
