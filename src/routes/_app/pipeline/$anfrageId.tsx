import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { FileText, Mail, MapPin, MoreHorizontal, Pencil, Phone, Send, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Menue, MenuePunkt, MenueTrenner, Seitenkopf, ZeilenLink } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import {
  anfrageAbfrage,
  anfrageAngeboteAbfrage,
  rangZwischen,
  useAnfrageLoeschen,
  useAnfrageVerschieben,
  type AnfrageStatus,
} from '#/features/anfragen/abfragen'
import { AnfrageDialog } from '#/features/anfragen/anfrage-dialog'
import { Besichtigung } from '#/features/anfragen/besichtigung'
import { chance, eigeneChance, gewichteterWert } from '#/features/anfragen/chance'
import { KontaktZuKunde } from '#/features/anfragen/kontakt-zu-kunde'
import { VerlustDialog } from '#/features/anfragen/verlust-dialog'
import { name } from '#/features/mitarbeiter/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { Verlauf } from '#/features/verlauf/verlauf'
import { cn } from '#/lib/cn'
import { daten, supabase } from '#/lib/supabase'
import { nurBuero, useKontext } from '#/lib/kontext'
import { anschrift, datum, relativ } from '#/lib/format'
import { euro } from '#/lib/geld'
import { ANFRAGE_QUELLEN, ANFRAGE_SPALTEN, ANFRAGE_STATUS, ANGEBOT_STATUS, VERLUST_GRUENDE } from '#/lib/status'

export const Route = createFileRoute('/_app/pipeline/$anfrageId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) => context.queryClient.ensureQueryData(anfrageAbfrage(params.anfrageId)),
  component: AnfrageSeite,
})

function AnfrageSeite() {
  const { anfrageId } = Route.useParams()
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: anfrage } = useSuspenseQuery(anfrageAbfrage(anfrageId))
  const { data: angebote = [] } = useQuery(anfrageAngeboteAbfrage(anfrageId))
  const verschieben = useAnfrageVerschieben()
  const loeschen = useAnfrageLoeschen()

  const [bearbeiten, setBearbeiten] = useState(false)
  const [loeschenOffen, setLoeschenOffen] = useState(false)
  const [verlustOffen, setVerlustOffen] = useState(false)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)
  // Beim Angebot ohne Kunde: erst den Kunden anlegen, dann geht es von selbst weiter.
  const [kundeDialog, setKundeDialog] = useState<{ offen: boolean; danachAngebot: boolean }>({ offen: false, danachAngebot: false })

  const ort = anfrage.ort ?? (anfrage.kunden ? anschrift(anfrage.kunden) : '')
  const offen = anfrage.status !== 'gewonnen' && anfrage.status !== 'verloren'
  // Sobald ein Angebot beim Kunden liegt, stammt der Wert von dort.
  const ausAngebot = angebote.some((a) => a.status !== 'entwurf')

  /** Nachricht zur Anfrage. Liegt ein Angebot beim Kunden, geht es um dieses. */
  function nachrichtSchreiben() {
    const kontakt = { name: anfrage.kontakt_name, email: anfrage.kontakt_email, telefon: anfrage.kontakt_telefon }
    const angebot = angebote.find((a) => a.status === 'versendet')
    setNachricht(
      angebot
        ? {
            kundeId: anfrage.kunde_id,
            kontakt,
            anlass: 'angebot',
            nummer: angebot.nummer,
            titel: angebot.titel,
            betragCents: angebot.brutto_cents,
            datum: angebot.gueltig_bis,
            verlauf: { anfrage_id: anfrage.id, angebot_id: angebot.id },
          }
        : { kundeId: anfrage.kunde_id, kontakt, anlass: 'anfrage', titel: anfrage.titel, verlauf: { anfrage_id: anfrage.id } },
    )
  }

  function statusSetzen(status: AnfrageStatus) {
    if (status === anfrage.status) return
    if (status === 'verloren') {
      setVerlustOffen(true)
      return
    }
    // Ans Ende der Zielspalte: später eingegangen heißt weiter unten.
    verschieben.mutate({ id: anfrage.id, status, rang: rangZwischen(Date.now() / 1000, undefined) })
  }

  const angebotErstellen = useMutation({
    mutationFn: async (kundeId: string) =>
      daten(
        await supabase
          .from('angebote')
          .insert({ kunde_id: kundeId, anfrage_id: anfrage.id, objekt_id: anfrage.objekt_id, titel: anfrage.titel })
          .select('id')
          .single(),
      ),
    onSuccess: async (angebot) => {
      await queryClient.invalidateQueries({ queryKey: ['angebote'] })
      await queryClient.invalidateQueries({ queryKey: ['anfragen'] })
      await navigate({ to: '/angebote/$angebotId', params: { angebotId: angebot.id } })
    },
    onError: (e) => toast.error(e.message),
  })

  function angebotStarten() {
    if (anfrage.kunde_id) {
      angebotErstellen.mutate(anfrage.kunde_id)
    } else {
      toast.info('Ein Angebot braucht einen Kunden mit Anschrift. Leg ihn kurz an.')
      setKundeDialog({ offen: true, danachAngebot: true })
    }
  }

  return (
    <>
      <Seitenkopf
        titel={anfrage.titel}
        zurueck={{ to: '/pipeline' }}
        badge={<Badge variante={ANFRAGE_STATUS[anfrage.status].variante}>{ANFRAGE_STATUS[anfrage.status].label}</Badge>}
        untertitel={
          <>
            {anfrage.kunden?.anzeigename ?? anfrage.kontakt_name ?? 'Ohne Kontakt'} · eingegangen {relativ(anfrage.eingegangen_am)}
          </>
        }
        aktionen={
          schreibbar && (
            <>
              <Knopf onClick={angebotStarten} laedt={angebotErstellen.isPending}>
                <FileText className="h-4 w-4" />
                Angebot erstellen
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
                <MenuePunkt icon={Send} onSelect={nachrichtSchreiben}>
                  Nachricht schreiben
                </MenuePunkt>
                <MenueTrenner />
                <MenuePunkt icon={Trash2} gefahr onSelect={() => setLoeschenOffen(true)}>
                  Anfrage löschen
                </MenuePunkt>
              </Menue>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <Karte>
            <KartenKopf titel="Stand" />
            <div className="p-5">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Status der Anfrage">
                {ANFRAGE_SPALTEN.map((s, i) => {
                  const aktiv = anfrage.status === s
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!schreibbar || verschieben.isPending}
                      aria-pressed={aktiv}
                      onClick={() => statusSetzen(s)}
                      className={cn(
                        'inline-flex h-10 items-center gap-2 rounded-knopf border px-3.5 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed',
                        aktiv ? 'border-graphit bg-graphit text-white' : 'border-linie-stark bg-white text-graphit hover:bg-beton disabled:opacity-60',
                      )}
                    >
                      <span className={cn('zahl text-xs', aktiv ? 'text-white/60' : 'text-grau-hell')}>{i + 1}</span>
                      {ANFRAGE_STATUS[s].label}
                    </button>
                  )
                })}
              </div>
              {anfrage.status === 'verloren' && (
                <p className="mt-3 text-grau">
                  Verloren wegen: <strong className="text-graphit">{anfrage.verlust_grund ? VERLUST_GRUENDE[anfrage.verlust_grund] : 'ohne Angabe'}</strong>
                  {anfrage.abgeschlossen_am && ` · ${datum(anfrage.abgeschlossen_am)}`}
                </p>
              )}
              {anfrage.status === 'gewonnen' && anfrage.abgeschlossen_am && <p className="mt-3 text-grau">Gewonnen am {datum(anfrage.abgeschlossen_am)}.</p>}
            </div>
          </Karte>

          <Karte>
            <KartenKopf titel="Anfrage" />
            <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Angabe label="Kunde">
                {anfrage.kunden ? (
                  <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: anfrage.kunden.id }}>
                    {anfrage.kunden.anzeigename}
                  </ZeilenLink>
                ) : (
                  <span className="flex flex-col items-start gap-2">
                    <span>{anfrage.kontakt_name ?? <span className="text-grau-hell">Noch kein Kunde</span>}</span>
                    {schreibbar && (
                      <Knopf variante="sekundaer" groesse="klein" onClick={() => setKundeDialog({ offen: true, danachAngebot: false })}>
                        <UserPlus className="h-4 w-4" />
                        Als Kunde anlegen
                      </Knopf>
                    )}
                  </span>
                )}
              </Angabe>
              <Angabe label="Erreichbar unter">
                {(() => {
                  const telefon = anfrage.kontakt_telefon ?? anfrage.kunden?.mobil ?? anfrage.kunden?.telefon
                  const email = anfrage.kontakt_email ?? anfrage.kunden?.email
                  if (!telefon && !email) return null
                  return (
                    <span className="flex flex-col gap-0.5">
                      {telefon && (
                        <a href={`tel:${telefon}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                          <Phone className="h-4 w-4 text-grau" strokeWidth={1.7} />
                          {telefon}
                        </a>
                      )}
                      {email && (
                        <a href={`mailto:${email}`} className="inline-flex items-center gap-2 break-all font-semibold hover:text-signal-hover">
                          <Mail className="h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                          {email}
                        </a>
                      )}
                    </span>
                  )
                })()}
              </Angabe>
              {anfrage.kunden && anfrage.kontakt_name && anfrage.kontakt_name.trim() !== anfrage.kunden.anzeigename && (
                <Angabe label="Ansprechpartner zur Anfrage">{anfrage.kontakt_name}</Angabe>
              )}
              <Angabe label="Ort">
                {ort && (
                  <span className="inline-flex items-start gap-2">
                    <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                    {ort}
                  </span>
                )}
              </Angabe>
              {anfrage.objekte && <Angabe label="Objekt">{anfrage.objekte.bezeichnung}</Angabe>}
              <Angabe label={ausAngebot ? 'Wert netto laut Angebot' : 'Geschätzter Wert netto'}>
                {anfrage.wert_cents != null && <span className="zahl">{euro(anfrage.wert_cents)}</span>}
              </Angabe>
              {offen && (
                <Angabe label="Wahrscheinlichkeit">
                  <span className="zahl">{chance(anfrage)} %</span>
                  <span className="block text-sm text-grau">
                    {eigeneChance(anfrage) ? 'Eigene Einschätzung' : 'Richtwert der Stufe'}
                    {anfrage.wert_cents ? (
                      <>
                        {' '}
                        · gewichtet <span className="zahl">{euro(gewichteterWert(anfrage))}</span>
                      </>
                    ) : null}
                  </span>
                </Angabe>
              )}
              <Angabe label="Gekommen über">{ANFRAGE_QUELLEN[anfrage.quelle]}</Angabe>
              <Angabe label="Zuständig">{anfrage.mitarbeiter && name(anfrage.mitarbeiter)}</Angabe>
              <Angabe label="Eingegangen">{datum(anfrage.eingegangen_am)}</Angabe>
              {anfrage.beschreibung && (
                <Angabe label="Beschreibung" className="sm:col-span-2">
                  <span className="whitespace-pre-wrap">{anfrage.beschreibung}</span>
                </Angabe>
              )}
            </div>
          </Karte>

          <Besichtigung anfrage={anfrage} schreibbar={schreibbar} />

          <Karte>
            <KartenKopf
              titel="Angebote"
              aktion={
                schreibbar && (
                  <Knopf variante="sekundaer" groesse="klein" onClick={angebotStarten} laedt={angebotErstellen.isPending}>
                    <FileText className="h-4 w-4" />
                    Angebot
                  </Knopf>
                )
              }
            />
            {angebote.length === 0 ? (
              <p className="px-5 py-6 text-grau">Noch kein Angebot zu dieser Anfrage.</p>
            ) : (
              <ul className="divide-y divide-linie">
                {angebote.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    <Link to="/angebote/$angebotId" params={{ angebotId: a.id }} className="min-w-0 basis-full truncate font-semibold hover:text-signal-hover sm:flex-1 sm:basis-0">
                      <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                    </Link>
                    <span className="text-sm text-grau">{datum(a.datum)}</span>
                    <span className="zahl">{euro(a.brutto_cents)}</span>
                    <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Karte>
        </div>

        <div>
          <Verlauf bezug={{ anfrage_id: anfrageId }} weitere={{ kunde_id: anfrage.kunde_id ?? undefined }} />
        </div>
      </div>

      <AnfrageDialog offen={bearbeiten} onOffen={setBearbeiten} anfrage={anfrage} />
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
      <KontaktZuKunde
        offen={kundeDialog.offen}
        onOffen={(offen) => setKundeDialog((alt) => ({ ...alt, offen }))}
        anfrage={anfrage}
        onAngelegt={(kundeId) => {
          if (kundeDialog.danachAngebot) angebotErstellen.mutate(kundeId)
        }}
      />
      <VerlustDialog
        offen={verlustOffen}
        titel={anfrage.titel}
        laedt={verschieben.isPending}
        onAbbrechen={() => setVerlustOffen(false)}
        onBestaetigt={(grund) =>
          verschieben.mutate(
            { id: anfrage.id, status: 'verloren', rang: rangZwischen(Date.now() / 1000, undefined), verlust_grund: grund },
            { onSuccess: () => setVerlustOffen(false) },
          )
        }
      />
      <Bestaetigen
        offen={loeschenOffen}
        onOffen={setLoeschenOffen}
        titel="Anfrage löschen?"
        text={`„${anfrage.titel}“ wird mit ihrem Verlauf gelöscht. Angebote dazu bleiben erhalten, verlieren aber den Verweis auf die Anfrage.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          loeschen.mutate(anfrage.id, {
            onSuccess: async () => {
              toast.success('Anfrage gelöscht')
              await navigate({ to: '/pipeline' })
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
