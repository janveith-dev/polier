import { useEffect, useRef, useState } from 'react'
import { PenLine } from 'lucide-react'
import { toast } from 'sonner'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Unterschrift, type UnterschriftHandle } from '#/features/portal/unterschrift'
import { cn } from '#/lib/cn'
import { UNTERSCHRIFT_MAX_ZEICHEN } from './abfragen'

interface UnterschriftFeldProps {
  /** "Monteur" oder "Kunde" */
  rolle: string
  name: string
  onName: (name: string) => void
  /** PNG als Data-URL */
  bild: string | null
  onBild: (bild: string | null) => void
  onVerlassen: () => void
  /** nur ansehen */
  gesperrt: boolean
  hinweis?: string
  nameFehlt?: boolean
  namePflicht?: boolean
}

/**
 * Name und Unterschrift einer Person. Gezeichnet wird mit dem
 * Unterschriftsfeld aus dem Kundenportal; nach jedem Strich wird das Bild
 * übernommen. Eine gespeicherte Unterschrift steht als Bild da, bis jemand
 * neu unterschreibt.
 */
export function UnterschriftFeld({ rolle, name, onName, bild, onBild, onVerlassen, gesperrt, hinweis, nameFehlt, namePflicht }: UnterschriftFeldProps) {
  const feld = useRef<UnterschriftHandle>(null)
  // Was hier gerade gezeichnet wurde. Kommt ein anderes Bild von außen, zeigen wir das.
  const gezeichnet = useRef<string | null>(null)
  const [zeichnen, setZeichnen] = useState(bild === null)

  useEffect(() => {
    if (bild !== null && bild !== gezeichnet.current) setZeichnen(false)
    if (bild === null) setZeichnen(true)
  }, [bild])

  function uebernehmen() {
    const png = feld.current?.bild() ?? null
    if (png === null || png === gezeichnet.current) return
    if (png.length > UNTERSCHRIFT_MAX_ZEICHEN) {
      toast.error('Die Unterschrift ist zu groß zum Speichern. Bitte noch einmal mit weniger Strichen unterschreiben.')
      return
    }
    gezeichnet.current = png
    onBild(png)
    onVerlassen()
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h4 className="font-display text-[17px] font-semibold">{rolle}</h4>
      {gesperrt ? (
        <div>
          <div className="eyebrow">Name</div>
          <div className="mt-0.5 break-words font-semibold">{name.trim() || <span className="font-normal text-grau-hell">–</span>}</div>
        </div>
      ) : (
        <Feld label="Name" pflicht={namePflicht} fehler={nameFehlt ? 'Ohne Namen kein Abschluss.' : undefined}>
          {(id) => (
            <Eingabe
              id={id}
              className={cn('h-12 text-base', nameFehlt && 'border-fehler ring-2 ring-fehler/20')}
              value={name}
              autoComplete="off"
              onChange={(e) => onName(e.target.value)}
              onBlur={onVerlassen}
              placeholder="Vor- und Nachname"
            />
          )}
        </Feld>
      )}

      {gesperrt || !zeichnen ? (
        <div>
          <div className="flex h-40 items-center justify-center rounded-knopf border border-linie bg-white">
            {bild ? <img src={bild} alt={`Unterschrift ${rolle}${name.trim() ? `: ${name.trim()}` : ''}`} className="max-h-full max-w-full" /> : <span className="text-sm text-grau-hell">Nicht unterschrieben</span>}
          </div>
          {!gesperrt && (
            <button type="button" onClick={() => setZeichnen(true)} className="mt-1.5 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-grau hover:text-graphit">
              <PenLine className="h-4 w-4" strokeWidth={1.7} />
              Neu unterschreiben
            </button>
          )}
        </div>
      ) : (
        <div>
          {/* pointerup steigt vom Zeichenfeld hierher auf: Nach jedem Strich das Bild übernehmen. */}
          <div onPointerUp={uebernehmen} onPointerCancel={uebernehmen}>
            <Unterschrift
              ref={feld}
              onGeaendert={(leer) => {
                if (!leer) return
                gezeichnet.current = null
                onBild(null)
                onVerlassen()
              }}
            />
          </div>
          {bild !== null && bild !== gezeichnet.current && (
            <button type="button" onClick={() => setZeichnen(false)} className="mt-1.5 inline-flex min-h-9 items-center text-sm font-semibold text-grau hover:text-graphit">
              Bisherige Unterschrift behalten
            </button>
          )}
        </div>
      )}
      {hinweis && !gesperrt && <p className="text-sm text-grau">{hinweis}</p>}
    </div>
  )
}
