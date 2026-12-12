import { useMemo } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { berichtStatus, tagesberichtAbfrage, tagesberichtVorschauAbfrage } from '#/features/tagesberichte/abfragen'
import { TagesberichtBlatt } from '#/features/tagesberichte/bericht-blatt'
import { LEERER_INHALT, inhaltLesen } from '#/features/tagesberichte/inhalt'
import { useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/tagesberichte/$tagesberichtId_/druck')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(tagesberichtAbfrage(params.tagesberichtId)),
  component: TagesberichtDruck,
})

function TagesberichtDruck() {
  const { tagesberichtId } = Route.useParams()
  const { betrieb } = useKontext()
  const { data: bericht } = useSuspenseQuery(tagesberichtAbfrage(tagesberichtId))
  const entwurf = berichtStatus(bericht.status) === 'entwurf'
  // Der Entwurf zeigt den Tag, wie er jetzt gebucht ist. Fest steht er erst mit dem Abschluss.
  const vorschau = useQuery({ ...tagesberichtVorschauAbfrage(bericht.auftrag_id, bericht.datum), enabled: entwurf })
  const fest = useMemo(() => inhaltLesen(bericht.inhalt), [bericht.inhalt])

  return (
    <>
      <div className="nicht-drucken">
        <Seitenkopf
          titel="Druckansicht"
          zurueck={{ to: '/tagesberichte/$tagesberichtId', params: { tagesberichtId } }}
          untertitel={
            entwurf
              ? 'Der Tagesbericht ist noch ein Entwurf und so auch gekennzeichnet. Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen.'
              : 'Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen.'
          }
          aktionen={
            <Knopf onClick={() => window.print()} disabled={entwurf && vorschau.isPending}>
              <Printer className="h-4 w-4" />
              Drucken / als PDF speichern
            </Knopf>
          }
        />
      </div>
      <TagesberichtBlatt bericht={bericht} absender={betrieb} inhalt={entwurf ? (vorschau.data ?? LEERER_INHALT) : fest} />
    </>
  )
}
