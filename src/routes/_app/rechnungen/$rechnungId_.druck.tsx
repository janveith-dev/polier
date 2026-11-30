import { createFileRoute } from '@tanstack/react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Laden, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { formatIban } from '#/features/belege/beleg-blatt'
import { GiroCode, RechnungBlatt } from '#/features/rechnungen/rechnung-blatt'
import { absenderVon, empfaengerVon, mahnungenAbfrage, rechnungAbfrage, rechnungPositionenAbfrage } from '#/features/rechnungen/abfragen'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { MAHNSTUFEN } from '#/lib/status'

export const Route = createFileRoute('/_app/rechnungen/$rechnungId_/druck')({
  validateSearch: (s: Record<string, unknown>): { mahnung?: number } => {
    const stufe = Number(s.mahnung)
    return { mahnung: stufe === 1 || stufe === 2 || stufe === 3 ? stufe : undefined }
  },
  beforeLoad: nurBuero,
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(rechnungAbfrage(params.rechnungId)),
      context.queryClient.ensureQueryData(rechnungPositionenAbfrage(params.rechnungId)),
    ]),
  component: RechnungDruck,
})

function RechnungDruck() {
  const { rechnungId } = Route.useParams()
  const { mahnung: stufe } = Route.useSearch()
  const { betrieb } = useKontext()
  const { data: rechnung } = useSuspenseQuery(rechnungAbfrage(rechnungId))
  const { data: positionen } = useSuspenseQuery(rechnungPositionenAbfrage(rechnungId))
  const { data: mahnungen, isPending } = useQuery({ ...mahnungenAbfrage(rechnungId), enabled: stufe !== undefined })
  const absender = absenderVon(rechnung, betrieb)
  const e = empfaengerVon(rechnung, rechnung.kunden)
  const empfaenger = {
    name: e.name,
    zusatz: e.firma && (e.vorname || e.nachname) ? [e.anrede, e.vorname, e.nachname].filter(Boolean).join(' ') : null,
    strasse: e.strasse,
    plz: e.plz,
    ort: e.ort,
  }
  const mahnung = stufe ? mahnungen?.find((m) => m.stufe === stufe) : undefined

  return (
    <>
      <div className="nicht-drucken">
        <Seitenkopf
          titel={stufe ? MAHNSTUFEN[stufe] : 'Druckansicht'}
          zurueck={{ to: '/rechnungen/$rechnungId', params: { rechnungId } }}
          untertitel="Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen."
          aktionen={
            <Knopf onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Drucken oder als PDF speichern
            </Knopf>
          }
        />
      </div>
      {stufe ? (
        isPending ? (
          <Laden />
        ) : mahnung ? (
          <article className="beleg-blatt mx-auto w-full max-w-[210mm] rounded-karte border border-linie bg-white p-6 text-[14px] leading-snug shadow-karte sm:p-10">
            <header className="flex flex-wrap items-start justify-between gap-6">
              <p className="font-display text-[26px] font-semibold leading-none">{absender.name}</p>
              <address className="text-right text-[13px] not-italic text-grau">
                <div>{absender.strasse}</div>
                <div>
                  {absender.plz} {absender.ort}
                </div>
                {absender.telefon && <div className="zahl">{absender.telefon}</div>}
                {absender.email && <div>{absender.email}</div>}
              </address>
            </header>
            <div className="mt-10 grid gap-8 sm:grid-cols-[1fr_auto]">
              <address className="not-italic">
                <p className="mb-2 border-b border-linie pb-1 text-[10.5px] text-grau">
                  {[absender.name, absender.strasse, [absender.plz, absender.ort].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}
                </p>
                <p className="font-semibold">{empfaenger.name}</p>
                {empfaenger.zusatz && <p>{empfaenger.zusatz}</p>}
                <p>{empfaenger.strasse}</p>
                <p>
                  {empfaenger.plz} {empfaenger.ort}
                </p>
              </address>
              <p className="zahl text-[13px] text-grau">{datum(mahnung.datum)}</p>
            </div>
            <h1 className="mt-10 text-[24px]">
              {MAHNSTUFEN[mahnung.stufe]} zur Rechnung {rechnung.nummer}
            </h1>
            <p className="mt-5">Guten Tag{e.nachname ? ` ${[e.anrede, e.nachname].filter(Boolean).join(' ')}` : ''},</p>
            <p className="mt-3 whitespace-pre-wrap">{mahnung.text}</p>
            <table className="mt-6 w-full border-collapse">
              <tbody>
                <tr className="border-b border-linie">
                  <td className="py-2">
                    Rechnung {rechnung.nummer} vom {datum(rechnung.datum)}, fällig am {datum(rechnung.faellig_am)}
                  </td>
                  <td className="zahl py-2 text-right">{euro(mahnung.offen_cents)}</td>
                </tr>
                {mahnung.gebuehr_cents > 0 && (
                  <tr className="border-b border-linie">
                    <td className="py-2">Mahngebühr</td>
                    <td className="zahl py-2 text-right">{euro(mahnung.gebuehr_cents)}</td>
                  </tr>
                )}
                <tr className="border-t-2 border-graphit font-semibold">
                  <td className="py-2">Zu zahlen bis {datum(mahnung.frist)}</td>
                  <td className="zahl py-2 text-right text-[16px]">{euro(mahnung.offen_cents + mahnung.gebuehr_cents)}</td>
                </tr>
              </tbody>
            </table>
            <div className="zusammenhalten mt-6 flex flex-wrap items-center gap-5 rounded-kachel border border-linie p-4">
              {absender.iban && absender.name && (
                <GiroCode
                  empfaenger={absender.name}
                  iban={absender.iban}
                  bic={absender.bic}
                  betragCents={mahnung.offen_cents + mahnung.gebuehr_cents}
                  verwendungszweck={rechnung.nummer ?? ''}
                />
              )}
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[13px]">
                <dt className="text-grau">Empfänger</dt>
                <dd>{absender.name}</dd>
                <dt className="text-grau">IBAN</dt>
                <dd className="zahl">{formatIban(absender.iban)}</dd>
                <dt className="text-grau">Verwendungszweck</dt>
                <dd className="zahl">{rechnung.nummer}</dd>
              </dl>
            </div>
            <p className="mt-8">Freundliche Grüße</p>
            <p className="mt-1 font-semibold">{absender.inhaber ?? absender.name}</p>
          </article>
        ) : (
          <p className="text-grau">Diese Mahnstufe gibt es zu dieser Rechnung nicht.</p>
        )
      ) : (
        <RechnungBlatt rechnung={rechnung} absender={absender} empfaenger={empfaenger} empfaengerArt={e.art} positionen={positionen} />
      )}
    </>
  )
}
