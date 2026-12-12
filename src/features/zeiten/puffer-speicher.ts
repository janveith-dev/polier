import { useEffect, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fehlertext, supabase, type Aenderung, type Neu } from '#/lib/supabase'
import {
  LEERER_PUFFER,
  abgelehnteVerwerfen,
  einreihen,
  istNetzfehler,
  nachVersuch,
  pufferLesen,
  type PufferStand,
  type PufferVorgang,
  type VersuchErgebnis,
} from '#/lib/puffer'

// Der Puffer im Browser: Er liegt je Mitarbeiter im Speicher des Geräts und
// überlebt damit auch das Schließen der App. Die Regeln stehen in
// #/lib/puffer, hier passiert nur das Speichern, das Senden und das Melden an
// die Oberfläche.

const schluesselFuer = (mitarbeiterId: string) => `polier.puffer.${mitarbeiterId}`

/** So lange darf eine Anfrage hängen, bevor der Vorgang als „kein Netz“ gilt. */
const WARTEZEIT_MS = 8000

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

async function senden(v: PufferVorgang): Promise<VersuchErgebnis> {
  try {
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
 * gewahrt: erst das Alte, dann das Neue.
 */
export async function pufferAusfuehren(mitarbeiterId: string, vorgang: PufferVorgang): Promise<'ok' | 'gepuffert'> {
  if (lesen(mitarbeiterId).wartend.length > 0) await pufferNachtragen(mitarbeiterId)
  if (lesen(mitarbeiterId).wartend.length === 0) {
    const ergebnis = await senden(vorgang)
    if (ergebnis.art === 'ok') return 'ok'
    if (ergebnis.art === 'abgelehnt') throw new Error(ergebnis.grund)
  }
  schreiben(mitarbeiterId, einreihen(lesen(mitarbeiterId), vorgang, kennung()))
  return 'gepuffert'
}

export function pufferAbgelehnteVerwerfen(mitarbeiterId: string): void {
  schreiben(mitarbeiterId, abgelehnteVerwerfen(lesen(mitarbeiterId)))
}

/**
 * Trägt nach, sobald es geht: beim Öffnen der App, wenn das Netz
 * zurückkommt und wenn die App wieder in den Vordergrund kommt.
 */
export function usePufferNachtrag(mitarbeiterId: string): () => Promise<void> {
  const queryClient = useQueryClient()
  const nachtragen = async () => {
    if (lesen(mitarbeiterId).wartend.length === 0) return
    if (await pufferNachtragen(mitarbeiterId)) await queryClient.invalidateQueries({ queryKey: ['zeiten'] })
  }
  useEffect(() => {
    void nachtragen()
    const beiSicht = () => {
      if (document.visibilityState === 'visible') void nachtragen()
    }
    const beiNetz = () => void nachtragen()
    window.addEventListener('online', beiNetz)
    document.addEventListener('visibilitychange', beiSicht)
    return () => {
      window.removeEventListener('online', beiNetz)
      document.removeEventListener('visibilitychange', beiSicht)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mitarbeiterId])
  return nachtragen
}
