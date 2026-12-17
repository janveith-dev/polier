// Liest eine Excel-Datei (.xlsx) im Browser, ohne fremdes Paket: Eine .xlsx ist
// ein ZIP-Archiv mit XML-Dateien. Gelesen wird das erste sichtbare Blatt mit
// Inhalt, als Text je Zelle, so wie der Import ihn auch aus einer CSV bekäme.
//
// Zahlen kommen mit Dezimalkomma heraus (12,5), damit `zahlLesen` sie nicht mit
// einem Tausenderpunkt verwechselt. Datum, Prozent und führende Nullen (PLZ)
// folgen dem Zahlenformat der Zelle. Formeln liefern ihr letztes Ergebnis.

import { TabellenFehler } from './tabelle-lesen'

export const MAX_XLSX_BYTES = 5 * 1024 * 1024
/** Obergrenze je entpacktem Teil der Datei. Ein Blatt mit 2.000 Zeilen braucht einen Bruchteil davon. */
const MAX_ENTPACKT = 40 * 1024 * 1024
const MAX_ZEILEN = 20_000
const MAX_SPALTEN = 200

export interface XlsxTabelle {
  /** Name des gelesenen Blatts. */
  blatt: string
  /** Weitere sichtbare Blätter, die nicht gelesen wurden. */
  weitereBlaetter: string[]
  /** Nur Zeilen mit Inhalt, in der Reihenfolge der Datei. */
  zeilen: string[][]
}

const KEIN_XLSX = 'Das ist keine Excel-Datei im Format .xlsx. Speichere die Tabelle in Excel als „Excel-Arbeitsmappe (.xlsx)“ oder als CSV.'
const BESCHAEDIGT = 'Die Excel-Datei ist beschädigt und lässt sich nicht lesen. Speichere sie in Excel neu oder nimm eine CSV-Datei.'
const ZU_GROSS = 'Die Excel-Datei ist zu groß. Erlaubt sind höchstens 5 MB. Teil sie in mehrere Dateien auf.'

// --- ZIP ----------------------------------------------------------------------

interface ZipEintrag {
  methode: number
  gepackt: number
  entpackt: number
  kopf: number
  verschluesselt: boolean
}

/** Liest das Inhaltsverzeichnis am Ende des Archivs. Schlüssel sind die Pfade in Kleinbuchstaben. */
function zipVerzeichnis(b: Uint8Array): Map<string, ZipEintrag> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let ende = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      ende = i
      break
    }
  }
  if (ende < 0) throw new TabellenFehler(BESCHAEDIGT)
  const anzahl = v.getUint16(ende + 10, true)
  let pos = v.getUint32(ende + 16, true)
  // ZIP64 braucht nur, wer mehr als 4 GB oder 65.535 Dateien packt.
  if (anzahl === 0xffff || pos === 0xffffffff) throw new TabellenFehler(ZU_GROSS)

  const eintraege = new Map<string, ZipEintrag>()
  for (let n = 0; n < anzahl; n++) {
    if (pos + 46 > b.length || v.getUint32(pos, true) !== 0x02014b50) throw new TabellenFehler(BESCHAEDIGT)
    const nameLaenge = v.getUint16(pos + 28, true)
    const name = new TextDecoder().decode(b.subarray(pos + 46, pos + 46 + nameLaenge))
    eintraege.set(name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), {
      verschluesselt: (v.getUint16(pos + 8, true) & 1) === 1,
      methode: v.getUint16(pos + 10, true),
      gepackt: v.getUint32(pos + 20, true),
      entpackt: v.getUint32(pos + 24, true),
      kopf: v.getUint32(pos + 42, true),
    })
    pos += 46 + nameLaenge + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true)
  }
  return eintraege
}

async function entpacken(b: Uint8Array, e: ZipEintrag): Promise<Uint8Array> {
  if (e.verschluesselt) throw new TabellenFehler('Die Excel-Datei ist mit einem Kennwort geschützt. Speichere sie in Excel ohne Kennwort.')
  if (e.entpackt > MAX_ENTPACKT) throw new TabellenFehler(ZU_GROSS)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (e.kopf + 30 > b.length || v.getUint32(e.kopf, true) !== 0x04034b50) throw new TabellenFehler(BESCHAEDIGT)
  const start = e.kopf + 30 + v.getUint16(e.kopf + 26, true) + v.getUint16(e.kopf + 28, true)
  if (start + e.gepackt > b.length) throw new TabellenFehler(BESCHAEDIGT)
  // Kopie, damit der Strom einen eigenen Puffer bekommt.
  const daten = new Uint8Array(b.subarray(start, start + e.gepackt))
  if (e.methode === 0) return daten
  if (e.methode !== 8) throw new TabellenFehler(BESCHAEDIGT)

  const quelle = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(c) {
      c.enqueue(daten)
      c.close()
    },
  })
  const leser = quelle.pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const teile: Uint8Array[] = []
  let summe = 0
  try {
    for (;;) {
      const { done, value } = await leser.read()
      if (done) break
      summe += value.length
      // Die Angabe im Verzeichnis kann lügen; gezählt wird, was wirklich herauskommt.
      if (summe > MAX_ENTPACKT) {
        await leser.cancel()
        throw new TabellenFehler(ZU_GROSS)
      }
      teile.push(value)
    }
  } catch (e) {
    if (e instanceof TabellenFehler) throw e
    throw new TabellenFehler(BESCHAEDIGT)
  }
  const aus = new Uint8Array(summe)
  let o = 0
  for (const t of teile) {
    aus.set(t, o)
    o += t.length
  }
  return aus
}

function xmlText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b)
  return new TextDecoder('utf-8').decode(b)
}

// --- XML ----------------------------------------------------------------------
// Die Dateien sind maschinell geschrieben und flach. Ein Leser mit regulären
// Ausdrücken reicht und läuft ohne DOM, also auch im Test.

/** Mancher Export schreibt die Elemente mit Vorsilbe (<x:row>). */
const VORSILBE = '(?:[A-Za-z_][\\w.-]*:)?'

/** Elemente eines Namens: Gruppe 1 sind die Attribute, Gruppe 2 der Inhalt (fehlt bei <name/>). */
const elemente = (name: string) => new RegExp(`<${VORSILBE}${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${VORSILBE}${name}>)`, 'g')
/** Nur die öffnenden Tags eines Namens, für Elemente mit Kindern, deren Inhalt egal ist. */
const oeffner = (name: string) => new RegExp(`<${VORSILBE}${name}\\b([^>]*?)/?>`, 'g')
const erstes = (xml: string, name: string) => elemente(name).exec(xml)

function entitaeten(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (ganz, n: string) => {
    const k = n.toLowerCase()
    if (k === 'amp') return '&'
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === 'apos') return "'"
    const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ganz
  })
}

/** Excel schreibt Steuerzeichen als _x000D_. Zeilenumbrüche bleiben, der Rest fällt weg. */
function zellText(s: string): string {
  const t = s.includes('_x') ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : s
  return t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

const attributMuster = new Map<string, RegExp>()
function attribut(kopf: string, name: string): string | null {
  let muster = attributMuster.get(name)
  if (!muster) {
    muster = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    attributMuster.set(name, muster)
  }
  const m = muster.exec(kopf)
  return m ? entitaeten(m[1] ?? m[2]) : null
}

/** Text eines <si> oder <is>: alle <t>, ohne die Lesehilfen für Japanisch (<rPh>). */
function reicherText(inhalt: string): string {
  const ohneLesehilfe = inhalt.includes('rPh') ? inhalt.replace(elemente('rPh'), '') : inhalt
  let text = ''
  for (const t of ohneLesehilfe.matchAll(elemente('t'))) text += entitaeten(t[2] ?? '')
  return zellText(text)
}

// --- Verweise zwischen den Teilen -----------------------------------------------

interface Verweis {
  typ: string
  ziel: string
}

/** Pfad eines Ziels, bezogen auf den Ordner des Teils, der darauf verweist. */
function pfadAufloesen(ordner: string, ziel: string): string {
  if (ziel.startsWith('/')) return ziel.slice(1).toLowerCase()
  const teile = ordner === '' ? [] : ordner.split('/')
  for (const t of ziel.split('/')) {
    if (t === '..') teile.pop()
    else if (t !== '.' && t !== '') teile.push(t)
  }
  return teile.join('/').toLowerCase()
}

function verweiseLesen(xml: string): Map<string, Verweis> {
  const verweise = new Map<string, Verweis>()
  for (const r of xml.matchAll(oeffner('Relationship'))) {
    const id = attribut(r[1], 'Id')
    const ziel = attribut(r[1], 'Target')
    if (id && ziel && attribut(r[1], 'TargetMode') !== 'External') verweise.set(id, { typ: attribut(r[1], 'Type') ?? '', ziel })
  }
  return verweise
}

const ordnerVon = (pfad: string) => (pfad.includes('/') ? pfad.slice(0, pfad.lastIndexOf('/')) : '')
const verweisDatei = (pfad: string) => `${ordnerVon(pfad)}${ordnerVon(pfad) ? '/' : ''}_rels/${pfad.slice(pfad.lastIndexOf('/') + 1)}.rels`

// --- Zahlenformate ------------------------------------------------------------

type Format = { art: 'zahl' } | { art: 'prozent' } | { art: 'nullen'; stellen: number } | { art: 'datum'; tag: boolean; zeit: boolean }

const ZAHL: Format = { art: 'zahl' }

/** Die eingebauten Datumsformate. Was Excel dort anzeigt, hängt vom Land ab; hier zählt nur: Tag, Zeit oder beides. */
function eingebaut(id: number): Format {
  if (id === 9 || id === 10) return { art: 'prozent' }
  if ((id >= 14 && id <= 17) || (id >= 27 && id <= 31) || id === 36 || (id >= 50 && id <= 54) || id === 57 || id === 58) return { art: 'datum', tag: true, zeit: false }
  if ((id >= 18 && id <= 21) || (id >= 32 && id <= 35) || (id >= 45 && id <= 47) || id === 55 || id === 56) return { art: 'datum', tag: false, zeit: true }
  if (id === 22) return { art: 'datum', tag: true, zeit: true }
  return ZAHL
}

/** Liest aus einem eigenen Formatcode, was für den Import zählt. */
export function formatDeuten(code: string): Format {
  // Nur der erste Abschnitt (positive Zahlen), ohne Text in Anführungszeichen, maskierte Zeichen und Angaben in Klammern.
  const zeitdauer = /\[(h+|m+|s+)\]/i.test(code)
  const kern = code
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/_./g, '')
    .replace(/\*./g, '')
    .replace(/\[[^\]]*\]/g, '')
    .split(';')[0]
  if (/^general$/i.test(kern.trim())) return ZAHL
  if (kern.includes('%')) return { art: 'prozent' }
  if (zeitdauer || /[dmyhs]/i.test(kern)) {
    const zeit = zeitdauer || /[hs]/i.test(kern) || /am\/pm|a\/p/i.test(kern)
    const tag = /[dy]/i.test(kern) || (!zeit && /m/i.test(kern))
    return { art: 'datum', tag, zeit }
  }
  const nullen = /^0+$/.exec(kern.trim())
  if (nullen && nullen[0].length > 1) return { art: 'nullen', stellen: nullen[0].length }
  return ZAHL
}

/** Format je Zellstil (Index aus dem Attribut s der Zelle). */
function stileLesen(xml: string | null): Format[] {
  if (!xml) return []
  const eigene = new Map<number, string>()
  for (const f of xml.matchAll(oeffner('numFmt'))) {
    const id = Number(attribut(f[1], 'numFmtId'))
    const code = attribut(f[1], 'formatCode')
    if (Number.isInteger(id) && code !== null) eigene.set(id, code)
  }
  const block = erstes(xml, 'cellXfs')
  if (!block?.[2]) return []
  const stile: Format[] = []
  for (const xf of block[2].matchAll(oeffner('xf'))) {
    const id = Number(attribut(xf[1], 'numFmtId') ?? 0)
    const code = eigene.get(id)
    stile.push(code !== undefined ? formatDeuten(code) : eingebaut(id))
  }
  return stile
}

// --- Werte --------------------------------------------------------------------

/** Zahl als Text mit Dezimalkomma und ohne Tausenderpunkte. 15 gültige Stellen wie in Excel, damit aus 0,1 + 0,2 nicht 0,30000000000000004 wird. */
export function zahlText(n: number): string {
  const rund = Number(n.toPrecision(15))
  let s = String(rund)
  if (/e/i.test(s)) s = rund.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
  return s.replace('.', ',')
}

const zwei = (n: number) => String(n).padStart(2, '0')

/** Excel zählt Tage ab 1900 (mit einem 29.02.1900, den es nie gab) oder ab 1904. */
export function datumText(seriell: number, format: { tag: boolean; zeit: boolean }, ab1904: boolean): string | null {
  if (!Number.isFinite(seriell) || seriell < 0 || seriell > 2_958_465.9999) return null
  let tage = Math.floor(seriell)
  let sekunden = Math.round((seriell - tage) * 86_400)
  if (sekunden >= 86_400) {
    tage += 1
    sekunden = 0
  }
  const uhr = `${zwei(Math.floor(sekunden / 3600))}:${zwei(Math.floor((sekunden % 3600) / 60))}`
  // Reine Uhrzeit, oder eine Dauer ohne Kalendertag.
  if (!format.tag) return tage === 0 ? uhr : `${tage * 24 + Math.floor(sekunden / 3600)}:${zwei(Math.floor((sekunden % 3600) / 60))}`
  const start = ab1904 ? Date.UTC(1904, 0, 1) : tage >= 61 ? Date.UTC(1899, 11, 30) : Date.UTC(1899, 11, 31)
  const d = new Date(start + tage * 86_400_000)
  const tag = `${zwei(d.getUTCDate())}.${zwei(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`
  return format.zeit && sekunden > 0 ? `${tag} ${uhr}` : tag
}

function isoDatum(text: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(text)
  if (!m) return text
  const tag = `${m[3]}.${m[2]}.${m[1]}`
  return m[4] && `${m[4]}:${m[5]}` !== '00:00' ? `${tag} ${m[4]}:${m[5]}` : tag
}

interface Lesehilfe {
  texte: string[]
  stile: Format[]
  ab1904: boolean
}

function zellwert(kopf: string, inhalt: string, h: Lesehilfe): string {
  const typ = attribut(kopf, 't') ?? 'n'
  if (typ === 'inlineStr') {
    const is = erstes(inhalt, 'is')
    return is ? reicherText(is[2] ?? '') : ''
  }
  const v = erstes(inhalt, 'v')
  const roh = v ? entitaeten(v[2] ?? '') : ''
  if (roh === '') return ''
  if (typ === 's') return h.texte[Number(roh)] ?? ''
  if (typ === 'str') return zellText(roh)
  if (typ === 'b') return roh === '1' ? 'WAHR' : 'FALSCH'
  if (typ === 'e') return ''
  if (typ === 'd') return isoDatum(roh)

  const n = Number(roh)
  if (!Number.isFinite(n)) return roh
  const format = h.stile[Number(attribut(kopf, 's') ?? 0)] ?? ZAHL
  if (format.art === 'prozent') return `${zahlText(n * 100)} %`
  if (format.art === 'datum') return datumText(n, format, h.ab1904) ?? zahlText(n)
  if (format.art === 'nullen' && Number.isInteger(n) && n >= 0) return String(n).padStart(format.stellen, '0')
  return zahlText(n)
}

/** Spalte aus einem Zellbezug: A1 → 0, AB12 → 27. */
function spalteAus(bezug: string): number | null {
  const m = /^([A-Za-z]{1,3})/.exec(bezug)
  if (!m) return null
  let n = 0
  for (const z of m[1].toUpperCase()) n = n * 26 + (z.charCodeAt(0) - 64)
  return n - 1
}

function blattLesen(xml: string, h: Lesehilfe): string[][] {
  const daten = erstes(xml, 'sheetData')
  if (!daten?.[2]) return []
  const zeilen: string[][] = []
  for (const z of daten[2].matchAll(elemente('row'))) {
    const zeile: string[] = []
    let naechste = 0
    for (const c of (z[2] ?? '').matchAll(elemente('c'))) {
      const bezug = attribut(c[1], 'r')
      const spalte = (bezug ? spalteAus(bezug) : null) ?? naechste
      naechste = spalte + 1
      // Eine verirrte Zelle weit rechts soll die Tabelle nicht aufblähen.
      if (spalte >= MAX_SPALTEN) continue
      const wert = zellwert(c[1], c[2] ?? '', h)
      if (wert.trim() === '') continue
      while (zeile.length < spalte) zeile.push('')
      zeile[spalte] = wert
    }
    if (zeile.length === 0) continue
    zeilen.push(zeile)
    if (zeilen.length > MAX_ZEILEN) {
      throw new TabellenFehler(`Das Blatt hat mehr als ${MAX_ZEILEN.toLocaleString('de-DE')} Zeilen. Teil die Tabelle in mehrere Dateien auf.`)
    }
  }
  return zeilen
}

/** Wirft Spalten heraus, in denen nirgends etwas steht (etwa wenn die Tabelle erst in Spalte B beginnt). */
function leereSpaltenWeg(zeilen: string[][]): string[][] {
  const breite = Math.max(0, ...zeilen.map((z) => z.length))
  const belegt = Array.from({ length: breite }, (_, i) => zeilen.some((z) => (z[i] ?? '') !== ''))
  if (belegt.every(Boolean)) return zeilen
  return zeilen.map((z) => belegt.flatMap((b, i) => (b ? [z[i] ?? ''] : [])))
}

// --- Die Datei ----------------------------------------------------------------

/** Liest das erste sichtbare Blatt mit Inhalt aus einer .xlsx- oder .xlsm-Datei. */
export async function xlsxLesen(bytes: ArrayBuffer | Uint8Array): Promise<XlsxTabelle> {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (b.length > MAX_XLSX_BYTES) throw new TabellenFehler(ZU_GROSS)
  // Altes Excel-Format und kennwortgeschützte Dateien sind kein ZIP, sondern ein Container von Microsoft.
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    throw new TabellenFehler('Die Datei ist im alten Excel-Format (.xls) oder mit einem Kennwort geschützt. Speichere sie in Excel ohne Kennwort als „Excel-Arbeitsmappe (.xlsx)“.')
  }
  if (b.length < 22 || b[0] !== 0x50 || b[1] !== 0x4b) throw new TabellenFehler(KEIN_XLSX)

  const verzeichnis = zipVerzeichnis(b)
  const teil = async (pfad: string): Promise<string | null> => {
    const e = verzeichnis.get(pfad.toLowerCase())
    return e ? xmlText(await entpacken(b, e)) : null
  }

  // Wo die Arbeitsmappe liegt, steht in den Verweisen des Pakets; fast immer ist es xl/workbook.xml.
  const paket = await teil('_rels/.rels')
  const mappeVerweis = paket ? [...verweiseLesen(paket).values()].find((r) => r.typ.endsWith('/officeDocument')) : undefined
  const mappePfad = mappeVerweis ? pfadAufloesen('', mappeVerweis.ziel) : 'xl/workbook.xml'
  const mappe = await teil(mappePfad)
  if (mappe === null) throw new TabellenFehler(KEIN_XLSX)
  const ordner = ordnerVon(mappePfad)
  const verweise = verweiseLesen((await teil(verweisDatei(mappePfad))) ?? '')
  const zielMitTyp = (endung: string) => [...verweise.values()].find((r) => r.typ.endsWith(endung))?.ziel

  const blaetter: { name: string; pfad: string; sichtbar: boolean }[] = []
  for (const s of mappe.matchAll(oeffner('sheet'))) {
    const id = /(?:^|\s)(?:[\w.-]+:)?id\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(s[1])
    const verweis = id ? verweise.get(id[1] ?? id[2]) : undefined
    // Diagrammblätter haben keine Zellen.
    if (!verweis || !verweis.typ.endsWith('/worksheet')) continue
    const zustand = attribut(s[1], 'state')
    blaetter.push({ name: attribut(s[1], 'name') ?? 'Tabelle', pfad: pfadAufloesen(ordner, verweis.ziel), sichtbar: zustand !== 'hidden' && zustand !== 'veryHidden' })
  }
  if (blaetter.length === 0) throw new TabellenFehler('In der Excel-Datei ist kein Tabellenblatt.')

  const textXml = await teil(pfadAufloesen(ordner, zielMitTyp('/sharedStrings') ?? 'sharedStrings.xml'))
  const texte: string[] = []
  if (textXml) for (const si of textXml.matchAll(elemente('si'))) texte.push(reicherText(si[2] ?? ''))
  const eigenschaften = oeffner('workbookPr').exec(mappe)
  const wert1904 = eigenschaften ? attribut(eigenschaften[1], 'date1904') : null
  const hilfe: Lesehilfe = {
    texte,
    stile: stileLesen(await teil(pfadAufloesen(ordner, zielMitTyp('/styles') ?? 'styles.xml'))),
    ab1904: wert1904 === '1' || wert1904 === 'true',
  }

  // Ausgeblendete Blätter sind meist Hilfstabellen. Nur wenn es kein sichtbares gibt, zählen sie.
  const kandidaten = blaetter.some((s) => s.sichtbar) ? blaetter.filter((s) => s.sichtbar) : blaetter
  for (const blatt of kandidaten) {
    const xml = await teil(blatt.pfad)
    if (xml === null) throw new TabellenFehler(BESCHAEDIGT)
    const zeilen = blattLesen(xml, hilfe)
    if (zeilen.length > 0) {
      return { blatt: blatt.name, weitereBlaetter: kandidaten.filter((s) => s !== blatt).map((s) => s.name), zeilen: leereSpaltenWeg(zeilen) }
    }
  }
  throw new TabellenFehler('In der Excel-Datei steht nichts drin.')
}
