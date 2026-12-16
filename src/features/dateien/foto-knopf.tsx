import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { toast } from 'sonner'
import { Knopf } from '#/components/ui/knopf'
import { neueKennung, pufferAusfuehren } from '#/features/zeiten/puffer-speicher'
import { useKontext } from '#/lib/kontext'
import type { FotoBezug } from '#/lib/puffer'
import { MAX_BYTES, verkleinern } from './abfragen'

/**
 * Foto direkt aufnehmen und am Datensatz ablegen. Auf dem Handy geht die
 * Kamera auf, am Rechner die Dateiauswahl. Wer aus der Galerie wählen will,
 * nimmt die Fotos am Datensatz selbst.
 *
 * Ohne Netz bleibt das Foto auf dem Gerät und wird nachgeladen, sobald es
 * wieder geht (Zwischenspeicher, siehe #/lib/puffer).
 */
export function FotoKnopf({ bezug, bezugId, ziel }: { bezug: FotoBezug; bezugId: string; /** „am Auftrag“, für die Rückmeldung */ ziel: string }) {
  const { betrieb, abo, mitarbeiter } = useKontext()
  const queryClient = useQueryClient()
  const eingabe = useRef<HTMLInputElement>(null)

  const aufnehmen = useMutation({
    // Ohne Netz würde die Mutation sonst warten, bis es wieder da ist. Genau dann soll der Puffer greifen.
    networkMode: 'always',
    mutationFn: async (dateien: File[]) => {
      let gespeichert = 0
      let gemerkt = 0
      const fehler: string[] = []
      for (const datei of dateien) {
        try {
          if (!datei.type.startsWith('image/')) throw new Error(`„${datei.name}“ ist kein Bild.`)
          const { blob, name, mime } = await verkleinern(datei)
          if (blob.size > MAX_BYTES) throw new Error(`„${datei.name}“ ist größer als 25 MB.`)
          const wie = await pufferAusfuehren(
            mitarbeiter.id,
            { art: 'foto_anlegen', id: neueKennung(), werte: { betrieb_id: betrieb.id, bezug, bezug_id: bezugId, name: name.slice(-200), mime, groesse: blob.size } },
            blob,
          )
          if (wie === 'ok') gespeichert += 1
          else gemerkt += 1
        } catch (e) {
          fehler.push(e instanceof Error ? e.message : `„${datei.name}“ ließ sich nicht speichern.`)
        }
      }
      if (gespeichert > 0) await queryClient.invalidateQueries({ queryKey: ['dateien', bezug, bezugId] })
      return { gespeichert, gemerkt, fehler }
    },
    onSuccess: ({ gespeichert, gemerkt, fehler }) => {
      if (gespeichert > 0) toast.success(gespeichert === 1 ? `Foto ${ziel} gespeichert` : `${gespeichert} Fotos ${ziel} gespeichert`)
      if (gemerkt > 0) toast.success(gemerkt === 1 ? 'Foto gemerkt. Kein Netz: Polier lädt es nach.' : `${gemerkt} Fotos gemerkt. Kein Netz: Polier lädt sie nach.`, { duration: 6000 })
      if (fehler.length > 0) toast.error(fehler.join(' '), { duration: 8000 })
    },
    onError: (e) => toast.error(e.message, { duration: 8000 }),
  })

  function gewaehlt(liste: FileList | null) {
    if (!liste || liste.length === 0) return
    aufnehmen.mutate([...liste])
    // Dasselbe Bild soll sich danach noch einmal wählen lassen.
    if (eingabe.current) eingabe.current.value = ''
  }

  if (!abo.schreibbar) return null
  return (
    <>
      <Knopf variante="sekundaer" onClick={() => eingabe.current?.click()} laedt={aufnehmen.isPending}>
        {!aufnehmen.isPending && <Camera className="h-4 w-4" />}
        Foto
      </Knopf>
      <input ref={eingabe} type="file" accept="image/*" capture="environment" multiple className="sr-only" tabIndex={-1} aria-label={`Foto aufnehmen und ${ziel} speichern`} onChange={(e) => gewaehlt(e.target.files)} />
    </>
  )
}
