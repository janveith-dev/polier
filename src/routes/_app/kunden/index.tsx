import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search, Upload, Users } from 'lucide-react'
import { Karte, Laden, Leer, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { KundeDialog } from '#/features/kunden/kunde-dialog'
import { kundenAbfrage } from '#/features/kunden/abfragen'
import { istBuero, useKontext } from '#/lib/kontext'
import { anschrift } from '#/lib/format'

export const Route = createFileRoute('/_app/kunden/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(kundenAbfrage()),
  component: KundenListe,
})

function KundenListe() {
  const { mitarbeiter, abo } = useKontext()
  const navigate = useNavigate()
  const { data: kunden, isPending } = useQuery(kundenAbfrage())
  const [suche, setSuche] = useState('')
  const [neu, setNeu] = useState(false)
  const darfAnlegen = istBuero(mitarbeiter.rolle) && abo.schreibbar

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    if (!begriff) return kunden ?? []
    return (kunden ?? []).filter((k) =>
      [k.anzeigename, k.nummer, k.ort, k.plz, k.email, k.telefon, k.mobil, k.strasse].some((w) => w?.toLowerCase().includes(begriff)),
    )
  }, [kunden, suche])

  return (
    <>
      <Seitenkopf
        titel="Kunden"
        untertitel={kunden ? `${kunden.length} ${kunden.length === 1 ? 'Kunde' : 'Kunden'}` : undefined}
        aktionen={
          darfAnlegen && (
            <>
              <KnopfLink to="/kunden/import" variante="sekundaer" aria-label="Importieren" className="max-sm:w-10 max-sm:px-0">
                <Upload className="h-4 w-4" />
                <span className="max-sm:hidden">Importieren</span>
              </KnopfLink>
              <Knopf onClick={() => setNeu(true)}>
                <Plus className="h-4 w-4" />
                Neuer Kunde
              </Knopf>
            </>
          )
        }
      />
      <Karte>
        <div className="border-b border-linie p-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name, Ort, Telefon …" className="pl-9" aria-label="Kunden durchsuchen" />
          </div>
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={Users}
            titel={suche ? 'Kein Treffer' : 'Noch keine Kunden'}
            text={suche ? `Zu „${suche}“ gibt es keinen Kunden.` : 'Leg deinen ersten Kunden an. Anfragen, Angebote und Rechnungen hängen später daran.'}
            aktion={!suche && darfAnlegen && <Knopf onClick={() => setNeu(true)}>Ersten Kunden anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Nr.</Th>
                    <Th>Anschrift</Th>
                    <Th>Telefon</Th>
                    <Th>E-Mail</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((k) => (
                    <tr key={k.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: k.id }}>
                          {k.anzeigename}
                        </ZeilenLink>
                      </Td>
                      <Td className="zahl text-grau">{k.nummer}</Td>
                      <Td className="text-grau">{anschrift(k) || '–'}</Td>
                      <Td className="zahl text-grau">{k.mobil ?? k.telefon ?? '–'}</Td>
                      <Td className="text-grau">{k.email ?? '–'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((k) => (
                <li key={k.id}>
                  <Link to="/kunden/$kundeId" params={{ kundeId: k.id }} className="block px-4 py-3 active:bg-beton">
                    <span className="block font-semibold">{k.anzeigename}</span>
                    <span className="block text-sm text-grau">{[k.nummer, anschrift(k)].filter(Boolean).join(' · ')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
      <KundeDialog offen={neu} onOffen={setNeu} onGespeichert={(k) => void navigate({ to: '/kunden/$kundeId', params: { kundeId: k.id } })} />
    </>
  )
}
