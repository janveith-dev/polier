import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { istNetzfehler } from '#/lib/puffer'
import { protokollAbfrage, protokollSchreiben, type ProtokollAenderung } from './abfragen'
import { entwurfLage, ohneAbschluss, type ServerStand, type Wer } from './entwurf'
import { entwurfHolen, entwurfMerken, entwurfVergessen, entwurfVoll, entwurfZurueckhalten, inReihe, seiteAuf, seiteZu, serverStand } from './entwurf-speicher'

/**
 * gemerkt: Das Netz fehlt, die Eingaben liegen auf dem Gerät und gehen später raus.
 * fehler: Der Server hat abgelehnt oder das Gerät kann nichts ablegen.
 */
export type Speicherstand = 'gespeichert' | 'offen' | 'speichert' | 'gemerkt' | 'fehler'

/** Eingaben vom Gerät, die nicht von selbst übernommen wurden. Der Nutzer entscheidet. */
export interface Zurueckgehalten {
  aenderung: ProtokollAenderung
  /** Wessen Unterschrift nicht mehr auf dem Gerät liegt. */
  fehlend: Wer[]
  gemerkt_am: string
  grund: string | null
}

const ENTPRELLT_MS = 800
const NEUER_VERSUCH_MS = 6000
const NETZFEHLER = /Keine Verbindung/
const leer = (a: ProtokollAenderung) => Object.keys(a).length === 0

/**
 * Speichert Änderungen an einem Protokoll von selbst: kurz nach der letzten
 * Eingabe, beim Verlassen eines Felds, beim Wegwischen der App und beim
 * Verlassen der Seite. Die Aufrufe laufen nacheinander, damit kein älterer
 * Stand einen neueren überschreibt.
 *
 * Alles, was der Server noch nicht bestätigt hat, liegt zusätzlich als Entwurf
 * auf dem Gerät (siehe ./entwurf). Fehlt das Netz, geht nichts verloren: Die
 * Seite versucht es weiter, und wird sie geschlossen, trägt Polier im
 * Hintergrund nach. Beim nächsten Öffnen kommen die Eingaben zurück.
 */
export function useProtokollSpeicher(protokoll: { id: string; titel: string; aktualisiert_am: string }, mitarbeiterId: string, onUebernommen: (aenderung: ProtokollAenderung) => void) {
  const protokollId = protokoll.id
  const queryClient = useQueryClient()
  /** Wartet auf den nächsten Versuch. */
  const vorgemerkt = useRef<ProtokollAenderung>({})
  /** Alles, was der Server noch nicht bestätigt hat: das Vorgemerkte und das, was gerade unterwegs ist. */
  const unbestaetigt = useRef<ProtokollAenderung>({})
  /** Stand der Zeile, auf dem das Unbestätigte aufsetzt. */
  const basis = useRef(protokoll.aktualisiert_am)
  /** Eingaben vom Gerät gehen nur raus, wenn das Protokoll noch den Stand von damals hat. */
  const pruefen = useRef(false)
  /**
   * Seit dem letzten bestätigten Stand hat das Netz gefehlt. Was danach rausgeht,
   * hat gewartet und wird deshalb ebenfalls nur auf dem Stand von damals geschrieben.
   */
  const haengt = useRef(false)
  const unterwegs = useRef(0)
  const zeitgeber = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lebt = useRef(true)
  const titelJetzt = useRef(protokoll.titel)
  titelJetzt.current = protokoll.titel
  const uebernommen = useRef(onUebernommen)
  uebernommen.current = onUebernommen
  // Solange nichts Unbestätigtes hier liegt, gilt der Stand, den die Seite gerade zeigt.
  if (leer(unbestaetigt.current)) basis.current = protokoll.aktualisiert_am

  const [stand, setStand] = useState<Speicherstand>('gespeichert')
  const [fehler, setFehler] = useState<string | null>(null)
  const [bereit, setBereit] = useState(() => entwurfHolen(mitarbeiterId, protokollId) === null)
  const [zurueck, setZurueck] = useState<Zurueckgehalten | null>(null)
  const [abschlussWartet, setAbschlussWartet] = useState(false)

  /** Legt das Unbestätigte auf dem Gerät ab. Liefert, ob es dort sicher liegt. */
  const ablegen = useCallback((): boolean => {
    const offen = unbestaetigt.current
    if (lebt.current) setAbschlussWartet(offen.status === 'abgeschlossen')
    try {
      entwurfMerken(mitarbeiterId, protokollId, { titel: titelJetzt.current, basis: basis.current, aenderung: offen, haengt: haengt.current }).catch(() => {
        toast.error('Die Unterschrift ließ sich auf diesem Gerät nicht zwischenspeichern. Lass die Seite offen, bis sie gespeichert ist.', { duration: 10_000, id: 'unterschrift-lager' })
      })
      return true
    } catch {
      // Speicher gesperrt oder voll: Dann bleibt nur die offene Seite.
      return false
    }
  }, [mitarbeiterId, protokollId])

  /**
   * Schickt alles Vorgemerkte ab. `einmalig` geht nur mit diesem Versuch raus
   * und wird bei einem Fehler nicht wiederholt (Titel ändern, Wieder öffnen).
   * Mit `ohneNetzMerken` bleibt es vorgemerkt, wenn nur das Netz fehlt (Abschließen).
   * Liefert null, wenn alles gespeichert ist, sonst die Fehlermeldung.
   */
  const senden = useCallback(
    (einmalig?: ProtokollAenderung, ohneNetzMerken = false): Promise<string | null> => {
      clearTimeout(zeitgeber.current)
      unterwegs.current++
      return inReihe(protokollId, async () => {
        const paket = vorgemerkt.current
        const alles = { ...paket, ...einmalig }
        try {
          if (leer(alles)) return null
          vorgemerkt.current = {}
          // Ohne Netz bleibt „gemerkt“ stehen, auch während es die Seite wieder versucht.
          if (lebt.current) setStand((alt) => (alt === 'gemerkt' ? alt : 'speichert'))
          const zeile = await protokollSchreiben(queryClient, protokollId, alles, pruefen.current || haengt.current ? basis.current : undefined)
          if (!zeile) {
            // Das Protokoll hat nicht mehr den Stand, auf dem die wartenden Eingaben aufsetzen.
            const jetzt = await serverStand(protokollId)
            const lage = entwurfLage(alles, basis.current, jetzt)
            if (lage !== 'erledigt') {
              const offen = { ...unbestaetigt.current, ...einmalig, ...vorgemerkt.current }
              const grund =
                lage === 'weg'
                  ? 'Das Protokoll gibt es nicht mehr.'
                  : lage === 'abgeschlossen'
                    ? 'Das Protokoll ist inzwischen abgeschlossen.'
                    : lage === 'geaendert'
                      ? 'Das Protokoll wurde inzwischen geändert.'
                      : 'Das ist gerade nicht möglich. Entweder fehlt dir die Berechtigung oder Polier ist im Lesemodus.'
              haengt.current = true
              unbestaetigt.current = offen
              ablegen()
              entwurfZurueckhalten(mitarbeiterId, protokollId, lage === 'weg' ? 'verwaist' : lage === 'geaendert' || lage === 'abgeschlossen' ? 'geaendert' : 'abgelehnt', grund)
              vorgemerkt.current = {}
              unbestaetigt.current = {}
              pruefen.current = false
              haengt.current = false
              if (lebt.current) {
                setZurueck({ aenderung: offen, fehlend: [], gemerkt_am: new Date().toISOString(), grund })
                setAbschlussWartet(false)
                setFehler(null)
                setStand('gespeichert')
              } else {
                toast.error(`„${titelJetzt.current}“: ${grund} Deine Eingaben liegen noch auf diesem Gerät. Öffne das Protokoll, um zu entscheiden.`, { duration: 12_000 })
              }
              // Die Seite zeigt wieder, was auf dem Server steht.
              void queryClient.invalidateQueries({ queryKey: protokollAbfrage(protokollId).queryKey })
              return grund
            }
            // Ein früherer Versuch kam an, nur die Antwort nicht.
            basis.current = jetzt?.aktualisiert_am ?? basis.current
            void queryClient.invalidateQueries({ queryKey: protokollAbfrage(protokollId).queryKey })
          } else {
            basis.current = zeile.aktualisiert_am
          }
          pruefen.current = false
          haengt.current = false
          // Bestätigt ist, was genau so rausging. Inzwischen Getipptes ist neuer und bleibt offen.
          const rest = { ...unbestaetigt.current }
          for (const spalte of Object.keys(alles) as (keyof ProtokollAenderung)[]) if (rest[spalte] === alles[spalte]) delete rest[spalte]
          unbestaetigt.current = { ...rest, ...vorgemerkt.current }
          ablegen()
          if (lebt.current) {
            setFehler(null)
            setStand(leer(vorgemerkt.current) ? 'gespeichert' : 'offen')
          }
          return null
        } catch (e) {
          const meldung = e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'
          const netz = NETZFEHLER.test(meldung) || istNetzfehler(e, navigator.onLine)
          // Nichts verlieren: Was nicht ankam, bleibt vorgemerkt. Inzwischen Getipptes ist neuer und gewinnt.
          const spaeter = vorgemerkt.current
          const vorher = unbestaetigt.current
          const dazu = netz && ohneNetzMerken && einmalig ? einmalig : {}
          vorgemerkt.current = { ...paket, ...dazu, ...spaeter }
          unbestaetigt.current = { ...vorher, ...dazu, ...spaeter }
          if (netz) haengt.current = true
          let aufGeraet = ablegen()
          if (!aufGeraet && !leer(dazu)) {
            // Ohne Ablage auf dem Gerät wäre der Abschluss nur ein Versprechen der offenen Seite.
            vorgemerkt.current = { ...paket, ...spaeter }
            unbestaetigt.current = { ...vorher, ...spaeter }
            aufGeraet = ablegen()
          }
          const offen = !leer(vorgemerkt.current)
          if (lebt.current) {
            setFehler(meldung)
            setStand(!offen ? 'gespeichert' : netz && aufGeraet ? 'gemerkt' : 'fehler')
            if (netz && offen) {
              clearTimeout(zeitgeber.current)
              zeitgeber.current = setTimeout(() => void senden(), NEUER_VERSUCH_MS)
            }
          } else if (offen) {
            // Die Seite ist schon zu: Was auf dem Gerät liegt, trägt Polier im Hintergrund nach.
            if (aufGeraet) toast(`„${titelJetzt.current}“: ${netz ? 'Kein Netz. ' : ''}Die letzten Eingaben liegen auf diesem Gerät, Polier trägt sie nach.`, { duration: 8000 })
            else toast.error(`„${titelJetzt.current}“: Die letzten Eingaben wurden nicht gespeichert. ${meldung}`, { duration: 10_000 })
          }
          return meldung
        } finally {
          unterwegs.current--
        }
      })
    },
    [queryClient, protokollId, mitarbeiterId, ablegen],
  )

  /** Merkt eine Änderung vor und speichert sie gleich darauf. */
  const vormerken = useCallback(
    (aenderung: ProtokollAenderung) => {
      vorgemerkt.current = { ...vorgemerkt.current, ...aenderung }
      unbestaetigt.current = { ...unbestaetigt.current, ...aenderung }
      ablegen()
      setStand((alt) => (alt === 'fehler' || alt === 'gemerkt' ? alt : 'offen'))
      clearTimeout(zeitgeber.current)
      zeitgeber.current = setTimeout(() => void senden(), ENTPRELLT_MS)
    },
    [senden, ablegen],
  )

  /** Nimmt Vorgemerktes zurück, etwa wenn das Protokoll inzwischen abgeschlossen ist. */
  const verwerfen = useCallback(
    (spalten: readonly (keyof ProtokollAenderung)[]) => {
      if (leer(unbestaetigt.current) && leer(vorgemerkt.current)) return
      const rest = { ...vorgemerkt.current }
      const offen = { ...unbestaetigt.current }
      for (const spalte of spalten) {
        delete rest[spalte]
        delete offen[spalte]
      }
      vorgemerkt.current = rest
      unbestaetigt.current = offen
      ablegen()
      if (leer(rest) && unterwegs.current === 0) {
        clearTimeout(zeitgeber.current)
        setStand('gespeichert')
        setFehler(null)
      }
    },
    [ablegen],
  )

  /** Nichts vorgemerkt und nichts unterwegs: Der Stand der Datenbank darf den lokalen ersetzen. */
  const ruhig = useCallback(() => leer(vorgemerkt.current) && unterwegs.current === 0, [])

  /** Hat ein Abschluss ohne Netz geklappt, steht er hier, bis er raus ist. */
  const abschlussVorgemerkt = useCallback(() => unbestaetigt.current.status === 'abgeschlossen', [])

  /** Nimmt den vorgemerkten Abschluss zurück. Die Eingaben bleiben und gehen weiter raus. */
  const abschlussZuruecknehmen = useCallback(() => {
    const { status: _a, ...rest } = vorgemerkt.current
    const { status: _b, ...offen } = unbestaetigt.current
    vorgemerkt.current = rest
    unbestaetigt.current = offen
    ablegen()
    if (leer(rest) && unterwegs.current === 0) setStand('gespeichert')
  }, [ablegen])

  /** Übernimmt zurückgehaltene Eingaben über den Stand, der jetzt auf dem Server steht. */
  const entwurfUebernehmen = useCallback(() => {
    if (!zurueck) return
    // Den Abschluss bestätigt der Nutzer danach bewusst neu.
    const aenderung = ohneAbschluss(zurueck.aenderung)
    setZurueck(null)
    if (leer(aenderung)) {
      entwurfVergessen(mitarbeiterId, protokollId)
      return
    }
    pruefen.current = false
    haengt.current = false
    vorgemerkt.current = aenderung
    unbestaetigt.current = aenderung
    uebernommen.current(aenderung)
    ablegen()
    setStand('offen')
    void senden()
  }, [zurueck, mitarbeiterId, protokollId, ablegen, senden])

  const entwurfVerwerfen = useCallback(() => {
    entwurfVergessen(mitarbeiterId, protokollId)
    setZurueck(null)
  }, [mitarbeiterId, protokollId])

  // Liegen von einem früheren Besuch noch Eingaben auf dem Gerät? Dann kommen sie zurück.
  useEffect(() => {
    if (entwurfHolen(mitarbeiterId, protokollId) === null) {
      setBereit(true)
      return
    }
    let ab = false
    void (async () => {
      // Erst wenn nichts mehr unterwegs ist: Die Seite von eben schickt vielleicht noch ihren Rest ab.
      await inReihe(protokollId, async () => undefined)
      const entwurf = entwurfHolen(mitarbeiterId, protokollId)
      if (ab) return
      if (!entwurf) {
        setBereit(true)
        return
      }
      const { aenderung, fehlend } = await entwurfVoll(mitarbeiterId, entwurf)
      if (ab) return
      const zeile = (queryClient.getQueryData(protokollAbfrage(protokollId).queryKey) ?? null) as ServerStand | null
      const lage = entwurfLage(aenderung, entwurf.basis, zeile)
      if (lage === 'erledigt' && fehlend.length === 0) {
        entwurfVergessen(mitarbeiterId, protokollId)
      } else if (lage === 'uebernehmen' && entwurf.zustand === 'wartet' && fehlend.length === 0) {
        basis.current = entwurf.basis
        pruefen.current = true
        haengt.current = entwurf.haengt
        vorgemerkt.current = aenderung
        unbestaetigt.current = aenderung
        uebernommen.current(aenderung)
        setAbschlussWartet(aenderung.status === 'abgeschlossen')
        setStand('offen')
        void senden()
      } else {
        setZurueck({ aenderung, fehlend, gemerkt_am: entwurf.gemerkt_am, grund: entwurf.grund ?? null })
      }
      setBereit(true)
    })()
    return () => {
      ab = true
    }
    // Nur beim Öffnen der Seite: Danach führt sie den Entwurf selbst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protokollId, mitarbeiterId])

  useEffect(() => {
    lebt.current = true
    seiteAuf(protokollId)
    const sichern = () => {
      if (!leer(vorgemerkt.current)) void senden()
    }
    const sichtbarkeit = () => {
      if (document.visibilityState === 'hidden') sichern()
    }
    const warnen = (e: BeforeUnloadEvent) => {
      // Was auf dem Gerät liegt, geht nicht verloren: Dann braucht es keine Warnung.
      if (!ruhig() && entwurfHolen(mitarbeiterId, protokollId) === null) e.preventDefault()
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
      // Erst danach kümmert sich der Nachtrag im Hintergrund um das, was liegen bleibt.
      void inReihe(protokollId, async () => undefined).then(() => seiteZu(protokollId))
    }
  }, [senden, ruhig, protokollId, mitarbeiterId])

  return { stand, fehler, vormerken, senden, verwerfen, ruhig, bereit, zurueck, entwurfUebernehmen, entwurfVerwerfen, abschlussWartet, abschlussVorgemerkt, abschlussZuruecknehmen }
}
