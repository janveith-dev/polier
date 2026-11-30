import { createFileRoute } from '@tanstack/react-router'
import { Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { AnlagenReiter } from '#/features/wartung/anlagen'
import { GewaehrleistungReiter } from '#/features/wartung/gewaehrleistung'
import { VertraegeReiter } from '#/features/wartung/vertraege'
import { vertraegeAbfrage } from '#/features/wartung/abfragen'

type WartungReiter = 'vertraege' | 'anlagen' | 'gewaehrleistung'
const REITER: WartungReiter[] = ['vertraege', 'anlagen', 'gewaehrleistung']

export const Route = createFileRoute('/_app/wartung')({
  validateSearch: (s: Record<string, unknown>): { reiter?: WartungReiter } => ({
    reiter: REITER.includes(s.reiter as WartungReiter) ? (s.reiter as WartungReiter) : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(vertraegeAbfrage),
  component: Wartung,
})

function Wartung() {
  const { reiter = 'vertraege' } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <>
      <Seitenkopf titel="Wartung" untertitel="Verträge, Anlagen und Gewährleistungsfristen" />
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert }, replace: true })}
        werte={[
          { wert: 'vertraege', label: 'Verträge' },
          { wert: 'anlagen', label: 'Anlagen' },
          { wert: 'gewaehrleistung', label: 'Gewährleistung' },
        ]}
      />
      {reiter === 'vertraege' && <VertraegeReiter />}
      {reiter === 'anlagen' && <AnlagenReiter />}
      {reiter === 'gewaehrleistung' && <GewaehrleistungReiter />}
    </>
  )
}
