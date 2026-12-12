import { euro, menge, prozentVon } from '#/lib/geld'
import { datum } from '#/lib/format'
import { MAHNSTUFEN, RECHNUNG_TYPEN } from '#/lib/status'
import type { SummenZeile } from '#/features/belege/beleg-blatt'

// Reine Rechenlogik rund um Skonto, Einbehalt, Gutschrift und Verlauf.
// Alle Beträge in ganzen Cent. Die Datenbank prüft die Grenzen, hier steht,
// was die Oberfläche vorschlägt und anzeigt.

type Typ = 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | 'storno'

// --- Skonto ------------------------------------------------------------------

/**
 * Höchster Skontoabzug, den die Datenbank zulässt: Prozent von der Forderung,
 * abzüglich dessen, was schon als Skonto gebucht ist.
 */
export function skontoRest(forderungCents: number, skontoProzent: number, schonGebuchtCents: number): number {
  if (skontoProzent <= 0 || forderungCents <= 0) return 0
  return Math.max(prozentVon(forderungCents, skontoProzent) - schonGebuchtCents, 0)
}

/**
 * Vorschlag für den Skontoabzug: der vereinbarte Anteil, höchstens der offene Betrag.
 * Ist noch nichts gezahlt, ist das offener Betrag × Prozent. Hat der Kunde schon
 * den Rest überwiesen, bleibt genau der Abzug übrig, der ihm zusteht.
 */
export function skontoVorschlag(p: { forderung_cents: number; offen_cents: number; skonto_prozent: number; skonto_gebucht_cents: number }): number {
  return Math.min(skontoRest(p.forderung_cents, p.skonto_prozent, p.skonto_gebucht_cents), Math.max(p.offen_cents, 0))
}

/** Ist die Skontofrist zum gegebenen Tag (ISO) abgelaufen? Ohne Frist: nein. */
export function skontoAbgelaufen(skontoBis: string | null | undefined, tag: string): boolean {
  return Boolean(skontoBis) && tag > (skontoBis as string)
}

// --- Einbehalt ---------------------------------------------------------------

export function einbehaltOffen(r: { einbehalt_cents: number; einbehalt_bezahlt_cents: number }): number {
  return Math.max(r.einbehalt_cents - r.einbehalt_bezahlt_cents, 0)
}

export type EinbehaltStand = 'keiner' | 'offen' | 'ueberfaellig' | 'bezahlt'

export function einbehaltStand(r: { einbehalt_cents: number; einbehalt_bezahlt_cents: number; einbehalt_faellig_am: string | null }, heute: string): EinbehaltStand {
  if (r.einbehalt_cents <= 0) return 'keiner'
  if (einbehaltOffen(r) === 0) return 'bezahlt'
  return r.einbehalt_faellig_am && r.einbehalt_faellig_am < heute ? 'ueberfaellig' : 'offen'
}

/** Einbehalt, den die Entwurfs-Vorschau zeigt: Prozent von Brutto abzüglich Abschlägen. */
export function einbehaltVorschau(brutto: number, abschlaege: number, prozent: number): number {
  return prozent > 0 ? Math.max(prozentVon(brutto - abschlaege, prozent), 0) : 0
}

// --- Gutschrift --------------------------------------------------------------

/** Offenes Guthaben einer Gutschrift als positiver Betrag. */
export function guthaben(r: { typ: Typ; forderung_cents: number | null; bezahlt_cents: number }): number {
  if (r.typ !== 'gutschrift') return 0
  return Math.max(-((r.forderung_cents ?? 0) - r.bezahlt_cents), 0)
}

/** Forderung, die der Kunde noch zahlen muss (nie negativ, Gutschriften zählen nicht). */
export function forderungOffen(r: { typ: Typ; forderung_cents: number | null; bezahlt_cents: number }): number {
  if (r.typ === 'gutschrift') return 0
  return Math.max((r.forderung_cents ?? 0) - r.bezahlt_cents, 0)
}

const STATUS_GUTSCHRIFT: Record<string, { label: string; variante: 'stahl' | 'hinweis' | 'erfolg' | 'neutral' }> = {
  offen: { label: 'Guthaben offen', variante: 'stahl' },
  teilbezahlt: { label: 'Teils ausgeglichen', variante: 'hinweis' },
  bezahlt: { label: 'Ausgeglichen', variante: 'erfolg' },
}

/** Beschriftung des Status einer Gutschrift, sonst null (dann gilt der übliche Status). */
export function gutschriftStatus(r: { typ: Typ; status: string }) {
  return r.typ === 'gutschrift' ? (STATUS_GUTSCHRIFT[r.status] ?? null) : null
}

// --- Papier -------------------------------------------------------------------

/** Beschriftungen im Kopf des Blatts je Rechnungsart. */
export function blattBeschriftung(typ: Typ) {
  switch (typ) {
    case 'gutschrift':
      return { nummer: 'Gutschrift Nr.', datum: 'Gutschriftsdatum', betrag: 'Gutschriftsbetrag' }
    case 'teil':
      return { nummer: 'Teilrechnung Nr.', datum: 'Rechnungsdatum', betrag: 'Betrag dieser Teilrechnung' }
    case 'storno':
      return { nummer: 'Rechnung Nr.', datum: 'Rechnungsdatum', betrag: 'Stornobetrag' }
    default:
      return { nummer: 'Rechnung Nr.', datum: 'Rechnungsdatum', betrag: 'Rechnungsbetrag' }
  }
}

export interface SummenEingabe {
  typ: Typ
  netto: number
  brutto: number
  jeSatz: { satz: number; ust: number }[]
  abschlaege_netto_cents: number
  abschlaege_ust_cents: number
  einbehalt_cents: number
  einbehalt_faellig_am?: string | null
  einbehalt_prozent?: number | null
  forderung: number
  bezahlt_cents: number
}

/** Die Summenzeilen unter den Positionen. */
export function summenZeilen(e: SummenEingabe): SummenZeile[] {
  const label = blattBeschriftung(e.typ).betrag
  const abschlaege = e.abschlaege_netto_cents + e.abschlaege_ust_cents
  const abzuege = abschlaege !== 0 || e.einbehalt_cents > 0
  const zeilen: SummenZeile[] = [
    { label: 'Summe netto', cents: e.netto },
    ...e.jeSatz.filter((s) => s.satz > 0).map((s) => ({ label: `zzgl. ${s.satz} % Umsatzsteuer`, cents: s.ust, gedaempft: true })),
    { label: abschlaege !== 0 ? 'Gesamtleistung brutto' : label, cents: e.brutto, stark: !abzuege },
  ]
  if (abschlaege !== 0) {
    zeilen.push(
      { label: 'abzüglich Abschlagsrechnungen netto', cents: -e.abschlaege_netto_cents, gedaempft: true },
      { label: 'abzüglich darin enthaltene Umsatzsteuer', cents: -e.abschlaege_ust_cents, gedaempft: true },
    )
  }
  if (e.einbehalt_cents > 0) {
    const anteil = e.einbehalt_prozent && e.einbehalt_prozent > 0 ? ` ${menge(e.einbehalt_prozent)} %` : ''
    const frist = e.einbehalt_faellig_am ? `, fällig am ${datum(e.einbehalt_faellig_am)}` : ''
    zeilen.push({ label: `abzüglich Sicherheitseinbehalt${anteil}${frist}`, cents: -e.einbehalt_cents, gedaempft: true })
  }
  if (abzuege) zeilen.push({ label: e.typ === 'storno' ? label : 'Noch zu zahlen', cents: e.forderung, stark: true })

  if (e.typ === 'gutschrift') {
    if (e.bezahlt_cents !== 0) {
      zeilen.push(
        { label: 'bereits verrechnet oder erstattet', cents: e.bezahlt_cents, gedaempft: true },
        { label: 'Offenes Guthaben', cents: Math.min(e.forderung - e.bezahlt_cents, 0), stark: true },
      )
    }
  } else if (e.typ !== 'storno' && e.bezahlt_cents > 0) {
    zeilen.push({ label: 'bereits gezahlt', cents: -e.bezahlt_cents, gedaempft: true }, { label: 'Offener Betrag', cents: Math.max(e.forderung - e.bezahlt_cents, 0), stark: true })
  }
  return zeilen
}

/** Skonto-Satz für die Zahlungsaufforderung, oder null (kein Skonto, Frist vorbei, nichts offen). */
export function skontoSatz(p: { skonto_prozent?: number | null; skonto_bis?: string | null; forderung: number; offen: number; heute: string }): string | null {
  const prozent = p.skonto_prozent ?? 0
  if (prozent <= 0 || !p.skonto_bis || p.offen <= 0 || p.heute > p.skonto_bis) return null
  const abzug = Math.min(prozentVon(p.forderung, prozent), p.offen)
  return `Bei Zahlung bis zum ${datum(p.skonto_bis)} ${menge(prozent)} % Skonto: ${euro(p.offen - abzug)}`
}

/** Hinweis statt Zahlungsaufforderung bei einer Gutschrift. */
export const GUTSCHRIFT_HINWEIS = 'Den Gutschriftsbetrag verrechnen wir mit offenen Rechnungen oder erstatten ihn Ihnen. Bitte überweisen Sie nichts.'

// --- Zahlungen -----------------------------------------------------------------

export const ZAHLARTEN: Record<string, string> = {
  ueberweisung: 'Überweisung',
  bar: 'Bar',
  karte: 'Karte',
  lastschrift: 'Lastschrift',
  online: 'Online',
  sonstiges: 'Sonstiges',
  skonto: 'Skontoabzug',
  einbehalt: 'Einbehalt',
  verrechnung: 'Verrechnung',
}

// --- Verlauf -------------------------------------------------------------------

const FELDER: Record<string, string> = {
  titel: 'Titel',
  datum: 'Rechnungsdatum',
  leistung_von: 'Leistung von',
  leistung_bis: 'Leistung bis',
  zahlungsziel_tage: 'Zahlungsziel',
  faellig_am: 'Fälligkeit',
  bestellreferenz: 'Bestellnummer',
  leitweg_id: 'Leitweg-ID',
  vortext: 'Einleitung',
  nachtext: 'Schlusstext',
  reverse_charge: 'Steuerschuldumkehr',
  skonto_prozent: 'Skonto',
  skonto_tage: 'Skontofrist',
  skonto_bis: 'Skontofrist',
  einbehalt_prozent: 'Sicherheitseinbehalt',
  einbehalt_cents: 'Sicherheitseinbehalt',
  einbehalt_faellig_am: 'Fälligkeit des Einbehalts',
  lohnanteil_zeigen: 'Lohnanteil nach § 35a',
  kunde_id: 'Kunde',
  auftrag_id: 'Auftrag',
  empfaenger: 'Empfänger',
  absender: 'Absender',
  nummer: 'Rechnungsnummer',
  typ: 'Art der Rechnung',
  mahnstufe: 'Mahnstufe',
  letzte_mahnung_am: 'Datum der letzten Mahnung',
  abschlaege_netto_cents: 'Abschlagsabzug',
  abschlaege_ust_cents: 'Abschlagsabzug',
  festgeschrieben_am: 'Festschreibung',
  bezug_rechnung_id: 'Bezug',
  storno_von_id: 'Bezug',
}

/** Geänderte Spalten als lesbare, doppelfreie Namen. Unbekannte Spalten fallen weg. */
export function feldNamen(felder: unknown): string[] {
  if (!Array.isArray(felder)) return []
  return [...new Set(felder.map((f) => FELDER[String(f)]).filter((n): n is string => Boolean(n)))]
}

export interface VerlaufZeile {
  zeit: string
  wer: string
  ereignis: string
  details: unknown
}

function zahlungsText(d: Record<string, unknown>): { betrag: number; art: string; tag: string } {
  return { betrag: Number(d.betrag_cents ?? 0), art: String(d.art ?? ''), tag: typeof d.datum === 'string' ? ` am ${datum(d.datum)}` : '' }
}

/** Ein Satz je Ereignis, ohne technische Namen. */
export function verlaufSatz(zeile: Pick<VerlaufZeile, 'ereignis' | 'details'>): string {
  const d = (zeile.details && typeof zeile.details === 'object' ? zeile.details : {}) as Record<string, unknown>
  switch (zeile.ereignis) {
    case 'angelegt': {
      const typ = RECHNUNG_TYPEN[d.typ as Typ] ?? 'Rechnung'
      return `${typ} als Entwurf angelegt`
    }
    case 'geloescht':
      return 'Entwurf gelöscht'
    case 'festgeschrieben':
      return d.nummer ? `Festgeschrieben als ${String(d.nummer)}` : 'Festgeschrieben'
    case 'storniert':
      return 'Storniert'
    case 'mahnung': {
      const stufe = Number(d.mahnstufe)
      return MAHNSTUFEN[stufe] ? `${MAHNSTUFEN[stufe]} erstellt` : 'Mahnung erstellt'
    }
    case 'geaendert': {
      const namen = feldNamen(d.felder)
      return namen.length ? `Geändert: ${namen.join(', ')}` : 'Angaben geändert'
    }
    case 'zahlung':
    case 'zahlung_geloescht':
    case 'zahlung_geaendert': {
      const { betrag, art, tag } = zahlungsText(d)
      const summe = euro(Math.abs(betrag))
      const was =
        art === 'skonto'
          ? 'Skontoabzug'
          : art === 'einbehalt'
            ? 'Einbehalt'
            : art === 'verrechnung'
              ? betrag < 0
                ? 'Verrechnung mit Rechnung'
                : 'Verrechnung mit Gutschrift'
              : betrag < 0
                ? 'Auszahlung'
                : 'Zahlung'
      const zusatz = art && !['skonto', 'einbehalt', 'verrechnung'].includes(art) && ZAHLARTEN[art] ? ` (${ZAHLARTEN[art]})` : ''
      const verb = zeile.ereignis === 'zahlung' ? 'gebucht' : zeile.ereignis === 'zahlung_geloescht' ? 'entfernt' : 'geändert'
      return `${was} ${verb}: ${summe}${zusatz}${tag}`
    }
    default:
      return 'Angaben geändert'
  }
}
