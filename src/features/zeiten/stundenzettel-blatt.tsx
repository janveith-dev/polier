import { Fragment } from 'react'
import { Blatt, BlattAngaben, BlattKopf, BlattUnterschrift, type BlattAbsender } from '#/components/blatt'
import { datum, datumKurz, dauer, uhrzeit } from '#/lib/format'
import type { Stundenzettel } from './stundenzettel'

interface StundenzettelBlattProps {
  absender: BlattAbsender
  mitarbeiter: string
  von: string
  bis: string
  zettel: Stundenzettel
}

/** 465 → "7,75" */
function dezimalstunden(minuten: number): string {
  return (minuten / 60).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Der Stundenzettel als Papier: je Eintrag eine Zeile, Summe, Unterschriften. */
export function StundenzettelBlatt({ absender, mitarbeiter, von, bis, zettel }: StundenzettelBlattProps) {
  const offen = zettel.minuten - zettel.freigegebenMinuten
  return (
    <Blatt>
      <BlattKopf absender={absender} />

      <div className="mt-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-[24px]">Stundenzettel</h1>
          <p className="mt-1 text-[16px] font-semibold">{mitarbeiter}</p>
        </div>
        <BlattAngaben
          angaben={[
            { label: 'Zeitraum', wert: `${datum(von)} – ${datum(bis)}`, zahl: true },
            { label: 'Arbeitstage', wert: String(zettel.tage), zahl: true },
            { label: 'Erstellt am', wert: datum(new Date()), zahl: true },
          ]}
        />
      </div>

      {zettel.zeilen.length === 0 ? (
        <p className="mt-6 border-y border-linie py-4 text-grau">In diesem Zeitraum sind keine Zeiten gebucht.</p>
      ) : (
        <div className="mt-6 overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[560px] border-collapse print:min-w-0">
            <thead>
              <tr className="border-b-2 border-graphit text-left text-[11px] font-semibold uppercase tracking-wide text-grau">
                <th className="py-1.5 pr-3 font-semibold">Tag</th>
                <th className="py-1.5 pr-3 font-semibold">Beginn</th>
                <th className="py-1.5 pr-3 font-semibold">Ende</th>
                <th className="py-1.5 pr-3 text-right font-semibold">Pause</th>
                <th className="py-1.5 pr-4 text-right font-semibold">Stunden</th>
                <th className="py-1.5 font-semibold">Auftrag und Tätigkeit</th>
              </tr>
            </thead>
            <tbody>
              {zettel.zeilen.map((z) => (
                <Fragment key={z.id}>
                  <tr className="zusammenhalten border-b border-linie align-top">
                    <td className="zahl whitespace-nowrap py-1.5 pr-3">{z.ersteDesTages ? datumKurz(z.beginn) : ''}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-3">{uhrzeit(z.beginn)}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-3">{uhrzeit(z.ende)}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-3 text-right">{z.pause_minuten > 0 ? `${z.pause_minuten} min` : '–'}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-4 text-right font-medium">{dauer(z.minuten)}</td>
                    <td className="break-words py-1.5">
                      {z.auftrag && <span className="block">{z.auftrag}</span>}
                      {z.taetigkeit && <span className="block text-grau">{z.taetigkeit}</span>}
                      {!z.auftrag && !z.taetigkeit && '–'}
                    </td>
                  </tr>
                  {z.tagMinuten !== null && (
                    <tr className="border-b border-linie text-[13px] text-grau">
                      <td colSpan={4} className="py-1 pr-3 text-right">
                        Tagessumme
                      </td>
                      <td className="zahl whitespace-nowrap py-1 pr-4 text-right">{dauer(z.tagMinuten)}</td>
                      <td />
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr className="zusammenhalten border-b-2 border-graphit font-semibold">
                <td colSpan={4} className="py-2 pr-3 text-right">
                  Summe
                </td>
                <td className="zahl whitespace-nowrap py-2 pr-4 text-right" data-testid="stundenzettel-summe">
                  {dauer(zettel.minuten)}
                </td>
                <td className="zahl py-2 font-normal text-grau">= {dezimalstunden(zettel.minuten)} Std</td>
              </tr>
              {offen > 0 && (
                <tr className="text-[13px] text-grau">
                  <td colSpan={4} className="py-1 pr-3 text-right">
                    davon freigegeben
                  </td>
                  <td className="zahl whitespace-nowrap py-1 pr-4 text-right">{dauer(zettel.freigegebenMinuten)}</td>
                  <td className="py-1">Der Rest ist noch nicht freigegeben.</td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      )}

      <section className="zusammenhalten mt-10 grid grid-cols-2 gap-8 pt-2">
        <BlattUnterschrift rolle="Unterschrift Mitarbeiter" name={mitarbeiter} />
        <BlattUnterschrift rolle="Unterschrift Betrieb" name={absender.name} />
      </section>
    </Blatt>
  )
}
