import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Clock } from 'lucide-react'
import { Avatar, Karte, KartenKopf, Laden, Leer, Meldung, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { KnopfLink } from '#/components/ui/knopf'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { initialen } from '#/lib/format'
import { stundenAuswertungAbfrage } from './abfragen'
import { AnsichtLeiste, Kennzahl } from './kennzahl'
import { csvText, stundenKennzahl, stundenSumme, stundenZahl } from './rechnen'

const tage = (anzahl: number) => (anzahl === 0 ? '–' : String(anzahl))

/** Anteil der Zeit auf Aufträgen: ein Wert gegen 100 %. */
function AnteilMesser({ anteil }: { anteil: number | null }) {
  if (anteil === null) return <span className="text-grau-hell">–</span>
  return (
    <span className="flex items-center gap-3">
      <span className="block h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-linie" aria-hidden>
        <span className="block h-full rounded-full bg-diagramm" style={{ width: `${Math.max(2, anteil)}%` }} />
      </span>
      <span className="zahl w-12 shrink-0 text-right text-sm">{anteil} %</span>
    </span>
  )
}

/** Wer wie viel gebucht hat, wie viel davon auf Aufträgen, und was noch auf Freigabe wartet. */
export function StundenAnsicht({ von, bis, zeitName, zeitWahl }: { von: string | null; bis: string | null; zeitName: string; zeitWahl: ReactNode }) {
  const { data, isPending, error } = useQuery(stundenAuswertungAbfrage(von, bis))
  if (isPending || error) {
    return (
      <>
        <AnsichtLeiste zeitWahl={zeitWahl} />
        {isPending ? <Laden /> : <Meldung variante="fehler">Die Stunden lassen sich gerade nicht laden.</Meldung>}
      </>
    )
  }

  const zeilen = data.map((z) => ({ ...z, k: stundenKennzahl(z) }))
  const s = stundenSumme(data)

  function csv() {
    const kopf = ['Mitarbeiter', 'Stunden', 'davon auf Aufträgen', 'Anteil auf Aufträgen %', 'noch nicht freigegeben', 'Tage mit Buchung', 'Urlaubstage', 'Krankheitstage']
    const reihen = zeilen.map((z) => [
      `${z.vorname} ${z.nachname}`.trim(),
      stundenZahl(z.minuten),
      stundenZahl(z.minuten_auftrag),
      z.k.anteilAuftrag,
      stundenZahl(z.k.offen),
      z.arbeitstage,
      z.urlaubstage,
      z.krankheitstage,
    ])
    dateiSpeichern(csvText(kopf, reihen), 'auswertung-stunden.csv', 'text/csv;charset=utf-8')
  }

  if (s.minuten === 0 && s.urlaubstage === 0 && s.krankheitstage === 0) {
    return (
      <>
        <AnsichtLeiste zeitWahl={zeitWahl} />
        <Karte>
          <Leer
            icon={Clock}
            titel="Keine Stunden in diesem Zeitraum"
            text="Gezählt wird, was in der Zeiterfassung gebucht und abgeschlossen ist. Laufende Stempelungen kommen dazu, sobald sie gestoppt sind."
          />
        </Karte>
      </>
    )
  }

  return (
    <>
      <AnsichtLeiste zeitWahl={zeitWahl} onCsv={csv} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kennzahl label="Stunden" wert={stundenZahl(s.minuten)} zusatz={zeitName} />
        <Kennzahl label="Auf Aufträgen" wert={s.anteilAuftrag === null ? '–' : `${s.anteilAuftrag} %`} zusatz={`${stundenZahl(s.minuten_auftrag)} Stunden`} />
        <Kennzahl label="Wartet auf Freigabe" wert={stundenZahl(s.offen)} zusatz="Stunden" />
        <Kennzahl label="Urlaub · Krank" wert={`${s.urlaubstage} · ${s.krankheitstage}`} zusatz="Tage, Montag bis Freitag" />
      </div>

      <Karte>
        <KartenKopf
          titel="Stunden je Mitarbeiter"
          aktion={
            s.offen > 0 && (
              <KnopfLink to="/zeiterfassung" variante="sekundaer" groesse="klein">
                Zur Freigabe
              </KnopfLink>
            )
          }
        />
        <div className="hidden lg:block">
          <Tabelle>
            <thead>
              <tr>
                <Th>Mitarbeiter</Th>
                <Th rechts>Stunden</Th>
                <Th className="w-52">Auf Aufträgen</Th>
                <Th rechts>Je Tag</Th>
                <Th rechts>Wartet auf Freigabe</Th>
                <Th rechts>Urlaub</Th>
                <Th rechts>Krank</Th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z) => (
                <tr key={z.mitarbeiter_id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <Avatar kuerzel={initialen(z.vorname, z.nachname)} className="h-7 w-7 text-[11px]" />
                      <span className="font-semibold">
                        {z.vorname} {z.nachname}
                        {!z.aktiv && <span className="ml-2 text-sm font-normal text-grau-hell">nicht mehr aktiv</span>}
                      </span>
                    </span>
                  </Td>
                  <Td zahl>{stundenZahl(z.minuten)}</Td>
                  <Td>
                    <AnteilMesser anteil={z.k.anteilAuftrag} />
                  </Td>
                  <Td zahl>{z.k.jeTag === null ? '–' : stundenZahl(z.k.jeTag)}</Td>
                  <Td zahl className={z.k.offen > 0 ? 'font-semibold' : 'text-grau-hell'}>
                    {z.k.offen > 0 ? stundenZahl(z.k.offen) : '–'}
                  </Td>
                  <Td zahl>{tage(z.urlaubstage)}</Td>
                  <Td zahl>{tage(z.krankheitstage)}</Td>
                </tr>
              ))}
              {zeilen.length > 1 && (
                <tr className="bg-beton/60 font-semibold">
                  <Td className="border-b-0">Alle</Td>
                  <Td zahl className="border-b-0">
                    {stundenZahl(s.minuten)}
                  </Td>
                  <Td className="border-b-0">
                    <AnteilMesser anteil={s.anteilAuftrag} />
                  </Td>
                  <Td zahl className="border-b-0">
                    {s.jeTag === null ? '–' : stundenZahl(s.jeTag)}
                  </Td>
                  <Td zahl className="border-b-0">
                    {s.offen > 0 ? stundenZahl(s.offen) : '–'}
                  </Td>
                  <Td zahl className="border-b-0">
                    {tage(s.urlaubstage)}
                  </Td>
                  <Td zahl className="border-b-0">
                    {tage(s.krankheitstage)}
                  </Td>
                </tr>
              )}
            </tbody>
          </Tabelle>
        </div>
        <ul className="divide-y divide-linie lg:hidden">
          {zeilen.map((z) => (
            <li key={z.mitarbeiter_id} className="px-4 py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-semibold">
                  {z.vorname} {z.nachname}
                </span>
                <span className="shrink-0">
                  <span className="zahl">{stundenZahl(z.minuten)}</span> <span className="text-sm text-grau">Std</span>
                </span>
              </span>
              <span className="mt-2 block">
                <span className="mb-1 block text-sm text-grau">Auf Aufträgen</span>
                <AnteilMesser anteil={z.k.anteilAuftrag} />
              </span>
              <span className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-grau">
                {z.k.jeTag !== null && (
                  <span>
                    <span className="zahl">{stundenZahl(z.k.jeTag)}</span> Std je Tag
                  </span>
                )}
                {z.k.offen > 0 && (
                  <span className="font-semibold text-graphit">
                    <span className="zahl">{stundenZahl(z.k.offen)}</span> Std warten auf Freigabe
                  </span>
                )}
                {z.urlaubstage > 0 && (
                  <span>
                    {z.urlaubstage} {z.urlaubstage === 1 ? 'Tag' : 'Tage'} Urlaub
                  </span>
                )}
                {z.krankheitstage > 0 && (
                  <span>
                    {z.krankheitstage} {z.krankheitstage === 1 ? 'Tag' : 'Tage'} krank
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-linie px-5 py-3 text-sm text-grau">
          Stunden abzüglich Pausen. „Je Tag“ teilt durch die Tage, an denen gebucht wurde. Urlaub und Krankheit kommen aus der Plantafel und zählen Montag bis Freitag; Feiertage
          erkennt Polier nicht.
        </p>
      </Karte>
    </>
  )
}
