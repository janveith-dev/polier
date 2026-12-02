import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { protokollSchreiben, type ProtokollAenderung } from './abfragen'

export type Speicherstand = 'gespeichert' | 'offen' | 'speichert' | 'fehler'

const ENTPRELLT_MS = 800
const NEUER_VERSUCH_MS = 6000
const NETZFEHLER = /Keine Verbindung/

/**
 * Speichert Änderungen an einem Protokoll von selbst: kurz nach der letzten
 * Eingabe, beim Verlassen eines Felds, beim Wegwischen der App und beim
 * Verlassen der Seite. Die Aufrufe laufen nacheinander, damit kein älterer
 * Stand einen neueren überschreibt. Was nicht ankommt, bleibt vorgemerkt und
 * geht mit dem nächsten Versuch raus.
 */
export function useProtokollSpeicher(protokollId: string, titel: string) {
  const queryClient = useQueryClient()
  const vorgemerkt = useRef<ProtokollAenderung>({})
  const schlange = useRef<Promise<unknown>>(Promise.resolve())
  const unterwegs = useRef(0)
  const zeitgeber = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lebt = useRef(true)
  const titelJetzt = useRef(titel)
  titelJetzt.current = titel
  const [stand, setStand] = useState<Speicherstand>('gespeichert')
  const [fehler, setFehler] = useState<string | null>(null)

  /**
   * Schickt alles Vorgemerkte ab. `einmalig` geht nur mit diesem Versuch raus
   * und wird bei einem Fehler nicht wiederholt (Abschließen, Wieder öffnen).
   * Liefert null, wenn alles gespeichert ist, sonst die Fehlermeldung.
   */
  const senden = useCallback(
    (einmalig?: ProtokollAenderung): Promise<string | null> => {
      clearTimeout(zeitgeber.current)
      unterwegs.current++
      const lauf = schlange.current.then(async () => {
        const paket = vorgemerkt.current
        const alles = { ...paket, ...einmalig }
        try {
          if (Object.keys(alles).length === 0) return null
          vorgemerkt.current = {}
          if (lebt.current) setStand('speichert')
          await protokollSchreiben(queryClient, protokollId, alles)
          if (lebt.current) {
            setFehler(null)
            setStand(Object.keys(vorgemerkt.current).length > 0 ? 'offen' : 'gespeichert')
          }
          return null
        } catch (e) {
          // Nichts verlieren: Was nicht ankam, bleibt vorgemerkt. Inzwischen Getipptes ist neuer und gewinnt.
          vorgemerkt.current = { ...paket, ...vorgemerkt.current }
          const meldung = e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'
          if (lebt.current) {
            setFehler(meldung)
            setStand(Object.keys(vorgemerkt.current).length > 0 ? 'fehler' : 'gespeichert')
            if (NETZFEHLER.test(meldung) && Object.keys(vorgemerkt.current).length > 0) {
              clearTimeout(zeitgeber.current)
              zeitgeber.current = setTimeout(() => void senden(), NEUER_VERSUCH_MS)
            }
          } else if (Object.keys(paket).length > 0) {
            toast.error(`„${titelJetzt.current}“: Die letzten Eingaben wurden nicht gespeichert. ${meldung}`, { duration: 10_000 })
          }
          return meldung
        } finally {
          unterwegs.current--
        }
      })
      schlange.current = lauf
      return lauf
    },
    [queryClient, protokollId],
  )

  /** Merkt eine Änderung vor und speichert sie gleich darauf. */
  const vormerken = useCallback(
    (aenderung: ProtokollAenderung) => {
      vorgemerkt.current = { ...vorgemerkt.current, ...aenderung }
      setStand((alt) => (alt === 'fehler' ? alt : 'offen'))
      clearTimeout(zeitgeber.current)
      zeitgeber.current = setTimeout(() => void senden(), ENTPRELLT_MS)
    },
    [senden],
  )

  /** Nimmt Vorgemerktes zurück, etwa wenn das Protokoll inzwischen abgeschlossen ist. */
  const verwerfen = useCallback((spalten: readonly (keyof ProtokollAenderung)[]) => {
    const rest = { ...vorgemerkt.current }
    for (const spalte of spalten) delete rest[spalte]
    vorgemerkt.current = rest
    if (Object.keys(rest).length === 0 && unterwegs.current === 0) {
      clearTimeout(zeitgeber.current)
      setStand('gespeichert')
      setFehler(null)
    }
  }, [])

  /** Nichts vorgemerkt und nichts unterwegs: Der Stand der Datenbank darf den lokalen ersetzen. */
  const ruhig = useCallback(() => Object.keys(vorgemerkt.current).length === 0 && unterwegs.current === 0, [])

  useEffect(() => {
    lebt.current = true
    const sichern = () => {
      if (Object.keys(vorgemerkt.current).length > 0) void senden()
    }
    const sichtbarkeit = () => {
      if (document.visibilityState === 'hidden') sichern()
    }
    const warnen = (e: BeforeUnloadEvent) => {
      if (!ruhig()) e.preventDefault()
    }
    document.addEventListener('visibilitychange', sichtbarkeit)
    window.addEventListener('pagehide', sichern)
    window.addEventListener('online', sichern)
    window.addEventListener('beforeunload', warnen)
    return () => {
      document.removeEventListener('visibilitychange', sichtbarkeit)
      window.removeEventListener('pagehide', sichern)
      window.removeEventListener('online', sichern)
      window.removeEventListener('beforeunload', warnen)
      // Beim Verlassen der Seite geht der Rest noch raus.
      lebt.current = false
      clearTimeout(zeitgeber.current)
      sichern()
    }
  }, [senden, ruhig])

  return { stand, fehler, vormerken, senden, verwerfen, ruhig }
}
