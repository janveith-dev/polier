import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Laden, Meldung } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { buchungZeitenAbfrage } from './oeffentlich'
import { WOCHENTAGE_KURZ, berlinTag, berlinTagLang, nachTagGruppieren, tagKurz, tagPlus, wochenstart } from './zeiten'

/** Tag und Uhrzeit wählen. Die Tage mit freien Zeiten blättern wochenweise. */
export function TerminWahl({
  slug,
  terminartId,
  horizontTage,
  onWahl,
}: {
  slug: string
  terminartId: string
  horizontTage: number
  onWahl: (beginn: string) => void
}) {
  const heute = berlinTag(new Date())
  const letzterTag = tagPlus(heute, horizontTage)
  const ersteWoche = wochenstart(heute)
  const letzteWoche = wochenstart(letzterTag)
  const [woche, setWoche] = useState(ersteWoche)
  const [tag, setTag] = useState<string | null>(null)

  const wochenEnde = tagPlus(woche, 6)
  const von = woche < heute ? heute : woche
  const bis = wochenEnde > letzterTag ? letzterTag : wochenEnde
  const zeiten = useQuery(buchungZeitenAbfrage(slug, terminartId, von, bis))
  const gruppen = nachTagGruppieren(zeiten.data ?? [])
  const aktuell = gruppen.find((g) => g.tag === tag) ?? gruppen[0]
  const tage = Array.from({ length: 7 }, (_, i) => tagPlus(woche, i))

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Knopf variante="sekundaer" groesse="icon" aria-label="Vorherige Woche" disabled={woche <= ersteWoche} onClick={() => { setWoche(tagPlus(woche, -7)); setTag(null) }}>
          <ChevronLeft className="h-5 w-5" />
        </Knopf>
        <p className="text-center font-semibold" aria-live="polite">
          <span className="zahl">{tagKurz(woche)}</span> bis <span className="zahl">{tagKurz(wochenEnde)}</span>
          <span className="zahl"> {wochenEnde.slice(0, 4)}</span>
        </p>
        <Knopf variante="sekundaer" groesse="icon" aria-label="Nächste Woche" disabled={woche >= letzteWoche} onClick={() => { setWoche(tagPlus(woche, 7)); setTag(null) }}>
          <ChevronRight className="h-5 w-5" />
        </Knopf>
      </div>

      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Tage dieser Woche">
        {tage.map((t, i) => {
          const frei = gruppen.some((g) => g.tag === t)
          const gewaehlt = aktuell?.tag === t
          return (
            <button
              key={t}
              type="button"
              disabled={!frei}
              aria-pressed={gewaehlt}
              aria-label={frei ? `${berlinTagLang(`${t}T12:00:00Z`)}, freie Zeiten` : `${berlinTagLang(`${t}T12:00:00Z`)}, nichts frei`}
              onClick={() => setTag(t)}
              className={cn(
                'flex flex-col items-center rounded-knopf border px-1 py-2 transition-colors',
                gewaehlt ? 'border-signal bg-signal text-white' : frei ? 'border-linie-stark bg-white hover:bg-beton' : 'border-linie bg-beton/50 text-grau-hell',
              )}
            >
              <span className="text-xs font-semibold">{WOCHENTAGE_KURZ[i]}</span>
              <span className="zahl text-[13px]">{tagKurz(t).slice(0, 5)}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-4 min-h-24">
        {zeiten.isPending ? (
          <Laden className="py-6" />
        ) : zeiten.isError ? (
          <Meldung variante="fehler">{zeiten.error.message}</Meldung>
        ) : !aktuell ? (
          <Meldung variante="hinweis">
            In dieser Woche ist nichts frei.
            {woche < letzteWoche && ' Schauen Sie in die nächste Woche.'}
          </Meldung>
        ) : (
          <>
            <p className="mb-2 font-semibold">{berlinTagLang(aktuell.zeiten[0].beginn)}</p>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {aktuell.zeiten.map((z) => (
                <li key={z.beginn}>
                  <button
                    type="button"
                    onClick={() => onWahl(z.beginn)}
                    className="zahl h-11 w-full rounded-knopf border border-linie-stark bg-white font-semibold hover:border-signal hover:bg-signal-tint"
                  >
                    {z.uhr}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-grau">Uhrzeiten in deutscher Zeit.</p>
          </>
        )}
      </div>
    </div>
  )
}
