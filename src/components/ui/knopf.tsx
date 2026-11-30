import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { cn } from '#/lib/cn'

type Variante = 'primaer' | 'sekundaer' | 'still' | 'gefahr'
type Groesse = 'normal' | 'klein' | 'icon'

const basis =
  'inline-flex items-center justify-center gap-2 rounded-knopf font-semibold whitespace-nowrap transition-colors ' +
  'disabled:opacity-50 disabled:pointer-events-none select-none'

const varianten: Record<Variante, string> = {
  primaer: 'bg-signal text-white hover:bg-signal-hover',
  sekundaer: 'bg-white text-graphit border border-linie-stark hover:bg-beton',
  still: 'text-graphit hover:bg-graphit/5',
  gefahr: 'bg-white text-fehler border border-fehler/40 hover:bg-fehler-tint',
}

const groessen: Record<Groesse, string> = {
  normal: 'h-10 px-4 text-[15px]',
  klein: 'h-8 px-3 text-sm',
  icon: 'h-10 w-10',
}

export function knopfKlassen(variante: Variante = 'primaer', groesse: Groesse = 'normal', extra?: string): string {
  return cn(basis, varianten[variante], groessen[groesse], extra)
}

interface KnopfProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante
  groesse?: Groesse
  laedt?: boolean
  children?: ReactNode
}

export function Knopf({ variante = 'primaer', groesse = 'normal', laedt, className, children, disabled, type, ...rest }: KnopfProps) {
  return (
    <button type={type ?? 'button'} className={knopfKlassen(variante, groesse, className)} disabled={disabled || laedt} {...rest}>
      {laedt && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/** Link im Aussehen eines Knopfs. */
export function KnopfLink({
  variante = 'primaer',
  groesse = 'normal',
  className,
  ...rest
}: LinkProps & { variante?: Variante; groesse?: Groesse; className?: string; children?: ReactNode }) {
  return <Link className={knopfKlassen(variante, groesse, className)} {...rest} />
}
