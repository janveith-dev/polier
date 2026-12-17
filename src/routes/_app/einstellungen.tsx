import { createFileRoute } from '@tanstack/react-router'
import { Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { AboReiter } from '#/features/einstellungen/abo-reiter'
import { BetriebReiter } from '#/features/einstellungen/betrieb-reiter'
import { FelderReiter } from '#/features/einstellungen/felder-reiter'
import { KostenReiter } from '#/features/einstellungen/kosten-reiter'
import { MitarbeiterReiter } from '#/features/einstellungen/mitarbeiter-reiter'
import { NummernReiter } from '#/features/einstellungen/nummern-reiter'
import { PostausgangReiter } from '#/features/mail/postausgang-reiter'
import { TextbausteineReiter } from '#/features/einstellungen/textbausteine-reiter'
import { nurAdmin, useKontext } from '#/lib/kontext'

export type EinstellungenReiter = 'betrieb' | 'mitarbeiter' | 'kosten' | 'nummern' | 'textbausteine' | 'felder' | 'mails' | 'abo'
const REITER: EinstellungenReiter[] = ['betrieb', 'mitarbeiter', 'kosten', 'nummern', 'textbausteine', 'felder', 'mails', 'abo']

export const Route = createFileRoute('/_app/einstellungen')({
  validateSearch: (s: Record<string, unknown>): { reiter?: EinstellungenReiter } => ({
    reiter: REITER.includes(s.reiter as EinstellungenReiter) ? (s.reiter as EinstellungenReiter) : undefined,
  }),
  beforeLoad: nurAdmin,
  component: Einstellungen,
})

function Einstellungen() {
  const { reiter = 'betrieb' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { betrieb } = useKontext()

  return (
    <>
      <Seitenkopf titel="Einstellungen" untertitel={betrieb.name} />
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert }, replace: true })}
        werte={[
          { wert: 'betrieb', label: 'Betrieb' },
          { wert: 'mitarbeiter', label: 'Mitarbeiter' },
          { wert: 'kosten', label: 'Kostensätze' },
          { wert: 'nummern', label: 'Nummernkreise' },
          { wert: 'textbausteine', label: 'Textbausteine' },
          { wert: 'felder', label: 'Eigene Felder' },
          { wert: 'mails', label: 'E-Mails' },
          { wert: 'abo', label: 'Abo' },
        ]}
      />
      {reiter === 'betrieb' && <BetriebReiter />}
      {reiter === 'mitarbeiter' && <MitarbeiterReiter />}
      {reiter === 'kosten' && <KostenReiter />}
      {reiter === 'nummern' && <NummernReiter />}
      {reiter === 'textbausteine' && <TextbausteineReiter />}
      {reiter === 'felder' && <FelderReiter />}
      {reiter === 'mails' && <PostausgangReiter />}
      {reiter === 'abo' && <AboReiter />}
    </>
  )
}
