import { belegSummen } from '#/lib/geld'
import { datum } from '#/lib/format'
import { BelegBlatt, nachlassSummen, type BelegEmpfaenger, type BelegPartei, type BlattPosition } from '#/features/belege/beleg-blatt'

interface AngebotBlattDaten {
  nummer: string | null
  typ: 'angebot' | 'nachtrag'
  status: string
  titel: string
  datum: string
  gueltig_bis: string | null
  vortext: string | null
  nachtext: string | null
  /** Nachlass auf den ganzen Beleg in Prozent. */
  rabatt_prozent?: number | null
  angenommen_am?: string | null
  unterschrift_name?: string | null
  unterschrift_bild?: string | null
}

/** Angebot als Papier: Detailseite, Druck und Kundenportal zeigen dasselbe. */
export function AngebotBlatt({ angebot, absender, empfaenger, positionen }: { angebot: AngebotBlattDaten; absender: BelegPartei; empfaenger: BelegEmpfaenger; positionen: readonly BlattPosition[] }) {
  const rabatt = angebot.rabatt_prozent ?? 0
  const summen = belegSummen(positionen, rabatt)
  const hatBedarf = positionen.some((p) => p.art === 'position' && p.optional && !p.alternativ)
  const hatAlternativ = positionen.some((p) => p.art === 'position' && p.optional && p.alternativ)
  return (
    <BelegBlatt
      absender={absender}
      empfaenger={empfaenger}
      titel={`${angebot.typ === 'nachtrag' ? 'Nachtragsangebot' : 'Angebot'}: ${angebot.titel}`}
      entwurf={angebot.status === 'entwurf'}
      angaben={[
        { label: angebot.typ === 'nachtrag' ? 'Nachtrag Nr.' : 'Angebot Nr.', wert: angebot.nummer },
        { label: 'Datum', wert: datum(angebot.datum) },
        ...(angebot.gueltig_bis ? [{ label: 'Gültig bis', wert: datum(angebot.gueltig_bis) }] : []),
      ]}
      vortext={angebot.vortext}
      positionen={positionen}
      summen={nachlassSummen(summen, rabatt, 'Angebotssumme')}
      nachtext={angebot.nachtext}
      fuss={
        <>
          {hatBedarf && <p className="text-[13px] text-grau">Bedarfspositionen sind in der Angebotssumme nicht enthalten und werden nur bei Ausführung berechnet.</p>}
          {hatAlternativ && (
            <p className="text-[13px] text-grau">
              Alternativpositionen sind in der Angebotssumme nicht enthalten. Sie können sie anstelle der jeweils vorangehenden Position beauftragen.
            </p>
          )}
          {absender.kleinunternehmer && <p className="text-[13px] text-grau">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>}
          {angebot.angenommen_am && (
            <div className="zusammenhalten rounded-kachel border border-erfolg/30 bg-erfolg-tint p-4">
              <p className="font-semibold text-erfolg">
                Angenommen am {datum(angebot.angenommen_am)}
                {angebot.unterschrift_name && ` von ${angebot.unterschrift_name}`}
              </p>
              {angebot.unterschrift_bild && <img src={angebot.unterschrift_bild} alt={`Unterschrift ${angebot.unterschrift_name ?? ''}`} className="mt-2 h-20 w-auto mix-blend-multiply" />}
            </div>
          )}
        </>
      }
    />
  )
}
