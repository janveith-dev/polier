import { useRef } from 'react'
import { Camera } from 'lucide-react'
import { toast } from 'sonner'
import { Knopf } from '#/components/ui/knopf'
import { useKontext } from '#/lib/kontext'
import { useDateienHochladen, type DateiBezug } from './abfragen'

/**
 * Foto direkt aufnehmen und am Datensatz ablegen. Auf dem Handy geht die
 * Kamera auf, am Rechner die Dateiauswahl. Wer aus der Galerie wählen will,
 * nimmt die Fotos am Datensatz selbst.
 */
export function FotoKnopf({ bezug, bezugId, ziel }: { bezug: DateiBezug; bezugId: string; /** „am Auftrag“, für die Rückmeldung */ ziel: string }) {
  const { betrieb, abo } = useKontext()
  const hochladen = useDateienHochladen(bezug, bezugId, betrieb.id)
  const eingabe = useRef<HTMLInputElement>(null)

  function gewaehlt(liste: FileList | null) {
    if (!liste || liste.length === 0) return
    hochladen.mutate([...liste], {
      onSuccess: (anzahl) => toast.success(anzahl === 1 ? `Foto ${ziel} gespeichert` : `${anzahl} Fotos ${ziel} gespeichert`),
      onError: (e) => toast.error(e.message, { duration: 8000 }),
    })
    // Dasselbe Bild soll sich danach noch einmal wählen lassen.
    if (eingabe.current) eingabe.current.value = ''
  }

  if (!abo.schreibbar) return null
  return (
    <>
      <Knopf variante="sekundaer" onClick={() => eingabe.current?.click()} laedt={hochladen.isPending}>
        {!hochladen.isPending && <Camera className="h-4 w-4" />}
        Foto
      </Knopf>
      <input ref={eingabe} type="file" accept="image/*" capture="environment" multiple className="sr-only" tabIndex={-1} aria-label={`Foto aufnehmen und ${ziel} speichern`} onChange={(e) => gewaehlt(e.target.files)} />
    </>
  )
}
