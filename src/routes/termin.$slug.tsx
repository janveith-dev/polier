import { createFileRoute } from '@tanstack/react-router'
import { buchungSeiteAbfrage } from '#/features/buchung/oeffentlich'
import { TerminSeite } from '#/features/buchung/termin-seite'

// Öffentliche Terminbuchung eines Betriebs, ohne Konto. Der Kurzname in der
// Adresse bestimmt den Betrieb.
export const Route = createFileRoute('/termin/$slug')({
  ssr: false,
  head: () => ({ meta: [{ title: 'Termin buchen – Polier' }] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(buchungSeiteAbfrage(params.slug)),
  component: Seite,
})

function Seite() {
  const { slug } = Route.useParams()
  return <TerminSeite slug={slug} />
}
