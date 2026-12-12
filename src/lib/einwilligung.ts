import { useSyncExternalStore } from 'react'

// Einwilligung in die Messung auf den öffentlichen Seiten (Startseite, Preise,
// Anmeldung). Die Messung wird über zwei Umgebungsvariablen eingerichtet; ohne
// sie lädt Polier kein Messskript und fragt auch niemanden danach. In der App
// selbst und auf den Seiten für Endkunden (Portal, Terminbuchung) wird nie
// gemessen.

const SKRIPT = import.meta.env.VITE_MESSUNG_SKRIPT as string | undefined
const DOMAIN = import.meta.env.VITE_MESSUNG_DOMAIN as string | undefined

export const messungEingerichtet = typeof SKRIPT === 'string' && SKRIPT.startsWith('https://')

export interface Einwilligung {
  messung: boolean
  /** Zeitpunkt der Entscheidung (ISO) */
  am: string
}

const SCHLUESSEL = 'polier-einwilligung'
/** Nach einem Jahr fragt Polier neu. */
const GILT_TAGE = 365

/** Liest eine gespeicherte Entscheidung. Unlesbares und Abgelaufenes zählt als nicht entschieden. */
export function einwilligungLesen(roh: string | null, jetzt = new Date()): Einwilligung | null {
  if (!roh) return null
  try {
    const wert = JSON.parse(roh) as Partial<Einwilligung> | null
    if (!wert || typeof wert.messung !== 'boolean' || typeof wert.am !== 'string') return null
    const am = new Date(wert.am).getTime()
    if (Number.isNaN(am) || am > jetzt.getTime() || jetzt.getTime() - am > GILT_TAGE * 86_400_000) return null
    return { messung: wert.messung, am: wert.am }
  } catch {
    return null
  }
}

let stand: Einwilligung | null | undefined
const hoerer = new Set<() => void>()

function lesen(): Einwilligung | null {
  if (stand === undefined) {
    try {
      stand = einwilligungLesen(window.localStorage.getItem(SCHLUESSEL))
    } catch {
      // Speicher gesperrt (privater Modus): wie nicht entschieden behandeln.
      stand = null
    }
  }
  return stand
}

/** Die Entscheidung des Besuchers. undefined auf dem Server und vor dem ersten Lesen im Browser. */
export function useEinwilligung(): Einwilligung | null | undefined {
  return useSyncExternalStore(
    (h) => {
      hoerer.add(h)
      return () => hoerer.delete(h)
    },
    lesen,
    () => undefined,
  )
}

export function einwilligungSetzen(messung: boolean): void {
  const vorher = lesen()
  stand = { messung, am: new Date().toISOString() }
  try {
    window.localStorage.setItem(SCHLUESSEL, JSON.stringify(stand))
  } catch {
    // Ohne Speicher gilt die Entscheidung bis zum Schließen der Seite.
  }
  for (const h of hoerer) h()
  if (messung) messungStarten()
  // Ein geladenes Messskript lässt sich nicht entladen: Widerruf wirkt mit dem Neuladen.
  else if (vorher?.messung && messungEingerichtet) window.location.reload()
}

let geladen = false

/** Lädt das Messskript, wenn es eingerichtet ist und der Besucher zugestimmt hat. */
export function messungStarten(): void {
  if (geladen || !messungEingerichtet || typeof document === 'undefined' || !lesen()?.messung) return
  geladen = true
  const skript = document.createElement('script')
  skript.defer = true
  skript.src = SKRIPT as string
  if (DOMAIN) skript.dataset.domain = DOMAIN
  document.head.appendChild(skript)
}
