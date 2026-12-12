import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, startOfDay } from 'date-fns'
import { de } from 'date-fns/locale'
import { CalendarCheck, CalendarRange, ClipboardCheck, Clock, HardHat, ListChecks, MapPin, Route as RouteIcon, Ruler, Wrench, type LucideIcon } from 'lucide-react'
import type { LinkProps } from '@tanstack/react-router'
import { Badge, Leer } from '#/components/ui/bausteine'
import { knopfKlassen } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { datum, isoDatum, wochenstart } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { TERMIN_ARTEN, istAbwesenheit } from '#/lib/status'
import { einsatzort, kartenLink, kundeVon, meineTermineAbfrage, type MeinTermin } from '#/features/planung/abfragen'
import { beruehrtTag, zeitAmTag } from '#/features/planung/woche'
import { Stempeluhr } from '#/features/zeiten/stempeluhr'
import { meineAufgabenAbfrage } from './abfragen'
import type { KachelSchluessel } from './einstellungen'
import { KachelKarte, Weiter } from './kacheln'

// Baustelle: was heute und diese Woche für mich ansteht. Alles hier liest nur,
// was auch ein Monteur lesen darf (Termine, Aufträge, eigene Zeiten).

/** Termine ab heute bis Ende nächster Woche: dieselbe Abfrage wie „Meine Woche“, also geteilt im Cache. */
export function useMeineTermine() {
  const { mitarbeiter } = useKontext()
  const heute = useMemo(() => startOfDay(new Date()), [])
  const montag = wochenstart(heute)
  const bis = addDays(montag, 14)
  const abfrage = useQuery(meineTermineAbfrage(mitarbeiter.id, heute, bis))
  return { heute, montag, bis, ...abfrage }
}

function TerminZeile({ termin, tag }: { termin: MeinTermin; tag: Date }) {
  const kunde = kundeVon(termin)
  const ort = einsatzort(termin)
  return (
    <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
      <span className="zahl w-28 shrink-0 text-sm text-grau">{zeitAmTag(termin, tag)}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {termin.auftraege ? (
            <Link to="/auftraege/$auftragId" params={{ auftragId: termin.auftraege.id }} className="font-semibold hover:text-signal-hover">
              {termin.titel}
            </Link>
          ) : (
            <span className="font-semibold">{termin.titel}</span>
          )}
          {termin.art !== 'einsatz' && termin.titel.trim() !== TERMIN_ARTEN[termin.art] && <Badge variante={istAbwesenheit(termin.art) ? 'neutral' : 'stahl'}>{TERMIN_ARTEN[termin.art]}</Badge>}
        </span>
        <span className="block text-sm text-grau">
          {kunde?.anzeigename}
          {ort && (
            <>
              {kunde && ' · '}
              <a href={kartenLink(ort)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline decoration-linie-stark underline-offset-2 hover:text-graphit">
                <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                {ort}
              </a>
            </>
          )}
        </span>
      </span>
    </div>
  )
}

function HeuteKachel() {
  const { heute, data, isPending, error } = useMeineTermine()
  const termine = (data ?? []).filter((t) => beruehrtTag(t, heute))
  return (
    <KachelKarte titel="Heute" aktion={<Weiter zu={{ to: '/planung' }}>Plantafel</Weiter>} laedt={isPending} fehler={!!error}>
      {termine.length === 0 ? (
        <Leer icon={CalendarCheck} titel="Heute ist nichts geplant" text="Was dir zugeteilt wird, steht hier und auf der Plantafel." />
      ) : (
        <ul className="divide-y divide-linie">
          {termine.map((t) => (
            <li key={t.id} className="px-5 py-3">
              <TerminZeile termin={t} tag={heute} />
            </li>
          ))}
        </ul>
      )}
    </KachelKarte>
  )
}

function WocheKachel() {
  const { heute, montag, bis, data, isPending, error } = useMeineTermine()
  const tage = useMemo(() => {
    const ende = addDays(montag, 7)
    const liste: { tag: Date; termine: MeinTermin[] }[] = []
    for (let tag = addDays(heute, 1); tag < ende; tag = addDays(tag, 1)) {
      const amTag = (data ?? []).filter((t) => beruehrtTag(t, tag))
      if (amTag.length > 0) liste.push({ tag, termine: amTag })
    }
    return liste
  }, [data, heute, montag])
  // Steht diese Woche nichts mehr an, hilft der nächste Termin danach.
  const naechster = useMemo(() => {
    const ab = addDays(montag, 7)
    for (let tag = ab; tag < bis; tag = addDays(tag, 1)) {
      const amTag = (data ?? []).find((t) => beruehrtTag(t, tag) && !istAbwesenheit(t.art))
      if (amTag) return { tag, termin: amTag }
    }
    return null
  }, [data, montag, bis])

  return (
    <KachelKarte titel="Diese Woche" laedt={isPending} fehler={!!error}>
      {tage.length === 0 ? (
        <p className="px-5 py-6 text-grau">
          Bis Sonntag steht nichts mehr an.
          {naechster && (
            <>
              {' '}
              Der nächste Termin ist am {format(naechster.tag, 'EEEE, d. MMMM', { locale: de })}: {naechster.termin.titel}.
            </>
          )}
        </p>
      ) : (
        <ul className="divide-y divide-linie">
          {tage.map(({ tag, termine }) => (
            <li key={isoDatum(tag)} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:gap-5">
              <div className="w-32 shrink-0">
                <div className="font-semibold">{format(tag, 'EEEE', { locale: de })}</div>
                <div className="zahl text-sm text-grau">{format(tag, 'dd.MM.')}</div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                {termine.map((t) => (
                  <TerminZeile key={t.id} termin={t} tag={tag} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </KachelKarte>
  )
}

function MeineAuftraegeKachel() {
  const { data, isPending, error, heute } = useMeineTermine()
  // Aufträge aus meinen Einsätzen, mit dem nächsten Termin dazu.
  const auftraege = useMemo(() => {
    const karte = new Map<string, { id: string; nummer: string | null; titel: string; kunde: string | null; naechster: string }>()
    for (const t of data ?? []) {
      if (!t.auftraege || istAbwesenheit(t.art) || new Date(t.ende) < heute) continue
      if (!karte.has(t.auftraege.id)) karte.set(t.auftraege.id, { ...t.auftraege, kunde: t.auftraege.kunden?.anzeigename ?? null, naechster: t.beginn })
    }
    return [...karte.values()]
  }, [data, heute])
  return (
    <KachelKarte titel="Meine Aufträge" aktion={<Weiter zu={{ to: '/auftraege' }}>Alle Aufträge</Weiter>} laedt={isPending} fehler={!!error}>
      {auftraege.length === 0 ? (
        <Leer icon={HardHat} titel="Kein Auftrag zugeteilt" text="Aufträge aus deinen Einsätzen der nächsten zwei Wochen erscheinen hier." />
      ) : (
        <ul className="divide-y divide-linie">
          {auftraege.map((a) => (
            <li key={a.id}>
              <Link to="/auftraege/$auftragId" params={{ auftragId: a.id }} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                  </span>
                  <span className="block truncate text-sm text-grau">{a.kunde}</span>
                </span>
                <span className="shrink-0 text-sm text-grau">ab {datum(a.naechster)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </KachelKarte>
  )
}

function AufgabenKachel() {
  const { mitarbeiter } = useKontext()
  const { data, isPending, error } = useQuery(meineAufgabenAbfrage(mitarbeiter.id))
  const heute = isoDatum(new Date())
  return (
    <KachelKarte titel="Meine Aufgaben" aktion={<Weiter zu={{ to: '/aufgaben' }}>Alle</Weiter>} laedt={isPending} fehler={!!error}>
      {(data ?? []).length === 0 ? (
        <Leer icon={ListChecks} titel="Keine offene Aufgabe" text="Aufgaben, die dir zugewiesen sind, stehen hier." />
      ) : (
        <ul className="divide-y divide-linie">
          {(data ?? []).map((a) => (
            <li key={a.id}>
              <Link
                {...(a.angebot_id ? { to: '/angebote/$angebotId', params: { angebotId: a.angebot_id } } : { to: '/aufgaben' })}
                className="block px-5 py-3 hover:bg-beton/60"
              >
                <span className="block truncate font-semibold">{a.titel}</span>
                <span className={cn('block truncate text-sm', a.faellig_am < heute ? 'font-semibold text-fehler' : 'text-grau')}>
                  {[a.kunden?.anzeigename, `fällig ${datum(a.faellig_am)}`].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </KachelKarte>
  )
}

const ZUGRIFFE: { zu: LinkProps['to']; label: string; icon: LucideIcon }[] = [
  { zu: '/zeiterfassung', label: 'Zeiten', icon: Clock },
  { zu: '/aufmass', label: 'Aufmaß', icon: Ruler },
  { zu: '/protokolle', label: 'Protokolle', icon: ClipboardCheck },
  { zu: '/tagesrouten', label: 'Tagesroute', icon: RouteIcon },
  { zu: '/planung', label: 'Plantafel', icon: CalendarRange },
  { zu: '/wartung', label: 'Wartung', icon: Wrench },
]

function SchnellzugriffKachel() {
  return (
    <KachelKarte titel="Schnellzugriffe">
      <div className="grid grid-cols-2 gap-2 p-4">
        {ZUGRIFFE.map((z) => (
          <Link key={z.label} to={z.zu} className={knopfKlassen('sekundaer', 'normal', 'justify-start')}>
            <z.icon className="h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
            {z.label}
          </Link>
        ))}
      </div>
    </KachelKarte>
  )
}

/** Die Stempeluhr bekommt den Auftrag des ersten Einsatzes heute vorgeschlagen. */
function UhrKachel() {
  const { heute, data } = useMeineTermine()
  const vorschlag = (data ?? []).find((t) => t.auftraege && beruehrtTag(t, heute) && !istAbwesenheit(t.art))?.auftraege?.id
  return <Stempeluhr auftragId={vorschlag} />
}

export function BaustelleAnsicht({ zeige }: { zeige: (k: KachelSchluessel) => boolean }) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
        {zeige('heute') && <HeuteKachel />}
        {zeige('woche') && <WocheKachel />}
        {zeige('meine_auftraege') && <MeineAuftraegeKachel />}
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        {zeige('uhr') && <UhrKachel />}
        {zeige('aufgaben') && <AufgabenKachel />}
        {zeige('schnellzugriff_baustelle') && <SchnellzugriffKachel />}
      </div>
    </div>
  )
}
