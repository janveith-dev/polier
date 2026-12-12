import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Pencil, Plus, Quote, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import {
  BAUSTEIN_ARTEN,
  BAUSTEIN_ART_FOLGE,
  BAUSTEIN_BELEGE,
  NACHRICHT_ANLAESSE,
  belegLabel,
  bausteineDerArt,
  bausteinVerschoben,
  textbausteineAbfrage,
  useTextbausteinLoeschen,
  useTextbausteineOrdnen,
  useTextbausteinSpeichern,
  type BausteinArt,
  type BausteinBeleg,
  type Textbaustein,
} from '#/features/textbausteine/abfragen'
import { PLATZHALTER } from '#/features/nachrichten/nachricht'
import { useKontext } from '#/lib/kontext'

// Als Typ-Alias, nicht als Interface: Das Formular verlangt eine offene Feldliste.
type Werte = { titel: string; art: BausteinArt; beleg: BausteinBeleg; text: string }

const FELDER: FeldDef<Werte>[] = [
  { name: 'titel', label: 'Name', pflicht: true, platzhalter: 'z. B. Zahlungsbedingungen Privatkunde', spalten: 2 },
  {
    name: 'art',
    label: 'Wofür',
    art: 'auswahl',
    pflicht: true,
    optionen: BAUSTEIN_ART_FOLGE.filter((a) => a !== 'nachricht').map((a) => ({ wert: a, label: BAUSTEIN_ARTEN[a].label })),
  },
  { name: 'beleg', label: 'In welchem Beleg', art: 'auswahl', pflicht: true, optionen: Object.entries(BAUSTEIN_BELEGE).map(([wert, label]) => ({ wert, label })) },
  { name: 'text', label: 'Text', art: 'mehrzeilig', pflicht: true, zeilen: 7, spalten: 2, hinweis: 'So steht er später im Beleg. Du kannst ihn dort noch anpassen.' },
]

// Eine Nachricht bleibt eine Nachricht: Sie hat andere Anlässe und Platzhalter als ein Text für den Beleg.
const FELDER_NACHRICHT: FeldDef<Werte>[] = [
  { name: 'titel', label: 'Name', pflicht: true, platzhalter: 'z. B. Angebot nachfassen' },
  { name: 'beleg', label: 'Anlass', art: 'auswahl', pflicht: true, optionen: Object.entries(NACHRICHT_ANLAESSE).map(([wert, label]) => ({ wert, label })) },
  {
    name: 'text',
    label: 'Text',
    art: 'mehrzeilig',
    pflicht: true,
    zeilen: 9,
    spalten: 2,
    hinweis: `Polier setzt ein: ${Object.keys(PLATZHALTER)
      .map((p) => `{${p}}`)
      .join(', ')}. Beginnt die erste Zeile mit „Betreff:“, wird sie zur Betreffzeile der E-Mail. Kunden werden gesiezt.`,
  },
]

const LEER: Werte = { titel: '', art: 'vortext', beleg: 'alle', text: '' }

/** Textbausteine: wiederkehrende Texte für Einleitung, Schlusstext und Positionen. */
export function TextbausteineReiter() {
  const { abo } = useKontext()
  const { data: bausteine, isPending, error } = useQuery(textbausteineAbfrage)
  const speichern = useTextbausteinSpeichern()
  const loeschen = useTextbausteinLoeschen()
  const ordnen = useTextbausteineOrdnen()
  const [bearbeiten, setBearbeiten] = useState<Textbaustein | 'neu' | null>(null)
  const [neuArt, setNeuArt] = useState<BausteinArt>('vortext')
  const [weg, setWeg] = useState<Textbaustein | null>(null)

  if (isPending) return <Laden />
  if (error) return <Meldung variante="fehler">{error.message}</Meldung>

  const neu = (art: BausteinArt) => {
    setNeuArt(art)
    setBearbeiten('neu')
  }

  async function sichern(werte: Werte) {
    const titel = werte.titel.trim()
    const text = werte.text.trim()
    if (bearbeiten === 'neu') {
      // Ein neuer Baustein kommt ans Ende seiner Art.
      const letzte = Math.max(0, ...bausteineDerArt(bausteine ?? [], werte.art).map((b) => b.sortierung))
      await speichern.mutateAsync({ werte: { ...werte, titel, text }, sortierung: letzte + 1 })
      toast.success('Textbaustein angelegt')
    } else if (bearbeiten) {
      await speichern.mutateAsync({ id: bearbeiten.id, werte: { ...werte, titel, text } })
      toast.success('Textbaustein gespeichert')
    }
    setBearbeiten(null)
  }

  const schieben = (b: Textbaustein, richtung: -1 | 1) => {
    const aenderungen = bausteinVerschoben(bausteine ?? [], b.id, richtung)
    if (aenderungen.length > 0) ordnen.mutate(aenderungen, { onError: (e) => toast.error(e.message) })
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Meldung variante="stahl">
        Texte, die du immer wieder schreibst: die Einleitung im Angebot, der Hinweis zur Zahlung, die Beschreibung einer Standardleistung. Im Angebot und in der
        Rechnung holst du sie mit einem Klick in das Feld. Nachrichten an Kunden nutzt du beim Nachfassen und in der Wartung.
      </Meldung>

      {(bausteine ?? []).length === 0 && (
        <Karte>
          <Leer
            icon={Quote}
            titel="Noch kein Textbaustein"
            text="Leg den ersten an, zum Beispiel deine übliche Einleitung für Angebote."
            aktion={
              <Knopf onClick={() => neu('vortext')} disabled={!abo.schreibbar}>
                <Plus className="h-4 w-4" />
                Textbaustein anlegen
              </Knopf>
            }
          />
        </Karte>
      )}

      {(bausteine ?? []).length > 0 &&
        BAUSTEIN_ART_FOLGE.map((art) => {
          const gruppe = bausteineDerArt(bausteine ?? [], art)
          return (
            <Karte key={art}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-4 py-3">
                <div className="min-w-0">
                  <h3>{BAUSTEIN_ARTEN[art].label}</h3>
                  <p className="text-sm text-grau">{BAUSTEIN_ARTEN[art].text}</p>
                </div>
                <Knopf variante="sekundaer" groesse="klein" onClick={() => neu(art)} disabled={!abo.schreibbar}>
                  <Plus className="h-4 w-4" />
                  Neu
                </Knopf>
              </div>
              {gruppe.length === 0 ? (
                <p className="px-4 py-4 text-grau">Noch nichts angelegt.</p>
              ) : (
                <ul className="divide-y divide-linie">
                  {gruppe.map((b, i) => (
                    <li key={b.id} className="flex items-start gap-2 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-words font-semibold">{b.titel}</span>
                          {belegLabel(b) && <Badge>{belegLabel(b)}</Badge>}
                        </div>
                        <p className="mt-0.5 line-clamp-2 whitespace-pre-line break-words text-sm text-grau">{b.text}</p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${b.titel} nach oben`} disabled={i === 0 || !abo.schreibbar || ordnen.isPending} onClick={() => schieben(b, -1)}>
                          <ArrowUp className="h-4 w-4" />
                        </Knopf>
                        <Knopf
                          variante="still"
                          groesse="klein"
                          className="w-8 px-0"
                          aria-label={`${b.titel} nach unten`}
                          disabled={i === gruppe.length - 1 || !abo.schreibbar || ordnen.isPending}
                          onClick={() => schieben(b, 1)}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Knopf>
                        <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${b.titel} bearbeiten`} disabled={!abo.schreibbar} onClick={() => setBearbeiten(b)}>
                          <Pencil className="h-4 w-4" />
                        </Knopf>
                        <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${b.titel} löschen`} disabled={!abo.schreibbar} onClick={() => setWeg(b)}>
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

      <Dialog offen={bearbeiten !== null} onOffen={(o) => !o && setBearbeiten(null)} titel={bearbeiten === 'neu' ? 'Textbaustein anlegen' : 'Textbaustein bearbeiten'}>
        {bearbeiten !== null && (
          <Formular<Werte>
            key={bearbeiten === 'neu' ? `neu-${neuArt}` : bearbeiten.id}
            felder={(bearbeiten === 'neu' ? neuArt : bearbeiten.art) === 'nachricht' ? FELDER_NACHRICHT : FELDER}
            start={
              bearbeiten === 'neu'
                ? { ...LEER, art: neuArt }
                : { titel: bearbeiten.titel, art: bearbeiten.art as BausteinArt, beleg: bearbeiten.beleg as BausteinBeleg, text: bearbeiten.text }
            }
            absenden={bearbeiten === 'neu' ? 'Anlegen' : 'Speichern'}
            onAbsenden={sichern}
            onAbbrechen={() => setBearbeiten(null)}
          />
        )}
      </Dialog>

      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Textbaustein löschen?"
        text={`„${weg?.titel ?? ''}“ verschwindet aus der Auswahl. In Belegen, in denen der Text schon steht, bleibt er stehen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Textbaustein gelöscht')
              setWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </div>
  )
}
