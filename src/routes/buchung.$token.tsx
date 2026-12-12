import { createFileRoute } from '@tanstack/react-router'
import { buchungAnsichtAbfrage } from '#/features/buchung/oeffentlich'
import { BuchungVerwalten } from '#/features/buchung/buchung-verwalten'

// Der Kunde sieht seinen Termin und sagt ihn bei Bedarf ab. Der Link ist das Passwort.
export const Route = createFileRoute('/buchung/$token')({
  ssr: false,
  head: () => ({ meta: [{ title: 'Ihr Termin – Polier' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(buchungAnsichtAbfrage(params.token)),
  component: Seite,
})

function Seite() {
  const { token } = Route.useParams()
  return <BuchungVerwalten token={token} />
}
