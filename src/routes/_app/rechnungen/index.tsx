import { createFileRoute } from '@tanstack/react-router'
import { Seitenkopf } from '#/components/ui/bausteine'

// Platzhalter, wird durch das Modul ersetzt.
export const Route = createFileRoute('/_app/rechnungen/')({ component: () => <Seitenkopf titel="Rechnungen" /> })
