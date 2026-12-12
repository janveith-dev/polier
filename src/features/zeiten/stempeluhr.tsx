import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Play, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { dauer, uhrzeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { laufendeUhrAbfrage, useUhrStarten, useZeitSpeichern } from './abfragen'
import { PositionFeld } from './position-feld'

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
 */
export function Stempeluhr({ auftragId }: { auftragId?: string | null }) {
  const { mitarbeiter, abo } = useKontext()
  const { data: uhr, isPending } = useQuery(laufendeUhrAbfrage(mitarbeiter.id))
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const starten = useUhrStarten()
  const speichern = useZeitSpeichern()

  const [auftrag, setAuftrag] = useState<string>(auftragId ?? '')
  const [position, setPosition] = useState('')
  const [pause, setPause] = useState('0')
  const [taetigkeit, setTaetigkeit] = useState('')
  const [jetzt, setJetzt] = useState(() => Date.now())

  // Vorgabe von außen (z. B. der heutige Einsatz) übernehmen, solange keine Uhr läuft.
  useEffect(() => {
    if (!uhr && auftragId) setAuftrag(auftragId)
  }, [auftragId, uhr])

  // Läuft eine Uhr, zeigt das Formular deren Werte. Bewusst nur beim Wechsel
  // der Uhr, damit Eingaben beim Nachladen nicht überschrieben werden.
  const uhrId = uhr?.id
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
    if (!uhr) return
    setJetzt(Date.now())
    const takt = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(takt)
  }, [uhr])

  function start() {
    starten.mutate(
      { auftragId: auftrag || null },
      {
        onSuccess: () => toast.success('Uhr läuft'),
        onError: (e) => toast.error(e.message),
      },
    )
  }

  function stop() {
    if (!uhr) return
    const pauseMinuten = Math.max(0, Math.trunc(Number(pause) || 0))
    const ende = new Date()
    speichern.mutate(
      {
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
        onSuccess: () => {
          const minuten = Math.max(0, Math.floor((ende.getTime() - new Date(uhr.beginn).getTime()) / 60000) - pauseMinuten)
          toast.success(`Gestoppt: ${dauer(minuten)}`)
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
        {isPending ? (
          <p className="text-grau">Lädt …</p>
        ) : uhr ? (
          <div className="flex flex-col gap-4">
            <div>
              <p className="eyebrow !text-signal-hover">Uhr läuft seit {uhrzeit(uhr.beginn)}</p>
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
            <Knopf onClick={stop} laedt={speichern.isPending} className="h-12 bg-graphit text-base hover:bg-graphit-3">
              <Square className="h-4 w-4 fill-current" />
              Stop
            </Knopf>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Feld label="Auftrag" hinweis="Kannst du auch beim Stoppen noch wählen.">
              {auftragFeld}
            </Feld>
            <Knopf onClick={start} laedt={starten.isPending} disabled={!abo.schreibbar} className="h-12 text-base">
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
