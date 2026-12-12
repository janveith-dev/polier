import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { BookmarkPlus, FileText, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { angebotVorlagenAbfrage, angeboteAbfrage, papierkorbAbfrage } from '#/features/angebote/abfragen'
import { AusVorlageDialog, PapierkorbListe, VorlagenListe } from '#/features/angebote/vorlagen'
import { daten, supabase, type Enums } from '#/lib/supabase'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { ANGEBOT_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/angebote/')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(angeboteAbfrage),
  component: AngeboteListe,
})

type Filter = 'alle' | Enums['angebot_status'] | 'vorlagen' | 'papierkorb'

function AngeboteListe() {
  const { abo } = useKontext()
  const { data: angebote, isPending } = useQuery(angeboteAbfrage)
  const { data: vorlagen } = useQuery(angebotVorlagenAbfrage)
  const { data: weggelegt } = useQuery(papierkorbAbfrage)
  const [filter, setFilter] = useState<Filter>('alle')
  const [neu, setNeu] = useState(false)
  const [ausVorlage, setAusVorlage] = useState(false)

  const anzahl = useMemo(() => {
    const z: Record<string, number> = { alle: angebote?.length ?? 0 }
    for (const a of angebote ?? []) z[a.status] = (z[a.status] ?? 0) + 1
    return z
  }, [angebote])
  const gefiltert = (angebote ?? []).filter((a) => filter === 'alle' || a.status === filter)
  const offen = (angebote ?? []).filter((a) => a.status === 'versendet').reduce((s, a) => s + a.netto_cents, 0)

  return (
    <>
      <Seitenkopf
        titel="Angebote"
        untertitel={offen > 0 ? `${euro(offen)} netto warten auf Antwort` : undefined}
        aktionen={
          abo.schreibbar && (
            <>
              <Knopf variante="sekundaer" onClick={() => setAusVorlage(true)}>
                <BookmarkPlus className="h-4 w-4" />
                <span className="max-sm:hidden">Aus Vorlage</span>
              </Knopf>
              <Knopf onClick={() => setNeu(true)}>
                <Plus className="h-4 w-4" />
                Neues Angebot
              </Knopf>
            </>
          )
        }
      />
      <Karte>
        <div className="border-b border-linie p-3">
          <Reiter
            aktiv={filter}
            onWechsel={setFilter}
            werte={[
              { wert: 'alle', label: 'Alle', anzahl: anzahl.alle },
              { wert: 'entwurf', label: 'Entwürfe', anzahl: anzahl.entwurf ?? 0 },
              { wert: 'versendet', label: 'Versendet', anzahl: anzahl.versendet ?? 0 },
              { wert: 'angenommen', label: 'Angenommen', anzahl: anzahl.angenommen ?? 0 },
              { wert: 'abgelehnt', label: 'Abgelehnt', anzahl: anzahl.abgelehnt ?? 0 },
              { wert: 'vorlagen', label: 'Vorlagen', anzahl: vorlagen?.length ?? 0 },
              { wert: 'papierkorb', label: 'Papierkorb', anzahl: weggelegt?.length ?? 0 },
            ]}
          />
        </div>
        {filter === 'vorlagen' ? (
          <VorlagenListe />
        ) : filter === 'papierkorb' ? (
          <PapierkorbListe />
        ) : isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={FileText}
            titel={filter === 'alle' ? 'Noch kein Angebot' : 'Hier ist nichts'}
            text={filter === 'alle' ? 'Schreib dein erstes Angebot. Der Kunde nimmt es online mit Unterschrift an.' : 'In diesem Status gibt es gerade kein Angebot.'}
            aktion={filter === 'alle' && abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Erstes Angebot schreiben</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Nr.</Th>
                    <Th>Angebot</Th>
                    <Th>Kunde</Th>
                    <Th>Datum</Th>
                    <Th>Gültig bis</Th>
                    <Th rechts>Betrag</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((a) => (
                    <tr key={a.id} className="hover:bg-beton/60">
                      <Td className="zahl text-grau">{a.nummer}</Td>
                      <Td>
                        <ZeilenLink to="/angebote/$angebotId" params={{ angebotId: a.id }}>
                          {a.titel}
                        </ZeilenLink>
                        {a.typ === 'nachtrag' && <Badge className="ml-2">Nachtrag</Badge>}
                      </Td>
                      <Td className="text-grau">{a.kunden?.anzeigename}</Td>
                      <Td className="text-grau">{datum(a.datum)}</Td>
                      <Td className="text-grau">{datum(a.gueltig_bis)}</Td>
                      <Td zahl>{euro(a.brutto_cents)}</Td>
                      <Td>
                        <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((a) => (
                <li key={a.id}>
                  <Link to="/angebote/$angebotId" params={{ angebotId: a.id }} className="flex items-start gap-3 px-4 py-3 active:bg-beton">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{a.titel}</span>
                      <span className="block truncate text-sm text-grau">
                        {a.nummer} · {a.kunden?.anzeigename}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="zahl">{euro(a.brutto_cents)}</span>
                      <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
      <NeuesAngebot offen={neu} onOffen={setNeu} />
      <AusVorlageDialog offen={ausVorlage} onOffen={setAusVorlage} />
    </>
  )
}

function NeuesAngebot({ offen, onOffen }: { offen: boolean; onOffen: (o: boolean) => void }) {
  const navigate = useNavigate()
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [titel, setTitel] = useState('')
  const anlegen = useMutation({
    mutationFn: async () => daten(await supabase.from('angebote').insert({ kunde_id: kundeId!, titel: titel.trim() }).select('id').single()),
    onSuccess: (a) => navigate({ to: '/angebote/$angebotId', params: { angebotId: a.id } }),
    onError: (e) => toast.error(e.message),
  })
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Neues Angebot" breite="schmal">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (kundeId && titel.trim()) anlegen.mutate()
        }}
      >
        <Feld label="Kunde" pflicht>
          {(id) => <KundeWahl id={id} wert={kundeId} onWert={setKundeId} pflicht />}
        </Feld>
        <Feld label="Worum geht es?" pflicht>
          {(id) => <Eingabe id={id} required value={titel} onChange={(e) => setTitel(e.target.value)} placeholder="z. B. Wohnzimmer und Flur streichen" />}
        </Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={anlegen.isPending} disabled={!kundeId || !titel.trim()}>
            Angebot anlegen
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
