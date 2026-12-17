import { useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Archive, Ban, Check, MapPin, MoreHorizontal, Pencil, Phone, Play, RotateCcw, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { AbschlussberichtKarte } from '#/features/abschlussbericht/karte'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { ProjektseiteKarte } from '#/features/projektseite/karte'
import { AuftragDialog } from '#/features/auftraege/auftrag-dialog'
import { auftragAbfrage, einsatzort, kartenLink, useAuftragAendern, type AuftragStatus } from '#/features/auftraege/abfragen'
import { AbnahmeKarte, BautagebuchKarte, MaengelKarte, TermineKarte, ZeitenKarte } from '#/features/auftraege/baustelle-karten'
import { AngeboteKarte } from '#/features/auftraege/kaufmaennisch-karten'
import { RechnungenKarte } from '#/features/rechnungen/auftrag-rechnungen'
import { DateienKarte } from '#/features/dateien/dateien'
import { MaterialKarte } from '#/features/material/karte'
import { useBewertungAnfragen } from '#/features/bewertungen/abfragen'
import { name } from '#/features/mitarbeiter/abfragen'
import { NachkalkulationKarte } from '#/features/nachkalkulation/karte'
import { ProtokolleKarte } from '#/features/protokolle/protokolle-karte'
import { SubunternehmerEinsaetzeKarte } from '#/features/subunternehmer/einsaetze-karte'
import { TagesberichteKarte } from '#/features/tagesberichte/karte'
import { EigeneFelderKarte } from '#/features/felder/felder-karte'
import { Verlauf } from '#/features/verlauf/verlauf'
import { istBuero, useKontext } from '#/lib/kontext'
import { kopieren } from '#/lib/kopieren'
import { datum } from '#/lib/format'
import { AUFTRAG_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/auftraege/$auftragId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(auftragAbfrage(params.auftragId)),
  component: AuftragSeite,
})

function AuftragSeite() {
  const { auftragId } = Route.useParams()
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const darfSchreiben = buero && abo.schreibbar
  const navigate = useNavigate()
  const { data: auftrag } = useSuspenseQuery(auftragAbfrage(auftragId))
  const aendern = useAuftragAendern(auftragId)
  const bewertungAnfragen = useBewertungAnfragen()
  const [bearbeiten, setBearbeiten] = useState(false)
  const [stornieren, setStornieren] = useState(false)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)

  const ort = einsatzort(auftrag)
  const telefon = [auftrag.kunden?.mobil, auftrag.kunden?.telefon].filter((nr): nr is string => Boolean(nr))

  const status = (neu: AuftragStatus, meldung: string) =>
    aendern.mutate(
      // Wer wieder öffnet, schließt später neu ab: das alte Abschlussdatum fällt weg.
      { status: neu, ...(neu === 'geplant' || neu === 'in_arbeit' ? { abgeschlossen_am: null } : {}) },
      { onSuccess: () => toast.success(meldung), onError: (e) => toast.error(e.message) },
    )

  const archivieren = () =>
    aendern.mutate(
      { archiviert_am: new Date().toISOString() },
      {
        onSuccess: () => {
          toast.success('Auftrag archiviert')
          void navigate({ to: '/auftraege' })
        },
        onError: (e) => toast.error(e.message),
      },
    )

  return (
    <>
      <Seitenkopf
        titel={auftrag.titel}
        zurueck={{ to: '/auftraege' }}
        badge={
          <>
            <Badge variante={AUFTRAG_STATUS[auftrag.status].variante}>{AUFTRAG_STATUS[auftrag.status].label}</Badge>
            {auftrag.archiviert_am && <Badge variante="hinweis">Archiviert</Badge>}
          </>
        }
        untertitel={
          <>
            <span className="zahl">{auftrag.nummer}</span>
            {auftrag.kunden && ` · ${auftrag.kunden.anzeigename}`}
          </>
        }
        aktionen={
          darfSchreiben && (
            <>
              {auftrag.status === 'geplant' && (
                <Knopf onClick={() => status('in_arbeit', 'Auftrag ist in Arbeit')} laedt={aendern.isPending}>
                  <Play className="h-4 w-4" />
                  Arbeit beginnen
                </Knopf>
              )}
              {auftrag.status === 'in_arbeit' && (
                <Knopf onClick={() => status('abgeschlossen', 'Auftrag abgeschlossen')} laedt={aendern.isPending}>
                  <Check className="h-4 w-4" />
                  Abschließen
                </Knopf>
              )}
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
                {auftrag.status === 'in_arbeit' && (
                  <MenuePunkt icon={RotateCcw} onSelect={() => status('geplant', 'Auftrag ist wieder geplant')}>
                    Zurück auf geplant
                  </MenuePunkt>
                )}
                {auftrag.status === 'abgeschlossen' && (
                  <MenuePunkt icon={RotateCcw} onSelect={() => status('in_arbeit', 'Auftrag wieder geöffnet')}>
                    Wieder öffnen
                  </MenuePunkt>
                )}
                {auftrag.status === 'storniert' && (
                  <MenuePunkt icon={RotateCcw} onSelect={() => status('geplant', 'Auftrag wieder aufgenommen')}>
                    Wieder aufnehmen
                  </MenuePunkt>
                )}
                {(auftrag.status === 'geplant' || auftrag.status === 'in_arbeit' || auftrag.status === 'abgeschlossen') && (
                  <MenuePunkt icon={Ban} gefahr onSelect={() => setStornieren(true)}>
                    Stornieren
                  </MenuePunkt>
                )}
                {(auftrag.status === 'abgeschlossen' || auftrag.status === 'abgerechnet') && (
                  <MenuePunkt
                    icon={Star}
                    onSelect={() =>
                      bewertungAnfragen.mutate(
                        { kundeId: auftrag.kunde_id, auftragId },
                        {
                          // Der Link liegt in der Zwischenablage, und der Entwurf an den Kunden geht gleich auf.
                          onSuccess: async (url) => {
                            setNachricht({ kundeId: auftrag.kunde_id, anlass: 'bewertung', link: url, titel: auftrag.titel, verlauf: { auftrag_id: auftragId } })
                            if (await kopieren(url)) toast.success('Link zur Bewertung kopiert')
                          },
                          onError: (e) => toast.error(e.message),
                        },
                      )
                    }
                  >
                    Bewertung anfragen
                  </MenuePunkt>
                )}
                {!auftrag.archiviert_am && (
                  <>
                    <MenueTrenner />
                    <MenuePunkt icon={Archive} onSelect={archivieren}>
                      Archivieren
                    </MenuePunkt>
                  </>
                )}
              </Menue>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Karte>
            <KartenKopf titel="Auftrag" />
            <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Angabe label="Kunde">
                {auftrag.kunden && (
                  <Link to="/kunden/$kundeId" params={{ kundeId: auftrag.kunden.id }} className="font-semibold hover:text-signal-hover">
                    {auftrag.kunden.anzeigename}
                  </Link>
                )}
              </Angabe>
              <Angabe label="Telefon">
                {telefon.length > 0 && (
                  <span className="flex flex-col gap-0.5">
                    {telefon.map((nr) => (
                      <a key={nr} href={`tel:${nr.replace(/[^+\d]/g, '')}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                        <Phone className="h-4 w-4 text-grau" strokeWidth={1.7} />
                        {nr}
                      </a>
                    ))}
                  </span>
                )}
              </Angabe>
              <Angabe label="Einsatzort" className="sm:col-span-2">
                {(ort.text || ort.bezeichnung) && (
                  <span className="inline-flex items-start gap-2">
                    <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                    <span>
                      {ort.bezeichnung && <span className="block font-semibold">{ort.bezeichnung}</span>}
                      {ort.text ? (
                        <a href={kartenLink(ort.text)} target="_blank" rel="noreferrer" className="hover:text-signal-hover hover:underline">
                          {ort.text}
                        </a>
                      ) : (
                        <span className="text-grau">Keine Anschrift hinterlegt</span>
                      )}
                      {auftrag.objekte?.notiz && <span className="mt-0.5 block whitespace-pre-wrap text-sm text-grau">{auftrag.objekte.notiz}</span>}
                    </span>
                  </span>
                )}
              </Angabe>
              <Angabe label="Zeitraum geplant">
                {(auftrag.start_geplant || auftrag.ende_geplant) && (
                  <span className="zahl">
                    {auftrag.start_geplant ? datum(auftrag.start_geplant) : 'offen'} – {auftrag.ende_geplant ? datum(auftrag.ende_geplant) : 'offen'}
                  </span>
                )}
              </Angabe>
              <Angabe label="Verantwortlich">{auftrag.mitarbeiter && name(auftrag.mitarbeiter)}</Angabe>
              {auftrag.abgeschlossen_am && (
                <Angabe label="Abgeschlossen am">
                  <span className="zahl">{datum(auftrag.abgeschlossen_am)}</span>
                </Angabe>
              )}
              {auftrag.beschreibung && (
                <Angabe label="Beschreibung" className="sm:col-span-2">
                  <span className="whitespace-pre-wrap">{auftrag.beschreibung}</span>
                </Angabe>
              )}
            </div>
          </Karte>

          <EigeneFelderKarte bereich="auftrag" id={auftrag.id} werte={auftrag.felder} darfAendern={darfSchreiben} />

          {buero && <AngeboteKarte auftrag={auftrag} />}
          {buero && <RechnungenKarte auftrag={auftrag} />}
          {buero && <NachkalkulationKarte auftragId={auftragId} auftragStatus={auftrag.status} />}
          <MaterialKarte auftragId={auftragId} auftragStatus={auftrag.status} />
          {buero && <SubunternehmerEinsaetzeKarte auftragId={auftragId} />}
          <TagesberichteKarte auftragId={auftragId} />
          <ProtokolleKarte auftragId={auftragId} kundeId={auftrag.kunde_id} objektId={auftrag.objekt_id} />
          <BautagebuchKarte auftragId={auftragId} />
          <MaengelKarte auftragId={auftragId} />
          <DateienKarte bezug="auftrag" bezugId={auftragId} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <TermineKarte auftragId={auftragId} />
          <ZeitenKarte auftragId={auftragId} />
          <AbnahmeKarte auftrag={auftrag} />
          {buero && <ProjektseiteKarte auftragId={auftragId} kundeId={auftrag.kunde_id} titel={auftrag.titel} />}
          {buero && <AbschlussberichtKarte auftragId={auftragId} kundeId={auftrag.kunde_id} titel={auftrag.titel} />}
          {buero && <Verlauf bezug={{ auftrag_id: auftragId }} weitere={{ kunde_id: auftrag.kunde_id }} />}
        </div>
      </div>

      {buero && <AuftragDialog offen={bearbeiten} onOffen={setBearbeiten} auftrag={auftrag} />}
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
      <Bestaetigen
        offen={stornieren}
        onOffen={setStornieren}
        titel="Auftrag stornieren?"
        text="Der Auftrag bleibt mit allen Einträgen erhalten und lässt sich wieder aufnehmen. Rechnungen stornierst du getrennt in der Rechnung."
        aktion="Stornieren"
        gefahr
        laedt={aendern.isPending}
        onBestaetigt={() =>
          aendern.mutate(
            { status: 'storniert' },
            {
              onSuccess: () => {
                toast.success('Auftrag storniert')
                setStornieren(false)
              },
              onError: (e) => toast.error(e.message),
            },
          )
        }
      />
    </>
  )
}
