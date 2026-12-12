import { Star } from 'lucide-react'
import { cn } from '#/lib/cn'

/** Sterne zum Ansehen. Das Label liest "4 von 5 Sternen" vor. */
export function Sterne({ wert, klein, className }: { wert: number; klein?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={`${wert} von 5 Sternen`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn(klein ? 'h-4 w-4' : 'h-5 w-5', n <= wert ? 'fill-signal text-signal' : 'text-linie-stark')} strokeWidth={1.6} />
      ))}
    </span>
  )
}
