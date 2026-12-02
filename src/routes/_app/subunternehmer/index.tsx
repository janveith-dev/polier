import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { HardHat, Phone, Plus, Search } from 'lucide-react'
import { Badge, Karte, Laden, Leer, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { subunternehmerAbfrage } from '#/features/subunternehmer/abfragen'
import { NachweisAmpel } from '#/features/subunternehmer/ampel'
import { SubunternehmerDialog } from '#/features/subunternehmer/dialoge'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/subunternehmer/')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(subunternehmerAbfrage),
  component: SubunternehmerListe,
})

function SubunternehmerListe() {
  const { abo } = useKontext()
  const { data, isPending } = useQuery(subunternehmerAbfrage)
  const [suche, setSuche] = useState('')
  const [inaktive, setInaktive] = useState(false)
  const [neu, setNeu] = useState(false)

  const alle = data ?? []
  const anzahlInaktiv = alle.filter((s) => !s.aktiv).length
  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return alle.filter((s) => (inaktive || s.aktiv) && (!begriff || [s.name, s.gewerk].some((w) => w?.toLowerCase().includes(begriff))))
  }, [alle, suche, inaktive])

  return (
    <>
      <Seitenkopf
        titel="Subunternehmer"
        untertitel="Fremdfirmen mit ihren Nachweisen und Einsätzen."
        aktionen={
          abo.schreibbar && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neuer Subunternehmer
            </Knopf>
          )
        }
      />
      <Karte>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-linie p-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Name oder Gewerk …" className="pl-9" aria-label="Subunternehmer durchsuchen" />
          </div>
          <label className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" className="h-4 w-4 accent-signal" checked={inaktive} onChange={(e) => setInaktive(e.target.checked)} />
            Inaktive zeigen{anzahlInaktiv > 0 && <span className="zahl text-sm text-grau">({anzahlInaktiv})</span>}
          </label>
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={HardHat}
            titel={suche ? 'Kein Treffer' : 'Noch kein Subunternehmer'}
            text={
              suche
                ? `Zu „${suche}“ gibt es keinen Subunternehmer.`
                : 'Trag Fremdfirmen ein, mit denen du arbeitest. Polier hält ihre Nachweise im Blick, vor allem die Freistellung nach § 48b, und zeigt, was auf welchem Auftrag läuft.'
            }
            aktion={!suche && abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Ersten Subunternehmer anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Firma</Th>
                    <Th>Gewerk</Th>
                    <Th>Ansprechpartner</Th>
                    <Th>Nachweise</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((s) => (
                    <tr key={s.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/subunternehmer/$subId" params={{ subId: s.id }}>
                          {s.name}
                        </ZeilenLink>
                      </Td>
                      <Td className="text-grau">{s.gewerk ?? '–'}</Td>
                      <Td>
                        {s.ansprechpartner && <div>{s.ansprechpartner}</div>}
                        {s.telefon && (
                          <a href={`tel:${s.telefon}`} className="zahl text-sm text-grau hover:text-signal-hover">
                            {s.telefon}
                          </a>
                        )}
                        {!s.ansprechpartner && !s.telefon && <span className="text-grau-hell">–</span>}
                      </Td>
                      <Td>
                        <NachweisAmpel nachweise={s.subunternehmer_nachweise} />
                      </Td>
                      <Td>{s.aktiv ? <Badge variante="erfolg">Aktiv</Badge> : <Badge>Inaktiv</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((s) => (
                <li key={s.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <ZeilenLink to="/subunternehmer/$subId" params={{ subId: s.id }} className="break-words">
                        {s.name}
                      </ZeilenLink>
                      {s.gewerk && <p className="text-sm text-grau">{s.gewerk}</p>}
                    </div>
                    {!s.aktiv && <Badge>Inaktiv</Badge>}
                  </div>
                  {(s.ansprechpartner || s.telefon) && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-grau">
                      {s.ansprechpartner && <span>{s.ansprechpartner}</span>}
                      {s.telefon && (
                        <a href={`tel:${s.telefon}`} className="zahl inline-flex items-center gap-1 hover:text-signal-hover">
                          <Phone className="h-3.5 w-3.5" strokeWidth={1.7} />
                          {s.telefon}
                        </a>
                      )}
                    </p>
                  )}
                  <div className="mt-2">
                    <NachweisAmpel nachweise={s.subunternehmer_nachweise} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
      <SubunternehmerDialog offen={neu} onOffen={setNeu} />
    </>
  )
}
