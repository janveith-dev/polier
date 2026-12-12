import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Laden, Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { useTerminLoeschen, useTerminSpeichern } from '#/features/planung/abfragen'
import { anschrift, datum, isoDatum, uhrzeit } from '#/lib/format'
import { terminGeplant, type Vertrag, type VertragTermin } from './abfragen'
import { zeitraumAus } from './planung'

/** Legt den Wartungstermin in die Plantafel oder verschiebt den, der schon steht. */
export function WartungPlanenDialog({ vertrag, onZu }: { vertrag: Vertrag | null; onZu: () => void }) {
  const termin = vertrag ? terminGeplant(vertrag) : null
  return (
    <Dialog
      offen={vertrag !== null}
      onOffen={(offen) => !offen && onZu()}
      titel={termin ? 'Wartungstermin ändern' : 'Wartungstermin planen'}
      beschreibung={vertrag ? `${vertrag.bezeichnung} · ${vertrag.kunden?.anzeigename ?? ''}` : undefined}
    >
      {vertrag && <Planen key={`${vertrag.id}-${termin?.id ?? 'neu'}`} vertrag={vertrag} termin={termin} onZu={onZu} />}
    </Dialog>
  )
}

function Planen({ vertrag, termin, onZu }: { vertrag: Vertrag; termin: VertragTermin | null; onZu: () => void }) {
  const queryClient = useQueryClient()
  const speichern = useTerminSpeichern()
  const loeschen = useTerminLoeschen()
  const { data: mitarbeiter, isPending } = useQuery(mitarbeiterAbfrage)
  const morgen = isoDatum(addDays(new Date(), 1))
  const [tag, setTag] = useState(termin ? isoDatum(new Date(termin.beginn)) : vertrag.naechste_faelligkeit > morgen ? vertrag.naechste_faelligkeit : morgen)
  const [von, setVon] = useState(termin ? uhrzeit(termin.beginn) : '08:00')
  const [bis, setBis] = useState(termin ? uhrzeit(termin.ende) : '10:00')
  const [wer, setWer] = useState<string[]>(termin ? termin.termin_mitarbeiter.map((z) => z.mitarbeiter_id) : [])
  const [notiz, setNotiz] = useState(termin?.notiz ?? '')
  const [fehler, setFehler] = useState<string | null>(null)

  const fertig = (meldung: string) => {
    toast.success(meldung)
    void queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] })
    onZu()
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    const zeitraum = zeitraumAus(tag, von, bis)
    if (!zeitraum) return setFehler('Gib Tag, Beginn und ein späteres Ende an.')
    if (wer.length === 0) return setFehler('Wähl, wer hinfährt.')
    const objekt = vertrag.objekte ? anschrift(vertrag.objekte) : ''
    speichern.mutate(
      {
        id: termin?.id,
        werte: {
          art: 'wartung',
          titel: `Wartung: ${vertrag.bezeichnung}`,
          kunde_id: vertrag.kunde_id,
          wartungsvertrag_id: vertrag.id,
          beginn: zeitraum.beginn,
          ende: zeitraum.ende,
          ganztaegig: false,
          // Ohne eigenes Objekt gilt in der Plantafel die Anschrift des Kunden.
          ort: objekt === '' ? null : objekt,
          notiz: notiz.trim() === '' ? null : notiz.trim(),
        },
        mitarbeiterIds: wer,
      },
      {
        onSuccess: () => fertig(`Termin am ${datum(tag)} steht in der Plantafel`),
        onError: (err) => setFehler(err.message),
      },
    )
  }

  if (isPending) return <Laden className="py-8" />
  const aktive = (mitarbeiter ?? []).filter((m) => m.aktiv || wer.includes(m.id))

  return (
    <form onSubmit={absenden} noValidate>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-4">
        <Feld label="Tag" pflicht className="col-span-2">
          {(id) => <Eingabe id={id} type="date" value={tag} onChange={(e) => setTag(e.target.value)} />}
        </Feld>
        <Feld label="Von" pflicht>
          {(id) => <Eingabe id={id} type="time" value={von} onChange={(e) => setVon(e.target.value)} />}
        </Feld>
        <Feld label="Bis" pflicht>
          {(id) => <Eingabe id={id} type="time" value={bis} onChange={(e) => setBis(e.target.value)} />}
        </Feld>
        <fieldset className="col-span-2 sm:col-span-4">
          <legend className="text-sm font-semibold text-graphit">
            Wer fährt hin? <span className="text-signal">*</span>
          </legend>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-2">
            {aktive.map((m) => (
              <label key={m.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-signal"
                  checked={wer.includes(m.id)}
                  onChange={(e) => setWer((alt) => (e.target.checked ? [...alt, m.id] : alt.filter((x) => x !== m.id)))}
                />
                {name(m)}
              </label>
            ))}
          </div>
        </fieldset>
        <Feld label="Notiz für den Termin" className="col-span-2 sm:col-span-4">
          {(id) => <Textfeld id={id} rows={2} value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="Zugang, Schlüssel, Ersatzteile …" />}
        </Feld>
      </div>
      <p className="mt-3 text-sm text-grau">
        Fällig ist die Wartung am {datum(vertrag.naechste_faelligkeit)}. Der Termin steht in der Plantafel und bei den Eingeteilten in „Meine Woche“.
      </p>
      {fehler && (
        <Meldung variante="fehler" className="mt-4">
          {fehler}
        </Meldung>
      )}
      <DialogAktionen>
        {termin && (
          <Knopf
            variante="gefahr"
            className="sm:mr-auto"
            laedt={loeschen.isPending}
            onClick={() => loeschen.mutate(termin.id, { onSuccess: () => fertig('Termin gelöscht'), onError: (err) => setFehler(err.message) })}
          >
            <Trash2 className="h-4 w-4" />
            Termin löschen
          </Knopf>
        )}
        <Knopf variante="sekundaer" onClick={onZu}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={speichern.isPending}>
          {termin ? 'Speichern' : 'Termin anlegen'}
        </Knopf>
      </DialogAktionen>
    </form>
  )
}
