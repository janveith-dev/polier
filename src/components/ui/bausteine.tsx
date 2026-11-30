import type { HTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from '@tanstack/react-router'
import { DropdownMenu } from 'radix-ui'
import { ChevronLeft, Loader2, type LucideIcon } from 'lucide-react'
import { cn } from '#/lib/cn'

// --- Karte ------------------------------------------------------------------

export function Karte({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-karte border border-linie bg-white shadow-karte', className)} {...rest} />
}

export function KartenKopf({ titel, aktion, className }: { titel: string; aktion?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-3 border-b border-linie px-5 py-3.5', className)}>
      <h3>{titel}</h3>
      {aktion}
    </div>
  )
}

// --- Badge ------------------------------------------------------------------

export type BadgeVariante = 'neutral' | 'erfolg' | 'stahl' | 'hinweis' | 'fehler' | 'signal'

const badgeVarianten: Record<BadgeVariante, string> = {
  neutral: 'bg-beton text-grau border-linie',
  erfolg: 'bg-erfolg-tint text-erfolg border-erfolg/20',
  stahl: 'bg-stahl-tint text-stahl border-stahl/20',
  hinweis: 'bg-hinweis-tint text-hinweis border-hinweis/25',
  fehler: 'bg-fehler-tint text-fehler border-fehler/20',
  signal: 'bg-signal-tint text-signal-hover border-signal/25',
}

export function Badge({ variante = 'neutral', className, children }: { variante?: BadgeVariante; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full border px-2.5 text-[12.5px] font-semibold leading-none whitespace-nowrap',
        badgeVarianten[variante],
        className,
      )}
    >
      {children}
    </span>
  )
}

// --- Seitenkopf -------------------------------------------------------------

interface SeitenkopfProps {
  titel: string
  untertitel?: ReactNode
  zurueck?: LinkProps
  aktionen?: ReactNode
  badge?: ReactNode
}

export function Seitenkopf({ titel, untertitel, zurueck, aktionen, badge }: SeitenkopfProps) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {zurueck && (
          <Link {...zurueck} className="mb-1 inline-flex items-center gap-1 text-sm font-semibold text-grau hover:text-graphit">
            <ChevronLeft className="h-4 w-4" />
            Zurück
          </Link>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="break-words">{titel}</h1>
          {badge}
        </div>
        {untertitel && <div className="mt-0.5 text-grau">{untertitel}</div>}
      </div>
      {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
    </header>
  )
}

// --- Zustände ---------------------------------------------------------------

export function Laden({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center justify-center py-16 text-grau', className)} role="status" aria-label="Lädt">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  )
}

export function Leer({ icon: Icon, titel, text, aktion }: { icon: LucideIcon; titel: string; text?: string; aktion?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-signal-tint">
        <Icon className="h-6 w-6 text-signal" strokeWidth={1.7} />
      </div>
      <h3>{titel}</h3>
      {text && <p className="mt-1 max-w-sm text-grau">{text}</p>}
      {aktion && <div className="mt-4">{aktion}</div>}
    </div>
  )
}

export function Meldung({ variante = 'hinweis', children, className }: { variante?: 'hinweis' | 'fehler' | 'erfolg' | 'stahl'; children: ReactNode; className?: string }) {
  const farben = {
    hinweis: 'bg-hinweis-tint border-hinweis/30 text-graphit',
    fehler: 'bg-fehler-tint border-fehler/30 text-graphit',
    erfolg: 'bg-erfolg-tint border-erfolg/30 text-graphit',
    stahl: 'bg-stahl-tint border-stahl/25 text-graphit',
  }
  return <div className={cn('rounded-kachel border px-4 py-3', farben[variante], className)}>{children}</div>
}

// --- Tabelle ----------------------------------------------------------------

export function Tabelle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full border-collapse text-left', className)}>{children}</table>
    </div>
  )
}

export function Th({ className, rechts, children }: { className?: string; rechts?: boolean; children?: ReactNode }) {
  return (
    <th
      className={cn(
        'h-10 border-b border-linie px-4 text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell whitespace-nowrap',
        rechts && 'text-right',
        className,
      )}
    >
      {children}
    </th>
  )
}

export function Td({ className, rechts, zahl, children, ...rest }: HTMLAttributes<HTMLTableCellElement> & { rechts?: boolean; zahl?: boolean }) {
  return (
    <td className={cn('h-11 border-b border-linie px-4 py-2 align-middle', rechts && 'text-right', zahl && 'zahl text-right', className)} {...rest}>
      {children}
    </td>
  )
}

/** Tabellenzeile, die als Ganzes zum Datensatz führt. */
export function ZeilenLink(props: LinkProps & { className?: string; children: ReactNode }) {
  return <Link {...props} className={cn('font-semibold text-graphit hover:text-signal-hover', props.className)} />
}

// --- Reiter -----------------------------------------------------------------

export function Reiter<T extends string>({
  werte,
  aktiv,
  onWechsel,
  className,
}: {
  werte: { wert: T; label: string; anzahl?: number }[]
  aktiv: T
  onWechsel: (wert: T) => void
  className?: string
}) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto', className)} role="tablist">
      {werte.map((w) => (
        <button
          key={w.wert}
          role="tab"
          aria-selected={aktiv === w.wert}
          onClick={() => onWechsel(w.wert)}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-knopf px-3 text-sm font-semibold whitespace-nowrap transition-colors',
            aktiv === w.wert ? 'bg-graphit text-white' : 'text-grau hover:bg-graphit/5 hover:text-graphit',
          )}
        >
          {w.label}
          {w.anzahl !== undefined && (
            <span className={cn('zahl text-xs', aktiv === w.wert ? 'text-white/70' : 'text-grau-hell')}>{w.anzahl}</span>
          )}
        </button>
      ))}
    </div>
  )
}

// --- Menü -------------------------------------------------------------------

export function Menue({ ausloeser, children, ausrichtung = 'end' }: { ausloeser: ReactNode; children: ReactNode; ausrichtung?: 'start' | 'end' }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{ausloeser}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={ausrichtung}
          sideOffset={6}
          className="z-50 min-w-48 rounded-kachel border border-linie bg-white p-1.5 shadow-karte-hover"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function MenuePunkt({
  icon: Icon,
  gefahr,
  children,
  ...rest
}: { icon?: LucideIcon; gefahr?: boolean; children: ReactNode } & Omit<DropdownMenu.DropdownMenuItemProps, 'children'>) {
  return (
    <DropdownMenu.Item
      className={cn(
        'flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[15px] outline-none data-[highlighted]:bg-beton data-[disabled]:opacity-45 data-[disabled]:pointer-events-none',
        gefahr && 'text-fehler',
      )}
      {...rest}
    >
      {Icon && <Icon className="h-4 w-4" strokeWidth={1.7} />}
      {children}
    </DropdownMenu.Item>
  )
}

export function MenueTrenner() {
  return <DropdownMenu.Separator className="my-1 h-px bg-linie" />
}

// --- Kleinteile -------------------------------------------------------------

export function Avatar({ kuerzel, farbe, className }: { kuerzel: string; farbe?: string; className?: string }) {
  return (
    <span
      className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white', className)}
      style={{ backgroundColor: farbe ?? '#2C4A63' }}
      aria-hidden
    >
      {kuerzel}
    </span>
  )
}

export function Angabe({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="eyebrow">{label}</div>
      <div className="mt-0.5 break-words">{children || <span className="text-grau-hell">–</span>}</div>
    </div>
  )
}
