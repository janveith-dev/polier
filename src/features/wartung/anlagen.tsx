import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Gauge, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, Laden, Leer, Meldung, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { objekteAbfrage } from '#/features/kunden/abfragen'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { istBuero, useKontext } from '#/lib/kontext'
import { anlagenAbfrage, useAnlageLoeschen, useAnlageSpeichern, type Anlage } from './abfragen'

const leerZuNull = (text: string): string | null => (text.trim() === '' ? null : text.trim())

export function AnlageDialog({
  offen,
  onOffen,
  anlage,
  kundeId,
  onGespeichert,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  anlage?: Anlage
  /** Vorbelegung, wenn die Anlage aus einem Vertrag heraus angelegt wird */
  kundeId?: string | null
  onGespeichert?: (id: string) => void
}) {
  const speichern = useAnlageSpeichern()
  const [kunde, setKunde] = useState<string | null>(anlage?.kunde_id ?? kundeId ?? null)
  const [objekt, setObjekt] = useState<string | null>(anlage?.objekt_id ?? null)
  const [w, setW] = useState({
    bezeichnung: anlage?.bezeichnung ?? '',
    hersteller: anlage?.hersteller ?? '',
    typ: anlage?.typ ?? '',
    seriennummer: anlage?.seriennummer ?? '',
    baujahr: anlage?.baujahr ? String(anlage.baujahr) : '',
    standort: anlage?.standort ?? '',
    notiz: anlage?.notiz ?? '',
  })
  const [fehler, setFehler] = useState<string | null>(null)
  const { data: objekte = [] } = useQuery({ ...objekteAbfrage(kunde ?? ''), enabled: Boolean(kunde) })
  const setze = (name: keyof typeof w) => (e: { target: { value: string } }) => setW((alt) => ({ ...alt, [name]: e.target.value }))

  function absenden(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    // Der Kunden-Dialog aus KundeWahl liegt im React-Baum in diesem Formular.
    // Sein Absenden steigt bis hierher auf und darf die Anlage nicht speichern.
    if (e.target !== e.currentTarget) return
    setFehler(null)
    if (!kunde) return setFehler('Wähl den Kunden, bei dem die Anlage steht.')
    if (!w.bezeichnung.trim()) return setFehler('Gib der Anlage eine Bezeichnung.')
    const baujahr = w.baujahr.trim() === '' ? null : Number(w.baujahr)
    if (baujahr !== null && (!Number.isInteger(baujahr) || baujahr < 1900 || baujahr > 2100)) return setFehler('Das Baujahr liegt zwischen 1900 und 2100.')
    speichern.mutate(
      {
        id: anlage?.id,
        werte: {
          kunde_id: kunde,
          objekt_id: objekt,
          bezeichnung: w.bezeichnung.trim(),
          hersteller: leerZuNull(w.hersteller),
          typ: leerZuNull(w.typ),
          seriennummer: leerZuNull(w.seriennummer),
          baujahr,
          standort: leerZuNull(w.standort),
          notiz: leerZuNull(w.notiz),
        },
      },
      {
        onSuccess: (gespeichert) => {
          toast.success(anlage ? 'Anlage gespeichert' : 'Anlage angelegt')
          onOffen(false)
          onGespeichert?.(gespeichert.id)
        },
        onError: (err) => setFehler(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={anlage ? 'Anlage bearbeiten' : 'Neue Anlage'} beschreibung="Heizung, Lüftung, Verteilung: alles, was du wartest oder prüfst.">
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
                  setFehler(null)
                }}
              />
            )}
          </Feld>
          <Feld label="Objekt" className="sm:col-span-2" hinweis={kunde && objekte.length === 0 ? 'Der Kunde hat kein Objekt. Dann gilt seine Anschrift.' : undefined}>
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
          <Feld label="Bezeichnung" pflicht className="sm:col-span-2">
            {(id) => <Eingabe id={id} value={w.bezeichnung} onChange={setze('bezeichnung')} placeholder="z. B. Gas-Brennwerttherme" />}
          </Feld>
          <Feld label="Hersteller">{(id) => <Eingabe id={id} value={w.hersteller} onChange={setze('hersteller')} />}</Feld>
          <Feld label="Typ">{(id) => <Eingabe id={id} value={w.typ} onChange={setze('typ')} />}</Feld>
          <Feld label="Seriennummer">{(id) => <Eingabe id={id} className="zahl" value={w.seriennummer} onChange={setze('seriennummer')} />}</Feld>
          <Feld label="Baujahr">
            {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={1900} max={2100} step={1} value={w.baujahr} onChange={setze('baujahr')} />}
          </Feld>
          <Feld label="Standort" className="sm:col-span-2">
            {(id) => <Eingabe id={id} value={w.standort} onChange={setze('standort')} placeholder="z. B. Keller, Heizungsraum" />}
          </Feld>
          <Feld label="Notiz" className="sm:col-span-2">
            {(id) => <Textfeld id={id} value={w.notiz} onChange={setze('notiz')} />}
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

export function AnlagenReiter() {
  const { mitarbeiter, abo } = useKontext()
  const darfSchreiben = istBuero(mitarbeiter.rolle) && abo.schreibbar
  const { data: anlagen, isPending } = useQuery(anlagenAbfrage)
  const loeschen = useAnlageLoeschen()
  const [suche, setSuche] = useState('')
  const [dialog, setDialog] = useState<{ offen: boolean; anlage?: Anlage; schluessel: number }>({ offen: false, schluessel: 0 })
  const [zuLoeschen, setZuLoeschen] = useState<Anlage | null>(null)
  const oeffnen = (anlage?: Anlage) => setDialog((alt) => ({ offen: true, anlage, schluessel: alt.schluessel + 1 }))

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    if (!begriff) return anlagen ?? []
    return (anlagen ?? []).filter((a) =>
      [a.bezeichnung, a.hersteller, a.typ, a.seriennummer, a.standort, a.kunden?.anzeigename, a.objekte?.bezeichnung].some((t) => t?.toLowerCase().includes(begriff)),
    )
  }, [anlagen, suche])

  return (
    <>
      <Karte>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie p-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Anlage, Seriennummer, Kunde …" className="pl-9" aria-label="Anlagen durchsuchen" />
          </div>
          {darfSchreiben && (
            <Knopf onClick={() => oeffnen()}>
              <Plus className="h-4 w-4" />
              Neue Anlage
            </Knopf>
          )}
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={Gauge}
            titel={suche ? 'Kein Treffer' : 'Noch keine Anlagen'}
            text={suche ? `Zu „${suche}“ gibt es keine Anlage.` : 'Leg die Anlagen deiner Kunden an: Hersteller, Typ und Seriennummer stehen dann bei jeder Wartung bereit.'}
            aktion={!suche && darfSchreiben && <Knopf onClick={() => oeffnen()}>Erste Anlage anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Anlage</Th>
                    <Th>Kunde</Th>
                    <Th>Hersteller / Typ</Th>
                    <Th>Seriennummer</Th>
                    <Th>Baujahr</Th>
                    {darfSchreiben && <Th />}
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((a) => (
                    <tr key={a.id} className="hover:bg-beton/60">
                      <Td>
                        <span className="font-semibold">{a.bezeichnung}</span>
                        {a.standort && <span className="block text-sm text-grau">{a.standort}</span>}
                      </Td>
                      <Td>
                        {a.kunden && (
                          <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: a.kunden.id }}>
                            {a.kunden.anzeigename}
                          </ZeilenLink>
                        )}
                        {a.objekte && <span className="block text-sm text-grau">{a.objekte.bezeichnung}</span>}
                      </Td>
                      <Td className="text-grau">{[a.hersteller, a.typ].filter(Boolean).join(' · ') || '–'}</Td>
                      <Td className="zahl text-grau">{a.seriennummer ?? '–'}</Td>
                      <Td className="zahl text-grau">{a.baujahr ?? '–'}</Td>
                      {darfSchreiben && (
                        <Td rechts className="whitespace-nowrap">
                          <Knopf variante="still" groesse="klein" onClick={() => oeffnen(a)} aria-label={`${a.bezeichnung} bearbeiten`}>
                            <Pencil className="h-4 w-4" />
                          </Knopf>
                          <Knopf variante="still" groesse="klein" onClick={() => setZuLoeschen(a)} aria-label={`${a.bezeichnung} löschen`}>
                            <Trash2 className="h-4 w-4" />
                          </Knopf>
                        </Td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{a.bezeichnung}</p>
                    <p className="text-sm text-grau">{[a.kunden?.anzeigename, a.objekte?.bezeichnung, a.standort].filter(Boolean).join(' · ')}</p>
                    <p className="text-sm text-grau">{[a.hersteller, a.typ, a.baujahr].filter(Boolean).join(' · ')}</p>
                    {a.seriennummer && <p className="zahl text-sm text-grau">SN {a.seriennummer}</p>}
                  </div>
                  {darfSchreiben && (
                    <Knopf variante="still" groesse="klein" onClick={() => oeffnen(a)} aria-label={`${a.bezeichnung} bearbeiten`}>
                      <Pencil className="h-4 w-4" />
                    </Knopf>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <AnlageDialog key={dialog.schluessel} offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} anlage={dialog.anlage} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Anlage löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ wird gelöscht. Wartungsverträge bleiben erhalten, verlieren aber den Verweis auf die Anlage.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Anlage gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
