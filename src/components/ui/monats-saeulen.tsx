import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { cn } from '#/lib/cn'

// Eine Messgröße je Monat als Säulen. Eine Reihe, eine Farbe, keine Legende:
// Die Überschrift sagt, was zu sehen ist. Werte stehen im Tooltip und in der
// Tabelle, beschriftet ist nur der letzte Monat.

export interface MonatsWert {
  /** Erster Tag des Monats, ISO */
  monat: string
  /** Wert in der Einheit der Achse (Euro, Stunden) */
  wert: number
}

// Ganze Zahlen, immer mit Tausenderpunkt, damit die Achse einheitlich bleibt (5.000 neben 10.000).
const ganz = (wert: number) =>
  Math.round(wert)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Obergrenze der Achse: die nächste glatte Zahl, die sich in vier Schritte teilen lässt. */
export function achsenMaximum(max: number, mindestens = 4000): number {
  if (max <= 0) return mindestens
  const schritt = max / 4
  const potenz = 10 ** Math.floor(Math.log10(schritt))
  const glatt = [1, 2, 2.5, 5, 10].find((f) => f * potenz >= schritt)! * potenz
  return glatt * 4
}

/** Jeder wievielte Monat unter der Achse steht, damit die Namen nicht ineinanderlaufen. */
export function beschriftungsSchritt(anzahl: number): number {
  if (anzahl <= 12) return 1
  if (anzahl <= 24) return 2
  return Math.ceil(anzahl / 12)
}

export function MonatsSaeulen({
  daten,
  was,
  text,
  kurz = (wert) => ganz(wert),
  leerMaximum,
  tabelle = 'klappbar',
}: {
  daten: MonatsWert[]
  /** Wofür die Säulen stehen, z. B. „Netto-Umsatz“. Für Vorleser und die Tabelle. */
  was: string
  /** Voller Wert für Tooltip und Tabelle, z. B. „1.234,00 €“. */
  text: (wert: number) => string
  /** Kurzer Wert über der letzten Säule, z. B. „1.234 €“. */
  kurz?: (wert: number) => string
  /** Obergrenze der Achse, wenn alles 0 ist. */
  leerMaximum?: number
  /** 'keine', wenn die Seite die Werte schon als Tabelle zeigt. */
  tabelle?: 'klappbar' | 'keine'
}) {
  const [offen, setOffen] = useState(false)
  const oben = achsenMaximum(Math.max(0, ...daten.map((d) => d.wert)), leerMaximum)
  const ticks = [4, 3, 2, 1, 0].map((i) => (oben / 4) * i)
  const letzter = daten.length - 1
  const schritt = beschriftungsSchritt(daten.length)
  const mehrereJahre = daten.length > 0 && daten[0].monat.slice(0, 4) !== daten[letzter].monat.slice(0, 4)
  // Auf dem Handy ist für mehr als sechs Monatsnamen kein Platz: dort steht nur jeder zweite.
  const schrittSchmal = daten.length > 6 && schritt === 1 ? 2 : schritt
  // Das Jahr steht unter dem ersten beschrifteten Monat jedes Jahres – auch dann, wenn der Januar keine Beschriftung trägt.
  const jahrUnter = (jeder: number) => {
    const treffer = new Set<number>()
    if (!mehrereJahre) return treffer
    let jahr = ''
    daten.forEach((d, i) => {
      if ((letzter - i) % jeder !== 0 || d.monat.slice(0, 4) === jahr) return
      jahr = d.monat.slice(0, 4)
      treffer.add(i)
    })
    return treffer
  }
  const jahrBreit = jahrUnter(schritt)
  const jahrSchmal = jahrUnter(schrittSchmal)
  // Bei vielen schmalen Säulen ragt ein mittig gesetzter Wert rechts aus der Fläche.
  const wertRechts = daten.length > 12

  return (
    <div>
      <div
        className="grid grid-cols-[auto_1fr] gap-x-3"
        role="img"
        aria-label={`${was} je Monat, ${daten.length} Monate. ${tabelle === 'keine' ? 'Die Werte stehen in der Tabelle darunter.' : 'Werte in der Tabelle darunter.'}`}
      >
        <div className="flex h-44 flex-col justify-between text-right" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="zahl -my-2 text-[11.5px] leading-4 text-grau">
              {ganz(t)}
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
              const hoehe = Math.max(0, Math.min(100, (d.wert / oben) * 100))
              const name = format(parseISO(d.monat), 'MMMM yyyy', {
                locale: de,
              })
              return (
                // Der ganze Slot ist das Ziel für Maus und Tastatur, nicht nur die schmale Säule.
                <div key={d.monat} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center px-px outline-none" aria-label={`${name}: ${text(d.wert)}`}>
                  <div className="absolute inset-y-0 w-full rounded bg-graphit/0 transition-colors group-hover:bg-graphit/[0.04] group-focus-visible:bg-graphit/[0.06]" />
                  {i === letzter && d.wert > 0 && (
                    <span
                      className={cn('zahl absolute right-0 whitespace-nowrap text-[12px] font-medium text-graphit', !wertRechts && 'sm:right-auto')}
                      style={{ bottom: `calc(${hoehe}% + 4px)` }}
                    >
                      {kurz(d.wert)}
                    </span>
                  )}
                  <div
                    className="relative w-full max-w-6 rounded-t bg-diagramm transition-opacity group-hover:opacity-85"
                    style={{
                      height: `${hoehe}%`,
                      minHeight: d.wert > 0 ? 2 : 0,
                    }}
                  />
                  <div
                    role="tooltip"
                    className={cn(
                      'pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg border border-linie bg-white px-2.5 py-1.5 text-left shadow-karte-hover group-hover:block group-focus-visible:block',
                      i <= 1 ? 'left-0' : i >= letzter - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2',
                    )}
                  >
                    <span className="block text-[12px] text-grau">{name}</span>
                    <span className="zahl block font-medium text-graphit">{text(d.wert)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div />
        <div className="mt-2 flex" aria-hidden>
          {daten.map((d, i) => {
            const datum = parseISO(d.monat)
            const zeigen = (letzter - i) % schritt === 0
            const auchSchmal = (letzter - i) % schrittSchmal === 0
            return (
              <span key={d.monat} className="flex-1 overflow-visible text-center text-[12px] leading-tight text-grau">
                {zeigen && (
                  <span className={auchSchmal ? 'block' : 'hidden sm:block'}>
                    <span className="block whitespace-nowrap">{format(datum, 'MMM', { locale: de }).replace('.', '')}</span>
                    {(jahrBreit.has(i) || jahrSchmal.has(i)) && (
                      <span className={cn('zahl block text-[11px] text-grau-hell', !jahrSchmal.has(i) && 'hidden sm:block', !jahrBreit.has(i) && 'sm:hidden')}>
                        {format(datum, 'yyyy')}
                      </span>
                    )}
                  </span>
                )}
              </span>
            )
          })}
        </div>
      </div>

      {tabelle === 'klappbar' && (
        <>
          <button type="button" onClick={() => setOffen((t) => !t)} className="mt-3 text-sm font-semibold text-grau hover:text-graphit" aria-expanded={offen}>
            {offen ? 'Tabelle ausblenden' : 'Als Tabelle zeigen'}
          </button>
          <table className={cn('mt-2 w-full max-w-xs border-collapse text-sm', !offen && 'sr-only')}>
            <caption className="sr-only">{was} je Monat</caption>
            <thead>
              <tr className="border-b border-linie text-left text-grau">
                <th className="py-1 font-semibold">Monat</th>
                <th className="py-1 text-right font-semibold">{was}</th>
              </tr>
            </thead>
            <tbody>
              {daten.map((d) => (
                <tr key={d.monat} className="border-b border-linie">
                  <td className="py-1">{format(parseISO(d.monat), 'MMMM yyyy', { locale: de })}</td>
                  <td className="zahl py-1 text-right">{text(d.wert)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}
