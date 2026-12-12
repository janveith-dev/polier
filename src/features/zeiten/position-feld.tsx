import { useQuery } from '@tanstack/react-query'
import { Auswahl, Feld } from '#/components/ui/eingabe'
import { cn } from '#/lib/cn'
import { auftragPositionenAbfrage, type AuftragPosition } from './abfragen'
import { zeitPositionen } from './freigabe'

interface PositionFeldProps {
  /** leer: kein Auftrag gewählt */
  auftragId: string
  wert: string
  onWert: (positionId: string) => void
  className?: string
  /** größere Tippfläche, für die Stempeluhr */
  gross?: boolean
}

/**
 * Auswahl der Angebotsposition, auf die eine Zeit gebucht wird. Freiwillig.
 * Erscheint nur, wenn ein Auftrag gewählt ist und er Positionen hat.
 */
export function PositionFeld({ auftragId, wert, onWert, className, gross }: PositionFeldProps) {
  const { data: alle, isSuccess } = useQuery({ ...auftragPositionenAbfrage(auftragId), enabled: auftragId !== '' })
  const positionen = zeitPositionen(alle ?? [], wert)
  if (!auftragId || positionen.length === 0) return null

  const angebote = [...new Set(positionen.map((p) => p.angebot_nummer))]
  const option = (p: AuftragPosition) => (
    <option key={p.id} value={p.id}>
      {p.kurztext}
    </option>
  )

  return (
    <Feld label="Position" hinweis="Freiwillig. So sieht das Büro, wofür die Stunden waren." className={className}>
      {(id) => (
        <Auswahl id={id} value={wert} onChange={(e) => onWert(e.target.value)} className={cn(gross && 'h-12 text-base')}>
          <option value="">Keine Position</option>
          {/* Eine früher gewählte Position, die es im Auftrag nicht mehr gibt, bleibt stehen, bis jemand sie ändert. */}
          {wert && isSuccess && !positionen.some((p) => p.id === wert) && <option value={wert}>Position nicht mehr im Auftrag</option>}
          {angebote.length > 1
            ? angebote.map((nummer) => (
                <optgroup key={nummer} label={nummer}>
                  {positionen.filter((p) => p.angebot_nummer === nummer).map(option)}
                </optgroup>
              ))
            : positionen.map(option)}
        </Auswahl>
      )}
    </Feld>
  )
}
