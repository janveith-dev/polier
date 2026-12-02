// Kontoauszug als CSV lesen und Zahlungseingänge offenen Rechnungen zuordnen.
// Banken liefern unterschiedliche Spalten, Trennzeichen und Vorspannzeilen.
// Gelesen wird deshalb nach Spaltennamen, nicht nach Position.

export interface Umsatz {
  /** ISO-Datum der Buchung */
  datum: string
  /** Eingang positiv, Ausgang negativ */
  betrag_cents: number
  name: string | null
  iban: string | null
  verwendungszweck: string | null
  /** Schlüssel gegen doppelten Import derselben Zeile */
  referenz: string
}

export interface Leseergebnis {
  umsaetze: Umsatz[]
  /** Zeilen mit Inhalt, die sich nicht lesen ließen */
  uebersprungen: number
  /** Vorgemerkte Umsätze: noch nicht gebucht, deshalb ausgelassen */
  vorgemerkt: number
  fehler?: string
}

/** Dateiinhalt als Text. Sparkassen und Volksbanken liefern Windows-1252, andere UTF-8. */
export function textAusDatei(inhalt: ArrayBuffer): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(inhalt)
  } catch {
    text = new TextDecoder('windows-1252').decode(inhalt)
  }
  return text.replace(/^﻿/, '')
}

/** CSV in Zeilen und Felder zerlegen. Kennt Anführungszeichen, auch mit Trennzeichen und Umbruch darin. */
export function csvZeilen(text: string, trenner: string): string[][] {
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let inAnfuehrung = false
  for (let i = 0; i < text.length; i++) {
    const z = text[i]
    if (inAnfuehrung) {
      if (z === '"') {
        if (text[i + 1] === '"') {
          feld += '"'
          i++
        } else inAnfuehrung = false
      } else feld += z
    } else if (z === '"' && feld === '') {
      inAnfuehrung = true
    } else if (z === trenner) {
      zeile.push(feld)
      feld = ''
    } else if (z === '\n' || z === '\r') {
      if (z === '\r' && text[i + 1] === '\n') i++
      zeile.push(feld)
      zeilen.push(zeile)
      zeile = []
      feld = ''
    } else feld += z
  }
  if (feld !== '' || zeile.length > 0) {
    zeile.push(feld)
    zeilen.push(zeile)
  }
  return zeilen
}

/** Spaltenname vergleichbar machen: klein, Umlaute aufgelöst, nur Buchstaben und Ziffern. */
export function schluessel(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '')
}

const DATUM_SPALTEN = ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'bookingdate', 'belegdatum', 'valutadatum', 'valuta', 'wertstellung', 'wertstellungvaluta', 'valuedate']
const BETRAG_SPALTEN = ['betrag', 'betrageur', 'betragineur', 'betrageuro', 'umsatz', 'umsatzineur', 'umsatzeur', 'amounteur', 'amount']
const KEIN_NAME = /iban|bic|blz|bankleitzahl|konto|glaeubiger|mandat|referenz|bank/

/** Betrag in Cent. Versteht „1.234,56“, „1,234.56“, „12,5“, „100-“ und Währungszeichen. */
export function betragLesen(text: string): number | null {
  let t = text.replace(/[\s ]|€|EUR/gi, '')
  if (t === '') return null
  let vorzeichen = 1
  if (t.endsWith('-')) {
    vorzeichen = -1
    t = t.slice(0, -1)
  } else if (t.startsWith('-')) {
    vorzeichen = -1
    t = t.slice(1)
  } else if (t.startsWith('+')) t = t.slice(1)
  if (!/^[\d.,]+$/.test(t)) return null
  const komma = t.lastIndexOf(',')
  const punkt = t.lastIndexOf('.')
  let ganz: string
  let rest = ''
  if (komma >= 0 && punkt >= 0) {
    const dezimal = Math.max(komma, punkt)
    ganz = t.slice(0, dezimal)
    rest = t.slice(dezimal + 1)
  } else if (komma >= 0) {
    ganz = t.slice(0, komma)
    rest = t.slice(komma + 1)
  } else if (punkt >= 0 && !/^\d{1,3}(\.\d{3})+$/.test(t)) {
    ganz = t.slice(0, punkt)
    rest = t.slice(punkt + 1)
  } else ganz = t
  ganz = ganz.replace(/[.,]/g, '')
  if (!/^\d*$/.test(ganz) || !/^\d*$/.test(rest) || (ganz === '' && rest === '')) return null
  const wert = Number(`${ganz || '0'}.${rest || '0'}`)
  if (!Number.isFinite(wert)) return null
  return vorzeichen * Math.round(wert * 100)
}

/** Datum als ISO. Versteht 31.12.2026, 31.12.26, 2026-12-31 und 31/12/2026. */
export function datumLesen(text: string): string | null {
  const t = text.trim()
  let jahr: number, monat: number, tag: number
  let m = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(t)
  if (m) {
    tag = Number(m[1])
    monat = Number(m[2])
    jahr = Number(m[3])
    if (jahr < 100) jahr += 2000
  } else {
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t)
    if (!m) return null
    jahr = Number(m[1])
    monat = Number(m[2])
    tag = Number(m[3])
  }
  const probe = new Date(Date.UTC(jahr, monat - 1, tag))
  if (probe.getUTCFullYear() !== jahr || probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag) return null
  return `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`
}

function fnv(text: string, start: number): string {
  let h = start >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

interface Spalten {
  datum: number
  betrag: number | null
  soll: number | null
  haben: number | null
  kennzeichen: number | null
  zahler: number | null
  empfaenger: number | null
  beteiligter: number | null
  iban: number | null
  zweck: number[]
  buchungstext: number | null
  status: number | null
  info: number | null
}

function spaltenFinden(kopf: string[]): Spalten | null {
  const k = kopf.map(schluessel)
  const erste = (namen: string[]) => {
    for (const n of namen) {
      const i = k.indexOf(n)
      if (i >= 0) return i
    }
    return null
  }
  const datum = erste(DATUM_SPALTEN)
  const betrag = erste(BETRAG_SPALTEN) ?? (k.findIndex((x) => x.startsWith('betrag') && !x.includes('ursprung')) >= 0 ? k.findIndex((x) => x.startsWith('betrag') && !x.includes('ursprung')) : null)
  const soll = erste(['soll', 'solleur'])
  const haben = erste(['haben', 'habeneur'])
  if (datum === null || (betrag === null && (soll === null || haben === null))) return null

  const istName = (x: string) => !KEIN_NAME.test(x)
  const finde = (pruefung: (x: string) => boolean) => {
    const i = k.findIndex((x) => x !== '' && istName(x) && pruefung(x))
    return i >= 0 ? i : null
  }
  const zahlerWort = (x: string) => x.includes('zahlungspflichtig') || x.includes('auftraggeber')
  const empfaengerWort = (x: string) => x.includes('empfaenger') || x.includes('beguenstigt')
  const beteiligter =
    finde((x) => zahlerWort(x) && empfaengerWort(x)) ?? finde((x) => x.includes('zahlungsbeteiligt') || x === 'partnername' || x === 'name' || x === 'gegenpartei')
  const zahler = finde((x) => zahlerWort(x) && !empfaengerWort(x))
  const empfaenger = finde((x) => empfaengerWort(x) && !zahlerWort(x))

  const ibanSpalte = (pruefung: (x: string) => boolean) => {
    const i = k.findIndex((x) => !x.includes('auftragskonto') && !x.includes('auftraggeberkonto') && pruefung(x))
    return i >= 0 ? i : null
  }
  const iban =
    ibanSpalte((x) => x.includes('iban') && (x.includes('zahlungsbeteiligt') || x.includes('partner') || x.includes('gegenkonto'))) ??
    ibanSpalte((x) => x === 'kontonummeriban') ??
    ibanSpalte((x) => x === 'iban') ??
    ibanSpalte((x) => x === 'kontonummer')

  const zweck = k.map((x, i) => (x.startsWith('verwendungszweck') || x === 'paymentreference' || x.startsWith('vwz') ? i : -1)).filter((i) => i >= 0)
  // Manche Banken setzen S oder H in eine unbenannte Spalte hinter den Betrag.
  const kennzeichen = erste(['sollhaben', 'sh']) ?? (betrag !== null && k[betrag + 1] === '' ? betrag + 1 : null)

  return {
    datum,
    betrag,
    soll,
    haben,
    kennzeichen,
    zahler,
    empfaenger,
    beteiligter,
    iban,
    zweck,
    buchungstext: erste(['buchungstext', 'vorgang', 'umsatzart', 'type']),
    status: erste(['status']),
    info: erste(['info']),
  }
}

const sauber = (wert: string | undefined) => (wert ?? '').replace(/\s+/g, ' ').trim()

function auswerten(zeilen: string[][], kopfZeile: number, s: Spalten): Leseergebnis {
  const umsaetze: Umsatz[] = []
  const gesehen = new Map<string, number>()
  let uebersprungen = 0
  let vorgemerkt = 0
  for (const zeile of zeilen.slice(kopfZeile + 1)) {
    if (zeile.filter((f) => f.trim() !== '').length < 2) continue
    const status = s.status !== null ? sauber(zeile[s.status]).toLowerCase() : ''
    const info = s.info !== null ? sauber(zeile[s.info]).toLowerCase() : ''
    if (status.startsWith('vorgemerkt') || info.includes('vorgemerkt')) {
      vorgemerkt++
      continue
    }
    const datum = datumLesen(zeile[s.datum] ?? '')
    let betrag: number | null = null
    if (s.betrag !== null) {
      betrag = betragLesen(zeile[s.betrag] ?? '')
      const zeichen = s.kennzeichen !== null ? sauber(zeile[s.kennzeichen]).toUpperCase() : ''
      if (betrag !== null && zeichen === 'S') betrag = -Math.abs(betrag)
      if (betrag !== null && zeichen === 'H') betrag = Math.abs(betrag)
    } else if (s.soll !== null && s.haben !== null) {
      const haben = betragLesen(zeile[s.haben] ?? '')
      const soll = betragLesen(zeile[s.soll] ?? '')
      betrag = haben ? Math.abs(haben) : soll ? -Math.abs(soll) : null
    }
    if (datum === null || betrag === null || betrag === 0) {
      uebersprungen++
      continue
    }
    const wahl = betrag > 0 ? [s.zahler, s.beteiligter, s.empfaenger] : [s.empfaenger, s.beteiligter, s.zahler]
    const name = wahl.map((i) => (i !== null ? sauber(zeile[i]) : '')).find((n) => n !== '') ?? null
    const ibanRoh = s.iban !== null ? sauber(zeile[s.iban]).replace(/\s/g, '').toUpperCase() : ''
    const iban = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(ibanRoh) ? ibanRoh : null
    const zweck = s.zweck.map((i) => sauber(zeile[i])).filter(Boolean).join(' ') || (s.buchungstext !== null ? sauber(zeile[s.buchungstext]) : '')
    const kern = [datum, betrag, (name ?? '').toLowerCase(), iban ?? '', zweck.toLowerCase()].join('|')
    const nr = (gesehen.get(kern) ?? 0) + 1
    gesehen.set(kern, nr)
    umsaetze.push({
      datum,
      betrag_cents: betrag,
      name,
      iban,
      verwendungszweck: zweck || null,
      referenz: `ka-${fnv(kern, 0x811c9dc5)}${fnv(kern, 0x01234567)}-${nr}`,
    })
  }
  return { umsaetze, uebersprungen, vorgemerkt }
}

/** Liest den Kontoauszug. Sucht die Kopfzeile in den ersten Zeilen und probiert die üblichen Trennzeichen. */
export function kontoauszugLesen(text: string): Leseergebnis {
  let bestes: Leseergebnis | null = null
  for (const trenner of [';', '\t', ',']) {
    const zeilen = csvZeilen(text, trenner)
    for (let i = 0; i < Math.min(zeilen.length, 40); i++) {
      if (zeilen[i].length < 3) continue
      const spalten = spaltenFinden(zeilen[i])
      if (!spalten) continue
      const ergebnis = auswerten(zeilen, i, spalten)
      if (!bestes || ergebnis.umsaetze.length > bestes.umsaetze.length) bestes = ergebnis
      break
    }
  }
  if (!bestes) {
    return {
      umsaetze: [],
      uebersprungen: 0,
      vorgemerkt: 0,
      fehler: 'In der Datei steht keine Kopfzeile mit Datum und Betrag. Lad den Kontoauszug bei deiner Bank als CSV herunter, nicht als PDF.',
    }
  }
  return bestes
}

// --- Zuordnung --------------------------------------------------------------

export interface OffeneRechnung {
  id: string
  nummer: string
  offen_cents: number
  kunde_name: string
}

/** hoch: Nummer und Betrag passen. mittel: eines von beiden plus Name. schwach: nur der Betrag. */
export type Sicherheit = 'hoch' | 'mittel' | 'schwach' | 'mehrere' | 'keine'

export interface Vorschlag {
  sicherheit: Sicherheit
  rechnung_ids: string[]
  grund: string
}

const NAMEN_OHNE_AUSSAGE = new Set(['gmbh', 'mbh', 'herr', 'frau', 'familie', 'firma', 'eheleute', 'praxis', 'hausverwaltung', 'verwaltung', 'gemeinde', 'stadt'])

function namensteile(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 4 && !NAMEN_OHNE_AUSSAGE.has(t))
}

function nummerPasst(nummer: string, zweck: string): boolean {
  const n = nummer.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (n.length >= 3 && zweck.includes(n)) return true
  // „Rechnung 2026-0012“ statt „RE-2026-0012“: Ziffern reichen, wenn es genug sind.
  const ziffern = n.replace(/\D/g, '')
  return ziffern.length >= 5 && zweck.includes(ziffern)
}

/** Sucht zu einem Zahlungseingang die passende offene Rechnung. */
export function zuordnungVorschlag(umsatz: Pick<Umsatz, 'betrag_cents' | 'name' | 'verwendungszweck'>, offene: readonly OffeneRechnung[]): Vorschlag {
  const keine: Vorschlag = { sicherheit: 'keine', rechnung_ids: [], grund: '' }
  if (umsatz.betrag_cents <= 0) return keine
  const zweck = (umsatz.verwendungszweck ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const text = schluessel(`${umsatz.name ?? ''} ${umsatz.verwendungszweck ?? ''}`)
  const betragGleich = (r: OffeneRechnung) => r.offen_cents === umsatz.betrag_cents
  const namePasst = (r: OffeneRechnung) => namensteile(r.kunde_name).some((t) => text.includes(t))
  const ergebnis = (treffer: readonly OffeneRechnung[], sicherheit: Sicherheit, grund: string): Vorschlag =>
    treffer.length === 1
      ? { sicherheit, rechnung_ids: [treffer[0].id], grund }
      : { sicherheit: 'mehrere', rechnung_ids: treffer.map((r) => r.id), grund: 'Mehrere Rechnungen kommen in Frage' }

  const mitNummer = offene.filter((r) => nummerPasst(r.nummer, zweck))
  if (mitNummer.length > 0) {
    const genau = mitNummer.filter(betragGleich)
    if (genau.length > 0) return ergebnis(genau, 'hoch', 'Rechnungsnummer und Betrag passen')
    return ergebnis(mitNummer, 'mittel', 'Rechnungsnummer passt, Betrag weicht ab')
  }
  const mitBetrag = offene.filter(betragGleich)
  const mitName = mitBetrag.filter(namePasst)
  if (mitName.length > 0) return ergebnis(mitName, 'mittel', 'Betrag und Name passen')
  if (mitBetrag.length > 0) return ergebnis(mitBetrag, 'schwach', 'Nur der Betrag passt')
  return keine
}
