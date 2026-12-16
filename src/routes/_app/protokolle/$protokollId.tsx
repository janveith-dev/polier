import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Check, CloudOff, Eye, EyeOff, FileText, Loader2, LockOpen, MoreHorizontal, Pencil, Printer, Trash2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Formular } from '#/components/formular'
import { Badge, Karte, KartenKopf, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { dateienAbfrage, istBild } from '#/features/dateien/abfragen'
import { Dateien } from '#/features/dateien/dateien'
import {
  PROTOKOLL_STATUS,
  alsJson,
  mangelAmAuftragAnlegen,
  mangelAmAuftragZuruecknehmen,
  protokollAbfrage,
  protokollStatus,
  useProtokollFreigabe,
  useProtokollLoeschen,
  type ProtokollAenderung,
  type ProtokollDetail,
} from '#/features/protokolle/abfragen'
import { FeldAnzeige, FeldEingabe } from '#/features/protokolle/feld-eingabe'
import { MaengelListe } from '#/features/protokolle/maengel-liste'
import { useProtokollSpeicher, type Speicherstand } from '#/features/protokolle/speicher'
import {
  abschnitte,
  felderLesen,
  istGefuellt,
  maengelLesen,
  pflichtfelderOffen,
  werteBereinigen,
  werteLesen,
  type ProtokollFeld,
  type ProtokollMangel,
  type ProtokollWert,
  type ProtokollWerte,
} from '#/features/protokolle/typen'
import { UnterschriftFeld } from '#/features/protokolle/unterschrift-feld'
import { cn } from '#/lib/cn'
import { datum, datumZeit } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/protokolle/$protokollId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(protokollAbfrage(params.protokollId)),
  component: ProtokollSeite,
})

function ProtokollSeite() {
  const { protokollId } = Route.useParams()
  const { data: protokoll } = useSuspenseQuery(protokollAbfrage(protokollId))
  return <ProtokollAusfuellen key={protokoll.id} protokoll={protokoll} />
}

/** Alles, was nach dem Abschluss feststeht. Die Mängelliste gehört nicht dazu. */
const INHALT: readonly (keyof ProtokollAenderung)[] = ['titel', 'durchgefuehrt_am', 'werte', 'monteur_name', 'monteur_unterschrift', 'kunde_name', 'kunde_unterschrift', 'status']

const MONTEUR = 'unterschrift-monteur'

function ProtokollAusfuellen({ protokoll }: { protokoll: ProtokollDetail }) {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const loeschen = useProtokollLoeschen()
  const freigabe = useProtokollFreigabe()

  const abgeschlossen = protokollStatus(protokoll.status) === 'abgeschlossen'
  const status = PROTOKOLL_STATUS[protokollStatus(protokoll.status)]
  /** Felder, Fotos und Unterschriften nur ansehen: nach dem Abschluss und im Lesemodus des Betriebs. */
  const nurLesen = abgeschlossen || !abo.schreibbar
  const darfLoeschen = abo.schreibbar && (buero || (!abgeschlossen && protokoll.erstellt_von === mitarbeiter.id))
  /** Die Projektseite hängt am Auftrag: Ohne Auftrag gibt es nichts freizugeben. */
  const freigebbar = abgeschlossen && buero && protokoll.auftrag_id !== null

  function freigabeSetzen(sichtbar: boolean) {
    freigabe.mutate(
      { id: protokoll.id, sichtbar },
      {
        onSuccess: () => toast.success(sichtbar ? 'Für den Kunden freigegeben. Er sieht es auf der Projektseite des Auftrags.' : 'Freigabe zurückgenommen'),
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )
  }

  const felder = useMemo(() => felderLesen(protokoll.felder), [protokoll.felder])
  const gruppen = useMemo(() => abschnitte(felder), [felder])
  // Zum Ansehen zählt allein, was in der Datenbank steht, nicht die lokale Vorbelegung.
  const festeWerte = useMemo(() => werteLesen(protokoll.werte), [protokoll.werte])

  // Die Eingaben leben lokal und speichern sich von selbst. Was die Datenbank
  // meldet, ersetzt sie nur, solange hier nichts Ungespeichertes liegt.
  const [werte, setWerte] = useState<ProtokollWerte>(() => werteLesen(protokoll.werte))
  const [maengel, setMaengel] = useState<ProtokollMangel[]>(() => maengelLesen(protokoll.maengel))
  // Der Name des Monteurs ist mit dem Angemeldeten vorbelegt. In die Datenbank
  // kommt er erst mit der Unterschrift, einer Änderung oder dem Abschluss.
  const [monteurName, setMonteurName] = useState(() => protokoll.monteur_name ?? `${mitarbeiter.vorname} ${mitarbeiter.nachname}`.trim())
  const [kundeName, setKundeName] = useState(protokoll.kunde_name ?? '')
  const [monteurBild, setMonteurBild] = useState(protokoll.monteur_unterschrift)
  const [kundeBild, setKundeBild] = useState(protokoll.kunde_unterschrift)
  const werteJetzt = useRef(werte)
  const maengelJetzt = useRef(maengel)

  const [geprueft, setGeprueft] = useState(false)
  const [mangelEntwurf, setMangelEntwurf] = useState(false)
  const [dialog, setDialog] = useState<'kopf' | 'abschliessen' | 'oeffnen' | 'loeschen' | 'entwurf-verwerfen' | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const stellen = useRef(new Map<string, HTMLElement>())

  /** Eingaben, die auf dem Gerät gewartet haben, kommen zurück in die Felder. */
  function entwurfAnwenden(a: ProtokollAenderung) {
    if (a.werte !== undefined) {
      const neu = werteLesen(a.werte)
      werteJetzt.current = neu
      setWerte(neu)
    }
    if (a.maengel !== undefined) {
      const neu = maengelLesen(a.maengel)
      maengelJetzt.current = neu
      setMaengel(neu)
    }
    if (a.monteur_name !== undefined) setMonteurName(a.monteur_name ?? '')
    if (a.kunde_name !== undefined) setKundeName(a.kunde_name ?? '')
    if (a.monteur_unterschrift !== undefined) setMonteurBild(a.monteur_unterschrift)
    if (a.kunde_unterschrift !== undefined) setKundeBild(a.kunde_unterschrift)
  }
  const speicher = useProtokollSpeicher(protokoll, mitarbeiter.id, entwurfAnwenden)

  /** Der Abschluss wartet auf Netz: Bis er raus ist, steht der Inhalt auf diesem Gerät fest. */
  const abschlussWartet = speicher.abschlussWartet && !abgeschlossen
  /** Nichts eingeben, solange Eingaben vom Gerät geladen werden oder auf eine Entscheidung warten. */
  const angehalten = !speicher.bereit || speicher.zurueck !== null || abschlussWartet
  const gesperrt = nurLesen || angehalten

  const { verwerfen, ruhig } = speicher
  useEffect(() => {
    // Abgeschlossen (hier oder von jemand anderem): Am Inhalt ist nichts mehr zu speichern.
    if (abgeschlossen) verwerfen(INHALT)
    if (!ruhig()) return
    const neueWerte = werteLesen(protokoll.werte)
    const neueMaengel = maengelLesen(protokoll.maengel)
    werteJetzt.current = neueWerte
    maengelJetzt.current = neueMaengel
    setWerte(neueWerte)
    setMaengel(neueMaengel)
    setMonteurName((alt) => protokoll.monteur_name ?? alt)
    setKundeName(protokoll.kunde_name ?? '')
    setMonteurBild(protokoll.monteur_unterschrift)
    setKundeBild(protokoll.kunde_unterschrift)
  }, [protokoll, abgeschlossen, verwerfen, ruhig])

  const offenePflicht = pflichtfelderOffen(felder, werte)
  const nameFehlt = monteurName.trim() === ''

  function wertSetzen(feld: ProtokollFeld, wert: ProtokollWert | undefined) {
    const neu = { ...werteJetzt.current }
    if (wert === undefined) delete neu[feld.schluessel]
    else neu[feld.schluessel] = wert
    werteJetzt.current = neu
    setWerte(neu)
    speicher.vormerken({ werte: alsJson(werteBereinigen(felder, neu)) })
  }

  function maengelSetzen(neu: ProtokollMangel[]) {
    maengelJetzt.current = neu
    setMaengel(neu)
    speicher.vormerken({ maengel: alsJson(neu) })
    // Abhaken, hinzufügen, löschen: jeweils ein fertiger Schritt, gleich speichern.
    void speicher.senden()
  }

  /** Legt den Mangel am Auftrag an und merkt sich am Protokoll, welcher es ist. */
  async function amAuftragAnlegen(mangel: ProtokollMangel) {
    if (!protokoll.auftrag_id) return
    const vorher = await speicher.senden()
    if (vorher) {
      toast.error(`Erst muss das Protokoll gespeichert sein. ${vorher}`, { duration: 8000 })
      return
    }
    let mangelId: string
    try {
      mangelId = await mangelAmAuftragAnlegen(protokoll.auftrag_id, mangel)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Der Mangel ließ sich nicht anlegen.', { duration: 8000 })
      return
    }
    const mitVerweis = maengelJetzt.current.map((m) => (m.id === mangel.id ? { ...m, mangel_id: mangelId } : m))
    const fehler = await speicher.senden({ maengel: alsJson(mitVerweis) })
    if (fehler) {
      // Ohne Verweis am Protokoll stünde der Mangel beim nächsten Tippen doppelt am Auftrag.
      await mangelAmAuftragZuruecknehmen(mangelId)
      toast.error(`Der Mangel wurde nicht am Auftrag angelegt. ${fehler}`, { duration: 8000 })
      return
    }
    maengelJetzt.current = mitVerweis
    setMaengel(mitVerweis)
    void queryClient.invalidateQueries({ queryKey: ['maengel'] })
    toast.success('Mangel am Auftrag angelegt')
  }

  function springen(stelle: string) {
    const element = stellen.current.get(stelle)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    element.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true })
  }
  const merken = (stelle: string) => (element: HTMLElement | null) => {
    if (element) stellen.current.set(stelle, element)
    else stellen.current.delete(stelle)
  }

  function abschliessenPruefen() {
    setGeprueft(true)
    const offen = pflichtfelderOffen(felder, werteJetzt.current)
    if (offen.length > 0) {
      const namen = offen.map((f) => f.label)
      toast.error(offen.length === 1 ? `Ein Pflichtfeld fehlt noch: ${namen[0]}` : `${offen.length} Pflichtfelder fehlen noch: ${namen.slice(0, 3).join(', ')}${namen.length > 3 ? ' …' : ''}`, {
        duration: 7000,
      })
      springen(offen[0].schluessel)
      return
    }
    if (nameFehlt) {
      toast.error('Der Name des Monteurs fehlt noch.')
      springen(MONTEUR)
      return
    }
    setDialog('abschliessen')
  }

  async function abschliessen() {
    setLaeuft(true)
    const fehler = await speicher.senden(
      {
        status: 'abgeschlossen',
        werte: alsJson(werteBereinigen(felder, werteJetzt.current)),
        monteur_name: monteurName.trim(),
        kunde_name: kundeName.trim() || null,
      },
      true,
    )
    setLaeuft(false)
    setDialog(null)
    if (fehler && speicher.abschlussVorgemerkt()) {
      // Kein Netz: Der Abschluss liegt mit den Eingaben auf dem Gerät und geht raus, sobald es geht.
      setGeprueft(false)
      toast.success('Abschluss vorgemerkt. Kein Netz: Polier schließt das Protokoll ab, sobald es wieder geht.', { duration: 8000 })
      return
    }
    if (fehler) {
      toast.error(`Nicht abgeschlossen. ${fehler}`, { duration: 10_000 })
      // Vielleicht hat es inzwischen jemand anders abgeschlossen: frischen Stand holen.
      void queryClient.invalidateQueries({ queryKey: protokollAbfrage(protokoll.id).queryKey })
      return
    }
    setGeprueft(false)
    toast.success('Protokoll abgeschlossen')
  }

  async function wiederOeffnen() {
    setLaeuft(true)
    const fehler = await speicher.senden({ status: 'entwurf' })
    setLaeuft(false)
    setDialog(null)
    if (fehler) toast.error(fehler, { duration: 8000 })
    else toast.success('Protokoll wieder geöffnet')
  }

  function wegDamit() {
    // Nichts mehr nachspeichern: Die Zeile ist gleich weg.
    speicher.verwerfen([...INHALT, 'maengel'])
    loeschen.mutate(protokoll.id, {
      onSuccess: async () => {
        toast.success('Protokoll gelöscht')
        await navigate({ to: '/protokolle' })
        queryClient.removeQueries({ queryKey: protokollAbfrage(protokoll.id).queryKey })
      },
      onError: (e) => {
        setDialog(null)
        toast.error(e.message, { duration: 8000 })
      },
    })
  }

  const unterschriftenFehlen =
    monteurBild === null && kundeBild === null
      ? ' Monteur und Kunde haben noch nicht unterschrieben.'
      : monteurBild === null
        ? ' Der Monteur hat noch nicht unterschrieben.'
        : kundeBild === null
          ? ' Der Kunde hat noch nicht unterschrieben.'
          : ''

  return (
    <div className="mx-auto max-w-3xl">
      <Seitenkopf
        titel={protokoll.titel}
        zurueck={{ to: '/protokolle', search: { reiter: abgeschlossen ? 'abgeschlossen' : undefined } }}
        badge={<Badge variante={status.variante}>{status.label}</Badge>}
        untertitel={<Bezug protokoll={protokoll} />}
        aktionen={
          <>
            <KnopfLink variante="sekundaer" to="/protokolle/$protokollId/druck" params={{ protokollId: protokoll.id }}>
              <Printer className="h-4 w-4" />
              Druckansicht
            </KnopfLink>
            {abo.schreibbar && (!abgeschlossen || buero || darfLoeschen) && (
              <Menue
                ausloeser={
                  <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                    <MoreHorizontal className="h-4 w-4" />
                  </Knopf>
                }
              >
                {!abgeschlossen && (
                  <MenuePunkt icon={Pencil} onSelect={() => setDialog('kopf')}>
                    Titel und Datum ändern
                  </MenuePunkt>
                )}
                {freigebbar && (
                  <MenuePunkt icon={protokoll.portal_sichtbar ? EyeOff : Eye} onSelect={() => freigabeSetzen(!protokoll.portal_sichtbar)}>
                    {protokoll.portal_sichtbar ? 'Freigabe für den Kunden zurücknehmen' : 'Für den Kunden freigeben'}
                  </MenuePunkt>
                )}
                {abgeschlossen && buero && (
                  <MenuePunkt icon={LockOpen} onSelect={() => setDialog('oeffnen')}>
                    Wieder öffnen
                  </MenuePunkt>
                )}
                {darfLoeschen && (
                  <>
                    <MenueTrenner />
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setDialog('loeschen')}>
                      Löschen
                    </MenuePunkt>
                  </>
                )}
              </Menue>
            )}
          </>
        }
      />

      {!speicher.bereit && (
        <Meldung variante="stahl" className="mb-4">
          Auf diesem Gerät liegen noch Eingaben zu diesem Protokoll. Polier holt sie zurück …
        </Meldung>
      )}
      {speicher.zurueck && (
        <Meldung variante="hinweis" className="mb-4">
          <p>
            <strong className="font-semibold">Auf diesem Gerät liegen noch Eingaben vom {datumZeit(speicher.zurueck.gemerkt_am)}, die nicht gespeichert sind.</strong>{' '}
            {abgeschlossen ? 'Das Protokoll ist inzwischen abgeschlossen.' : (speicher.zurueck.grund ?? 'Das Protokoll wurde seitdem geändert.')}
            {speicher.zurueck.fehlend.length > 0 &&
              !speicher.zurueck.grund &&
              ` Die Unterschrift ${speicher.zurueck.fehlend.map((wer) => (wer === 'monteur' ? 'des Monteurs' : 'des Kunden')).join(' und ')} liegt nicht mehr auf diesem Gerät.`}
          </p>
          <p className="mt-1">
            {abgeschlossen
              ? buero
                ? 'Öffne das Protokoll wieder, dann lassen sie sich übernehmen.'
                : 'Übernehmen lassen sie sich erst, wenn das Büro das Protokoll wieder öffnet.'
              : !abo.schreibbar
                ? 'Polier ist im Lesemodus. Übernehmen lassen sie sich, sobald wieder geschrieben werden kann.'
                : `Übernimmst du sie, ersetzen sie, was jetzt hier steht.${speicher.zurueck.aenderung.status === 'abgeschlossen' ? ' Den Abschluss bestätigst du danach noch einmal.' : ''}`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!nurLesen && (
              <Knopf groesse="klein" onClick={speicher.entwurfUebernehmen}>
                Eingaben übernehmen
              </Knopf>
            )}
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog('entwurf-verwerfen')}>
              Verwerfen
            </Knopf>
          </div>
        </Meldung>
      )}
      {abschlussWartet && (
        <Meldung variante="hinweis" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong className="font-semibold">Abschluss vorgemerkt.</strong> Kein Netz: Polier schließt das Protokoll ab, sobald es wieder geht, auch wenn du die Seite verlässt. Bis dahin steht der Inhalt auf diesem Gerät fest.
          </span>
          <Knopf variante="sekundaer" groesse="klein" onClick={speicher.abschlussZuruecknehmen}>
            Abschluss zurücknehmen
          </Knopf>
        </Meldung>
      )}
      {speicher.stand === 'gemerkt' && !abschlussWartet && (
        <Meldung variante="stahl" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong className="font-semibold">Kein Netz.</strong> Deine Eingaben liegen auf diesem Gerät. Polier trägt sie nach, sobald es wieder geht, auch wenn du die Seite verlässt.
          </span>
          <Knopf variante="sekundaer" groesse="klein" onClick={() => void speicher.senden()}>
            Erneut versuchen
          </Knopf>
        </Meldung>
      )}
      {speicher.stand === 'fehler' && (
        <Meldung variante="fehler" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong className="font-semibold">Nicht gespeichert.</strong> {speicher.fehler} Deine Eingaben stehen noch hier. Lass die Seite offen, bis es geklappt hat.
          </span>
          <Knopf variante="sekundaer" groesse="klein" onClick={() => void speicher.senden()}>
            Erneut versuchen
          </Knopf>
        </Meldung>
      )}
      {abgeschlossen && (
        <Meldung variante="erfolg" className="mb-4">
          Abgeschlossen am {datumZeit(protokoll.abgeschlossen_am)}. Der Inhalt steht fest{protokoll.mit_maengelliste ? ', die Mängelliste lässt sich weiter abhaken und ergänzen' : ''}.
          {buero ? ' Zum Ändern das Protokoll wieder öffnen.' : ' Wieder öffnen kann es das Büro.'}
          {buero && protokoll.portal_sichtbar && protokoll.auftrag_id && (
            <>
              {' '}
              <strong className="font-semibold">Für den Kunden freigegeben:</strong> Er sieht es auf der Projektseite des Auftrags, sobald es die gibt.
            </>
          )}
        </Meldung>
      )}

      <div className="flex flex-col gap-4">
        {felder.length === 0 && (
          <Karte className="px-4 py-5 text-grau sm:px-5">
            Dieses Protokoll hat keine Felder{protokoll.mit_maengelliste ? ': Es besteht aus Mängelliste, Fotos und Unterschriften.' : ': Es besteht aus Fotos und Unterschriften.'}
          </Karte>
        )}
        {gruppen.map((gruppe, i) => (
          <Karte key={gruppe.titel ?? i}>
            {gruppe.titel && <KartenKopf titel={gruppe.titel} className="px-4 sm:px-5" />}
            {gesperrt ? (
              <dl className="divide-y divide-linie px-4 py-1.5 sm:px-5">
                {gruppe.felder.map((feld) => (
                  <FeldAnzeige key={feld.schluessel} feld={feld} wert={(nurLesen ? festeWerte : werte)[feld.schluessel]} />
                ))}
              </dl>
            ) : (
              <div className="grid grid-cols-1 gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-5">
                {gruppe.felder.map((feld) => (
                  <div key={feld.schluessel} ref={merken(feld.schluessel)} className={cn('min-w-0', (feld.typ === 'notiz' || feld.label.length > 40) && 'sm:col-span-2')}>
                    <FeldEingabe
                      feld={feld}
                      wert={werte[feld.schluessel]}
                      onWert={(wert) => wertSetzen(feld, wert)}
                      onVerlassen={() => void speicher.senden()}
                      fehlt={geprueft && feld.pflicht === true && !istGefuellt(feld, werte[feld.schluessel])}
                    />
                  </div>
                ))}
              </div>
            )}
          </Karte>
        ))}

        {protokoll.mit_maengelliste && (
          <MaengelListe
            maengel={maengel}
            onAendern={maengelSetzen}
            schreibbar={abo.schreibbar && !angehalten}
            abgeschlossen={abgeschlossen}
            auftragId={protokoll.auftrag_id}
            onAmAuftragAnlegen={amAuftragAnlegen}
            onEntwurf={setMangelEntwurf}
          />
        )}

        <Karte>
          <KartenKopf titel="Fotos" className="px-4 sm:px-5" />
          <div className="p-4 sm:p-5">{nurLesen ? <FotosAnsicht protokollId={protokoll.id} /> : <Dateien bezug="protokoll" bezugId={protokoll.id} />}</div>
        </Karte>

        <Karte>
          <KartenKopf titel="Unterschriften" className="px-4 sm:px-5" />
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 p-4 sm:grid-cols-2 sm:p-5">
            <div ref={merken(MONTEUR)} className="min-w-0">
              <UnterschriftFeld
                rolle="Monteur"
                name={nurLesen ? (protokoll.monteur_name ?? '') : monteurName}
                onName={(name) => {
                  setMonteurName(name)
                  speicher.vormerken({ monteur_name: name || null })
                }}
                bild={nurLesen ? protokoll.monteur_unterschrift : monteurBild}
                onBild={(bild) => {
                  setMonteurBild(bild)
                  // Wer unterschreibt, steht mit Namen dabei, auch wenn der nur vorbelegt war.
                  speicher.vormerken({ monteur_unterschrift: bild, monteur_name: monteurName || null })
                }}
                onVerlassen={() => void speicher.senden()}
                gesperrt={gesperrt}
                namePflicht
                nameFehlt={geprueft && nameFehlt}
              />
            </div>
            <div className="min-w-0">
              <UnterschriftFeld
                rolle="Kunde"
                name={nurLesen ? (protokoll.kunde_name ?? '') : kundeName}
                onName={(name) => {
                  setKundeName(name)
                  speicher.vormerken({ kunde_name: name || null })
                }}
                bild={nurLesen ? protokoll.kunde_unterschrift : kundeBild}
                onBild={(bild) => {
                  setKundeBild(bild)
                  speicher.vormerken({ kunde_unterschrift: bild })
                }}
                onVerlassen={() => void speicher.senden()}
                gesperrt={gesperrt}
                hinweis="Ist der Kunde nicht da, geht der Abschluss auch ohne seine Unterschrift."
              />
            </div>
          </div>
        </Karte>

        {!gesperrt && (
          <Karte className="p-4 sm:p-5">
            {geprueft && (offenePflicht.length > 0 || nameFehlt) ? (
              <Meldung variante="fehler" className="mb-4">
                <p className="font-semibold">{offenePflicht.length + (nameFehlt ? 1 : 0) === 1 ? 'Eine Angabe fehlt noch:' : 'Diese Angaben fehlen noch:'}</p>
                <ul className="mt-1.5 flex flex-col items-start gap-0.5">
                  {offenePflicht.map((feld) => (
                    <li key={feld.schluessel}>
                      <button type="button" onClick={() => springen(feld.schluessel)} className="min-h-8 text-left font-semibold text-stahl underline-offset-2 hover:underline">
                        {feld.label}
                      </button>
                    </li>
                  ))}
                  {nameFehlt && (
                    <li>
                      <button type="button" onClick={() => springen(MONTEUR)} className="min-h-8 text-left font-semibold text-stahl underline-offset-2 hover:underline">
                        Name des Monteurs
                      </button>
                    </li>
                  )}
                </ul>
              </Meldung>
            ) : (
              <p className="mb-4 text-grau">
                {offenePflicht.length > 0
                  ? `Noch ${offenePflicht.length} ${offenePflicht.length === 1 ? 'Pflichtfeld' : 'Pflichtfelder'} offen. Mit dem Abschluss steht der Inhalt fest.`
                  : 'Alles Nötige ist ausgefüllt. Mit dem Abschluss steht der Inhalt fest.'}
              </p>
            )}
            <Knopf className="h-12 w-full text-base sm:w-auto sm:px-8" onClick={abschliessenPruefen}>
              <Check className="h-5 w-5" />
              Abschließen
            </Knopf>
          </Karte>
        )}
      </div>

      <Speicheranzeige stand={speicher.stand} />

      <Dialog offen={dialog === 'kopf'} onOffen={(o) => !o && setDialog(null)} titel="Titel und Datum ändern" breite="schmal">
        <Formular<{ titel: string; durchgefuehrt_am: string }>
          felder={[
            { name: 'titel', label: 'Titel', pflicht: true, spalten: 2 },
            { name: 'durchgefuehrt_am', label: 'Durchgeführt am', art: 'datum', pflicht: true, spalten: 2 },
          ]}
          start={{ titel: protokoll.titel, durchgefuehrt_am: protokoll.durchgefuehrt_am }}
          absenden="Speichern"
          onAbbrechen={() => setDialog(null)}
          onAbsenden={async (kopf) => {
            const fehler = await speicher.senden({ titel: kopf.titel, durchgefuehrt_am: kopf.durchgefuehrt_am })
            if (fehler) throw new Error(fehler)
            setDialog(null)
          }}
        />
      </Dialog>

      <Bestaetigen
        offen={dialog === 'abschliessen'}
        onOffen={(o) => !o && !laeuft && setDialog(null)}
        titel="Protokoll abschließen?"
        text={`Danach steht der Inhalt fest${protokoll.mit_maengelliste ? ', nur die Mängelliste lässt sich noch abhaken und ergänzen' : ''}. Wieder öffnen kann es das Büro.${unterschriftenFehlen}${
          mangelEntwurf ? ' In der Mängelliste steht noch ein Mangel, den du nicht hinzugefügt hast.' : ''
        }`}
        aktion="Abschließen"
        laedt={laeuft}
        onBestaetigt={() => void abschliessen()}
      />
      <Bestaetigen
        offen={dialog === 'oeffnen'}
        onOffen={(o) => !o && !laeuft && setDialog(null)}
        titel="Protokoll wieder öffnen?"
        text={`Es wird wieder zum Entwurf und lässt sich ändern. Die Unterschriften bleiben stehen: Änderst du etwas am Inhalt, lass neu unterschreiben.${
          protokoll.portal_sichtbar ? ' Der Kunde sieht das Protokoll dann nicht mehr, bis du es nach dem Abschluss wieder freigibst.' : ''
        }`}
        aktion="Wieder öffnen"
        laedt={laeuft}
        onBestaetigt={() => void wiederOeffnen()}
      />
      <Bestaetigen
        offen={dialog === 'entwurf-verwerfen'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Eingaben vom Gerät verwerfen?"
        text="Die Eingaben und Unterschriften, die auf diesem Gerät gewartet haben, werden gelöscht. Was jetzt im Protokoll steht, bleibt. Das lässt sich nicht zurücknehmen."
        aktion="Verwerfen"
        gefahr
        onBestaetigt={() => {
          speicher.entwurfVerwerfen()
          setDialog(null)
          toast.success('Eingaben vom Gerät verworfen')
        }}
      />
      <Bestaetigen
        offen={dialog === 'loeschen'}
        onOffen={(o) => !o && !loeschen.isPending && setDialog(null)}
        titel="Protokoll löschen?"
        text={`„${protokoll.titel}“ wird mit Fotos und Unterschriften gelöscht. Das lässt sich nicht zurücknehmen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={wegDamit}
      />
    </div>
  )
}

/** Worum es geht: Kunde, Objekt, Auftrag und Datum. */
function Bezug({ protokoll }: { protokoll: ProtokollDetail }) {
  const { kunden: kunde, objekte: objekt, auftraege: auftrag } = protokoll
  const teile = [
    kunde && (
      <Link key="kunde" to="/kunden/$kundeId" params={{ kundeId: kunde.id }} className="font-semibold text-stahl hover:underline">
        {kunde.anzeigename}
      </Link>
    ),
    objekt && <span key="objekt">{objekt.bezeichnung}</span>,
    auftrag && (
      <Link key="auftrag" to="/auftraege/$auftragId" params={{ auftragId: auftrag.id }} className="font-semibold text-stahl hover:underline" title={auftrag.titel}>
        Auftrag <span className="zahl">{auftrag.nummer}</span>
      </Link>
    ),
    <span key="datum" className="zahl">
      {datum(protokoll.durchgefuehrt_am)}
    </span>,
  ].filter(Boolean)
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 sm:gap-x-1.5">
      {teile.map((teil, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span aria-hidden className="hidden text-grau-hell sm:inline">
              ·
            </span>
          )}
          {teil}
        </Fragment>
      ))}
    </span>
  )
}

/** Fotos nur zum Ansehen, wenn am Protokoll nichts mehr geändert wird. */
function FotosAnsicht({ protokollId }: { protokollId: string }) {
  const { data: dateien, isPending } = useQuery(dateienAbfrage('protokoll', protokollId))
  if (isPending) return <p className="text-grau">Lädt …</p>
  if (!dateien || dateien.length === 0) return <p className="text-grau">Keine Fotos.</p>
  return (
    <ul className="flex flex-wrap gap-2">
      {dateien.map((d) => (
        <li key={d.id}>
          <a
            href={d.url ?? undefined}
            target="_blank"
            rel="noreferrer"
            aria-label={`${d.name} in neuem Fenster öffnen`}
            className="group relative flex h-24 w-24 overflow-hidden rounded-knopf border border-linie bg-beton"
          >
            {istBild(d.mime) && d.url ? (
              <img src={d.url} alt={d.name} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-grau">
                <FileText className="h-6 w-6" strokeWidth={1.7} />
                <span className="w-full truncate text-center text-[10px] leading-none">{d.name.split('.').pop()?.toUpperCase()}</span>
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  )
}

/** Kleine Marke unten rechts: zeigt, ob die letzte Eingabe schon in der Datenbank ist. */
function Speicheranzeige({ stand }: { stand: Speicherstand }) {
  // Erst zeigen, wenn hier etwas geändert wurde. „Gespeichert“ blendet sich
  // nach einem Moment wieder aus; alles Ungespeicherte bleibt stehen.
  const [benutzt, setBenutzt] = useState(false)
  const [sichtbar, setSichtbar] = useState(false)
  useEffect(() => {
    if (stand !== 'gespeichert') {
      setBenutzt(true)
      setSichtbar(true)
      return
    }
    const zeitgeber = setTimeout(() => setSichtbar(false), 2500)
    return () => clearTimeout(zeitgeber)
  }, [stand])
  if (!benutzt) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'nicht-drucken pointer-events-none fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] right-3 z-10 inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-sm font-semibold shadow-karte transition-opacity duration-500 lg:bottom-4 lg:right-6',
        stand === 'fehler' ? 'border-fehler/40 text-fehler' : 'border-linie text-grau',
        !sichtbar && 'opacity-0',
      )}
    >
      {stand === 'gespeichert' && (
        <>
          <Check className="h-4 w-4 text-erfolg" strokeWidth={2.4} />
          Gespeichert
        </>
      )}
      {(stand === 'offen' || stand === 'speichert') && (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          Speichert …
        </>
      )}
      {stand === 'gemerkt' && (
        <>
          <CloudOff className="h-4 w-4" strokeWidth={2} />
          Auf dem Gerät gemerkt
        </>
      )}
      {stand === 'fehler' && (
        <>
          <TriangleAlert className="h-4 w-4" strokeWidth={2} />
          Nicht gespeichert
        </>
      )}
    </div>
  )
}
