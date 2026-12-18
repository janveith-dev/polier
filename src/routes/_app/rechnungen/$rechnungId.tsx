import { useMemo, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { Ban, BellRing, Coins, FileCode2, FileMinus2, HandCoins, Link2, ListChecks, Lock, MoreHorizontal, Printer, Quote, Scale, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Eingabe, Feld, MengeEingabe, Textfeld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { AufgabeDialog } from '#/features/aufgaben/aufgabe-dialog'
import { PositionenEditor, type EditorHandle } from '#/features/belege/positionen-editor'
import { NachrichtDialog } from '#/features/nachrichten/nachricht-dialog'
import { BausteinDialog } from '#/features/textbausteine/baustein-dialog'
import { bausteinEinsetzen, passendeBausteine, textbausteineAbfrage, zeilenFuer } from '#/features/textbausteine/abfragen'
import { Verlauf } from '#/features/verlauf/verlauf'
import { RechnungBlatt } from '#/features/rechnungen/rechnung-blatt'
import {
  absenderVon,
  dateiSpeichern,
  empfaengerVon,
  erechnungDaten,
  gutschriftenZuAbfrage,
  mahnungenAbfrage,
  rechnungAbfrage,
  rechnungPositionenAbfrage,
  rechnungPositionenApi,
  rechnungVerlaufAbfrage,
  stornoZuAbfrage,
  useRechnungAendern,
  zahlungenAbfrage,
} from '#/features/rechnungen/abfragen'
import { erechnungPruefen, xrechnungXml } from '#/features/rechnungen/erechnung'
import { mahntext } from '#/features/rechnungen/mahntexte'
import { ZahlungDialog } from '#/features/rechnungen/zahlung-dialog'
import { ZAHLARTEN, einbehaltOffen, einbehaltStand, forderungOffen, guthaben, gutschriftStatus, skontoAbgelaufen, skontoRest, verlaufSatz } from '#/features/rechnungen/rechenlogik'
import { portalUrl } from '#/features/angebote/abfragen'
import { daten, supabase } from '#/lib/supabase'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum, datumZeit, isoDatum, relativ } from '#/lib/format'
import { euro, menge } from '#/lib/geld'
import { MAHNSTUFEN, RECHNUNG_STATUS, RECHNUNG_TYPEN, istUeberfaellig } from '#/lib/status'

export const Route = createFileRoute('/_app/rechnungen/$rechnungId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(rechnungAbfrage(params.rechnungId)),
      context.queryClient.ensureQueryData(rechnungPositionenAbfrage(params.rechnungId)),
    ]),
  component: RechnungSeite,
})

function RechnungSeite() {
  const { rechnungId } = Route.useParams()
  const { abo, betrieb, mitarbeiter } = useKontext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: rechnung } = useSuspenseQuery(rechnungAbfrage(rechnungId))
  const { data: positionen } = useSuspenseQuery(rechnungPositionenAbfrage(rechnungId))
  const entwurf = rechnung.status === 'entwurf'
  const { data: zahlungen = [] } = useQuery({ ...zahlungenAbfrage(rechnungId), enabled: !entwurf })
  const { data: mahnungen = [] } = useQuery({ ...mahnungenAbfrage(rechnungId), enabled: !entwurf })
  const gutschriftMoeglich = rechnung.typ !== 'gutschrift' && rechnung.typ !== 'storno'
  const { data: gutschriften = [] } = useQuery({ ...gutschriftenZuAbfrage(rechnungId), enabled: !entwurf && gutschriftMoeglich })
  const { data: verlauf = [] } = useQuery({ ...rechnungVerlaufAbfrage(rechnungId), enabled: !entwurf })
  const { data: stornoRechnung } = useQuery({ ...stornoZuAbfrage(rechnungId), enabled: rechnung.status === 'storniert' && rechnung.typ !== 'storno' })
  const editor = useRef<EditorHandle>(null)
  const [dialog, setDialog] = useState<'festschreiben' | 'loeschen' | 'zahlung' | 'mahnung' | 'storno' | 'erechnung' | 'gutschrift' | 'verrechnen' | null>(null)
  const [zahlungWeg, setZahlungWeg] = useState<string | null>(null)
  const [stornoGrund, setStornoGrund] = useState('')
  const [wiedervorlage, setWiedervorlage] = useState(false)
  // Der Link fürs Kundenportal gehört in die Nachricht; null, wenn es noch keinen gibt (Entwurf).
  const [nachricht, setNachricht] = useState<{ link: string | null } | null>(null)

  const status = RECHNUNG_STATUS[rechnung.status]
  const ueberfaellig = istUeberfaellig(rechnung)
  const forderung = rechnung.forderung_cents ?? 0
  const offen = forderung - rechnung.bezahlt_cents
  const zahlbar = rechnung.status === 'offen' || rechnung.status === 'teilbezahlt'
  const istGutschrift = rechnung.typ === 'gutschrift'
  const guthabenOffen = guthaben(rechnung)
  const einbehaltRest = einbehaltOffen(rechnung)
  const heute = isoDatum()
  const skontoGebucht = zahlungen.filter((z) => z.art === 'skonto').reduce((s, z) => s + z.betrag_cents, 0)
  // Zahlungen sind möglich, solange etwas offen ist: Forderung, Guthaben oder Einbehalt.
  const kannBuchen = abo.schreibbar && rechnung.status !== 'storniert' && (istGutschrift ? zahlbar && guthabenOffen > 0 : forderungOffen(rechnung) > 0 || einbehaltRest > 0)
  const kannVerrechnen = abo.schreibbar && istGutschrift && zahlbar && guthabenOffen > 0
  const kannGutschrift = abo.schreibbar && gutschriftMoeglich && rechnung.status !== 'storniert'
  const statusAnzeige = gutschriftStatus(rechnung) ?? status
  const neuLaden = () => {
    void queryClient.invalidateQueries({ queryKey: ['rechnungen'] })
    void queryClient.invalidateQueries({ queryKey: ['auftraege'] })
  }

  const festschreiben = useMutation({
    mutationFn: async () => {
      await editor.current?.sichern()
      return daten(await supabase.rpc('rechnung_festschreiben', { p_rechnung_id: rechnungId }))
    },
    onSuccess: (nummer) => {
      toast.success(`Rechnung ${nummer} ist festgeschrieben`)
      setDialog(null)
      neuLaden()
    },
    onError: (e) => {
      setDialog(null)
      toast.error(e.message, { duration: 9000 })
    },
  })

  const loeschen = useMutation({
    mutationFn: async () => daten(await supabase.from('rechnungen').delete().eq('id', rechnungId).select('id')),
    onSuccess: () => {
      toast.success('Entwurf gelöscht')
      neuLaden()
      void navigate({ to: '/rechnungen' })
    },
    onError: (e) => toast.error(e.message),
  })

  const stornieren = useMutation({
    mutationFn: async () => daten(await supabase.rpc('rechnung_stornieren', { p_rechnung_id: rechnungId, p_grund: stornoGrund.trim() || undefined })),
    onSuccess: (stornoId) => {
      toast.success('Rechnung storniert')
      setDialog(null)
      neuLaden()
      void navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: stornoId } })
    },
    onError: (e) => toast.error(e.message),
  })

  const gutschriftErstellen = useMutation({
    mutationFn: async () => daten(await supabase.rpc('gutschrift_erstellen', { p_rechnung_id: rechnungId })),
    onSuccess: (id) => {
      setDialog(null)
      neuLaden()
      void navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: id } })
    },
    onError: (e) => {
      setDialog(null)
      toast.error(e.message, { duration: 9000 })
    },
  })

  const verrechnen = useMutation({
    mutationFn: async () => daten(await supabase.rpc('gutschrift_verrechnen', { p_gutschrift_id: rechnungId })),
    onSuccess: (betrag) => {
      toast.success(`${euro(betrag)} mit der Rechnung verrechnet`)
      setDialog(null)
      neuLaden()
    },
    onError: (e) => {
      setDialog(null)
      toast.error(e.message, { duration: 9000 })
    },
  })

  const zahlungLoeschen = useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('zahlungen').delete().eq('id', id).select('id')),
    onSuccess: () => {
      toast.success('Zahlung entfernt')
      setZahlungWeg(null)
      neuLaden()
    },
    onError: (e) => toast.error(e.message),
  })

  const portalLink = useMutation({
    mutationFn: async () => daten(await supabase.rpc('rechnung_portal_link', { p_rechnung_id: rechnungId })),
    onSuccess: (token) => void navigator.clipboard.writeText(portalUrl(token)).then(() => toast.success('Link zum Kundenportal kopiert')),
    onError: (e) => toast.error(e.message),
  })

  // Vor dem Schreiben den Link holen, damit er in der Nachricht stehen kann.
  const nachrichtOeffnen = useMutation({
    mutationFn: async () => {
      if (entwurf) return null
      const { data, error } = await supabase.rpc('rechnung_portal_link', { p_rechnung_id: rechnungId })
      return error ? null : portalUrl(data)
    },
    onSuccess: (link) => setNachricht({ link }),
    onError: () => setNachricht({ link: null }),
  })

  const xmlDaten = entwurf ? null : erechnungDaten(rechnung, positionen, `${mitarbeiter.vorname} ${mitarbeiter.nachname}`)
  const xmlFehlt = xmlDaten ? erechnungPruefen(xmlDaten) : []
  const xmlLaden = () => {
    if (!xmlDaten) return
    dateiSpeichern(xrechnungXml(xmlDaten), `${rechnung.nummer}_xrechnung.xml`, 'application/xml')
    toast.success('XRechnung gespeichert')
    setDialog(null)
  }

  const kunde = rechnung.kunden
  const empfaenger = empfaengerVon(rechnung, kunde)
  const zusatz = empfaenger.firma && (empfaenger.vorname || empfaenger.nachname) ? [empfaenger.anrede, empfaenger.vorname, empfaenger.nachname].filter(Boolean).join(' ') : null

  return (
    <>
      <Seitenkopf
        titel={rechnung.titel}
        zurueck={{ to: '/rechnungen' }}
        badge={
          <>
            <Badge variante={ueberfaellig ? 'fehler' : statusAnzeige.variante}>{ueberfaellig ? 'Überfällig' : statusAnzeige.label}</Badge>
            {rechnung.typ !== 'rechnung' && <Badge>{RECHNUNG_TYPEN[rechnung.typ]}</Badge>}
            {rechnung.mahnstufe > 0 && zahlbar && <Badge variante="hinweis">{MAHNSTUFEN[rechnung.mahnstufe]}</Badge>}
          </>
        }
        untertitel={
          <>
            <span className="zahl">{rechnung.nummer ?? 'Entwurf'}</span> ·{' '}
            <Link to="/kunden/$kundeId" params={{ kundeId: rechnung.kunde_id }} className="font-semibold hover:text-signal-hover">
              {empfaenger.name ?? kunde?.anzeigename}
            </Link>
            {rechnung.auftraege && (
              <>
                {' '}
                · Auftrag{' '}
                <Link to="/auftraege/$auftragId" params={{ auftragId: rechnung.auftraege.id }} className="font-semibold hover:text-signal-hover">
                  {rechnung.auftraege.nummer}
                </Link>
              </>
            )}
          </>
        }
        aktionen={
          entwurf ? (
            <>
              {abo.schreibbar && (
                <Knopf onClick={() => setDialog('festschreiben')}>
                  <Lock className="h-4 w-4" />
                  Festschreiben
                </Knopf>
              )}
              <KnopfLink variante="sekundaer" to="/rechnungen/$rechnungId/druck" params={{ rechnungId }}>
                <Printer className="h-4 w-4" />
                <span className="max-sm:hidden">Vorschau</span>
              </KnopfLink>
              {abo.schreibbar && (
                <Knopf variante="sekundaer" groesse="icon" onClick={() => setDialog('loeschen')} aria-label="Entwurf löschen">
                  <Trash2 className="h-4 w-4" />
                </Knopf>
              )}
            </>
          ) : (
            <>
              {kannVerrechnen && (
                <Knopf onClick={() => setDialog('verrechnen')}>
                  <Scale className="h-4 w-4" />
                  Mit Rechnung verrechnen
                </Knopf>
              )}
              {kannBuchen && (
                <Knopf variante={kannVerrechnen ? 'sekundaer' : 'primaer'} onClick={() => setDialog('zahlung')}>
                  {istGutschrift ? <HandCoins className="h-4 w-4" /> : <Coins className="h-4 w-4" />}
                  {istGutschrift ? 'Auszahlung buchen' : 'Zahlung buchen'}
                </Knopf>
              )}
              {kannGutschrift && (
                <Knopf variante="sekundaer" onClick={() => setDialog('gutschrift')} aria-label="Gutschrift erstellen">
                  <FileMinus2 className="h-4 w-4" />
                  <span className="max-sm:hidden">Gutschrift erstellen</span>
                </Knopf>
              )}
              <KnopfLink variante="sekundaer" to="/rechnungen/$rechnungId/druck" params={{ rechnungId }}>
                <Printer className="h-4 w-4" />
                <span className="max-sm:hidden">Drucken</span>
              </KnopfLink>
              <Menue
                ausloeser={
                  <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                    <MoreHorizontal className="h-4 w-4" />
                  </Knopf>
                }
              >
                <MenuePunkt icon={FileCode2} onSelect={() => (xmlFehlt.length ? setDialog('erechnung') : xmlLaden())}>
                  E-Rechnung (XRechnung) speichern
                </MenuePunkt>
                {abo.schreibbar && (
                  <MenuePunkt icon={Link2} onSelect={() => portalLink.mutate()}>
                    Link fürs Kundenportal kopieren
                  </MenuePunkt>
                )}
                {ueberfaellig && rechnung.mahnstufe < 3 && abo.schreibbar && (
                  <MenuePunkt icon={BellRing} onSelect={() => setDialog('mahnung')}>
                    {MAHNSTUFEN[rechnung.mahnstufe + 1]} erstellen
                  </MenuePunkt>
                )}
                {abo.schreibbar && rechnung.status !== 'storniert' && (
                  <>
                    <MenuePunkt icon={Send} onSelect={() => nachrichtOeffnen.mutate()}>
                      Nachricht an den Kunden
                    </MenuePunkt>
                    <MenuePunkt icon={ListChecks} onSelect={() => setWiedervorlage(true)}>
                      Wiedervorlage
                    </MenuePunkt>
                  </>
                )}
                {rechnung.status !== 'storniert' && abo.schreibbar && (
                  <>
                    <MenueTrenner />
                    <MenuePunkt icon={Ban} gefahr onSelect={() => setDialog('storno')}>
                      Stornieren
                    </MenuePunkt>
                  </>
                )}
              </Menue>
            </>
          )
        }
      />

      {rechnung.typ === 'storno' && rechnung.storno_von && (
        <Meldung variante="stahl" className="mb-5">
          Diese Stornorechnung hebt{' '}
          <Link to="/rechnungen/$rechnungId" params={{ rechnungId: rechnung.storno_von.id }} className="font-semibold underline">
            Rechnung {rechnung.storno_von.nummer}
          </Link>{' '}
          vom {datum(rechnung.storno_von.datum)} auf.
        </Meldung>
      )}
      {istGutschrift && rechnung.bezug && (
        <Meldung variante="stahl" className="mb-5">
          Diese Gutschrift gehört zu{' '}
          <Link to="/rechnungen/$rechnungId" params={{ rechnungId: rechnung.bezug.id }} className="font-semibold underline">
            Rechnung {rechnung.bezug.nummer}
          </Link>{' '}
          vom {datum(rechnung.bezug.datum)}.
        </Meldung>
      )}
      {rechnung.status === 'storniert' && rechnung.typ !== 'storno' && (
        <Meldung variante="hinweis" className="mb-5">
          Diese Rechnung ist storniert
          {stornoRechnung && (
            <>
              {' '}
              durch{' '}
              <Link to="/rechnungen/$rechnungId" params={{ rechnungId: stornoRechnung.id }} className="font-semibold underline">
                Stornorechnung {stornoRechnung.nummer}
              </Link>
            </>
          )}
          .{rechnung.bezahlt_cents > 0 && ` Der Kunde hat bereits ${euro(rechnung.bezahlt_cents)} gezahlt, denk an die Erstattung oder Verrechnung.`}
        </Meldung>
      )}
      {ueberfaellig && (
        <Meldung variante="fehler" className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>
              {euro(offen)} {relativ(rechnung.faellig_am)} überfällig.
            </strong>{' '}
            {rechnung.mahnstufe === 0 ? 'Noch nicht gemahnt.' : `Zuletzt: ${MAHNSTUFEN[rechnung.mahnstufe]} am ${datum(rechnung.letzte_mahnung_am)}.`}
          </span>
          {rechnung.mahnstufe < 3 && abo.schreibbar && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog('mahnung')}>
              <BellRing className="h-4 w-4" />
              {MAHNSTUFEN[rechnung.mahnstufe + 1]}
            </Knopf>
          )}
        </Meldung>
      )}

      {entwurf ? (
        <Entwurf rechnungId={rechnungId} editor={editor} gesperrt={!abo.schreibbar} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            <RechnungBlatt
              rechnung={{ ...rechnung, bezug: rechnung.storno_von ?? rechnung.bezug }}
              absender={absenderVon(rechnung, betrieb)}
              empfaenger={{ name: empfaenger.name, zusatz, strasse: empfaenger.strasse, plz: empfaenger.plz, ort: empfaenger.ort }}
              empfaengerArt={empfaenger.art}
              positionen={positionen}
            />
          </div>
          <div className="flex flex-col gap-5">
            <Karte>
              <KartenKopf titel="Zahlstand" />
              {istGutschrift ? (
                <div className="grid grid-cols-3 gap-3 p-5">
                  <Angabe label="Gutschrift">
                    <span className="zahl">{euro(forderung)}</span>
                  </Angabe>
                  <Angabe label="Ausgeglichen">
                    <span className="zahl">{euro(rechnung.bezahlt_cents)}</span>
                  </Angabe>
                  <Angabe label="Guthaben offen">
                    <span className="zahl font-medium">{euro(rechnung.status === 'storniert' ? 0 : guthabenOffen)}</span>
                  </Angabe>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3 p-5">
                  <Angabe label="Forderung">
                    <span className="zahl">{euro(forderung)}</span>
                  </Angabe>
                  <Angabe label="Gezahlt">
                    <span className="zahl">{euro(rechnung.bezahlt_cents)}</span>
                  </Angabe>
                  <Angabe label="Offen">
                    <span className={`zahl font-medium ${ueberfaellig ? 'text-fehler' : ''}`}>{euro(zahlbar ? offen : 0)}</span>
                  </Angabe>
                </div>
              )}
              {!istGutschrift && (rechnung.skonto_prozent ?? 0) > 0 && rechnung.skonto_bis && (
                <SkontoZeile rechnung={rechnung} skontoGebucht={skontoGebucht} heute={heute} />
              )}
              {rechnung.einbehalt_cents > 0 && <EinbehaltZeile rechnung={rechnung} heute={heute} />}
              {zahlungen.length > 0 && (
                <ul className="divide-y divide-linie border-t border-linie">
                  {zahlungen.map((z) => (
                    <li key={z.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="zahl block">{euro(z.betrag_cents)}</span>
                        <span className="block break-words text-sm text-grau">
                          {datum(z.datum)} · {ZAHLARTEN[z.art] ?? z.art}
                          {z.notiz ? ` · ${z.notiz}` : ''}
                        </span>
                        {z.verrechnung_id && <span className="block text-sm text-grau">Beim Entfernen verschwindet auch die Gegenbuchung.</span>}
                      </span>
                      {abo.schreibbar && rechnung.status !== 'storniert' && (
                        <Knopf
                          variante="still"
                          groesse="klein"
                          onClick={() => (z.verrechnung_id ? setZahlungWeg(z.id) : zahlungLoeschen.mutate(z.id))}
                          aria-label="Zahlung entfernen"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Knopf>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Karte>

            {gutschriften.length > 0 && (
              <Karte>
                <KartenKopf titel="Gutschriften" />
                <ul className="divide-y divide-linie">
                  {gutschriften.map((g) => (
                    <li key={g.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <Link to="/rechnungen/$rechnungId" params={{ rechnungId: g.id }} className="block font-semibold hover:text-signal-hover">
                          <span className="zahl font-normal text-grau">{g.nummer ?? 'Entwurf'}</span> {g.titel}
                        </Link>
                        <span className="block text-sm text-grau">
                          {datum(g.datum)} · {(gutschriftStatus({ typ: 'gutschrift', status: g.status }) ?? RECHNUNG_STATUS[g.status]).label}
                        </span>
                      </span>
                      <span className="zahl">{euro(g.status === 'entwurf' ? g.brutto_cents : g.forderung_cents)}</span>
                    </li>
                  ))}
                </ul>
              </Karte>
            )}

            {mahnungen.length > 0 && (
              <Karte>
                <KartenKopf titel="Mahnungen" />
                <ul className="divide-y divide-linie">
                  {mahnungen.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 px-5 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{MAHNSTUFEN[m.stufe]}</span>
                        <span className="block text-sm text-grau">
                          {datum(m.datum)} · Frist {datum(m.frist)}
                          {m.gebuehr_cents > 0 && ` · Gebühr ${euro(m.gebuehr_cents)}`}
                        </span>
                      </span>
                      <KnopfLink variante="still" groesse="klein" to="/rechnungen/$rechnungId/druck" params={{ rechnungId }} search={{ mahnung: m.stufe }} aria-label="Mahnschreiben drucken">
                        <Printer className="h-4 w-4" />
                      </KnopfLink>
                    </li>
                  ))}
                </ul>
              </Karte>
            )}

            {verlauf.length > 0 && (
              <Karte>
                <KartenKopf titel="Rechnungsverlauf" />
                <ul className="divide-y divide-linie">
                  {verlauf.map((v, i) => (
                    <li key={`${v.zeit}-${i}`} className="px-5 py-2.5">
                      <span className="block break-words">{verlaufSatz(v)}</span>
                      <span className="block text-sm text-grau">
                        {v.wer} · {datumZeit(v.zeit)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Karte>
            )}

            <Verlauf bezug={{ rechnung_id: rechnungId }} weitere={{ kunde_id: rechnung.kunde_id }} />
          </div>
        </div>
      )}

      <Bestaetigen
        offen={dialog === 'festschreiben'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Rechnung festschreiben?"
        text="Die Rechnung bekommt jetzt ihre Nummer und lässt sich danach nicht mehr ändern. Korrekturen laufen dann über einen Storno."
        aktion="Festschreiben"
        laedt={festschreiben.isPending}
        onBestaetigt={() => festschreiben.mutate()}
      />
      <Bestaetigen
        offen={dialog === 'loeschen'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Entwurf löschen?"
        text="Der Entwurf wird mit allen Positionen gelöscht."
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() => loeschen.mutate()}
      />

      {dialog === 'zahlung' && (
        <ZahlungDialog rechnung={rechnung} skontoGebucht={skontoGebucht} offen onZu={() => setDialog(null)} onGebucht={() => { setDialog(null); neuLaden() }} />
      )}
      <Bestaetigen
        offen={dialog === 'gutschrift'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Gutschrift erstellen?"
        text="Polier legt einen Entwurf mit allen Positionen dieser Rechnung an, die Mengen stehen im Minus. Dort streichst oder kürzt du, was gutgeschrieben wird."
        aktion="Entwurf anlegen"
        laedt={gutschriftErstellen.isPending}
        onBestaetigt={() => gutschriftErstellen.mutate()}
      />
      <Bestaetigen
        offen={dialog === 'verrechnen'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Mit Rechnung verrechnen?"
        text={`Das Guthaben von ${euro(guthabenOffen)} wird gegen den offenen Rest der Rechnung ${rechnung.bezug?.nummer ?? ''} gebucht. Ist dort weniger offen, verrechnet Polier nur diesen Teil.`}
        aktion="Verrechnen"
        laedt={verrechnen.isPending}
        onBestaetigt={() => verrechnen.mutate()}
      />
      <Bestaetigen
        offen={zahlungWeg !== null}
        onOffen={(o) => !o && setZahlungWeg(null)}
        titel="Verrechnung entfernen?"
        text="Die Buchung an der Gutschrift und die Gegenbuchung an der Rechnung verschwinden zusammen."
        aktion="Entfernen"
        gefahr
        laedt={zahlungLoeschen.isPending}
        onBestaetigt={() => zahlungWeg && zahlungLoeschen.mutate(zahlungWeg)}
      />

      {dialog === 'mahnung' && rechnung.faellig_am && (
        <MahnDialog
          rechnungId={rechnungId}
          stufe={(rechnung.mahnstufe + 1) as 1 | 2 | 3}
          nummer={rechnung.nummer ?? ''}
          rechnungsdatum={rechnung.datum}
          faellig_am={rechnung.faellig_am}
          offen={offen}
          gebuehr={betrieb.mahngebuehren_cents[rechnung.mahnstufe] ?? 0}
          onZu={() => setDialog(null)}
          onErstellt={(stufe) => {
            neuLaden()
            setDialog(null)
            void navigate({ to: '/rechnungen/$rechnungId/druck', params: { rechnungId }, search: { mahnung: stufe } })
          }}
        />
      )}

      <Dialog offen={dialog === 'storno'} onOffen={(o) => !o && setDialog(null)} titel="Rechnung stornieren?" breite="schmal">
        <p className="text-grau">
          Polier erstellt eine Stornorechnung mit eigener Nummer und negativen Beträgen. Die Rechnung {rechnung.nummer} bleibt im Bestand und gilt als storniert. Das lässt sich
          nicht zurücknehmen.
        </p>
        <Feld label="Grund (steht auf der Stornorechnung)" className="mt-4">
          {(id) => <Eingabe id={id} value={stornoGrund} onChange={(e) => setStornoGrund(e.target.value)} placeholder="z. B. falsche Menge, falscher Empfänger" />}
        </Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => setDialog(null)}>
            Abbrechen
          </Knopf>
          <Knopf variante="gefahr" laedt={stornieren.isPending} onClick={() => stornieren.mutate()}>
            Stornieren
          </Knopf>
        </DialogAktionen>
      </Dialog>

      <Dialog offen={dialog === 'erechnung'} onOffen={(o) => !o && setDialog(null)} titel="Für die E-Rechnung fehlt noch etwas" breite="schmal">
        <p className="text-grau">Die XRechnung verlangt Angaben, die auf dem Papier nicht Pflicht sind. Diese Rechnung ist festgeschrieben, ergänze die Angaben für künftige Rechnungen:</p>
        <ul className="mt-3 list-disc pl-5">
          {xmlFehlt.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-grau">Du kannst die Datei trotzdem speichern. Ein Prüfportal des Empfängers kann sie dann ablehnen.</p>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => setDialog(null)}>
            Abbrechen
          </Knopf>
          <Knopf onClick={xmlLaden}>Trotzdem speichern</Knopf>
        </DialogAktionen>
      </Dialog>

      <AufgabeDialog
        offen={wiedervorlage}
        onOffen={setWiedervorlage}
        vorgabe={{
          titel: `Rechnung ${rechnung.nummer ?? ''}: Zahlung nachhalten`.replace(' :', ':'),
          art: 'nachfassen',
          faellig_am: rechnung.faellig_am && rechnung.faellig_am > heute ? rechnung.faellig_am : heute,
          kunde_id: rechnung.kunde_id,
          auftrag_id: rechnung.auftrag_id,
          rechnung_id: rechnungId,
        }}
      />
      <NachrichtDialog
        bezug={
          nachricht
            ? {
                kundeId: rechnung.kunde_id,
                anlass: 'rechnung',
                nummer: rechnung.nummer,
                titel: rechnung.titel,
                betragCents: zahlbar ? offen : forderung,
                // Eine bezahlte Rechnung hat keine Frist mehr, die in eine Nachricht gehört.
                datum: zahlbar ? rechnung.faellig_am : null,
                link: nachricht.link,
                verlauf: { rechnung_id: rechnungId, auftrag_id: rechnung.auftrag_id },
                // Nur eine vollständige E-Rechnung geht als Anhang mit.
                erechnung: xmlDaten && xmlFehlt.length === 0 ? xrechnungXml(xmlDaten) : null,
              }
            : null
        }
        onZu={() => setNachricht(null)}
      />
    </>
  )
}

function SkontoZeile({ rechnung, skontoGebucht, heute }: { rechnung: { forderung_cents: number | null; skonto_prozent: number | null; skonto_bis: string | null; status: string }; skontoGebucht: number; heute: string }) {
  const rest = skontoRest(rechnung.forderung_cents ?? 0, rechnung.skonto_prozent ?? 0, skontoGebucht)
  const abgelaufen = skontoAbgelaufen(rechnung.skonto_bis, heute)
  if (skontoGebucht > 0 && rest === 0) return null
  return (
    <div className="border-t border-linie px-5 py-3 text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">
          Skonto {menge(rechnung.skonto_prozent)} % bis {datum(rechnung.skonto_bis)}
        </span>
        <span className="zahl">{euro(rest)}</span>
      </p>
      <p className={abgelaufen ? 'text-grau' : 'text-erfolg'}>
        {abgelaufen ? 'Frist abgelaufen. Du kannst den Abzug trotzdem noch buchen.' : `Frist endet ${relativ(rechnung.skonto_bis)}.`}
      </p>
    </div>
  )
}

function EinbehaltZeile({
  rechnung,
  heute,
}: {
  rechnung: { einbehalt_cents: number; einbehalt_bezahlt_cents: number; einbehalt_faellig_am: string | null; einbehalt_prozent: number }
  heute: string
}) {
  const stand = einbehaltStand(rechnung, heute)
  return (
    <div className="border-t border-linie px-5 py-3 text-sm">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">Sicherheitseinbehalt {menge(rechnung.einbehalt_prozent)} %</span>
        <span className="zahl">{euro(rechnung.einbehalt_cents)}</span>
      </p>
      <p className="flex flex-wrap justify-between gap-x-3 text-grau">
        <span>{rechnung.einbehalt_faellig_am ? `fällig am ${datum(rechnung.einbehalt_faellig_am)}` : 'ohne Fälligkeit'}</span>
        <span>
          bezahlt <span className="zahl">{euro(rechnung.einbehalt_bezahlt_cents)}</span>
        </span>
      </p>
      <p className={stand === 'ueberfaellig' ? 'font-semibold text-fehler' : stand === 'bezahlt' ? 'text-erfolg' : ''}>
        {stand === 'bezahlt' ? 'Einbehalt ausgezahlt.' : `Offen: ${euro(einbehaltOffen(rechnung))}${stand === 'ueberfaellig' ? `, ${relativ(rechnung.einbehalt_faellig_am)} fällig` : ''}`}
      </p>
    </div>
  )
}

function Entwurf({ rechnungId, editor, gesperrt }: { rechnungId: string; editor: React.RefObject<EditorHandle | null>; gesperrt: boolean }) {
  const { betrieb } = useKontext()
  const queryClient = useQueryClient()
  const { data: rechnung } = useSuspenseQuery(rechnungAbfrage(rechnungId))
  const { data: positionen } = useSuspenseQuery(rechnungPositionenAbfrage(rechnungId))
  const aendern = useRechnungAendern(rechnungId)

  type KopfFeld = 'titel' | 'datum' | 'leistung_von' | 'leistung_bis' | 'zahlungsziel_tage' | 'bestellreferenz' | 'leitweg_id' | 'vortext' | 'nachtext'
  const [kopf, setKopf] = useState<Record<KopfFeld, string>>({
    titel: rechnung.titel,
    datum: rechnung.datum,
    leistung_von: rechnung.leistung_von ?? '',
    leistung_bis: rechnung.leistung_bis ?? '',
    zahlungsziel_tage: rechnung.zahlungsziel_tage?.toString() ?? '',
    bestellreferenz: rechnung.bestellreferenz ?? '',
    leitweg_id: rechnung.leitweg_id ?? '',
    vortext: rechnung.vortext ?? '',
    nachtext: rechnung.nachtext ?? '',
  })
  const speichern = (werte: Parameters<typeof aendern.mutate>[0]) => aendern.mutate(werte, { onError: (e) => toast.error(e.message) })
  const feld = (name: KopfFeld) => ({
    value: kopf[name],
    disabled: gesperrt,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setKopf((alt) => ({ ...alt, [name]: e.target.value })),
    onBlur: () => {
      const wert = kopf[name].trim()
      const alt = rechnung[name]?.toString() ?? ''
      if (wert === alt) return
      if ((name === 'titel' || name === 'datum') && wert === '') {
        setKopf((k) => ({ ...k, [name]: alt }))
        return
      }
      if (name === 'zahlungsziel_tage') speichern({ zahlungsziel_tage: wert === '' ? null : Math.min(365, Math.max(0, Math.trunc(Number(wert)) || 0)) })
      else speichern({ [name]: wert === '' ? null : wert })
    },
  })
  const kunde = rechnung.kunden
  const gutschrift = rechnung.typ === 'gutschrift'
  const { data: bausteine = [] } = useQuery(textbausteineAbfrage)
  const bausteinePosition = useMemo(() => passendeBausteine(bausteine, 'position', 'rechnung'), [bausteine])
  const [bausteinFuer, setBausteinFuer] = useState<'vortext' | 'nachtext' | null>(null)
  const bausteinSetzen = (name: 'vortext' | 'nachtext', text: string, modus: 'anhaengen' | 'ersetzen') => {
    const neu = bausteinEinsetzen(kopf[name], text, modus)
    setKopf((alt) => ({ ...alt, [name]: neu }))
    speichern({ [name]: neu })
  }
  const bausteinKnopf = (name: 'vortext' | 'nachtext') =>
    !gesperrt && (
      <Knopf variante="still" groesse="klein" className="self-start text-grau" onClick={() => setBausteinFuer(name)}>
        <Quote className="h-4 w-4" />
        Textbaustein
      </Knopf>
    )
  const [skontoProzent, setSkontoProzent] = useState<number | null>(rechnung.skonto_prozent ?? 0)
  const [skontoTage, setSkontoTage] = useState<number | null>(rechnung.skonto_tage ?? 0)
  const [einbehaltProzent, setEinbehaltProzent] = useState<number | null>(rechnung.einbehalt_prozent)
  const [einbehaltFaellig, setEinbehaltFaellig] = useState(rechnung.einbehalt_faellig_am ?? '')
  const begrenzt = (w: number | null, max: number) => Math.min(max, Math.max(0, w ?? 0))
  const zahl = (name: 'skonto_prozent' | 'skonto_tage' | 'einbehalt_prozent', wert: number | null, max: number, ganz = false) => {
    const neu = begrenzt(ganz ? Math.trunc(wert ?? 0) : wert, max)
    if (neu !== (rechnung[name] ?? 0)) speichern({ [name]: neu })
    if (name === 'skonto_prozent') setSkontoProzent(neu)
    else if (name === 'skonto_tage') setSkontoTage(neu)
    else setEinbehaltProzent(neu)
  }

  return (
    <div className="flex flex-col gap-5">
      <Meldung variante="stahl">
        <strong>Entwurf.</strong> Die Rechnungsnummer vergibt Polier beim Festschreiben, fortlaufend und ohne Lücken. Bis dahin kannst du alles ändern.
      </Meldung>
      {gutschrift && (
        <Meldung variante="hinweis">
          <strong>Mengen im Minus.</strong> Alle Positionen der Rechnung stehen mit negativer Menge im Entwurf. Streiche, was nicht gutgeschrieben wird, oder kürze die Mengen. Festschreiben lässt sich nur ein Betrag im Minus, höchstens
          der Rest der Rechnung.
        </Meldung>
      )}
      <Karte>
        <div className="grid gap-x-4 gap-y-3.5 p-5 sm:grid-cols-4">
          <Feld label="Titel" className="sm:col-span-2">
            {(id) => <Eingabe id={id} {...feld('titel')} />}
          </Feld>
          <Feld label="Rechnungsdatum">{(id) => <Eingabe id={id} type="date" {...feld('datum')} />}</Feld>
          {!gutschrift && (
            <Feld label="Zahlungsziel in Tagen">{(id) => <Eingabe id={id} type="number" min={0} max={365} placeholder={String(betrieb.zahlungsziel_tage)} {...feld('zahlungsziel_tage')} />}</Feld>
          )}
          <Feld label="Leistung von">{(id) => <Eingabe id={id} type="date" {...feld('leistung_von')} />}</Feld>
          <Feld label="Leistung bis" hinweis="Ohne Angabe gilt das Rechnungsdatum.">
            {(id) => <Eingabe id={id} type="date" {...feld('leistung_bis')} />}
          </Feld>
          <Feld label="Bestellnummer des Kunden">{(id) => <Eingabe id={id} {...feld('bestellreferenz')} />}</Feld>
          {kunde?.art === 'oeffentlich' && <Feld label="Leitweg-ID">{(id) => <Eingabe id={id} placeholder={kunde.leitweg_id ?? ''} {...feld('leitweg_id')} />}</Feld>}
          {kunde?.art !== 'privat' && (
            <label className="flex items-start gap-2.5 sm:col-span-4">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-signal"
                checked={rechnung.reverse_charge}
                disabled={gesperrt}
                onChange={(e) => speichern({ reverse_charge: e.target.checked })}
              />
              <span>
                <span className="font-semibold">Steuerschuldumkehr nach § 13b UStG</span>
                <span className="block text-sm text-grau">Bauleistung an einen anderen Bauunternehmer: Rechnung ohne Umsatzsteuer, alle Positionen brauchen dann 0 %.</span>
              </span>
            </label>
          )}
          {!gutschrift && (
            <>
              <Feld label="Skonto in %" hinweis="0 = kein Skonto">
                {(id) => <MengeEingabe id={id} wert={skontoProzent} onWert={setSkontoProzent} disabled={gesperrt} onBlur={() => zahl('skonto_prozent', skontoProzent, 20)} />}
              </Feld>
              <Feld label="Skonto in Tagen" hinweis="Höchstens das Zahlungsziel.">
                {(id) => <MengeEingabe id={id} wert={skontoTage} onWert={setSkontoTage} disabled={gesperrt} onBlur={() => zahl('skonto_tage', skontoTage, 60, true)} />}
              </Feld>
              <Feld label="Sicherheitseinbehalt in %" hinweis="0 bis 20, vom Rechnungsbetrag.">
                {(id) => <MengeEingabe id={id} wert={einbehaltProzent} onWert={setEinbehaltProzent} disabled={gesperrt} onBlur={() => zahl('einbehalt_prozent', einbehaltProzent, 20)} />}
              </Feld>
              <Feld label="Einbehalt fällig am" hinweis="Ohne Angabe: Ende der Gewährleistung.">
                {(id) => (
                  <Eingabe
                    id={id}
                    type="date"
                    value={einbehaltFaellig}
                    disabled={gesperrt || !einbehaltProzent}
                    onChange={(e) => setEinbehaltFaellig(e.target.value)}
                    onBlur={() => {
                      if (einbehaltFaellig !== (rechnung.einbehalt_faellig_am ?? '')) speichern({ einbehalt_faellig_am: einbehaltFaellig || null })
                    }}
                  />
                )}
              </Feld>
              <label className="flex items-start gap-2.5 sm:col-span-4">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-signal"
                  checked={rechnung.lohnanteil_zeigen ?? false}
                  disabled={gesperrt}
                  onChange={(e) => speichern({ lohnanteil_zeigen: e.target.checked })}
                />
                <span>
                  <span className="font-semibold">Lohnanteil nach § 35a ausweisen</span>
                  <span className="block text-sm text-grau">Die Rechnung nennt die Lohnkosten für die Steuerermäßigung des Kunden. Bei Privatkunden vorbelegt.</span>
                </span>
              </label>
            </>
          )}
          <Feld label="Einleitung" className="sm:col-span-4">
            {(id) => (
              <>
                <Textfeld id={id} rows={zeilenFuer(kopf.vortext, 2)} placeholder={gutschrift ? 'Wir schreiben Ihnen gut:' : 'Für die ausgeführten Arbeiten berechnen wir Ihnen:'} {...feld('vortext')} />
                {bausteinKnopf('vortext')}
              </>
            )}
          </Feld>
        </div>
      </Karte>
      <Karte>
        <KartenKopf titel="Positionen" />
        <PositionenEditor
          ref={editor}
          positionen={positionen}
          api={rechnungPositionenApi(rechnungId)}
          gesperrt={gesperrt}
          standardUst={betrieb.kleinunternehmer || rechnung.reverse_charge ? 0 : 19}
          textbausteine={bausteinePosition}
          onGespeichert={() => void queryClient.invalidateQueries({ queryKey: ['rechnungen', rechnungId] })}
        />
      </Karte>
      <Karte>
        <div className="p-5">
          <Feld label="Schlusstext">
            {(id) => (
              <>
                <Textfeld id={id} rows={zeilenFuer(kopf.nachtext, 3)} placeholder="Vielen Dank für Ihren Auftrag." {...feld('nachtext')} />
                {bausteinKnopf('nachtext')}
              </>
            )}
          </Feld>
        </div>
      </Karte>
      <BausteinDialog
        offen={bausteinFuer !== null}
        onOffen={(o) => !o && setBausteinFuer(null)}
        titel={bausteinFuer === 'nachtext' ? 'Textbaustein für den Schlusstext' : 'Textbaustein für die Einleitung'}
        bausteine={bausteinFuer ? passendeBausteine(bausteine, bausteinFuer, 'rechnung') : []}
        vorhanden={Boolean(bausteinFuer && kopf[bausteinFuer].trim())}
        onGewaehlt={(text, modus) => bausteinFuer && bausteinSetzen(bausteinFuer, text, modus)}
      />
    </div>
  )
}

function MahnDialog({
  rechnungId,
  stufe,
  nummer,
  rechnungsdatum,
  faellig_am,
  offen,
  gebuehr,
  onZu,
  onErstellt,
}: {
  rechnungId: string
  stufe: 1 | 2 | 3
  nummer: string
  rechnungsdatum: string
  faellig_am: string
  offen: number
  gebuehr: number
  onZu: () => void
  onErstellt: (stufe: number) => void
}) {
  const [fristTage, setFristTage] = useState(stufe === 3 ? 5 : 7)
  const frist = isoDatum(addDays(new Date(), fristTage))
  const vorschlag = mahntext({ stufe, nummer, rechnungsdatum, faellig_am, offen_cents: offen, gebuehr_cents: gebuehr, frist })
  const [text, setText] = useState<string | null>(null)
  const erstellen = useMutation({
    mutationFn: async () => daten(await supabase.rpc('mahnung_erstellen', { p_rechnung_id: rechnungId, p_text: text ?? vorschlag, p_frist_tage: fristTage })),
    onSuccess: (m) => {
      toast.success(`${MAHNSTUFEN[m.stufe]} erstellt`)
      onErstellt(m.stufe)
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel={`${MAHNSTUFEN[stufe]} erstellen`} beschreibung={`Offen: ${euro(offen)}${gebuehr > 0 ? ` · Mahngebühr ${euro(gebuehr)}` : ''}`}>
      <div className="flex flex-col gap-4">
        <Feld label="Zahlungsfrist in Tagen" hinweis={`Neue Frist: ${datum(frist)}`}>
          {(id) => <Eingabe id={id} type="number" min={1} max={60} value={fristTage} onChange={(e) => setFristTage(Math.min(60, Math.max(1, Number(e.target.value) || 1)))} className="max-w-32" />}
        </Feld>
        <Feld label="Text" hinweis="Vorschlag von Polier. Passe ihn an deinen Ton an. Die Anrede ergänzt das Schreiben selbst.">
          {(id) => <Textfeld id={id} rows={8} value={text ?? vorschlag} onChange={(e) => setText(e.target.value)} />}
        </Feld>
      </div>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onZu}>
          Abbrechen
        </Knopf>
        <Knopf laedt={erstellen.isPending} onClick={() => erstellen.mutate()}>
          Erstellen und Schreiben öffnen
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
