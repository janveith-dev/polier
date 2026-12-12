import type { ReactNode } from 'react'
import { Download } from 'lucide-react'
import { Karte } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'

/** Eine Zahl mit Überschrift und einer Zeile Einordnung. */
export function Kennzahl({ label, wert, zusatz, farbe }: { label: string; wert: string; zusatz?: ReactNode; farbe?: string }) {
  return (
    <Karte className="p-4">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">{label}</p>
      <p className={cn('zahl mt-1 text-[22px] font-medium leading-tight', farbe)}>{wert}</p>
      {zusatz && <p className="mt-0.5 text-sm text-grau">{zusatz}</p>}
    </Karte>
  )
}

/** Zeile über jeder Ansicht: links der Zeitraum, rechts der Export. */
export function AnsichtLeiste({ zeitWahl, onCsv }: { zeitWahl: ReactNode; onCsv?: () => void }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      {zeitWahl}
      {onCsv && (
        <Knopf variante="sekundaer" onClick={onCsv}>
          <Download className="h-4 w-4" />
          Als CSV
        </Knopf>
      )}
    </div>
  )
}
