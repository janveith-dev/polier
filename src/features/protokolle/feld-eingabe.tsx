import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Auswahl, Eingabe, Feld, Textfeld, eingabeKlassen } from '#/components/ui/eingabe'
import { cn } from '#/lib/cn'
import { zahlAusEingabe } from '#/lib/geld'
import { wertText, zahlText, type ProtokollFeld, type ProtokollWert } from './typen'

// Eingabeelemente fürs Ausfüllen auf der Baustelle: 48 px hoch, damit sie
// mit Handschuh und Daumen zu treffen sind, und 16 px Schrift, damit das
// iPhone beim Antippen nicht in die Seite zoomt.
const GROSS = 'h-12 text-base'

interface FeldEingabeProps {
  feld: ProtokollFeld
  wert: ProtokollWert | undefined
  /** undefined leert das Feld */
  onWert: (wert: ProtokollWert | undefined) => void
  onVerlassen: () => void
  /** Pflichtfeld, das beim Abschließen fehlte */
  fehlt?: boolean
}

export function FeldEingabe({ feld, wert, onWert, onVerlassen, fehlt }: FeldEingabeProps) {
  const rot = fehlt && 'border-fehler ring-2 ring-fehler/20'
  return (
    <Feld label={feld.label} pflicht={feld.pflicht} fehler={fehlt ? 'Pflichtfeld: Bitte ausfüllen.' : undefined}>
      {(id) => {
        switch (feld.typ) {
          case 'ja_nein':
            return <JaNein id={id} label={feld.label} wert={typeof wert === 'boolean' ? wert : undefined} onWert={onWert} onVerlassen={onVerlassen} fehlt={fehlt} />
          case 'zahl':
            return <ZahlFeld id={id} wert={typeof wert === 'number' ? wert : undefined} einheit={feld.einheit} onWert={onWert} onVerlassen={onVerlassen} className={rot || undefined} />
          case 'auswahl': {
            const gewaehlt = typeof wert === 'string' ? wert : ''
            const optionen = feld.optionen ?? []
            return (
              <Auswahl id={id} className={cn(GROSS, rot)} value={gewaehlt} onChange={(e) => onWert(e.target.value || undefined)} onBlur={onVerlassen}>
                <option value="">Bitte wählen</option>
                {/* Ein gespeicherter Wert bleibt wählbar, auch wenn er nicht (mehr) in der Liste steht. */}
                {gewaehlt && !optionen.includes(gewaehlt) && <option value={gewaehlt}>{gewaehlt}</option>}
                {optionen.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Auswahl>
            )
          }
          case 'datum':
            return <Eingabe id={id} type="date" className={cn(GROSS, rot)} value={typeof wert === 'string' ? wert : ''} onChange={(e) => onWert(e.target.value || undefined)} onBlur={onVerlassen} />
          case 'notiz':
            return <Textfeld id={id} rows={3} className={cn('text-base', rot)} value={typeof wert === 'string' ? wert : ''} onChange={(e) => onWert(e.target.value || undefined)} onBlur={onVerlassen} />
          default:
            return <TextZeile id={id} wert={typeof wert === 'string' ? wert : ''} onWert={onWert} onVerlassen={onVerlassen} className={rot || undefined} />
        }
      }}
    </Feld>
  )
}

/** Einzeiliger Text, der mit dem Inhalt wächst: So bleibt auch ein langer Eintrag auf dem Handy ganz lesbar. */
function TextZeile({
  id,
  wert,
  onWert,
  onVerlassen,
  className,
}: {
  id: string
  wert: string
  onWert: (wert: string | undefined) => void
  onVerlassen: () => void
  className?: string
}) {
  const feld = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const anpassen = () => {
      const element = feld.current
      if (!element) return
      element.style.height = 'auto'
      // scrollHeight zählt den Rahmen nicht mit.
      element.style.height = `${element.scrollHeight + 2}px`
    }
    anpassen()
    window.addEventListener('resize', anpassen)
    return () => window.removeEventListener('resize', anpassen)
  }, [wert])
  return (
    <textarea
      ref={feld}
      id={id}
      rows={1}
      className={cn(eingabeKlassen, 'h-auto min-h-12 resize-none overflow-hidden py-[11px] text-base leading-snug', className)}
      value={wert}
      // Eine Zeile bleibt eine Zeile: Für mehrere gibt es den Feldtyp Notiz.
      onChange={(e) => onWert(e.target.value.replace(/\s*\n\s*/g, ' ') || undefined)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onBlur={onVerlassen}
    />
  )
}

/** Zwei große Knöpfe. Ein zweiter Tipp auf die gewählte Antwort nimmt sie zurück. */
function JaNein({
  id,
  label,
  wert,
  onWert,
  onVerlassen,
  fehlt,
}: {
  id: string
  label: string
  wert: boolean | undefined
  onWert: (wert: boolean | undefined) => void
  onVerlassen: () => void
  fehlt?: boolean
}) {
  const knopf = (antwort: boolean, text: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={wert === antwort}
      onClick={() => {
        onWert(wert === antwort ? undefined : antwort)
        // Kein Tippen, kein Fokuswechsel: gleich speichern.
        onVerlassen()
      }}
      className={cn(
        'h-12 rounded-knopf border text-base font-semibold transition-colors',
        wert === antwort ? 'border-graphit bg-graphit text-white' : cn('bg-white text-graphit hover:bg-beton', fehlt ? 'border-fehler' : 'border-linie-stark'),
      )}
    >
      {text}
    </button>
  )
  return (
    <div id={id} role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
      {knopf(true, 'Ja')}
      {knopf(false, 'Nein')}
    </div>
  )
}

/** Zahl mit Komma, die Einheit steht fest daneben. Formatiert wird erst beim Verlassen. */
function ZahlFeld({
  id,
  wert,
  einheit,
  onWert,
  onVerlassen,
  className,
}: {
  id: string
  wert: number | undefined
  einheit?: string
  onWert: (wert: number | undefined) => void
  onVerlassen: () => void
  className?: string
}) {
  const [text, setText] = useState(wert === undefined ? '' : zahlText(wert))
  const [fokus, setFokus] = useState(false)
  useEffect(() => {
    if (!fokus) setText(wert === undefined ? '' : zahlText(wert))
  }, [wert, fokus])
  const ungueltig = text.trim() !== '' && zahlAusEingabe(text) === null
  return (
    <>
      <div className="flex">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className={cn(eingabeKlassen, GROSS, 'zahl min-w-0 flex-1 text-right', einheit && 'rounded-r-none', className)}
          value={text}
          aria-invalid={ungueltig || undefined}
          onFocus={(e) => {
            setFokus(true)
            e.currentTarget.select()
          }}
          onChange={(e) => {
            setText(e.target.value)
            const zahl = zahlAusEingabe(e.target.value)
            if (zahl !== null) onWert(zahl)
            else if (e.target.value.trim() === '') onWert(undefined)
          }}
          onBlur={() => {
            setFokus(false)
            onVerlassen()
          }}
        />
        {einheit && (
          <span className="flex h-12 min-w-14 shrink-0 items-center justify-center rounded-r-knopf border border-l-0 border-linie-stark bg-beton px-3 text-grau">{einheit}</span>
        )}
      </div>
      {ungueltig && fokus && <p className="text-sm text-fehler">Das ist keine Zahl. Beispiel: 6,5</p>}
    </>
  )
}

/** Dieselben Felder zum Lesen, wenn das Protokoll abgeschlossen ist. */
export function FeldAnzeige({ feld, wert }: { feld: ProtokollFeld; wert: ProtokollWert | undefined }) {
  const text = wertText(feld, wert)
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <dt className="text-grau">{feld.label}</dt>
      <dd className={cn('break-words font-semibold', feld.typ === 'notiz' && 'whitespace-pre-wrap font-normal', feld.typ === 'zahl' && text && 'zahl font-medium')}>
        {text || <span className="font-normal text-grau-hell">–</span>}
      </dd>
    </div>
  )
}
