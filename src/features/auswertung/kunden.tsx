import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Users } from 'lucide-react'
import { Karte, KartenKopf, Laden, Leer, Meldung, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { datum } from '#/lib/format'
import { betrag, euro } from '#/lib/geld'
import { kundenAuswertungAbfrage } from './abfragen'
import { AnsichtLeiste, Kennzahl } from './kennzahl'
import { KLUMPEN_AB, csvText, kundenAuswertung, type KundeMitAnteil } from './rechnen'

const anteilText = (anteil: number | null) => (anteil === null ? '–' : `${anteil.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`)

/**
 * Umsatz als Balken auf gemeinsamer Grundlinie, der größte Kunde über die volle
 * Breite. Bewusst ohne Schiene dahinter: Sie sähe aus wie „von 100 %“.
 */
function AnteilBalken({ anteil, groesster }: { anteil: number | null; groesster: number }) {
  return (
    <span className="block h-1.5" aria-hidden>
      {anteil !== null && (
        <span
          className="block h-full rounded-full bg-diagramm"
          style={{
            width: `${Math.max(2, Math.round((anteil / Math.max(groesster, 1)) * 100))}%`,
          }}
        />
      )}
    </span>
  )
}

/** Mit wem der Betrieb sein Geld verdient und wer noch schuldet. */
export function KundenAnsicht({ von, bis, zeitName, zeitWahl }: { von: string | null; bis: string | null; zeitName: string; zeitWahl: ReactNode }) {
  const { data, isPending, error } = useQuery(kundenAuswertungAbfrage(von, bis))
  if (isPending || error) {
    return (
      <>
        <AnsichtLeiste zeitWahl={zeitWahl} />
        {isPending ? <Laden /> : <Meldung variante="fehler">Die Auswertung je Kunde lässt sich gerade nicht laden.</Meldung>}
      </>
    )
  }

  const a = kundenAuswertung(data)
  const groesster = a.zeilen[0]?.anteil ?? 0
  const mitUmsatz = a.zeilen.filter((z) => z.umsatz_cents > 0).length

  function csv() {
    const kopf = ['Kundennummer', 'Kunde', 'Umsatz netto', 'Anteil %', 'Rechnungen', 'Neue Aufträge', 'Offen brutto', 'Letzte Rechnung']
    const reihen = a.zeilen.map((z: KundeMitAnteil) => [
      z.nummer,
      z.name,
      betrag(z.umsatz_cents),
      z.anteil === null ? '' : z.anteil.toLocaleString('de-DE'),
      z.rechnungen,
      z.auftraege,
      betrag(z.offen_cents),
      z.letzte_rechnung ? datum(z.letzte_rechnung) : '',
    ])
    dateiSpeichern(csvText(kopf, reihen), 'auswertung-kunden.csv', 'text/csv;charset=utf-8')
  }

  if (a.zeilen.length === 0) {
    return (
      <>
        <AnsichtLeiste zeitWahl={zeitWahl} />
        <Karte>
          <Leer
            icon={Users}
            titel="Kein Umsatz in diesem Zeitraum"
            text="Gezählt werden festgeschriebene Rechnungen nach Rechnungsdatum. Kunden mit offenen Rechnungen stehen immer in der Liste."
          />
        </Karte>
      </>
    )
  }

  return (
    <>
      <AnsichtLeiste zeitWahl={zeitWahl} onCsv={csv} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kennzahl label="Umsatz netto" wert={euro(a.umsatz)} zusatz={zeitName} />
        <Kennzahl label="Kunden mit Umsatz" wert={String(mitUmsatz)} zusatz={mitUmsatz > 0 ? `im Schnitt ${euro(Math.round(a.umsatz / mitUmsatz))}` : undefined} />
        <Kennzahl label="80 % vom Umsatz" wert={String(a.achtzig)} zusatz={a.achtzig === 1 ? 'Kunde bringt sie' : 'Kunden bringen sie'} />
        <Kennzahl label="Offen" wert={euro(a.offen)} zusatz="Stand heute, brutto" />
      </div>

      {a.klumpen && (
        <Meldung className="mb-5">
          <strong>{a.klumpen.name}</strong> bringt {anteilText(a.klumpen.anteil)} deines Umsatzes. Ab {KLUMPEN_AB} % bei einem einzelnen Kunden lohnt der Blick darauf, was
          passiert, wenn er wegfällt oder spät zahlt.
        </Meldung>
      )}

      <Karte>
        <KartenKopf titel="Kunden nach Umsatz" />
        <div className="hidden lg:block">
          <Tabelle>
            <thead>
              <tr>
                <Th>Kunde</Th>
                <Th rechts>Umsatz</Th>
                <Th className="w-56">Anteil</Th>
                <Th rechts>Rechnungen</Th>
                <Th rechts>Neue Aufträge</Th>
                <Th rechts>Offen</Th>
              </tr>
            </thead>
            <tbody>
              {a.zeilen.map((z) => (
                <tr key={z.kunde_id} className="hover:bg-beton/60">
                  <Td className="max-w-[300px]">
                    <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: z.kunde_id }} className="block truncate">
                      {z.name ?? 'Ohne Namen'}
                    </ZeilenLink>
                    <span className="block text-sm text-grau">
                      <span className="zahl">{z.nummer}</span>
                      {z.letzte_rechnung && ` · letzte Rechnung ${datum(z.letzte_rechnung)}`}
                    </span>
                  </Td>
                  <Td zahl>{euro(z.umsatz_cents)}</Td>
                  <Td>
                    <span className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <AnteilBalken anteil={z.anteil} groesster={groesster} />
                      </span>
                      <span className="zahl w-16 shrink-0 text-right text-sm">{anteilText(z.anteil)}</span>
                    </span>
                  </Td>
                  <Td zahl>{z.rechnungen}</Td>
                  <Td zahl>{z.auftraege}</Td>
                  <Td zahl className={z.offen_cents > 0 ? 'font-semibold' : 'text-grau-hell'}>
                    {z.offen_cents > 0 ? euro(z.offen_cents) : '–'}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabelle>
        </div>
        <ul className="divide-y divide-linie lg:hidden">
          {a.zeilen.map((z) => (
            <li key={z.kunde_id} className="px-4 py-3">
              <span className="flex items-baseline justify-between gap-3">
                <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: z.kunde_id }} className="min-w-0 break-words">
                  {z.name ?? 'Ohne Namen'}
                </ZeilenLink>
                <span className="zahl shrink-0">{euro(z.umsatz_cents)}</span>
              </span>
              <span className="mt-2 flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <AnteilBalken anteil={z.anteil} groesster={groesster} />
                </span>
                <span className="zahl w-16 shrink-0 text-right text-sm">{anteilText(z.anteil)}</span>
              </span>
              <span className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-grau">
                <span>
                  {z.rechnungen} {z.rechnungen === 1 ? 'Rechnung' : 'Rechnungen'}
                </span>
                {z.auftraege > 0 && (
                  <span>
                    {z.auftraege} {z.auftraege === 1 ? 'neuer Auftrag' : 'neue Aufträge'}
                  </span>
                )}
                {z.offen_cents > 0 && (
                  <span className="font-semibold text-graphit">
                    offen <span className="zahl">{euro(z.offen_cents)}</span>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-linie px-5 py-3 text-sm text-grau">
          Umsatz: festgeschriebene Rechnungen nach Rechnungsdatum, netto. Offen ist der Stand von heute, egal aus welchem Zeitraum die Rechnung stammt.
        </p>
      </Karte>
    </>
  )
}
