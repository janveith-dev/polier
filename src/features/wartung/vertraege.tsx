import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addMonths } from 'date-fns'
import { CalendarCheck, CalendarPlus, CheckCheck, History, ListChecks, Mail, MoreHorizontal, Pencil, Plus, Send, Trash2, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung, Menue, MenuePunkt, MenueTrenner, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, BetragEingabe, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import { AufgabeDialog } from '#/features/aufgaben/aufgabe-dialog'
import { objekteAbfrage } from '#/features/kunden/abfragen'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { name } from '#/features/mitarbeiter/abfragen'
import { NachrichtDialog } from '#/features/nachrichten/nachricht-dialog'
import { cn } from '#/lib/cn'
import { datum, datumZeit, isoDatum, uhrzeit } from '#/lib/format'
import { euro } from '#/lib/geld'
import { istBuero, useKontext } from '#/lib/kontext'
import {
  anlagenAbfrage,
  intervallText,
  terminGeplant,
  useVertragLoeschen,
  useVertragSpeichern,
  useWartungErledigen,
  verbrauchteTermine,
  vertraegeAbfrage,
  wartungAmpel,
  wartungBezuegeAbfrage,
  wartungenAbfrage,
  type Vertrag,
} from './abfragen'
import { AnlageDialog } from './anlagen'
import { WartungPlanenDialog } from './planen'
import { erinnerungStand, terminZurWartung } from './planung'

// --- Wartung erledigt --------------------------------------------------------

type ErledigtWerte = { datum: string | null; notiz: string | null; protokoll_id: string | null; auftrag_id: string | null }

function ErledigtDialog({ vertrag, onZu }: { vertrag: Vertrag | null; onZu: () => void }) {
  const erledigen = useWartungErledigen()
  const { data: bezuege } = useQuery({ ...wartungBezuegeAbfrage(vertrag?.kunde_id ?? ''), enabled: vertrag !== null })
  const protokolle = bezuege?.protokolle ?? []
  const auftraege = bezuege?.auftraege ?? []
  // Protokoll und Auftrag stehen nur zur Wahl, wenn es beim Kunden welche gibt.
  const felder: FeldDef<ErledigtWerte>[] = [
    { name: 'datum', label: 'Durchgeführt am', art: 'datum', pflicht: true, spalten: 2 },
    { name: 'notiz', label: 'Notiz', art: 'mehrzeilig', platzhalter: 'Was wurde gemacht, was ist aufgefallen?' },
    ...(protokolle.length > 0
      ? [{ name: 'protokoll_id', label: 'Protokoll dazu', art: 'auswahl', spalten: 2, optionen: protokolle.map((p) => ({ wert: p.id, label: `${p.titel} · ${datum(p.durchgefuehrt_am)}` })) } satisfies FeldDef<ErledigtWerte>]
      : []),
    ...(auftraege.length > 0
      ? [{ name: 'auftrag_id', label: 'Auftrag dazu', art: 'auswahl', spalten: 2, optionen: auftraege.map((a) => ({ wert: a.id, label: `${a.nummer} · ${a.titel}` })) } satisfies FeldDef<ErledigtWerte>]
      : []),
  ]
  const terminHeute = vertrag ? terminZurWartung(vertrag.termine, verbrauchteTermine(vertrag), isoDatum()) : null
  return (
    <Dialog
      offen={vertrag !== null}
      onOffen={(offen) => !offen && onZu()}
      titel="Wartung erledigt"
      beschreibung={vertrag ? `${vertrag.bezeichnung} · ${vertrag.kunden?.anzeigename ?? ''}` : undefined}
      breite="schmal"
    >
      {vertrag && (
        <Formular
          key={vertrag.id}
          felder={felder}
          start={{ datum: isoDatum(), notiz: null, protokoll_id: null, auftrag_id: null }}
          absenden="Eintragen"
          onAbbrechen={onZu}
          zusatz={
            <p className="mt-3 text-sm text-grau">
              Polier setzt die nächste Fälligkeit auf das Datum plus {vertrag.intervall_monate} {vertrag.intervall_monate === 1 ? 'Monat' : 'Monate'}.
              {terminHeute && ` Der Termin vom ${datumZeit(terminHeute.beginn)} aus der Plantafel wird dazu vermerkt.`}
            </p>
          }
          onAbsenden={async (werte) => {
            if (!werte.datum) throw new Error('Das Datum fehlt.')
            if (werte.datum > isoDatum()) throw new Error('Das Datum liegt in der Zukunft.')
            await erledigen.mutateAsync({
              vertrag_id: vertrag.id,
              datum: werte.datum,
              notiz: werte.notiz,
              termin_id: terminZurWartung(vertrag.termine, verbrauchteTermine(vertrag), werte.datum)?.id ?? null,
              protokoll_id: werte.protokoll_id,
              auftrag_id: werte.auftrag_id,
            })
            toast.success(`Wartung eingetragen. Nächste Fälligkeit: ${datum(addMonths(new Date(werte.datum), vertrag.intervall_monate))}`)
            onZu()
          }}
        />
      )}
    </Dialog>
  )
}

// --- Historie ---------------------------------------------------------------

function HistorieDialog({ vertrag, onZu }: { vertrag: Vertrag | null; onZu: () => void }) {
  const { data: wartungen, isPending } = useQuery({ ...wartungenAbfrage(vertrag?.id ?? ''), enabled: vertrag !== null })
  return (
    <Dialog
      offen={vertrag !== null}
      onOffen={(offen) => !offen && onZu()}
      titel="Historie"
      beschreibung={vertrag ? `${vertrag.bezeichnung} · ${vertrag.kunden?.anzeigename ?? ''}` : undefined}
    >
      {isPending ? (
        <Laden className="py-8" />
      ) : !wartungen || wartungen.length === 0 ? (
        <p className="py-4 text-grau">Zu diesem Vertrag ist noch keine Wartung eingetragen.</p>
      ) : (
        <ol className="divide-y divide-linie">
          {wartungen.map((w) => (
            <li key={w.id} className="py-3">
              <p>
                <span className="zahl font-medium">{datum(w.datum)}</span>
                <span className="text-grau"> · {name(w.mitarbeiter)}</span>
              </p>
              {w.notiz && <p className="mt-0.5 whitespace-pre-wrap">{w.notiz}</p>}
              {(w.termine || w.protokolle || w.auftraege) && (
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
                  {w.termine && <span className="text-grau">Termin {datumZeit(w.termine.beginn)}</span>}
                  {w.protokolle && (
                    <Link to="/protokolle/$protokollId" params={{ protokollId: w.protokolle.id }} className="font-semibold text-stahl hover:underline">
                      Protokoll: {w.protokolle.titel}
                    </Link>
                  )}
                  {w.auftraege && (
                    <Link to="/auftraege/$auftragId" params={{ auftragId: w.auftraege.id }} className="font-semibold text-stahl hover:underline">
                      Auftrag <span className="zahl">{w.auftraege.nummer}</span>
                    </Link>
                  )}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  )
}

// --- Vertrag anlegen und bearbeiten ----------------------------------------

function VertragDialog({ offen, onOffen, vertrag }: { offen: boolean; onOffen: (offen: boolean) => void; vertrag?: Vertrag }) {
  const speichern = useVertragSpeichern()
  const [kunde, setKunde] = useState<string | null>(vertrag?.kunde_id ?? null)
  const [objekt, setObjekt] = useState<string | null>(vertrag?.objekt_id ?? null)
  const [anlage, setAnlage] = useState<string | null>(vertrag?.anlage_id ?? null)
  const [bezeichnung, setBezeichnung] = useState(vertrag?.bezeichnung ?? '')
  const [intervall, setIntervall] = useState(String(vertrag?.intervall_monate ?? 12))
  const [faellig, setFaellig] = useState(vertrag?.naechste_faelligkeit ?? isoDatum(addMonths(new Date(), 12)))
  const [preis, setPreis] = useState<number | null>(vertrag?.preis_cents ?? null)
  const [notiz, setNotiz] = useState(vertrag?.notiz ?? '')
  const [aktiv, setAktiv] = useState(vertrag?.aktiv ?? true)
  const [erinnerung, setErinnerung] = useState(vertrag?.erinnerung_per_mail ?? true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [neueAnlage, setNeueAnlage] = useState(false)

  const { data: objekte = [] } = useQuery({ ...objekteAbfrage(kunde ?? ''), enabled: Boolean(kunde) })
  const { data: alleAnlagen = [] } = useQuery(anlagenAbfrage)
  const anlagen = alleAnlagen.filter((a) => a.kunde_id === kunde && (!objekt || !a.objekt_id || a.objekt_id === objekt))

  function absenden(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    // Kunden- und Anlagen-Dialog liegen im React-Baum in diesem Formular.
    if (e.target !== e.currentTarget) return
    setFehler(null)
    const monate = Number(intervall)
    if (!kunde) return setFehler('Wähl den Kunden.')
    if (!bezeichnung.trim()) return setFehler('Gib dem Vertrag eine Bezeichnung.')
    if (!Number.isInteger(monate) || monate < 1 || monate > 120) return setFehler('Das Intervall liegt zwischen 1 und 120 Monaten.')
    if (!faellig) return setFehler('Wann ist die nächste Wartung fällig?')
    if (preis !== null && preis < 0) return setFehler('Der Preis darf nicht negativ sein.')
    speichern.mutate(
      {
        id: vertrag?.id,
        werte: {
          kunde_id: kunde,
          objekt_id: objekt,
          anlage_id: anlage,
          bezeichnung: bezeichnung.trim(),
          intervall_monate: monate,
          naechste_faelligkeit: faellig,
          preis_cents: preis ?? 0,
          notiz: notiz.trim() === '' ? null : notiz.trim(),
          aktiv,
          erinnerung_per_mail: erinnerung,
        },
      },
      {
        onSuccess: () => {
          toast.success(vertrag ? 'Vertrag gespeichert' : 'Vertrag angelegt')
          onOffen(false)
        },
        onError: (err) => setFehler(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={vertrag ? 'Wartungsvertrag bearbeiten' : 'Neuer Wartungsvertrag'}>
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
                  setAnlage(null)
                  setFehler(null)
                }}
              />
            )}
          </Feld>
          <Feld label="Objekt">
            {(id) => (
              <Auswahl
                id={id}
                value={objekt ?? ''}
                disabled={!kunde || objekte.length === 0}
                onChange={(e) => {
                  setObjekt(e.target.value || null)
                  setAnlage(null)
                }}
              >
                <option value="">Kein Objekt</option>
                {objekte.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.bezeichnung}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld label="Anlage">
            {(id) => (
              <div className="flex gap-2">
                <Auswahl id={id} value={anlage ?? ''} disabled={!kunde} onChange={(e) => setAnlage(e.target.value || null)}>
                  <option value="">Keine Anlage</option>
                  {anlagen.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.bezeichnung}
                      {a.seriennummer ? ` · ${a.seriennummer}` : ''}
                    </option>
                  ))}
                </Auswahl>
                <Knopf variante="sekundaer" groesse="icon" className="shrink-0" disabled={!kunde} onClick={() => setNeueAnlage(true)} aria-label="Neue Anlage anlegen">
                  <Plus className="h-4 w-4" />
                </Knopf>
              </div>
            )}
          </Feld>
          <Feld label="Bezeichnung" pflicht className="sm:col-span-2">
            {(id) => <Eingabe id={id} value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} placeholder="z. B. Heizungswartung" />}
          </Feld>
          <Feld label="Intervall in Monaten" pflicht>
            {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={1} max={120} step={1} value={intervall} onChange={(e) => setIntervall(e.target.value)} />}
          </Feld>
          <Feld label="Nächste Fälligkeit" pflicht>
            {(id) => <Eingabe id={id} type="date" value={faellig} onChange={(e) => setFaellig(e.target.value)} />}
          </Feld>
          <Feld label="Preis je Wartung netto" className="sm:col-span-2">
            {(id) => <BetragEingabe id={id} wert={preis} onWert={setPreis} placeholder="0,00" />}
          </Feld>
          <Feld label="Notiz" className="sm:col-span-2">
            {(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="Zugang, Ansprechpartner, Besonderheiten …" />}
          </Feld>
          <label className="flex items-start gap-2.5 py-1 sm:col-span-2">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-signal" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} />
            <span>
              <span className="font-semibold">Vertrag läuft</span>
              <span className="block text-sm text-grau">Beendete Verträge erinnern nicht mehr an Fälligkeiten.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 py-1 sm:col-span-2">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-signal" checked={erinnerung} onChange={(e) => setErinnerung(e.target.checked)} />
            <span>
              <span className="font-semibold">Kunden per E-Mail erinnern</span>
              <span className="block text-sm text-grau">
                Gilt, wenn die Regel „Wartung ankündigen“ auf „Von selbst schreiben“ steht. In der Mail stehen die Bezeichnung und die Fälligkeit, nicht die Notiz.
              </span>
            </span>
          </label>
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
      {neueAnlage && <AnlageDialog offen onOffen={setNeueAnlage} kundeId={kunde} onGespeichert={setAnlage} />}
    </Dialog>
  )
}

// --- Liste ------------------------------------------------------------------

/** Steht für den Vertrag ein Termin in der Plantafel, zeigt die Zeile, wann. */
function TerminZeile({ vertrag, className }: { vertrag: Vertrag; className?: string }) {
  const termin = terminGeplant(vertrag)
  if (!termin) return null
  return (
    <span className={cn('flex items-center gap-1.5 text-sm font-semibold text-stahl', className)}>
      <CalendarCheck className="h-4 w-4 shrink-0" strokeWidth={1.7} />
      <span>
        Termin <span className="zahl">{datum(termin.beginn)}</span>, <span className="zahl">{uhrzeit(termin.beginn)}</span> Uhr
      </span>
    </span>
  )
}

/** Hat Polier den Kunden zur anstehenden Fälligkeit von selbst erinnert, zeigt die Zeile, wann. */
function ErinnerungZeile({ vertrag, className }: { vertrag: Vertrag; className?: string }) {
  const stand = erinnerungStand(vertrag.mails, vertrag.naechste_faelligkeit)
  if (!stand) return null
  return (
    <span className={cn('flex items-center gap-1.5 text-sm text-grau', className)}>
      <Mail className="h-4 w-4 shrink-0" strokeWidth={1.7} />
      {stand.art === 'gesendet' ? (
        <span>
          Per E-Mail erinnert am <span className="zahl">{datum(stand.am)}</span>
        </span>
      ) : (
        <span>Erinnerung per E-Mail geht hinaus</span>
      )}
    </span>
  )
}

export function VertraegeReiter() {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const darfVerwalten = buero && abo.schreibbar
  const { data: vertraege, isPending } = useQuery(vertraegeAbfrage)
  const loeschen = useVertragLoeschen()
  const [beendete, setBeendete] = useState(false)
  const [dialog, setDialog] = useState<{ offen: boolean; vertrag?: Vertrag; schluessel: number }>({ offen: false, schluessel: 0 })
  const [erledigt, setErledigt] = useState<Vertrag | null>(null)
  const [historie, setHistorie] = useState<Vertrag | null>(null)
  const [zuLoeschen, setZuLoeschen] = useState<Vertrag | null>(null)
  const [planen, setPlanen] = useState<Vertrag | null>(null)
  const [wiedervorlage, setWiedervorlage] = useState<Vertrag | null>(null)
  const [nachricht, setNachricht] = useState<Vertrag | null>(null)
  const oeffnen = (vertrag?: Vertrag) => setDialog((alt) => ({ offen: true, vertrag, schluessel: alt.schluessel + 1 }))

  const alle = vertraege ?? []
  const laufende = alle.filter((v) => v.aktiv)
  const sichtbar = beendete ? alle : laufende
  const ueberfaellig = laufende.filter((v) => wartungAmpel(v.naechste_faelligkeit).stufe === 0).length
  const bald = laufende.filter((v) => wartungAmpel(v.naechste_faelligkeit).stufe === 1).length

  const aktionen = (v: Vertrag) => (
    <div className="flex items-center justify-end gap-1">
      {abo.schreibbar && v.aktiv && (
        <Knopf variante="sekundaer" groesse="klein" onClick={() => setErledigt(v)}>
          <CheckCheck className="h-4 w-4" />
          Erledigt
        </Knopf>
      )}
      <Menue
        ausloeser={
          <Knopf variante="still" groesse="klein" aria-label={`Weitere Aktionen für ${v.bezeichnung}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Knopf>
        }
      >
        <MenuePunkt icon={History} onSelect={() => setHistorie(v)}>
          Historie
        </MenuePunkt>
        {darfVerwalten && v.aktiv && (
          <>
            <MenuePunkt icon={CalendarPlus} onSelect={() => setPlanen(v)}>
              {terminGeplant(v) ? 'Termin ändern' : 'Termin planen'}
            </MenuePunkt>
            <MenuePunkt icon={Send} onSelect={() => setNachricht(v)}>
              Kunde benachrichtigen
            </MenuePunkt>
            <MenuePunkt icon={ListChecks} onSelect={() => setWiedervorlage(v)}>
              Wiedervorlage
            </MenuePunkt>
          </>
        )}
        {darfVerwalten && (
          <>
            <MenueTrenner />
            <MenuePunkt icon={Pencil} onSelect={() => oeffnen(v)}>
              Bearbeiten
            </MenuePunkt>
            <MenueTrenner />
            <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(v)}>
              Löschen
            </MenuePunkt>
          </>
        )}
      </Menue>
    </div>
  )

  return (
    <>
      <Karte>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-4 py-3">
          <p className="text-grau">
            {laufende.length === 0 ? (
              'Kein laufender Vertrag'
            ) : (
              <>
                <span className={cn('font-semibold', ueberfaellig > 0 ? 'text-fehler' : 'text-graphit')}>{ueberfaellig} überfällig</span> ·{' '}
                <span className="font-semibold text-graphit">{bald} in den nächsten 30 Tagen</span> · {laufende.length} laufend
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {alle.length > laufende.length && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-signal" checked={beendete} onChange={(e) => setBeendete(e.target.checked)} />
                Beendete zeigen
              </label>
            )}
            {darfVerwalten && (
              <Knopf onClick={() => oeffnen()}>
                <Plus className="h-4 w-4" />
                Neuer Vertrag
              </Knopf>
            )}
          </div>
        </div>
        {isPending ? (
          <Laden />
        ) : sichtbar.length === 0 ? (
          <Leer
            icon={Wrench}
            titel="Noch keine Wartungsverträge"
            text="Wiederkehrende Umsätze, die sich selbst erinnern: Leg einen Vertrag mit Intervall an, Polier zeigt dir, was fällig wird."
            aktion={darfVerwalten && <Knopf onClick={() => oeffnen()}>Ersten Vertrag anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Fällig</Th>
                    <Th>Vertrag</Th>
                    <Th>Kunde</Th>
                    <Th>Intervall</Th>
                    {buero && <Th rechts>Preis netto</Th>}
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {sichtbar.map((v) => {
                    const ampel = wartungAmpel(v.naechste_faelligkeit)
                    return (
                      <tr key={v.id} className={cn('hover:bg-beton/60', !v.aktiv && 'opacity-60')}>
                        <Td className="whitespace-nowrap">
                          {v.aktiv ? <Badge variante={ampel.variante}>{ampel.text}</Badge> : <Badge>Beendet</Badge>}
                          {v.aktiv && ampel.stufe !== 2 && <span className="zahl ml-2 text-sm text-grau">{datum(v.naechste_faelligkeit)}</span>}
                          {v.aktiv && <TerminZeile vertrag={v} className="mt-1" />}
                          {v.aktiv && <ErinnerungZeile vertrag={v} className="mt-1" />}
                        </Td>
                        <Td>
                          <span className="font-semibold">{v.bezeichnung}</span>
                          {v.anlagen && (
                            <span className="block text-sm text-grau">
                              {v.anlagen.bezeichnung}
                              {v.anlagen.seriennummer && <span className="zahl"> · SN {v.anlagen.seriennummer}</span>}
                            </span>
                          )}
                        </Td>
                        <Td>
                          {v.kunden && (
                            <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: v.kunden.id }}>
                              {v.kunden.anzeigename}
                            </ZeilenLink>
                          )}
                          <span className="block text-sm text-grau">{v.objekte?.bezeichnung ?? v.kunden?.ort ?? ''}</span>
                        </Td>
                        <Td className="text-grau">{intervallText(v.intervall_monate)}</Td>
                        {buero && <Td zahl>{v.preis_cents > 0 ? euro(v.preis_cents) : '–'}</Td>}
                        <Td>{aktionen(v)}</Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {sichtbar.map((v) => {
                const ampel = wartungAmpel(v.naechste_faelligkeit)
                return (
                  <li key={v.id} className={cn('px-4 py-3', !v.aktiv && 'opacity-60')}>
                    <div className="flex flex-wrap items-center gap-2">
                      {v.aktiv ? <Badge variante={ampel.variante}>{ampel.text}</Badge> : <Badge>Beendet</Badge>}
                      {v.aktiv && ampel.stufe !== 2 && <span className="zahl text-sm text-grau">{datum(v.naechste_faelligkeit)}</span>}
                    </div>
                    {v.aktiv && <TerminZeile vertrag={v} className="mt-1" />}
                    {v.aktiv && <ErinnerungZeile vertrag={v} className="mt-1" />}
                    <p className="mt-1.5 font-semibold">{v.bezeichnung}</p>
                    <p className="text-sm text-grau">
                      {[v.kunden?.anzeigename, v.objekte?.bezeichnung ?? v.kunden?.ort, v.anlagen?.bezeichnung].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm text-grau">
                        {intervallText(v.intervall_monate)}
                        {buero && v.preis_cents > 0 && <span className="zahl"> · {euro(v.preis_cents)}</span>}
                      </span>
                      {aktionen(v)}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Karte>

      <VertragDialog key={dialog.schluessel} offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} vertrag={dialog.vertrag} />
      <ErledigtDialog vertrag={erledigt} onZu={() => setErledigt(null)} />
      <WartungPlanenDialog vertrag={planen} onZu={() => setPlanen(null)} />
      <AufgabeDialog
        offen={wiedervorlage !== null}
        onOffen={(offen) => !offen && setWiedervorlage(null)}
        vorgabe={
          wiedervorlage
            ? {
                titel: `Wartung: ${wiedervorlage.bezeichnung}${wiedervorlage.kunden?.anzeigename ? ` bei ${wiedervorlage.kunden.anzeigename}` : ''}`,
                art: 'aufgabe',
                kunde_id: wiedervorlage.kunde_id,
                wartungsvertrag_id: wiedervorlage.id,
              }
            : undefined
        }
      />
      <NachrichtDialog
        bezug={
          nachricht
            ? { kundeId: nachricht.kunde_id, anlass: 'wartung', titel: nachricht.bezeichnung, datum: nachricht.naechste_faelligkeit, termin: terminGeplant(nachricht)?.beginn }
            : null
        }
        onZu={() => setNachricht(null)}
      />
      <HistorieDialog vertrag={historie} onZu={() => setHistorie(null)} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Wartungsvertrag löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ und die Historie der durchgeführten Wartungen werden gelöscht. Wenn der Vertrag nur ausläuft, setz ihn besser auf beendet.`}
        aktion="Endgültig löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Vertrag gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
