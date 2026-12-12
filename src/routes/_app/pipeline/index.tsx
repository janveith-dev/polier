import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Filter, Plus } from 'lucide-react'
import { Karte, Laden, Leer, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { anfragenAbfrage } from '#/features/anfragen/abfragen'
import { AnfrageDialog } from '#/features/anfragen/anfrage-dialog'
import { Auswertung } from '#/features/anfragen/auswertung'
import { Brett } from '#/features/anfragen/brett'
import { pipelineSumme } from '#/features/anfragen/chance'
import { nurBuero, useKontext } from '#/lib/kontext'
import { euro } from '#/lib/geld'

export const Route = createFileRoute('/_app/pipeline/')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(anfragenAbfrage),
  component: Pipeline,
})

function Pipeline() {
  const { abo } = useKontext()
  const { data: anfragen, isPending } = useQuery(anfragenAbfrage)
  const [neu, setNeu] = useState(false)

  const offene = (anfragen ?? []).filter((a) => a.status !== 'gewonnen' && a.status !== 'verloren')
  const summe = pipelineSumme(offene)

  return (
    <>
      <Seitenkopf
        titel="Pipeline"
        untertitel={
          anfragen && anfragen.length > 0 ? (
            <>
              {offene.length} offen · <span className="zahl">{euro(summe.wert)}</span> in der Pipeline
              {summe.wert > 0 && (
                <>
                  {' '}
                  · gewichtet <span className="zahl">{euro(summe.gewichtet)}</span>
                </>
              )}
            </>
          ) : (
            'Jede Anfrage landet an einem Ort. Und keine bleibt liegen.'
          )
        }
        aktionen={
          abo.schreibbar && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neue Anfrage
            </Knopf>
          )
        }
      />

      {isPending ? (
        <Laden />
      ) : !anfragen || anfragen.length === 0 ? (
        <Karte>
          <Leer
            icon={Filter}
            titel="Noch keine Anfragen"
            text="Trag die erste Anfrage ein, egal ob sie per Telefon, Mail oder über den Gartenzaun kam. Von hier aus wird sie Termin, Angebot und Auftrag."
            aktion={abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Erste Anfrage anlegen</Knopf>}
          />
        </Karte>
      ) : (
        <>
          <Brett anfragen={anfragen} schreibbar={abo.schreibbar} />
          <Auswertung anfragen={anfragen} />
        </>
      )}

      {/* Nach dem Anlegen bleibt man auf dem Brett: Oft kommen mehrere Anfragen hintereinander. */}
      <AnfrageDialog offen={neu} onOffen={setNeu} />
    </>
  )
}
