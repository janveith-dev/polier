// Fachlogik der Protokolle. Felder, Werte und Mängel liegen als jsonb in der
// Datenbank und kommen dort nur als `Json` an. Die Lesefunktionen hier machen
// daraus feste Typen und werfen weg, was nicht passt, statt zu stolpern.

import { datum } from '#/lib/format'

export const FELD_TYPEN = ['text', 'zahl', 'ja_nein', 'auswahl', 'datum', 'notiz'] as const
export type FeldTyp = (typeof FELD_TYPEN)[number]

export const FELD_TYP_NAMEN: Record<FeldTyp, string> = {
  text: 'Text',
  zahl: 'Zahl',
  ja_nein: 'Ja / Nein',
  auswahl: 'Auswahl',
  datum: 'Datum',
  notiz: 'Notiz (mehrzeilig)',
}

export interface ProtokollFeld {
  schluessel: string
  label: string
  typ: FeldTyp
  /** nur bei Zahl */
  einheit?: string
  /** nur bei Auswahl */
  optionen?: string[]
  pflicht?: boolean
  abschnitt?: string
}

export type ProtokollWert = string | number | boolean
export type ProtokollWerte = Record<string, ProtokollWert>

export interface ProtokollMangel {
  id: string
  beschreibung: string
  /** ISO-Datum */
  frist?: string
  behoben: boolean
  /** Verweis auf die Zeile in `maengel`, wenn der Mangel am Auftrag angelegt wurde */
  mangel_id?: string
}

const ISO_DATUM = /^\d{4}-\d{2}-\d{2}$/

function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return typeof wert === 'object' && wert !== null && !Array.isArray(wert)
}

function text(wert: unknown): string | undefined {
  return typeof wert === 'string' && wert.trim() !== '' ? wert.trim() : undefined
}

/**
 * Liest die Feldliste einer Vorlage oder eines Protokolls. Einträge ohne
 * Schlüssel oder Label und doppelte Schlüssel fallen weg, ein unbekannter Typ
 * wird zu Text, damit das Feld sichtbar bleibt.
 */
export function felderLesen(json: unknown): ProtokollFeld[] {
  if (!Array.isArray(json)) return []
  const gesehen = new Set<string>()
  const felder: ProtokollFeld[] = []
  for (const eintrag of json) {
    if (!istObjekt(eintrag)) continue
    const schluessel = text(eintrag.schluessel)
    const label = text(eintrag.label)
    if (!schluessel || !label || gesehen.has(schluessel)) continue
    gesehen.add(schluessel)
    const typ: FeldTyp = FELD_TYPEN.includes(eintrag.typ as FeldTyp) ? (eintrag.typ as FeldTyp) : 'text'
    const feld: ProtokollFeld = { schluessel, label, typ }
    const einheit = text(eintrag.einheit)
    if (typ === 'zahl' && einheit) feld.einheit = einheit
    if (typ === 'auswahl') {
      feld.optionen = Array.isArray(eintrag.optionen) ? [...new Set(eintrag.optionen.map(text).filter((o): o is string => o !== undefined))] : []
    }
    if (eintrag.pflicht === true) feld.pflicht = true
    const abschnitt = text(eintrag.abschnitt)
    if (abschnitt) feld.abschnitt = abschnitt
    felder.push(feld)
  }
  return felder
}

/** Liest die Werte eines Protokolls. Nur Text, endliche Zahlen und Ja/Nein bleiben. */
export function werteLesen(json: unknown): ProtokollWerte {
  if (!istObjekt(json)) return {}
  const werte: ProtokollWerte = {}
  for (const [schluessel, wert] of Object.entries(json)) {
    if (typeof wert === 'string' || typeof wert === 'boolean' || (typeof wert === 'number' && Number.isFinite(wert))) werte[schluessel] = wert
  }
  return werte
}

/** Liest die Mängelliste eines Protokolls. Einträge ohne id oder Beschreibung fallen weg. */
export function maengelLesen(json: unknown): ProtokollMangel[] {
  if (!Array.isArray(json)) return []
  const gesehen = new Set<string>()
  const maengel: ProtokollMangel[] = []
  for (const eintrag of json) {
    if (!istObjekt(eintrag)) continue
    const id = text(eintrag.id)
    const beschreibung = text(eintrag.beschreibung)
    if (!id || !beschreibung || gesehen.has(id)) continue
    gesehen.add(id)
    const mangel: ProtokollMangel = { id, beschreibung, behoben: eintrag.behoben === true }
    if (typeof eintrag.frist === 'string' && ISO_DATUM.test(eintrag.frist)) mangel.frist = eintrag.frist
    const mangelId = text(eintrag.mangel_id)
    if (mangelId) mangel.mangel_id = mangelId
    maengel.push(mangel)
  }
  return maengel
}

/** Ist das Feld ausgefüllt? „Nein“ und die Zahl 0 sind Antworten, Leerzeichen nicht. */
export function istGefuellt(feld: Pick<ProtokollFeld, 'typ'>, wert: ProtokollWert | null | undefined): boolean {
  switch (feld.typ) {
    case 'ja_nein':
      return typeof wert === 'boolean'
    case 'zahl':
      return typeof wert === 'number' && Number.isFinite(wert)
    case 'datum':
      return typeof wert === 'string' && ISO_DATUM.test(wert)
    default:
      return typeof wert === 'string' && wert.trim() !== ''
  }
}

/** Pflichtfelder, die noch nicht ausgefüllt sind, in der Reihenfolge der Vorlage. */
export function pflichtfelderOffen(felder: readonly ProtokollFeld[], werte: ProtokollWerte): ProtokollFeld[] {
  return felder.filter((f) => f.pflicht === true && !istGefuellt(f, werte[f.schluessel]))
}

export interface Abschnitt {
  /** null für Felder ohne Abschnitt */
  titel: string | null
  felder: ProtokollFeld[]
}

/**
 * Gruppiert Felder nach Abschnitt. Die Abschnitte stehen in der Reihenfolge,
 * in der sie zum ersten Mal vorkommen; verstreute Felder desselben Abschnitts
 * landen zusammen.
 */
export function abschnitte(felder: readonly ProtokollFeld[]): Abschnitt[] {
  const gruppen = new Map<string, Abschnitt>()
  for (const feld of felder) {
    const titel = feld.abschnitt?.trim() || null
    const schluessel = titel ?? ''
    const gruppe = gruppen.get(schluessel) ?? { titel, felder: [] }
    gruppe.felder.push(feld)
    gruppen.set(schluessel, gruppe)
  }
  return [...gruppen.values()]
}

const ZAHL = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 6 })

/** 6.5 → "6,5" */
export function zahlText(wert: number): string {
  return ZAHL.format(wert)
}

/** Wert als Text für Lesemodus und Druck: Ja/Nein, Zahl mit Einheit, Datum deutsch. Leer, wenn nichts eingetragen ist. */
export function wertText(feld: Pick<ProtokollFeld, 'typ' | 'einheit'>, wert: ProtokollWert | null | undefined): string {
  if (!istGefuellt(feld, wert)) return ''
  switch (feld.typ) {
    case 'ja_nein':
      return wert === true ? 'Ja' : 'Nein'
    case 'zahl':
      return feld.einheit ? `${zahlText(wert as number)} ${feld.einheit}` : zahlText(wert as number)
    case 'datum':
      return datum(wert as string)
    default:
      return (wert as string).trim()
  }
}

/**
 * Räumt Werte vor dem Speichern auf: nur Schlüssel, die es als Feld gibt, und
 * nur Werte, die zum Typ passen. Leere Texte fallen weg.
 */
export function werteBereinigen(felder: readonly ProtokollFeld[], werte: ProtokollWerte): ProtokollWerte {
  const sauber: ProtokollWerte = {}
  for (const feld of felder) {
    const wert = werte[feld.schluessel]
    if (istGefuellt(feld, wert)) sauber[feld.schluessel] = wert
  }
  return sauber
}

export function offeneMaengel(maengel: readonly ProtokollMangel[]): number {
  return maengel.filter((m) => !m.behoben).length
}

/** Titel für die Mängelliste des Auftrags: erste Zeile der Beschreibung, höchstens 80 Zeichen. */
export function mangelTitel(beschreibung: string, laenge = 80): string {
  const zeile = (beschreibung.split('\n').find((z) => z.trim() !== '') ?? '').trim().replace(/\s+/g, ' ')
  if (zeile.length <= laenge) return zeile
  const gekuerzt = zeile.slice(0, laenge - 1)
  const wortgrenze = gekuerzt.lastIndexOf(' ')
  return `${(wortgrenze > laenge * 0.6 ? gekuerzt.slice(0, wortgrenze) : gekuerzt).trimEnd()}…`
}

// --- Vorlagen bearbeiten -------------------------------------------------------

/** "Prüfdruck (bar)" → "pruefdruck_bar" */
export function schluesselRoh(label: string): string {
  return label
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
    .replace(/_+$/, '')
}

/**
 * Schlüssel für ein neues Feld: aus dem Label, eindeutig gegenüber den
 * vorhandenen. Bestehende Felder behalten ihren Schlüssel, auch wenn das Label
 * später anders heißt; sonst verlören begonnene Protokolle ihre Werte.
 */
export function schluesselAus(label: string, vergeben: Iterable<string>): string {
  const belegt = new Set(vergeben)
  const basis = schluesselRoh(label) || 'feld'
  if (!belegt.has(basis)) return basis
  for (let n = 2; ; n++) {
    const kandidat = `${basis}_${n}`
    if (!belegt.has(kandidat)) return kandidat
  }
}

/** "Wasser, Druckluft , ,Inertgas" → ["Wasser", "Druckluft", "Inertgas"] */
export function optionenAusText(eingabe: string): string[] {
  return [...new Set(eingabe.split(/[,;\n]/).map((o) => o.trim()).filter(Boolean))]
}

/** Ein Feld im Vorlagen-Editor. Neue Felder haben noch keinen Schlüssel. */
export interface FeldEntwurf {
  schluessel: string | null
  label: string
  typ: FeldTyp
  einheit: string
  optionen: string
  pflicht: boolean
  abschnitt: string
}

export function entwurfAus(feld: ProtokollFeld): FeldEntwurf {
  return {
    schluessel: feld.schluessel,
    label: feld.label,
    typ: feld.typ,
    einheit: feld.einheit ?? '',
    optionen: (feld.optionen ?? []).join(', '),
    pflicht: feld.pflicht === true,
    abschnitt: feld.abschnitt ?? '',
  }
}

export type FelderErgebnis = { ok: true; felder: ProtokollFeld[] } | { ok: false; fehler: string; index: number }

/**
 * Macht aus den Zeilen des Editors die Feldliste für die Datenbank. Prüft,
 * was ein ausfüllbares Protokoll braucht, und vergibt Schlüssel für neue Felder.
 */
export function felderAusEntwurf(entwuerfe: readonly FeldEntwurf[]): FelderErgebnis {
  const vergeben = new Set(entwuerfe.map((e) => e.schluessel).filter((s): s is string => Boolean(s)))
  const felder: ProtokollFeld[] = []
  for (const [index, e] of entwuerfe.entries()) {
    const label = e.label.trim()
    if (!label) return { ok: false, index, fehler: `Feld ${index + 1} hat noch keine Bezeichnung.` }
    const feld: ProtokollFeld = { schluessel: e.schluessel ?? schluesselAus(label, vergeben), label, typ: e.typ }
    vergeben.add(feld.schluessel)
    if (e.typ === 'zahl' && e.einheit.trim()) feld.einheit = e.einheit.trim()
    if (e.typ === 'auswahl') {
      feld.optionen = optionenAusText(e.optionen)
      if (feld.optionen.length < 2) return { ok: false, index, fehler: `„${label}“ braucht mindestens zwei Optionen, durch Komma getrennt.` }
    }
    if (e.pflicht) feld.pflicht = true
    if (e.abschnitt.trim()) feld.abschnitt = e.abschnitt.trim()
    felder.push(feld)
  }
  return { ok: true, felder }
}
