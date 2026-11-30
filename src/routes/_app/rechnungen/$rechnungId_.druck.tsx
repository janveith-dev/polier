import { createFileRoute } from '@tanstack/react-router'
import { Seitenkopf } from '#/components/ui/bausteine'

// Platzhalter, wird durch das Modul ersetzt.
export const Route = createFileRoute('/_app/rechnungen/$rechnungId_/druck')({ component: () => <Seitenkopf titel="Druck" /> })
