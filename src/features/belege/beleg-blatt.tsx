import type { ReactNode } from 'react'
import { cn } from '#/lib/cn'
import { euro, menge, type BelegSummen } from '#/lib/geld'
import { nummerieren, papierZeilen, positionSumme, summenzeilen, titelSummen, unterSummen, type BelegPosition } from './typen'

// Das Papier: so sieht der Kunde Angebot und Rechnung, am Bildschirm, im
// Kundenportal und im Druck. Angesprochen wird der Kunde des Betriebs,
// deshalb in der Sie-Form.

export interface BelegPartei {
  name?: string | null
  inhaber?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
  telefon?: string | null
  email?: string | null
  website?: string | null
  steuernummer?: string | null
  ust_id?: string | null
  handelsregister?: string | null
  bank_name?: string | null
  iban?: string | null
  bic?: string | null
  kleinunternehmer?: boolean | null
}

export interface BelegEmpfaenger {
  name?: string | null
  zusatz?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
}

export interface SummenZeile {
  label: string
  cents: number
  stark?: boolean
  gedaempft?: boolean
}

/**
 * Zeilen in Papierreihenfolge. Unterpositionen erkennt das Blatt an eltern_id
 * (Zeilen aus der Datenbank) oder an `unter: true` (Kundenportal, ohne id):
 * Sie gehören dann zur Position davor. Siehe papierZeilen.
 */
export type BlattPosition = Omit<BelegPosition, 'id' | 'sortierung' | 'katalog_id' | 'leistungsart'> & { id?: string }

interface BelegBlattProps {
  absender: BelegPartei
  empfaenger: BelegEmpfaenger
  titel: string
  /** Rechte Spalte im Kopf: Nummer, Datum, Gültigkeit … */
  angaben: { label: string; wert: ReactNode }[]
  vortext?: string | null
  positionen: readonly BlattPosition[]
  summen: SummenZeile[]
  nachtext?: string | null
  /** Zusätzliche Hinweise unter dem Nachtext (Steuerhinweise, Zahlungsangaben, Unterschrift). */
  fuss?: ReactNode
  entwurf?: boolean
  className?: string
}

export function formatIban(iban?: string | null): string {
  return (iban ?? '').replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim()
}

export function BelegBlatt({ absender, empfaenger, titel, angaben, vortext, positionen, summen, nachtext, fuss, entwurf, className }: BelegBlattProps) {
  const papier = papierZeilen(positionen)
  const zeilen = nummerieren(papier)
  const zwischensummen = titelSummen(papier)
  // Eine Position mit Unterpositionen zeigt deren Summe, keinen eigenen Preis.
  const unter = unterSummen(papier)
  const mitRabatt = positionen.some((p) => p.art === 'position' && p.rabatt_prozent > 0)
  const absenderzeile = [absender.name, absender.strasse, [absender.plz, absender.ort].filter(Boolean).join(' ')].filter(Boolean).join(' · ')

  return (
    <article
      className={cn(
        'beleg-blatt relative mx-auto w-full max-w-[210mm] rounded-karte border border-linie bg-white p-6 text-[14px] leading-snug shadow-karte sm:p-10',
        className,
      )}
    >
      {entwurf && (
        <div className="nicht-drucken pointer-events-none absolute right-6 top-6 rounded-full border border-hinweis/40 bg-hinweis-tint px-3 py-1 text-xs font-semibold uppercase tracking-wider text-hinweis">
          Entwurf
        </div>
      )}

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

      <div className="mt-10 grid gap-8 sm:grid-cols-[1fr_auto]">
        <address className="not-italic">
          <p className="mb-2 border-b border-linie pb-1 text-[10.5px] text-grau">{absenderzeile}</p>
          <p className="font-semibold">{empfaenger.name}</p>
          {empfaenger.zusatz && <p>{empfaenger.zusatz}</p>}
          {empfaenger.strasse && <p>{empfaenger.strasse}</p>}
          <p>
            {empfaenger.plz} {empfaenger.ort}
          </p>
        </address>
        <dl className="grid grid-cols-[auto_auto] content-start gap-x-5 gap-y-1 text-[13px]">
          {angaben.map((a) => (
            <div key={a.label} className="contents">
              <dt className="text-grau">{a.label}</dt>
              <dd className="zahl text-right">{a.wert}</dd>
            </div>
          ))}
        </dl>
      </div>

      <h1 className="mt-10 text-[24px]">{titel}</h1>
      {vortext && <p className="mt-3 whitespace-pre-wrap">{vortext}</p>}

      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-graphit text-left text-[11px] font-semibold uppercase tracking-wide text-grau">
            <th className="w-10 py-2 pr-2 font-semibold">Pos.</th>
            <th className="py-2 pr-2 font-semibold">Leistung</th>
            <th className="py-2 pl-2 text-right font-semibold">Menge</th>
            <th className="hidden py-2 pl-3 text-right font-semibold sm:table-cell print:table-cell">Einzelpreis</th>
            {mitRabatt && <th className="hidden py-2 pl-3 text-right font-semibold sm:table-cell print:table-cell">Rabatt</th>}
            <th className="py-2 pl-3 text-right font-semibold">Gesamt</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map(({ zeile: p, nummer }) => {
            if (p.art === 'titel') {
              return (
                <tr key={p.id} className="border-b border-linie bg-beton/70 print:bg-transparent">
                  <td className="zahl py-2 pr-2 align-top font-medium">{nummer}</td>
                  <td colSpan={2} className="py-2 pr-2 font-semibold">
                    {p.kurztext}
                  </td>
                  {/* Einzelpreis und Rabatt gibt es auf dem Handy nicht als Spalte, also auch hier nicht. */}
                  <td colSpan={mitRabatt ? 2 : 1} className="hidden sm:table-cell print:table-cell" />
                  <td className="zahl py-2 pl-3 text-right align-top font-medium">{euro(zwischensummen.get(p.id) ?? 0)}</td>
                </tr>
              )
            }
            const istUnter = Boolean(p.eltern_id)
            if (p.art === 'text') {
              return (
                <tr key={p.id} className="border-b border-linie">
                  <td />
                  <td colSpan={3} className={cn('whitespace-pre-wrap py-2 text-grau', istUnter && 'pl-4')}>
                    {p.kurztext}
                  </td>
                  <td colSpan={mitRabatt ? 2 : 1} className="hidden sm:table-cell print:table-cell" />
                </tr>
              )
            }
            const summeUnter = unter.get(p.id)
            const betrag = summeUnter ?? positionSumme(p)
            return (
              <tr key={p.id} className="border-b border-linie align-top">
                <td className="zahl whitespace-nowrap py-2 pr-2 text-grau">{nummer}</td>
                <td className={cn('py-2 pr-2', istUnter && 'pl-4')}>
                  <span className={cn(!istUnter && 'font-medium')}>{p.kurztext}</span>
                  {/* Unterpositionen erben die Kennzeichnung, sie steht einmal an der Position darüber. */}
                  {p.optional && !istUnter && (
                    <span className="ml-2 whitespace-nowrap rounded-full border border-hinweis/40 px-1.5 text-[11px] font-semibold text-hinweis">
                      {p.alternativ ? 'Alternativ' : 'Bedarf'}
                    </span>
                  )}
                  {p.langtext && <span className="mt-0.5 block whitespace-pre-wrap text-[13px] text-grau">{p.langtext}</span>}
                  {summeUnter === undefined && (
                    <span className="zahl mt-0.5 block text-[12px] text-grau sm:hidden print:hidden">
                      je {euro(p.einzelpreis_cents)}
                      {p.rabatt_prozent > 0 && ` · ${menge(p.rabatt_prozent)} % Rabatt`}
                    </span>
                  )}
                </td>
                <td className="zahl whitespace-nowrap py-2 pl-2 text-right">{summeUnter === undefined && `${menge(p.menge)} ${p.einheit}`}</td>
                <td className="zahl hidden whitespace-nowrap py-2 pl-3 text-right sm:table-cell print:table-cell">
                  {summeUnter === undefined && euro(p.einzelpreis_cents)}
                </td>
                {mitRabatt && (
                  <td className="zahl hidden whitespace-nowrap py-2 pl-3 text-right sm:table-cell print:table-cell">
                    {summeUnter === undefined && p.rabatt_prozent > 0 ? `${menge(p.rabatt_prozent)} %` : ''}
                  </td>
                )}
                <td className={cn('zahl whitespace-nowrap py-2 pl-3 text-right', p.optional && 'text-grau', summeUnter !== undefined && 'font-medium')}>
                  {p.optional ? `(${euro(betrag)})` : euro(betrag)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <div className="zusammenhalten mt-4 flex justify-end">
        <dl className="grid w-full max-w-[20rem] grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          {summen.map((s) => (
            <div key={s.label} className={cn('contents', s.stark && 'font-semibold')}>
              <dt className={cn(s.gedaempft && 'text-grau', s.stark && 'border-t-2 border-graphit pt-2')}>{s.label}</dt>
              <dd className={cn('zahl text-right', s.gedaempft && 'text-grau', s.stark && 'border-t-2 border-graphit pt-2 text-[16px]')}>{euro(s.cents)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {nachtext && <p className="mt-8 whitespace-pre-wrap">{nachtext}</p>}
      {fuss && <div className="mt-6 flex flex-col gap-4">{fuss}</div>}

      <footer className="mt-12 grid gap-x-8 gap-y-2 border-t border-linie pt-4 text-[11.5px] text-grau sm:grid-cols-[1fr_1fr_auto] print:grid-cols-[1fr_1fr_auto]">
        <div>
          <div className="font-semibold text-graphit">{absender.name}</div>
          {absender.inhaber && <div>Inhaber: {absender.inhaber}</div>}
          {absender.handelsregister && <div>{absender.handelsregister}</div>}
        </div>
        <div>
          {absender.steuernummer && <div>Steuernummer: {absender.steuernummer}</div>}
          {absender.ust_id && <div>USt-IdNr.: {absender.ust_id}</div>}
        </div>
        <div>
          {absender.bank_name && <div>{absender.bank_name}</div>}
          {absender.iban && <div className="zahl whitespace-nowrap">IBAN {formatIban(absender.iban)}</div>}
          {absender.bic && <div className="zahl">BIC {absender.bic}</div>}
        </div>
      </footer>
    </article>
  )
}

/**
 * Summenzeilen mit Nachlass auf den Beleg: Summe der Positionen, Nachlass,
 * Netto, Umsatzsteuer je Satz, Gesamt. Ohne Nachlass wie standardSummen.
 */
export function nachlassSummen(summen: BelegSummen, rabattProzent: number, gesamtLabel = 'Gesamtbetrag'): SummenZeile[] {
  return summenzeilen(summen, rabattProzent)
    .filter((z) => z.art !== 'ust' || (z.prozent ?? 0) > 0)
    .map((z): SummenZeile => {
      switch (z.art) {
        case 'positionen':
          return { label: 'Summe Positionen', cents: z.cents }
        case 'nachlass':
          return { label: `abzüglich ${menge(z.prozent)} % Nachlass`, cents: z.cents }
        case 'netto':
          return { label: 'Summe netto', cents: z.cents }
        case 'ust':
          return { label: `zzgl. ${menge(z.prozent)} % Umsatzsteuer`, cents: z.cents, gedaempft: true }
        case 'brutto':
          return { label: gesamtLabel, cents: z.cents, stark: true }
      }
    })
}

/** Die üblichen Summenzeilen: Netto, Umsatzsteuer je Satz, Gesamt. */
export function standardSummen(netto: number, jeSatz: { satz: number; ust: number }[], brutto: number, gesamtLabel = 'Gesamtbetrag'): SummenZeile[] {
  return [
    { label: 'Summe netto', cents: netto },
    ...jeSatz.filter((s) => s.satz > 0).map((s) => ({ label: `zzgl. ${s.satz} % Umsatzsteuer`, cents: s.ust, gedaempft: true })),
    { label: gesamtLabel, cents: brutto, stark: true },
  ]
}
