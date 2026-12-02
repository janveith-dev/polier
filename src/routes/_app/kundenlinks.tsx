import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Ban, CalendarPlus, Copy, ExternalLink, Link2, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Menue, MenuePunkt, MenueTrenner, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink, type BadgeVariante } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { portalUrl } from '#/features/angebote/abfragen'
import { kundenlinksAbfrage, linkLage, useLinkSperren, useLinkVerlaengern, type Kundenlink, type LinkLage } from '#/features/portal/abfragen'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum, relativ } from '#/lib/format'

export const Route = createFileRoute('/_app/kundenlinks')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(kundenlinksAbfrage),
  component: Kundenlinks,
})

type Filter = 'aktiv' | 'beendet' | 'alle'

const LAGE: Record<LinkLage, { label: string; badge: BadgeVariante }> = {
  aktiv: { label: 'Aktiv', badge: 'erfolg' },
  abgelaufen: { label: 'Abgelaufen', badge: 'neutral' },
  gesperrt: { label: 'Gesperrt', badge: 'fehler' },
}

function Kundenlinks() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: links = [], isPending } = useQuery(kundenlinksAbfrage)
  const sperren = useLinkSperren()
  const verlaengern = useLinkVerlaengern()
  const [filter, setFilter] = useState<Filter>('aktiv')
  const [zuSperren, setZuSperren] = useState<Kundenlink | null>(null)

  const gruppen = useMemo(() => {
    const jetzt = new Date()
    return {
      aktiv: links.filter((l) => linkLage(l, jetzt) === 'aktiv'),
      beendet: links.filter((l) => linkLage(l, jetzt) !== 'aktiv'),
      alle: links,
    } satisfies Record<Filter, Kundenlink[]>
  }, [links])
  const liste = gruppen[filter]

  const kopieren = (l: Kundenlink) =>
    navigator.clipboard.writeText(portalUrl(l.token)).then(
      () => toast.success('Link kopiert'),
      () => toast.error('Der Link ließ sich nicht kopieren.'),
    )

  const beleg = (l: Kundenlink) =>
    l.angebote && l.angebot_id ? (
      <ZeilenLink to="/angebote/$angebotId" params={{ angebotId: l.angebot_id }} className="block break-words">
        <span className="font-normal text-grau">Angebot</span> <span className="zahl">{l.angebote.nummer}</span> {l.angebote.titel}
      </ZeilenLink>
    ) : l.rechnungen && l.rechnung_id ? (
      <ZeilenLink to="/rechnungen/$rechnungId" params={{ rechnungId: l.rechnung_id }} className="block break-words">
        <span className="font-normal text-grau">Rechnung</span> <span className="zahl">{l.rechnungen.nummer}</span> {l.rechnungen.titel}
      </ZeilenLink>
    ) : null
  const kunde = (l: Kundenlink) => l.angebote?.kunden?.anzeigename ?? l.rechnungen?.kunden?.anzeigename ?? ''
  const geoeffnet = (l: Kundenlink) =>
    l.aufrufe === 0 ? <span className="text-grau-hell">noch nicht</span> : `${l.aufrufe}-mal, zuletzt ${relativ(l.zuletzt_geoeffnet_am)}`

  const aktionen = (l: Kundenlink) => {
    const lage = linkLage(l)
    return (
      <Menue
        ausloeser={
          <Knopf variante="still" groesse="klein" className="-mr-2" aria-label={`Aktionen für den Link an ${kunde(l)}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Knopf>
        }
      >
        {lage === 'aktiv' && (
          <>
            <MenuePunkt icon={Copy} onSelect={() => void kopieren(l)}>
              Link kopieren
            </MenuePunkt>
            <MenuePunkt icon={ExternalLink} onSelect={() => window.open(portalUrl(l.token), '_blank', 'noopener')}>
              Ansehen wie der Kunde
            </MenuePunkt>
          </>
        )}
        {schreibbar && (
          <>
            {lage === 'aktiv' && <MenueTrenner />}
            <MenuePunkt
              icon={CalendarPlus}
              onSelect={() =>
                verlaengern.mutate(l.id, {
                  onSuccess: () => toast.success(lage === 'aktiv' ? 'Link gilt wieder 90 Tage' : 'Link ist wieder aktiv, 90 Tage lang'),
                  onError: (fehler) => toast.error(fehler.message),
                })
              }
            >
              {lage === 'aktiv' ? 'Um 90 Tage verlängern' : 'Wieder freigeben'}
            </MenuePunkt>
            {lage === 'aktiv' && (
              <MenuePunkt icon={Ban} gefahr onSelect={() => setZuSperren(l)}>
                Sperren
              </MenuePunkt>
            )}
          </>
        )}
      </Menue>
    )
  }

  return (
    <>
      <Seitenkopf titel="Kundenlinks" untertitel="Links, über die Kunden ihr Angebot oder ihre Rechnung sehen, ohne Konto" />
      <Reiter
        className="mb-4"
        aktiv={filter}
        onWechsel={setFilter}
        werte={[
          { wert: 'aktiv', label: 'Aktiv', anzahl: gruppen.aktiv.length },
          { wert: 'beendet', label: 'Abgelaufen und gesperrt', anzahl: gruppen.beendet.length },
          { wert: 'alle', label: 'Alle' },
        ]}
      />
      <Karte>
        {isPending ? (
          <Laden />
        ) : links.length === 0 ? (
          <Leer
            icon={Link2}
            titel="Noch kein Kundenlink"
            text="Ein Link entsteht, wenn du ein Angebot versendest oder in einer Rechnung den Kundenlink erzeugst. Der Kunde sieht den Beleg im Browser und kann das Angebot dort annehmen."
          />
        ) : liste.length === 0 ? (
          <p className="px-5 py-8 text-center text-grau">Keine Links in dieser Ansicht.</p>
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Beleg</Th>
                    <Th>Kunde</Th>
                    <Th>Status</Th>
                    <Th>Gültig bis</Th>
                    <Th>Geöffnet</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {liste.map((l) => {
                    const lage = linkLage(l)
                    return (
                      <tr key={l.id} className="hover:bg-beton/60">
                        <Td className="max-w-[320px]">{beleg(l)}</Td>
                        <Td className="max-w-[200px] truncate">{kunde(l)}</Td>
                        <Td>
                          <Badge variante={LAGE[lage].badge}>{LAGE[lage].label}</Badge>
                        </Td>
                        <Td className="zahl whitespace-nowrap text-grau">{datum(l.gueltig_bis)}</Td>
                        <Td className="whitespace-nowrap text-grau">{geoeffnet(l)}</Td>
                        <Td rechts>{aktionen(l)}</Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {liste.map((l) => {
                const lage = linkLage(l)
                return (
                  <li key={l.id} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      {beleg(l)}
                      <p className="break-words text-sm text-grau">{kunde(l)}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                        <Badge variante={LAGE[lage].badge}>{LAGE[lage].label}</Badge>
                        <span>bis {datum(l.gueltig_bis)}</span>
                        <span>· geöffnet {geoeffnet(l)}</span>
                      </p>
                    </div>
                    {aktionen(l)}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Karte>

      <Bestaetigen
        offen={zuSperren !== null}
        onOffen={(o) => !o && setZuSperren(null)}
        titel="Link sperren?"
        text={`${(zuSperren && kunde(zuSperren)) || 'Der Kunde'} kann den Beleg über diesen Link dann nicht mehr öffnen. Du kannst ihn später wieder freigeben.`}
        aktion="Sperren"
        gefahr
        laedt={sperren.isPending}
        onBestaetigt={() =>
          zuSperren &&
          sperren.mutate(zuSperren.id, {
            onSuccess: () => {
              toast.success('Link gesperrt')
              setZuSperren(null)
            },
            onError: (fehler) => toast.error(fehler.message),
          })
        }
      />
    </>
  )
}
