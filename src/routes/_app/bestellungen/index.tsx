import { createFileRoute } from '@tanstack/react-router'
import { Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { bestellungenAbfrage } from '#/features/einkauf/abfragen'
import { BestellungenReiter } from '#/features/einkauf/bestellungen-reiter'
import { LagerReiter } from '#/features/einkauf/lager-reiter'
import { LieferantenReiter } from '#/features/einkauf/lieferanten-reiter'
import { nurBuero } from '#/lib/kontext'

type EinkaufReiter = 'bestellungen' | 'lager' | 'lieferanten'
const REITER: EinkaufReiter[] = ['bestellungen', 'lager', 'lieferanten']

export const Route = createFileRoute('/_app/bestellungen/')({
  validateSearch: (s: Record<string, unknown>): { reiter?: EinkaufReiter } => ({
    reiter: REITER.includes(s.reiter as EinkaufReiter) ? (s.reiter as EinkaufReiter) : undefined,
  }),
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(bestellungenAbfrage),
  component: Einkauf,
})

function Einkauf() {
  const { reiter = 'bestellungen' } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <>
      <Seitenkopf titel="Bestellungen" untertitel="Material bestellen, Wareneingang buchen, Lager im Blick" />
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert }, replace: true })}
        werte={[
          { wert: 'bestellungen', label: 'Bestellungen' },
          { wert: 'lager', label: 'Lager' },
          { wert: 'lieferanten', label: 'Lieferanten' },
        ]}
      />
      {reiter === 'bestellungen' && <BestellungenReiter />}
      {reiter === 'lager' && <LagerReiter />}
      {reiter === 'lieferanten' && <LieferantenReiter />}
    </>
  )
}
