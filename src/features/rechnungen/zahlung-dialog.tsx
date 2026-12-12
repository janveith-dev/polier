import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Auswahl, BetragEingabe, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { daten, supabase } from '#/lib/supabase'
import { datum, isoDatum } from '#/lib/format'
import { euro, menge } from '#/lib/geld'
import { ZAHLARTEN, einbehaltOffen, forderungOffen, guthaben, skontoAbgelaufen, skontoVorschlag } from './rechenlogik'

interface ZahlungsRechnung {
  id: string
  typ: 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | 'storno'
  forderung_cents: number | null
  bezahlt_cents: number
  skonto_prozent: number | null
  skonto_bis: string | null
  einbehalt_cents: number
  einbehalt_bezahlt_cents: number
  einbehalt_faellig_am: string | null
}

type Art = 'ueberweisung' | 'bar' | 'karte' | 'lastschrift' | 'online' | 'sonstiges' | 'skonto' | 'einbehalt'
const NORMAL: Art[] = ['ueberweisung', 'bar', 'karte', 'lastschrift', 'online', 'sonstiges']

/**
 * Zahlung buchen. Bei einer Gutschrift ist es eine Auszahlung: Der Betrag steht
 * positiv im Feld und geht negativ in die Datenbank.
 */
export function ZahlungDialog({
  rechnung,
  skontoGebucht,
  offen,
  onZu,
  onGebucht,
}: {
  rechnung: ZahlungsRechnung
  /** Summe der bisher als Skonto gebuchten Beträge */
  skontoGebucht: number
  offen: boolean
  onZu: () => void
  onGebucht: () => void
}) {
  const auszahlung = rechnung.typ === 'gutschrift'
  const forderung = rechnung.forderung_cents ?? 0
  const rest = forderungOffen(rechnung)
  const einbehalt = einbehaltOffen(rechnung)
  const skontoMoeglich = !auszahlung && (rechnung.skonto_prozent ?? 0) > 0 && rest > 0

  const arten: Art[] = auszahlung ? NORMAL : [...(rest > 0 ? NORMAL : []), ...(skontoMoeglich ? (['skonto'] as Art[]) : []), ...(einbehalt > 0 ? (['einbehalt'] as Art[]) : [])]
  const vorschlagFuer = (art: Art): number | null => {
    if (auszahlung) return guthaben(rechnung) || null
    if (art === 'skonto') return skontoVorschlag({ forderung_cents: forderung, offen_cents: rest, skonto_prozent: rechnung.skonto_prozent ?? 0, skonto_gebucht_cents: skontoGebucht }) || null
    if (art === 'einbehalt') return einbehalt || null
    return rest || null
  }

  const [art, setArt] = useState<Art>(arten[0] ?? 'ueberweisung')
  const [betrag, setBetrag] = useState<number | null>(vorschlagFuer(arten[0] ?? 'ueberweisung'))
  const [tag, setTag] = useState(isoDatum())
  const [notiz, setNotiz] = useState('')

  const buchen = useMutation({
    mutationFn: async () => {
      if (!betrag || betrag <= 0) throw new Error('Gib einen Betrag an.')
      daten(
        await supabase
          .from('zahlungen')
          .insert({ rechnung_id: rechnung.id, betrag_cents: auszahlung ? -betrag : betrag, datum: tag, art, notiz: notiz.trim() || null })
          .select('id'),
      )
    },
    onSuccess: () => {
      toast.success(auszahlung ? 'Auszahlung gebucht' : art === 'skonto' ? 'Skontoabzug gebucht' : art === 'einbehalt' ? 'Einbehalt gebucht' : 'Zahlung gebucht')
      onGebucht()
    },
    onError: (e) => toast.error(e.message),
  })

  const beschreibung = auszahlung
    ? `Offenes Guthaben: ${euro(guthaben(rechnung))}`
    : art === 'einbehalt'
      ? `Offener Einbehalt: ${euro(einbehalt)}${rechnung.einbehalt_faellig_am ? `, fällig am ${datum(rechnung.einbehalt_faellig_am)}` : ''}`
      : `Offen: ${euro(rest)}`

  const abgelaufen = art === 'skonto' && skontoAbgelaufen(rechnung.skonto_bis, tag)

  return (
    <Dialog offen={offen} onOffen={(o) => !o && onZu()} titel={auszahlung ? 'Auszahlung buchen' : 'Zahlung buchen'} beschreibung={beschreibung} breite="schmal">
      <form
        className="grid grid-cols-2 gap-x-4 gap-y-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          buchen.mutate()
        }}
      >
        <Feld label="Art" className="col-span-2">
          {(id) => (
            <Auswahl
              id={id}
              value={art}
              onChange={(e) => {
                const neu = e.target.value as Art
                setArt(neu)
                setBetrag(vorschlagFuer(neu))
              }}
            >
              {arten.map((a) => (
                <option key={a} value={a}>
                  {a === 'skonto' ? `Skontoabzug (${menge(rechnung.skonto_prozent)} %)` : a === 'einbehalt' ? 'Auszahlung des Einbehalts' : ZAHLARTEN[a]}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label={auszahlung ? 'Betrag der Auszahlung' : art === 'skonto' ? 'Abzug' : 'Betrag'} pflicht>
          {(id) => <BetragEingabe id={id} wert={betrag} onWert={setBetrag} />}
        </Feld>
        <Feld label={auszahlung ? 'Ausgezahlt am' : 'Eingang am'} pflicht>
          {(id) => <Eingabe id={id} type="date" value={tag} onChange={(e) => setTag(e.target.value)} required />}
        </Feld>
        <Feld label="Notiz" className="col-span-2">
          {(id) => <Eingabe id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} />}
        </Feld>
        {art === 'skonto' && (
          <div className="col-span-2 flex flex-col gap-2">
            <p className="text-sm text-grau">
              Der Abzug zählt als bezahlt. Höchstens {menge(rechnung.skonto_prozent)} % der Forderung, nach Abzug schon gebuchten Skontos.
              {rechnung.skonto_bis ? ` Frist: ${datum(rechnung.skonto_bis)}.` : ''}
            </p>
            {abgelaufen && (
              <Meldung variante="hinweis" className="text-sm">
                Die Skontofrist ist am {datum(rechnung.skonto_bis)} abgelaufen. Du kannst den Abzug trotzdem buchen, wenn du ihn dem Kunden zugestehst.
              </Meldung>
            )}
          </div>
        )}
        {auszahlung && <p className="col-span-2 text-sm text-grau">Die Auszahlung gleicht das Guthaben aus. Mit offenen Rechnungen verrechnest du es über die Gutschrift.</p>}
        <div className="col-span-2">
          <DialogAktionen>
            <Knopf variante="sekundaer" onClick={onZu}>
              Abbrechen
            </Knopf>
            <Knopf type="submit" laedt={buchen.isPending}>
              Buchen
            </Knopf>
          </DialogAktionen>
        </div>
      </form>
    </Dialog>
  )
}
