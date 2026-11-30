import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { HardHat, Plus, Search } from 'lucide-react'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Auswahl, Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { AuftragDialog } from '#/features/auftraege/auftrag-dialog'
import { auftraegeAbfrage, einsatzort, type AuftragStatus } from '#/features/auftraege/abfragen'
import { istBuero, useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'
import { AUFTRAG_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/auftraege/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(auftraegeAbfrage),
  component: AuftraegeListe,
})

type Filter = 'aktiv' | 'abgeschlossen' | 'abgerechnet' | 'alle'

const FILTER: Record<Filter, { label: string; status: AuftragStatus[] | null }> = {
  aktiv: { label: 'Aktiv', status: ['geplant', 'in_arbeit'] },
  abgeschlossen: { label: 'Abgeschlossen', status: ['abgeschlossen'] },
  abgerechnet: { label: 'Abgerechnet', status: ['abgerechnet'] },
  alle: { label: 'Alle', status: null },
}

function zeitraum(a: { start_geplant: string | null; ende_geplant: string | null }): string {
  if (a.start_geplant && a.ende_geplant) return a.start_geplant === a.ende_geplant ? datum(a.start_geplant) : `${datum(a.start_geplant)} – ${datum(a.ende_geplant)}`
  if (a.start_geplant) return `ab ${datum(a.start_geplant)}`
  if (a.ende_geplant) return `bis ${datum(a.ende_geplant)}`
  return '–'
}

function AuftraegeListe() {
  const { mitarbeiter, abo } = useKontext()
  const navigate = useNavigate()
  const { data: auftraege, isPending } = useQuery(auftraegeAbfrage)
  const [filter, setFilter] = useState<Filter>('aktiv')
  const [suche, setSuche] = useState('')
  const [neu, setNeu] = useState(false)
  const darfAnlegen = istBuero(mitarbeiter.rolle) && abo.schreibbar

  const anzahl = (f: Filter) => (auftraege ?? []).filter((a) => FILTER[f].status === null || FILTER[f].status.includes(a.status)).length

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    const status = FILTER[filter].status
    return (auftraege ?? []).filter((a) => {
      if (status && !status.includes(a.status)) return false
      if (!begriff) return true
      const ort = einsatzort(a)
      return [a.nummer, a.titel, a.kunden?.anzeigename, ort.text, ort.bezeichnung].some((w) => w?.toLowerCase().includes(begriff))
    })
  }, [auftraege, filter, suche])

  return (
    <>
      <Seitenkopf
        titel="Aufträge"
        untertitel={auftraege ? `${anzahl('aktiv')} aktiv, ${auftraege.length} insgesamt` : undefined}
        aktionen={
          darfAnlegen && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neuer Auftrag
            </Knopf>
          )
        }
      />
      <Karte>
        <div className="flex flex-col gap-3 border-b border-linie p-3 md:flex-row md:items-center md:justify-between">
          {/* Vier Reiter mit Zahlen passen nicht auf ein Handy: dort eine Auswahl. */}
          <Reiter
            className="hidden sm:flex"
            aktiv={filter}
            onWechsel={setFilter}
            werte={(Object.keys(FILTER) as Filter[]).map((f) => ({ wert: f, label: FILTER[f].label, anzahl: auftraege ? anzahl(f) : undefined }))}
          />
          <Auswahl className="sm:hidden" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Nach Status filtern">
            {(Object.keys(FILTER) as Filter[]).map((f) => (
              <option key={f} value={f}>
                {FILTER[f].label}
                {auftraege ? ` (${anzahl(f)})` : ''}
              </option>
            ))}
          </Auswahl>
          <div className="relative md:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Nummer, Titel, Kunde, Ort …" className="pl-9" aria-label="Aufträge durchsuchen" />
          </div>
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={HardHat}
            titel={suche ? 'Kein Treffer' : (auftraege ?? []).length === 0 ? 'Noch keine Aufträge' : `Nichts unter „${FILTER[filter].label}“`}
            text={
              suche
                ? `Zu „${suche}“ gibt es hier keinen Auftrag.`
                : (auftraege ?? []).length === 0
                  ? 'Ein Auftrag entsteht, sobald ein Kunde dein Angebot annimmt. Für Arbeiten ohne Angebot legst du ihn von Hand an.'
                  : 'Schau in einem anderen Reiter nach.'
            }
            aktion={!suche && (auftraege ?? []).length === 0 && darfAnlegen && <Knopf onClick={() => setNeu(true)}>Auftrag anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Nr.</Th>
                    <Th>Titel</Th>
                    <Th>Kunde</Th>
                    <Th>Einsatzort</Th>
                    <Th>Zeitraum</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((a) => (
                    <tr key={a.id} className="hover:bg-beton/60">
                      <Td className="zahl whitespace-nowrap text-grau">{a.nummer}</Td>
                      <Td>
                        <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: a.id }}>
                          {a.titel}
                        </ZeilenLink>
                      </Td>
                      <Td>{a.kunden?.anzeigename ?? '–'}</Td>
                      <Td className="text-grau">{einsatzort(a).text || '–'}</Td>
                      <Td className="zahl whitespace-nowrap text-grau">{zeitraum(a)}</Td>
                      <Td>
                        <Badge variante={AUFTRAG_STATUS[a.status].variante}>{AUFTRAG_STATUS[a.status].label}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((a) => (
                <li key={a.id}>
                  <Link to="/auftraege/$auftragId" params={{ auftragId: a.id }} className="block px-4 py-3 active:bg-beton">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 font-semibold">{a.titel}</span>
                      <Badge variante={AUFTRAG_STATUS[a.status].variante} className="shrink-0">
                        {AUFTRAG_STATUS[a.status].label}
                      </Badge>
                    </span>
                    <span className="block text-sm text-grau">
                      <span className="zahl">{a.nummer}</span> · {a.kunden?.anzeigename}
                    </span>
                    <span className="block text-sm text-grau">{[einsatzort(a).text, zeitraum(a) === '–' ? null : zeitraum(a)].filter(Boolean).join(' · ')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
      <AuftragDialog offen={neu} onOffen={setNeu} onGespeichert={(id) => void navigate({ to: '/auftraege/$auftragId', params: { auftragId: id } })} />
    </>
  )
}
