import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CircleCheckBig, FileText, Filter, Receipt, SlidersHorizontal, Star, Wrench, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, Laden, Leer, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { portalUrl } from '#/features/angebote/abfragen'
import { useBewertungAnfragen } from '#/features/bewertungen/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { freigabenAbfrage, regelnAbfrage, useEntscheidungZurueck, useFreigabeEntscheiden, type Freigabe } from '#/features/regeln/abfragen'
import { REGELN, regelVorlage, vorschlagGrund, type RegelArt } from '#/features/regeln/regeln'
import { heuteInDeutschland } from '#/lib/format'
import { euro } from '#/lib/geld'
import { nurBuero, useKontext } from '#/lib/kontext'
import { daten, supabase } from '#/lib/supabase'

export const Route = createFileRoute('/_app/freigaben')({
  beforeLoad: nurBuero,
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(freigabenAbfrage), context.queryClient.ensureQueryData(regelnAbfrage)]),
  component: Freigaben,
})

const ICONS: Record<RegelArt, LucideIcon> = {
  anfrage_beantworten: Filter,
  angebot_nachfassen: FileText,
  zahlung_erinnern: Receipt,
  bewertung_anfragen: Star,
  wartung_ankuendigen: Wrench,
}

/** Der Link, unter dem der Kunde das Angebot sieht, falls gerade einer gilt. Angelegt wird hier keiner. */
async function angebotLink(angebotId: string): Promise<string | null> {
  const { data } = await supabase
    .from('portal_links')
    .select('token')
    .eq('angebot_id', angebotId)
    .is('widerrufen_am', null)
    .gt('gueltig_bis', new Date().toISOString())
    .order('erstellt_am', { ascending: false })
    .limit(1)
  return data?.[0] ? portalUrl(data[0].token) : null
}

/** Stellt zusammen, was die Nachricht zu einem Vorschlag braucht. Ein fehlender Link hält nichts auf. */
async function nachrichtVorbereiten(f: Freigabe, bewertungAnfragen: (werte: { kundeId: string; auftragId: string }) => Promise<string>): Promise<NachrichtBezug> {
  const heute = heuteInDeutschland()
  if (f.art === 'zahlung_erinnern') {
    const { data, error } = await supabase.rpc('rechnung_portal_link', { p_rechnung_id: f.bezug_id })
    const link = error ? null : portalUrl(data)
    return {
      kundeId: f.kunde_id,
      anlass: 'rechnung',
      nummer: f.nummer,
      titel: f.titel,
      betragCents: f.betrag_cents,
      datum: f.datum,
      link,
      verlauf: { rechnung_id: f.bezug_id },
      vorschlag: regelVorlage(f.art, { nummer: !!f.nummer, datum: !!f.datum, link: !!link }),
    }
  }
  if (f.art === 'angebot_nachfassen') {
    const link = await angebotLink(f.bezug_id)
    // Ein abgelaufenes Datum gehört nicht in die Nachfrage.
    const gueltig = f.datum && f.datum >= heute ? f.datum : null
    return {
      kundeId: f.kunde_id,
      anlass: 'angebot',
      nummer: f.nummer,
      titel: f.titel,
      betragCents: f.betrag_cents,
      datum: gueltig,
      link,
      verlauf: { angebot_id: f.bezug_id },
      vorschlag: regelVorlage(f.art, { nummer: !!f.nummer, datum: !!gueltig, link: !!link }),
    }
  }
  if (f.art === 'anfrage_beantworten') {
    const anfrage = daten(await supabase.from('anfragen').select('kunde_id, kontakt_name, kontakt_email, kontakt_telefon').eq('id', f.bezug_id).single())
    return {
      kundeId: anfrage.kunde_id,
      kontakt: { name: anfrage.kontakt_name, email: anfrage.kontakt_email, telefon: anfrage.kontakt_telefon },
      anlass: 'anfrage',
      titel: f.titel,
      verlauf: { anfrage_id: f.bezug_id },
      vorschlag: regelVorlage(f.art),
    }
  }
  if (f.art === 'bewertung_anfragen') {
    if (!f.kunde_id) throw new Error('Zu diesem Auftrag fehlt der Kunde.')
    const link = await bewertungAnfragen({ kundeId: f.kunde_id, auftragId: f.bezug_id })
    return { kundeId: f.kunde_id, anlass: 'bewertung', titel: f.titel, link, verlauf: { auftrag_id: f.bezug_id } }
  }
  return { kundeId: f.kunde_id, anlass: 'wartung', titel: f.titel, datum: f.datum, vorschlag: regelVorlage(f.art, { datum: !!f.datum }) }
}

function Freigaben() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const freigaben = useQuery(freigabenAbfrage)
  const regeln = useQuery(regelnAbfrage)
  const entscheiden = useFreigabeEntscheiden()
  const zurueck = useEntscheidungZurueck()
  const bewertungAnfragen = useBewertungAnfragen()
  const [offen, setOffen] = useState<{ freigabe: Freigabe; bezug: NachrichtBezug } | null>(null)

  const vorbereiten = useMutation({
    mutationFn: (f: Freigabe) => nachrichtVorbereiten(f, bewertungAnfragen.mutateAsync),
    onSuccess: (bezug, freigabe) => setOffen({ freigabe, bezug }),
    onError: (e) => toast.error(e.message),
    // Mit der Anfrage ist der Vorschlag zur Bewertung erledigt, auch wenn die Nachricht nicht rausgeht.
    onSettled: (_bezug, _fehler, f) => f.art === 'bewertung_anfragen' && void freigaben.refetch(),
  })

  const liste = freigaben.data ?? []
  const aktiv = (regeln.data ?? []).some((r) => r.modus === 'vorschlag')
  const heute = heuteInDeutschland()

  async function nichtNoetig(f: Freigabe) {
    try {
      const { id } = await entscheiden.mutateAsync({ freigabe: f, entscheidung: 'verworfen' })
      toast.success('Vorschlag verworfen', { action: { label: 'Zurückholen', onClick: () => zurueck.mutate(id, { onError: (e) => toast.error(e.message) }) } })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    }
  }

  // Die Nachricht ist raus oder ans Mailprogramm übergeben: Der Vorschlag ist erledigt.
  function verschickt() {
    const f = offen?.freigabe
    if (!f || f.art === 'bewertung_anfragen') return
    entscheiden.mutate({ freigabe: f, entscheidung: 'erledigt' }, { onError: (e) => toast.error(`Der Vorschlag bleibt stehen: ${e.message}`) })
  }

  return (
    <>
      <Seitenkopf
        titel="Freigaben"
        untertitel="Was deine Regeln vorschlagen. Was hier liegt, geht erst hinaus, wenn du zustimmst."
        aktionen={
          <KnopfLink to="/regeln" variante="sekundaer">
            <SlidersHorizontal className="h-4 w-4" />
            Regeln
          </KnopfLink>
        }
      />

      {freigaben.error && (
        <Meldung variante="fehler" className="mb-4">
          {freigaben.error.message}
        </Meldung>
      )}

      <Karte>
        {freigaben.isPending || regeln.isPending ? (
          <Laden className="py-12" />
        ) : liste.length === 0 ? (
          aktiv ? (
            <Leer icon={CircleCheckBig} titel="Nichts offen" text="Sobald eine Regel greift, liegt der Vorschlag hier und wartet auf dein Ja oder Nein." />
          ) : (
            <Leer
              icon={SlidersHorizontal}
              titel="Noch keine Regel eingeschaltet"
              text="Regeln sagen Polier, wann es dir etwas vorlegt: die Erinnerung an eine offene Rechnung, die Nachfrage zum Angebot, die Bitte um eine Bewertung."
              aktion={<KnopfLink to="/regeln">Regeln einstellen</KnopfLink>}
            />
          )
        ) : (
          <ul className="divide-y divide-linie">
            {liste.map((f) => {
              const info = REGELN[f.art]
              const Icon = ICONS[f.art]
              const wartet = vorbereiten.isPending && vorbereiten.variables.art === f.art && vorbereiten.variables.bezug_id === f.bezug_id
              return (
                <li key={`${f.art}-${f.bezug_id}-${f.stichtag}`} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-signal-tint">
                      <Icon className="h-[18px] w-[18px] text-signal" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold">{info.vorschlag}</p>
                      <p className="break-words">
                        {f.kunde && <span>{f.kunde} · </span>}
                        <Vorgang freigabe={f} />
                      </p>
                      <p className="text-sm text-grau">
                        {f.betrag_cents != null && f.art !== 'anfrage_beantworten' && (
                          <>
                            <span className="zahl">{euro(f.betrag_cents)}</span>
                            {f.art === 'zahlung_erinnern' ? ' offen · ' : ' · '}
                          </>
                        )}
                        {vorschlagGrund(f.art, f.stichtag, heute)}
                      </p>
                    </div>
                  </div>
                  {schreibbar && (
                    <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                      <Knopf groesse="klein" laedt={wartet} disabled={vorbereiten.isPending} onClick={() => vorbereiten.mutate(f)}>
                        {info.annehmen}
                      </Knopf>
                      <Knopf variante="sekundaer" groesse="klein" disabled={entscheiden.isPending} onClick={() => void nichtNoetig(f)}>
                        Nicht nötig
                      </Knopf>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Karte>

      <NachrichtDialog bezug={offen?.bezug ?? null} onZu={() => setOffen(null)} onVerschickt={verschickt} />
    </>
  )
}

/** Der Vorgang hinter dem Vorschlag als Link auf seine Seite. */
function Vorgang({ freigabe: f }: { freigabe: Freigabe }) {
  const text = [f.nummer, f.titel].filter(Boolean).join(' ')
  const klasse = 'font-semibold text-stahl hover:underline'
  if (f.art === 'zahlung_erinnern')
    return (
      <Link to="/rechnungen/$rechnungId" params={{ rechnungId: f.bezug_id }} className={klasse}>
        {text}
      </Link>
    )
  if (f.art === 'angebot_nachfassen')
    return (
      <Link to="/angebote/$angebotId" params={{ angebotId: f.bezug_id }} className={klasse}>
        {text}
      </Link>
    )
  if (f.art === 'anfrage_beantworten')
    return (
      <Link to="/pipeline/$anfrageId" params={{ anfrageId: f.bezug_id }} className={klasse}>
        {text}
      </Link>
    )
  if (f.art === 'bewertung_anfragen')
    return (
      <Link to="/auftraege/$auftragId" params={{ auftragId: f.bezug_id }} className={klasse}>
        {text}
      </Link>
    )
  return (
    <Link to="/wartung" className={klasse}>
      {text}
    </Link>
  )
}
