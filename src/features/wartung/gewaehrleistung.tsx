import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { Badge, Karte, Laden, Leer, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { datum } from '#/lib/format'
import { gewaehrleistungAmpel, gewaehrleistungenAbfrage } from './abfragen'

const GRUNDLAGEN = { bgb: 'BGB', vob: 'VOB/B' } as const

/** Laufende und abgelaufene Gewährleistungsfristen aller abgenommenen Aufträge. */
export function GewaehrleistungReiter() {
  const { data, isPending } = useQuery(gewaehrleistungenAbfrage)
  const auftraege = data ?? []
  // Bald ablaufende zuerst, abgelaufene ans Ende.
  const sortiert = [...auftraege].sort((a, b) => {
    const sa = gewaehrleistungAmpel(a.gewaehrleistung_ende)
    const sb = gewaehrleistungAmpel(b.gewaehrleistung_ende)
    return sa.stufe - sb.stufe || (a.gewaehrleistung_ende ?? '').localeCompare(b.gewaehrleistung_ende ?? '')
  })

  return (
    <Karte>
      <p className="border-b border-linie px-4 py-3 text-grau">
        Die Frist beginnt mit der Abnahme: fünf Jahre nach BGB, vier Jahre nach VOB/B. Abnahme und Grundlage trägst du am Auftrag ein.
      </p>
      {isPending ? (
        <Laden />
      ) : sortiert.length === 0 ? (
        <Leer icon={ShieldCheck} titel="Noch keine Abnahmen" text="Sobald du an einem Auftrag das Abnahmedatum einträgst, läuft hier die Gewährleistungsfrist mit." />
      ) : (
        <>
          <div className="hidden md:block">
            <Tabelle>
              <thead>
                <tr>
                  <Th>Auftrag</Th>
                  <Th>Kunde</Th>
                  <Th>Abnahme</Th>
                  <Th>Grundlage</Th>
                  <Th>Ende</Th>
                  <Th>Rest</Th>
                </tr>
              </thead>
              <tbody>
                {sortiert.map((a) => {
                  const ampel = gewaehrleistungAmpel(a.gewaehrleistung_ende)
                  return (
                    <tr key={a.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: a.id }}>
                          <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                        </ZeilenLink>
                      </Td>
                      <Td>
                        {a.kunden && (
                          <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: a.kunden.id }} className="font-normal">
                            {a.kunden.anzeigename}
                          </ZeilenLink>
                        )}
                      </Td>
                      <Td className="zahl text-grau">{datum(a.abnahme_am)}</Td>
                      <Td className="text-grau">{GRUNDLAGEN[a.gewaehrleistung_grundlage]}</Td>
                      <Td className="zahl">{datum(a.gewaehrleistung_ende)}</Td>
                      <Td>
                        <Badge variante={ampel.variante}>{ampel.text}</Badge>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </Tabelle>
          </div>
          <ul className="divide-y divide-linie md:hidden">
            {sortiert.map((a) => {
              const ampel = gewaehrleistungAmpel(a.gewaehrleistung_ende)
              return (
                <li key={a.id} className="px-4 py-3">
                  <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: a.id }} className="block">
                    <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                  </ZeilenLink>
                  <p className="text-sm text-grau">
                    {a.kunden?.anzeigename} · Abnahme <span className="zahl">{datum(a.abnahme_am)}</span> · {GRUNDLAGEN[a.gewaehrleistung_grundlage]}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge variante={ampel.variante}>{ampel.text}</Badge>
                    <span className="zahl text-sm text-grau">bis {datum(a.gewaehrleistung_ende)}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Karte>
  )
}
