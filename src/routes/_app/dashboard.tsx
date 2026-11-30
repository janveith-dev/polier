import { createFileRoute } from '@tanstack/react-router'
import { useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/dashboard')({ component: Dashboard })

function Dashboard() {
  const { betrieb } = useKontext()
  return <h1>Übersicht {betrieb.name}</h1>
}
