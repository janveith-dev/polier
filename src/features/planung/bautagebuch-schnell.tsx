import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { isoDatum } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { neueKennung, pufferAusfuehren } from '#/features/zeiten/puffer-speicher'

const WETTER = ['Sonnig', 'Bewölkt', 'Regen', 'Schnee', 'Frost', 'Wind', 'Innenarbeiten']

interface Vorschlag {
  id: string
  nummer: string | null
  titel: string
}

/**
 * Schnelleintrag ins Bautagebuch von unterwegs: Auftrag, Wetter, ein paar Sätze.
 * `vorschlaege` sind die Aufträge der eigenen Einsätze, sie stehen in der Auswahl oben.
 */
export function BautagebuchSchnell({ auftragId, vorschlaege = [], onGespeichert }: { auftragId?: string; vorschlaege?: Vorschlag[]; onGespeichert?: () => void }) {
  const { abo, mitarbeiter } = useKontext()
  const queryClient = useQueryClient()
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const [auftrag, setAuftrag] = useState(auftragId ?? vorschlaege[0]?.id ?? '')
  const [datum, setDatum] = useState(() => isoDatum(new Date()))
  const [wetter, setWetter] = useState('')
  const [text, setText] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  // Kommen die eigenen Einsätze erst nach dem ersten Rendern, wird der erste vorbelegt.
  const ersterVorschlag = vorschlaege[0]?.id
  useEffect(() => {
    if (!auftragId && ersterVorschlag) setAuftrag((alt) => alt || ersterVorschlag)
  }, [auftragId, ersterVorschlag])

  const weitere = auftraege.filter((a) => !vorschlaege.some((v) => v.id === a.id))

  const speichern = useMutation({
    // Ohne Netz würde die Mutation sonst warten, bis es wieder da ist. Genau dann soll der Puffer greifen.
    networkMode: 'always',
    mutationFn: () =>
      pufferAusfuehren(mitarbeiter.id, { art: 'tagebuch_anlegen', id: neueKennung(), werte: { auftrag_id: auftrag, datum, wetter: wetter || null, text: text.trim() } }),
    onSuccess: (wie) => {
      if (wie === 'ok') toast.success('Im Bautagebuch eingetragen')
      else toast.success('Eintrag gemerkt. Kein Netz: Polier trägt ihn nach.', { duration: 6000 })
      setText('')
      void queryClient.invalidateQueries({ queryKey: ['bautagebuch'] })
      void queryClient.invalidateQueries({ queryKey: ['auftraege'] })
      onGespeichert?.()
    },
    onError: (e) => setFehler(e.message),
  })

  function senden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    if (!auftrag) {
      setFehler('Wähle den Auftrag.')
      return
    }
    if (!text.trim()) {
      setFehler('Schreib kurz, was heute war.')
      return
    }
    speichern.mutate()
  }

  return (
    <form onSubmit={senden} noValidate className="flex flex-col gap-3.5">
      {!auftragId && (
        <Feld label="Auftrag" pflicht>
          {(id) => (
            <Auswahl id={id} value={auftrag} onChange={(e) => setAuftrag(e.target.value)}>
              <option value="">Auftrag wählen</option>
              {vorschlaege.length > 0 && (
                <optgroup label="Deine Einsätze">
                  {vorschlaege.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nummer} · {v.titel}
                    </option>
                  ))}
                </optgroup>
              )}
              {weitere.length > 0 && (
                <optgroup label="Laufende Aufträge">
                  {weitere.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nummer} · {a.titel}
                    </option>
                  ))}
                </optgroup>
              )}
            </Auswahl>
          )}
        </Feld>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Feld label="Datum">{(id) => <Eingabe id={id} type="date" value={datum} max={isoDatum(new Date())} onChange={(e) => setDatum(e.target.value)} />}</Feld>
        <Feld label="Wetter">
          {(id) => (
            <Auswahl id={id} value={wetter} onChange={(e) => setWetter(e.target.value)}>
              <option value="">–</option>
              {WETTER.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
      </div>
      <Feld label="Was war heute?" pflicht>
        {(id) => <Textfeld id={id} rows={3} value={text} placeholder="Erledigt, Besonderheiten, Absprachen mit dem Kunden …" onChange={(e) => setText(e.target.value)} />}
      </Feld>
      {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
      <Knopf type="submit" variante="sekundaer" laedt={speichern.isPending} disabled={!abo.schreibbar}>
        Eintragen
      </Knopf>
      {!abo.schreibbar && <p className="text-sm text-grau">Polier ist im Lesemodus. Einträge gehen gerade nicht.</p>}
    </form>
  )
}
