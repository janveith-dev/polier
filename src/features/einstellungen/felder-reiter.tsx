import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Meldung } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import { eigeneFelderAbfrage, feldVerschoben, useFeldAendern, useFeldAnlegen, useFelderOrdnen, useFeldLoeschen, type EigenesFeld } from '#/features/felder/abfragen'
import {
  FELDER_JE_BEREICH,
  FELD_BEREICHE,
  FELD_BEREICH_FOLGE,
  FELD_TYPEN,
  OPTIONEN_HOECHSTENS,
  felderDesBereichs,
  optionenLesen,
  optionenVon,
  schluesselAus,
  type FeldBereich,
  type FeldTyp,
} from '#/features/felder/felder'
import { useKontext } from '#/lib/kontext'

// Als Typ-Alias, nicht als Interface: Das Formular verlangt eine offene Feldliste.
// Leere Texte kommen aus dem Formular als null zurück.
type Werte = { bezeichnung: string; typ: FeldTyp; optionen: string | null; hilfe: string | null; aktiv: boolean }

const felderFuer = (neu: boolean): FeldDef<Werte>[] => [
  { name: 'bezeichnung', label: 'Bezeichnung', pflicht: true, platzhalter: 'z. B. Heizungsart', spalten: 2 },
  // Der Typ bleibt nach dem Anlegen, damit vorhandene Angaben lesbar bleiben.
  { name: 'typ', label: 'Art der Angabe', art: 'auswahl', pflicht: true, optionen: Object.entries(FELD_TYPEN).map(([wert, label]) => ({ wert, label })), zeigen: () => neu },
  {
    name: 'optionen',
    label: 'Auswahlwerte',
    art: 'mehrzeilig',
    zeilen: 5,
    spalten: 2,
    hinweis: 'Ein Wert je Zeile.',
    platzhalter: 'Gas\nÖl\nWärmepumpe',
    zeigen: (w) => w.typ === 'auswahl',
  },
  { name: 'hilfe', label: 'Hinweis unter dem Feld', spalten: 2, platzhalter: 'optional' },
  { name: 'aktiv', label: 'Feld anzeigen', art: 'haken', spalten: 2, hinweis: 'Ausgeblendete Felder behalten ihre Angaben, stehen aber nicht mehr auf der Seite.', zeigen: () => !neu },
]

/** Eigene Felder: zusätzliche Angaben an Kunden, Objekten und Aufträgen. */
export function FelderReiter() {
  const { abo } = useKontext()
  const { data: felder = [], isPending, error } = useQuery(eigeneFelderAbfrage)
  const anlegen = useFeldAnlegen()
  const aendern = useFeldAendern()
  const loeschen = useFeldLoeschen()
  const ordnen = useFelderOrdnen()
  const [neuIn, setNeuIn] = useState<FeldBereich | null>(null)
  const [bearbeiten, setBearbeiten] = useState<EigenesFeld | null>(null)
  const [weg, setWeg] = useState<EigenesFeld | null>(null)

  if (isPending) return <Laden />
  if (error) return <Meldung variante="fehler">{error.message}</Meldung>

  const optionenPruefen = (werte: Werte): string[] => {
    const optionen = werte.typ === 'auswahl' ? optionenLesen(werte.optionen ?? '') : []
    if (werte.typ === 'auswahl' && optionen.length === 0) throw new Error('Eine Auswahl braucht mindestens einen Wert.')
    if (optionen.length > OPTIONEN_HOECHSTENS) throw new Error(`Höchstens ${OPTIONEN_HOECHSTENS} Auswahlwerte.`)
    return optionen
  }

  async function neuSichern(werte: Werte) {
    if (!neuIn) return
    const gruppe = felderDesBereichs(felder, neuIn, false)
    await anlegen.mutateAsync({
      bereich: neuIn,
      schluessel: schluesselAus(werte.bezeichnung, gruppe.map((f) => f.schluessel)),
      bezeichnung: werte.bezeichnung.trim(),
      typ: werte.typ,
      optionen: optionenPruefen(werte),
      hilfe: werte.hilfe,
      aktiv: true,
      sortierung: Math.max(0, ...gruppe.map((f) => f.sortierung)) + 1,
    })
    toast.success('Feld angelegt')
    setNeuIn(null)
  }

  async function aenderungSichern(werte: Werte) {
    if (!bearbeiten) return
    await aendern.mutateAsync({ id: bearbeiten.id, werte: { bezeichnung: werte.bezeichnung.trim(), optionen: optionenPruefen(werte), hilfe: werte.hilfe, aktiv: werte.aktiv } })
    toast.success('Feld gespeichert')
    setBearbeiten(null)
  }

  const schieben = (f: EigenesFeld, richtung: -1 | 1) => {
    const aenderungen = feldVerschoben(felder, f.id, richtung)
    if (aenderungen.length > 0) ordnen.mutate(aenderungen, { onError: (e) => toast.error(e.message) })
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Meldung variante="stahl">
        Was du an Kunden, Objekten oder Aufträgen zusätzlich festhalten willst, legst du hier einmal an. Die Felder stehen dann auf der jeweiligen Seite unter „Weitere Angaben“.
      </Meldung>

      {FELD_BEREICH_FOLGE.map((bereich) => {
        const gruppe = felderDesBereichs(felder, bereich, false)
        const voll = gruppe.length >= FELDER_JE_BEREICH
        return (
          <Karte key={bereich}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-4 py-3">
              <div className="min-w-0">
                <h3>{FELD_BEREICHE[bereich].label}</h3>
                <p className="text-sm text-grau">{FELD_BEREICHE[bereich].text}</p>
              </div>
              <Knopf
                variante="sekundaer"
                groesse="klein"
                onClick={() => setNeuIn(bereich)}
                disabled={!abo.schreibbar || voll}
                title={voll ? `Mehr als ${FELDER_JE_BEREICH} Felder je Bereich sind nicht vorgesehen.` : undefined}
                aria-label={`Neues Feld für ${FELD_BEREICHE[bereich].label}`}
              >
                <Plus className="h-4 w-4" />
                Neu
              </Knopf>
            </div>
            {gruppe.length === 0 ? (
              <p className="px-4 py-4 text-grau">Noch kein eigenes Feld.</p>
            ) : (
              <ul className="divide-y divide-linie">
                {gruppe.map((f, i) => (
                  <li key={f.id} className="flex items-start gap-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={f.aktiv ? 'break-words font-semibold' : 'break-words font-semibold text-grau'}>{f.bezeichnung}</span>
                        <Badge>{FELD_TYPEN[f.typ as FeldTyp] ?? f.typ}</Badge>
                        {!f.aktiv && <Badge variante="hinweis">Ausgeblendet</Badge>}
                      </div>
                      {f.typ === 'auswahl' && <p className="mt-0.5 line-clamp-2 break-words text-sm text-grau">{optionenVon(f).join(' · ')}</p>}
                      {f.hilfe && <p className="mt-0.5 break-words text-sm text-grau">{f.hilfe}</p>}
                    </div>
                    <div className="flex shrink-0 items-center">
                      <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${f.bezeichnung} nach oben`} disabled={i === 0 || !abo.schreibbar || ordnen.isPending} onClick={() => schieben(f, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Knopf>
                      <Knopf
                        variante="still"
                        groesse="klein"
                        className="w-8 px-0"
                        aria-label={`${f.bezeichnung} nach unten`}
                        disabled={i === gruppe.length - 1 || !abo.schreibbar || ordnen.isPending}
                        onClick={() => schieben(f, 1)}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Knopf>
                      <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${f.bezeichnung} bearbeiten`} disabled={!abo.schreibbar} onClick={() => setBearbeiten(f)}>
                        <Pencil className="h-4 w-4" />
                      </Knopf>
                      <Knopf variante="still" groesse="klein" className="w-8 px-0 text-fehler" aria-label={`${f.bezeichnung} löschen`} disabled={!abo.schreibbar} onClick={() => setWeg(f)}>
                        <Trash2 className="h-4 w-4" />
                      </Knopf>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Karte>
        )
      })}

      <Dialog offen={neuIn !== null} onOffen={(o) => !o && setNeuIn(null)} titel={neuIn ? `Neues Feld für ${FELD_BEREICHE[neuIn].label}` : 'Neues Feld'}>
        <Formular<Werte>
          key={neuIn ?? 'zu'}
          felder={felderFuer(true)}
          start={{ bezeichnung: '', typ: 'text', optionen: '', hilfe: null, aktiv: true }}
          absenden="Anlegen"
          onAbbrechen={() => setNeuIn(null)}
          onAbsenden={neuSichern}
        />
      </Dialog>

      <Dialog
        offen={bearbeiten !== null}
        onOffen={(o) => !o && setBearbeiten(null)}
        titel="Feld bearbeiten"
        beschreibung={bearbeiten ? `${FELD_TYPEN[bearbeiten.typ as FeldTyp] ?? bearbeiten.typ}. Die Art der Angabe bleibt, damit vorhandene Angaben lesbar bleiben.` : undefined}
      >
        {bearbeiten && (
          <Formular<Werte>
            key={bearbeiten.id}
            felder={felderFuer(false)}
            start={{ bezeichnung: bearbeiten.bezeichnung, typ: bearbeiten.typ as FeldTyp, optionen: optionenVon(bearbeiten).join('\n'), hilfe: bearbeiten.hilfe, aktiv: bearbeiten.aktiv }}
            absenden="Speichern"
            onAbbrechen={() => setBearbeiten(null)}
            onAbsenden={aenderungSichern}
          />
        )}
      </Dialog>

      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel={`„${weg?.bezeichnung ?? ''}“ löschen?`}
        text="Das Feld verschwindet von allen Seiten. Schon erfasste Angaben stehen danach nirgends mehr. Willst du sie nur nicht mehr sehen, blende das Feld stattdessen aus."
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Feld gelöscht')
              setWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </div>
  )
}
