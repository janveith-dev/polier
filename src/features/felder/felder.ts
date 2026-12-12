import { datum } from '#/lib/format'
import { menge } from '#/lib/geld'

// Eigene Felder: Der Betrieb legt fest, was er an Kunden, Objekten und
// Aufträgen zusätzlich festhalten will. Hier stehen nur die Regeln (rein,
// ohne Browser und ohne Datenbank): Schlüssel bilden, Eingaben in den
// richtigen Typ bringen, Werte anzeigen.

export type FeldBereich = 'kunde' | 'objekt' | 'auftrag'
export type FeldTyp = 'text' | 'zahl' | 'datum' | 'ja_nein' | 'auswahl'
export type FeldWert = string | number | boolean | null

export interface FeldDefinition {
  schluessel: string
  bezeichnung: string
  typ: string
  optionen: unknown
  sortierung: number
  aktiv: boolean
  bereich: string
}

export const FELD_BEREICHE: Record<FeldBereich, { label: string; text: string }> = {
  kunde: { label: 'Kunden', text: 'Zum Beispiel Hausverwaltung, Zahlungsart oder Schlüssel hinterlegt.' },
  objekt: { label: 'Objekte', text: 'Zum Beispiel Wohnfläche, Heizungsart oder Zugang.' },
  auftrag: { label: 'Aufträge', text: 'Zum Beispiel Gerüst gestellt, Farbton oder Versicherungsnummer.' },
}
export const FELD_BEREICH_FOLGE: FeldBereich[] = ['kunde', 'objekt', 'auftrag']

export const FELD_TYPEN: Record<FeldTyp, string> = {
  text: 'Text',
  zahl: 'Zahl',
  datum: 'Datum',
  ja_nein: 'Ja / Nein',
  auswahl: 'Auswahl',
}

export const FELDER_JE_BEREICH = 30
export const OPTIONEN_HOECHSTENS = 50

const UMLAUTE: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/**
 * Schlüssel aus der Bezeichnung: klein, ohne Umlaute, nur a–z, 0–9 und
 * Unterstrich, beginnt mit einem Buchstaben. Ist er schon vergeben, kommt
 * eine Zahl dahinter. Der Schlüssel bleibt danach, wie er ist.
 */
export function schluesselAus(bezeichnung: string, vergeben: readonly string[]): string {
  let basis = bezeichnung
    .toLowerCase()
    .replace(/[äöüß]/g, (z) => UMLAUTE[z])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!/^[a-z]/.test(basis)) basis = `feld_${basis}`.replace(/_+$/, '')
  basis = basis.slice(0, 36).replace(/_+$/, '') || 'feld'
  if (!vergeben.includes(basis)) return basis
  for (let n = 2; ; n++) {
    const kandidat = `${basis}_${n}`
    if (!vergeben.includes(kandidat)) return kandidat
  }
}

/** Auswahlwerte aus einem Textfeld: eine je Zeile, ohne Leeres und ohne Doppelte. */
export function optionenLesen(text: string): string[] {
  const gesehen = new Set<string>()
  const aus: string[] = []
  for (const zeile of text.split('\n')) {
    const wert = zeile.trim()
    if (!wert || gesehen.has(wert.toLowerCase())) continue
    gesehen.add(wert.toLowerCase())
    aus.push(wert)
  }
  return aus
}

export function optionenVon(feld: Pick<FeldDefinition, 'optionen'>): string[] {
  return Array.isArray(feld.optionen) ? feld.optionen.filter((o): o is string => typeof o === 'string') : []
}

/** Die Felder eines Bereichs in ihrer Reihenfolge. */
export function felderDesBereichs<T extends Pick<FeldDefinition, 'bereich' | 'sortierung' | 'bezeichnung' | 'aktiv'>>(alle: readonly T[], bereich: FeldBereich, nurAktive = true): T[] {
  return alle
    .filter((f) => f.bereich === bereich && (!nurAktive || f.aktiv))
    .sort((a, b) => a.sortierung - b.sortierung || a.bezeichnung.localeCompare(b.bezeichnung, 'de'))
}

const ISO_DATUM = /^\d{4}-\d{2}-\d{2}$/

/** Bringt eine Eingabe in den Typ des Felds. Leer oder unpassend wird zu null. */
export function wertBereinigen(feld: Pick<FeldDefinition, 'typ' | 'optionen'>, roh: unknown): FeldWert {
  if (roh === null || roh === undefined) return null
  switch (feld.typ as FeldTyp) {
    case 'zahl': {
      const zahl = typeof roh === 'number' ? roh : typeof roh === 'string' && roh.trim() !== '' ? Number(roh.trim().replace(',', '.')) : NaN
      return Number.isFinite(zahl) ? zahl : null
    }
    case 'ja_nein':
      if (typeof roh === 'boolean') return roh
      return roh === 'ja' ? true : roh === 'nein' ? false : null
    case 'datum':
      return typeof roh === 'string' && ISO_DATUM.test(roh) ? roh : null
    case 'auswahl':
      return typeof roh === 'string' && optionenVon(feld).includes(roh) ? roh : null
    default: {
      const text = typeof roh === 'string' ? roh.trim() : typeof roh === 'number' ? String(roh) : ''
      return text === '' ? null : text.slice(0, 500)
    }
  }
}

/** Der Wert, wie er auf der Seite steht. Ohne Angabe: null. */
export function wertAnzeigen(feld: Pick<FeldDefinition, 'typ'>, wert: unknown): string | null {
  if (wert === null || wert === undefined || wert === '') return null
  switch (feld.typ as FeldTyp) {
    case 'zahl':
      return typeof wert === 'number' ? menge(wert) : String(wert)
    case 'ja_nein':
      return wert === true ? 'Ja' : wert === false ? 'Nein' : String(wert)
    case 'datum':
      return typeof wert === 'string' && ISO_DATUM.test(wert) ? datum(wert) : String(wert)
    default:
      return String(wert)
  }
}

/** Die gespeicherten Werte als flaches Objekt; alles andere wird wie „nichts“ behandelt. */
export function werteLesen(roh: unknown): Record<string, FeldWert> {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {}
  const aus: Record<string, FeldWert> = {}
  for (const [k, v] of Object.entries(roh)) {
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') aus[k] = v
  }
  return aus
}

/**
 * Neue Eingaben in die gespeicherten Werte einsetzen. Was zu keinem der
 * bearbeiteten Felder gehört (ausgeblendete Felder, alte Schlüssel), bleibt
 * stehen. Ein geleertes Feld verschwindet aus dem Objekt.
 */
export function werteZusammenfuehren(vorhanden: unknown, felder: readonly Pick<FeldDefinition, 'schluessel' | 'typ' | 'optionen'>[], eingaben: Record<string, unknown>): Record<string, FeldWert> {
  const aus = werteLesen(vorhanden)
  for (const f of felder) {
    const wert = wertBereinigen(f, eingaben[f.schluessel])
    if (wert === null) delete aus[f.schluessel]
    else aus[f.schluessel] = wert
  }
  return aus
}
