import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { MapPin, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Laden, Seitenkopf, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Dateien } from '#/features/dateien/dateien'
import { EigeneFelderKarte } from '#/features/felder/felder-karte'
import { OBJEKT_TYPEN, useObjektLoeschen } from '#/features/kunden/abfragen'
import { ObjektDialog } from '#/features/kunden/kunde-dialog'
import { gewaehrleistungAmpel } from '#/features/gewaehrleistung/ampel'
import { objektAbfrage, objektBezuegeAbfrage } from '#/features/objekte/abfragen'
import { anschrift, datum } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'
import { AUFTRAG_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/objekte/$objektId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(objektAbfrage(params.objektId)),
  component: ObjektSeite,
})

const PROTOKOLL_STATUS: Record<string, { label: string; variante: 'neutral' | 'erfolg' | 'hinweis' }> = {
  entwurf: { label: 'Entwurf', variante: 'neutral' },
  abgeschlossen: { label: 'Abgeschlossen', variante: 'erfolg' },
}

function ObjektSeite() {
  const { objektId } = Route.useParams()
  const { mitarbeiter, abo } = useKontext()
  const darfSchreiben = istBuero(mitarbeiter.rolle) && abo.schreibbar
  const navigate = useNavigate()
  const { data: objekt } = useSuspenseQuery(objektAbfrage(objektId))
  const { data: bezuege } = useQuery(objektBezuegeAbfrage(objektId))
  const loeschen = useObjektLoeschen()
  const [bearbeiten, setBearbeiten] = useState(false)
  const [weg, setWeg] = useState(false)
  const kunde = objekt.kunden

  const leer = (text: string) => <p className="px-5 py-6 text-grau">{text}</p>
  const laden = <Laden className="py-8" />

  return (
    <>
      <Seitenkopf
        titel={objekt.bezeichnung}
        zurueck={{ to: '/objekte' }}
        untertitel={kunde && <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: kunde.id }} className="font-normal">{kunde.anzeigename}</ZeilenLink>}
        aktionen={
          darfSchreiben && (
            <>
              <Knopf variante="sekundaer" onClick={() => setBearbeiten(true)}>
                <Pencil className="h-4 w-4" />
                Bearbeiten
              </Knopf>
              <Knopf variante="gefahr" onClick={() => setWeg(true)}>
                <Trash2 className="h-4 w-4" />
                Löschen
              </Knopf>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Karte className="lg:col-span-2">
          <KartenKopf titel="Stammdaten" />
          <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <Angabe label="Anschrift">
              {anschrift(objekt) && (
                <span className="inline-flex items-start gap-2">
                  <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                  <span>
                    {[objekt.strasse, [objekt.plz, objekt.ort].filter(Boolean).join(' ')].filter(Boolean).map((zeile) => (
                      <span key={zeile} className="block">
                        {zeile}
                      </span>
                    ))}
                  </span>
                </span>
              )}
            </Angabe>
            <Angabe label="Art des Objekts">{objekt.objekttyp && (OBJEKT_TYPEN[objekt.objekttyp as keyof typeof OBJEKT_TYPEN] ?? objekt.objekttyp)}</Angabe>
            <Angabe label="Baujahr">{objekt.baujahr && <span className="zahl">{objekt.baujahr}</span>}</Angabe>
            <Angabe label="Kunde">
              {kunde && (
                <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: kunde.id }}>
                  {kunde.anzeigename}
                </ZeilenLink>
              )}
            </Angabe>
            {objekt.notiz && (
              <Angabe label="Notiz" className="sm:col-span-2 lg:col-span-4">
                <span className="whitespace-pre-wrap">{objekt.notiz}</span>
              </Angabe>
            )}
          </div>
        </Karte>

        <EigeneFelderKarte bereich="objekt" id={objekt.id} werte={objekt.felder} darfAendern={darfSchreiben} className="lg:col-span-2" />

        <Karte>
          <KartenKopf titel="Aufträge" />
          {!bezuege ? (
            laden
          ) : bezuege.auftraege.length === 0 ? (
            leer('Noch kein Auftrag an diesem Objekt.')
          ) : (
            <ul className="divide-y divide-linie">
              {bezuege.auftraege.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                  <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: a.id }} className="min-w-0 flex-1 break-words">
                    <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                  </ZeilenLink>
                  <Badge variante={AUFTRAG_STATUS[a.status].variante}>{AUFTRAG_STATUS[a.status].label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte>
          <KartenKopf titel="Anlagen" />
          {!bezuege ? (
            laden
          ) : bezuege.anlagen.length === 0 ? (
            leer('Keine Anlage an diesem Objekt hinterlegt.')
          ) : (
            <ul className="divide-y divide-linie">
              {bezuege.anlagen.map((a) => (
                <li key={a.id} className="px-5 py-3">
                  <ZeilenLink to="/wartung" search={{ reiter: 'anlagen' }}>
                    {a.bezeichnung}
                  </ZeilenLink>
                  <p className="text-sm text-grau">{[a.hersteller, a.typ, a.standort].filter(Boolean).join(' · ') || 'Ohne weitere Angaben'}</p>
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte>
          <KartenKopf titel="Protokolle" />
          {!bezuege ? (
            laden
          ) : bezuege.protokolle.length === 0 ? (
            leer('Noch kein Protokoll an diesem Objekt.')
          ) : (
            <ul className="divide-y divide-linie">
              {bezuege.protokolle.map((p) => {
                const status = PROTOKOLL_STATUS[p.status] ?? { label: p.status, variante: 'neutral' as const }
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <Link to="/protokolle/$protokollId" params={{ protokollId: p.id }} className="min-w-0 flex-1 break-words font-semibold hover:text-signal-hover">
                      {p.titel}
                    </Link>
                    <span className="zahl text-sm text-grau">{datum(p.durchgefuehrt_am)}</span>
                    <Badge variante={status.variante}>{status.label}</Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </Karte>

        <Karte>
          <KartenKopf titel="Gewährleistung" />
          {!bezuege ? (
            laden
          ) : bezuege.gewaehrleistung.length === 0 ? (
            leer('Keine Gewährleistungsfrist an diesem Objekt.')
          ) : (
            <ul className="divide-y divide-linie">
              {bezuege.gewaehrleistung.map((g) => {
                const ampel = gewaehrleistungAmpel(g.frist_bis)
                return (
                  <li key={`${g.quelle}-${g.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      {g.quelle === 'auftrag' && g.auftrag_id ? (
                        <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: g.auftrag_id }}>
                          <span className="zahl font-normal text-grau">{g.auftrag_nummer}</span> {g.gegenstand}
                        </ZeilenLink>
                      ) : (
                        <span className="font-semibold">{g.gegenstand}</span>
                      )}
                      <p className="text-sm text-grau">
                        Abnahme <span className="zahl">{datum(g.abnahme_am)}</span> · Frist bis <span className="zahl">{datum(g.frist_bis)}</span>
                      </p>
                    </div>
                    {(g.maengel_offen ?? 0) > 0 && <Badge variante="fehler">{g.maengel_offen} offen</Badge>}
                    {ampel.variante && <Badge variante={ampel.variante}>{ampel.text}</Badge>}
                  </li>
                )
              })}
            </ul>
          )}
        </Karte>

        <Karte className="lg:col-span-2">
          <KartenKopf titel="Fotos und Dokumente" />
          <div className="p-5">
            <Dateien bezug="objekt" bezugId={objektId} />
          </div>
        </Karte>
      </div>

      {kunde && <ObjektDialog offen={bearbeiten} onOffen={setBearbeiten} kunde={kunde} objekt={objekt} />}
      <Bestaetigen
        offen={weg}
        onOffen={setWeg}
        titel="Objekt löschen?"
        text={`„${objekt.bezeichnung}“ wird gelöscht. Aufträge, Anlagen und Protokolle bleiben erhalten, verlieren aber den Verweis auf das Objekt.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          loeschen.mutate(objektId, {
            onSuccess: () => {
              toast.success('Objekt gelöscht')
              void navigate({ to: '/objekte' })
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
