import { useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { CheckCircle2, FileCode2, Printer, XCircle } from 'lucide-react'
import { Meldung } from '#/components/ui/bausteine'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { AngebotBlatt } from '#/features/angebote/angebot-blatt'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { xrechnungXml } from '#/features/rechnungen/erechnung'
import { RechnungBlatt } from '#/features/rechnungen/rechnung-blatt'
import { BerichtBlatt, type BerichtAnsicht } from '#/features/portal/bericht'
import { BewertungSeite, type BewertungAnsicht } from '#/features/portal/bewertung'
import { portalERechnungBereit, type PortalRechnungDaten } from '#/features/portal/erechnung'
import { ProjektSeite, type ProjektAnsicht } from '#/features/portal/projekt'
import { Hinweisseite, Rahmen } from '#/features/portal/rahmen'
import { Unterschrift, type UnterschriftHandle } from '#/features/portal/unterschrift'
import type { BelegEmpfaenger, BelegPartei } from '#/features/belege/beleg-blatt'
import type { BelegPosition } from '#/features/belege/typen'
import { supabase } from '#/lib/supabase'
import { datum, heuteInDeutschland } from '#/lib/format'

// Das Kundenportal: Der Kunde des Betriebs öffnet den Link aus der Mail,
// sieht Angebot, Rechnung, Projektseite oder Abschlussbericht, nimmt das
// Angebot mit Unterschrift an oder gibt eine Bewertung ab.
// Ohne Konto, ohne Anmeldung. Der Zugriff hängt allein am Token.

type Position = Omit<BelegPosition, 'id' | 'sortierung' | 'katalog_id'>

interface AngebotAnsicht {
  art: 'angebot'
  betrieb: BelegPartei
  kunde: BelegEmpfaenger
  positionen: Position[]
  angebot: {
    nummer: string
    typ: 'angebot' | 'nachtrag'
    status: 'entwurf' | 'versendet' | 'angenommen' | 'abgelehnt' | 'abgelaufen'
    titel: string
    datum: string
    gueltig_bis: string | null
    vortext: string | null
    nachtext: string | null
    /** Nachlass auf den ganzen Beleg in Prozent. */
    rabatt_prozent?: number | null
    brutto_cents: number
    angenommen_am: string | null
    abgelehnt_am: string | null
    unterschrift_name: string | null
  }
}

interface RechnungAnsicht {
  art: 'rechnung'
  betrieb: BelegPartei
  kunde: (BelegEmpfaenger & { art?: string | null; firma?: string | null; anrede?: string | null; vorname?: string | null; nachname?: string | null }) | null
  /** Statt der Kennung trägt jede Position eine laufende Nummer; Unterpositionen nennen die ihrer Hauptposition. */
  positionen: (Position & { nr?: number | null; eltern_nr?: number | null })[]
  rechnung: Parameters<typeof RechnungBlatt>[0]['rechnung'] & PortalRechnungDaten['rechnung']
}

type Ansicht = AngebotAnsicht | RechnungAnsicht | BerichtAnsicht | BewertungAnsicht | ProjektAnsicht

const portalAbfrage = (token: string) =>
  queryOptions({
    queryKey: ['portal', token],
    queryFn: async (): Promise<Ansicht | null> => {
      const { data, error } = await supabase.rpc('portal_ansicht', { p_token: token })
      if (error) throw new Error('Die Seite konnte nicht geladen werden. Bitte versuchen Sie es später noch einmal.')
      return (data as unknown as Ansicht | null) ?? null
    },
    staleTime: Infinity,
    retry: false,
  })

export const Route = createFileRoute('/portal/$token')({
  // Nur im Browser: Linkvorschauen von Mail- und Messenger-Diensten sollen
  // nicht als „Kunde hat geöffnet“ zählen.
  ssr: false,
  head: () => ({ meta: [{ title: 'Ihr Dokument – Polier' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(portalAbfrage(params.token)),
  component: Portal,
})

function Portal() {
  const { token } = Route.useParams()
  const { data: ansicht } = useSuspenseQuery(portalAbfrage(token))

  if (!ansicht) {
    return (
      <Rahmen>
        <Hinweisseite
          titel="Dieser Link ist nicht mehr gültig."
          text="Er ist abgelaufen oder wurde zurückgezogen. Bitte wenden Sie sich an den Betrieb, von dem Sie den Link bekommen haben."
        />
      </Rahmen>
    )
  }

  if (ansicht.art === 'bewertung') {
    return (
      <Rahmen betrieb={ansicht.betrieb.name}>
        <BewertungSeite token={token} ansicht={ansicht} />
      </Rahmen>
    )
  }

  if (ansicht.art === 'projekt') {
    return (
      <Rahmen betrieb={ansicht.betrieb.name}>
        <ProjektSeite ansicht={ansicht} />
      </Rahmen>
    )
  }

  // Die E-Rechnung gibt es, wenn der Rechnung keine Pflichtangabe fehlt.
  const eRechnung = ansicht.art === 'rechnung' ? portalERechnungBereit(ansicht) : null

  return (
    <Rahmen betrieb={ansicht.betrieb.name}>
      <div className="nicht-drucken mb-4 flex flex-wrap justify-end gap-2">
        {eRechnung && (
          <Knopf variante="sekundaer" onClick={() => dateiSpeichern(xrechnungXml(eRechnung), `${eRechnung.nummer}_xrechnung.xml`, 'application/xml')}>
            <FileCode2 className="h-4 w-4" />
            E-Rechnung (XRechnung) speichern
          </Knopf>
        )}
        <Knopf variante="sekundaer" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {ansicht.art === 'bericht' ? 'Drucken' : 'Drucken oder als PDF speichern'}
        </Knopf>
      </div>
      {ansicht.art === 'angebot' ? (
        <>
          <AngebotBlatt angebot={ansicht.angebot} absender={ansicht.betrieb} empfaenger={ansicht.kunde} positionen={ansicht.positionen} />
          <Entscheidung token={token} ansicht={ansicht} />
        </>
      ) : ansicht.art === 'bericht' ? (
        <BerichtBlatt ansicht={ansicht} />
      ) : (
        <RechnungBlatt
          rechnung={ansicht.rechnung}
          absender={ansicht.betrieb}
          empfaenger={{
            name: ansicht.kunde?.name,
            zusatz:
              ansicht.kunde?.firma && (ansicht.kunde.vorname || ansicht.kunde.nachname)
                ? [ansicht.kunde.anrede, ansicht.kunde.vorname, ansicht.kunde.nachname].filter(Boolean).join(' ')
                : null,
            strasse: ansicht.kunde?.strasse,
            plz: ansicht.kunde?.plz,
            ort: ansicht.kunde?.ort,
          }}
          empfaengerArt={ansicht.kunde?.art}
          positionen={ansicht.positionen}
        />
      )}
    </Rahmen>
  )
}

function Entscheidung({ token, ansicht }: { token: string; ansicht: AngebotAnsicht }) {
  const queryClient = useQueryClient()
  const unterschrift = useRef<UnterschriftHandle>(null)
  const [name, setName] = useState(ansicht.kunde.name ?? '')
  const [einverstanden, setEinverstanden] = useState(false)
  const [unterschrieben, setUnterschrieben] = useState(false)
  const [ablehnen, setAblehnen] = useState(false)
  const { angebot } = ansicht
  const abgelaufen = angebot.status === 'versendet' && angebot.gueltig_bis !== null && angebot.gueltig_bis < heuteInDeutschland()

  const entscheiden = useMutation({
    mutationFn: async (annehmen: boolean) => {
      const { error } = await supabase.rpc('portal_angebot_entscheiden', {
        p_token: token,
        p_annehmen: annehmen,
        p_name: name.trim() || undefined,
        p_unterschrift: annehmen ? (unterschrift.current?.bild() ?? undefined) : undefined,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      setAblehnen(false)
      return queryClient.invalidateQueries({ queryKey: ['portal', token] })
    },
  })

  if (angebot.status === 'angenommen') {
    return (
      <Meldung variante="erfolg" className="nicht-drucken mx-auto mt-5 flex max-w-[210mm] gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-erfolg" strokeWidth={1.7} />
        <span>
          <strong>Vielen Dank, Ihr Auftrag ist bestätigt.</strong> Sie haben das Angebot am {datum(angebot.angenommen_am)} angenommen. {ansicht.betrieb.name} meldet sich bei Ihnen
          wegen des Termins.
        </span>
      </Meldung>
    )
  }
  if (angebot.status === 'abgelehnt') {
    return (
      <Meldung variante="hinweis" className="nicht-drucken mx-auto mt-5 flex max-w-[210mm] gap-3">
        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-hinweis" strokeWidth={1.7} />
        <span>Sie haben dieses Angebot abgelehnt. Wenn Sie es sich anders überlegen, melden Sie sich bitte direkt bei {ansicht.betrieb.name}.</span>
      </Meldung>
    )
  }
  if (angebot.status !== 'versendet') return null
  if (abgelaufen) {
    return (
      <Meldung variante="hinweis" className="nicht-drucken mx-auto mt-5 max-w-[210mm]">
        Die Gültigkeit dieses Angebots ist am {datum(angebot.gueltig_bis)} abgelaufen. Bitte wenden Sie sich an {ansicht.betrieb.name}
        {ansicht.betrieb.telefon ? `, Telefon ${ansicht.betrieb.telefon}` : ''}.
      </Meldung>
    )
  }

  const bereit = name.trim().length >= 2 && einverstanden && unterschrieben

  return (
    <section className="nicht-drucken mx-auto mt-5 max-w-[210mm] rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-8" aria-labelledby="annahme">
      <h2 id="annahme">Angebot annehmen</h2>
      <p className="mt-1 text-grau">Mit Ihrer Unterschrift erteilen Sie den Auftrag zu den oben genannten Leistungen und Preisen.</p>
      <div className="mt-5 grid gap-4">
        <Feld label="Ihr Name">{(id) => <Eingabe id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="max-w-sm" />}</Feld>
        <div>
          <span className="mb-1 block text-sm font-semibold">Unterschrift</span>
          <Unterschrift ref={unterschrift} onGeaendert={(leer) => setUnterschrieben(!leer)} />
        </div>
        <label className="flex items-start gap-2.5">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={einverstanden} onChange={(e) => setEinverstanden(e.target.checked)} />
          <span>
            Ich nehme das Angebot {angebot.nummer} vom {datum(angebot.datum)} verbindlich an.
          </span>
        </label>
        {entscheiden.isError && <Meldung variante="fehler">{entscheiden.error.message}</Meldung>}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Knopf disabled={!bereit} laedt={entscheiden.isPending && entscheiden.variables === true} onClick={() => entscheiden.mutate(true)}>
            <CheckCircle2 className="h-4 w-4" />
            Verbindlich annehmen
          </Knopf>
          <Knopf variante="still" onClick={() => setAblehnen(true)}>
            Angebot ablehnen
          </Knopf>
        </div>
      </div>
      <Bestaetigen
        offen={ablehnen}
        onOffen={setAblehnen}
        titel="Angebot ablehnen?"
        text={`${ansicht.betrieb.name} erfährt, dass Sie das Angebot nicht annehmen möchten.`}
        aktion="Ablehnen"
        gefahr
        laedt={entscheiden.isPending}
        onBestaetigt={() => entscheiden.mutate(false)}
      />
    </section>
  )
}
