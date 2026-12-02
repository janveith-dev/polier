import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Mail, MapPin, Pencil, Phone, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Laden, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Dateien } from '#/features/dateien/dateien'
import {
  nachweiseAbfrage,
  subunternehmerEinzelAbfrage,
  useNachweisLoeschen,
  useSubunternehmerLoeschen,
  type Nachweis,
} from '#/features/subunternehmer/abfragen'
import { NachweisAmpel } from '#/features/subunternehmer/ampel'
import { NachweisDialog, SubunternehmerDialog } from '#/features/subunternehmer/dialoge'
import { EinsaetzeKarteSub } from '#/features/subunternehmer/einsaetze-karte'
import { NACHWEIS_ARTEN, NACHWEIS_STATUS, freistellungFehlt, nachweisStatus } from '#/features/subunternehmer/nachweise'
import { anschrift, datum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/subunternehmer/$subId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) => context.queryClient.ensureQueryData(subunternehmerEinzelAbfrage(params.subId)),
  component: SubunternehmerSeite,
})

function SubunternehmerSeite() {
  const { subId } = Route.useParams()
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const navigate = useNavigate()
  const { data: sub } = useSuspenseQuery(subunternehmerEinzelAbfrage(subId))
  const { data: nachweise } = useQuery(nachweiseAbfrage(subId))
  const loeschen = useSubunternehmerLoeschen()
  const nachweisLoeschen = useNachweisLoeschen()
  const [bearbeiten, setBearbeiten] = useState(false)
  const [subLoeschen, setSubLoeschen] = useState(false)
  const [nachweisDialog, setNachweisDialog] = useState<{ offen: boolean; nachweis?: Nachweis }>({ offen: false })
  const [nachweisWeg, setNachweisWeg] = useState<Nachweis | null>(null)

  const liste = nachweise ?? []

  return (
    <>
      <Seitenkopf
        titel={sub.name}
        zurueck={{ to: '/subunternehmer' }}
        badge={sub.aktiv ? <Badge variante="erfolg">Aktiv</Badge> : <Badge>Inaktiv</Badge>}
        untertitel={sub.gewerk}
        aktionen={
          schreibbar && (
            <>
              <Knopf variante="sekundaer" onClick={() => setBearbeiten(true)}>
                <Pencil className="h-4 w-4" />
                Bearbeiten
              </Knopf>
              <Knopf variante="gefahr" onClick={() => setSubLoeschen(true)}>
                <Trash2 className="h-4 w-4" />
                Löschen
              </Knopf>
            </>
          )
        }
      />

      <div className="flex flex-col gap-5">
        <Karte>
          <KartenKopf titel="Stammdaten" />
          <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <Angabe label="Anschrift">
              {anschrift(sub) && (
                <span className="inline-flex items-start gap-2">
                  <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                  <span>
                    {[sub.strasse, [sub.plz, sub.ort].filter(Boolean).join(' ')].filter(Boolean).map((zeile) => (
                      <span key={zeile} className="block">
                        {zeile}
                      </span>
                    ))}
                  </span>
                </span>
              )}
            </Angabe>
            <Angabe label="Ansprechpartner">{sub.ansprechpartner}</Angabe>
            <Angabe label="Telefon">
              {sub.telefon && (
                <a href={`tel:${sub.telefon}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                  <Phone className="h-4 w-4 text-grau" strokeWidth={1.7} />
                  {sub.telefon}
                </a>
              )}
            </Angabe>
            <Angabe label="E-Mail">
              {sub.email && (
                <a href={`mailto:${sub.email}`} className="inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                  <Mail className="h-4 w-4 text-grau" strokeWidth={1.7} />
                  {sub.email}
                </a>
              )}
            </Angabe>
            <Angabe label="USt-IdNr.">{sub.ust_id && <span className="zahl">{sub.ust_id}</span>}</Angabe>
            <Angabe label="Steuernummer">{sub.steuernummer && <span className="zahl">{sub.steuernummer}</span>}</Angabe>
            <Angabe label="Stundensatz netto">{sub.stundensatz_cents != null && <span className="zahl">{euro(sub.stundensatz_cents)}</span>}</Angabe>
            {sub.notiz && (
              <Angabe label="Notiz" className="sm:col-span-2 lg:col-span-3">
                <span className="whitespace-pre-wrap">{sub.notiz}</span>
              </Angabe>
            )}
          </div>
        </Karte>

        <Karte>
          <KartenKopf
            titel="Nachweise"
            aktion={
              <span className="flex items-center gap-3">
                {nachweise && <NachweisAmpel nachweise={liste} />}
                {schreibbar && (
                  <Knopf variante="sekundaer" groesse="klein" onClick={() => setNachweisDialog({ offen: true })}>
                    <Plus className="h-4 w-4" />
                    Nachweis
                  </Knopf>
                )}
              </span>
            }
            className="flex-wrap"
          />
          {nachweise && freistellungFehlt(liste) && (
            <div className="border-b border-linie p-4">
              <Meldung variante="hinweis" className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-hinweis" strokeWidth={1.7} />
                <p>
                  Keine gültige Freistellungsbescheinigung nach § 48b EStG hinterlegt. Ohne sie musst du bei Bauleistungen 15 % der Rechnung als Bauabzugsteuer
                  einbehalten und ans Finanzamt abführen, sonst haftest du dafür. Das ist ein Hinweis, keine Rechtsberatung.
                </p>
              </Meldung>
            </div>
          )}
          {!nachweise ? (
            <Laden className="py-8" />
          ) : liste.length === 0 ? (
            <p className="px-5 py-6 text-grau">Noch kein Nachweis. Freistellung, A1, Unbedenklichkeit und Haftpflicht trägst du hier mit Ablaufdatum ein.</p>
          ) : (
            <ul className="divide-y divide-linie">
              {liste.map((n) => {
                const status = NACHWEIS_STATUS[nachweisStatus(n.gueltig_bis)]
                return (
                  <li key={n.id} className="px-4 py-3 sm:px-5">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold">{NACHWEIS_ARTEN[n.art as keyof typeof NACHWEIS_ARTEN] ?? n.art}</p>
                        {n.bezeichnung && <p className="break-words text-grau">{n.bezeichnung}</p>}
                        <p className="mt-0.5 text-sm text-grau">
                          {n.ausgestellt_am && (
                            <>
                              ausgestellt <span className="zahl">{datum(n.ausgestellt_am)}</span>
                              {' · '}
                            </>
                          )}
                          {n.gueltig_bis ? (
                            <>
                              gültig bis <span className="zahl">{datum(n.gueltig_bis)}</span>
                            </>
                          ) : (
                            'unbefristet'
                          )}
                        </p>
                        {n.notiz && <p className="mt-1 whitespace-pre-wrap text-sm">{n.notiz}</p>}
                      </div>
                      <Badge variante={status.variante}>{status.label}</Badge>
                      {schreibbar && (
                        <div className="-mr-2 flex shrink-0 gap-0.5">
                          <Knopf variante="still" groesse="klein" onClick={() => setNachweisDialog({ offen: true, nachweis: n })} aria-label="Nachweis bearbeiten">
                            <Pencil className="h-4 w-4" />
                          </Knopf>
                          <Knopf variante="still" groesse="klein" onClick={() => setNachweisWeg(n)} aria-label="Nachweis löschen">
                            <Trash2 className="h-4 w-4" />
                          </Knopf>
                        </div>
                      )}
                    </div>
                    <Dateien bezug="subunternehmer_nachweis" bezugId={n.id} kompakt className="mt-2" />
                  </li>
                )
              })}
            </ul>
          )}
        </Karte>

        <EinsaetzeKarteSub subId={subId} />

        <Karte>
          <KartenKopf titel="Dokumente" />
          <div className="p-5">
            <Dateien bezug="subunternehmer" bezugId={subId} />
          </div>
        </Karte>
      </div>

      <SubunternehmerDialog offen={bearbeiten} onOffen={setBearbeiten} sub={sub} />
      <NachweisDialog offen={nachweisDialog.offen} onOffen={(offen) => setNachweisDialog((alt) => ({ ...alt, offen }))} subId={subId} nachweis={nachweisDialog.nachweis} />
      <Bestaetigen
        offen={nachweisWeg !== null}
        onOffen={(offen) => !offen && setNachweisWeg(null)}
        titel="Nachweis löschen?"
        text="Der Nachweis wird samt hochgeladenem Dokument gelöscht."
        aktion="Löschen"
        gefahr
        laedt={nachweisLoeschen.isPending}
        onBestaetigt={() =>
          nachweisWeg &&
          nachweisLoeschen.mutate(nachweisWeg.id, {
            onSuccess: () => {
              toast.success('Nachweis gelöscht')
              setNachweisWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
      <Bestaetigen
        offen={subLoeschen}
        onOffen={setSubLoeschen}
        titel="Subunternehmer löschen?"
        text={`„${sub.name}“ wird samt Nachweisen und Dokumenten gelöscht. Wer schon auf Aufträgen eingesetzt war, lässt sich nicht löschen. Setz ihn dann auf inaktiv.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          loeschen.mutate(sub.id, {
            onSuccess: () => {
              toast.success('Subunternehmer gelöscht')
              void navigate({ to: '/subunternehmer' })
            },
            onError: (e) => {
              setSubLoeschen(false)
              toast.error(e.message, { duration: 8000 })
            },
          })
        }
      />
    </>
  )
}
