import { useMemo } from 'react'
import { belegSummen } from '#/lib/geld'
import { datum, isoDatum } from '#/lib/format'
import { RECHNUNG_TYPEN } from '#/lib/status'
import { BelegBlatt, formatIban, type BelegEmpfaenger, type BelegPartei, type SummenZeile } from '#/features/belege/beleg-blatt'
import { lohnanteil, type BelegPosition } from '#/features/belege/typen'
import { euro } from '#/lib/geld'
import { giroCodeMatrix } from './girocode'
import { GUTSCHRIFT_HINWEIS, blattBeschriftung, einbehaltVorschau, skontoSatz, summenZeilen } from './rechenlogik'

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
  // Neu, alle optional: ältere Daten und das Kundenportal kennen sie nicht immer.
  skonto_prozent?: number | null
  skonto_bis?: string | null
  einbehalt_prozent?: number | null
  einbehalt_cents?: number | null
  einbehalt_faellig_am?: string | null
  lohnanteil_zeigen?: boolean | null
  bezug?: { nummer: string | null; datum: string } | null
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
  const entwurf = rechnung.status === 'entwurf'
  const gutschrift = rechnung.typ === 'gutschrift'
  const storno = rechnung.typ === 'storno'
  // Im Entwurf rechnet die Datenbank den Einbehalt erst beim Festschreiben; die Vorschau zeigt ihn schon.
  const einbehalt = rechnung.einbehalt_cents || (entwurf && !gutschrift ? einbehaltVorschau(summen.brutto, abschlaege, rechnung.einbehalt_prozent ?? 0) : 0)
  const forderung = entwurf ? summen.brutto - abschlaege - einbehalt : (rechnung.forderung_cents ?? summen.brutto - abschlaege - einbehalt)
  const offen = forderung - rechnung.bezahlt_cents
  const lohn = lohnanteil(positionen)
  const beschriftung = blattBeschriftung(rechnung.typ)
  // Ohne die Angabe (ältere Rechnungen) gilt wie bisher: nur bei Privatkunden.
  const lohnZeigen = rechnung.lohnanteil_zeigen ?? empfaengerArt === 'privat'
  const heute = isoDatum()

  const zeilen: SummenZeile[] = summenZeilen({
    typ: rechnung.typ,
    netto: summen.netto,
    brutto: summen.brutto,
    jeSatz: summen.jeSatz,
    abschlaege_netto_cents: rechnung.abschlaege_netto_cents,
    abschlaege_ust_cents: rechnung.abschlaege_ust_cents,
    einbehalt_cents: einbehalt,
    einbehalt_faellig_am: rechnung.einbehalt_faellig_am,
    einbehalt_prozent: rechnung.einbehalt_prozent,
    forderung,
    bezahlt_cents: rechnung.bezahlt_cents,
  })

  const leistung =
    rechnung.leistung_von && rechnung.leistung_bis && rechnung.leistung_von !== rechnung.leistung_bis
      ? { label: 'Leistungszeitraum', wert: `${datum(rechnung.leistung_von)} – ${datum(rechnung.leistung_bis)}` }
      : rechnung.leistung_bis || rechnung.leistung_von
        ? { label: 'Leistungsdatum', wert: datum(rechnung.leistung_bis ?? rechnung.leistung_von) }
        : null

  const zuZahlen = !storno && !gutschrift && !entwurf && offen > 0
  const skonto = zuZahlen ? skontoSatz({ skonto_prozent: rechnung.skonto_prozent, skonto_bis: rechnung.skonto_bis, forderung, offen, heute }) : null

  return (
    <BelegBlatt
      absender={absender}
      empfaenger={empfaenger}
      titel={rechnung.titel || RECHNUNG_TYPEN[rechnung.typ]}
      entwurf={entwurf}
      angaben={[
        { label: beschriftung.nummer, wert: rechnung.nummer ?? 'wird beim Festschreiben vergeben' },
        { label: beschriftung.datum, wert: datum(rechnung.datum) },
        ...(rechnung.bezug?.nummer ? [{ label: 'Zu Rechnung Nr.', wert: `${rechnung.bezug.nummer} vom ${datum(rechnung.bezug.datum)}` }] : []),
        ...(leistung && !gutschrift ? [leistung] : []),
        ...(rechnung.faellig_am && !storno && !gutschrift ? [{ label: 'Fällig am', wert: datum(rechnung.faellig_am) }] : []),
      ]}
      vortext={rechnung.vortext}
      positionen={positionen}
      summen={zeilen}
      nachtext={rechnung.nachtext}
      fuss={
        <>
          <div className="flex flex-col gap-1 text-[13px] text-grau">
            {!leistung && !storno && !gutschrift && <p>Das Leistungsdatum entspricht dem Rechnungsdatum.</p>}
            {absender.kleinunternehmer && <p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>}
            {rechnung.reverse_charge && <p>Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).</p>}
            {lohnZeigen && !storno && !gutschrift && lohn > 0 && (
              <p>
                Im Rechnungsbetrag sind Lohnkosten von {euro(lohn)} netto enthalten (Handwerkerleistung im Sinne des § 35a EStG). Als Privatperson sind Sie verpflichtet, diese
                Rechnung zwei Jahre aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).
              </p>
            )}
          </div>
          {gutschrift && !entwurf && <p className="text-[13px]">{GUTSCHRIFT_HINWEIS}</p>}
          {zuZahlen && (
            <div className="zusammenhalten flex flex-col gap-4 rounded-kachel border border-linie p-4 sm:flex-row sm:items-center sm:gap-5 print:flex-row print:items-center">
              {absender.iban && absender.name && (
                <GiroCode empfaenger={absender.name} iban={absender.iban} bic={absender.bic} betragCents={offen} verwendungszweck={rechnung.nummer ?? ''} />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Bitte überweisen Sie {euro(offen)}
                  {rechnung.faellig_am ? ` bis zum ${datum(rechnung.faellig_am)}` : ''}
                  {skonto ? '.' : ' ohne Abzug.'}
                </p>
                {skonto && <p className="mt-1 font-semibold">{skonto}</p>}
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
