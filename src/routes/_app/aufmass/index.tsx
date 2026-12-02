import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Ruler } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { aufmasseAbfrage, masse } from '#/features/aufmass/abfragen'
import { aufmassSummen, flaeche, raumRechnen } from '#/features/aufmass/rechnen'
import { daten, supabase } from '#/lib/supabase'
import { useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'

export const Route = createFileRoute('/_app/aufmass/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(aufmasseAbfrage),
  component: AufmassListe,
})

function AufmassListe() {
  const { abo } = useKontext()
  const { data: aufmasse, isPending } = useQuery(aufmasseAbfrage)
  const [neu, setNeu] = useState(false)

  const zeilen = useMemo(
    () =>
      (aufmasse ?? []).map((a) => ({
        ...a,
        summen: aufmassSummen(a.aufmass_raeume.map((r) => raumRechnen(masse(r), a.vob_uebermessen))),
      })),
    [aufmasse],
  )

  return (
    <>
      <Seitenkopf
        titel="Aufmaß"
        untertitel="Räume vor Ort aufnehmen, Flächen rechnen lassen, Angebot daraus machen."
        aktionen={
          abo.schreibbar && (
            <Knopf onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Neues Aufmaß
            </Knopf>
          )
        }
      />
      <Karte>
        {isPending ? (
          <Laden />
        ) : zeilen.length === 0 ? (
          <Leer
            icon={Ruler}
            titel="Noch kein Aufmaß"
            text="Nimm Länge, Breite und Höhe je Raum auf, zieh Türen und Fenster ab. Polier rechnet Wand, Decke und Umfang."
            aktion={abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Erstes Aufmaß anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Aufmaß</Th>
                    <Th>Kunde</Th>
                    <Th>Datum</Th>
                    <Th rechts>Räume</Th>
                    <Th rechts>Wand m²</Th>
                    <Th rechts>Decke m²</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {zeilen.map((a) => (
                    <tr key={a.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/aufmass/$aufmassId" params={{ aufmassId: a.id }}>
                          {a.titel}
                        </ZeilenLink>
                      </Td>
                      <Td className="text-grau">{[a.kunden?.anzeigename, a.kunden?.ort].filter(Boolean).join(' · ')}</Td>
                      <Td className="text-grau">{datum(a.datum)}</Td>
                      <Td zahl>{a.summen.raeume}</Td>
                      <Td zahl>{flaeche(a.summen.wand)}</Td>
                      <Td zahl>{flaeche(a.summen.decke)}</Td>
                      <Td rechts>{a.angebot_id && <Badge variante="erfolg">Angebot</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {zeilen.map((a) => (
                <li key={a.id}>
                  <Link to="/aufmass/$aufmassId" params={{ aufmassId: a.id }} className="flex items-start gap-3 px-4 py-3 active:bg-beton">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{a.titel}</span>
                      <span className="block truncate text-sm text-grau">
                        {a.kunden?.anzeigename} · {datum(a.datum)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1 text-sm">
                      <span className="zahl">{flaeche(a.summen.wand)} m²</span>
                      <span className="text-grau">
                        {a.summen.raeume} {a.summen.raeume === 1 ? 'Raum' : 'Räume'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>
      <NeuesAufmass offen={neu} onOffen={setNeu} />
    </>
  )
}

function NeuesAufmass({ offen, onOffen }: { offen: boolean; onOffen: (o: boolean) => void }) {
  const navigate = useNavigate()
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [titel, setTitel] = useState('')
  const anlegen = useMutation({
    mutationFn: async () => {
      const aufmass = daten(await supabase.from('aufmasse').insert({ kunde_id: kundeId!, titel: titel.trim() }).select('id').single())
      // Ein erster Raum steht gleich bereit, damit es vor Ort sofort losgeht.
      daten(await supabase.from('aufmass_raeume').insert({ aufmass_id: aufmass.id, sortierung: 1, bezeichnung: '' }).select('id'))
      return aufmass
    },
    onSuccess: (a) => navigate({ to: '/aufmass/$aufmassId', params: { aufmassId: a.id } }),
    onError: (e) => toast.error(e.message),
  })
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Neues Aufmaß" breite="schmal">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          // Der Kunden-Dialog hängt im React-Baum unter diesem Formular.
          if (e.target !== e.currentTarget) return
          if (kundeId && titel.trim()) anlegen.mutate()
        }}
      >
        <Feld label="Kunde" pflicht>
          {(id) => <KundeWahl id={id} wert={kundeId} onWert={setKundeId} pflicht />}
        </Feld>
        <Feld label="Was wird aufgenommen?" pflicht>
          {(id) => <Eingabe id={id} required value={titel} onChange={(e) => setTitel(e.target.value)} placeholder="z. B. Wohnung 2. OG, Treppenhaus" />}
        </Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={anlegen.isPending} disabled={!kundeId || !titel.trim()}>
            Aufmaß anlegen
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
