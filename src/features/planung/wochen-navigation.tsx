import { addDays, format } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Knopf } from '#/components/ui/knopf'
import { isoDatum, kalenderwoche, wochenstart } from '#/lib/format'

/** Kalenderwoche mit Datumsbereich und Blättern. start ist der Montag. */
export function WochenNavigation({ start, onWechsel, bisSonntag }: { start: Date; onWechsel: (montag: Date) => void; bisSonntag?: boolean }) {
  const ende = addDays(start, bisSonntag ? 6 : 5)
  const dieseWoche = isoDatum(wochenstart(new Date())) === isoDatum(start)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1">
        <Knopf variante="sekundaer" groesse="icon" onClick={() => onWechsel(addDays(start, -7))} aria-label="Vorherige Woche">
          <ChevronLeft className="h-4 w-4" />
        </Knopf>
        <Knopf variante="sekundaer" onClick={() => onWechsel(wochenstart(new Date()))} disabled={dieseWoche}>
          Heute
        </Knopf>
        <Knopf variante="sekundaer" groesse="icon" onClick={() => onWechsel(addDays(start, 7))} aria-label="Nächste Woche">
          <ChevronRight className="h-4 w-4" />
        </Knopf>
      </div>
      <p className="font-display text-[20px] font-semibold leading-tight">
        KW {kalenderwoche(start)}
        <span className="ml-2 font-sans text-[15px] font-normal text-grau">
          {format(start, 'dd.MM.')}–{format(ende, 'dd.MM.yyyy')}
        </span>
      </p>
    </div>
  )
}
