import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { daten, supabase } from '#/lib/supabase'
import { anschrift, datumZeit, lokalDatumZeit } from '#/lib/format'
import type { Anfrage } from './abfragen'

type AnfrageMitKunde = Anfrage & { kunden: { strasse: string | null; plz: string | null; ort: string | null } | null }

/**
 * Besichtigungstermin einer Anfrage. Der Termin steht an der Anfrage und
 * zusätzlich als Eintrag auf der Plantafel, beim Zuständigen, wenn es einen gibt.
 */
export function Besichtigung({ anfrage, schreibbar }: { anfrage: AnfrageMitKunde; schreibbar: boolean }) {
  const queryClient = useQueryClient()
  const [wert, setWert] = useState(lokalDatumZeit(anfrage.besichtigung_am))
  useEffect(() => setWert(lokalDatumZeit(anfrage.besichtigung_am)), [anfrage.besichtigung_am])

  const fertig = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: ['anfragen'] }), queryClient.invalidateQueries({ queryKey: ['termine'] })])

  const setzen = useMutation({
    mutationFn: async () => {
      const beginn = new Date(wert)
      if (Number.isNaN(beginn.getTime())) throw new Error('Wähle Datum und Uhrzeit.')
      const ende = new Date(beginn.getTime() + 60 * 60 * 1000)
      const felder = {
        titel: `Besichtigung: ${anfrage.titel}`,
        beginn: beginn.toISOString(),
        ende: ende.toISOString(),
        ort: anfrage.ort ?? ((anfrage.kunden && anschrift(anfrage.kunden)) || null),
        kunde_id: anfrage.kunde_id,
      }
      const vorhanden = daten(await supabase.from('termine').select('id').eq('anfrage_id', anfrage.id).eq('art', 'besichtigung').limit(1))
      if (vorhanden.length > 0) {
        daten(await supabase.from('termine').update(felder).eq('id', vorhanden[0].id).select('id'))
      } else {
        const termin = daten(await supabase.from('termine').insert({ ...felder, art: 'besichtigung', anfrage_id: anfrage.id }).select('id').single())
        if (anfrage.zustaendig_id) {
          daten(await supabase.from('termin_mitarbeiter').insert({ termin_id: termin.id, mitarbeiter_id: anfrage.zustaendig_id }).select('termin_id'))
        }
      }
      daten(
        await supabase
          .from('anfragen')
          // Eine neue Anfrage rückt mit dem Termin eine Spalte weiter.
          .update({ besichtigung_am: beginn.toISOString(), ...(anfrage.status === 'anfrage' ? { status: 'besichtigung' as const } : {}) })
          .eq('id', anfrage.id)
          .select('id'),
      )
    },
    onSuccess: () => {
      toast.success('Termin steht. Er ist auch auf der Plantafel.')
      return fertig()
    },
    onError: (e) => toast.error(e.message),
  })

  const entfernen = useMutation({
    mutationFn: async () => {
      daten(await supabase.from('termine').delete().eq('anfrage_id', anfrage.id).eq('art', 'besichtigung').select('id'))
      daten(await supabase.from('anfragen').update({ besichtigung_am: null }).eq('id', anfrage.id).select('id'))
    },
    onSuccess: () => {
      toast.success('Termin entfernt')
      return fertig()
    },
    onError: (e) => toast.error(e.message),
  })

  const geaendert = wert !== lokalDatumZeit(anfrage.besichtigung_am)

  return (
    <Karte>
      <KartenKopf titel="Besichtigung" />
      <div className="p-5">
        {anfrage.besichtigung_am ? (
          <p className="mb-3 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-grau" strokeWidth={1.7} />
            <span className="zahl font-semibold">{datumZeit(anfrage.besichtigung_am)}</span>
          </p>
        ) : (
          <p className="mb-3 text-grau">Noch kein Termin. Erst ansehen, dann anbieten.</p>
        )}
        {schreibbar && (
          <div className="flex flex-wrap gap-2">
            <Eingabe type="datetime-local" value={wert} onChange={(e) => setWert(e.target.value)} className="w-auto min-w-52 flex-1 sm:flex-none" aria-label="Datum und Uhrzeit der Besichtigung" />
            <Knopf variante="sekundaer" disabled={!wert || !geaendert} laedt={setzen.isPending} onClick={() => setzen.mutate()}>
              {anfrage.besichtigung_am ? 'Termin ändern' : 'Termin setzen'}
            </Knopf>
            {anfrage.besichtigung_am && (
              <Knopf variante="still" laedt={entfernen.isPending} onClick={() => entfernen.mutate()}>
                Entfernen
              </Knopf>
            )}
          </div>
        )}
      </div>
    </Karte>
  )
}
