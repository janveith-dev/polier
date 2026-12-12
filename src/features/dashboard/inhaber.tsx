import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, startOfDay } from 'date-fns'
import { BarChart3, CalendarRange, Landmark, Users, Wallet } from 'lucide-react'
import { Badge, Leer, type BadgeVariante } from '#/components/ui/bausteine'
import { cn } from '#/lib/cn'
import { isoDatum, kalenderwoche } from '#/lib/format'
import { euro } from '#/lib/geld'
import { AUFTRAG_STATUS } from '#/lib/status'
import { mitarbeiterAbfrage } from '#/features/mitarbeiter/abfragen'
import { AbweichungText, SollIstBalken } from '#/features/nachkalkulation/karte'
import { ergebnis, laeuftNoch, prozent, stunden as stundenText, type Ampel } from '#/features/nachkalkulation/rechnen'
import { stunden as minutenText } from '#/features/planung/woche'
import { UmsatzDiagramm } from './umsatz-diagramm'
import {
  auftraegeAmpelAbfrage,
  auslastungTermineAbfrage,
  kennzahlenAbfrage,
  offeneEingangsrechnungenAbfrage,
  offeneRechnungenAbfrage,
  verlaufAbfrage,
  zahlungsmoralAbfrage,
  zeitraumAbfrage,
} from './abfragen'
import { auslastung, auslastungStart } from './auslastung'
import type { KachelSchluessel } from './einstellungen'
import { liquiditaet, offenerBetrag } from './forderungen'
import { KachelKarte, Stand, Weiter, mehrzahl } from './kacheln'
import { veraenderung, veraenderungText, type Zeitraum } from './zeitraum'

// Inhaber: Zahlen zum Betrieb. Die Datenbank liefert sie nur dem Büro, die
// Ansicht gibt es nur für den Inhaber (Kostensätze und Löhne stehen dahinter).

interface Wert {
  label: string
  neu: number
  alt: number
  text: (cents: number) => string
  /** Kosten steigen, ohne dass das schlecht sein muss: keine Wertung durch Farbe. */
  neutral?: boolean
}

function KennzahlenKachel({ zeitraum, vor }: { zeitraum: Zeitraum; vor: Zeitraum }) {
  const a = useQuery(zeitraumAbfrage(zeitraum.von, zeitraum.bis))
  const v = useQuery(zeitraumAbfrage(vor.von, vor.bis))
  const n = a.data
  const o = v.data
  const werte: Wert[] | null =
    n && o
      ? [
          { label: 'Umsatz netto', neu: n.umsatz_cents, alt: o.umsatz_cents, text: euro },
          { label: 'Zahlungseingang', neu: n.zahlungseingang_cents, alt: o.zahlungseingang_cents, text: euro },
          { label: 'Kosten netto', neu: n.kosten_cents, alt: o.kosten_cents, text: euro, neutral: true },
          { label: 'Rohertrag', neu: n.umsatz_cents - n.kosten_cents, alt: o.umsatz_cents - o.kosten_cents, text: euro },
          { label: 'Arbeitsstunden', neu: n.arbeitsminuten, alt: o.arbeitsminuten, text: (min) => stundenText(min / 60), neutral: true },
        ]
      : null
  const nichts = werte?.every((w) => w.neu === 0 && w.alt === 0) ?? false
  return (
    <KachelKarte titel="Kennzahlen" aktion={<Stand zeitraum={zeitraum.label} />} laedt={a.isPending || v.isPending} fehler={!!(a.error || v.error)}>
      {werte &&
        (nichts ? (
          <p className="px-5 py-6 text-grau">
            Im Zeitraum {zeitraum.label} und davor ({vor.label}) gibt es noch keine festgeschriebenen Rechnungen, Zahlungen, Eingangsrechnungen oder Zeiten.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 p-5 lg:grid-cols-5">
              {werte.map((w) => {
                const prozentwert = veraenderung(w.neu, w.alt)
                const gut = prozentwert !== null && prozentwert > 0
                return (
                  <div key={w.label} className="min-w-0">
                    <div className="eyebrow">{w.label}</div>
                    <div className={cn('zahl mt-1.5 truncate text-[22px] font-medium leading-tight', w.label === 'Rohertrag' && w.neu < 0 && 'text-fehler')}>{w.text(w.neu)}</div>
                    <div className="mt-1 text-sm text-grau">
                      <span className={cn('zahl font-semibold', !w.neutral && prozentwert !== null && (gut ? 'text-erfolg' : prozentwert < 0 ? 'text-fehler' : 'text-grau'))}>{veraenderungText(prozentwert)}</span>
                      <span className="block truncate">vorher {w.text(w.alt)}</span>
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="border-t border-linie px-5 py-3 text-sm text-grau">
              Verglichen mit {vor.label}{zeitraum.versatz === 0 ? ' (komplett), der laufende Zeitraum ist noch nicht zu Ende' : ''}. Umsatz: festgeschriebene Rechnungen nach Rechnungsdatum, netto. Zahlungseingang: erfasste Zahlungen, brutto. Kosten: Eingangsrechnungen nach
              Rechnungsdatum, netto. Rohertrag: Umsatz minus Kosten. Arbeitsstunden: alle erfassten Zeiten.
            </p>
          </>
        ))}
    </KachelKarte>
  )
}

function VerlaufKachel() {
  const { data, isPending, error } = useQuery(verlaufAbfrage)
  const leer = (data ?? []).every((m) => m.netto_cents === 0)
  return (
    <KachelKarte titel="Umsatz netto, letzte sechs Monate" aktion={<Stand />} laedt={isPending} fehler={!!error}>
      {leer ? (
        <Leer icon={BarChart3} titel="Noch kein Umsatz" text="Sobald die erste Rechnung festgeschrieben ist, zeigt das Diagramm den Verlauf." />
      ) : (
        <div className="p-5">
          <UmsatzDiagramm daten={data ?? []} />
        </div>
      )}
    </KachelKarte>
  )
}

const AMPEL: Record<Ampel, { label: string; variante: BadgeVariante; rang: number }> = {
  rot: { label: 'Deutlich drüber', variante: 'fehler', rang: 0 },
  gelb: { label: 'Knapp drüber', variante: 'hinweis', rang: 1 },
  gruen: { label: 'Im Rahmen', variante: 'erfolg', rang: 2 },
  ohne: { label: 'Kein Soll', variante: 'neutral', rang: 3 },
}

function AuftraegeKachel({ zeitraum }: { zeitraum: Zeitraum }) {
  const { data, isPending, error } = useQuery(auftraegeAmpelAbfrage(zeitraum.von, zeitraum.bis))
  const zeilen = useMemo(
    () =>
      (data ?? [])
        .map((a) => ({ ...a, laeuft: laeuftNoch(a.status), e: ergebnis({ erloes_cents: a.erloes_cents, fakturiert_cents: a.fakturiert_cents, soll: a.soll_cents, ist: a.ist_cents }) }))
        .sort((x, y) => AMPEL[x.e.ampel].rang - AMPEL[y.e.ampel].rang),
    [data],
  )
  const anzahl = (ampel: Ampel) => zeilen.filter((z) => z.e.ampel === ampel).length
  const satzFehlt = zeilen.some((z) => z.kostensatz_fehlt)
  const sichtbar = zeilen.slice(0, 6)
  return (
    <KachelKarte
      titel="Aufträge mit Ampel"
      aktion={
        <span className="flex items-center gap-3">
          <Stand zeitraum={zeitraum.label} />
          <Weiter zu={zeitraum.versatz === 0 ? { to: '/auswertung', search: { zeit: zeitraum.art } } : { to: '/auswertung' }}>Auswertung</Weiter>
        </span>
      }
      laedt={isPending}
      fehler={!!error}
    >
      {zeilen.length === 0 ? (
        <Leer icon={BarChart3} titel="Keine Aufträge im Zeitraum" text="Maßgeblich ist der Abschluss des Auftrags, bei laufenden Aufträgen das Anlagedatum." />
      ) : (
        <>
          <p className="px-5 pt-4 text-sm text-grau">
            {zeilen.length} {mehrzahl(zeilen.length, 'Auftrag', 'Aufträge')}: <span className="font-semibold text-fehler">{anzahl('rot')} deutlich drüber</span>, <span className="font-semibold text-hinweis">{anzahl('gelb')} knapp drüber</span>,{' '}
            {anzahl('gruen')} im Rahmen, {anzahl('ohne')} ohne Soll. Ist gegen Soll der Kosten: bis 5 % drüber im Rahmen, bis 15 % knapp, darüber deutlich.
          </p>
          <ul className="divide-y divide-linie">
            {sichtbar.map((z) => (
              <li key={z.auftrag_id}>
                <Link to="/auftraege/$auftragId" params={{ auftragId: z.auftrag_id }} className="block px-5 py-3 hover:bg-beton/60">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        <span className="zahl font-normal text-grau">{z.nummer}</span> {z.titel}
                      </span>
                      <span className="block truncate text-sm text-grau">
                        {z.kunde_name} · {AUFTRAG_STATUS[z.status].label}
                      </span>
                    </span>
                    <Badge variante={AMPEL[z.e.ampel].variante}>{AMPEL[z.e.ampel].label}</Badge>
                  </span>
                  <span className="mt-2 flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <SollIstBalken soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} />
                    </span>
                    <AbweichungText soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} laeuft={z.laeuft} />
                  </span>
                  <span className="mt-1 flex flex-wrap justify-between gap-x-4 text-sm text-grau">
                    <span>
                      Erlös <span className="zahl text-graphit">{euro(z.e.erloes)}</span>
                    </span>
                    <span>
                      {z.laeuft ? 'DB bisher' : 'Deckungsbeitrag'} <span className={cn('zahl', z.e.dbIst < 0 ? 'text-fehler' : 'text-graphit')}>{euro(z.e.dbIst)}</span>
                      {!z.laeuft && z.e.margeIst !== null && <span className="zahl"> · {prozent(z.e.margeIst)}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {zeilen.length > sichtbar.length && <p className="border-t border-linie px-5 py-3 text-sm text-grau">Gezeigt sind die {sichtbar.length} auffälligsten. Alle {zeilen.length} stehen in der Auswertung.</p>}
          {satzFehlt && <p className="border-t border-linie px-5 py-3 text-sm text-hinweis">Bei mindestens einem Auftrag fehlt der Kostensatz für die Stunden: Die Lohnkosten sind dort zu niedrig.</p>}
        </>
      )}
    </KachelKarte>
  )
}

function ZahlungsmoralKachel() {
  const { data, isPending, error } = useQuery(zahlungsmoralAbfrage)
  const zeilen = (data ?? []).slice(0, 5)
  return (
    <KachelKarte titel="Zahlungsmoral" aktion={<Stand zeitraum="letzte 12 Monate" />} laedt={isPending} fehler={!!error}>
      {zeilen.length === 0 ? (
        <Leer icon={Users} titel="Noch keine bezahlten Rechnungen" text="Sobald Kunden bezahlt haben, siehst du hier, wer wie lange braucht." />
      ) : (
        <>
          <ul className="divide-y divide-linie">
            {zeilen.map((z) => {
              const ueber = Number(z.tage_ueber_ziel)
              return (
                <li key={z.kunde_id}>
                  <Link to="/kunden/$kundeId" params={{ kundeId: z.kunde_id }} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{z.kunde}</span>
                      <span className="block text-sm text-grau">
                        {z.rechnungen} {mehrzahl(z.rechnungen, 'Rechnung', 'Rechnungen')} · Ø {Number(z.tage_bis_zahlung).toLocaleString('de-DE')} Tage bis zur Zahlung
                        {z.offen_cents > 0 && ` · offen ${euro(z.offen_cents)}`}
                      </span>
                    </span>
                    <span className={cn('zahl shrink-0 text-right text-sm font-semibold', ueber > 0 ? 'text-fehler' : 'text-erfolg')}>{ueber > 0 ? `+${ueber.toLocaleString('de-DE')} Tage` : 'pünktlich'}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <p className="border-t border-linie px-5 py-3 text-sm text-grau">Die langsamsten Zahler zuerst. „+ Tage“ ist der Schnitt, um den die Zahlung nach dem Zahlungsziel kam.</p>
        </>
      )}
    </KachelKarte>
  )
}

const eurosMitVorzeichen = (cents: number) => `${cents > 0 ? '+' : ''}${euro(cents)}`

function LiquiditaetKachel() {
  const ein = useQuery(offeneRechnungenAbfrage)
  const aus = useQuery(offeneEingangsrechnungenAbfrage)
  const l = useMemo(
    () =>
      ein.data && aus.data
        ? liquiditaet(
            ein.data.map((r) => ({ faellig_am: r.faellig_am, cents: offenerBetrag(r) })).filter((p) => p.cents > 0),
            aus.data.map((r) => ({ faellig_am: r.faellig_am ?? r.rechnungsdatum, cents: r.brutto_cents })),
            new Date(),
          )
        : null,
    [ein.data, aus.data],
  )
  const keine = (ein.data?.length ?? 0) === 0 && (aus.data?.length ?? 0) === 0
  return (
    <KachelKarte titel="Liquidität in 30, 60, 90 Tagen" aktion={<Stand />} laedt={ein.isPending || aus.isPending} fehler={!!(ein.error || aus.error)}>
      {keine || !l ? (
        <Leer icon={Landmark} titel="Keine offenen Posten" text="Sobald Ausgangs- oder Eingangsrechnungen offen sind, rechnet Polier sie hier nach Fälligkeit gegeneinander." />
      ) : (
        <>
          <div className="grid gap-px bg-linie sm:grid-cols-3">
            {l.abschnitte.map((a) => (
              <div key={a.bis} className="min-w-0 bg-white p-5">
                <div className="eyebrow">{a.label}</div>
                <dl className="mt-3 flex flex-col gap-2 text-sm">
                  <div>
                    <dt className="text-grau">Erwartete Eingänge</dt>
                    <dd className="zahl font-medium">{euro(a.eingang_cents)}</dd>
                    {a.eingang_ueberfaellig_cents > 0 && <dd className="text-fehler">davon überfällig {euro(a.eingang_ueberfaellig_cents)}</dd>}
                  </div>
                  <div>
                    <dt className="text-grau">Offene Eingangsrechnungen</dt>
                    <dd className="zahl font-medium">{euro(a.ausgang_cents)}</dd>
                    {a.ausgang_ueberfaellig_cents > 0 && <dd className="text-fehler">davon überfällig {euro(a.ausgang_ueberfaellig_cents)}</dd>}
                  </div>
                  <div className="border-t border-linie pt-2">
                    <dt className="text-grau">Saldo des Abschnitts</dt>
                    <dd className={cn('zahl font-medium', a.saldo_cents < 0 && 'text-fehler')}>{eurosMitVorzeichen(a.saldo_cents)}</dd>
                  </div>
                  <div>
                    <dt className="text-grau">Zusammen bis Tag {a.bis}</dt>
                    <dd className={cn('zahl text-[17px] font-semibold', a.kumuliert_cents < 0 && 'text-fehler')}>{eurosMitVorzeichen(a.kumuliert_cents)}</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
          <p className="px-5 py-3 text-sm text-grau">
            Das ist eine Vorschau aus offenen Posten nach Fälligkeit, brutto, kein Kontostand. Es fehlen Kontostand, Löhne, Steuern, Raten und alles, was noch nicht als Rechnung erfasst ist. Überfälliges steht im ersten Abschnitt, auch wenn offen ist, ob und wann es eingeht.
            {(l.spaeter_eingang_cents > 0 || l.spaeter_ausgang_cents > 0) && (
              <>
                {' '}
                Später als 90 Tage fällig: Eingänge {euro(l.spaeter_eingang_cents)}, Eingangsrechnungen {euro(l.spaeter_ausgang_cents)}.
              </>
            )}
          </p>
        </>
      )}
    </KachelKarte>
  )
}

const WOCHEN = 4

function AuslastungKachel() {
  const heute = useMemo(() => startOfDay(new Date()), [])
  const termine = useQuery(auslastungTermineAbfrage(auslastungStart(heute), WOCHEN))
  const leute = useQuery(mitarbeiterAbfrage)
  const wochen = useMemo(() => {
    if (!termine.data || !leute.data) return null
    const t = termine.data.map((x) => ({ beginn: x.beginn, ende: x.ende, ganztaegig: x.ganztaegig, art: x.art, mitarbeiter_ids: x.termin_mitarbeiter.map((z) => z.mitarbeiter_id) }))
    // Verfügbar sind die aktiven Monteure und alle, die tatsächlich eingeplant sind.
    const eingeplant = new Set(t.filter((x) => x.art !== 'urlaub' && x.art !== 'krankheit' && x.art !== 'abwesenheit').flatMap((x) => x.mitarbeiter_ids))
    const personen = leute.data.filter((m) => m.aktiv && (m.rolle === 'monteur' || eingeplant.has(m.id))).map((m) => m.id)
    return { personen: personen.length, wochen: auslastung(t, personen, heute, WOCHEN) }
  }, [termine.data, leute.data, heute])
  return (
    <KachelKarte titel="Auslastung, nächste vier Wochen" aktion={<Weiter zu={{ to: '/planung' }}>Plantafel</Weiter>} laedt={termine.isPending || leute.isPending} fehler={!!(termine.error || leute.error)}>
      {!wochen || wochen.personen === 0 ? (
        <Leer icon={CalendarRange} titel="Niemand eingeplant" text="Sobald aktive Monteure angelegt sind und Einsätze auf der Plantafel stehen, siehst du hier die Auslastung." />
      ) : (
        <>
          <ul className="divide-y divide-linie">
            {wochen.wochen.map((w, i) => {
              const anteil = w.anteil
              const ueber = anteil !== null && anteil > 1
              return (
                <li key={isoDatum(w.start)} className="px-5 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">
                      KW {kalenderwoche(w.start)}
                      <span className="ml-2 text-sm font-normal text-grau">
                        {format(w.start, 'dd.MM.')}–{format(addDays(w.start, 4), 'dd.MM.')}
                        {i === 0 && heute > w.start && ' · ab heute'}
                      </span>
                    </span>
                    <span className={cn('zahl text-sm font-semibold', ueber && 'text-fehler')}>{anteil === null ? '–' : `${Math.round(anteil * 100)} %`}</span>
                  </div>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-linie" aria-hidden>
                    <span className={cn('block h-full rounded-full', ueber ? 'bg-fehler' : 'bg-stahl')} style={{ width: `${Math.min(100, (anteil ?? 0) * 100)}%` }} />
                  </span>
                  <span className="mt-1 block text-sm text-grau">
                    {anteil === null ? 'Niemand verfügbar' : `${minutenText(w.geplant_minuten)} geplant von ${minutenText(w.verfuegbar_minuten)} verfügbar`}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="border-t border-linie px-5 py-3 text-sm text-grau">
            Annahme: {wochen.personen} {mehrzahl(wochen.personen, 'Person', 'Personen')} mit Montag bis Freitag je 8 Stunden. Urlaub, Krankheit und Abwesenheit sind abgezogen, Feiertage nicht. Geplant ist, was auf der Plantafel steht.
          </p>
        </>
      )}
    </KachelKarte>
  )
}

function GuthabenKachel() {
  const { data, isPending, error } = useQuery(kennzahlenAbfrage)
  return (
    <KachelKarte titel="Guthaben und Einbehalte" aktion={<Stand />} laedt={isPending} fehler={!!error}>
      {data && data.guthaben_offen_cents === 0 && data.einbehalte_offen_cents === 0 ? (
        <p className="px-5 py-6 text-grau">Keine offenen Guthaben und keine offenen Einbehalte.</p>
      ) : (
        data && (
          <Link to="/rechnungen" className="block px-5 py-4 hover:bg-beton/60">
            <dl className="flex flex-col gap-3">
              <div>
                <dt className="flex items-center gap-2 text-sm text-grau">
                  <Wallet className="h-4 w-4" strokeWidth={1.7} />
                  Offenes Guthaben der Kunden
                </dt>
                <dd className="zahl text-[22px] font-medium">{euro(data.guthaben_offen_cents)}</dd>
                <dd className="text-sm text-grau">Gutschriften, die noch nicht verrechnet oder ausgezahlt sind</dd>
              </div>
              <div>
                <dt className="flex items-center gap-2 text-sm text-grau">
                  <Landmark className="h-4 w-4" strokeWidth={1.7} />
                  Einbehalte offen
                </dt>
                <dd className="zahl text-[22px] font-medium">{euro(data.einbehalte_offen_cents)}</dd>
                <dd className="text-sm text-grau">Sicherheitseinbehalte, die erst nach der Gewährleistung fällig sind</dd>
              </div>
            </dl>
          </Link>
        )
      )}
    </KachelKarte>
  )
}

export function InhaberAnsicht({ zeige, zeitraum, vor, leer }: { zeige: (k: KachelSchluessel) => boolean; zeitraum: Zeitraum; vor: Zeitraum; leer: boolean }) {
  if (leer) {
    return (
      <div className="rounded-karte border border-linie bg-white shadow-karte">
        <Leer icon={BarChart3} titel="Hier erscheinen deine Zahlen" text="Sobald die erste Rechnung geschrieben ist, siehst du Umsatz, Zahlungseingang, Rohertrag, Zahlungsmoral und Liquidität." />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-5">
      {zeige('kennzahlen') && <KennzahlenKachel zeitraum={zeitraum} vor={vor} />}
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          {zeige('verlauf') && <VerlaufKachel />}
          {zeige('auftraege_ampel') && <AuftraegeKachel zeitraum={zeitraum} />}
          {zeige('liquiditaet') && <LiquiditaetKachel />}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {zeige('zahlungsmoral') && <ZahlungsmoralKachel />}
          {zeige('auslastung') && <AuslastungKachel />}
          {zeige('guthaben') && <GuthabenKachel />}
        </div>
      </div>
    </div>
  )
}
