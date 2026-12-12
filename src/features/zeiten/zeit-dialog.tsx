import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { Angabe, Badge, Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { datum, dauer, isoDatum, uhrzeit } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'
import { auftragPositionenAbfrage, useZeitSpeichern, useZeitenStatus, type Zeit } from './abfragen'
import { ZEIT_STATUS, sperrgrund, zeitStatus } from './freigabe'
import { PositionFeld } from './position-feld'

interface ZeitDialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  zeit?: Zeit
  /** Vorbelegung für neue Einträge */
  mitarbeiterId?: string
  tag?: Date
}

/** Zeit nachtragen oder korrigieren. Was eingereicht oder freigegeben ist, zeigt der Dialog nur an. */
export function ZeitDialog({ offen, onOffen, zeit, mitarbeiterId, tag }: ZeitDialogProps) {
  const { mitarbeiter: ich } = useKontext()
  const grund = zeit ? sperrgrund(zeit.status, istBuero(ich.rolle)) : null
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={!zeit ? 'Zeit nachtragen' : grund ? 'Zeit ansehen' : 'Zeit bearbeiten'} breite="schmal">
      {offen &&
        (zeit && grund ? (
          <ZeitAnsicht key={zeit.id} zeit={zeit} grund={grund} onFertig={() => onOffen(false)} />
        ) : (
          <ZeitFormular key={zeit?.id ?? 'neu'} zeit={zeit} mitarbeiterId={mitarbeiterId} tag={tag} onFertig={() => onOffen(false)} />
        ))}
    </Dialog>
  )
}

/** Gesperrter Eintrag: was drinsteht, warum er sich nicht ändern lässt und wie man ihn wieder aufbekommt. */
function ZeitAnsicht({ zeit, grund, onFertig }: { zeit: Zeit; grund: string; onFertig: () => void }) {
  const { mitarbeiter: ich, abo } = useKontext()
  const buero = istBuero(ich.rolle)
  const status = zeitStatus(zeit.status)
  const { data: positionen = [] } = useQuery({ ...auftragPositionenAbfrage(zeit.auftrag_id ?? ''), enabled: Boolean(zeit.auftrag_id && zeit.angebot_position_id) })
  const position = positionen.find((p) => p.id === zeit.angebot_position_id)
  const setzen = useZeitenStatus()

  // Monteure holen Eingereichtes zurück, das Büro nimmt die Freigabe zurück.
  const zurueck = status === 'freigegeben' ? (buero ? { text: 'Freigabe zurücknehmen', nach: 'eingereicht' as const, meldung: 'Freigabe zurückgenommen' } : null) : { text: 'Zurückholen', nach: 'offen' as const, meldung: 'Zurückgeholt. Jetzt kannst du die Zeit ändern.' }

  return (
    <div className="flex flex-col gap-4">
      <Meldung variante={status === 'freigegeben' ? 'erfolg' : 'stahl'}>{grund}</Meldung>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
        {buero && <Angabe label="Mitarbeiter">{name(zeit.mitarbeiter)}</Angabe>}
        <Angabe label="Status">
          <Badge variante={ZEIT_STATUS[status].variante}>{ZEIT_STATUS[status].label}</Badge>
        </Angabe>
        <Angabe label="Datum">
          <span className="zahl">{datum(zeit.beginn)}</span>
        </Angabe>
        <Angabe label="Zeit">
          <span className="zahl">
            {uhrzeit(zeit.beginn)}–{zeit.ende ? uhrzeit(zeit.ende) : ''}
          </span>
        </Angabe>
        <Angabe label="Pause">
          <span className="zahl">{zeit.pause_minuten} min</span>
        </Angabe>
        <Angabe label="Dauer">
          <span className="zahl">{dauer(zeit.minuten)}</span>
        </Angabe>
        <Angabe label="Auftrag" className="col-span-2">
          {zeit.auftraege && `${zeit.auftraege.nummer} · ${zeit.auftraege.titel}`}
        </Angabe>
        {zeit.angebot_position_id && (
          <Angabe label="Position" className="col-span-2">
            {position?.kurztext}
          </Angabe>
        )}
        <Angabe label="Tätigkeit" className="col-span-2">
          {zeit.taetigkeit}
        </Angabe>
        {zeit.notiz && (
          <Angabe label="Notiz" className="col-span-2">
            <span className="whitespace-pre-wrap">{zeit.notiz}</span>
          </Angabe>
        )}
        {status === 'freigegeben' && zeit.freigegeben_am && (
          <Angabe label="Freigegeben am" className="col-span-2">
            <span className="zahl">{datum(zeit.freigegeben_am)}</span>
          </Angabe>
        )}
      </div>
      <DialogAktionen>
        <Knopf variante="sekundaer" className="h-11" onClick={onFertig}>
          Schließen
        </Knopf>
        {zurueck && abo.schreibbar && (
          <Knopf
            className="h-11"
            laedt={setzen.isPending}
            onClick={() =>
              setzen.mutate(
                { ids: [zeit.id], von: status, nach: zurueck.nach },
                {
                  onSuccess: (anzahl) => {
                    if (anzahl === 0) toast.error('Der Eintrag hat sich inzwischen geändert. Schau noch einmal in die Liste.')
                    else toast.success(zurueck.meldung)
                    onFertig()
                  },
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          >
            {zurueck.text}
          </Knopf>
        )}
      </DialogAktionen>
    </div>
  )
}

function ZeitFormular({ zeit, mitarbeiterId, tag, onFertig }: { zeit?: Zeit; mitarbeiterId?: string; tag?: Date; onFertig: () => void }) {
  const { mitarbeiter: ich } = useKontext()
  const buero = istBuero(ich.rolle)
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const { data: alle = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: buero })
  const speichern = useZeitSpeichern()

  const laeuft = Boolean(zeit && !zeit.ende)
  const [werte, setWerte] = useState(() => ({
    mitarbeiter_id: zeit?.mitarbeiter_id ?? mitarbeiterId ?? ich.id,
    datum: zeit ? isoDatum(parseISO(zeit.beginn)) : isoDatum(tag ?? new Date()),
    von: zeit ? format(parseISO(zeit.beginn), 'HH:mm') : '07:00',
    bis: zeit?.ende ? format(parseISO(zeit.ende), 'HH:mm') : zeit ? '' : '16:00',
    pause: String(zeit?.pause_minuten ?? 30),
    auftrag_id: zeit?.auftrag_id ?? '',
    angebot_position_id: zeit?.angebot_position_id ?? '',
    taetigkeit: zeit?.taetigkeit ?? '',
    notiz: zeit?.notiz ?? '',
  }))
  const [fehler, setFehler] = useState<string | null>(null)
  const setze = (feld: keyof typeof werte) => (e: { target: { value: string } }) => setWerte((alt) => ({ ...alt, [feld]: e.target.value }))

  async function senden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    if (!werte.datum || !werte.von) {
      setFehler('Datum und Beginn fehlen.')
      return
    }
    const beginn = new Date(`${werte.datum}T${werte.von}`)
    // Bei einer laufenden Uhr darf das Ende leer bleiben, sie läuft dann weiter.
    const ende = werte.bis ? new Date(`${werte.datum}T${werte.bis}`) : null
    if (!ende && !laeuft) {
      setFehler('Das Ende fehlt.')
      return
    }
    if (ende && ende <= beginn) {
      setFehler('Das Ende muss nach dem Beginn liegen.')
      return
    }
    const pause = Math.max(0, Math.trunc(Number(werte.pause) || 0))
    if (ende && pause * 60000 >= ende.getTime() - beginn.getTime()) {
      setFehler('Die Pause ist länger als die Arbeitszeit.')
      return
    }
    try {
      await speichern.mutateAsync({
        id: zeit?.id,
        werte: {
          mitarbeiter_id: werte.mitarbeiter_id,
          beginn: beginn.toISOString(),
          ende: ende ? ende.toISOString() : null,
          pause_minuten: pause,
          auftrag_id: werte.auftrag_id || null,
          // Die Position gehört zum Auftrag: ohne Auftrag keine Position.
          angebot_position_id: (werte.auftrag_id && werte.angebot_position_id) || null,
          taetigkeit: werte.taetigkeit.trim() || null,
          notiz: werte.notiz.trim() || null,
        },
      })
      toast.success(zeit ? 'Zeit gespeichert' : 'Zeit nachgetragen')
      onFertig()
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <form onSubmit={senden} noValidate>
      <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        {buero && (
          <Feld label="Mitarbeiter" className="col-span-2">
            {(id) => (
              <Auswahl id={id} value={werte.mitarbeiter_id} onChange={setze('mitarbeiter_id')}>
                {alle
                  .filter((m) => m.aktiv || m.id === werte.mitarbeiter_id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {name(m)}
                    </option>
                  ))}
              </Auswahl>
            )}
          </Feld>
        )}
        <Feld label="Datum" className="col-span-2">
          {(id) => <Eingabe id={id} type="date" value={werte.datum} onChange={setze('datum')} />}
        </Feld>
        <Feld label="Von">{(id) => <Eingabe id={id} type="time" value={werte.von} onChange={setze('von')} className="zahl" />}</Feld>
        <Feld label="Bis" hinweis={laeuft ? 'Leer lassen: Die Uhr läuft weiter.' : undefined}>
          {(id) => <Eingabe id={id} type="time" value={werte.bis} onChange={setze('bis')} className="zahl" />}
        </Feld>
        <Feld label="Pause (Min.)">
          {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={0} step={5} value={werte.pause} onChange={setze('pause')} className="zahl" />}
        </Feld>
        <Feld label="Auftrag">
          {(id) => (
            <Auswahl
              id={id}
              value={werte.auftrag_id}
              // Mit dem Auftrag wechseln die Positionen: Die alte Wahl passt nicht mehr.
              onChange={(e) => setWerte((alt) => ({ ...alt, auftrag_id: e.target.value, angebot_position_id: '' }))}
            >
              <option value="">Ohne Auftrag</option>
              {zeit?.auftraege && !auftraege.some((a) => a.id === zeit.auftraege?.id) && (
                <option value={zeit.auftraege.id}>
                  {zeit.auftraege.nummer} · {zeit.auftraege.titel}
                </option>
              )}
              {auftraege.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nummer} · {a.titel}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <PositionFeld
          auftragId={werte.auftrag_id}
          wert={werte.angebot_position_id}
          onWert={(positionId) => setWerte((alt) => ({ ...alt, angebot_position_id: positionId }))}
          className="col-span-2"
        />
        <Feld label="Tätigkeit" className="col-span-2">
          {(id) => <Eingabe id={id} value={werte.taetigkeit} placeholder="z. B. Wände gespachtelt" onChange={setze('taetigkeit')} />}
        </Feld>
        <Feld label="Notiz" className="col-span-2">
          {(id) => <Textfeld id={id} rows={2} value={werte.notiz} onChange={setze('notiz')} />}
        </Feld>
      </div>
      {fehler && (
        <Meldung variante="fehler" className="mt-4">
          {fehler}
        </Meldung>
      )}
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onFertig}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={speichern.isPending}>
          Speichern
        </Knopf>
      </DialogAktionen>
    </form>
  )
}
