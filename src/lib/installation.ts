import { useSyncExternalStore } from 'react'

// App installieren: Der Browser meldet mit "beforeinstallprompt", dass er die
// Installation anbieten kann. Das Ereignis kommt früh und nur einmal, deshalb
// fängt dieses Modul es beim Start und hebt es auf, bis jemand den Knopf drückt.

interface InstallationsEreignis extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type Geraet = 'ios' | 'android' | 'rechner'

interface Stand {
  /** Der Browser bietet die Installation per Knopf an. */
  anbietbar: boolean
  /** Polier läuft schon als installierte App. */
  installiert: boolean
}

let ereignis: InstallationsEreignis | null = null
let stand: Stand = { anbietbar: false, installiert: false }
const SERVER: Stand = { anbietbar: false, installiert: false }
const hoerer = new Set<() => void>()

function melden(neu: Stand): void {
  stand = neu
  for (const h of hoerer) h()
}

function alsAppGestartet(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

let gestartet = false

/** Einmal beim Start im Browser aufrufen: meldet den Service Worker an und horcht auf das Installationsangebot. */
export function installationStarten(): void {
  if (gestartet || typeof window === 'undefined') return
  gestartet = true
  melden({ anbietbar: false, installiert: alsAppGestartet() })
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    ereignis = e as InstallationsEreignis
    melden({ ...stand, anbietbar: true })
  })
  window.addEventListener('appinstalled', () => {
    ereignis = null
    melden({ anbietbar: false, installiert: true })
  })
  // Im Entwicklungsserver würde der Service Worker frische Dateien verdecken.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Ohne Service Worker läuft Polier normal weiter, nur nicht installierbar.
      })
    })
  }
}

/** Zeigt den Installationsdialog des Browsers. Liefert, ob installiert wurde. */
export async function installieren(): Promise<boolean> {
  if (!ereignis) return false
  const e = ereignis
  ereignis = null
  melden({ ...stand, anbietbar: false })
  await e.prompt()
  return (await e.userChoice).outcome === 'accepted'
}

export function useInstallation(): Stand {
  return useSyncExternalStore(
    (h) => {
      hoerer.add(h)
      return () => hoerer.delete(h)
    },
    () => stand,
    () => SERVER,
  )
}

/** Grobe Einordnung für die passende Anleitung. iPadOS gibt sich als Mac aus, verrät sich aber über die Berührpunkte. */
export function geraetErkennen(userAgent: string, beruehrpunkte = 0): Geraet {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && beruehrpunkte > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'rechner'
}
