import { useSyncExternalStore } from 'react'
import { fotoAblegen, fotoEntfernen, fotoHolen } from '#/features/dateien/foto-lager'
import { istNetzfehler } from '#/lib/puffer'
import { fehlertext, supabase } from '#/lib/supabase'
import type { ProtokollAenderung } from './abfragen'
import { WER, aufteilen, entwurfLage, entwurfLesen, zusammensetzen, type EntwurfZustand, type ProtokollEntwurf, type ServerStand, type Wer } from './entwurf'

// Der Entwurf eines Protokolls im Browser. Felder, Mängelliste und Namen
// liegen je Mitarbeiter und Protokoll im einfachen Speicher des Geräts: Der
// schreibt sofort, auch wenn die App im nächsten Moment weggewischt wird. Die
// Unterschriften sind dafür zu groß und liegen als Bild im Lager daneben.
// Die Regeln stehen in ./entwurf, hier passiert nur das Speichern, das
// Nachtragen und das Melden an die Oberfläche.

const VORSATZ = 'polier.protokoll-entwurf.'
const schluesselFuer = (mitarbeiterId: string, protokollId: string) => `${VORSATZ}${mitarbeiterId}.${protokollId}`
const bildSchluessel = (mitarbeiterId: string, protokollId: string, wer: Wer) => `unterschrift.${mitarbeiterId}.${protokollId}.${wer}`

/** Zwei Unterschriften sind bis zu 800 kB: Das braucht bei schwachem Netz länger als eine Zeile. */
const WARTEZEIT_MS = 30_000
const SPALTEN = 'status, aktualisiert_am, werte, maengel, monteur_name, monteur_unterschrift, kunde_name, kunde_unterschrift' as const

// --- Reihenfolge je Protokoll --------------------------------------------------

const reihen = new Map<string, Promise<unknown>>()

/**
 * Alles, was an ein Protokoll schreibt, läuft nacheinander: die offene Seite,
 * ihre Vorgängerin, die noch den Rest abschickt, und der Nachtrag im
 * Hintergrund. So überschreibt kein älterer Stand einen neueren.
 */
export function inReihe<T>(protokollId: string, tun: () => Promise<T>): Promise<T> {
  const lauf = (reihen.get(protokollId) ?? Promise.resolve()).then(tun, tun)
  const ende = lauf.then(
    () => undefined,
    () => undefined,
  )
  reihen.set(protokollId, ende)
  void ende.then(() => {
    if (reihen.get(protokollId) === ende) reihen.delete(protokollId)
  })
  return lauf
}

// --- Offene Seiten -------------------------------------------------------------

const offeneSeiten = new Map<string, number>()

/** Die Ausfüllseite zu diesem Protokoll ist offen und kümmert sich selbst ums Speichern. */
export function seiteAuf(protokollId: string): void {
  offeneSeiten.set(protokollId, (offeneSeiten.get(protokollId) ?? 0) + 1)
  melden()
}

export function seiteZu(protokollId: string): void {
  const rest = (offeneSeiten.get(protokollId) ?? 1) - 1
  if (rest > 0) offeneSeiten.set(protokollId, rest)
  else offeneSeiten.delete(protokollId)
  melden()
}

// --- Einfacher Speicher --------------------------------------------------------

const hoerer = new Set<() => void>()
let liste: { mitarbeiterId: string; entwuerfe: ProtokollEntwurf[] } | null = null

function melden(): void {
  liste = null
  hoerer.forEach((h) => h())
}

function roh(schluessel: string): string | null {
  try {
    return window.localStorage.getItem(schluessel)
  } catch {
    // Speicher gesperrt (privater Modus): Dann gibt es keinen Entwurf.
    return null
  }
}

/** Der Entwurf zu einem Protokoll, ohne die Bilder. */
export function entwurfHolen(mitarbeiterId: string, protokollId: string): ProtokollEntwurf | null {
  if (typeof window === 'undefined') return null
  return entwurfLesen(roh(schluesselFuer(mitarbeiterId, protokollId)), protokollId)
}

function alleEntwuerfe(mitarbeiterId: string): ProtokollEntwurf[] {
  if (typeof window === 'undefined') return []
  const vorsatz = `${VORSATZ}${mitarbeiterId}.`
  const gefunden: ProtokollEntwurf[] = []
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const schluessel = window.localStorage.key(i)
      if (!schluessel?.startsWith(vorsatz)) continue
      const entwurf = entwurfLesen(window.localStorage.getItem(schluessel), schluessel.slice(vorsatz.length))
      if (entwurf) gefunden.push(entwurf)
    }
  } catch {
    return []
  }
  return gefunden.sort((a, b) => a.gemerkt_am.localeCompare(b.gemerkt_am))
}

/** Zeigt die Oberfläche einen Entwurf? Solange die Seite offen ist und das Netz trägt, ist er nur ihre Absicherung. */
const sichtbar = (e: ProtokollEntwurf) => e.zustand !== 'wartet' || e.haengt || !offeneSeiten.has(e.protokoll_id)

function sichtbareListe(mitarbeiterId: string): ProtokollEntwurf[] {
  if (liste?.mitarbeiterId !== mitarbeiterId) liste = { mitarbeiterId, entwuerfe: alleEntwuerfe(mitarbeiterId).filter(sichtbar) }
  return liste.entwuerfe
}

const KEINE: ProtokollEntwurf[] = []

function abonnieren(h: () => void): () => void {
  hoerer.add(h)
  // Ein zweites Fenster desselben Nutzers ändert denselben Speicher.
  const fremd = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(VORSATZ)) melden()
  }
  window.addEventListener('storage', fremd)
  return () => {
    hoerer.delete(h)
    window.removeEventListener('storage', fremd)
  }
}

/** Meldet, wenn sich an den Entwürfen etwas tut, das die Oberfläche oder den Nachtrag angeht. */
export const entwuerfeAbonnieren = abonnieren

/** Protokolle, deren Eingaben auf diesem Gerät warten oder eine Entscheidung brauchen. */
export function useProtokollEntwuerfe(mitarbeiterId: string): ProtokollEntwurf[] {
  return useSyncExternalStore(
    abonnieren,
    () => sichtbareListe(mitarbeiterId),
    () => KEINE,
  )
}

// --- Bilder im Lager ------------------------------------------------------------

/** Was zuletzt ins Lager ging: Eine Unterschrift wird nicht bei jedem Tastendruck neu geschrieben. */
const zuletzt = new Map<string, string>()
let lagerReihe: Promise<unknown> = Promise.resolve()

function imLager<T>(tun: () => Promise<T>): Promise<T> {
  const lauf = lagerReihe.then(tun, tun)
  lagerReihe = lauf.then(
    () => undefined,
    () => undefined,
  )
  return lauf
}

function bildAblegen(schluessel: string, bild: string): Promise<void> {
  if (zuletzt.get(schluessel) === bild) return Promise.resolve()
  zuletzt.set(schluessel, bild)
  return imLager(() => fotoAblegen(schluessel, new Blob([bild], { type: 'text/plain' }))).catch((e: unknown) => {
    zuletzt.delete(schluessel)
    throw e
  })
}

function bildEntfernen(schluessel: string): void {
  zuletzt.delete(schluessel)
  void imLager(() => fotoEntfernen(schluessel))
}

async function bildHolen(schluessel: string): Promise<string | null> {
  const ablage = await imLager(() => fotoHolen(schluessel))
  return ablage ? await ablage.text() : null
}

// --- Merken, holen, vergessen ---------------------------------------------------

export interface EntwurfStand {
  titel: string
  basis: string
  /** Alles, was der Server noch nicht bestätigt hat, samt Unterschriften. */
  aenderung: ProtokollAenderung
  haengt: boolean
}

/**
 * Legt den Stand auf dem Gerät ab. Der einfache Teil steht sofort; wirft,
 * wenn das Gerät nichts speichern kann. Das Versprechen meldet, ob auch die
 * Unterschriften sicher liegen.
 */
export function entwurfMerken(mitarbeiterId: string, protokollId: string, stand: EntwurfStand, jetzt = new Date()): Promise<void> {
  const { aenderung, bilder } = aufteilen(stand.aenderung)
  const unterschriften: ProtokollEntwurf['unterschriften'] = {}
  for (const wer of WER) if (bilder[wer] !== undefined) unterschriften[wer] = bilder[wer] === null ? 'leer' : 'bild'
  if (Object.keys(aenderung).length === 0 && Object.keys(unterschriften).length === 0) {
    entwurfVergessen(mitarbeiterId, protokollId)
    return Promise.resolve()
  }
  const entwurf: ProtokollEntwurf = { protokoll_id: protokollId, titel: stand.titel, basis: stand.basis, gemerkt_am: jetzt.toISOString(), aenderung, unterschriften, zustand: 'wartet', haengt: stand.haengt }
  const schluessel = schluesselFuer(mitarbeiterId, protokollId)
  const vorher = entwurfLesen(roh(schluessel), protokollId)
  window.localStorage.setItem(schluessel, JSON.stringify(entwurf))
  // Die Oberfläche hört nur zu, wenn sich etwas für sie ändert: nicht bei jedem Tastendruck.
  if (!vorher || sichtbar(vorher) !== sichtbar(entwurf) || vorher.zustand !== entwurf.zustand || vorher.aenderung.status !== entwurf.aenderung.status) melden()
  const ablagen: Promise<void>[] = []
  for (const wer of WER) {
    const bild = bilder[wer]
    const ort = bildSchluessel(mitarbeiterId, protokollId, wer)
    if (typeof bild === 'string') ablagen.push(bildAblegen(ort, bild))
    else if (vorher?.unterschriften[wer] === 'bild') bildEntfernen(ort)
  }
  return Promise.all(ablagen).then(() => undefined)
}

/** Räumt den Entwurf samt Unterschriften vom Gerät. */
export function entwurfVergessen(mitarbeiterId: string, protokollId: string): void {
  const schluessel = schluesselFuer(mitarbeiterId, protokollId)
  const war = roh(schluessel) !== null
  try {
    window.localStorage.removeItem(schluessel)
  } catch {
    // Ohne Speicher lag dort auch nichts.
  }
  for (const wer of WER) bildEntfernen(bildSchluessel(mitarbeiterId, protokollId, wer))
  if (war) melden()
}

/** Der ganze Entwurf: die Änderung samt Unterschriften und wessen Bild auf dem Gerät fehlt. */
export async function entwurfVoll(mitarbeiterId: string, entwurf: ProtokollEntwurf): Promise<{ aenderung: ProtokollAenderung; fehlend: Wer[] }> {
  const bilder: Partial<Record<Wer, string | null>> = {}
  for (const wer of WER) {
    if (entwurf.unterschriften[wer] === 'bild') bilder[wer] = await bildHolen(bildSchluessel(mitarbeiterId, entwurf.protokoll_id, wer))
  }
  return zusammensetzen(entwurf, bilder)
}

/** Hält einen Entwurf zurück, bis der Nutzer entschieden hat. Der Nachtrag fasst ihn dann nicht mehr an. */
export function entwurfZurueckhalten(mitarbeiterId: string, protokollId: string, zustand: Exclude<EntwurfZustand, 'wartet'>, grund?: string): void {
  const entwurf = entwurfHolen(mitarbeiterId, protokollId)
  if (!entwurf) return
  const { grund: _alt, ...rest } = entwurf
  window.localStorage.setItem(schluesselFuer(mitarbeiterId, protokollId), JSON.stringify({ ...rest, zustand, haengt: true, ...(grund ? { grund } : {}) }))
  melden()
}

// --- Nachtragen im Hintergrund --------------------------------------------------

type Ergebnis = 'ok' | 'netz' | 'entscheiden' | 'uebersprungen'

const WER_TEXT: Record<Wer, string> = { monteur: 'des Monteurs', kunde: 'des Kunden' }

/** Holt, was zum Einordnen eines Entwurfs gebraucht wird. Wirft bei fehlendem Netz. */
export async function serverStand(protokollId: string): Promise<ServerStand | null> {
  const { data, error } = await supabase.from('protokolle').select(SPALTEN).eq('id', protokollId).abortSignal(AbortSignal.timeout(WARTEZEIT_MS)).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

async function einenNachtragen(mitarbeiterId: string, protokollId: string): Promise<Ergebnis> {
  // Frisch lesen: In der Zwischenzeit kann die Seite den Entwurf geändert oder erledigt haben.
  const entwurf = entwurfHolen(mitarbeiterId, protokollId)
  if (!entwurf) return 'ok'
  if (entwurf.zustand !== 'wartet' || offeneSeiten.has(protokollId)) return 'uebersprungen'
  const { aenderung, fehlend } = await entwurfVoll(mitarbeiterId, entwurf)
  if (fehlend.length > 0) {
    // Ohne die Unterschrift nachzutragen hieße, ein Protokoll als unterschrieben auszugeben, das es nicht ist.
    entwurfZurueckhalten(mitarbeiterId, protokollId, 'abgelehnt', `Die Unterschrift ${fehlend.map((wer) => WER_TEXT[wer]).join(' und ')} liegt nicht mehr auf diesem Gerät.`)
    return 'entscheiden'
  }
  try {
    // Nur wenn seit den Eingaben niemand das Protokoll angefasst hat. Sonst entscheidet der Nutzer.
    const { data, error, status } = await supabase
      .from('protokolle')
      .update(aenderung)
      .eq('id', protokollId)
      .eq('aktualisiert_am', entwurf.basis)
      .select('id')
      .abortSignal(AbortSignal.timeout(WARTEZEIT_MS))
    if (error) {
      if (status === 0 || status === 401 || status >= 500 || istNetzfehler(error, navigator.onLine)) return 'netz'
      entwurfZurueckhalten(mitarbeiterId, protokollId, 'abgelehnt', fehlertext(error.message))
      return 'entscheiden'
    }
    if (data.length > 0) {
      entwurfVergessen(mitarbeiterId, protokollId)
      return 'ok'
    }
    const zeile = await serverStand(protokollId)
    const lage = entwurfLage(aenderung, entwurf.basis, zeile)
    if (lage === 'erledigt') {
      entwurfVergessen(mitarbeiterId, protokollId)
      return 'ok'
    }
    if (lage === 'weg') entwurfZurueckhalten(mitarbeiterId, protokollId, 'verwaist', 'Das Protokoll gibt es nicht mehr.')
    else if (lage === 'abgeschlossen') entwurfZurueckhalten(mitarbeiterId, protokollId, 'geaendert', 'Das Protokoll ist inzwischen abgeschlossen.')
    else if (lage === 'geaendert') entwurfZurueckhalten(mitarbeiterId, protokollId, 'geaendert', 'Das Protokoll wurde inzwischen geändert.')
    // Unverändert und trotzdem nichts geschrieben: Die Datenbank lässt das Schreiben gerade nicht zu.
    else entwurfZurueckhalten(mitarbeiterId, protokollId, 'abgelehnt', fehlertext('row-level security'))
    return 'entscheiden'
  } catch (e) {
    if (istNetzfehler(e, navigator.onLine)) return 'netz'
    entwurfZurueckhalten(mitarbeiterId, protokollId, 'abgelehnt', e instanceof Error ? fehlertext(e.message) : String(e))
    return 'entscheiden'
  }
}

let laeuft: Promise<boolean> | null = null

/**
 * Trägt die wartenden Entwürfe nach, deren Seite nicht offen ist. Bricht
 * beim ersten ohne Netz ab. Gibt zurück, ob sich etwas getan hat.
 */
export function protokollEntwuerfeNachtragen(mitarbeiterId: string): Promise<boolean> {
  laeuft ??= (async () => {
    let geaendert = false
    try {
      for (const entwurf of alleEntwuerfe(mitarbeiterId)) {
        if (entwurf.zustand !== 'wartet' || offeneSeiten.has(entwurf.protokoll_id)) continue
        const ergebnis = await inReihe(entwurf.protokoll_id, () => einenNachtragen(mitarbeiterId, entwurf.protokoll_id))
        if (ergebnis === 'netz') break
        if (ergebnis !== 'uebersprungen') geaendert = true
      }
    } finally {
      laeuft = null
    }
    return geaendert
  })()
  return laeuft
}

/** Warten Entwürfe, um die sich keine offene Seite kümmert? */
export function entwuerfeWarten(mitarbeiterId: string): boolean {
  return alleEntwuerfe(mitarbeiterId).some((e) => e.zustand === 'wartet' && !offeneSeiten.has(e.protokoll_id))
}
