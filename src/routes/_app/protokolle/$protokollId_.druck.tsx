import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { dateienAbfrage, istBild } from '#/features/dateien/abfragen'
import { protokollAbfrage, protokollStatus } from '#/features/protokolle/abfragen'
import { ProtokollBlatt } from '#/features/protokolle/protokoll-blatt'
import { useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/protokolle/$protokollId_/druck')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(protokollAbfrage(params.protokollId)),
  component: ProtokollDruck,
})

function ProtokollDruck() {
  const { protokollId } = Route.useParams()
  const { betrieb } = useKontext()
  const { data: protokoll } = useSuspenseQuery(protokollAbfrage(protokollId))
  const { data: dateien = [], isPending } = useQuery(dateienAbfrage('protokoll', protokollId))
  const fotos = dateien.filter((d) => istBild(d.mime) && d.url)
  const entwurf = protokollStatus(protokoll.status) === 'entwurf'

  return (
    <>
      <div className="nicht-drucken">
        <Seitenkopf
          titel="Druckansicht"
          zurueck={{ to: '/protokolle/$protokollId', params: { protokollId } }}
          untertitel={
            entwurf
              ? 'Das Protokoll ist noch ein Entwurf und so auch gekennzeichnet. Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen.'
              : 'Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen.'
          }
          aktionen={
            <Knopf onClick={() => window.print()} disabled={isPending}>
              <Printer className="h-4 w-4" />
              Drucken / als PDF speichern
            </Knopf>
          }
        />
      </div>
      <ProtokollBlatt protokoll={protokoll} absender={betrieb} fotos={fotos} />
    </>
  )
}
