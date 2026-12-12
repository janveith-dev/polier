import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Reiter } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { ZEITRAUM_ARTEN, type Zeitraum, type ZeitraumArt } from './zeitraum'

/** Monat, Quartal oder Jahr, mit Blättern zurück und vor (nie in die Zukunft). */
export function ZeitraumWahl({ zeitraum, onArt, onVersatz }: { zeitraum: Zeitraum; onArt: (art: ZeitraumArt) => void; onVersatz: (versatz: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Reiter aktiv={zeitraum.art} onWechsel={onArt} werte={(Object.keys(ZEITRAUM_ARTEN) as ZeitraumArt[]).map((wert) => ({ wert, label: ZEITRAUM_ARTEN[wert] }))} />
      <div className="flex items-center gap-1">
        <Knopf variante="sekundaer" groesse="icon" onClick={() => onVersatz(zeitraum.versatz - 1)} aria-label="Früherer Zeitraum">
          <ChevronLeft className="h-4 w-4" />
        </Knopf>
        <span className="min-w-36 text-center font-semibold" aria-live="polite">
          {zeitraum.label}
        </span>
        <Knopf variante="sekundaer" groesse="icon" onClick={() => onVersatz(zeitraum.versatz + 1)} disabled={zeitraum.versatz >= 0} aria-label="Späterer Zeitraum">
          <ChevronRight className="h-4 w-4" />
        </Knopf>
      </div>
    </div>
  )
}
