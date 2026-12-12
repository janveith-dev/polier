import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { Karte, KartenKopf, Laden, Meldung, Reiter, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Auswahl } from '#/components/ui/eingabe'
import { MonatsSaeulen } from '#/components/ui/monats-saeulen'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { betrag, euro } from '#/lib/geld'
import { monateAbfrage } from './abfragen'
import { AnsichtLeiste } from './kennzahl'
import { MESSGROESSEN, VERLAUF_ZEITRAEUME, csvText, stundenZahl, verlaufSumme, verlaufZeitraum, type Messgroesse, type MonatZeile, type VerlaufWahl } from './rechnen'

const GROESSEN = Object.keys(MESSGROESSEN) as Messgroesse[]
const monatsname = (iso: string) => format(parseISO(iso), 'MMMM yyyy', { locale: de })
const ganzeEuro = (wert: number) =>
  `${Math.round(wert)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`

/** Wie sich Umsatz, Aufträge, Geld und Stunden über die Monate entwickeln. */
export function VerlaufAnsicht() {
  const [wahl, setWahl] = useState<VerlaufWahl>('zwoelf')
  const [groesse, setGroesse] = useState<Messgroesse>('umsatz')
  const { von, bis } = useMemo(() => verlaufZeitraum(wahl), [wahl])
  const { data, isPending, error } = useQuery(monateAbfrage(von, bis))
  const zeilen: MonatZeile[] = data ?? []
  const m = MESSGROESSEN[groesse]
  const summe = verlaufSumme(zeilen, m.feld)
  const stunden = m.einheit === 'stunden'
  const wertText = (roh: number) => (stunden ? `${stundenZahl(roh)} Std` : euro(roh))

  function csv() {
    const kopf = ['Monat', 'Umsatz netto', 'Auftragseingang netto', 'Zahlungseingang', 'Eingangsrechnungen netto', 'Stunden']
    const reihen = zeilen.map((z) => [
      monatsname(z.monat),
      betrag(z.umsatz_cents),
      betrag(z.auftragseingang_cents),
      betrag(z.zahlungseingang_cents),
      betrag(z.kosten_cents),
      stundenZahl(z.arbeitsminuten),
    ])
    dateiSpeichern(csvText(kopf, reihen), `verlauf-${von}-bis-${bis}.csv`, 'text/csv;charset=utf-8')
  }

  const gesamt = (feld: keyof Omit<MonatZeile, 'monat'>) => zeilen.reduce((s, z) => s + z[feld], 0)

  return (
    <>
      <AnsichtLeiste
        zeitWahl={
          <Auswahl className="h-10 w-auto" value={wahl} onChange={(e) => setWahl(e.target.value as VerlaufWahl)} aria-label="Zeitraum">
            {(Object.keys(VERLAUF_ZEITRAEUME) as VerlaufWahl[]).map((w) => (
              <option key={w} value={w}>
                {VERLAUF_ZEITRAEUME[w]}
              </option>
            ))}
          </Auswahl>
        }
        onCsv={zeilen.length > 0 ? csv : undefined}
      />

      {isPending ? (
        <Laden />
      ) : error ? (
        <Meldung variante="fehler">Der Verlauf lässt sich gerade nicht laden.</Meldung>
      ) : (
        <>
          <Karte className="mb-5">
            <div className="border-b border-linie px-3 py-2.5 sm:px-5">
              <Reiter
                aktiv={groesse}
                onWechsel={setGroesse}
                werte={GROESSEN.map((g) => ({
                  wert: g,
                  label: MESSGROESSEN[g].label,
                }))}
              />
            </div>
            <div className="p-5">
              <div className="mb-5 flex flex-wrap items-end gap-x-8 gap-y-3">
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">{m.label} im Zeitraum</p>
                  <p className="zahl mt-0.5 text-[26px] font-medium leading-tight">{wertText(summe.summe)}</p>
                </div>
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">Im Schnitt je Monat</p>
                  <p className="zahl mt-0.5 text-lg leading-tight">{wertText(summe.schnitt)}</p>
                </div>
                {summe.spitze && (
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">Stärkster Monat</p>
                    <p className="mt-0.5 text-lg leading-tight">
                      {monatsname(summe.spitze.monat)} · <span className="zahl">{wertText(summe.spitze.wert)}</span>
                    </p>
                  </div>
                )}
              </div>
              <MonatsSaeulen
                was={stunden ? 'Stunden' : `${m.label} in Euro`}
                tabelle="keine"
                leerMaximum={stunden ? 40 : 4000}
                daten={zeilen.map((z) => ({
                  monat: z.monat,
                  wert: stunden ? z[m.feld] / 60 : z[m.feld] / 100,
                }))}
                text={(wert) => (stunden ? `${wert.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Std` : euro(Math.round(wert * 100)))}
                kurz={(wert) => (stunden ? `${Math.round(wert)} Std` : ganzeEuro(wert))}
              />
              <p className="mt-4 text-sm text-grau">{m.erklaerung}</p>
            </div>
          </Karte>

          <Karte>
            <KartenKopf titel="Alle Monate" />
            <ul className="divide-y divide-linie lg:hidden">
              {[...zeilen].reverse().map((z) => (
                <li key={z.monat} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                  <span className="font-semibold">{monatsname(z.monat)}</span>
                  <span className="zahl">{wertText(z[m.feld])}</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-3 bg-beton/60 px-4 py-2.5 font-semibold">
                <span>{m.label}, Summe</span>
                <span className="zahl">{wertText(summe.summe)}</span>
              </li>
            </ul>
            <div className="hidden lg:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Monat</Th>
                    <Th rechts>Umsatz</Th>
                    <Th rechts>Auftragseingang</Th>
                    <Th rechts>Zahlungseingang</Th>
                    <Th rechts>Eingangsrechnungen</Th>
                    <Th rechts>Stunden</Th>
                  </tr>
                </thead>
                <tbody>
                  {[...zeilen].reverse().map((z) => (
                    <tr key={z.monat}>
                      <Td className="whitespace-nowrap font-semibold">{monatsname(z.monat)}</Td>
                      <Td zahl>{euro(z.umsatz_cents)}</Td>
                      <Td zahl>{euro(z.auftragseingang_cents)}</Td>
                      <Td zahl>{euro(z.zahlungseingang_cents)}</Td>
                      <Td zahl>{euro(z.kosten_cents)}</Td>
                      <Td zahl>{stundenZahl(z.arbeitsminuten)}</Td>
                    </tr>
                  ))}
                  <tr className="bg-beton/60 font-semibold">
                    <Td className="border-b-0">Summe</Td>
                    <Td zahl className="border-b-0">
                      {euro(gesamt('umsatz_cents'))}
                    </Td>
                    <Td zahl className="border-b-0">
                      {euro(gesamt('auftragseingang_cents'))}
                    </Td>
                    <Td zahl className="border-b-0">
                      {euro(gesamt('zahlungseingang_cents'))}
                    </Td>
                    <Td zahl className="border-b-0">
                      {euro(gesamt('kosten_cents'))}
                    </Td>
                    <Td zahl className="border-b-0">
                      {stundenZahl(gesamt('arbeitsminuten'))}
                    </Td>
                  </tr>
                </tbody>
              </Tabelle>
            </div>
            <p className="border-t border-linie px-5 py-3 text-sm text-grau">
              Umsatz, Auftragseingang und Eingangsrechnungen netto. Der Zahlungseingang ist das Geld, das wirklich kam, also brutto. Umsatz und Zahlungseingang lassen sich deshalb
              nicht voneinander abziehen.
            </p>
          </Karte>
        </>
      )}
    </>
  )
}
