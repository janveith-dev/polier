import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Check, LockOpen, MoreHorizontal, Printer, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { UnterschriftFeld } from '#/features/protokolle/unterschrift-feld'
import {
  BERICHT_STATUS,
  berichtStatus,
  tagesberichtAbfrage,
  tagesberichtVorschauAbfrage,
  useTagesberichtAbschliessen,
  useTagesberichtLoeschen,
  useTagesberichtSpeichern,
  useTagesberichtWiederOeffnen,
  type BerichtAenderung,
  type Tagesbericht,
} from '#/features/tagesberichte/abfragen'
import { LEERER_INHALT, inhaltLesen, minutenJePerson, type BerichtInhalt } from '#/features/tagesberichte/inhalt'
import { cn } from '#/lib/cn'
import { datum, datumKurz, datumZeit, dauer, uhrzeit } from '#/lib/format'
import { menge } from '#/lib/geld'
import { istBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/tagesberichte/$tagesberichtId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(tagesberichtAbfrage(params.tagesberichtId)),
  component: TagesberichtSeite,
})

function TagesberichtSeite() {
  const { tagesberichtId } = Route.useParams()
  const { data: bericht } = useSuspenseQuery(tagesberichtAbfrage(tagesberichtId))
  return <BerichtAusfuellen key={bericht.id} bericht={bericht} />
}

const MONTEUR = 'unterschrift-monteur'
const KUNDE = 'unterschrift-kunde'

type Texte = { arbeiten: string; bemerkung: string }

function BerichtAusfuellen({ bericht }: { bericht: Tagesbericht }) {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const speichern = useTagesberichtSpeichern(bericht.id)
  const abschluss = useTagesberichtAbschliessen(bericht.id)
  const oeffnen = useTagesberichtWiederOeffnen(bericht.id)
  const loeschen = useTagesberichtLoeschen()

  const abgeschlossen = berichtStatus(bericht.status) === 'abgeschlossen'
  const status = BERICHT_STATUS[berichtStatus(bericht.status)]
  /** Nur ansehen: nach dem Abschluss und im Lesemodus des Betriebs. */
  const nurLesen = abgeschlossen || !abo.schreibbar
  const darfLoeschen = abo.schreibbar && (buero || (!abgeschlossen && bericht.erstellt_von === mitarbeiter.id))
  const auftrag = bericht.auftraege

  // Texte, Namen und Unterschriften leben lokal und speichern sich von selbst:
  // kurz nach dem Tippen, beim Verlassen eines Felds und nach jedem Strich.
  const [texte, setTexte] = useState<Texte>({ arbeiten: bericht.arbeiten ?? '', bemerkung: bericht.bemerkung ?? '' })
  const texteJetzt = useRef(texte)
  // Der Name des Monteurs ist mit dem Angemeldeten vorbelegt. In die Datenbank
  // kommt er erst mit der Unterschrift, einer Änderung oder dem Abschluss.
  const [monteurName, setMonteurName] = useState(() => bericht.monteur_name ?? `${mitarbeiter.vorname} ${mitarbeiter.nachname}`.trim())
  const [kundeName, setKundeName] = useState(bericht.kunde_name ?? '')
  const [monteurBild, setMonteurBild] = useState(bericht.monteur_unterschrift)
  const [kundeBild, setKundeBild] = useState(bericht.kunde_unterschrift)

  /** Geändert, aber noch nicht in der Datenbank. */
  const offen = useRef<BerichtAenderung>({})
  /** Eins nach dem anderen senden: Sonst könnte ein älterer Stand einen neueren überholen. */
  const kette = useRef<Promise<string | null>>(Promise.resolve(null))
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)

  const [geprueft, setGeprueft] = useState(false)
  const [dialog, setDialog] = useState<'abschliessen' | 'oeffnen' | 'loeschen' | null>(null)
  const stellen = useRef(new Map<string, HTMLElement>())

  // Was die Datenbank neu meldet (wieder geöffnet, von jemand anderem abgeschlossen),
  // übernehmen wir, solange hier nichts Ungespeichertes liegt.
  useEffect(() => {
    const neu = { arbeiten: bericht.arbeiten ?? '', bemerkung: bericht.bemerkung ?? '' }
    const lokal = texteJetzt.current
    const ruhig = Object.keys(offen.current).length === 0
    // Das eigene Speichern kommt ohne Leerzeichen am Rand zurück. Das ist kein fremder Stand:
    // Wer gerade tippt, soll sein Leerzeichen behalten.
    const eigener = neu.arbeiten === lokal.arbeiten.trim() && neu.bemerkung === lokal.bemerkung.trim()
    if (abgeschlossen) offen.current = {}
    if ((ruhig && !eigener) || abgeschlossen) {
      texteJetzt.current = neu
      setTexte(neu)
    }
    if (abgeschlossen) {
      setMonteurName(bericht.monteur_name ?? '')
      setKundeName(bericht.kunde_name ?? '')
      setMonteurBild(bericht.monteur_unterschrift)
      setKundeBild(bericht.kunde_unterschrift)
    }
  }, [bericht, abgeschlossen])

  const vormerken = (aenderung: BerichtAenderung) => {
    offen.current = { ...offen.current, ...aenderung }
  }

  const { mutateAsync: senden } = speichern
  /** Schickt alles Vorgemerkte ab. Gibt den Fehlertext zurück, sonst null. */
  function sichern(): Promise<string | null> {
    kette.current = kette.current.then(async () => {
      const paket = offen.current
      if (Object.keys(paket).length === 0) return null
      offen.current = {}
      try {
        await senden(paket)
        setSpeicherFehler(null)
        return null
      } catch (e) {
        // Zurück auf den Stapel. Was inzwischen neu vorgemerkt wurde, ist jünger und gewinnt.
        offen.current = { ...paket, ...offen.current }
        const text = e instanceof Error ? e.message : 'Das Speichern hat nicht geklappt.'
        setSpeicherFehler(text)
        return text
      }
    })
    return kette.current
  }
  const sichernJetzt = useRef(sichern)
  sichernJetzt.current = sichern

  function textSetzen(feld: keyof Texte, wert: string) {
    const neu = { ...texteJetzt.current, [feld]: wert }
    texteJetzt.current = neu
    setTexte(neu)
    vormerken({ [feld]: wert.trim() || null })
  }

  // Kurz nach dem letzten Tastendruck speichern: Wer das Handy einsteckt, verliert nichts.
  useEffect(() => {
    if (nurLesen) return
    const zeitgeber = setTimeout(() => void sichernJetzt.current(), 1500)
    return () => clearTimeout(zeitgeber)
  }, [texte, monteurName, kundeName, nurLesen])
  // Beim Verlassen der Seite den letzten Stand noch abschicken.
  useEffect(() => () => void sichernJetzt.current(), [])

  // Stunden und Material: abgeschlossen der festgehaltene Stand, sonst der Tag, wie er jetzt gebucht ist.
  const vorschau = useQuery({ ...tagesberichtVorschauAbfrage(bericht.auftrag_id, bericht.datum), enabled: !abgeschlossen })
  const fest = useMemo(() => inhaltLesen(bericht.inhalt), [bericht.inhalt])
  const inhalt: BerichtInhalt = abgeschlossen ? fest : (vorschau.data ?? LEERER_INHALT)

  const nameFehlt = monteurName.trim().length < 2
  const unterschriftFehlt = monteurBild === null
  const kundeNameFehlt = kundeBild !== null && kundeName.trim() === ''

  function springen(stelle: string) {
    const element = stellen.current.get(stelle)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    element.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true })
  }
  const merken = (stelle: string) => (element: HTMLElement | null) => {
    if (element) stellen.current.set(stelle, element)
    else stellen.current.delete(stelle)
  }

  function abschliessenPruefen() {
    setGeprueft(true)
    if (nameFehlt) {
      toast.error('Dein Name fehlt noch.')
      springen(MONTEUR)
      return
    }
    if (unterschriftFehlt) {
      toast.error('Deine Unterschrift fehlt noch.')
      springen(MONTEUR)
      return
    }
    if (kundeNameFehlt) {
      toast.error('Zur Unterschrift des Kunden gehört sein Name.')
      springen(KUNDE)
      return
    }
    setDialog('abschliessen')
  }

  async function abschliessen() {
    if (monteurBild === null) return
    // Erst die Texte: Die Datenbankfunktion nimmt nur Namen und Unterschriften.
    const fehler = await sichern()
    if (fehler) {
      setDialog(null)
      toast.error(`Nicht abgeschlossen. ${fehler}`, { duration: 10_000 })
      return
    }
    abschluss.mutate(
      { monteurName: monteurName.trim(), monteurUnterschrift: monteurBild, kundeName: kundeName.trim() || null, kundeUnterschrift: kundeBild },
      {
        onSuccess: () => {
          setGeprueft(false)
          toast.success('Tagesbericht abgeschlossen')
        },
        onError: (e) => toast.error(`Nicht abgeschlossen. ${e.message}`, { duration: 10_000 }),
        onSettled: () => setDialog(null),
      },
    )
  }

  function wiederOeffnen() {
    oeffnen.mutate(undefined, {
      onSuccess: () => toast.success('Tagesbericht wieder geöffnet'),
      onError: (e) => toast.error(e.message, { duration: 8000 }),
      onSettled: () => setDialog(null),
    })
  }

  function wegDamit() {
    // Nichts mehr nachspeichern: Die Zeile ist gleich weg.
    offen.current = {}
    loeschen.mutate(
      { id: bericht.id, auftragId: bericht.auftrag_id },
      {
        onSuccess: async () => {
          toast.success('Tagesbericht gelöscht')
          await navigate({ to: '/auftraege/$auftragId', params: { auftragId: bericht.auftrag_id } })
          queryClient.removeQueries({ queryKey: tagesberichtAbfrage(bericht.id).queryKey })
        },
        onError: (e) => {
          setDialog(null)
          toast.error(e.message, { duration: 8000 })
        },
      },
    )
  }

  const fehlend = [nameFehlt && 'dein Name', unterschriftFehlt && 'deine Unterschrift', kundeNameFehlt && 'der Name des Kunden'].filter((t): t is string => Boolean(t))

  return (
    <div className="mx-auto max-w-3xl">
      <Seitenkopf
        titel={`Tagesbericht ${datumKurz(bericht.datum)}`}
        zurueck={{ to: '/auftraege/$auftragId', params: { auftragId: bericht.auftrag_id } }}
        badge={<Badge variante={status.variante}>{status.label}</Badge>}
        untertitel={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {auftrag && (
              <Link to="/auftraege/$auftragId" params={{ auftragId: auftrag.id }} className="font-semibold text-stahl hover:underline">
                <span className="zahl">{auftrag.nummer}</span> {auftrag.titel}
              </Link>
            )}
            {auftrag?.kunden && <span>{auftrag.kunden.anzeigename}</span>}
            <span className="zahl">{datum(bericht.datum)}</span>
          </span>
        }
        aktionen={
          <>
            <KnopfLink variante="sekundaer" to="/tagesberichte/$tagesberichtId/druck" params={{ tagesberichtId: bericht.id }}>
              <Printer className="h-4 w-4" />
              Druckansicht
            </KnopfLink>
            {abo.schreibbar && ((abgeschlossen && buero) || darfLoeschen) && (
              <Menue
                ausloeser={
                  <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                    <MoreHorizontal className="h-4 w-4" />
                  </Knopf>
                }
              >
                {abgeschlossen && buero && (
                  <MenuePunkt icon={LockOpen} onSelect={() => setDialog('oeffnen')}>
                    Wieder öffnen
                  </MenuePunkt>
                )}
                {abgeschlossen && buero && darfLoeschen && <MenueTrenner />}
                {darfLoeschen && (
                  <MenuePunkt icon={Trash2} gefahr onSelect={() => setDialog('loeschen')}>
                    Löschen
                  </MenuePunkt>
                )}
              </Menue>
            )}
          </>
        }
      />

      {speicherFehler && !nurLesen && (
        <Meldung variante="fehler" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong className="font-semibold">Nicht gespeichert.</strong> {speicherFehler} Dein Text steht noch hier. Lass die Seite offen, bis es geklappt hat.
          </span>
          <Knopf variante="sekundaer" groesse="klein" onClick={() => void sichern()} laedt={speichern.isPending}>
            Erneut versuchen
          </Knopf>
        </Meldung>
      )}
      {abgeschlossen && (
        <Meldung variante="erfolg" className="mb-4">
          Abgeschlossen am {datumZeit(bericht.abgeschlossen_am)}. Stunden, Material und Unterschriften stehen fest.
          {buero ? ' Zum Ändern den Bericht wieder öffnen.' : ' Wieder öffnen kann ihn das Büro.'}
        </Meldung>
      )}

      <div className="flex flex-col gap-4">
        <Karte>
          <KartenKopf titel="Was wurde gemacht?" className="px-4 sm:px-5" />
          {nurLesen ? (
            <dl className="flex flex-col gap-4 p-4 sm:p-5">
              <div>
                <dt className="eyebrow">Arbeiten</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">{bericht.arbeiten?.trim() || <span className="text-grau-hell">–</span>}</dd>
              </div>
              <div>
                <dt className="eyebrow">Bemerkung</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">{bericht.bemerkung?.trim() || <span className="text-grau-hell">–</span>}</dd>
              </div>
            </dl>
          ) : (
            <div className="flex flex-col gap-5 p-4 sm:p-5">
              <Feld label="Arbeiten" hinweis="Stichworte reichen: was, wo, wie weit.">
                {(id) => (
                  <Textfeld
                    id={id}
                    rows={5}
                    maxLength={8000}
                    className="text-base"
                    value={texte.arbeiten}
                    onChange={(e) => textSetzen('arbeiten', e.target.value)}
                    onBlur={() => void sichern()}
                    placeholder="z. B. Wände im Treppenhaus gespachtelt und geschliffen, 1. und 2. OG"
                  />
                )}
              </Feld>
              <Feld label="Bemerkung" hinweis="Was das Büro oder der Kunde wissen soll: Behinderungen, Zusatzarbeiten, Absprachen.">
                {(id) => (
                  <Textfeld
                    id={id}
                    rows={3}
                    maxLength={4000}
                    className="text-base"
                    value={texte.bemerkung}
                    onChange={(e) => textSetzen('bemerkung', e.target.value)}
                    onBlur={() => void sichern()}
                  />
                )}
              </Feld>
            </div>
          )}
        </Karte>

        <Karte>
          <KartenKopf
            titel="Stunden"
            className="px-4 sm:px-5"
            aktion={
              !abgeschlossen && (
                <Knopf variante="still" groesse="klein" onClick={() => void vorschau.refetch()} laedt={vorschau.isFetching} aria-label="Stunden und Material neu laden">
                  {!vorschau.isFetching && <RefreshCw className="h-4 w-4" />}
                  Neu laden
                </Knopf>
              )
            }
          />
          <Stunden inhalt={inhalt} laedt={!abgeschlossen && vorschau.isPending} fehler={!abgeschlossen && vorschau.isError ? vorschau.error.message : null} abgeschlossen={abgeschlossen} />
        </Karte>

        <Karte>
          <KartenKopf titel="Material" className="px-4 sm:px-5" />
          {inhalt.material.length === 0 ? (
            <p className="px-4 py-5 text-grau sm:px-5">{!abgeschlossen && vorschau.isPending ? 'Lädt …' : 'Für diesen Tag ist kein Material gebucht.'}</p>
          ) : (
            <ul className="divide-y divide-linie">
              {inhalt.material.map((m, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4 px-4 py-2.5 sm:px-5">
                  <span className="min-w-0 break-words">{m.bezeichnung}</span>
                  <span className="zahl shrink-0 whitespace-nowrap">
                    {menge(m.menge)} {m.einheit}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte>
          <KartenKopf titel="Unterschriften" className="px-4 sm:px-5" />
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 p-4 sm:grid-cols-2 sm:p-5">
            <div ref={merken(MONTEUR)} className="min-w-0">
              <UnterschriftFeld
                rolle="Monteur"
                name={nurLesen ? (bericht.monteur_name ?? '') : monteurName}
                onName={(name) => {
                  setMonteurName(name)
                  vormerken({ monteur_name: name.trim() || null })
                }}
                bild={nurLesen ? bericht.monteur_unterschrift : monteurBild}
                onBild={(bild) => {
                  setMonteurBild(bild)
                  // Wer unterschreibt, steht mit Namen dabei, auch wenn der nur vorbelegt war.
                  vormerken({ monteur_unterschrift: bild, monteur_name: monteurName.trim() || null })
                }}
                onVerlassen={() => void sichern()}
                gesperrt={nurLesen}
                namePflicht
                nameFehlt={geprueft && nameFehlt}
              />
              {geprueft && !nameFehlt && unterschriftFehlt && !nurLesen && <p className="mt-2 text-sm text-fehler">Ohne deine Unterschrift kein Abschluss.</p>}
            </div>
            <div ref={merken(KUNDE)} className="min-w-0">
              <UnterschriftFeld
                rolle="Kunde"
                name={nurLesen ? (bericht.kunde_name ?? '') : kundeName}
                onName={(name) => {
                  setKundeName(name)
                  vormerken({ kunde_name: name.trim() || null })
                }}
                bild={nurLesen ? bericht.kunde_unterschrift : kundeBild}
                onBild={(bild) => {
                  setKundeBild(bild)
                  vormerken({ kunde_unterschrift: bild })
                }}
                onVerlassen={() => void sichern()}
                gesperrt={nurLesen}
                nameFehlt={geprueft && kundeNameFehlt}
                hinweis="Ist der Kunde nicht da, geht der Abschluss auch ohne seine Unterschrift."
              />
            </div>
          </div>
        </Karte>

        {!nurLesen && (
          <Karte className="p-4 sm:p-5">
            {geprueft && fehlend.length > 0 ? (
              <Meldung variante="fehler" className="mb-4">
                Es fehlt noch: {fehlend.join(', ')}.
              </Meldung>
            ) : (
              <p className="mb-4 text-grau">Mit dem Abschluss stehen Stunden, Material und Unterschriften fest.</p>
            )}
            <Knopf className="h-12 w-full text-base sm:w-auto sm:px-8" onClick={abschliessenPruefen}>
              <Check className="h-5 w-5" />
              Abschließen
            </Knopf>
          </Karte>
        )}
      </div>

      <Bestaetigen
        offen={dialog === 'abschliessen'}
        onOffen={(o) => !o && !abschluss.isPending && setDialog(null)}
        titel="Tagesbericht abschließen?"
        text={`Danach stehen Stunden (${dauer(inhalt.minuten)}), Material und Unterschriften fest. Wieder öffnen kann ihn das Büro.${kundeBild === null ? ' Der Kunde hat nicht unterschrieben.' : ''}${
          inhalt.zeiten.length === 0 ? ' Für diesen Tag sind noch keine Stunden gebucht.' : ''
        }`}
        aktion="Abschließen"
        laedt={abschluss.isPending || speichern.isPending}
        onBestaetigt={() => void abschliessen()}
      />
      <Bestaetigen
        offen={dialog === 'oeffnen'}
        onOffen={(o) => !o && !oeffnen.isPending && setDialog(null)}
        titel="Tagesbericht wieder öffnen?"
        text="Er wird wieder zum Entwurf und zeigt die Stunden und das Material, wie sie jetzt gebucht sind. Die Unterschriften bleiben stehen: Ändert sich etwas, lass neu unterschreiben."
        aktion="Wieder öffnen"
        laedt={oeffnen.isPending}
        onBestaetigt={wiederOeffnen}
      />
      <Bestaetigen
        offen={dialog === 'loeschen'}
        onOffen={(o) => !o && !loeschen.isPending && setDialog(null)}
        titel="Tagesbericht löschen?"
        text={`Der Tagesbericht vom ${datum(bericht.datum)} wird mit den Unterschriften gelöscht. Gebuchte Stunden und Material bleiben. Das lässt sich nicht zurücknehmen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={wegDamit}
      />
    </div>
  )
}

/** Die Stunden des Tages: je Buchung eine Zeile, darunter die Summe je Person. */
function Stunden({ inhalt, laedt, fehler, abgeschlossen }: { inhalt: BerichtInhalt; laedt: boolean; fehler: string | null; abgeschlossen: boolean }) {
  if (laedt) return <p className="px-4 py-5 text-grau sm:px-5">Lädt …</p>
  if (fehler) return <p className="px-4 py-5 text-fehler sm:px-5">Die Stunden ließen sich nicht laden. {fehler}</p>
  if (inhalt.zeiten.length === 0) {
    return (
      <p className="px-4 py-5 text-grau sm:px-5">
        Für diesen Tag sind auf dem Auftrag keine Stunden gebucht.{!abgeschlossen && ' Laufende Uhren zählen erst, wenn sie gestoppt sind.'}
      </p>
    )
  }
  const personen = minutenJePerson(inhalt.zeiten)
  return (
    <>
      <ul className="divide-y divide-linie">
        {inhalt.zeiten.map((z, i) => (
          <li key={i} className="flex items-start justify-between gap-4 px-4 py-2.5 sm:px-5">
            <div className="min-w-0">
              <div className="font-semibold">{z.name}</div>
              <div className="text-sm text-grau">
                <span className="zahl">
                  {uhrzeit(z.beginn)}–{uhrzeit(z.ende)}
                </span>
                {z.pause_minuten > 0 && <span> · {z.pause_minuten} min Pause</span>}
                {z.taetigkeit && <span className="break-words"> · {z.taetigkeit}</span>}
              </div>
            </div>
            <span className="zahl shrink-0 whitespace-nowrap font-medium">{dauer(z.minuten)}</span>
          </li>
        ))}
      </ul>
      <div className={cn('flex flex-col gap-1 border-t border-linie bg-beton/50 px-4 py-3 sm:px-5')}>
        {personen.length > 1 &&
          personen.map((p) => (
            <div key={p.name} className="flex justify-between gap-4 text-sm text-grau">
              <span className="min-w-0 truncate">{p.name}</span>
              <span className="zahl shrink-0">{dauer(p.minuten)}</span>
            </div>
          ))}
        <div className="flex justify-between gap-4 font-semibold">
          <span>Summe</span>
          <span className="zahl" data-testid="bericht-summe">
            {dauer(inhalt.minuten)}
          </span>
        </div>
      </div>
    </>
  )
}
