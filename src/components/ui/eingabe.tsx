import { useEffect, useId, useState } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from '#/lib/cn'
import { betrag, centsAusEingabe, menge as mengeText, zahlAusEingabe } from '#/lib/geld'

export const eingabeKlassen =
  'h-10 w-full rounded-knopf border border-linie-stark bg-white px-3 text-[15px] text-graphit placeholder:text-grau-hell ' +
  'focus:outline-none focus:border-signal focus:ring-2 focus:ring-signal/25 disabled:bg-beton disabled:text-grau'

export function Eingabe({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(eingabeKlassen, className)} {...rest} />
}

export function Textfeld({ className, rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={rows} className={cn(eingabeKlassen, 'h-auto py-2 leading-snug', className)} {...rest} />
}

export function Auswahl({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(eingabeKlassen, 'pr-8', className)} {...rest}>
      {children}
    </select>
  )
}

interface FeldProps {
  label: string
  hinweis?: string
  fehler?: string
  pflicht?: boolean
  className?: string
  children: (id: string) => ReactNode
}

/** Beschriftung, Eingabe und Fehlermeldung als Einheit. */
export function Feld({ label, hinweis, fehler, pflicht, className, children }: FeldProps) {
  const id = useId()
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-graphit">
        {label}
        {pflicht && <span className="text-signal"> *</span>}
      </label>
      {children(id)}
      {fehler ? <p className="text-sm text-fehler">{fehler}</p> : hinweis ? <p className="text-sm text-grau">{hinweis}</p> : null}
    </div>
  )
}

interface ZahlEingabeProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  wert: number | null
  onWert: (wert: number | null) => void
}

/**
 * Betrag in Euro mit deutscher Schreibweise. Nach außen ganze Cent.
 * Beim Tippen bleibt die Eingabe unangetastet, formatiert wird beim Verlassen.
 */
export function BetragEingabe({ wert, onWert, className, onBlur, onFocus, ...rest }: ZahlEingabeProps) {
  const [text, setText] = useState(wert === null ? '' : betrag(wert))
  const [fokus, setFokus] = useState(false)
  useEffect(() => {
    if (!fokus) setText(wert === null ? '' : betrag(wert))
  }, [wert, fokus])
  return (
    <input
      inputMode="decimal"
      className={cn(eingabeKlassen, 'zahl text-right', className)}
      value={text}
      onFocus={(e) => {
        setFokus(true)
        e.currentTarget.select()
        onFocus?.(e)
      }}
      onChange={(e) => {
        setText(e.target.value)
        const cents = centsAusEingabe(e.target.value)
        if (cents !== null || e.target.value.trim() === '') onWert(cents)
      }}
      onBlur={(e) => {
        setFokus(false)
        onBlur?.(e)
      }}
      {...rest}
    />
  )
}

/** Menge oder Prozentwert mit Komma als Dezimaltrenner. */
export function MengeEingabe({ wert, onWert, className, onBlur, onFocus, ...rest }: ZahlEingabeProps) {
  const [text, setText] = useState(wert === null ? '' : mengeText(wert))
  const [fokus, setFokus] = useState(false)
  useEffect(() => {
    if (!fokus) setText(wert === null ? '' : mengeText(wert))
  }, [wert, fokus])
  return (
    <input
      inputMode="decimal"
      className={cn(eingabeKlassen, 'zahl text-right', className)}
      value={text}
      onFocus={(e) => {
        setFokus(true)
        e.currentTarget.select()
        onFocus?.(e)
      }}
      onChange={(e) => {
        setText(e.target.value)
        const zahl = zahlAusEingabe(e.target.value)
        if (zahl !== null || e.target.value.trim() === '') onWert(zahl)
      }}
      onBlur={(e) => {
        setFokus(false)
        onBlur?.(e)
      }}
      {...rest}
    />
  )
}
