import type { ReactNode } from 'react'
import { Link, createFileRoute, type LinkProps } from '@tanstack/react-router'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { endOfDay, format, startOfDay } from 'date-fns'
import { de } from 'date-fns/locale'
import { ArrowRight, BellRing, CalendarRange, CheckCircle2, Circle, FileText, Filter, ListChecks, Plus, Receipt, Wrench, type LucideIcon } from 'lucide-react'
import { cn } from '#/lib/cn'
import { Badge, Karte, KartenKopf } from '#/components/ui/bausteine'
import { knopfKlassen } from '#/components/ui/knopf'
import { UmsatzDiagramm } from '#/features/dashboard/umsatz-diagramm'
import { daten, supabase } from '#/lib/supabase'
import { GEWERKE, nurBuero, testtageUebrig, useKontext } from '#/lib/kontext'
import { datum, relativ, uhrzeit } from '#/lib/format'
import { euro } from '#/lib/geld'
import { TERMIN_ARTEN } from '#/lib/status'

interface Kennzahlen {
  forderungen_offen_cents: number
  forderungen_ueberfaellig_cents: number
  rechnungen_ueberfaellig: number
  umsatz_monat_cents: number
  umsatz_vormonat_cents: number
  angebote_offen: number
  angebote_offen_cents: number
  anfragen_offen: number
  anfragen_neu: number
  auftraege_aktiv: number
  aufgaben_faellig: number
  wartungen_faellig: number
}

const dashboardAbfrage = queryOptions({
  queryKey: ['dashboard'],
  queryFn: async () => {
    const heute = new Date()
    const tag = heute.toISOString().slice(0, 10)
    const [kennzahlen, verlauf, termine, ueberfaellig, aufgaben, kunden, angebote] = await Promise.all([
      supabase.rpc('dashboard_kennzahlen'),
      supabase.rpc('umsatz_verlauf', { p_monate: 6 }),
      supabase
        .from('termine')
        .select('id, art, titel, beginn, ende, ganztaegig, ort, auftrag_id, termin_mitarbeiter(mitarbeiter(vorname, farbe))')
        .lte('beginn', endOfDay(heute).toISOString())
        .gte('ende', startOfDay(heute).toISOString())
        .order('beginn'),
      supabase
        .from('rechnungen')
        .select('id, nummer, faellig_am, forderung_cents, bezahlt_cents, mahnstufe, kunden(anzeigename)')
        .in('status', ['offen', 'teilbezahlt'])
        .lt('faellig_am', tag)
        .order('faellig_am')
        .limit(5),
      supabase.from('aufgaben').select('id, titel, faellig_am, angebot_id, kunden(anzeigename)').is('erledigt_am', null).lte('faellig_am', tag).order('faellig_am').limit(5),
      supabase.from('kunden').select('id', { count: 'exact', head: true }),
      supabase.from('angebote').select('id', { count: 'exact', head: true }),
    ])
    return {
      kennzahlen: daten(kennzahlen) as unknown as Kennzahlen,
      verlauf: daten(verlauf),
      termine: daten(termine),
      ueberfaellig: daten(ueberfaellig),
      aufgaben: daten(aufgaben),
      anzahlKunden: kunden.count ?? 0,
      anzahlAngebote: angebote.count ?? 0,
    }
  },
  staleTime: 15_000,
})

export const Route = createFileRoute('/_app/dashboard')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardAbfrage),
  component: Dashboard,
})

function gruss(): string {
  const stunde = new Date().getHours()
  return stunde < 11 ? 'Guten Morgen' : stunde < 18 ? 'Hallo' : 'Guten Abend'
}

function Dashboard() {
  const { mitarbeiter, betrieb, abo } = useKontext()
  const { data } = useQuery(dashboardAbfrage)
  if (!data) return null
  const k = data.kennzahlen
  const gewerk = GEWERKE[betrieb.gewerke[0] ?? 'maler']
  const stammdatenFehlen = !betrieb.strasse || !betrieb.plz || !betrieb.ort || (!betrieb.steuernummer && !betrieb.ust_id)
  const einstieg = data.anzahlKunden === 0 || data.anzahlAngebote === 0 || stammdatenFehlen
  const delta = k.umsatz_vormonat_cents > 0 ? Math.round(((k.umsatz_monat_cents - k.umsatz_vormonat_cents) / k.umsatz_vormonat_cents) * 100) : null
  const testtage = testtageUebrig(abo)

  return (
    <div className="flex flex-col gap-5">
      <section className="overflow-hidden rounded-karte bg-graphit text-white shadow-karte">
        <div className="flex flex-wrap items-end justify-between gap-5 p-6 sm:p-8">
          <div>
            <p className="eyebrow !text-mass">{format(new Date(), "EEEE, d. MMMM yyyy", { locale: de })}</p>
            <h1 className="mt-2 text-[34px] leading-none sm:text-[40px]">
              {gruss()}, {mitarbeiter.vorname}.
            </h1>
            <p className="mt-2 text-white/65">
              {data.termine.length === 0
                ? 'Heute steht nichts auf der Plantafel.'
                : `Heute ${data.termine.length === 1 ? 'steht ein Termin' : `stehen ${data.termine.length} Termine`} auf der Plantafel.`}{' '}
              {gewerk.spruch}
            </p>
          </div>
          {abo.schreibbar && (
            <div className="flex flex-wrap gap-2">
              <Link to="/pipeline" className={knopfKlassen('primaer')}>
                <Plus className="h-4 w-4" />
                Anfrage
              </Link>
              <Link to="/angebote" className={cn(knopfKlassen('sekundaer'), 'border-white/20 bg-white/10 text-white hover:bg-white/20')}>
                <FileText className="h-4 w-4" />
                Angebot
              </Link>
            </div>
          )}
        </div>
        <div className="masskante" aria-hidden />
      </section>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kachel
          zu={{ to: '/rechnungen' }}
          label="Offene Forderungen"
          wert={euro(k.forderungen_offen_cents)}
          zusatz={
            k.forderungen_ueberfaellig_cents > 0 ? (
              <span className="font-semibold text-fehler">{euro(k.forderungen_ueberfaellig_cents)} überfällig</span>
            ) : (
              'nichts überfällig'
            )
          }
        />
        <Kachel
          zu={{ to: '/rechnungen' }}
          label={`Umsatz ${format(new Date(), 'MMMM', { locale: de })}`}
          wert={euro(k.umsatz_monat_cents)}
          zusatz={delta === null ? 'netto, festgeschrieben' : `${delta >= 0 ? '+' : ''}${delta} % zum Vormonat`}
        />
        <Kachel zu={{ to: '/angebote' }} label="Angebote beim Kunden" wert={String(k.angebote_offen)} zusatz={k.angebote_offen > 0 ? `${euro(k.angebote_offen_cents)} netto` : 'keins offen'} />
        <Kachel zu={{ to: '/auftraege' }} label="Aufträge in Arbeit" wert={String(k.auftraege_aktiv)} zusatz={`${k.anfragen_offen} ${k.anfragen_offen === 1 ? 'Anfrage' : 'Anfragen'} in der Pipeline`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          {einstieg && (
            <Karte>
              <KartenKopf titel="In drei Schritten startklar" />
              <ul className="divide-y divide-linie">
                <Schritt erledigt={!stammdatenFehlen} zu={{ to: '/einstellungen' }} titel="Stammdaten ergänzen" text="Anschrift, Steuernummer und Bankverbindung. Ohne sie lässt sich keine Rechnung festschreiben." nurAdmin={mitarbeiter.rolle !== 'admin'} />
                <Schritt erledigt={data.anzahlKunden > 0} zu={{ to: '/kunden' }} titel="Ersten Kunden anlegen" text="Anfragen, Angebote und Rechnungen hängen am Kunden." />
                <Schritt erledigt={data.anzahlAngebote > 0} zu={{ to: '/angebote' }} titel="Erstes Angebot schreiben" text="Der Kunde nimmt es online mit Unterschrift an, daraus wird der Auftrag." />
              </ul>
            </Karte>
          )}

          <Karte>
            <KartenKopf titel="Umsatz netto, letzte sechs Monate" />
            <div className="p-5">
              <UmsatzDiagramm daten={data.verlauf} />
            </div>
          </Karte>

          <Karte>
            <KartenKopf
              titel="Heute auf der Plantafel"
              aktion={
                <Link to="/planung" className="inline-flex items-center gap-1 text-sm font-semibold text-grau hover:text-graphit">
                  Plantafel
                  <ArrowRight className="h-4 w-4" />
                </Link>
              }
            />
            {data.termine.length === 0 ? (
              <p className="px-5 py-6 text-grau">Kein Termin für heute.</p>
            ) : (
              <ul className="divide-y divide-linie">
                {data.termine.map((t) => (
                  <li key={t.id} className="flex items-center gap-4 px-5 py-3">
                    <span className="zahl w-24 shrink-0 text-sm text-grau">{t.ganztaegig ? 'ganztägig' : `${uhrzeit(t.beginn)}–${uhrzeit(t.ende)}`}</span>
                    <span className="min-w-0 flex-1">
                      {t.auftrag_id ? (
                        <Link to="/auftraege/$auftragId" params={{ auftragId: t.auftrag_id }} className="block truncate font-semibold hover:text-signal-hover">
                          {t.titel}
                        </Link>
                      ) : (
                        <span className="block truncate font-semibold">{t.titel}</span>
                      )}
                      <span className="block truncate text-sm text-grau">{[TERMIN_ARTEN[t.art], t.ort].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex shrink-0 -space-x-1.5">
                      {t.termin_mitarbeiter.map((tm, i) => (
                        <span
                          key={i}
                          title={tm.mitarbeiter?.vorname}
                          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white"
                          style={{ backgroundColor: tm.mitarbeiter?.farbe ?? '#5F656D' }}
                        >
                          {tm.mitarbeiter?.vorname?.[0]}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Karte>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Karte>
            <KartenKopf titel="Das braucht dich" />
            <ul className="divide-y divide-linie">
              <Hinweis icon={Filter} anzahl={k.anfragen_neu} zu={{ to: '/pipeline' }} text={k.anfragen_neu === 1 ? 'neue Anfrage' : 'neue Anfragen'} />
              <Hinweis icon={ListChecks} anzahl={k.aufgaben_faellig} zu={{ to: '/aufgaben' }} text={k.aufgaben_faellig === 1 ? 'Aufgabe fällig' : 'Aufgaben fällig'} />
              <Hinweis icon={Receipt} anzahl={k.rechnungen_ueberfaellig} zu={{ to: '/rechnungen' }} text={k.rechnungen_ueberfaellig === 1 ? 'Rechnung überfällig' : 'Rechnungen überfällig'} dringend />
              <Hinweis icon={Wrench} anzahl={k.wartungen_faellig} zu={{ to: '/wartung' }} text={k.wartungen_faellig === 1 ? 'Wartung in den nächsten 30 Tagen' : 'Wartungen in den nächsten 30 Tagen'} />
              <Hinweis icon={CalendarRange} anzahl={abo.status === 'test' && testtage <= 7 ? testtage : 0} zu={{ to: '/einstellungen', search: { reiter: 'abo' } }} text={testtage === 1 ? 'Tag Testzeit übrig' : 'Tage Testzeit übrig'} />
            </ul>
            {k.anfragen_neu + k.aufgaben_faellig + k.rechnungen_ueberfaellig + k.wartungen_faellig === 0 && !(abo.status === 'test' && testtage <= 7) && (
              <p className="flex items-center gap-2 px-5 py-6 text-grau">
                <CheckCircle2 className="h-5 w-5 text-erfolg" strokeWidth={1.7} />
                Alles erledigt. Feierabend.
              </p>
            )}
          </Karte>

          {data.ueberfaellig.length > 0 && (
            <Karte>
              <KartenKopf titel="Überfällige Rechnungen" />
              <ul className="divide-y divide-linie">
                {data.ueberfaellig.map((r) => (
                  <li key={r.id}>
                    <Link to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{r.kunden?.anzeigename}</span>
                        <span className="block truncate text-sm text-grau">
                          <span className="zahl">{r.nummer}</span> · {relativ(r.faellig_am)}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="zahl font-medium text-fehler">{euro((r.forderung_cents ?? 0) - r.bezahlt_cents)}</span>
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
            </Karte>
          )}

          {data.aufgaben.length > 0 && (
            <Karte>
              <KartenKopf titel="Nachfassen" />
              <ul className="divide-y divide-linie">
                {data.aufgaben.map((a) => (
                  <li key={a.id}>
                    <Link
                      {...(a.angebot_id ? { to: '/angebote/$angebotId', params: { angebotId: a.angebot_id } } : { to: '/aufgaben' })}
                      className="block px-5 py-3 hover:bg-beton/60"
                    >
                      <span className="block truncate font-semibold">{a.titel}</span>
                      <span className="block truncate text-sm text-grau">
                        {[a.kunden?.anzeigename, `fällig ${datum(a.faellig_am)}`].filter(Boolean).join(' · ')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Karte>
          )}
        </div>
      </div>
    </div>
  )
}

function Kachel({ zu, label, wert, zusatz }: { zu: LinkProps; label: string; wert: string; zusatz: ReactNode }) {
  return (
    <Link {...zu} className="rounded-kachel border border-linie bg-white p-4 shadow-karte transition-shadow hover:shadow-karte-hover sm:p-5">
      <div className="eyebrow">{label}</div>
      <div className="zahl mt-1.5 truncate text-[22px] font-medium leading-tight sm:text-[26px]">{wert}</div>
      <div className="mt-1 truncate text-sm text-grau">{zusatz}</div>
    </Link>
  )
}

function Hinweis({ icon: Icon, anzahl, zu, text, dringend }: { icon: LucideIcon; anzahl: number; zu: LinkProps; text: string; dringend?: boolean }) {
  if (anzahl <= 0) return null
  return (
    <li>
      <Link {...zu} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', dringend ? 'bg-fehler-tint' : 'bg-signal-tint')}>
          <Icon className={cn('h-4 w-4', dringend ? 'text-fehler' : 'text-signal')} strokeWidth={1.7} />
        </span>
        <span className="flex-1">
          <span className="zahl font-medium">{anzahl}</span> {text}
        </span>
        <ArrowRight className="h-4 w-4 text-grau" />
      </Link>
    </li>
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
