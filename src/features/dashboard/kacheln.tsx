import type { ReactNode } from 'react'
import { Link, type LinkProps } from '@tanstack/react-router'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { Karte, KartenKopf, Laden } from '#/components/ui/bausteine'
import { cn } from '#/lib/cn'

// Bausteine, die alle Ansichten des Dashboards teilen.

/** Kleine Marke im Kartenkopf: gilt die Zahl für einen Zeitraum oder ist sie der Stand von heute? */
export function Stand({ zeitraum }: { zeitraum?: string }) {
  return (
    <span className={cn('rounded-full border px-2.5 py-1 text-[12.5px] font-semibold leading-none', zeitraum ? 'border-stahl/20 bg-stahl-tint text-stahl' : 'border-linie bg-beton text-grau')}>
      {zeitraum ?? 'Stand heute'}
    </span>
  )
}

export function Weiter({ zu, children }: { zu: LinkProps; children: ReactNode }) {
  return (
    <Link {...zu} className="inline-flex items-center gap-1 text-sm font-semibold text-grau hover:text-graphit">
      {children}
      <ArrowRight className="h-4 w-4" />
    </Link>
  )
}

/** Karte mit Kopf. Solange geladen wird oder die Abfrage scheitert, steht statt des Inhalts eine ruhige Meldung. */
export function KachelKarte({
  titel,
  aktion,
  laedt,
  fehler,
  className,
  children,
}: {
  titel: string
  aktion?: ReactNode
  laedt?: boolean
  fehler?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <Karte className={className}>
      <KartenKopf titel={titel} aktion={aktion} />
      {laedt ? <Laden className="py-8" /> : fehler ? <p className="px-5 py-6 text-grau">Das lässt sich gerade nicht laden.</p> : children}
    </Karte>
  )
}

/** Eine Zeile mit Hinweis auf etwas, das Handeln braucht. Bei 0 gibt es sie nicht. */
export function Hinweis({ icon: Icon, anzahl, zu, text, zusatz, dringend }: { icon: LucideIcon; anzahl: number; zu: LinkProps; text: string; zusatz?: string; dringend?: boolean }) {
  if (anzahl <= 0) return null
  return (
    <li>
      <Link {...zu} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', dringend ? 'bg-fehler-tint' : 'bg-signal-tint')}>
          <Icon className={cn('h-4 w-4', dringend ? 'text-fehler' : 'text-signal')} strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="zahl font-medium">{anzahl}</span> {text}
          {zusatz && <span className="block text-sm text-grau">{zusatz}</span>}
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-grau" />
      </Link>
    </li>
  )
}

export const mehrzahl = (n: number, einzahl: string, mehr: string) => (n === 1 ? einzahl : mehr)
