import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { cn } from '#/lib/cn'
import { euro } from '#/lib/geld'

// Netto-Umsatz je Monat als Säulen. Eine Reihe, eine Farbe, keine Legende:
// Der Titel der Karte sagt, was zu sehen ist. Werte stehen im Tooltip und in
// der Tabelle darunter, beschriftet ist nur der aktuelle Monat.

interface Monat {
  monat: string
  netto_cents: number
}

// Ganze Euro, immer mit Tausenderpunkt, damit die Achse einheitlich bleibt (5.000 neben 10.000).
const GANZ = { format: (wert: number) => Math.round(wert).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') }

/** Obergrenze der Achse: die nächste glatte Zahl, die sich in vier Schritte teilen lässt. */
export function achsenMaximum(maxEuro: number): number {
  if (maxEuro <= 0) return 4000
  const schritt = maxEuro / 4
  const potenz = 10 ** Math.floor(Math.log10(schritt))
  const glatt = [1, 2, 2.5, 5, 10].find((f) => f * potenz >= schritt)! * potenz
  return glatt * 4
}

export function UmsatzDiagramm({ daten }: { daten: Monat[] }) {
  const [tabelle, setTabelle] = useState(false)
  const maxEuro = Math.max(0, ...daten.map((d) => d.netto_cents / 100))
  const oben = achsenMaximum(maxEuro)
  const ticks = [4, 3, 2, 1, 0].map((i) => (oben / 4) * i)
  const tick = (wert: number) => GANZ.format(wert)
  const letzter = daten.length - 1

  return (
    <div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3" role="img" aria-label={`Netto-Umsatz der letzten ${daten.length} Monate. Werte in der Tabelle darunter.`}>
        <div className="flex h-44 flex-col justify-between text-right" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="zahl -my-2 text-[11.5px] leading-4 text-grau">
              {tick(t)}
            </span>
          ))}
        </div>
        <div className="relative h-44">
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
            {ticks.map((t) => (
              <div key={t} className={cn('h-px w-full', t === 0 ? 'bg-linie-stark' : 'bg-linie')} />
            ))}
          </div>
          <div className="absolute inset-0 flex">
            {daten.map((d, i) => {
              const wert = d.netto_cents / 100
              const hoehe = Math.max(0, Math.min(100, (wert / oben) * 100))
              const name = format(parseISO(d.monat), 'MMMM yyyy', { locale: de })
              return (
                // Der ganze Slot ist das Ziel für Maus und Tastatur, nicht nur die schmale Säule.
                <div key={d.monat} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center outline-none" aria-label={`${name}: ${euro(d.netto_cents)}`}>
                  <div className="absolute inset-y-0 w-full rounded bg-graphit/0 transition-colors group-hover:bg-graphit/[0.04] group-focus-visible:bg-graphit/[0.06]" />
                  {i === letzter && wert > 0 && (
                    <span className="zahl absolute text-[12px] font-medium text-graphit" style={{ bottom: `calc(${hoehe}% + 4px)` }}>
                      {GANZ.format(Math.round(wert))} €
                    </span>
                  )}
                  <div
                    className="relative w-full max-w-6 rounded-t bg-diagramm transition-opacity group-hover:opacity-85"
                    style={{ height: `${hoehe}%`, minHeight: wert > 0 ? 2 : 0 }}
                  />
                  <div
                    role="tooltip"
                    className={cn(
                      'pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg border border-linie bg-white px-2.5 py-1.5 text-left shadow-karte-hover group-hover:block group-focus-visible:block',
                      i === 0 ? 'left-0' : i === letzter ? 'right-0' : 'left-1/2 -translate-x-1/2',
                    )}
                  >
                    <span className="block text-[12px] text-grau">{name}</span>
                    <span className="zahl block font-medium text-graphit">{euro(d.netto_cents)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div />
        <div className="mt-2 flex" aria-hidden>
          {daten.map((d) => (
            <span key={d.monat} className="flex-1 text-center text-[12px] text-grau">
              {format(parseISO(d.monat), 'MMM', { locale: de }).replace('.', '')}
            </span>
          ))}
        </div>
      </div>

      <button type="button" onClick={() => setTabelle((t) => !t)} className="mt-3 text-sm font-semibold text-grau hover:text-graphit" aria-expanded={tabelle}>
        {tabelle ? 'Tabelle ausblenden' : 'Als Tabelle zeigen'}
      </button>
      <table className={cn('mt-2 w-full max-w-xs border-collapse text-sm', !tabelle && 'sr-only')}>
        <caption className="sr-only">Netto-Umsatz je Monat</caption>
        <thead>
          <tr className="border-b border-linie text-left text-grau">
            <th className="py-1 font-semibold">Monat</th>
            <th className="py-1 text-right font-semibold">Umsatz netto</th>
          </tr>
        </thead>
        <tbody>
          {daten.map((d) => (
            <tr key={d.monat} className="border-b border-linie">
              <td className="py-1">{format(parseISO(d.monat), 'MMMM yyyy', { locale: de })}</td>
              <td className="zahl py-1 text-right">{euro(d.netto_cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
