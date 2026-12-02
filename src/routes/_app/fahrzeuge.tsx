import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, Truck, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th, type BadgeVariante } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { FAHRZEUG_STATUS, fahrzeugeAbfrage, useFahrzeugLoeschen, type Fahrzeug } from '#/features/fahrzeuge/abfragen'
import { FahrzeugDialog } from '#/features/fahrzeuge/fahrzeug-dialog'
import { pruefungAmpel } from '#/features/fahrzeuge/pruefung'
import { datum } from '#/lib/format'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/fahrzeuge')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(fahrzeugeAbfrage),
  component: Fahrzeuge,
})

type Ansicht = 'fahrzeug' | 'geraet'

function Pruefung({ wert }: { wert: string | null }) {
  const ampel = pruefungAmpel(wert)
  if (ampel.stufe === 'ohne') return <span className="text-grau-hell">–</span>
  if (!ampel.variante) return <span className="zahl">{datum(wert)}</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="zahl">{datum(wert)}</span>
      <Badge variante={ampel.variante as BadgeVariante}>{ampel.text}</Badge>
    </span>
  )
}

function Fahrzeuge() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data, isPending } = useQuery(fahrzeugeAbfrage)
  const loeschen = useFahrzeugLoeschen()
  const [ansicht, setAnsicht] = useState<Ansicht>('fahrzeug')
  const [dialog, setDialog] = useState<{ offen: boolean; eintrag?: Fahrzeug }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<Fahrzeug | null>(null)

  const alle = data ?? []
  const anzahl = { fahrzeug: alle.filter((f) => f.art === 'fahrzeug').length, geraet: alle.filter((f) => f.art === 'geraet').length }
  const liste = alle.filter((f) => f.art === ansicht)
  const fahrzeugAnsicht = ansicht === 'fahrzeug'

  const aktionen = (f: Fahrzeug) =>
    schreibbar && (
      <div className="flex shrink-0 gap-1">
        <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, eintrag: f })} aria-label={`${f.name} bearbeiten`}>
          <Pencil className="h-4 w-4" />
        </Knopf>
        <Knopf variante="still" groesse="klein" onClick={() => setZuLoeschen(f)} aria-label={`${f.name} löschen`}>
          <Trash2 className="h-4 w-4" />
        </Knopf>
      </div>
    )

  const statusBadge = (f: Fahrzeug) => {
    const s = FAHRZEUG_STATUS[f.status as keyof typeof FAHRZEUG_STATUS]
    return <Badge variante={s?.variante ?? 'neutral'}>{s?.label ?? f.status}</Badge>
  }

  return (
    <>
      <Seitenkopf
        titel="Fahrzeuge und Geräte"
        untertitel="Wer fährt was, und wann ist die nächste Prüfung dran."
        aktionen={
          schreibbar && (
            <Knopf onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              {fahrzeugAnsicht ? 'Neues Fahrzeug' : 'Neues Gerät'}
            </Knopf>
          )
        }
      />
      <Reiter
        className="mb-4"
        aktiv={ansicht}
        onWechsel={setAnsicht}
        werte={[
          { wert: 'fahrzeug', label: 'Fahrzeuge', anzahl: anzahl.fahrzeug },
          { wert: 'geraet', label: 'Geräte', anzahl: anzahl.geraet },
        ]}
      />
      <Karte>
        {isPending ? (
          <Laden />
        ) : liste.length === 0 ? (
          <Leer
            icon={fahrzeugAnsicht ? Truck : Wrench}
            titel={fahrzeugAnsicht ? 'Noch kein Fahrzeug' : 'Noch kein Gerät'}
            text={
              fahrzeugAnsicht
                ? 'Trag Transporter und Anhänger ein, mit Kennzeichen und dem Datum der Hauptuntersuchung. Polier sagt Bescheid, bevor sie abläuft.'
                : 'Trag Maschinen und Prüfgeräte ein, mit Inventarnummer und Prüftermin (UVV, E-Check). Auf der Plantafel kannst du sie Terminen zuweisen.'
            }
            aktion={schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>{fahrzeugAnsicht ? 'Fahrzeug anlegen' : 'Gerät anlegen'}</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>{fahrzeugAnsicht ? 'Kennzeichen' : 'Inventarnummer'}</Th>
                    <Th>Status</Th>
                    <Th>Prüfung bis</Th>
                    <Th className="w-24" />
                  </tr>
                </thead>
                <tbody>
                  {liste.map((f) => (
                    <tr key={f.id} className="hover:bg-beton/60">
                      <Td className="font-semibold">{f.name}</Td>
                      <Td className="zahl text-grau">{f.kennzeichen ?? '–'}</Td>
                      <Td>{statusBadge(f)}</Td>
                      <Td>
                        <Pruefung wert={f.pruefung_bis} />
                      </Td>
                      <Td className="text-right">{aktionen(f)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {liste.map((f) => (
                <li key={f.id} className="flex items-start gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold">{f.name}</p>
                    {f.kennzeichen && <p className="zahl text-sm text-grau">{f.kennzeichen}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      {statusBadge(f)}
                      <Pruefung wert={f.pruefung_bis} />
                    </div>
                  </div>
                  {aktionen(f)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <FahrzeugDialog
        offen={dialog.offen}
        onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))}
        fahrzeug={dialog.eintrag}
        artVorgabe={ansicht}
      />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel={zuLoeschen?.art === 'geraet' ? 'Gerät löschen?' : 'Fahrzeug löschen?'}
        text={`„${zuLoeschen?.name}“ wird gelöscht, samt Fotos und Dokumenten. Termine auf der Plantafel bleiben bestehen und verlieren nur die Zuweisung.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
