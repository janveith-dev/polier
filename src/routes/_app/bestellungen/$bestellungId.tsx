import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Check, Download, Mail, MoreHorizontal, PackageCheck, Pencil, Plus, Printer, Trash2, Undo2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Auswahl, BetragEingabe, Eingabe, Feld, MengeEingabe, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Dateien } from '#/features/dateien/dateien'
import { loeschenMitDateien } from '#/features/dateien/abfragen'
import {
  bestellPositionenAbfrage,
  bestellungAbfrage,
  lagerAbfrage,
  useBestellungAendern,
  useBestellungLoeschen,
  usePositionLoeschen,
  usePositionSpeichern,
  useWareneingang,
  type BestellPosition,
} from '#/features/einkauf/abfragen'
import { BestellStatusBadge } from '#/features/einkauf/bestellungen-reiter'
import { bestellCsv, bestellText, bestellwert, offeneMenge } from '#/features/einkauf/rechnen'
import { bestellMailsAbfrage } from '#/features/mail/abfragen'
import { MailDialog } from '#/features/mail/mail-dialog'
import { MAIL_STAND, mailStand } from '#/features/mail/stand'
import type { MailEingabe } from '#/features/mail/versand'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { nurBuero, useKontext } from '#/lib/kontext'
import { anschrift, datum, datumZeit } from '#/lib/format'
import { euro, menge as mengeText } from '#/lib/geld'
import { EINHEITEN } from '#/lib/status'

export const Route = createFileRoute('/_app/bestellungen/$bestellungId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(bestellungAbfrage(params.bestellungId)),
      context.queryClient.ensureQueryData(bestellPositionenAbfrage(params.bestellungId)),
    ]),
  component: BestellungSeite,
})

function BestellungSeite() {
  const { bestellungId } = Route.useParams()
  const { abo, betrieb, mitarbeiter } = useKontext()
  const navigate = useNavigate()
  const { data: bestellung } = useSuspenseQuery(bestellungAbfrage(bestellungId))
  const { data: positionen } = useSuspenseQuery(bestellPositionenAbfrage(bestellungId))
  const aendern = useBestellungAendern(bestellungId)
  const loeschen = useBestellungLoeschen()
  const positionLoeschen = usePositionLoeschen()
  const { data: mails = [] } = useQuery(bestellMailsAbfrage(bestellungId))
  const [dialog, setDialog] = useState<'angaben' | 'eingang' | 'loeschen' | 'storno' | 'mail' | null>(null)
  const [position, setPosition] = useState<{ offen: boolean; position?: BestellPosition }>({ offen: false })

  const schreibbar = abo.schreibbar
  const entwurf = bestellung.status === 'entwurf'
  const unterwegs = bestellung.status === 'bestellt' || bestellung.status === 'teilgeliefert'
  const etwasGeliefert = positionen.some((p) => p.geliefert > 0)
  const wert = bestellwert(positionen)
  const auftrag = bestellung.auftraege
  const lieferant = bestellung.lieferanten
  const lieferort = auftrag ? anschrift(auftrag.objekte ?? auftrag.kunden ?? {}) : anschrift(betrieb)

  const ausgabe = positionen.map((p) => ({ artikelnummer: p.artikelnummer, bezeichnung: p.bezeichnung, menge: p.menge, einheit: p.einheit, ek_cents: p.ek_cents }))
  // Die Bestellung als E-Mail an den Lieferanten. Ohne Adresse oder ohne Position gibt es keine.
  const bestellmail = useMemo((): MailEingabe | null => {
    if (!lieferant?.email || positionen.length === 0) return null
    return {
      an: lieferant.email,
      anName: lieferant.name,
      betreff: `Bestellung ${bestellung.nummer}`,
      text: bestellText({
        nummer: bestellung.nummer ?? '',
        betrieb: betrieb.name,
        kundennummer: lieferant.kundennummer,
        liefertermin: bestellung.liefertermin ? datum(bestellung.liefertermin) : null,
        lieferort: lieferort || null,
        positionen: ausgabe,
        absender: `${mitarbeiter.vorname} ${mitarbeiter.nachname}`.trim(),
      }),
      anlass: 'bestellung',
      bestellungId,
    }
    // ausgabe hängt nur an positionen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lieferant, bestellung, betrieb.name, lieferort, positionen, mitarbeiter, bestellungId])

  /** Was Polier verschickt hat, ist bestellt: Der Entwurf rückt von selbst weiter. */
  async function nachVersand(an: string) {
    if (!entwurf || !schreibbar) {
      toast.success(`Bestellung an ${an} gesendet`)
      return
    }
    try {
      await aendern.mutateAsync({ status: 'bestellt' })
      toast.success(`Bestellung an ${an} gesendet und als bestellt markiert`)
    } catch (e) {
      toast.error(`Die Bestellung ist an ${an} gesendet, steht aber noch im Entwurf: ${e instanceof Error ? e.message : 'Das Markieren hat nicht geklappt.'}`)
    }
  }

  function status(neu: 'entwurf' | 'bestellt' | 'geliefert' | 'storniert', meldung: string) {
    aendern.mutate(
      { status: neu },
      {
        onSuccess: () => {
          toast.success(meldung)
          setDialog(null)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  }

  return (
    <>
      <Seitenkopf
        zurueck={{ to: '/bestellungen' }}
        titel={`Bestellung ${bestellung.nummer}`}
        badge={<BestellStatusBadge status={bestellung.status} />}
        untertitel={
          <>
            {lieferant?.name}
            {auftrag ? (
              <>
                {' · für '}
                <Link to="/auftraege/$auftragId" params={{ auftragId: bestellung.auftrag_id! }} className="font-semibold text-stahl hover:underline">
                  {auftrag.nummer} {auftrag.titel}
                </Link>
              </>
            ) : (
              ' · fürs Lager'
            )}
          </>
        }
        aktionen={
          <>
            {schreibbar && entwurf && (
              <Knopf onClick={() => status('bestellt', 'Als bestellt markiert')} disabled={positionen.length === 0} laedt={aendern.isPending}>
                <Check className="h-4 w-4" />
                Als bestellt markieren
              </Knopf>
            )}
            {schreibbar && entwurf && bestellmail && (
              <Knopf variante="sekundaer" onClick={() => setDialog('mail')}>
                <Mail className="h-4 w-4" />
                Per E-Mail bestellen
              </Knopf>
            )}
            {schreibbar && unterwegs && (
              <Knopf onClick={() => setDialog('eingang')}>
                <PackageCheck className="h-4 w-4" />
                Wareneingang buchen
              </Knopf>
            )}
            <Menue
              ausloeser={
                <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen" className="nicht-drucken">
                  <MoreHorizontal className="h-4 w-4" />
                </Knopf>
              }
            >
              {bestellmail && bestellung.status !== 'storniert' && !(schreibbar && entwurf) && (
                <MenuePunkt icon={Mail} onSelect={() => setDialog('mail')}>
                  {entwurf ? 'Per E-Mail bestellen' : 'Bestellung noch einmal mailen'}
                </MenuePunkt>
              )}
              <MenuePunkt
                icon={Download}
                disabled={positionen.length === 0}
                onSelect={() => dateiSpeichern(bestellCsv(ausgabe), `Bestellung-${bestellung.nummer}.csv`, 'text/csv;charset=utf-8')}
              >
                Als CSV speichern
              </MenuePunkt>
              <MenuePunkt icon={Printer} onSelect={() => window.print()}>
                Drucken
              </MenuePunkt>
              {schreibbar && (
                <>
                  <MenueTrenner />
                  <MenuePunkt icon={Pencil} onSelect={() => setDialog('angaben')}>
                    Angaben bearbeiten
                  </MenuePunkt>
                  {bestellung.status === 'bestellt' && !etwasGeliefert && (
                    <MenuePunkt icon={Undo2} onSelect={() => status('entwurf', 'Zurück im Entwurf')}>
                      Zurück in den Entwurf
                    </MenuePunkt>
                  )}
                  {bestellung.status === 'teilgeliefert' && (
                    <MenuePunkt icon={Check} onSelect={() => status('geliefert', 'Bestellung abgeschlossen')}>
                      Abschließen, Rest kommt nicht
                    </MenuePunkt>
                  )}
                  {bestellung.status === 'bestellt' && !etwasGeliefert && (
                    <MenuePunkt icon={XCircle} gefahr onSelect={() => setDialog('storno')}>
                      Stornieren
                    </MenuePunkt>
                  )}
                  {(entwurf || bestellung.status === 'storniert') && (
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setDialog('loeschen')}>
                      Löschen
                    </MenuePunkt>
                  )}
                </>
              )}
            </Menue>
          </>
        }
      />

      {entwurf && !lieferant?.email && positionen.length > 0 && (
        <Meldung variante="stahl" className="nicht-drucken mb-4">
          Beim Lieferanten ist keine E-Mail-Adresse hinterlegt. Trag sie ein, dann schreibt Polier dir die Bestellmail vor.
        </Meldung>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Karte className="lg:col-span-2">
          <KartenKopf
            titel="Positionen"
            aktion={
              schreibbar &&
              entwurf && (
                <Knopf variante="sekundaer" groesse="klein" onClick={() => setPosition({ offen: true })} className="nicht-drucken">
                  <Plus className="h-4 w-4" />
                  Position
                </Knopf>
              )
            }
          />
          {positionen.length === 0 ? (
            <p className="px-5 py-8 text-center text-grau">Noch keine Position. Nimm Artikel aus dem Katalog oder trag frei ein, was du brauchst.</p>
          ) : (
            <>
              {/* Auf dem Handy als Liste: fünf Spalten passen nicht nebeneinander. */}
              <ul className="divide-y divide-linie sm:hidden print:hidden">
                {positionen.map((p) => (
                  <li key={p.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block break-words font-semibold">{p.bezeichnung}</span>
                        {p.artikelnummer && <span className="zahl block text-sm text-grau">Art.-Nr. {p.artikelnummer}</span>}
                      </span>
                      <span className="zahl shrink-0 font-semibold">{euro(Math.round(p.menge * p.ek_cents))}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="zahl text-grau">
                        {mengeText(p.menge)} {p.einheit} × {euro(p.ek_cents)}
                      </span>
                      {!entwurf && (
                        <span className={p.geliefert >= p.menge ? 'text-erfolg' : p.geliefert > 0 ? 'text-hinweis' : 'text-grau'}>
                          <span className="zahl">{mengeText(p.geliefert)}</span> geliefert
                        </span>
                      )}
                      {entwurf && schreibbar && (
                        <span className="-mr-2 flex">
                          <Knopf variante="still" groesse="klein" aria-label={`${p.bezeichnung} bearbeiten`} onClick={() => setPosition({ offen: true, position: p })}>
                            <Pencil className="h-4 w-4" />
                          </Knopf>
                          <Knopf
                            variante="still"
                            groesse="klein"
                            aria-label={`${p.bezeichnung} entfernen`}
                            onClick={() => positionLoeschen.mutate(p.id, { onError: (e) => toast.error(e.message) })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Knopf>
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <Tabelle className="hidden sm:table print:table">
                <thead>
                  <tr>
                    <Th>Artikel</Th>
                    <Th rechts>Menge</Th>
                    <Th rechts>EK netto</Th>
                    <Th rechts>Summe</Th>
                    {!entwurf && <Th rechts>Geliefert</Th>}
                    {entwurf && schreibbar && <Th className="nicht-drucken" />}
                  </tr>
                </thead>
                <tbody>
                  {positionen.map((p) => (
                    <tr key={p.id}>
                      <Td>
                        <span className="font-semibold">{p.bezeichnung}</span>
                        {p.artikelnummer && <span className="zahl block text-sm text-grau">Art.-Nr. {p.artikelnummer}</span>}
                      </Td>
                      <Td zahl className="whitespace-nowrap">
                        {mengeText(p.menge)} {p.einheit}
                      </Td>
                      <Td zahl>{euro(p.ek_cents)}</Td>
                      <Td zahl>{euro(Math.round(p.menge * p.ek_cents))}</Td>
                      {!entwurf && (
                        <Td zahl className={p.geliefert >= p.menge ? 'text-erfolg' : p.geliefert > 0 ? 'text-hinweis' : 'text-grau'}>
                          {mengeText(p.geliefert)}
                        </Td>
                      )}
                      {entwurf && schreibbar && (
                        <Td rechts className="nicht-drucken whitespace-nowrap">
                          <Knopf variante="still" groesse="klein" aria-label={`${p.bezeichnung} bearbeiten`} onClick={() => setPosition({ offen: true, position: p })}>
                            <Pencil className="h-4 w-4" />
                          </Knopf>
                          <Knopf
                            variante="still"
                            groesse="klein"
                            aria-label={`${p.bezeichnung} entfernen`}
                            onClick={() => positionLoeschen.mutate(p.id, { onError: (e) => toast.error(e.message) })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Knopf>
                        </Td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
              <div className="flex items-center justify-end gap-6 px-5 py-3.5">
                <span className="text-grau">Bestellwert netto</span>
                <span className="zahl text-lg font-semibold">{euro(wert)}</span>
              </div>
            </>
          )}
        </Karte>

        <div className="flex flex-col gap-5">
          <Karte>
            <KartenKopf titel="Angaben" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 px-5 py-4">
              <Angabe label="Lieferant" className="col-span-2">
                {lieferant?.name}
                {lieferant?.ansprechpartner && <span className="block text-sm text-grau">{lieferant.ansprechpartner}</span>}
              </Angabe>
              <Angabe label="Kundennummer">{lieferant?.kundennummer && <span className="zahl">{lieferant.kundennummer}</span>}</Angabe>
              <Angabe label="Bestellt am">{bestellung.bestellt_am && datum(bestellung.bestellt_am)}</Angabe>
              <Angabe label="Liefertermin">{bestellung.liefertermin && datum(bestellung.liefertermin)}</Angabe>
              <Angabe label="Lieferung an" className="col-span-2">
                {lieferort}
              </Angabe>
              {bestellung.notiz && (
                <Angabe label="Notiz" className="col-span-2">
                  <span className="whitespace-pre-wrap">{bestellung.notiz}</span>
                </Angabe>
              )}
            </div>
          </Karte>
          {mails.length > 0 && (
            <Karte className="nicht-drucken">
              <KartenKopf titel="E-Mails an den Lieferanten" />
              <ul className="divide-y divide-linie">
                {mails.map((m) => {
                  const stand = MAIL_STAND[mailStand(m)]
                  const von = m.mitarbeiter ? `${m.mitarbeiter.vorname} ${m.mitarbeiter.nachname}`.trim() : ''
                  return (
                    <li key={m.id} className="px-5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="zahl text-sm">{datumZeit(m.gesendet_am ?? m.erstellt_am)}</span>
                        <Badge variante={stand.variante}>{stand.label}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-grau">
                        an <span className="break-all">{m.an}</span>
                        {von && ` · ${von}`}
                      </p>
                      {m.status === 'fehlgeschlagen' && m.fehler && <p className="mt-1 text-sm text-fehler">{m.fehler}</p>}
                    </li>
                  )
                })}
              </ul>
            </Karte>
          )}
          <Karte className="nicht-drucken">
            <KartenKopf titel="Belege" />
            <div className="px-5 py-4">
              <p className="mb-3 text-sm text-grau">Auftragsbestätigung, Lieferschein.</p>
              <Dateien bezug="bestellung" bezugId={bestellung.id} />
            </div>
          </Karte>
        </div>
      </div>

      {dialog === 'angaben' && (
        <AngabenDialog
          start={{ liefertermin: bestellung.liefertermin, notiz: bestellung.notiz }}
          onZu={() => setDialog(null)}
          onSpeichern={(werte) =>
            aendern.mutateAsync(werte).then(() => {
              toast.success('Gespeichert')
              setDialog(null)
            })
          }
        />
      )}
      {position.offen && (
        <PositionDialog bestellungId={bestellungId} lieferantId={bestellung.lieferant_id} position={position.position} naechste={positionen.length + 1} onZu={() => setPosition({ offen: false })} />
      )}
      {dialog === 'eingang' && <WareneingangDialog bestellungId={bestellungId} positionen={positionen} auftrag={auftrag ? `${auftrag.nummer} ${auftrag.titel}` : null} onZu={() => setDialog(null)} />}

      <MailDialog
        vorschlag={dialog === 'mail' ? bestellmail : null}
        titel={`Bestellung ${bestellung.nummer} mailen`}
        hinweis={entwurf && schreibbar ? 'Danach steht die Bestellung auf „Bestellt“.' : undefined}
        onZu={() => setDialog(null)}
        onGesendet={nachVersand}
      />
      <Bestaetigen
        offen={dialog === 'storno'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Bestellung stornieren?"
        text="Die Bestellung bleibt zur Nachvollziehbarkeit stehen, zählt aber nicht mehr als offen. Sag dem Lieferanten selbst Bescheid."
        aktion="Stornieren"
        gefahr
        laedt={aendern.isPending}
        onBestaetigt={() => status('storniert', 'Bestellung storniert')}
      />
      <Bestaetigen
        offen={dialog === 'loeschen'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Bestellung löschen?"
        text={`Bestellung ${bestellung.nummer} wird mit allen Positionen gelöscht.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          void loeschenMitDateien('bestellung', [bestellung.id], () => loeschen.mutateAsync(bestellung.id))
            .then(() => {
              toast.success('Bestellung gelöscht')
              void navigate({ to: '/bestellungen' })
            })
            .catch((e: Error) => toast.error(e.message))
        }
      />
    </>
  )
}

function AngabenDialog({
  start,
  onZu,
  onSpeichern,
}: {
  start: { liefertermin: string | null; notiz: string | null }
  onZu: () => void
  onSpeichern: (werte: { liefertermin: string | null; notiz: string | null }) => Promise<void>
}) {
  const [liefertermin, setLiefertermin] = useState(start.liefertermin ?? '')
  const [notiz, setNotiz] = useState(start.notiz ?? '')
  const [laedt, setLaedt] = useState(false)
  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel="Angaben bearbeiten" breite="schmal">
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setLaedt(true)
          onSpeichern({ liefertermin: liefertermin || null, notiz: notiz.trim() || null })
            .catch((fehler: Error) => toast.error(fehler.message))
            .finally(() => setLaedt(false))
        }}
      >
        <Feld label="Gewünschter Liefertermin">{(id) => <Eingabe id={id} type="date" value={liefertermin} onChange={(e) => setLiefertermin(e.target.value)} />}</Feld>
        <Feld label="Notiz">{(id) => <Textfeld id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} />}</Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={onZu}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={laedt}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

function PositionDialog({
  bestellungId,
  lieferantId,
  position,
  naechste,
  onZu,
}: {
  bestellungId: string
  lieferantId: string
  position?: BestellPosition
  naechste: number
  onZu: () => void
}) {
  const speichern = usePositionSpeichern(bestellungId)
  const { data: artikel = [] } = useQuery(lagerAbfrage)
  const [katalogId, setKatalogId] = useState(position?.katalog_id ?? '')
  const [bezeichnung, setBezeichnung] = useState(position?.bezeichnung ?? '')
  const [artikelnummer, setArtikelnummer] = useState(position?.artikelnummer ?? '')
  const [menge, setMenge] = useState<number | null>(position?.menge ?? 1)
  const [einheit, setEinheit] = useState(position?.einheit ?? 'Stk')
  const [ek, setEk] = useState<number | null>(position?.ek_cents ?? null)

  // Artikel dieses Lieferanten zuerst, dann der Rest des Katalogs.
  const sortiert = useMemo(() => [...artikel].sort((a, b) => Number(b.lieferant_id === lieferantId) - Number(a.lieferant_id === lieferantId)), [artikel, lieferantId])
  const einheiten = (EINHEITEN as readonly string[]).includes(einheit) ? [...EINHEITEN] : [einheit, ...EINHEITEN]

  function waehlen(id: string) {
    setKatalogId(id)
    const a = artikel.find((x) => x.id === id)
    if (!a) return
    setBezeichnung(a.kurztext)
    setEinheit(a.einheit)
    setEk(a.ek_cents)
    setArtikelnummer(a.lieferant_id === lieferantId ? (a.lieferant_artikelnummer ?? '') : '')
  }

  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel={position ? 'Position bearbeiten' : 'Position'}>
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!bezeichnung.trim() || menge === null || menge <= 0) return
          speichern.mutate(
            {
              id: position?.id,
              werte: {
                sortierung: position?.sortierung ?? naechste,
                katalog_id: katalogId || null,
                bezeichnung: bezeichnung.trim(),
                artikelnummer: artikelnummer.trim() || null,
                menge,
                einheit,
                ek_cents: Math.max(0, ek ?? 0),
              },
            },
            { onSuccess: onZu, onError: (fehler) => toast.error(fehler.message) },
          )
        }}
      >
        {artikel.length > 0 && (
          <Feld label="Aus dem Katalog" hinweis="Nur bei Katalogartikeln führt Polier den Lagerbestand mit.">
            {(id) => (
              <Auswahl id={id} value={katalogId} onChange={(e) => (e.target.value ? waehlen(e.target.value) : setKatalogId(''))}>
                <option value="">Freie Position</option>
                {sortiert.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.kurztext}
                    {a.lieferant_id === lieferantId ? '' : a.lieferanten ? ` (sonst bei ${a.lieferanten.name})` : ''}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        <Feld label="Bezeichnung" pflicht>
          {(id) => <Eingabe id={id} value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} required />}
        </Feld>
        <div className="grid grid-cols-2 gap-3">
          <Feld label="Artikelnummer beim Lieferanten">{(id) => <Eingabe id={id} value={artikelnummer} onChange={(e) => setArtikelnummer(e.target.value)} />}</Feld>
          <Feld label="Einheit">
            {(id) => (
              <Auswahl id={id} value={einheit} onChange={(e) => setEinheit(e.target.value)}>
                {einheiten.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld label="Menge" pflicht>
            {(id) => <MengeEingabe id={id} wert={menge} onWert={setMenge} />}
          </Feld>
          <Feld label="Einkaufspreis netto je Einheit">{(id) => <BetragEingabe id={id} wert={ek} onWert={setEk} placeholder="0,00" />}</Feld>
        </div>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={onZu}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending} disabled={!bezeichnung.trim() || menge === null || menge <= 0}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

function WareneingangDialog({ bestellungId, positionen, auftrag, onZu }: { bestellungId: string; positionen: BestellPosition[]; auftrag: string | null; onZu: () => void }) {
  const buchen = useWareneingang(bestellungId)
  // Vorbelegt mit allem, was noch aussteht: der häufigste Fall ist die vollständige Lieferung.
  const [mengen, setMengen] = useState<Record<string, number | null>>(() => Object.fromEntries(positionen.map((p) => [p.id, offeneMenge(p)])))
  const eintraege = positionen.map((p) => ({ position_id: p.id, menge: mengen[p.id] ?? 0 })).filter((e) => e.menge > 0)
  const ohneKatalog = !auftrag && positionen.some((p) => !p.katalog_id && (mengen[p.id] ?? 0) > 0)

  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel="Wareneingang" beschreibung="Trag ein, was jetzt gekommen ist.">
      <Meldung variante="stahl" className="mb-4">
        {auftrag ? (
          <>
            Die Ware zählt als Materialkosten für <strong>{auftrag}</strong>.
          </>
        ) : (
          <>Die Ware geht ins Lager.</>
        )}
      </Meldung>
      <ul className="flex flex-col divide-y divide-linie">
        {positionen.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{p.bezeichnung}</p>
              <p className="text-sm text-grau">
                bestellt <span className="zahl">{mengeText(p.menge)}</span>, bisher geliefert <span className="zahl">{mengeText(p.geliefert)}</span> {p.einheit}
              </p>
            </div>
            <MengeEingabe className="w-24 shrink-0" wert={mengen[p.id] ?? null} onWert={(w) => setMengen((alt) => ({ ...alt, [p.id]: w }))} aria-label={`Gelieferte Menge ${p.bezeichnung}`} />
          </li>
        ))}
      </ul>
      {ohneKatalog && <p className="mt-3 text-sm text-grau">Freie Positionen ohne Katalogartikel führt das Lager nicht mit.</p>}
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onZu}>
          Abbrechen
        </Knopf>
        <Knopf
          laedt={buchen.isPending}
          disabled={eintraege.length === 0}
          onClick={() =>
            buchen.mutate(eintraege, {
              onSuccess: (b) => {
                toast.success(b.status === 'geliefert' ? 'Alles da. Bestellung geliefert.' : 'Teillieferung gebucht')
                onZu()
              },
              onError: (fehler) => toast.error(fehler.message),
            })
          }
        >
          Buchen
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
