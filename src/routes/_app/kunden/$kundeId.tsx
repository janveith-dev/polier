import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Building2, Mail, MapPin, MoreHorizontal, Pencil, Phone, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Menue, MenuePunkt, Seitenkopf, ZeilenLink } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { KundeDialog, ObjektDialog } from '#/features/kunden/kunde-dialog'
import { kundeAbfrage, objekteAbfrage, useObjektLoeschen, type Objekt } from '#/features/kunden/abfragen'
import { EigeneFelderKarte } from '#/features/felder/felder-karte'
import { Verlauf } from '#/features/verlauf/verlauf'
import { daten, supabase } from '#/lib/supabase'
import { istBuero, useKontext } from '#/lib/kontext'
import { anschrift, datum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { ANFRAGE_QUELLEN, ANGEBOT_STATUS, AUFTRAG_STATUS, KUNDEN_ARTEN, RECHNUNG_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/kunden/$kundeId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(kundeAbfrage(params.kundeId)),
  component: KundeSeite,
})

function KundeSeite() {
  const { kundeId } = Route.useParams()
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const darfSchreiben = buero && abo.schreibbar
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: kunde } = useSuspenseQuery(kundeAbfrage(kundeId))
  const { data: objekte = [] } = useQuery(objekteAbfrage(kundeId))
  const [bearbeiten, setBearbeiten] = useState(false)
  const [objektDialog, setObjektDialog] = useState<{ offen: boolean; objekt?: Objekt }>({ offen: false })
  const [objektLoeschen, setObjektLoeschen] = useState<Objekt | null>(null)
  const loeschen = useObjektLoeschen()

  const vorgaenge = useQuery({
    queryKey: ['kunden', kundeId, 'vorgaenge', buero],
    queryFn: async () => {
      const [auftraege, angebote, rechnungen] = await Promise.all([
        supabase.from('auftraege').select('id, nummer, titel, status').eq('kunde_id', kundeId).order('erstellt_am', { ascending: false }),
        buero
          ? supabase.from('angebote').select('id, nummer, titel, status, brutto_cents, datum').eq('kunde_id', kundeId).order('datum', { ascending: false })
          : null,
        buero
          ? supabase.from('rechnungen').select('id, nummer, titel, status, forderung_cents, datum').eq('kunde_id', kundeId).order('datum', { ascending: false })
          : null,
      ])
      return { auftraege: daten(auftraege), angebote: angebote ? daten(angebote) : [], rechnungen: rechnungen ? daten(rechnungen) : [] }
    },
  })

  const archivieren = useMutation({
    mutationFn: async (archiv: boolean) =>
      daten(await supabase.from('kunden').update({ archiviert_am: archiv ? new Date().toISOString() : null }).eq('id', kundeId).select('id')),
    onSuccess: (_, archiv) => {
      toast.success(archiv ? 'Kunde archiviert' : 'Kunde wiederhergestellt')
      void queryClient.invalidateQueries({ queryKey: ['kunden'] })
      if (archiv) void navigate({ to: '/kunden' })
    },
    onError: (e) => toast.error(e.message),
  })

  const neuesAngebot = useMutation({
    mutationFn: async () => daten(await supabase.from('angebote').insert({ kunde_id: kundeId, titel: 'Neues Angebot' }).select('id').single()),
    onSuccess: (a) => navigate({ to: '/angebote/$angebotId', params: { angebotId: a.id } }),
    onError: (e) => toast.error(e.message),
  })

  return (
    <>
      <Seitenkopf
        titel={kunde.anzeigename ?? 'Kunde'}
        zurueck={{ to: '/kunden' }}
        badge={
          <>
            <Badge>{KUNDEN_ARTEN[kunde.art]}</Badge>
            {kunde.archiviert_am && <Badge variante="hinweis">Archiviert</Badge>}
          </>
        }
        untertitel={<span className="zahl">{kunde.nummer}</span>}
        aktionen={
          darfSchreiben && (
            <>
              <Knopf onClick={() => neuesAngebot.mutate()} laedt={neuesAngebot.isPending}>
                <Plus className="h-4 w-4" />
                Angebot
              </Knopf>
              <Knopf variante="sekundaer" onClick={() => setBearbeiten(true)}>
                <Pencil className="h-4 w-4" />
                Bearbeiten
              </Knopf>
              <Menue
                ausloeser={
                  <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                    <MoreHorizontal className="h-4 w-4" />
                  </Knopf>
                }
              >
                {kunde.archiviert_am ? (
                  <MenuePunkt icon={ArchiveRestore} onSelect={() => archivieren.mutate(false)}>
                    Wiederherstellen
                  </MenuePunkt>
                ) : (
                  <MenuePunkt icon={Archive} onSelect={() => archivieren.mutate(true)}>
                    Archivieren
                  </MenuePunkt>
                )}
              </Menue>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <Karte>
            <KartenKopf titel="Kontakt" />
            <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Angabe label="Anschrift">
                {anschrift(kunde) && (
                  <span className="inline-flex items-start gap-2">
                    <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                    <span>
                      {kunde.strasse}
                      <br />
                      {kunde.plz} {kunde.ort}
                    </span>
                  </span>
                )}
              </Angabe>
              <Angabe label="Ansprechpartner">{[kunde.anrede, kunde.vorname, kunde.nachname].filter(Boolean).join(' ')}</Angabe>
              <Angabe label="Telefon">
                {(kunde.mobil || kunde.telefon) && (
                  <span className="flex flex-col gap-0.5">
                    {[kunde.mobil, kunde.telefon].filter(Boolean).map((nr) => (
                      <a key={nr} href={`tel:${nr}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                        <Phone className="h-4 w-4 text-grau" strokeWidth={1.7} />
                        {nr}
                      </a>
                    ))}
                  </span>
                )}
              </Angabe>
              <Angabe label="E-Mail">
                {kunde.email && (
                  <a href={`mailto:${kunde.email}`} className="inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                    <Mail className="h-4 w-4 text-grau" strokeWidth={1.7} />
                    {kunde.email}
                  </a>
                )}
              </Angabe>
              {kunde.art !== 'privat' && <Angabe label="USt-IdNr.">{kunde.ust_id}</Angabe>}
              {kunde.art !== 'privat' && kunde.reverse_charge && <Angabe label="Umsatzsteuer">Steuerschuldumkehr nach § 13b UStG</Angabe>}
              {kunde.art === 'oeffentlich' && <Angabe label="Leitweg-ID">{kunde.leitweg_id}</Angabe>}
              <Angabe label="Gekommen über">{kunde.quelle && ANFRAGE_QUELLEN[kunde.quelle]}</Angabe>
              <Angabe label="Zahlungsziel">{kunde.zahlungsziel_tage != null && `${kunde.zahlungsziel_tage} Tage`}</Angabe>
              {kunde.notiz && (
                <Angabe label="Notiz" className="sm:col-span-2">
                  <span className="whitespace-pre-wrap">{kunde.notiz}</span>
                </Angabe>
              )}
            </div>
          </Karte>

          <EigeneFelderKarte bereich="kunde" id={kunde.id} werte={kunde.felder} darfAendern={darfSchreiben} />

          <Karte>
            <KartenKopf
              titel="Objekte"
              aktion={
                darfSchreiben && (
                  <Knopf variante="sekundaer" groesse="klein" onClick={() => setObjektDialog({ offen: true })}>
                    <Plus className="h-4 w-4" />
                    Objekt
                  </Knopf>
                )
              }
            />
            {objekte.length === 0 ? (
              <p className="px-5 py-6 text-grau">Kein Objekt hinterlegt. Ohne Objekt gilt die Anschrift des Kunden als Einsatzort.</p>
            ) : (
              <ul className="divide-y divide-linie">
                {objekte.map((o) => (
                  <li key={o.id} className="flex items-start gap-3 px-5 py-3">
                    <Building2 className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                    <div className="min-w-0 flex-1">
                      <ZeilenLink to="/objekte/$objektId" params={{ objektId: o.id }}>
                        {o.bezeichnung}
                      </ZeilenLink>
                      <p className="text-sm text-grau">{anschrift(o) || 'Ohne Anschrift'}</p>
                      {o.notiz && <p className="mt-0.5 whitespace-pre-wrap text-sm">{o.notiz}</p>}
                    </div>
                    {darfSchreiben && (
                      <div className="flex gap-1">
                        <Knopf variante="still" groesse="klein" onClick={() => setObjektDialog({ offen: true, objekt: o })} aria-label={`${o.bezeichnung} bearbeiten`}>
                          <Pencil className="h-4 w-4" />
                        </Knopf>
                        <Knopf variante="still" groesse="klein" onClick={() => setObjektLoeschen(o)} aria-label={`${o.bezeichnung} löschen`}>
                          <Trash2 className="h-4 w-4" />
                        </Knopf>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Karte>

          {buero && (
            <Karte>
              <KartenKopf titel="Angebote" />
              {vorgaenge.data?.angebote.length ? (
                <ul className="divide-y divide-linie">
                  {vorgaenge.data.angebote.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                      <ZeilenLink to="/angebote/$angebotId" params={{ angebotId: a.id }} className="min-w-0 basis-full truncate sm:flex-1 sm:basis-0">
                        <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                      </ZeilenLink>
                      <span className="text-sm text-grau">{datum(a.datum)}</span>
                      <span className="zahl">{euro(a.brutto_cents)}</span>
                      <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-grau">Noch kein Angebot.</p>
              )}
            </Karte>
          )}

          <Karte>
            <KartenKopf titel="Aufträge" />
            {vorgaenge.data?.auftraege.length ? (
              <ul className="divide-y divide-linie">
                {vorgaenge.data.auftraege.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: a.id }} className="min-w-0 flex-1 truncate">
                      <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                    </ZeilenLink>
                    <Badge variante={AUFTRAG_STATUS[a.status].variante}>{AUFTRAG_STATUS[a.status].label}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-grau">Noch kein Auftrag.</p>
            )}
          </Karte>

          {buero && (
            <Karte>
              <KartenKopf titel="Rechnungen" />
              {vorgaenge.data?.rechnungen.length ? (
                <ul className="divide-y divide-linie">
                  {vorgaenge.data.rechnungen.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                      <ZeilenLink to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }} className="min-w-0 basis-full truncate sm:flex-1 sm:basis-0">
                        <span className="zahl font-normal text-grau">{r.nummer ?? 'Entwurf'}</span> {r.titel}
                      </ZeilenLink>
                      <span className="text-sm text-grau">{datum(r.datum)}</span>
                      <span className="zahl">{euro(r.forderung_cents)}</span>
                      <Badge variante={RECHNUNG_STATUS[r.status].variante}>{RECHNUNG_STATUS[r.status].label}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-grau">Noch keine Rechnung.</p>
              )}
            </Karte>
          )}
        </div>

        {buero && (
          <div>
            <Verlauf bezug={{ kunde_id: kundeId }} />
          </div>
        )}
      </div>

      <KundeDialog offen={bearbeiten} onOffen={setBearbeiten} kunde={kunde} />
      <ObjektDialog offen={objektDialog.offen} onOffen={(offen) => setObjektDialog((alt) => ({ ...alt, offen }))} kunde={kunde} objekt={objektDialog.objekt} />
      <Bestaetigen
        offen={objektLoeschen !== null}
        onOffen={(offen) => !offen && setObjektLoeschen(null)}
        titel="Objekt löschen?"
        text={`„${objektLoeschen?.bezeichnung}“ wird gelöscht. Angebote und Aufträge bleiben erhalten, verlieren aber den Verweis auf das Objekt.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          objektLoeschen &&
          loeschen.mutate(objektLoeschen.id, {
            onSuccess: () => {
              toast.success('Objekt gelöscht')
              setObjektLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
