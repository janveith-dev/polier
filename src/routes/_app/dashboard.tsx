import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, startOfDay } from 'date-fns'
import { de } from 'date-fns/locale'
import { FileText, Plus, SlidersHorizontal } from 'lucide-react'
import { cn } from '#/lib/cn'
import { Laden, Reiter } from '#/components/ui/bausteine'
import { Knopf, knopfKlassen } from '#/components/ui/knopf'
import { startstandAbfrage, useDashboardEinstellungen } from '#/features/dashboard/abfragen'
import { AnpassenDialog } from '#/features/dashboard/anpassen-dialog'
import { BaustelleAnsicht, useMeineTermine } from '#/features/dashboard/baustelle'
import { BueroAnsicht, Einstieg } from '#/features/dashboard/buero'
import { ANSICHTEN, ansichtenFuer, kachelnFuer, type Ansicht, type KachelSchluessel } from '#/features/dashboard/einstellungen'
import { InhaberAnsicht } from '#/features/dashboard/inhaber'
import { vorzeitraum, zeitraumBestimmen, type ZeitraumArt } from '#/features/dashboard/zeitraum'
import { ZeitraumWahl } from '#/features/dashboard/zeitraum-wahl'
import { beruehrtTag } from '#/features/planung/woche'
import { termineAbfrage } from '#/features/planung/abfragen'
import { GEWERKE, istBuero, useKontext } from '#/lib/kontext'
import { istAbwesenheit } from '#/lib/status'

// Das Dashboard hat drei Ansichten: Baustelle (für alle), Büro und Inhaber.
// Welche ein Nutzer sieht, richtet sich nach der Rolle; seine Wahl, der
// Zeitraum und die ausgeblendeten Kacheln werden je Nutzer gemerkt.
// Monteure sind hier ohne Büro-Zahlen unterwegs: Die Kacheln fragen nur, was
// die Datenbank ihrer Rolle gibt.

export const Route = createFileRoute('/_app/dashboard')({
  component: Dashboard,
})

function gruss(): string {
  const stunde = new Date().getHours()
  return stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Hallo' : 'Guten Abend'
}

function satzHeute(anzahl: number): string {
  return anzahl === 0 ? 'Heute ist nichts geplant.' : anzahl === 1 ? 'Heute steht ein Einsatz an.' : `Heute stehen ${anzahl} Einsätze an.`
}

function HeroBaustelle() {
  const { heute, data } = useMeineTermine()
  if (!data) return <>Dein Tag lädt.</>
  return <>{satzHeute(data.filter((t) => beruehrtTag(t, heute) && !istAbwesenheit(t.art)).length)}</>
}

function HeroBetrieb() {
  const heute = useMemo(() => startOfDay(new Date()), [])
  const { data } = useQuery(termineAbfrage(heute, addDays(heute, 1)))
  if (!data) return <>Der Tag lädt.</>
  const anzahl = data.filter((t) => !istAbwesenheit(t.art)).length
  return <>{anzahl === 0 ? 'Heute steht nichts auf der Plantafel.' : anzahl === 1 ? 'Heute steht ein Termin auf der Plantafel.' : `Heute stehen ${anzahl} Termine auf der Plantafel.`}</>
}

function Dashboard() {
  const { mitarbeiter, betrieb, abo } = useKontext()
  const rolle = mitarbeiter.rolle
  const buero = istBuero(rolle)
  const { einstellungen, bereit, setze } = useDashboardEinstellungen()
  const [versatz, setVersatz] = useState(0)
  const [anpassen, setAnpassen] = useState(false)

  const ansicht = einstellungen.ansicht
  const ansichten = ansichtenFuer(rolle)
  const zeitraum = useMemo(() => zeitraumBestimmen(einstellungen.zeitraum, versatz), [einstellungen.zeitraum, versatz])
  const vor = useMemo(() => vorzeitraum(zeitraum), [zeitraum])

  // Wie viel der Betrieb schon hat, kann nur das Büro lesen.
  const { data: stand, isPending: standLaedt } = useQuery({ ...startstandAbfrage, enabled: buero })
  const leer = stand ? stand.kunden === 0 && stand.angebote === 0 && stand.rechnungen === 0 : false
  const stammdatenFehlen = !betrieb.strasse || !betrieb.plz || !betrieb.ort || (!betrieb.steuernummer && !betrieb.ust_id)
  const einstieg = !!stand && (stand.kunden === 0 || stand.angebote === 0 || stammdatenFehlen)

  const angebotene = kachelnFuer(ansicht, rolle)
  const zeige = (k: KachelSchluessel) => angebotene.includes(k) && !einstellungen.aus.includes(k)
  const alleAus = angebotene.every((k) => einstellungen.aus.includes(k))
  const mitZeitraum = !leer && ((ansicht === 'inhaber' && (zeige('kennzahlen') || zeige('auftraege_ampel'))) || (ansicht === 'buero' && zeige('pipeline')))

  const gewerk = GEWERKE[betrieb.gewerke[0] ?? 'maler']
  const waehleArt = (art: ZeitraumArt) => {
    setVersatz(0)
    setze({ zeitraum: art })
  }
  const waehleAnsicht = (neu: Ansicht) => setze({ ansicht: neu })

  return (
    <div className="flex flex-col gap-5">
      <section className="overflow-hidden rounded-karte bg-graphit text-white shadow-karte">
        <div className="flex flex-wrap items-end justify-between gap-5 p-6 sm:p-8">
          <div>
            <p className="eyebrow !text-mass">{format(new Date(), 'EEEE, d. MMMM yyyy', { locale: de })}</p>
            <h1 className="mt-2 text-[34px] leading-none sm:text-[40px]">
              {gruss()}, {mitarbeiter.vorname}.
            </h1>
            <p className="mt-2 text-white/65">
              {ansicht === 'baustelle' ? <HeroBaustelle /> : <HeroBetrieb />} {gewerk.spruch}
            </p>
          </div>
          {buero && abo.schreibbar && (
            <div className="flex flex-wrap gap-2">
              <Link to="/pipeline" className={knopfKlassen('primaer')}>
                <Plus className="h-4 w-4" />
                Anfrage
              </Link>
              <Link to="/angebote" className={cn(knopfKlassen('sekundaer'), 'border-white/20 bg-white/10 text-white hover:bg-white/20')}>
                <FileText className="h-4 w-4" />
                Angebot
              </Link>
            </div>
          )}
        </div>
        <div className="masskante" aria-hidden />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
          {ansichten.length > 1 && (
            <Reiter aktiv={ansicht} onWechsel={waehleAnsicht} werte={ansichten.map((a) => ({ wert: a, label: ANSICHTEN[a].label }))} />
          )}
          {mitZeitraum && <ZeitraumWahl zeitraum={zeitraum} onArt={waehleArt} onVersatz={(v) => setVersatz(Math.min(0, v))} />}
        </div>
        <Knopf variante="sekundaer" onClick={() => setAnpassen(true)}>
          <SlidersHorizontal className="h-4 w-4" />
          Anpassen
        </Knopf>
      </div>

      {!bereit || (buero && standLaedt) ? (
        <Laden />
      ) : (
        <>
          {buero && ansicht !== 'baustelle' && einstieg && (
            <Einstieg stammdatenFehlen={stammdatenFehlen} hatKunden={stand.kunden > 0} hatAngebote={stand.angebote > 0} istAdmin={rolle === 'admin'} />
          )}
          {alleAus ? (
            <p className="rounded-karte border border-linie bg-white px-5 py-8 text-center text-grau shadow-karte">
              Du hast alle Kacheln dieser Ansicht ausgeblendet. Über „Anpassen“ holst du sie zurück.
            </p>
          ) : ansicht === 'baustelle' ? (
            <BaustelleAnsicht zeige={zeige} />
          ) : ansicht === 'buero' ? (
            <BueroAnsicht zeige={zeige} zeitraum={zeitraum} leer={leer} />
          ) : (
            <InhaberAnsicht zeige={zeige} zeitraum={zeitraum} vor={vor} leer={leer} />
          )}
        </>
      )}

      <AnpassenDialog offen={anpassen} onOffen={setAnpassen} ansicht={ansicht} rolle={rolle} aus={einstellungen.aus} onAus={(aus) => setze({ aus })} />
    </div>
  )
}
