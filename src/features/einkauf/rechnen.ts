// Rechenregeln für Bestellungen, Lager und den Bestellvorschlag.
import type { BadgeVariante } from '#/components/ui/bausteine'

export type BestellStatus = 'entwurf' | 'bestellt' | 'teilgeliefert' | 'geliefert' | 'storniert'

export const BESTELL_STATUS: Record<BestellStatus, { label: string; badge: BadgeVariante }> = {
  entwurf: { label: 'Entwurf', badge: 'neutral' },
  bestellt: { label: 'Bestellt', badge: 'stahl' },
  teilgeliefert: { label: 'Teilgeliefert', badge: 'hinweis' },
  geliefert: { label: 'Geliefert', badge: 'erfolg' },
  storniert: { label: 'Storniert', badge: 'neutral' },
}

export interface PositionWert {
  menge: number
  ek_cents: number
  geliefert?: number
}

/** Bestellwert netto: Menge mal Einkaufspreis, je Zeile kaufmännisch gerundet. */
export function bestellwert(positionen: readonly PositionWert[]): number {
  return positionen.reduce((summe, p) => summe + Math.round(p.menge * p.ek_cents), 0)
}

/** Was von einer Position noch aussteht. Überlieferung ergibt 0, nicht minus. */
export function offeneMenge(p: { menge: number; geliefert: number }): number {
  return Math.max(0, runde3(p.menge - p.geliefert))
}

const runde3 = (wert: number) => Math.round(wert * 1000) / 1000

// --- Lager ------------------------------------------------------------------

export type LagerLage = 'leer' | 'knapp' | 'genug'

/** Leer bei null oder weniger, knapp unter der Mindestmenge. */
export function lagerLage(bestand: { menge: number; mindestmenge: number }): LagerLage {
  if (bestand.menge <= 0) return 'leer'
  if (bestand.menge < bestand.mindestmenge) return 'knapp'
  return 'genug'
}

// --- Bestellvorschlag -------------------------------------------------------

export interface Bedarf {
  katalog_id: string | null
  bezeichnung: string
  einheit: string
  menge: number
  ek_cents: number | null
}

export interface KatalogAngabe {
  kurztext: string
  einheit: string
  ek_cents: number | null
  lieferant_id: string | null
  lieferant_artikelnummer: string | null
}

export interface VorschlagZeile {
  schluessel: string
  katalog_id: string | null
  bezeichnung: string
  artikelnummer: string | null
  einheit: string
  bedarf: number
  bestellt: number
  lager: number
  vorschlag: number
  ek_cents: number
  lieferant_id: string | null
}

const frei = (bezeichnung: string, einheit: string) => `frei:${bezeichnung.trim().toLowerCase()}|${einheit.trim().toLowerCase()}`
const schluesselVon = (z: { katalog_id: string | null; bezeichnung: string; einheit: string }) => z.katalog_id ?? frei(z.bezeichnung, z.einheit)

/**
 * Was für einen Auftrag noch zu bestellen ist: kalkuliertes Material aus den
 * angenommenen Angeboten, abzüglich dessen, was für den Auftrag schon bestellt
 * ist und was im Lager liegt. Gleiche Artikel werden zusammengezogen.
 */
export function bestellvorschlag(
  bedarf: readonly Bedarf[],
  bestellt: readonly { katalog_id: string | null; bezeichnung: string; einheit: string; menge: number }[],
  lager: ReadonlyMap<string, number>,
  katalog: ReadonlyMap<string, KatalogAngabe>,
): VorschlagZeile[] {
  const zeilen = new Map<string, VorschlagZeile>()
  for (const b of bedarf) {
    const schluessel = schluesselVon(b)
    const artikel = b.katalog_id ? katalog.get(b.katalog_id) : undefined
    const zeile = zeilen.get(schluessel)
    if (zeile) {
      zeile.bedarf = runde3(zeile.bedarf + b.menge)
    } else {
      zeilen.set(schluessel, {
        schluessel,
        katalog_id: b.katalog_id,
        bezeichnung: artikel?.kurztext ?? b.bezeichnung,
        artikelnummer: artikel?.lieferant_artikelnummer ?? null,
        einheit: artikel?.einheit ?? b.einheit,
        bedarf: b.menge,
        bestellt: 0,
        lager: b.katalog_id ? Math.max(0, lager.get(b.katalog_id) ?? 0) : 0,
        vorschlag: 0,
        ek_cents: artikel?.ek_cents ?? b.ek_cents ?? 0,
        lieferant_id: artikel?.lieferant_id ?? null,
      })
    }
  }
  for (const b of bestellt) {
    const zeile = zeilen.get(schluesselVon(b))
    if (zeile) zeile.bestellt = runde3(zeile.bestellt + b.menge)
  }
  for (const zeile of zeilen.values()) {
    zeile.vorschlag = Math.max(0, runde3(zeile.bedarf - zeile.bestellt - zeile.lager))
  }
  return [...zeilen.values()].sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung, 'de'))
}

// --- Ausgabe ----------------------------------------------------------------

export interface AusgabePosition {
  artikelnummer: string | null
  bezeichnung: string
  menge: number
  einheit: string
  ek_cents: number
}

const deZahl = (wert: number, stellen: number) =>
  wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: Math.max(stellen, 3), useGrouping: false })

const csvFeld = (wert: string) => `"${wert.replace(/"/g, '""')}"`

/** Bestellung als CSV für den Großhandel: Semikolon, deutsche Zahlen, Zeilenende CRLF, mit BOM für Excel. */
export function bestellCsv(positionen: readonly AusgabePosition[]): string {
  const kopf = ['Artikelnummer', 'Bezeichnung', 'Menge', 'Einheit', 'EK je Einheit'].map(csvFeld).join(';')
  const zeilen = positionen.map((p) =>
    [csvFeld(p.artikelnummer ?? ''), csvFeld(p.bezeichnung), deZahl(p.menge, 0), csvFeld(p.einheit), deZahl(p.ek_cents / 100, 2)].join(';'),
  )
  return '﻿' + [kopf, ...zeilen].join('\r\n') + '\r\n'
}

/** Bestelltext für die E-Mail an den Lieferanten. */
export function bestellText(angaben: {
  nummer: string
  betrieb: string
  kundennummer: string | null
  liefertermin: string | null
  lieferort: string | null
  positionen: readonly AusgabePosition[]
  absender: string
}): string {
  const zeilen = angaben.positionen.map(
    (p) => `- ${deZahl(p.menge, 0)} ${p.einheit} ${p.bezeichnung}${p.artikelnummer ? ` (Art.-Nr. ${p.artikelnummer})` : ''}`,
  )
  return [
    'Guten Tag,',
    '',
    `wir bestellen (Bestellung ${angaben.nummer}${angaben.kundennummer ? `, Kundennummer ${angaben.kundennummer}` : ''}):`,
    '',
    ...zeilen,
    '',
    angaben.liefertermin ? `Gewünschter Liefertermin: ${angaben.liefertermin}` : null,
    angaben.lieferort ? `Lieferung an: ${angaben.lieferort}` : null,
    'Bitte bestätigen Sie die Bestellung kurz.',
    '',
    'Mit freundlichen Grüßen',
    angaben.absender,
    angaben.betrieb,
  ]
    .filter((z) => z !== null)
    .join('\n')
}
