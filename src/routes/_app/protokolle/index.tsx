import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ClipboardCheck, Plus, Search } from 'lucide-react'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { name } from '#/features/mitarbeiter/abfragen'
import { PROTOKOLL_STATUS, protokollStatus, protokolleAbfrage, type ProtokollZeile } from '#/features/protokolle/abfragen'
import { ProtokollDialog } from '#/features/protokolle/protokoll-dialog'
import { maengelLesen, offeneMaengel } from '#/features/protokolle/typen'
import { VorlagenReiter } from '#/features/protokolle/vorlagen'
import { datum } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'

type ProtokollReiter = 'offen' | 'abgeschlossen' | 'vorlagen'
const REITER: ProtokollReiter[] = ['offen', 'abgeschlossen', 'vorlagen']

export const Route = createFileRoute('/_app/protokolle/')({
  validateSearch: (s: Record<string, unknown>): { reiter?: ProtokollReiter } => ({
    reiter: REITER.includes(s.reiter as ProtokollReiter) ? (s.reiter as ProtokollReiter) : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(protokolleAbfrage),
  component: ProtokolleListe,
})

function ProtokolleListe() {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const suchparameter = Route.useSearch()
  const navigate = Route.useNavigate()
  // Vorlagen pflegt das Büro. Monteure landen mit dem Link auf der Liste.
  const reiter: ProtokollReiter = suchparameter.reiter === 'vorlagen' && !buero ? 'offen' : (suchparameter.reiter ?? 'offen')
  const { data: protokolle = [], isPending } = useQuery(protokolleAbfrage)
  const [suche, setSuche] = useState('')
  const [neu, setNeu] = useState(false)

  const zeilen = useMemo(() => protokolle.map((p) => ({ ...p, offen: p.mit_maengelliste ? offeneMaengel(maengelLesen(p.maengel)) : null })), [protokolle])
  const entwuerfe = zeilen.filter((p) => protokollStatus(p.status) === 'entwurf')
  const abgeschlossene = zeilen.filter((p) => protokollStatus(p.status) === 'abgeschlossen')
  const gefiltert = useMemo(() => {
    const liste = reiter === 'abgeschlossen' ? abgeschlossene : entwuerfe
    const begriff = suche.trim().toLowerCase()
    if (!begriff) return liste
    return liste.filter((p) => [p.titel, p.kunden?.anzeigename, p.auftraege?.nummer, p.auftraege?.titel].some((t) => t?.toLowerCase().includes(begriff)))
  }, [reiter, entwuerfe, abgeschlossene, suche])

  return (
    <>
      <Seitenkopf
        titel="Protokolle"
        untertitel="Prüfungen, Abnahmen und Übergaben: vor Ort ausfüllen, unterschreiben lassen, drucken."
        aktionen={
          abo.schreibbar && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neues Protokoll
            </Knopf>
          )
        }
      />
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert === 'offen' ? undefined : wert }, replace: true })}
        werte={[
          { wert: 'offen', label: 'Offen', anzahl: isPending ? undefined : entwuerfe.length },
          { wert: 'abgeschlossen', label: 'Abgeschlossen', anzahl: isPending ? undefined : abgeschlossene.length },
          ...(buero ? [{ wert: 'vorlagen' as const, label: 'Vorlagen' }] : []),
        ]}
      />

      {reiter === 'vorlagen' ? (
        <VorlagenReiter />
      ) : (
        <Karte>
          <div className="border-b border-linie p-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
              <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Titel, Kunde, Auftrag …" className="pl-9" aria-label="Protokolle durchsuchen" />
            </div>
          </div>
          {isPending ? (
            <Laden />
          ) : gefiltert.length === 0 ? (
            <Leer
              icon={ClipboardCheck}
              titel={suche ? 'Kein Treffer' : reiter === 'offen' ? 'Kein offenes Protokoll' : 'Noch nichts abgeschlossen'}
              text={
                suche
                  ? `Zu „${suche}“ gibt es hier kein Protokoll.`
                  : reiter === 'offen'
                    ? 'Leg ein Protokoll an, füll es auf der Baustelle aus und lass Monteur und Kunde unterschreiben.'
                    : 'Abgeschlossene Protokolle stehen hier. Ihre Mängelliste lässt sich weiter abhaken.'
              }
              aktion={!suche && reiter === 'offen' && abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Protokoll anlegen</Knopf>}
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Tabelle>
                  <thead>
                    <tr>
                      <Th>Protokoll</Th>
                      <Th>Kunde / Auftrag</Th>
                      <Th>Datum</Th>
                      <Th>Status</Th>
                      <Th rechts>Mängel offen</Th>
                      <Th>Erstellt von</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {gefiltert.map((p) => {
                      const status = PROTOKOLL_STATUS[protokollStatus(p.status)]
                      return (
                        <tr key={p.id} className="hover:bg-beton/60">
                          <Td className="max-w-sm">
                            <ZeilenLink to="/protokolle/$protokollId" params={{ protokollId: p.id }} className="break-words">
                              {p.titel}
                            </ZeilenLink>
                          </Td>
                          <Td>
                            <Bezug protokoll={p} />
                          </Td>
                          <Td className="zahl whitespace-nowrap text-grau">{datum(p.durchgefuehrt_am)}</Td>
                          <Td>
                            <Badge variante={status.variante}>{status.label}</Badge>
                          </Td>
                          <Td rechts>{p.offen === null ? <span className="text-grau-hell">–</span> : p.offen > 0 ? <Badge variante="hinweis">{p.offen}</Badge> : <span className="zahl text-grau">0</span>}</Td>
                          <Td className="whitespace-nowrap text-grau">{name(p.mitarbeiter)}</Td>
                        </tr>
                      )
                    })}
                  </tbody>
                </Tabelle>
              </div>
              <ul className="divide-y divide-linie md:hidden">
                {gefiltert.map((p) => {
                  const status = PROTOKOLL_STATUS[protokollStatus(p.status)]
                  return (
                    <li key={p.id} className="px-4 py-3">
                      <ZeilenLink to="/protokolle/$protokollId" params={{ protokollId: p.id }} className="block break-words">
                        {p.titel}
                      </ZeilenLink>
                      <div className="mt-0.5 text-sm">
                        <Bezug protokoll={p} />
                      </div>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                        <span className="zahl">{datum(p.durchgefuehrt_am)}</span>
                        <Badge variante={status.variante}>{status.label}</Badge>
                        {p.offen !== null && p.offen > 0 && (
                          <Badge variante="hinweis">
                            {p.offen} {p.offen === 1 ? 'Mangel' : 'Mängel'} offen
                          </Badge>
                        )}
                        {p.mitarbeiter && <span>von {name(p.mitarbeiter)}</span>}
                      </p>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Karte>
      )}

      <ProtokollDialog offen={neu} onOffen={setNeu} />
    </>
  )
}

/** Kunde und Auftrag als Links. */
function Bezug({ protokoll: p }: { protokoll: ProtokollZeile }) {
  if (!p.kunden && !p.auftraege) return <span className="text-grau-hell">–</span>
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {p.kunden && (
        <Link to="/kunden/$kundeId" params={{ kundeId: p.kunden.id }} className="font-semibold text-stahl hover:underline">
          {p.kunden.anzeigename}
        </Link>
      )}
      {p.auftraege && (
        <Link to="/auftraege/$auftragId" params={{ auftragId: p.auftraege.id }} className="text-grau hover:text-graphit hover:underline" title={p.auftraege.titel}>
          <span className="zahl">{p.auftraege.nummer}</span>
        </Link>
      )}
    </span>
  )
}
