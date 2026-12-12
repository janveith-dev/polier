import type { ReactNode } from 'react'
import { cn } from '#/lib/cn'

// Bausteine für Papiere ohne Preise (Stundenzettel, Tagesbericht), im Aufbau
// wie Angebot, Rechnung und Protokoll: Kopf mit dem Betrieb, darunter der
// Inhalt, am Ende die Unterschriften. Gedruckt wird über den Browser.

export interface BlattAbsender {
  name?: string | null
  inhaber?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
  telefon?: string | null
  email?: string | null
  website?: string | null
}

export function Blatt({ entwurf, className, children }: { entwurf?: boolean; className?: string; children: ReactNode }) {
  return (
    <article className={cn('beleg-blatt relative mx-auto w-full max-w-[210mm] rounded-karte border border-linie bg-white p-6 text-[14px] leading-snug shadow-karte sm:p-10', className)}>
      {entwurf && (
        <div className="nicht-drucken pointer-events-none absolute right-6 top-6 rounded-full border border-hinweis/40 bg-hinweis-tint px-3 py-1 text-xs font-semibold uppercase tracking-wider text-hinweis">
          Entwurf
        </div>
      )}
      {children}
    </article>
  )
}

export function BlattKopf({ absender }: { absender: BlattAbsender }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-6">
      <div>
        <p className="font-display text-[26px] font-semibold leading-none">{absender.name}</p>
        {absender.inhaber && absender.inhaber !== absender.name && <p className="mt-1 text-grau">{absender.inhaber}</p>}
      </div>
      <address className="text-right text-[13px] not-italic text-grau">
        {absender.strasse && <div>{absender.strasse}</div>}
        {(absender.plz || absender.ort) && (
          <div>
            {absender.plz} {absender.ort}
          </div>
        )}
        {absender.telefon && <div className="zahl">{absender.telefon}</div>}
        {absender.email && <div>{absender.email}</div>}
        {absender.website && <div>{absender.website}</div>}
      </address>
    </header>
  )
}

/** Rechte Spalte unter dem Kopf: Datum, Auftrag, Status … */
export function BlattAngaben({ angaben }: { angaben: { label: string; wert: ReactNode; zahl?: boolean }[] }) {
  return (
    <dl className="grid grid-cols-[auto_auto] content-start gap-x-5 gap-y-1 text-[13px]">
      {angaben.map((a) => (
        <div key={a.label} className="contents">
          <dt className="text-grau">{a.label}</dt>
          <dd className={cn('text-right', a.zahl && 'zahl')}>{a.wert}</dd>
        </div>
      ))}
    </dl>
  )
}

export function BlattAbschnitt({ titel, children, className }: { titel: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mt-6', className)}>
      <h2 className="border-b-2 border-graphit pb-1 font-sans text-[11px] font-semibold uppercase tracking-wide text-grau">{titel}</h2>
      {children}
    </section>
  )
}

/** Linie zum Unterschreiben. Mit Bild steht die gezeichnete Unterschrift darauf. */
export function BlattUnterschrift({ rolle, name, bild }: { rolle: string; name?: string | null; bild?: string | null }) {
  return (
    <div>
      <div className="flex h-16 items-end border-b border-graphit">{bild && <img src={bild} alt={`Unterschrift ${rolle}`} className="max-h-full max-w-full" />}</div>
      <p className="mt-1.5 font-semibold">{name?.trim() || ' '}</p>
      <p className="text-[12px] text-grau">{rolle}</p>
    </div>
  )
}
