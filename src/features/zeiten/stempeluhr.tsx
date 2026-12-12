import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, Square, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { dauer, uhrzeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { uhrSicht, type PufferVorgang } from '#/lib/puffer'
import { laufendeUhrAbfrage } from './abfragen'
import { PositionFeld } from './position-feld'
import { neueKennung, pufferAusfuehren, usePuffer } from './puffer-speicher'

/** Sekunden seit dem Beginn als 1:23:45 */
function laufzeit(beginn: string, jetzt: number): string {
  const sekunden = Math.max(0, Math.floor((jetzt - new Date(beginn).getTime()) / 1000))
  const h = Math.floor(sekunden / 3600)
  const m = Math.floor((sekunden % 3600) / 60)
  const s = sekunden % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * Stempeluhr des angemeldeten Mitarbeiters: Start, mitlaufende Zeit, Stop mit
 * Pause, Tätigkeit und auf Wunsch der Position des Auftrags. Je Person läuft
 * höchstens eine Uhr.
 *
 * Start und Stop gehen auch ohne Netz: Das Gerät merkt sich den Vorgang mit
 * der Uhrzeit des Drückens und trägt ihn nach, sobald der Server erreichbar
 * ist. Bis dahin läuft die Uhr auf dem Gerät.
 */
export function Stempeluhr({ auftragId }: { auftragId?: string | null }) {
  const { mitarbeiter, abo } = useKontext()
  const queryClient = useQueryClient()
  const { data: serverUhr, isPending, isError, fetchStatus } = useQuery(laufendeUhrAbfrage(mitarbeiter.id))
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const puffer = usePuffer(mitarbeiter.id)
  const sicht = uhrSicht(puffer, serverUhr?.id ?? null)
  // Die Uhr, die der Nutzer sieht: die vom Server oder eine, die bisher nur auf dem Gerät läuft.
  const uhr =
    sicht.art === 'lokal'
      ? { id: sicht.uhr.id, beginn: sicht.uhr.beginn, auftrag_id: sicht.uhr.auftrag_id, angebot_position_id: null, taetigkeit: null, pause_minuten: 0, auftraege: null, wartet: true }
      : sicht.art === 'server' && serverUhr
        ? { ...serverUhr, wartet: false }
        : null
  // Ohne Netz kommt keine Antwort: Dann nicht ewig „Lädt“ zeigen, starten geht trotzdem.
  const laedt = isPending && !isError && fetchStatus !== 'paused' && sicht.art !== 'lokal'

  const ausfuehren = useMutation({
    // Ohne Netz würde die Mutation sonst warten, bis es wieder da ist. Genau dann soll der Puffer greifen.
    networkMode: 'always',
    mutationFn: (vorgang: PufferVorgang) => pufferAusfuehren(mitarbeiter.id, vorgang),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['zeiten'] }),
  })

  const [auftrag, setAuftrag] = useState<string>(auftragId ?? '')
  const [position, setPosition] = useState('')
  const [pause, setPause] = useState('0')
  const [taetigkeit, setTaetigkeit] = useState('')
  const [jetzt, setJetzt] = useState(() => Date.now())

  // Die Uhr wird bei jedem Zeichnen neu zusammengesetzt: Die Effekte hängen an ihrer Kennung, nicht am Objekt.
  const uhrId = uhr?.id

  // Vorgabe von außen (z. B. der heutige Einsatz) übernehmen, solange keine Uhr läuft.
  useEffect(() => {
    if (!uhrId && auftragId) setAuftrag(auftragId)
  }, [auftragId, uhrId])

  // Läuft eine Uhr, zeigt das Formular deren Werte. Bewusst nur beim Wechsel
  // der Uhr, damit Eingaben beim Nachladen nicht überschrieben werden.
  useEffect(() => {
    if (uhr) {
      setAuftrag(uhr.auftrag_id ?? '')
      setPosition(uhr.angebot_position_id ?? '')
      setTaetigkeit(uhr.taetigkeit ?? '')
      setPause(String(uhr.pause_minuten))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uhrId])

  useEffect(() => {
    if (!uhrId) return
    setJetzt(Date.now())
    const takt = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(takt)
  }, [uhrId])

  function start() {
    ausfuehren.mutate(
      { art: 'zeit_anlegen', id: neueKennung(), werte: { auftrag_id: auftrag || null, beginn: new Date().toISOString() } },
      {
        onSuccess: (wie) => (wie === 'ok' ? toast.success('Uhr läuft') : toast.success('Uhr läuft. Kein Netz: Polier trägt den Start nach.', { duration: 6000 })),
        onError: (e) => toast.error(e.message),
      },
    )
  }

  function stop() {
    if (!uhr) return
    const pauseMinuten = Math.max(0, Math.trunc(Number(pause) || 0))
    const ende = new Date()
    ausfuehren.mutate(
      {
        art: 'zeit_aendern',
        id: uhr.id,
        werte: {
          ende: ende.toISOString(),
          pause_minuten: pauseMinuten,
          taetigkeit: taetigkeit.trim() || null,
          auftrag_id: auftrag || null,
          angebot_position_id: (auftrag && position) || null,
        },
      },
      {
        onSuccess: (wie) => {
          const minuten = Math.max(0, Math.floor((ende.getTime() - new Date(uhr.beginn).getTime()) / 60000) - pauseMinuten)
          toast.success(wie === 'ok' ? `Gestoppt: ${dauer(minuten)}` : `Gestoppt: ${dauer(minuten)}. Kein Netz: Polier trägt den Stop nach.`, wie === 'ok' ? undefined : { duration: 6000 })
          setPause('0')
          setTaetigkeit('')
          setPosition('')
        },
        onError: (e) => toast.error(e.message),
      },
    )
  }

  const auftragFeld = (id: string) => (
    <Auswahl
      id={id}
      value={auftrag}
      onChange={(e) => {
        setAuftrag(e.target.value)
        // Die Position gehört zum Auftrag: Mit ihm wechselt die Auswahl.
        setPosition('')
      }}
    >
      <option value="">Ohne Auftrag</option>
      {uhr?.auftraege && !auftraege.some((a) => a.id === uhr.auftraege?.id) && (
        <option value={uhr.auftraege.id}>
          {uhr.auftraege.nummer} · {uhr.auftraege.titel}
        </option>
      )}
      {auftraege.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nummer} · {a.titel}
        </option>
      ))}
    </Auswahl>
  )

  return (
    <Karte>
      <KartenKopf titel="Stempeluhr" />
      <div className="p-5">
        {laedt ? (
          <p className="text-grau">Lädt …</p>
        ) : uhr ? (
          <div className="flex flex-col gap-4">
            <div>
              <p className="eyebrow !text-signal-hover">Uhr läuft seit {uhrzeit(uhr.beginn)}</p>
              {uhr.wartet && (
                <p className="mt-1 flex items-center gap-1.5 text-sm text-grau">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  Noch nicht übertragen. Der Start steht auf diesem Gerät und wird nachgetragen.
                </p>
              )}
              <p className="zahl mt-1 text-[40px] font-medium leading-none" role="timer" aria-label="Laufende Zeit">
                {laufzeit(uhr.beginn, jetzt)}
              </p>
            </div>
            <Feld label="Auftrag">{auftragFeld}</Feld>
            <PositionFeld auftragId={auftrag} wert={position} onWert={setPosition} gross />
            <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <Feld label="Pause (Min.)">
                {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={0} step={5} value={pause} onChange={(e) => setPause(e.target.value)} className="zahl" />}
              </Feld>
              <Feld label="Tätigkeit">
                {(id) => <Eingabe id={id} value={taetigkeit} placeholder="z. B. Decke gestrichen" onChange={(e) => setTaetigkeit(e.target.value)} />}
              </Feld>
            </div>
            <Knopf onClick={stop} laedt={ausfuehren.isPending} className="h-12 bg-graphit text-base hover:bg-graphit-3">
              <Square className="h-4 w-4 fill-current" />
              Stop
            </Knopf>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Feld label="Auftrag" hinweis="Kannst du auch beim Stoppen noch wählen.">
              {auftragFeld}
            </Feld>
            <Knopf onClick={start} laedt={ausfuehren.isPending} disabled={!abo.schreibbar} className="h-12 text-base">
              <Play className="h-4 w-4 fill-current" />
              Start
            </Knopf>
            {!abo.schreibbar && <p className="text-sm text-grau">Polier ist im Lesemodus. Stempeln geht gerade nicht.</p>}
          </div>
        )}
      </div>
    </Karte>
  )
}
