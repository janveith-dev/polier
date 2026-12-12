import { useState, type FormEvent, type ReactNode } from 'react'
import { cn } from '#/lib/cn'
import { Auswahl, BetragEingabe, Eingabe, Feld, MengeEingabe, Textfeld } from './ui/eingabe'
import { Knopf } from './ui/knopf'
import { DialogAktionen } from './ui/dialog'
import { Meldung } from './ui/bausteine'

// Ein Formular aus einer Felderliste. Deckt die vielen Stammdaten-Dialoge ab
// (Kunde, Objekt, Termin, Zahlung …), damit jeder gleich aussieht und sich
// gleich verhält. Sonderfälle wie der Positionseditor bauen ihre Maske selbst.

export type Feldart = 'text' | 'email' | 'tel' | 'mehrzeilig' | 'auswahl' | 'datum' | 'datumzeit' | 'betrag' | 'zahl' | 'ganzzahl' | 'haken'

export interface FeldDef<T> {
  name: keyof T & string
  label: string
  art?: Feldart
  pflicht?: boolean
  /** Fester Text oder aus den aktuellen Werten berechnet, etwa ein Preisvorschlag. */
  hinweis?: string | ((werte: T) => string | undefined)
  platzhalter?: string
  optionen?: { wert: string; label: string }[]
  /** Breite im Zweispaltenraster: 1 halbe Zeile (Standard), 2 ganze Zeile */
  spalten?: 1 | 2
  zeilen?: number
  zeigen?: (werte: T) => boolean
}

interface FormularProps<T> {
  felder: FeldDef<T>[]
  start: T
  absenden: string
  onAbsenden: (werte: T) => Promise<unknown>
  onAbbrechen?: () => void
  zusatz?: ReactNode
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function Formular<T extends Record<string, unknown>>({ felder, start, absenden, onAbsenden, onAbbrechen, zusatz }: FormularProps<T>) {
  const [werte, setWerte] = useState<T>(start)
  const [fehler, setFehler] = useState<Partial<Record<keyof T, string>>>({})
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)

  const setze = (name: keyof T, wert: unknown) => {
    setWerte((alt) => ({ ...alt, [name]: wert }))
    if (fehler[name]) setFehler((alt) => ({ ...alt, [name]: undefined }))
  }

  const sichtbar = felder.filter((f) => !f.zeigen || f.zeigen(werte))

  async function senden(e: FormEvent) {
    e.preventDefault()
    // Dialoge hängen im React-Baum unter ihrem Auslöser. Ohne das würde das
    // Absenden auch ein Formular auslösen, in dem der Auslöser steht.
    e.stopPropagation()
    const neu: Partial<Record<keyof T, string>> = {}
    for (const f of sichtbar) {
      const w = werte[f.name]
      const leer = w === null || w === undefined || (typeof w === 'string' && w.trim() === '')
      if (f.pflicht && leer) neu[f.name] = 'Pflichtfeld'
      else if (f.art === 'email' && !leer && !EMAIL.test(String(w))) neu[f.name] = 'Das ist keine gültige E-Mail-Adresse'
    }
    setFehler(neu)
    if (Object.keys(neu).length > 0) return

    // Leere Texte gehen als null in die Datenbank, nicht als ''.
    const bereinigt = { ...werte }
    for (const f of felder) {
      const w = bereinigt[f.name]
      if (typeof w === 'string') {
        const t = w.trim()
        ;(bereinigt as Record<string, unknown>)[f.name] = t === '' ? null : t
      }
    }
    setLaedt(true)
    setMeldung(null)
    try {
      await onAbsenden(bereinigt)
    } catch (err) {
      setMeldung(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setLaedt(false)
    }
  }

  return (
    <form onSubmit={senden} noValidate>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
        {sichtbar.map((f) => {
          const wert = werte[f.name]
          const breit = f.spalten === 2 || f.art === 'mehrzeilig'
          const hinweis = typeof f.hinweis === 'function' ? f.hinweis(werte) : f.hinweis
          if (f.art === 'haken') {
            return (
              <label key={f.name} className={cn('flex items-start gap-2.5 py-1', breit && 'sm:col-span-2')}>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-signal"
                  checked={Boolean(wert)}
                  onChange={(e) => setze(f.name, e.target.checked)}
                />
                <span>
                  <span className="font-semibold">{f.label}</span>
                  {hinweis && <span className="block text-sm text-grau">{hinweis}</span>}
                </span>
              </label>
            )
          }
          return (
            <Feld key={f.name} label={f.label} pflicht={f.pflicht} hinweis={hinweis} fehler={fehler[f.name]} className={cn(breit && 'sm:col-span-2')}>
              {(id) => {
                switch (f.art) {
                  case 'mehrzeilig':
                    return (
                      <Textfeld id={id} rows={f.zeilen ?? 3} placeholder={f.platzhalter} value={(wert as string) ?? ''} onChange={(e) => setze(f.name, e.target.value)} />
                    )
                  case 'auswahl':
                    return (
                      <Auswahl id={id} value={(wert as string) ?? ''} onChange={(e) => setze(f.name, e.target.value === '' ? null : e.target.value)}>
                        {!f.pflicht && <option value="">–</option>}
                        {f.pflicht && (wert === null || wert === undefined || wert === '') && <option value="">Bitte wählen</option>}
                        {f.optionen?.map((o) => (
                          <option key={o.wert} value={o.wert}>
                            {o.label}
                          </option>
                        ))}
                      </Auswahl>
                    )
                  case 'betrag':
                    return <BetragEingabe id={id} wert={(wert as number | null) ?? null} onWert={(w) => setze(f.name, w)} placeholder={f.platzhalter ?? '0,00'} />
                  case 'zahl':
                    return <MengeEingabe id={id} wert={(wert as number | null) ?? null} onWert={(w) => setze(f.name, w)} placeholder={f.platzhalter} />
                  case 'ganzzahl':
                    return (
                      <Eingabe
                        id={id}
                        type="number"
                        inputMode="numeric"
                        step={1}
                        placeholder={f.platzhalter}
                        value={wert === null || wert === undefined ? '' : String(wert)}
                        onChange={(e) => setze(f.name, e.target.value === '' ? null : Math.trunc(Number(e.target.value)))}
                      />
                    )
                  case 'datum':
                    return <Eingabe id={id} type="date" value={(wert as string) ?? ''} onChange={(e) => setze(f.name, e.target.value || null)} />
                  case 'datumzeit':
                    return <Eingabe id={id} type="datetime-local" value={(wert as string) ?? ''} onChange={(e) => setze(f.name, e.target.value || null)} />
                  default:
                    return (
                      <Eingabe
                        id={id}
                        type={f.art === 'email' ? 'email' : f.art === 'tel' ? 'tel' : 'text'}
                        placeholder={f.platzhalter}
                        value={(wert as string) ?? ''}
                        onChange={(e) => setze(f.name, e.target.value)}
                      />
                    )
                }
              }}
            </Feld>
          )
        })}
      </div>
      {zusatz}
      {meldung && (
        <Meldung variante="fehler" className="mt-4">
          {meldung}
        </Meldung>
      )}
      <DialogAktionen>
        {onAbbrechen && (
          <Knopf variante="sekundaer" onClick={onAbbrechen}>
            Abbrechen
          </Knopf>
        )}
        <Knopf type="submit" laedt={laedt}>
          {absenden}
        </Knopf>
      </DialogAktionen>
    </form>
  )
}
