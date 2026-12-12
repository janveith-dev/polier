import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from '#/lib/cn'

/** Die drei Schritte eines Imports als Leiste. */
export function Schritte({ aktiv, namen }: { aktiv: number; namen: string[] }) {
  return (
    <ol className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5" aria-label="Schritte">
      {namen.map((name, i) => {
        const nr = i + 1
        const fertig = nr < aktiv
        return (
          <li key={name} className={cn('flex items-center gap-2 text-sm font-semibold', nr === aktiv ? 'text-graphit' : 'text-grau')} aria-current={nr === aktiv ? 'step' : undefined}>
            <span
              className={cn(
                'zahl inline-flex h-6 w-6 items-center justify-center rounded-full text-xs',
                nr === aktiv ? 'bg-graphit text-white' : fertig ? 'bg-erfolg-tint text-erfolg' : 'bg-beton text-grau',
              )}
            >
              {fertig ? <Check className="h-3.5 w-3.5" aria-hidden /> : nr}
            </span>
            {name}
          </li>
        )
      })}
    </ol>
  )
}

/** Fortschrittsbalken während des Speicherns. */
export function Fortschritt({ fertig, gesamt, text }: { fertig: number; gesamt: number; text: ReactNode }) {
  const prozent = gesamt === 0 ? 0 : Math.round((fertig / gesamt) * 100)
  return (
    <div role="status" aria-live="polite">
      <div className="mb-1.5 text-sm font-semibold">{text}</div>
      <div className="h-2 overflow-hidden rounded-full bg-beton" role="progressbar" aria-valuemin={0} aria-valuemax={gesamt} aria-valuenow={fertig}>
        <div className="h-full bg-signal transition-[width]" style={{ width: `${prozent}%` }} />
      </div>
    </div>
  )
}

/** Zähler wie „12 neu“ in der Prüfung. */
export function Zaehler({ zahl, label, ton }: { zahl: number; label: string; ton?: 'erfolg' | 'hinweis' | 'fehler' }) {
  return (
    <div className="min-w-24 flex-1 rounded-kachel border border-linie bg-white px-4 py-3">
      <div className={cn('zahl text-[26px] font-semibold leading-none', ton === 'erfolg' && 'text-erfolg', ton === 'hinweis' && 'text-hinweis', ton === 'fehler' && 'text-fehler')}>
        {zahl.toLocaleString('de-DE')}
      </div>
      <div className="mt-1 text-sm text-grau">{label}</div>
    </div>
  )
}

/** Schalter mit Beschriftung (Haken), wie im Rest der App ein einfaches Kontrollkästchen. */
export function Haken({ an, onAn, children }: { an: boolean; onAn: (an: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-[15px]">
      <input type="checkbox" checked={an} onChange={(e) => onAn(e.target.checked)} className="mt-1 h-4 w-4 accent-signal" />
      <span>{children}</span>
    </label>
  )
}
