import { createFileRoute } from '@tanstack/react-router'
import { Seitenkopf } from '#/components/ui/bausteine'
import { nurAdmin } from '#/lib/kontext'

export type EinstellungenReiter = 'betrieb' | 'mitarbeiter' | 'nummern' | 'abo'
const REITER: EinstellungenReiter[] = ['betrieb', 'mitarbeiter', 'nummern', 'abo']

// Platzhalter, wird durch das Modul ersetzt.
export const Route = createFileRoute('/_app/einstellungen')({
  validateSearch: (s: Record<string, unknown>): { reiter?: EinstellungenReiter } => ({
    reiter: REITER.includes(s.reiter as EinstellungenReiter) ? (s.reiter as EinstellungenReiter) : undefined,
  }),
  beforeLoad: nurAdmin,
  component: () => <Seitenkopf titel="Einstellungen" />,
})
