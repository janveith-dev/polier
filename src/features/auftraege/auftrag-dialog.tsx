import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { objekteAbfrage } from '#/features/kunden/abfragen'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { useAuftragSpeichern, type AuftragDetail } from './abfragen'

interface Werte {
  kunde_id: string | null
  titel: string
  beschreibung: string
  objekt_id: string | null
  start_geplant: string
  ende_geplant: string
  verantwortlich_id: string | null
}

function startwerte(auftrag?: AuftragDetail): Werte {
  return {
    kunde_id: auftrag?.kunde_id ?? null,
    titel: auftrag?.titel ?? '',
    beschreibung: auftrag?.beschreibung ?? '',
    objekt_id: auftrag?.objekt_id ?? null,
    start_geplant: auftrag?.start_geplant ?? '',
    ende_geplant: auftrag?.ende_geplant ?? '',
    verantwortlich_id: auftrag?.verantwortlich_id ?? null,
  }
}

/** Auftrag anlegen (ohne Angebot, z. B. Kleinauftrag oder Reparatur) oder bearbeiten. */
export function AuftragDialog({
  offen,
  onOffen,
  auftrag,
  onGespeichert,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  auftrag?: AuftragDetail
  onGespeichert?: (id: string) => void
}) {
  const speichern = useAuftragSpeichern()
  const [werte, setWerte] = useState<Werte>(() => startwerte(auftrag))
  const [fehler, setFehler] = useState<string | null>(null)
  const { data: objekte = [] } = useQuery({ ...objekteAbfrage(werte.kunde_id ?? ''), enabled: offen && werte.kunde_id !== null })
  const { data: mitarbeiter = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: offen })

  // Beim Öffnen mit dem aktuellen Stand anfangen. Bewusst nur an `offen`
  // gebunden: Lädt die Abfrage im Hintergrund neu, bleiben Eingaben stehen.
  useEffect(() => {
    if (offen) {
      setWerte(startwerte(auftrag))
      setFehler(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen])

  async function absenden(e: FormEvent) {
    e.preventDefault()
    // Das Formular im Kunden-Dialog (Portal) reicht sein Absenden durch den
    // React-Baum hierher durch. Das ist nicht unser Absenden.
    if (e.target !== e.currentTarget) return
    if (!werte.kunde_id) return setFehler('Wähle einen Kunden.')
    if (!werte.titel.trim()) return setFehler('Gib dem Auftrag einen Titel.')
    if (werte.start_geplant && werte.ende_geplant && werte.ende_geplant < werte.start_geplant) {
      return setFehler('Das Ende liegt vor dem Beginn.')
    }
    setFehler(null)
    try {
      const gespeichert = await speichern.mutateAsync({
        id: auftrag?.id,
        werte: {
          kunde_id: werte.kunde_id,
          titel: werte.titel.trim(),
          beschreibung: werte.beschreibung.trim() || null,
          objekt_id: werte.objekt_id,
          start_geplant: werte.start_geplant || null,
          ende_geplant: werte.ende_geplant || null,
          verantwortlich_id: werte.verantwortlich_id,
        },
      })
      toast.success(auftrag ? 'Auftrag gespeichert' : 'Auftrag angelegt')
      onOffen(false)
      onGespeichert?.(gespeichert.id)
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <Dialog
      offen={offen}
      onOffen={onOffen}
      titel={auftrag ? 'Auftrag bearbeiten' : 'Neuer Auftrag'}
      beschreibung={auftrag ? undefined : 'Für Arbeiten ohne Angebot. Aus einem angenommenen Angebot entsteht der Auftrag von selbst.'}
    >
      <form onSubmit={absenden} noValidate>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Feld label="Kunde" pflicht className="sm:col-span-2" hinweis={auftrag ? 'Der Kunde eines Auftrags lässt sich nicht mehr wechseln.' : undefined}>
            {(id) =>
              auftrag ? (
                <Eingabe id={id} value={auftrag.kunden?.anzeigename ?? ''} disabled readOnly />
              ) : (
                <KundeWahl id={id} wert={werte.kunde_id} onWert={(kunde_id) => setWerte((alt) => ({ ...alt, kunde_id, objekt_id: null }))} pflicht />
              )
            }
          </Feld>
          <Feld label="Titel" pflicht className="sm:col-span-2">
            {(id) => (
              <Eingabe id={id} value={werte.titel} placeholder="z. B. Treppenhaus streichen" onChange={(e) => setWerte({ ...werte, titel: e.target.value })} />
            )}
          </Feld>
          <Feld label="Beschreibung" className="sm:col-span-2">
            {(id) => (
              <Textfeld
                id={id}
                value={werte.beschreibung}
                placeholder="Was ist zu tun? Was muss das Team wissen?"
                onChange={(e) => setWerte({ ...werte, beschreibung: e.target.value })}
              />
            )}
          </Feld>
          <Feld label="Objekt" className="sm:col-span-2" hinweis={werte.kunde_id && objekte.length === 0 ? 'Kein Objekt hinterlegt. Es gilt die Anschrift des Kunden.' : undefined}>
            {(id) => (
              <Auswahl id={id} value={werte.objekt_id ?? ''} disabled={!werte.kunde_id || objekte.length === 0} onChange={(e) => setWerte({ ...werte, objekt_id: e.target.value || null })}>
                <option value="">Anschrift des Kunden</option>
                {objekte.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.bezeichnung}
                    {o.ort ? ` · ${o.ort}` : ''}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld label="Beginn geplant">
            {(id) => <Eingabe id={id} type="date" value={werte.start_geplant} onChange={(e) => setWerte({ ...werte, start_geplant: e.target.value })} />}
          </Feld>
          <Feld label="Ende geplant">
            {(id) => (
              <Eingabe id={id} type="date" value={werte.ende_geplant} min={werte.start_geplant || undefined} onChange={(e) => setWerte({ ...werte, ende_geplant: e.target.value })} />
            )}
          </Feld>
          <Feld label="Verantwortlich" className="sm:col-span-2">
            {(id) => (
              <Auswahl id={id} value={werte.verantwortlich_id ?? ''} onChange={(e) => setWerte({ ...werte, verantwortlich_id: e.target.value || null })}>
                <option value="">–</option>
                {mitarbeiter
                  .filter((m) => m.aktiv || m.id === werte.verantwortlich_id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {name(m)}
                    </option>
                  ))}
              </Auswahl>
            )}
          </Feld>
        </div>
        {fehler && (
          <Meldung variante="fehler" className="mt-4">
            {fehler}
          </Meldung>
        )}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
