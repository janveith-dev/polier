import { createFileRoute } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { AngebotBlatt } from '#/features/angebote/angebot-blatt'
import { angebotAbfrage, angebotPositionenAbfrage } from '#/features/angebote/abfragen'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/angebote/$angebotId_/druck')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(angebotAbfrage(params.angebotId)),
      context.queryClient.ensureQueryData(angebotPositionenAbfrage(params.angebotId)),
    ]),
  component: AngebotDruck,
})

function AngebotDruck() {
  const { angebotId } = Route.useParams()
  const { betrieb } = useKontext()
  const { data: angebot } = useSuspenseQuery(angebotAbfrage(angebotId))
  const { data: positionen } = useSuspenseQuery(angebotPositionenAbfrage(angebotId))
  const kunde = angebot.kunden
  return (
    <>
      <div className="nicht-drucken">
        <Seitenkopf
          titel="Druckansicht"
          zurueck={{ to: '/angebote/$angebotId', params: { angebotId } }}
          untertitel="Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen."
          aktionen={
            <Knopf onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Drucken oder als PDF speichern
            </Knopf>
          }
        />
      </div>
      <AngebotBlatt
        angebot={angebot}
        absender={betrieb}
        empfaenger={{
          name: kunde?.anzeigename,
          zusatz: kunde?.firma && (kunde.vorname || kunde.nachname) ? [kunde.anrede, kunde.vorname, kunde.nachname].filter(Boolean).join(' ') : null,
          strasse: kunde?.strasse,
          plz: kunde?.plz,
          ort: kunde?.ort,
        }}
        positionen={positionen}
      />
    </>
  )
}
