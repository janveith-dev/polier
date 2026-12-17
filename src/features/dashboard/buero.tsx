import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { BellRing, CalendarCheck, CalendarRange, CheckCircle2, Circle, CircleCheckBig, Clock, FileInput, FileText, Filter, History, ListChecks, Plus, Receipt, Users, Wrench, ArrowRight } from 'lucide-react'
import type { LinkProps } from '@tanstack/react-router'
import { Badge, Karte, KartenKopf, Leer } from '#/components/ui/bausteine'
import { knopfKlassen } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { freigabenAbfrage } from '#/features/regeln/abfragen'
import { terminGeplant, vertraegeAbfrage, wartungAmpel } from '#/features/wartung/abfragen'
import { datumKurz, relativ, uhrzeit } from '#/lib/format'
import { euro } from '#/lib/geld'
import { testtageUebrig, useKontext } from '#/lib/kontext'
import { aktivitaetenAbfrage, fokusAbfrage, kennzahlenAbfrage, offeneRechnungenAbfrage, zeitraumAbfrage, ANGEBOT_WARTETAGE } from './abfragen'
import type { KachelSchluessel } from './einstellungen'
import { forderungenNachAlter, offenerBetrag, tageUeberfaellig, type Altersklasse } from './forderungen'
import { Hinweis, KachelKarte, Stand, Weiter, mehrzahl } from './kacheln'
import { angebotsquote, type Zeitraum } from './zeitraum'

// Büro: was jetzt Handeln braucht, wo das Geld und die Angebote stehen.

function FokusKachel({ leer }: { leer: boolean }) {
  const { abo, mitarbeiter } = useKontext()
  const k = useQuery(kennzahlenAbfrage)
  const f = useQuery(fokusAbfrage)
  // Was die Regeln vorschlagen. Die Kachel wartet nicht darauf; fehlt die Zahl, fehlt nur die Zeile.
  const freigaben = useQuery(freigabenAbfrage).data?.length ?? 0
  const testtage = testtageUebrig(abo)
  const testHinweis = mitarbeiter.rolle === 'admin' && abo.status === 'test' && testtage <= 7
  const kn = k.data
  const fo = f.data
  const summe = kn && fo ? kn.rechnungen_ueberfaellig + fo.angeboteOhneAntwort + kn.anfragen_neu + fo.zeitenEingereicht + kn.wartungen_faellig + kn.aufgaben_faellig + freigaben + (testHinweis ? 1 : 0) : 0
  return (
    <KachelKarte titel="Im Fokus" aktion={<Stand />} laedt={k.isPending || f.isPending} fehler={!!(k.error || f.error)}>
      {kn && fo && (
        <>
          <ul className="divide-y divide-linie">
            <Hinweis
              icon={Receipt}
              dringend
              anzahl={kn.rechnungen_ueberfaellig}
              zu={{ to: '/rechnungen' }}
              text={mehrzahl(kn.rechnungen_ueberfaellig, 'Rechnung überfällig', 'Rechnungen überfällig')}
              zusatz={`${euro(kn.forderungen_ueberfaellig_cents)} stehen aus`}
            />
            <Hinweis
              icon={FileText}
              anzahl={fo.angeboteOhneAntwort}
              zu={{ to: '/angebote' }}
              text={mehrzahl(fo.angeboteOhneAntwort, 'Angebot ohne Antwort', 'Angebote ohne Antwort')}
              zusatz={`seit mehr als ${ANGEBOT_WARTETAGE} Tagen beim Kunden`}
            />
            <Hinweis icon={Filter} anzahl={kn.anfragen_neu} zu={{ to: '/pipeline' }} text={mehrzahl(kn.anfragen_neu, 'neue Anfrage', 'neue Anfragen')} />
            <Hinweis
              icon={Clock}
              anzahl={fo.zeitenEingereicht}
              zu={{ to: '/zeiterfassung' }}
              text={mehrzahl(fo.zeitenEingereicht, 'Zeit zur Freigabe eingereicht', 'Zeiten zur Freigabe eingereicht')}
            />
            <Hinweis
              icon={Wrench}
              anzahl={kn.wartungen_faellig}
              zu={{ to: '/wartung' }}
              text={mehrzahl(kn.wartungen_faellig, 'Wartung in den nächsten 30 Tagen fällig', 'Wartungen in den nächsten 30 Tagen fällig')}
            />
            <Hinweis icon={ListChecks} anzahl={kn.aufgaben_faellig} zu={{ to: '/aufgaben' }} text={mehrzahl(kn.aufgaben_faellig, 'Aufgabe fällig', 'Aufgaben fällig')} />
            <Hinweis icon={CircleCheckBig} anzahl={freigaben} zu={{ to: '/freigaben' }} text={mehrzahl(freigaben, 'Vorschlag wartet auf deine Freigabe', 'Vorschläge warten auf deine Freigabe')} />
            <Hinweis icon={CalendarRange} anzahl={testHinweis ? Math.max(testtage, 1) : 0} zu={{ to: '/einstellungen', search: { reiter: 'abo' } }} text={testtage === 1 ? 'Tag Testzeit übrig' : 'Tage Testzeit übrig'} />
          </ul>
          {summe === 0 && (
            <p className="flex items-center gap-2 px-5 py-6 text-grau">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-erfolg" strokeWidth={1.7} />
              {leer ? 'Noch nichts zu tun. Fang mit dem ersten Kunden an.' : 'Alles erledigt. Feierabend.'}
            </p>
          )}
        </>
      )}
    </KachelKarte>
  )
}

function Zahl({ label, wert, zusatz, zu }: { label: string; wert: string; zusatz?: string; zu: LinkProps }) {
  return (
    <Link {...zu} className="min-w-0 rounded-kachel p-2 hover:bg-beton/60">
      <div className="eyebrow">{label}</div>
      <div className="zahl mt-1 truncate text-[22px] font-medium leading-tight">{wert}</div>
      {zusatz && <div className="mt-0.5 text-sm text-grau">{zusatz}</div>}
    </Link>
  )
}

function PipelineKachel({ zeitraum }: { zeitraum: Zeitraum }) {
  const k = useQuery(kennzahlenAbfrage)
  const z = useQuery(zeitraumAbfrage(zeitraum.von, zeitraum.bis))
  const kn = k.data
  const zr = z.data
  const quote = zr ? angebotsquote(zr.angebote_angenommen, zr.angebote_abgelehnt) : null
  return (
    <KachelKarte titel="Pipeline" aktion={<Stand />} laedt={k.isPending} fehler={!!k.error}>
      {kn && (
        <div className="grid grid-cols-2 gap-1 p-3 xl:grid-cols-[1fr_1fr_1fr_1.6fr]">
          <Zahl zu={{ to: '/pipeline' }} label="Anfragen offen" wert={String(kn.anfragen_offen)} zusatz={kn.anfragen_neu > 0 ? `${kn.anfragen_neu} neu` : 'keine neue'} />
          <Zahl zu={{ to: '/angebote' }} label="Angebote beim Kunden" wert={String(kn.angebote_offen)} zusatz={kn.angebote_offen > 0 ? `${euro(kn.angebote_offen_cents)} netto` : 'keins offen'} />
          <Zahl zu={{ to: '/auftraege' }} label="Aufträge in Arbeit" wert={String(kn.auftraege_aktiv)} />
          <Zahl zu={{ to: '/rechnungen' }} label={`Umsatz ${format(new Date(), 'MMMM', { locale: de })}`} wert={euro(kn.umsatz_monat_cents)} zusatz="netto, festgeschrieben" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-linie px-5 py-4">
        <div>
          <div className="eyebrow">Angebotsquote</div>
          <div className="zahl mt-1 text-[22px] font-medium leading-tight">{quote === null ? '–' : `${quote} %`}</div>
        </div>
        <div className="min-w-0 flex-1 text-sm text-grau">
          {z.isPending ? (
            'Lädt …'
          ) : z.error || !zr ? (
            'Die Quote lässt sich gerade nicht laden.'
          ) : zr.angebote_angenommen + zr.angebote_abgelehnt === 0 ? (
            <>Im Zeitraum {zeitraum.label} wurde noch kein Angebot entschieden.</>
          ) : (
            <>
              Im Zeitraum {zeitraum.label}: {zr.angebote_angenommen} angenommen ({euro(zr.angebote_angenommen_cents)}), {zr.angebote_abgelehnt} abgelehnt.
            </>
          )}
          {zr && zr.angebote_versendet > 0 && (
            <span className="block">
              Versendet im Zeitraum: {zr.angebote_versendet} ({euro(zr.angebote_versendet_cents)}).
            </span>
          )}
        </div>
        <Stand zeitraum={zeitraum.label} />
      </div>
    </KachelKarte>
  )
}

const ALTER_FARBE: Record<Altersklasse, { balken: string; text: string }> = {
  nicht_faellig: { balken: 'bg-stahl', text: 'text-stahl' },
  tage_1_30: { balken: 'bg-hinweis', text: 'text-hinweis' },
  tage_31_60: { balken: 'bg-signal', text: 'text-signal' },
  ueber_60: { balken: 'bg-fehler', text: 'text-fehler' },
}

function ForderungenAlterKachel() {
  const { data, isPending, error } = useQuery(offeneRechnungenAbfrage)
  const heute = new Date()
  const summen = forderungenNachAlter(data ?? [], heute)
  const gesamt = summen.reduce((s, x) => s + x.cents, 0)
  const ueberfaellig = (data ?? [])
    .filter((r) => tageUeberfaellig(r.faellig_am, heute) > 0)
    .sort((a, b) => (a.faellig_am ?? '').localeCompare(b.faellig_am ?? ''))
    .slice(0, 5)
  return (
    <KachelKarte titel="Forderungen nach Alter" aktion={<Weiter zu={{ to: '/rechnungen' }}>Rechnungen</Weiter>} laedt={isPending} fehler={!!error}>
      {(data ?? []).length === 0 ? (
        <Leer icon={Receipt} titel="Keine offene Rechnung" text="Sobald eine festgeschriebene Rechnung offen ist, siehst du hier, wie alt die Forderungen sind." />
      ) : (
        <>
          <div className="px-5 pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="zahl text-[22px] font-medium">{euro(gesamt)}</span>
              <span className="text-sm text-grau">offen, brutto, ohne Gutschriften · Stand heute</span>
            </div>
            <div className="mt-3 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-linie" role="img" aria-label="Verteilung der offenen Forderungen nach Alter">
              {summen
                .filter((s) => s.cents > 0)
                .map((s) => (
                  <span key={s.klasse} className={cn('h-full', ALTER_FARBE[s.klasse].balken)} style={{ width: `${(s.cents / gesamt) * 100}%` }} title={`${s.label}: ${euro(s.cents)}`} />
                ))}
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 lg:grid-cols-4">
            {summen.map((s) => (
              <li key={s.klasse} className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm text-grau">
                  <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', ALTER_FARBE[s.klasse].balken)} aria-hidden />
                  {s.label}
                </span>
                <span className="zahl block truncate font-medium">{euro(s.cents)}</span>
                <span className="block text-sm text-grau">
                  {s.anzahl} {mehrzahl(s.anzahl, 'Rechnung', 'Rechnungen')}
                </span>
              </li>
            ))}
          </ul>
          {ueberfaellig.length > 0 && (
            <ul className="divide-y divide-linie border-t border-linie">
              {ueberfaellig.map((r) => (
                <li key={r.id}>
                  <Link to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.kunden?.anzeigename}</span>
                      <span className="block truncate text-sm text-grau">
                        <span className="zahl">{r.nummer}</span> · {relativ(r.faellig_am)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="zahl font-medium text-fehler">{euro(offenerBetrag(r))}</span>
                      {r.mahnstufe > 0 ? (
                        <Badge variante="hinweis">Stufe {r.mahnstufe}</Badge>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-grau">
                          <BellRing className="h-3.5 w-3.5" strokeWidth={1.7} />
                          nicht gemahnt
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </KachelKarte>
  )
}

/** Was in den nächsten 30 Tagen zu warten ist und ob dafür schon ein Termin steht. Ohne Wartungsverträge gibt es die Kachel nicht. */
function WartungKachel() {
  const { data } = useQuery(vertraegeAbfrage)
  const laufende = (data ?? []).filter((v) => v.aktiv)
  if (laufende.length === 0) return null
  const faellig = laufende.filter((v) => wartungAmpel(v.naechste_faelligkeit).stufe < 2)
  const ohneTermin = faellig.filter((v) => !terminGeplant(v)).length
  return (
    <KachelKarte titel="Wartung" aktion={<Weiter zu={{ to: '/wartung' }}>Alle</Weiter>}>
      {faellig.length === 0 ? (
        <p className="px-5 py-6 text-grau">In den nächsten 30 Tagen steht keine Wartung an.</p>
      ) : (
        <>
          <p className="px-5 pt-4 text-sm text-grau">
            <span className="zahl font-medium text-graphit">{faellig.length}</span> {mehrzahl(faellig.length, 'steht an', 'stehen an')}
            {ohneTermin > 0 ? (
              <>
                , <span className="zahl font-medium text-graphit">{ohneTermin}</span> ohne Termin
              </>
            ) : (
              ', alle mit Termin'
            )}
          </p>
          <ul className="mt-2 divide-y divide-linie border-t border-linie">
            {faellig.slice(0, 5).map((v) => {
              const ampel = wartungAmpel(v.naechste_faelligkeit)
              const termin = terminGeplant(v)
              return (
                <li key={v.id}>
                  <Link to="/wartung" className="block px-5 py-3 hover:bg-beton/60">
                    <span className="block truncate font-semibold">{v.bezeichnung}</span>
                    <span className="block truncate text-sm text-grau">{v.kunden?.anzeigename}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge variante={ampel.variante}>{ampel.text}</Badge>
                      {termin ? (
                        <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-stahl">
                          <CalendarCheck className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                          Termin {datumKurz(termin.beginn)} {uhrzeit(termin.beginn)}
                        </span>
                      ) : (
                        <span className="text-sm text-grau">Noch kein Termin</span>
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </KachelKarte>
  )
}

function SchnellaktionenKachel() {
  const { abo } = useKontext()
  // Im Lesemodus lässt sich nichts anlegen: dann gibt es die Kachel nicht.
  if (!abo.schreibbar) return null
  const aktionen: { zu: LinkProps['to']; label: string; icon: typeof Plus }[] = [
    { zu: '/pipeline', label: 'Anfrage erfassen', icon: Filter },
    { zu: '/angebote', label: 'Angebot schreiben', icon: FileText },
    { zu: '/rechnungen', label: 'Rechnung schreiben', icon: Receipt },
    { zu: '/eingangsrechnungen', label: 'Eingangsrechnung erfassen', icon: FileInput },
    { zu: '/kunden', label: 'Kunde anlegen', icon: Users },
    { zu: '/planung', label: 'Einsatz planen', icon: CalendarRange },
  ]
  return (
    <KachelKarte titel="Schnellaktionen">
      <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-1">
        {aktionen.map((a) => (
          <Link key={a.label} to={a.zu} className={knopfKlassen('sekundaer', 'normal', 'justify-start')}>
            <a.icon className="h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
            {a.label}
          </Link>
        ))}
      </div>
    </KachelKarte>
  )
}

function AktivitaetenKachel() {
  const { data, isPending, error } = useQuery(aktivitaetenAbfrage)
  return (
    <KachelKarte titel="Letzte Aktivitäten" laedt={isPending} fehler={!!error}>
      {(data ?? []).length === 0 ? (
        <Leer icon={History} titel="Noch keine Aktivität" text="Notizen, Anrufe und Kundenreaktionen erscheinen hier, sobald es sie gibt." />
      ) : (
        <ul className="divide-y divide-linie">
          {(data ?? []).map((a) => {
            const ziel: LinkProps | null = a.angebot_id
              ? { to: '/angebote/$angebotId', params: { angebotId: a.angebot_id } }
              : a.rechnung_id
                ? { to: '/rechnungen/$rechnungId', params: { rechnungId: a.rechnung_id } }
                : a.auftrag_id
                  ? { to: '/auftraege/$auftragId', params: { auftragId: a.auftrag_id } }
                  : a.anfrage_id
                    ? { to: '/pipeline/$anfrageId', params: { anfrageId: a.anfrage_id } }
                    : a.kunde_id
                      ? { to: '/kunden/$kundeId', params: { kundeId: a.kunde_id } }
                      : null
            const inhalt = (
              <>
                <span className="line-clamp-3 whitespace-pre-line text-[15px] leading-snug">{a.text}</span>
                <span className="mt-0.5 block truncate text-sm text-grau">
                  {[a.kunden?.anzeigename, a.mitarbeiter?.vorname, formatDistanceToNowStrict(parseISO(a.erstellt_am), { locale: de, addSuffix: true })].filter(Boolean).join(' · ')}
                </span>
              </>
            )
            return (
              <li key={a.id}>
                {ziel ? (
                  <Link {...ziel} className="block px-5 py-3 hover:bg-beton/60">
                    {inhalt}
                  </Link>
                ) : (
                  <div className="px-5 py-3">{inhalt}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </KachelKarte>
  )
}

/** Drei Schritte für einen Betrieb, der gerade anfängt. Verschwindet, sobald alles erledigt ist. */
export function Einstieg({ stammdatenFehlen, hatKunden, hatAngebote, istAdmin }: { stammdatenFehlen: boolean; hatKunden: boolean; hatAngebote: boolean; istAdmin: boolean }) {
  return (
    <Karte>
      <KartenKopf titel="In drei Schritten startklar" />
      <ul className="divide-y divide-linie">
        <Schritt erledigt={!stammdatenFehlen} zu={{ to: '/einstellungen' }} titel="Stammdaten ergänzen" text="Anschrift, Steuernummer und Bankverbindung. Ohne sie lässt sich keine Rechnung festschreiben." nurAdmin={!istAdmin} />
        <Schritt erledigt={hatKunden} zu={{ to: '/kunden' }} titel="Ersten Kunden anlegen" text="Anfragen, Angebote und Rechnungen hängen am Kunden." />
        <Schritt erledigt={hatAngebote} zu={{ to: '/angebote' }} titel="Erstes Angebot schreiben" text="Der Kunde nimmt es online mit Unterschrift an, daraus wird der Auftrag." />
      </ul>
    </Karte>
  )
}

function Schritt({ erledigt, zu, titel, text, nurAdmin }: { erledigt: boolean; zu: LinkProps; titel: string; text: string; nurAdmin?: boolean }) {
  const inhalt = (
    <>
      {erledigt ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-erfolg" strokeWidth={1.7} /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-grau-hell" strokeWidth={1.7} />}
      <span className="min-w-0 flex-1">
        <span className={cn('block font-semibold', erledigt && 'text-grau line-through')}>{titel}</span>
        {!erledigt && <span className="block text-sm text-grau">{nurAdmin ? 'Das macht der Inhaber in den Einstellungen.' : text}</span>}
      </span>
      {!erledigt && !nurAdmin && <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-grau" />}
    </>
  )
  return (
    <li>
      {erledigt || nurAdmin ? (
        <div className="flex items-start gap-3 px-5 py-3">{inhalt}</div>
      ) : (
        <Link {...zu} className="flex items-start gap-3 px-5 py-3 hover:bg-beton/60">
          {inhalt}
        </Link>
      )}
    </li>
  )
}

export function BueroAnsicht({ zeige, zeitraum, leer }: { zeige: (k: KachelSchluessel) => boolean; zeitraum: Zeitraum; leer: boolean }) {
  // Ein neuer Betrieb ohne Daten sieht nur die Schritte und die Aktionen, keine leeren Kacheln.
  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
        {zeige('fokus') && <FokusKachel leer={leer} />}
        {!leer && zeige('pipeline') && <PipelineKachel zeitraum={zeitraum} />}
        {!leer && zeige('forderungen_alter') && <ForderungenAlterKachel />}
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        {zeige('schnellaktionen') && <SchnellaktionenKachel />}
        {!leer && zeige('wartung') && <WartungKachel />}
        {!leer && zeige('aktivitaeten') && <AktivitaetenKachel />}
      </div>
    </div>
  )
}
