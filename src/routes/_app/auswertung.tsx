import { useMemo } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl } from '#/components/ui/eingabe'
import { AuftraegeAnsicht } from '#/features/auswertung/auftraege'
import { KundenAnsicht } from '#/features/auswertung/kunden'
import { StundenAnsicht } from '#/features/auswertung/stunden'
import { VerlaufAnsicht } from '#/features/auswertung/verlauf'
import { ZEITRAEUME, zeitraum, type Zeitraum } from '#/features/nachkalkulation/rechnen'
import { nurBuero } from '#/lib/kontext'

const WAHL = Object.keys(ZEITRAEUME) as Zeitraum[]

const ANSICHTEN = {
  auftraege: {
    label: 'Aufträge',
    text: 'Was die Aufträge gebracht und was sie gekostet haben. Alles netto.',
  },
  verlauf: {
    label: 'Verlauf',
    text: 'Wie sich Umsatz, Aufträge, Geld und Stunden über die Monate entwickeln.',
  },
  kunden: {
    label: 'Kunden',
    text: 'Mit wem du dein Geld verdienst und wer noch schuldet.',
  },
  stunden: {
    label: 'Stunden',
    text: 'Wer wie viel gebucht hat und wie viel davon auf Aufträgen.',
  },
} as const
type Ansicht = keyof typeof ANSICHTEN
const ANSICHT_WAHL = Object.keys(ANSICHTEN) as Ansicht[]

export const Route = createFileRoute('/_app/auswertung')({
  validateSearch: (s: Record<string, unknown>): { ansicht?: Ansicht; zeit?: Zeitraum } => ({
    ansicht: ANSICHT_WAHL.includes(s.ansicht as Ansicht) && s.ansicht !== 'auftraege' ? (s.ansicht as Ansicht) : undefined,
    zeit: WAHL.includes(s.zeit as Zeitraum) ? (s.zeit as Zeitraum) : undefined,
  }),
  beforeLoad: nurBuero,
  component: Auswertung,
})

function Auswertung() {
  const { ansicht = 'auftraege', zeit = 'jahr' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { von, bis } = useMemo(() => zeitraum(zeit), [zeit])

  const zeitWahl = (
    <Auswahl
      className="h-10 w-auto"
      value={zeit}
      onChange={(e) =>
        void navigate({
          search: (alt) => ({ ...alt, zeit: e.target.value as Zeitraum }),
          replace: true,
        })
      }
      aria-label="Zeitraum"
    >
      {WAHL.map((wert) => (
        <option key={wert} value={wert}>
          {ZEITRAEUME[wert]}
        </option>
      ))}
    </Auswahl>
  )

  return (
    <>
      <Seitenkopf titel="Auswertung" untertitel={ANSICHTEN[ansicht].text} />
      <Reiter
        className="mb-5"
        aktiv={ansicht}
        onWechsel={(wert) =>
          void navigate({
            search: (alt) => ({
              ...alt,
              ansicht: wert === 'auftraege' ? undefined : wert,
            }),
            replace: true,
          })
        }
        werte={ANSICHT_WAHL.map((wert) => ({
          wert,
          label: ANSICHTEN[wert].label,
        }))}
      />
      {ansicht === 'auftraege' && <AuftraegeAnsicht von={von} bis={bis} zeit={zeit} zeitWahl={zeitWahl} />}
      {ansicht === 'verlauf' && <VerlaufAnsicht />}
      {ansicht === 'kunden' && <KundenAnsicht von={von} bis={bis} zeitName={ZEITRAEUME[zeit]} zeitWahl={zeitWahl} />}
      {ansicht === 'stunden' && <StundenAnsicht von={von} bis={bis} zeitName={ZEITRAEUME[zeit]} zeitWahl={zeitWahl} />}
    </>
  )
}
