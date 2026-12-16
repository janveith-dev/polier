import { useEffect, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fehlertext, supabase, type Aenderung, type Neu } from '#/lib/supabase'
import {
  LEERER_PUFFER,
  abgelehnteVerwerfen,
  einreihen,
  fotoPfad,
  istNetzfehler,
  istSchonHochgeladen,
  nachVersuch,
  pufferLesen,
  type PufferStand,
  type PufferVorgang,
  type VersuchErgebnis,
} from '#/lib/puffer'
import { sichererName } from '#/features/dateien/abfragen'
import { fotoAblegen, fotoEntfernen, fotoHolen } from '#/features/dateien/foto-lager'
import { entwuerfeAbonnieren, entwuerfeWarten, protokollEntwuerfeNachtragen } from '#/features/protokolle/entwurf-speicher'

// Der Puffer im Browser: Er liegt je Mitarbeiter im Speicher des Geräts und
// überlebt damit auch das Schließen der App. Die Regeln stehen in
// #/lib/puffer, hier passiert nur das Speichern, das Senden und das Melden an
// die Oberfläche. Gepuffert werden die Stempeluhr, Einträge ins Bautagebuch
// und Fotos; die Bilder selbst liegen im Fotolager des Geräts. Eingaben in
// Protokollen haben ihren eigenen Entwurf (#/features/protokolle/entwurf),
// der Nachtrag hier stößt ihn mit an.

const schluesselFuer = (mitarbeiterId: string) => `polier.puffer.${mitarbeiterId}`

/** So lange darf eine Anfrage hängen, bevor der Vorgang als „kein Netz“ gilt. */
const WARTEZEIT_MS = 8000
/** Ein Foto braucht bei schwachem Netz länger. */
const WARTEZEIT_FOTO_MS = 60_000
const BUCKET = 'dateien'

/** Bricht das Warten ab, nicht die Anfrage: Kommt sie doch noch an, erkennt der nächste Versuch das an der Kennung. */
function mitFrist<T>(anfrage: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((fertig, fehler) => {
    const uhr = setTimeout(() => fehler(new Error('timeout')), ms)
    anfrage.then(
      (wert) => {
        clearTimeout(uhr)
        fertig(wert)
      },
      (e: unknown) => {
        clearTimeout(uhr)
        fehler(e instanceof Error ? e : new Error(String(e)))
      },
    )
  })
}

const hoerer = new Set<() => void>()
const melden = () => hoerer.forEach((h) => h())

// useSyncExternalStore braucht denselben Wert, solange sich nichts geändert hat.
let gemerkt: { schluessel: string; roh: string | null; stand: PufferStand } | null = null

function lesen(mitarbeiterId: string): PufferStand {
  if (typeof window === 'undefined') return LEERER_PUFFER
  const schluessel = schluesselFuer(mitarbeiterId)
  let roh: string | null = null
  try {
    roh = window.localStorage.getItem(schluessel)
  } catch {
    // Speicher gesperrt (privater Modus): Dann gibt es keinen Puffer.
  }
  if (gemerkt && gemerkt.schluessel === schluessel && gemerkt.roh === roh) return gemerkt.stand
  gemerkt = { schluessel, roh, stand: pufferLesen(roh) }
  return gemerkt.stand
}

function schreiben(mitarbeiterId: string, stand: PufferStand): void {
  const schluessel = schluesselFuer(mitarbeiterId)
  const leer = stand.wartend.length === 0 && stand.abgelehnt.length === 0
  // Wirft, wenn der Speicher gesperrt ist: Dann lieber die Fehlermeldung als ein Eintrag, der still verschwindet.
  if (leer) window.localStorage.removeItem(schluessel)
  else window.localStorage.setItem(schluessel, JSON.stringify(stand))
  melden()
}

function abonnieren(h: () => void): () => void {
  hoerer.add(h)
  // Ein zweites Fenster desselben Nutzers ändert denselben Speicher.
  window.addEventListener('storage', h)
  return () => {
    hoerer.delete(h)
    window.removeEventListener('storage', h)
  }
}

/** Der Puffer des Mitarbeiters; die Oberfläche zeichnet neu, sobald er sich ändert. */
export function usePuffer(mitarbeiterId: string): PufferStand {
  return useSyncExternalStore(
    abonnieren,
    () => lesen(mitarbeiterId),
    () => LEERER_PUFFER,
  )
}

function netzAbonnieren(h: () => void): () => void {
  window.addEventListener('online', h)
  window.addEventListener('offline', h)
  return () => {
    window.removeEventListener('online', h)
    window.removeEventListener('offline', h)
  }
}

/** Meldet der Browser eine Verbindung? Ein „ja“ heißt nicht, dass der Server erreichbar ist. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    netzAbonnieren,
    () => navigator.onLine,
    () => true,
  )
}

function grund(meldung: string): string {
  if (/zeiten_eine_laufende_uhr/.test(meldung)) return 'Es lief schon eine andere Uhr.'
  if (/zeiten_laufend_offen_check/.test(meldung)) return 'Eine laufende Uhr lässt sich nicht einreichen.'
  if (/zeiten_check/.test(meldung)) return 'Das Ende muss nach dem Beginn liegen.'
  if (/bautagebuch_auftrag_id_betrieb_id_fkey/.test(meldung)) return 'Den Auftrag gibt es nicht mehr.'
  return fehlertext(meldung)
}

function einordnen(fehler: { message: string }, status: number): VersuchErgebnis {
  // Kein Netz, Server nicht erreichbar oder die Anmeldung muss erst erneuert werden: später noch einmal.
  if (status === 0 || status === 401 || status >= 500 || istNetzfehler(fehler, navigator.onLine)) return { art: 'netz' }
  return { art: 'abgelehnt', grund: grund(fehler.message) }
}

/** Steht das Ende schon so in der Zeile? Dann kam ein früherer Versuch an, nur die Antwort nicht. */
async function schonGestoppt(id: string, ende: unknown): Promise<boolean> {
  if (typeof ende !== 'string') return false
  const { data } = await supabase.from('zeiten').select('ende').eq('id', id).abortSignal(AbortSignal.timeout(WARTEZEIT_MS)).maybeSingle()
  return Boolean(data?.ende) && new Date(data!.ende!).getTime() === new Date(ende).getTime()
}

/** Absage des Speichers einordnen: Ohne klare Antwort gilt „kein Netz“, damit kein Foto verloren geht. */
function speicherEinordnen(fehler: { message: string; status?: number }): VersuchErgebnis {
  const status = typeof fehler.status === 'number' ? fehler.status : 0
  if (status === 0 || status === 401 || status >= 500 || /jwt|token/i.test(fehler.message) || istNetzfehler(fehler, navigator.onLine)) return { art: 'netz' }
  return { art: 'abgelehnt', grund: grund(fehler.message) }
}

/** Lädt das Bild hoch und legt den Verweis an. Beides trägt die Kennung des Vorgangs und lässt sich gefahrlos wiederholen. */
async function fotoSenden(v: Extract<PufferVorgang, { art: 'foto_anlegen' }>, anhang?: Blob): Promise<VersuchErgebnis> {
  const bild = anhang ?? (await fotoHolen(v.id))
  if (!bild) return { art: 'abgelehnt', grund: 'Das Bild liegt nicht mehr auf diesem Gerät.' }
  const pfad = fotoPfad(v, sichererName(v.werte.name))
  const hoch = await mitFrist(supabase.storage.from(BUCKET).upload(pfad, bild, { contentType: v.werte.mime, upsert: false }), WARTEZEIT_FOTO_MS)
  if (hoch.error && !istSchonHochgeladen(hoch.error as { message: string; status?: number; statusCode?: string })) return speicherEinordnen(hoch.error as { message: string; status?: number })
  const { error, status } = await supabase
    .from('dateien')
    .insert({ id: v.id, pfad, name: v.werte.name, mime: v.werte.mime, groesse: bild.size, bezug: v.werte.bezug, bezug_id: v.werte.bezug_id })
    .abortSignal(AbortSignal.timeout(WARTEZEIT_MS))
  if (!error) return { art: 'ok' }
  // Kennung und Pfad vergibt das Gerät: Gibt es den Verweis schon, ist er beim ersten Versuch angekommen.
  if (error.code === '23505' && /dateien_(pkey|pfad_key)/.test(error.message)) return { art: 'ok' }
  const ergebnis = einordnen(error, status)
  // Ohne Verweis wäre die Datei unauffindbar: wieder entfernen.
  if (ergebnis.art === 'abgelehnt') await supabase.storage.from(BUCKET).remove([pfad])
  return ergebnis
}

async function senden(v: PufferVorgang, anhang?: Blob): Promise<VersuchErgebnis> {
  try {
    if (v.art === 'foto_anlegen') return await fotoSenden(v, anhang)
    if (v.art === 'tagebuch_anlegen') {
      const { error, status } = await supabase
        .from('bautagebuch')
        .insert({ id: v.id, ...v.werte })
        .abortSignal(AbortSignal.timeout(WARTEZEIT_MS))
      if (!error) return { art: 'ok' }
      if (error.code === '23505' && /bautagebuch_pkey/.test(error.message)) return { art: 'ok' }
      return einordnen(error, status)
    }
    if (v.art === 'zeit_anlegen') {
      const { error, status } = await supabase
        .from('zeiten')
        .insert({ id: v.id, ...v.werte } as Neu<'zeiten'>)
        .abortSignal(AbortSignal.timeout(WARTEZEIT_MS))
      if (!error) return { art: 'ok' }
      // Die Kennung vergibt das Gerät: Gibt es die Zeile schon, ist sie beim ersten Versuch angekommen.
      if (error.code === '23505' && /zeiten_pkey/.test(error.message)) return { art: 'ok' }
      return einordnen(error, status)
    }
    const { data, error, status } = await supabase
      .from('zeiten')
      .update(v.werte as Aenderung<'zeiten'>)
      .eq('id', v.id)
      .select('id')
      .abortSignal(AbortSignal.timeout(WARTEZEIT_MS))
    if (!error && data.length > 0) return { art: 'ok' }
    const ergebnis: VersuchErgebnis = error ? einordnen(error, status) : { art: 'abgelehnt', grund: 'Den Eintrag gibt es nicht mehr oder er lässt sich nicht mehr ändern.' }
    if (ergebnis.art === 'abgelehnt' && (await schonGestoppt(v.id, v.werte.ende))) return { art: 'ok' }
    return ergebnis
  } catch (e) {
    return istNetzfehler(e, navigator.onLine) ? { art: 'netz' } : { art: 'abgelehnt', grund: e instanceof Error ? e.message : String(e) }
  }
}

let laeuft: Promise<boolean> | null = null

/**
 * Trägt nach, was wartet, in der Reihenfolge des Drückens. Bricht beim ersten
 * Vorgang ohne Netz ab. Gibt zurück, ob sich etwas getan hat.
 */
export function pufferNachtragen(mitarbeiterId: string): Promise<boolean> {
  laeuft ??= (async () => {
    let geaendert = false
    try {
      for (;;) {
        const eintrag = lesen(mitarbeiterId).wartend[0]
        if (!eintrag) break
        const ergebnis = await senden(eintrag.vorgang)
        if (ergebnis.art === 'netz') break
        schreiben(mitarbeiterId, nachVersuch(lesen(mitarbeiterId), eintrag.schluessel, ergebnis))
        // Ein abgelehntes Bild bleibt liegen, bis der Nutzer den Hinweis entfernt: So lässt es sich noch sichern.
        if (ergebnis.art === 'ok' && eintrag.vorgang.art === 'foto_anlegen') await fotoEntfernen(eintrag.vorgang.id)
        geaendert = true
      }
    } finally {
      laeuft = null
    }
    return geaendert
  })()
  return laeuft
}

function kennung(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Ältere Browser: dieselbe Form aus Zufallsbytes.
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Kennung für eine neue Zeile, vergeben vom Gerät. */
export const neueKennung = kennung

/**
 * Führt einen Vorgang aus. Mit Netz geht er sofort an den Server; ohne Netz
 * wandert er in den Puffer. Lehnt der Server ab, wirft die Funktion, damit
 * der Nutzer es gleich sieht. Wartet schon etwas, bleibt die Reihenfolge
 * gewahrt: erst das Alte, dann das Neue. Zu einem Foto gehört das Bild als
 * `anhang`.
 */
export async function pufferAusfuehren(mitarbeiterId: string, vorgang: PufferVorgang, anhang?: Blob): Promise<'ok' | 'gepuffert'> {
  if (vorgang.art === 'foto_anlegen' && !anhang) throw new Error('Zum Foto fehlt das Bild.')
  if (lesen(mitarbeiterId).wartend.length > 0) await pufferNachtragen(mitarbeiterId)
  if (lesen(mitarbeiterId).wartend.length === 0) {
    const ergebnis = await senden(vorgang, anhang)
    if (ergebnis.art === 'ok') return 'ok'
    if (ergebnis.art === 'abgelehnt') throw new Error(ergebnis.grund)
  }
  if (vorgang.art === 'foto_anlegen' && anhang) {
    // Erst prüfen, ob der Vorgang überhaupt hineindarf, dann das Bild sichern, dann einreihen.
    einreihen(lesen(mitarbeiterId), vorgang, 'probe')
    try {
      await fotoAblegen(vorgang.id, anhang)
    } catch {
      throw new Error('Das Foto ließ sich auf diesem Gerät nicht zwischenspeichern. Nimm es bitte noch einmal auf, sobald du Netz hast.')
    }
  }
  try {
    schreiben(mitarbeiterId, einreihen(lesen(mitarbeiterId), vorgang, kennung()))
  } catch (e) {
    if (vorgang.art === 'foto_anlegen') await fotoEntfernen(vorgang.id)
    throw e
  }
  return 'gepuffert'
}

/** Entfernt die Hinweise auf Abgelehntes und räumt die Bilder dazu vom Gerät. */
export function pufferAbgelehnteVerwerfen(mitarbeiterId: string): void {
  const stand = lesen(mitarbeiterId)
  schreiben(mitarbeiterId, abgelehnteVerwerfen(stand))
  for (const e of stand.abgelehnt) if (e.vorgang.art === 'foto_anlegen') void fotoEntfernen(e.vorgang.id)
}

/** Das Bild zu einem Foto, das noch auf dem Gerät liegt (wartend oder abgelehnt). */
export const pufferFoto = fotoHolen

/**
 * Trägt nach, sobald es geht: beim Öffnen der App, wenn das Netz
 * zurückkommt und wenn die App wieder in den Vordergrund kommt. Dazu gehören
 * auch die Eingaben in Protokollen, deren Seite nicht mehr offen ist.
 */
export function usePufferNachtrag(mitarbeiterId: string): () => Promise<void> {
  const queryClient = useQueryClient()
  const nachtragen = async () => {
    if (lesen(mitarbeiterId).wartend.length > 0 && (await pufferNachtragen(mitarbeiterId))) {
      await Promise.all(['zeiten', 'bautagebuch', 'dateien', 'auftraege'].map((schluessel) => queryClient.invalidateQueries({ queryKey: [schluessel] })))
    }
    if (entwuerfeWarten(mitarbeiterId) && (await protokollEntwuerfeNachtragen(mitarbeiterId))) {
      await queryClient.invalidateQueries({ queryKey: ['protokolle'] })
    }
  }
  useEffect(() => {
    void nachtragen()
    const beiSicht = () => {
      if (document.visibilityState === 'visible') void nachtragen()
    }
    const beiNetz = () => void nachtragen()
    window.addEventListener('online', beiNetz)
    document.addEventListener('visibilitychange', beiSicht)
    // Wird eine Protokollseite verlassen und es liegt noch etwas auf dem Gerät, übernimmt der Nachtrag gleich.
    const ohneEntwuerfe = entwuerfeAbonnieren(() => {
      if (navigator.onLine && entwuerfeWarten(mitarbeiterId)) void nachtragen()
    })
    return () => {
      window.removeEventListener('online', beiNetz)
      document.removeEventListener('visibilitychange', beiSicht)
      ohneEntwuerfe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mitarbeiterId])
  return nachtragen
}
