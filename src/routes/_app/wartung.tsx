import { createFileRoute } from '@tanstack/react-router'
import { Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { AnlagenReiter } from '#/features/wartung/anlagen'
import { VertraegeReiter } from '#/features/wartung/vertraege'
import { vertraegeAbfrage } from '#/features/wartung/abfragen'

type WartungReiter = 'vertraege' | 'anlagen'
const REITER: WartungReiter[] = ['vertraege', 'anlagen']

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
      <Seitenkopf titel="Wartung" untertitel="Wartungsverträge und Anlagen" />
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert }, replace: true })}
        werte={[
          { wert: 'vertraege', label: 'Verträge' },
          { wert: 'anlagen', label: 'Anlagen' },
        ]}
      />
      {reiter === 'vertraege' && <VertraegeReiter />}
      {reiter === 'anlagen' && <AnlagenReiter />}
    </>
  )
}
