import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Layers, MoreHorizontal, Pencil, Plus, Power, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Laden, Leer, Meldung, Menue, MenuePunkt } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, MengeEingabe, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { euro, zeilenSumme } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import {
  katalogAbfrage,
  katalogSetsAbfrage,
  setEintraege,
  setSumme,
  useSetAendern,
  useSetLoeschen,
  useSetSpeichern,
  type KatalogPosition,
  type KatalogSetMitPositionen,
} from './abfragen'

/** Leistungs-Sets: mehrere Leistungen mit Mengen, die im Angebot zusammen eingefügt werden. */
export function SetsReiter({ neu, onNeu }: { neu: boolean; onNeu: (offen: boolean) => void }) {
  const { abo } = useKontext()
  const { data: sets, isPending, error } = useQuery(katalogSetsAbfrage(false))
  const { data: katalog = [] } = useQuery(katalogAbfrage(false))
  const aendern = useSetAendern()
  const loeschen = useSetLoeschen()
  const [bearbeiten, setBearbeiten] = useState<KatalogSetMitPositionen | null>(null)
  const [weg, setWeg] = useState<KatalogSetMitPositionen | null>(null)

  if (isPending) return <Laden />
  if (error) return <Meldung variante="fehler">{error.message}</Meldung>

  const keineLeistungen = katalog.filter((k) => k.aktiv).length === 0

  return (
    <>
      {sets.length === 0 ? (
        <Leer
          icon={Layers}
          titel="Noch kein Leistungs-Set"
          text={
            keineLeistungen
              ? 'Ein Set bündelt Leistungen aus dem Katalog. Leg zuerst Leistungen an.'
              : 'Bündel, was immer zusammengehört: etwa Abdecken, Spachteln und Streichen als „Zimmer streichen“. Im Angebot fügst du das Set mit einem Klick ein.'
          }
          aktion={
            abo.schreibbar &&
            !keineLeistungen && (
              <Knopf onClick={() => onNeu(true)}>
                <Plus className="h-4 w-4" />
                Erstes Set anlegen
              </Knopf>
            )
          }
        />
      ) : (
        <ul className="divide-y divide-linie">
          {sets.map((s) => {
            const eintraege = setEintraege(s)
            const inaktive = s.katalog_set_positionen.length - eintraege.length
            return (
              <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                <button type="button" className="min-w-0 flex-1 text-left" disabled={!abo.schreibbar} onClick={() => setBearbeiten(s)}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="break-words font-semibold">{s.bezeichnung}</span>
                    {s.kategorie && <Badge>{s.kategorie}</Badge>}
                    {!s.aktiv && <Badge variante="hinweis">Inaktiv</Badge>}
                  </span>
                  {s.beschreibung && <span className="block break-words text-sm text-grau">{s.beschreibung}</span>}
                  <span className="block text-sm text-grau">
                    {eintraege.length} {eintraege.length === 1 ? 'Leistung' : 'Leistungen'} · <span className="zahl">{euro(setSumme(s))}</span> netto
                    {inaktive > 0 && ` · ${inaktive} inaktive ${inaktive === 1 ? 'Leistung bleibt' : 'Leistungen bleiben'} draußen`}
                  </span>
                </button>
                {abo.schreibbar && (
                  <Menue
                    ausloeser={
                      <Knopf variante="still" groesse="klein" aria-label={`Aktionen für ${s.bezeichnung}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Knopf>
                    }
                  >
                    <MenuePunkt icon={Pencil} onSelect={() => setBearbeiten(s)}>
                      Bearbeiten
                    </MenuePunkt>
                    <MenuePunkt icon={Power} onSelect={() => aendern.mutate({ id: s.id, werte: { aktiv: !s.aktiv } }, { onError: (e) => toast.error(e.message) })}>
                      {s.aktiv ? 'Inaktiv setzen' : 'Wieder aktiv setzen'}
                    </MenuePunkt>
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setWeg(s)}>
                      Löschen
                    </MenuePunkt>
                  </Menue>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Dialog
        offen={neu || bearbeiten !== null}
        onOffen={(o) => {
          if (!o) {
            onNeu(false)
            setBearbeiten(null)
          }
        }}
        titel={bearbeiten ? 'Set bearbeiten' : 'Neues Leistungs-Set'}
        breite="breit"
      >
        {(neu || bearbeiten !== null) && (
          <SetFormular
            key={bearbeiten?.id ?? 'neu'}
            set={bearbeiten}
            katalog={katalog}
            onFertig={() => {
              onNeu(false)
              setBearbeiten(null)
            }}
          />
        )}
      </Dialog>

      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Set löschen?"
        text={`„${weg?.bezeichnung ?? ''}“ verschwindet aus der Auswahl. Die Leistungen im Katalog und bestehende Angebote bleiben.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Set gelöscht')
              setWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}

interface Eintrag {
  /** Nur für React: bleibt gleich, wenn die Zeile wandert. */
  schluessel: string
  katalog_id: string
  menge: number | null
}

let laufend = 0
const schluessel = () => `e${++laufend}`

function SetFormular({ set, katalog, onFertig }: { set: KatalogSetMitPositionen | null; katalog: KatalogPosition[]; onFertig: () => void }) {
  const speichern = useSetSpeichern()
  const [bezeichnung, setBezeichnung] = useState(set?.bezeichnung ?? '')
  const [kategorie, setKategorie] = useState(set?.kategorie ?? '')
  const [beschreibung, setBeschreibung] = useState(set?.beschreibung ?? '')
  const [aktiv, setAktiv] = useState(set?.aktiv ?? true)
  const [eintraege, setEintraege] = useState<Eintrag[]>(() => (set?.katalog_set_positionen ?? []).map((p) => ({ schluessel: schluessel(), katalog_id: p.katalog_id, menge: p.menge })))
  const [fehler, setFehler] = useState<string | null>(null)

  const nachId = useMemo(() => new Map(katalog.map((k) => [k.id, k])), [katalog])
  // Zur Wahl stehen aktive Leistungen, die noch nicht im Set sind.
  const waehlbar = useMemo(() => {
    const drin = new Set(eintraege.map((e) => e.katalog_id))
    return katalog.filter((k) => k.aktiv && !drin.has(k.id)).sort((a, b) => a.kurztext.localeCompare(b.kurztext, 'de'))
  }, [katalog, eintraege])
  const summe = eintraege.reduce((s, e) => {
    const k = nachId.get(e.katalog_id)
    return k && k.aktiv ? s + zeilenSumme(e.menge ?? 0, k.preis_cents) : s
  }, 0)

  const schieben = (i: number, richtung: -1 | 1) =>
    setEintraege((alt) => {
      const ziel = i + richtung
      if (ziel < 0 || ziel >= alt.length) return alt
      const neu = [...alt]
      ;[neu[i], neu[ziel]] = [neu[ziel], neu[i]]
      return neu
    })

  async function absenden() {
    setFehler(null)
    if (eintraege.length === 0) return setFehler('Ein Set braucht mindestens eine Leistung.')
    if (eintraege.some((e) => !e.menge || e.menge <= 0)) return setFehler('Jede Leistung braucht eine Menge über 0.')
    try {
      await speichern.mutateAsync({
        id: set?.id,
        werte: {
          bezeichnung: bezeichnung.trim(),
          kategorie: kategorie.trim() || null,
          beschreibung: beschreibung.trim() || null,
          aktiv,
          eintraege: eintraege.map((e) => ({ katalog_id: e.katalog_id, menge: e.menge! })),
        },
      })
      toast.success(set ? 'Set gespeichert' : 'Set angelegt')
      onFertig()
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (bezeichnung.trim()) void absenden()
      }}
    >
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <Feld label="Name" pflicht>
          {(id) => <Eingabe id={id} maxLength={160} value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} placeholder="z. B. Zimmer streichen" />}
        </Feld>
        <Feld label="Kategorie">{(id) => <Eingabe id={id} value={kategorie} onChange={(e) => setKategorie(e.target.value)} placeholder="z. B. Anstrich" />}</Feld>
        <Feld label="Beschreibung" className="sm:col-span-2">
          {(id) => <Textfeld id={id} rows={2} maxLength={2000} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} placeholder="Wofür ist das Set gedacht?" />}
        </Feld>
      </div>

      <div>
        <div className="mb-1 text-sm font-semibold text-graphit">Leistungen im Set</div>
        {eintraege.length === 0 ? (
          <p className="rounded-kachel border border-dashed border-linie-stark px-3 py-4 text-grau">Noch keine Leistung. Wähl unten die erste aus.</p>
        ) : (
          <ul className="divide-y divide-linie rounded-kachel border border-linie">
            {eintraege.map((e, i) => {
              const k = nachId.get(e.katalog_id)
              return (
                <li key={e.schluessel} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block break-words">{k?.kurztext ?? 'Leistung nicht mehr im Katalog'}</span>
                    <span className="block text-sm text-grau">
                      {k ? (
                        <>
                          <span className="zahl">{euro(k.preis_cents)}</span> je {k.einheit}
                          {!k.aktiv && ' · inaktiv, kommt nicht ins Angebot'}
                        </>
                      ) : (
                        'Nimm die Zeile heraus.'
                      )}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MengeEingabe
                      wert={e.menge}
                      onWert={(w) => setEintraege((alt) => alt.map((x) => (x.schluessel === e.schluessel ? { ...x, menge: w } : x)))}
                      className="w-20"
                      aria-label={`Menge für ${k?.kurztext ?? 'Leistung'}`}
                    />
                    <span className="w-8 text-sm text-grau">{k?.einheit}</span>
                    <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label="Nach oben" disabled={i === 0} onClick={() => schieben(i, -1)}>
                      <ArrowUp className="h-4 w-4" />
                    </Knopf>
                    <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label="Nach unten" disabled={i === eintraege.length - 1} onClick={() => schieben(i, 1)}>
                      <ArrowDown className="h-4 w-4" />
                    </Knopf>
                    <Knopf
                      variante="still"
                      groesse="klein"
                      className="w-8 px-0"
                      aria-label={`${k?.kurztext ?? 'Leistung'} herausnehmen`}
                      onClick={() => setEintraege((alt) => alt.filter((x) => x.schluessel !== e.schluessel))}
                    >
                      <X className="h-4 w-4" />
                    </Knopf>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <Auswahl
            value=""
            onChange={(e) => {
              const id = e.target.value
              if (id) setEintraege((alt) => [...alt, { schluessel: schluessel(), katalog_id: id, menge: 1 }])
            }}
            className="w-auto max-w-full"
            aria-label="Leistung hinzufügen"
            disabled={waehlbar.length === 0}
          >
            <option value="">{waehlbar.length === 0 ? 'Alle Leistungen sind schon im Set' : 'Leistung hinzufügen …'}</option>
            {waehlbar.map((k) => (
              <option key={k.id} value={k.id}>
                {k.kurztext} ({k.einheit})
              </option>
            ))}
          </Auswahl>
          <span>
            Summe netto <span className="zahl font-medium">{euro(summe)}</span>
          </span>
        </div>
      </div>

      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} />
        <span>
          <span className="font-semibold">Aktiv</span>
          <span className="block text-sm text-grau">Inaktive Sets bleiben gespeichert, stehen im Angebot aber nicht zur Wahl.</span>
        </span>
      </label>

      {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onFertig}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={speichern.isPending} disabled={!bezeichnung.trim()}>
          {set ? 'Speichern' : 'Set anlegen'}
        </Knopf>
      </DialogAktionen>
    </form>
  )
}
