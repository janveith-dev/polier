import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { objekteAbfrage } from '#/features/kunden/abfragen'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { GRUNDLAGEN, fristVorschlag, type Grundlage } from './ampel'
import { useGewaehrleistungSpeichern, type Gewaehrleistung } from './abfragen'

/** Manuellen Gewährleistungseintrag anlegen oder bearbeiten. Die Frist wird vorgeschlagen und lässt sich überschreiben. */
export function GewaehrleistungDialog({ offen, onOffen, eintrag }: { offen: boolean; onOffen: (o: boolean) => void; eintrag?: Gewaehrleistung }) {
  const speichern = useGewaehrleistungSpeichern()
  const [kunde, setKunde] = useState<string | null>(eintrag?.kunde_id ?? null)
  const [objekt, setObjekt] = useState<string | null>(eintrag?.objekt_id ?? null)
  const [gegenstand, setGegenstand] = useState(eintrag?.gegenstand ?? '')
  const [abnahme, setAbnahme] = useState(eintrag?.abnahme_am ?? '')
  const [grundlage, setGrundlage] = useState<Grundlage>((eintrag?.grundlage as Grundlage | undefined) ?? 'bgb')
  const [frist, setFrist] = useState(eintrag?.frist_bis ?? '')
  // Solange niemand die Frist selbst anfasst, folgt sie dem Vorschlag.
  const [fristEigen, setFristEigen] = useState(Boolean(eintrag))
  const [notiz, setNotiz] = useState(eintrag?.notiz ?? '')
  const [fehler, setFehler] = useState<string | null>(null)
  const { data: objekte = [] } = useQuery({ ...objekteAbfrage(kunde ?? ''), enabled: Boolean(kunde) })

  function vorschlagen(neueAbnahme: string, neueGrundlage: Grundlage) {
    if (!fristEigen && neueAbnahme) setFrist(fristVorschlag(neueAbnahme, neueGrundlage))
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    // Der Kunden-Dialog aus KundeWahl liegt im React-Baum in diesem Formular.
    if (e.target !== e.currentTarget) return
    setFehler(null)
    if (!kunde) return setFehler('Wähl den Kunden.')
    if (!gegenstand.trim()) return setFehler('Schreib dazu, woran du gearbeitet hast.')
    if (!abnahme) return setFehler('Trag das Abnahmedatum ein.')
    if (!frist) return setFehler('Trag das Fristende ein.')
    if (frist < abnahme) return setFehler('Das Fristende liegt vor der Abnahme.')
    speichern.mutate(
      {
        id: eintrag?.id,
        werte: { kunde_id: kunde, objekt_id: objekt, gegenstand: gegenstand.trim(), abnahme_am: abnahme, grundlage, frist_bis: frist, notiz: notiz.trim() || null },
      },
      {
        onSuccess: () => {
          toast.success(eintrag ? 'Eintrag gespeichert' : 'Eintrag angelegt')
          onOffen(false)
        },
        onError: (err) => setFehler(err.message),
      },
    )
  }

  return (
    <Dialog
      offen={offen}
      onOffen={onOffen}
      titel={eintrag ? 'Gewährleistung bearbeiten' : 'Neue Gewährleistung'}
      beschreibung="Für Arbeiten, zu denen es in Polier keinen Auftrag gibt."
    >
      <form onSubmit={absenden} noValidate>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Feld label="Kunde" pflicht className="sm:col-span-2">
            {(id) => (
              <KundeWahl
                id={id}
                wert={kunde}
                pflicht
                onWert={(k) => {
                  setKunde(k)
                  setObjekt(null)
                }}
              />
            )}
          </Feld>
          <Feld label="Objekt" className="sm:col-span-2">
            {(id) => (
              <Auswahl id={id} value={objekt ?? ''} onChange={(e) => setObjekt(e.target.value || null)} disabled={!kunde || objekte.length === 0}>
                <option value="">Kein Objekt</option>
                {objekte.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.bezeichnung}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld label="Gegenstand" pflicht className="sm:col-span-2">
            {(id) => <Eingabe id={id} value={gegenstand} onChange={(e) => setGegenstand(e.target.value)} placeholder="z. B. Fassadenanstrich Wohnhaus" />}
          </Feld>
          <Feld label="Abnahme am" pflicht>
            {(id) => (
              <Eingabe
                id={id}
                type="date"
                value={abnahme}
                onChange={(e) => {
                  setAbnahme(e.target.value)
                  vorschlagen(e.target.value, grundlage)
                }}
              />
            )}
          </Feld>
          <Feld label="Grundlage" pflicht>
            {(id) => (
              <Auswahl
                id={id}
                value={grundlage}
                onChange={(e) => {
                  const g = e.target.value as Grundlage
                  setGrundlage(g)
                  vorschlagen(abnahme, g)
                }}
              >
                {Object.entries(GRUNDLAGEN).map(([wert, label]) => (
                  <option key={wert} value={wert}>
                    {label}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld
            label="Frist bis"
            pflicht
            className="sm:col-span-2"
            hinweis="Vorschlag: bei BGB fünf Jahre nach Abnahme (§ 634a BGB, Arbeiten an Bauwerken), bei VOB/B vier Jahre (§ 13 Abs. 4). Für andere Arbeiten können kürzere Fristen gelten. Du kannst das Datum ändern."
          >
            {(id) => (
              <Eingabe
                id={id}
                type="date"
                value={frist}
                onChange={(e) => {
                  setFrist(e.target.value)
                  setFristEigen(true)
                }}
              />
            )}
          </Feld>
          <Feld label="Notiz" className="sm:col-span-2">
            {(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} />}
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
