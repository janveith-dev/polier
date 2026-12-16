import type { Json } from '#/lib/datenbank.typen'
import type { ProtokollAenderung } from './abfragen'

// Entwurf eines Protokolls auf dem Gerät. Füllt ein Monteur im Keller ein
// Protokoll aus und der Server ist nicht erreichbar, bleiben seine Eingaben
// hier liegen: Felder, Mängelliste, Namen, Unterschriften und, wenn er schon
// abgeschlossen hat, auch der Abschluss. Sie überleben das Schließen der App
// und werden nachgetragen, sobald das Netz wieder da ist.
//
// Diese Datei enthält nur die Regeln (rein, ohne Browser und ohne Supabase):
// was in einen Entwurf darf, wann er als angekommen gilt und wann er nicht
// einfach übernommen wird, weil das Protokoll inzwischen anders aussieht.

export type Wer = 'monteur' | 'kunde'
export const WER: readonly Wer[] = ['monteur', 'kunde']
const BILD_SPALTE = { monteur: 'monteur_unterschrift', kunde: 'kunde_unterschrift' } as const

/** Mehr nimmt die Spalte nicht an (siehe UNTERSCHRIFT_MAX_ZEICHEN). */
const BILD_MAX_ZEICHEN = 400_000
const BILD_ANFANG = 'data:image/png;base64,'
/** Felder und Mängelliste eines Protokolls sind wenige Kilobyte. Was größer ist, stammt nicht von der Ausfüllseite. */
export const ENTWURF_MAX_ZEICHEN = 300_000
const NAME_MAX = 200

type JsonObjekt = { [schluessel: string]: Json | undefined }

/**
 * Was im einfachen Speicher des Geräts liegt. Die Unterschriften sind dafür zu
 * groß und liegen als Bild daneben. Mehr als diese Spalten setzt ein Entwurf
 * nie: Bezug, Freigabe und Betrieb bleiben, wie sie auf dem Server stehen.
 */
export interface EntwurfAenderung {
  werte?: JsonObjekt
  maengel?: Json[]
  monteur_name?: string | null
  kunde_name?: string | null
  /** Nur der Abschluss wartet auf dem Gerät. Wieder öffnen geht nur mit Netz. */
  status?: 'abgeschlossen'
}

/**
 * wartet: geht beim nächsten Versuch raus.
 * geaendert: Das Protokoll sieht inzwischen anders aus; der Nutzer entscheidet.
 * abgelehnt: Der Server nimmt die Eingaben so nicht; der Nutzer entscheidet.
 * verwaist: Das Protokoll gibt es nicht mehr. Die Eingaben lassen sich nur noch entfernen.
 */
export type EntwurfZustand = 'wartet' | 'geaendert' | 'abgelehnt' | 'verwaist'
const ZUSTAENDE: readonly string[] = ['wartet', 'geaendert', 'abgelehnt', 'verwaist']

export interface ProtokollEntwurf {
  protokoll_id: string
  /** Titel des Protokolls, für die Anzeige im Zwischenspeicher. */
  titel: string
  /** `aktualisiert_am` der Zeile, auf der die Eingaben aufsetzen. */
  basis: string
  /** Letzte Eingabe auf dem Gerät (ISO). */
  gemerkt_am: string
  aenderung: EntwurfAenderung
  /** Welche Unterschrift mitwartet: als Bild im Lager des Geräts oder als „wieder leer“. */
  unterschriften: Partial<Record<Wer, 'bild' | 'leer'>>
  zustand: EntwurfZustand
  grund?: string
  /** Ein Versuch ist am fehlenden Netz gescheitert. Vorher ist der Entwurf nur die Absicherung für die offene Seite. */
  haengt: boolean
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const istObjekt = (wert: unknown): wert is Record<string, unknown> => typeof wert === 'object' && wert !== null && !Array.isArray(wert)
const istName = (wert: unknown): wert is string | null => wert === null || (typeof wert === 'string' && wert.length <= NAME_MAX)

/** Eine gezeichnete Unterschrift, wie sie die Spalte annimmt: ein PNG, keine fremde Adresse. */
export function unterschriftGueltig(bild: unknown): bild is string {
  return typeof bild === 'string' && bild.startsWith(BILD_ANFANG) && bild.length <= BILD_MAX_ZEICHEN
}

function aenderungGueltig(a: unknown): a is EntwurfAenderung {
  if (!istObjekt(a)) return false
  return Object.entries(a).every(([spalte, wert]) => {
    if (spalte === 'werte') return istObjekt(wert)
    if (spalte === 'maengel') return Array.isArray(wert)
    if (spalte === 'monteur_name' || spalte === 'kunde_name') return istName(wert)
    if (spalte === 'status') return wert === 'abgeschlossen'
    return false
  })
}

function unterschriftenGueltig(u: unknown): u is ProtokollEntwurf['unterschriften'] {
  if (!istObjekt(u)) return false
  return Object.entries(u).every(([wer, art]) => (WER as readonly string[]).includes(wer) && (art === 'bild' || art === 'leer'))
}

/**
 * Liest einen Entwurf aus dem Speicher des Geräts. Was nicht der Form
 * entspricht, gilt als nicht vorhanden und wird nie an den Server geschickt.
 */
export function entwurfLesen(roh: string | null, protokollId: string): ProtokollEntwurf | null {
  if (!roh || roh.length > ENTWURF_MAX_ZEICHEN) return null
  let wert: unknown
  try {
    wert = JSON.parse(roh)
  } catch {
    return null
  }
  if (!istObjekt(wert)) return null
  const { protokoll_id, titel, basis, gemerkt_am, aenderung, unterschriften, zustand, grund, haengt } = wert
  if (protokoll_id !== protokollId || !UUID.test(protokollId)) return null
  if (typeof titel !== 'string' || typeof basis !== 'string' || basis === '' || typeof gemerkt_am !== 'string') return null
  if (!aenderungGueltig(aenderung) || !unterschriftenGueltig(unterschriften)) return null
  if (typeof zustand !== 'string' || !ZUSTAENDE.includes(zustand)) return null
  if (grund !== undefined && typeof grund !== 'string') return null
  if (Object.keys(aenderung).length === 0 && Object.keys(unterschriften).length === 0) return null
  return { protokoll_id: protokollId, titel, basis, gemerkt_am, aenderung, unterschriften, zustand: zustand as EntwurfZustand, ...(grund === undefined ? {} : { grund }), haengt: haengt === true }
}

/**
 * Teilt eine Änderung in das, was im einfachen Speicher liegt, und die
 * Unterschriften. Was ein Entwurf nicht setzen darf, fällt dabei heraus:
 * Titel und Datum ändert nur der Dialog mit Netz, wieder öffnen nur das Büro.
 */
export function aufteilen(a: ProtokollAenderung): { aenderung: EntwurfAenderung; bilder: Partial<Record<Wer, string | null>> } {
  const aenderung: EntwurfAenderung = {}
  if (a.werte !== undefined && istObjekt(a.werte)) aenderung.werte = a.werte as JsonObjekt
  if (a.maengel !== undefined && Array.isArray(a.maengel)) aenderung.maengel = a.maengel
  if (a.monteur_name !== undefined && istName(a.monteur_name)) aenderung.monteur_name = a.monteur_name
  if (a.kunde_name !== undefined && istName(a.kunde_name)) aenderung.kunde_name = a.kunde_name
  if (a.status === 'abgeschlossen') aenderung.status = 'abgeschlossen'
  const bilder: Partial<Record<Wer, string | null>> = {}
  for (const wer of WER) {
    const bild = a[BILD_SPALTE[wer]]
    if (bild === null || unterschriftGueltig(bild)) bilder[wer] = bild
  }
  return { aenderung, bilder }
}

/**
 * Setzt aus dem Entwurf und den Bildern aus dem Lager wieder die Änderung
 * zusammen. Fehlt ein Bild auf dem Gerät, steht die Person in `fehlend` und
 * ihre Unterschrift bleibt aus der Änderung heraus.
 */
export function zusammensetzen(e: ProtokollEntwurf, bilder: Partial<Record<Wer, string | null>>): { aenderung: ProtokollAenderung; fehlend: Wer[] } {
  const aenderung: ProtokollAenderung = { ...e.aenderung }
  const fehlend: Wer[] = []
  for (const wer of WER) {
    const art = e.unterschriften[wer]
    if (art === 'leer') aenderung[BILD_SPALTE[wer]] = null
    if (art !== 'bild') continue
    const bild = bilder[wer]
    if (unterschriftGueltig(bild)) aenderung[BILD_SPALTE[wer]] = bild
    else fehlend.push(wer)
  }
  return { aenderung, fehlend }
}

/** Vergleicht zwei JSON-Werte. Die Reihenfolge der Schlüssel zählt nicht: Die Datenbank sortiert sie um. */
export function jsonGleich(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((wert, i) => jsonGleich(wert, b[i]))
  }
  if (!istObjekt(a) || !istObjekt(b)) return false
  const von = Object.keys(a).filter((k) => a[k] !== undefined)
  const zu = Object.keys(b).filter((k) => b[k] !== undefined)
  return von.length === zu.length && von.every((k) => Object.hasOwn(b, k) && jsonGleich(a[k], b[k]))
}

/** Was vom Server zu einem Protokoll gebraucht wird, um einen Entwurf einzuordnen. */
export type ServerStand = { status: string; aktualisiert_am: string } & { [spalte: string]: unknown }

/** Der Teil der Änderung, der auf dem Server noch nicht so steht. */
export function nochOffen(aenderung: ProtokollAenderung, zeile: ServerStand): ProtokollAenderung {
  return Object.fromEntries(Object.entries(aenderung).filter(([spalte, wert]) => !jsonGleich(wert, zeile[spalte]))) as ProtokollAenderung
}

/**
 * Wie ein Entwurf zum Stand auf dem Server steht:
 * - erledigt: Alles steht schon so da. Ein früherer Versuch kam an, nur die Antwort nicht.
 * - uebernehmen: Seit den Eingaben hat niemand das Protokoll angefasst.
 * - geaendert: Jemand hat es inzwischen geändert. Übernehmen würde dessen Stand überschreiben.
 * - abgeschlossen: Es ist inzwischen abgeschlossen, der Inhalt steht fest.
 * - weg: Das Protokoll gibt es nicht mehr.
 */
export type EntwurfLage = 'erledigt' | 'uebernehmen' | 'geaendert' | 'abgeschlossen' | 'weg'

export function entwurfLage(aenderung: ProtokollAenderung, basis: string, zeile: ServerStand | null): EntwurfLage {
  if (!zeile) return 'weg'
  const offen = Object.keys(nochOffen(aenderung, zeile))
  if (offen.length === 0) return 'erledigt'
  // Nach dem Abschluss lebt nur die Mängelliste weiter.
  if (zeile.status === 'abgeschlossen' && offen.some((spalte) => spalte !== 'maengel')) return 'abgeschlossen'
  return zeile.aktualisiert_am === basis ? 'uebernehmen' : 'geaendert'
}

/** Ohne den vorgemerkten Abschluss: Wer Eingaben von Hand übernimmt, schließt danach bewusst neu ab. */
export function ohneAbschluss(aenderung: ProtokollAenderung): ProtokollAenderung {
  const { status: _status, ...rest } = aenderung
  return rest
}

/** Kurze Beschreibung für die Anzeige im Zwischenspeicher. */
export function entwurfText(e: Pick<ProtokollEntwurf, 'titel' | 'aenderung'>): string {
  return `Protokoll „${e.titel}“${e.aenderung.status === 'abgeschlossen' ? ' mit Abschluss' : ''}`
}
