import { useMemo } from 'react'
import { belegSummen } from '#/lib/geld'
import { datum } from '#/lib/format'
import { RECHNUNG_TYPEN } from '#/lib/status'
import { BelegBlatt, formatIban, type BelegEmpfaenger, type BelegPartei, type SummenZeile } from '#/features/belege/beleg-blatt'
import { lohnanteil, type BelegPosition } from '#/features/belege/typen'
import { euro } from '#/lib/geld'
import { giroCodeMatrix } from './girocode'

interface RechnungBlattDaten {
  nummer: string | null
  typ: 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | 'storno'
  status: string
  titel: string
  datum: string
  leistung_von: string | null
  leistung_bis: string | null
  faellig_am: string | null
  vortext: string | null
  nachtext: string | null
  reverse_charge: boolean
  abschlaege_netto_cents: number
  abschlaege_ust_cents: number
  forderung_cents: number | null
  bezahlt_cents: number
}

type Position = Omit<BelegPosition, 'id' | 'sortierung' | 'katalog_id'> & { id?: string }

export function GiroCode({ empfaenger, iban, bic, betragCents, verwendungszweck }: { empfaenger: string; iban: string; bic?: string | null; betragCents: number; verwendungszweck: string }) {
  const matrix = useMemo(() => giroCodeMatrix({ empfaenger, iban, bic, betragCents, verwendungszweck }), [empfaenger, iban, bic, betragCents, verwendungszweck])
  if (!matrix) return null
  const n = matrix.length
  const pfad = matrix.flatMap((zeile, y) => zeile.map((dunkel, x) => (dunkel ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} className="h-28 w-28 shrink-0" role="img" aria-label="GiroCode für die Überweisung" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" />
      <path d={pfad} fill="#1B1D21" />
    </svg>
  )
}

/** Rechnung als Papier: Detailseite, Druck und Kundenportal zeigen dasselbe. */
export function RechnungBlatt({
  rechnung,
  absender,
  empfaenger,
  empfaengerArt,
  positionen,
}: {
  rechnung: RechnungBlattDaten
  absender: BelegPartei
  empfaenger: BelegEmpfaenger
  empfaengerArt?: string | null
  positionen: readonly Position[]
}) {
  const summen = belegSummen(positionen)
  const abschlaege = rechnung.abschlaege_netto_cents + rechnung.abschlaege_ust_cents
  const forderung = rechnung.forderung_cents ?? summen.brutto - abschlaege
  const offen = forderung - rechnung.bezahlt_cents
  const storno = rechnung.typ === 'storno'
  const lohn = lohnanteil(positionen)
  const entwurf = rechnung.status === 'entwurf'

  const zeilen: SummenZeile[] = [
    { label: 'Summe netto', cents: summen.netto },
    ...summen.jeSatz.filter((s) => s.satz > 0).map((s) => ({ label: `zzgl. ${s.satz} % Umsatzsteuer`, cents: s.ust, gedaempft: true })),
    { label: storno ? 'Stornobetrag' : abschlaege !== 0 ? 'Gesamtleistung brutto' : 'Rechnungsbetrag', cents: summen.brutto, stark: abschlaege === 0 },
  ]
  if (abschlaege !== 0) {
    zeilen.push(
      { label: 'abzüglich Abschlagsrechnungen netto', cents: -rechnung.abschlaege_netto_cents, gedaempft: true },
      { label: 'abzüglich darin enthaltene Umsatzsteuer', cents: -rechnung.abschlaege_ust_cents, gedaempft: true },
      { label: storno ? 'Stornobetrag' : 'Noch zu zahlen', cents: forderung, stark: true },
    )
  }
  if (!storno && rechnung.bezahlt_cents > 0) {
    zeilen.push({ label: 'bereits gezahlt', cents: -rechnung.bezahlt_cents, gedaempft: true }, { label: 'Offener Betrag', cents: Math.max(offen, 0), stark: true })
  }

  const leistung =
    rechnung.leistung_von && rechnung.leistung_bis && rechnung.leistung_von !== rechnung.leistung_bis
      ? { label: 'Leistungszeitraum', wert: `${datum(rechnung.leistung_von)} – ${datum(rechnung.leistung_bis)}` }
      : rechnung.leistung_bis || rechnung.leistung_von
        ? { label: 'Leistungsdatum', wert: datum(rechnung.leistung_bis ?? rechnung.leistung_von) }
        : null

  const zuZahlen = !storno && !entwurf && offen > 0

  return (
    <BelegBlatt
      absender={absender}
      empfaenger={empfaenger}
      titel={rechnung.titel || RECHNUNG_TYPEN[rechnung.typ]}
      entwurf={entwurf}
      angaben={[
        { label: 'Rechnung Nr.', wert: rechnung.nummer ?? 'wird beim Festschreiben vergeben' },
        { label: 'Rechnungsdatum', wert: datum(rechnung.datum) },
        ...(leistung ? [leistung] : []),
        ...(rechnung.faellig_am && !storno ? [{ label: 'Fällig am', wert: datum(rechnung.faellig_am) }] : []),
      ]}
      vortext={rechnung.vortext}
      positionen={positionen}
      summen={zeilen}
      nachtext={rechnung.nachtext}
      fuss={
        <>
          <div className="flex flex-col gap-1 text-[13px] text-grau">
            {!leistung && !storno && <p>Das Leistungsdatum entspricht dem Rechnungsdatum.</p>}
            {absender.kleinunternehmer && <p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>}
            {rechnung.reverse_charge && <p>Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).</p>}
            {empfaengerArt === 'privat' && !storno && lohn > 0 && (
              <p>
                Im Rechnungsbetrag sind Lohnkosten von {euro(lohn)} netto enthalten (Handwerkerleistung im Sinne des § 35a EStG). Als Privatperson sind Sie verpflichtet, diese
                Rechnung zwei Jahre aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).
              </p>
            )}
          </div>
          {zuZahlen && (
            <div className="zusammenhalten flex flex-col gap-4 rounded-kachel border border-linie p-4 sm:flex-row sm:items-center sm:gap-5 print:flex-row print:items-center">
              {absender.iban && absender.name && (
                <GiroCode empfaenger={absender.name} iban={absender.iban} bic={absender.bic} betragCents={offen} verwendungszweck={rechnung.nummer ?? ''} />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Bitte überweisen Sie {euro(offen)}
                  {rechnung.faellig_am ? ` bis zum ${datum(rechnung.faellig_am)}` : ''} ohne Abzug.
                </p>
                <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 break-words text-[13px]">
                  <dt className="text-grau">Empfänger</dt>
                  <dd>{absender.name}</dd>
                  {absender.iban && (
                    <>
                      <dt className="text-grau">IBAN</dt>
                      <dd className="zahl">{formatIban(absender.iban)}</dd>
                    </>
                  )}
                  {absender.bic && (
                    <>
                      <dt className="text-grau">BIC</dt>
                      <dd className="zahl">{absender.bic}</dd>
                    </>
                  )}
                  <dt className="text-grau">Verwendungszweck</dt>
                  <dd className="zahl">{rechnung.nummer}</dd>
                </dl>
                {absender.iban && <p className="mt-2 text-[12px] text-grau">Mit der Banking-App scannen: Der Code füllt die Überweisung aus.</p>}
              </div>
            </div>
          )}
        </>
      }
    />
  )
}
