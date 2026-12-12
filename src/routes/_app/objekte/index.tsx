import { useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Building2, Plus, Search } from 'lucide-react'
import { Karte, Laden, Leer, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { OBJEKT_TYPEN } from '#/features/kunden/abfragen'
import { objekteListeAbfrage } from '#/features/objekte/abfragen'
import { ObjektNeuDialog } from '#/features/objekte/objekt-neu-dialog'
import { istBuero, useKontext } from '#/lib/kontext'
import { anschrift } from '#/lib/format'

export const Route = createFileRoute('/_app/objekte/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(objekteListeAbfrage),
  component: ObjekteListe,
})

const typText = (typ: string | null) => (typ ? (OBJEKT_TYPEN[typ as keyof typeof OBJEKT_TYPEN] ?? typ) : null)

function ObjekteListe() {
  const { mitarbeiter, abo } = useKontext()
  const navigate = useNavigate()
  const { data, isPending } = useQuery(objekteListeAbfrage)
  const [suche, setSuche] = useState('')
  const [neu, setNeu] = useState(false)
  const darfAnlegen = istBuero(mitarbeiter.rolle) && abo.schreibbar

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    const alle = data ?? []
    if (!begriff) return alle
    return alle.filter((o) => [o.bezeichnung, o.strasse, o.plz, o.ort, o.kunden?.anzeigename].some((w) => w?.toLowerCase().includes(begriff)))
  }, [data, suche])

  return (
    <>
      <Seitenkopf
        titel="Objekte"
        untertitel={data ? `${data.length} ${data.length === 1 ? 'Objekt' : 'Objekte'}` : 'Einsatzorte deiner Kunden.'}
        aktionen={
          darfAnlegen && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neues Objekt
            </Knopf>
          )
        }
      />
      <ObjektNeuDialog offen={neu} onOffen={setNeu} onAngelegt={(o) => void navigate({ to: '/objekte/$objektId', params: { objektId: o.id } })} />
      <Karte>
        <div className="border-b border-linie p-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Bezeichnung, Anschrift, Kunde …" className="pl-9" aria-label="Objekte durchsuchen" />
          </div>
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={Building2}
            titel={suche ? 'Kein Treffer' : 'Noch keine Objekte'}
            text={suche ? `Zu „${suche}“ gibt es kein Objekt.` : 'Ein Objekt ist ein Einsatzort eines Kunden: Wohnhaus, Praxis, Halle. Aufträge, Anlagen und Protokolle hängen dann am Einsatzort.'}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Objekt</Th>
                    <Th>Kunde</Th>
                    <Th>Anschrift</Th>
                    <Th>Typ</Th>
                    <Th rechts>Baujahr</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((o) => (
                    <tr key={o.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/objekte/$objektId" params={{ objektId: o.id }}>
                          {o.bezeichnung}
                        </ZeilenLink>
                      </Td>
                      <Td>
                        {o.kunden && (
                          <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: o.kunden.id }} className="font-normal">
                            {o.kunden.anzeigename}
                          </ZeilenLink>
                        )}
                      </Td>
                      <Td className="text-grau">{anschrift(o) || '–'}</Td>
                      <Td className="text-grau">{typText(o.objekttyp) ?? '–'}</Td>
                      <Td zahl className="text-grau">
                        {o.baujahr ?? '–'}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((o) => (
                <li key={o.id} className="px-4 py-3">
                  <ZeilenLink to="/objekte/$objektId" params={{ objektId: o.id }} className="break-words">
                    {o.bezeichnung}
                  </ZeilenLink>
                  <p className="text-sm text-grau">{o.kunden?.anzeigename}</p>
                  <p className="text-sm text-grau">{anschrift(o) || 'Ohne Anschrift'}</p>
                  {(o.objekttyp || o.baujahr) && (
                    <p className="mt-0.5 text-sm text-grau">
                      {typText(o.objekttyp)}
                      {o.objekttyp && o.baujahr ? ' · ' : ''}
                      {o.baujahr && <>Baujahr <span className="zahl">{o.baujahr}</span></>}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
    </>
  )
}
