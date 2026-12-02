import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Laden } from '#/components/ui/bausteine'
import { vorlageAbfrage } from '#/features/protokolle/abfragen'
import { VorlageEditor } from '#/features/protokolle/vorlage-editor'
import { nurBuero } from '#/lib/kontext'

// Eine Vorlage anlegen (/protokolle/vorlagen/neu) oder bearbeiten. Eine eigene
// Seite statt eines Dialogs: Auf dem Handy braucht die Felderliste den Platz.
export const Route = createFileRoute('/_app/protokolle/vorlagen/$vorlageId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) => (params.vorlageId === 'neu' ? null : context.queryClient.ensureQueryData(vorlageAbfrage(params.vorlageId))),
  component: VorlageSeite,
})

function VorlageSeite() {
  const { vorlageId } = Route.useParams()
  const neu = vorlageId === 'neu'
  const { data: vorlage } = useQuery({ ...vorlageAbfrage(vorlageId), enabled: !neu })
  if (neu) return <VorlageEditor key="neu" />
  if (!vorlage) return <Laden />
  return <VorlageEditor key={vorlage.id} vorlage={vorlage} />
}
