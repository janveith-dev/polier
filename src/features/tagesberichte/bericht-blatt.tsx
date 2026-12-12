import { Blatt, BlattAbschnitt, BlattAngaben, BlattKopf, BlattUnterschrift, type BlattAbsender } from '#/components/blatt'
import { einsatzort } from '#/features/auftraege/abfragen'
import { datum, dauer, uhrzeit } from '#/lib/format'
import { menge } from '#/lib/geld'
import { berichtStatus, type Tagesbericht } from './abfragen'
import type { BerichtInhalt } from './inhalt'

interface TagesberichtBlattProps {
  bericht: Tagesbericht
  absender: BlattAbsender
  /** Stunden und Material: der festgehaltene Stand, beim Entwurf die Vorschau */
  inhalt: BerichtInhalt
}

/** Der Tagesbericht als Papier, im Aufbau wie das Protokoll. */
export function TagesberichtBlatt({ bericht, absender, inhalt }: TagesberichtBlattProps) {
  const abgeschlossen = berichtStatus(bericht.status) === 'abgeschlossen'
  const auftrag = bericht.auftraege
  const kunde = auftrag?.kunden
  const ort = auftrag ? einsatzort(auftrag) : null
  const ortszeile = (o: { plz: string | null; ort: string | null }) => [o.plz, o.ort].filter(Boolean).join(' ')

  return (
    <Blatt entwurf={!abgeschlossen}>
      <BlattKopf absender={absender} />

      <div className="mt-8 grid gap-8 sm:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
        <div className="grid content-start gap-5 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <p className="eyebrow">Kunde</p>
            {kunde ? (
              <address className="mt-1 not-italic">
                <p className="font-semibold">{kunde.anzeigename}</p>
                {kunde.strasse && <p>{kunde.strasse}</p>}
                {ortszeile(kunde) && <p>{ortszeile(kunde)}</p>}
              </address>
            ) : (
              <p className="mt-1 text-grau">ohne Angabe</p>
            )}
          </div>
          {ort && (ort.bezeichnung || ort.text) && (
            <div>
              <p className="eyebrow">Einsatzort</p>
              <address className="mt-1 not-italic">
                {ort.bezeichnung && <p className="font-semibold">{ort.bezeichnung}</p>}
                {ort.text && <p>{ort.text}</p>}
              </address>
            </div>
          )}
        </div>
        <BlattAngaben
          angaben={[
            { label: 'Datum', wert: datum(bericht.datum), zahl: true },
            ...(auftrag ? [{ label: 'Auftrag', wert: auftrag.nummer ?? auftrag.titel, zahl: true }] : []),
            { label: 'Status', wert: abgeschlossen ? `Abgeschlossen am ${datum(bericht.abgeschlossen_am)}` : 'Entwurf' },
          ]}
        />
      </div>

      <h1 className="mt-8 text-[24px]">Tagesbericht vom {datum(bericht.datum)}</h1>
      {auftrag && <p className="mt-1 text-grau">Zum Auftrag: {auftrag.titel}</p>}

      <BlattAbschnitt titel="Ausgeführte Arbeiten">
        <p className="whitespace-pre-wrap break-words border-b border-linie py-2">{bericht.arbeiten?.trim() || '–'}</p>
      </BlattAbschnitt>

      {bericht.bemerkung?.trim() && (
        <BlattAbschnitt titel="Bemerkung">
          <p className="whitespace-pre-wrap break-words border-b border-linie py-2">{bericht.bemerkung.trim()}</p>
        </BlattAbschnitt>
      )}

      <BlattAbschnitt titel="Stunden">
        {inhalt.zeiten.length === 0 ? (
          <p className="border-b border-linie py-2">Für diesen Tag sind keine Stunden gebucht.</p>
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[480px] border-collapse print:min-w-0">
              <thead>
                <tr className="border-b border-linie text-left text-[11px] font-semibold uppercase tracking-wide text-grau">
                  <th className="py-1.5 pr-3 font-semibold">Wer</th>
                  <th className="py-1.5 pr-3 font-semibold">Zeit</th>
                  <th className="py-1.5 pr-3 text-right font-semibold">Pause</th>
                  <th className="py-1.5 pr-4 text-right font-semibold">Stunden</th>
                  <th className="py-1.5 font-semibold">Tätigkeit</th>
                </tr>
              </thead>
              <tbody>
                {inhalt.zeiten.map((z, i) => (
                  <tr key={i} className="zusammenhalten border-b border-linie align-top">
                    <td className="py-1.5 pr-3">{z.name}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-3">
                      {uhrzeit(z.beginn)}–{uhrzeit(z.ende)}
                    </td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-3 text-right">{z.pause_minuten > 0 ? `${z.pause_minuten} min` : '–'}</td>
                    <td className="zahl whitespace-nowrap py-1.5 pr-4 text-right font-medium">{dauer(z.minuten)}</td>
                    <td className="break-words py-1.5">{z.taetigkeit ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={3} className="py-2 pr-3 text-right">
                    Summe
                  </td>
                  <td className="zahl whitespace-nowrap py-2 pr-4 text-right">{dauer(inhalt.minuten)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </BlattAbschnitt>

      <BlattAbschnitt titel="Material">
        {inhalt.material.length === 0 ? (
          <p className="border-b border-linie py-2">Kein Material gebucht.</p>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {inhalt.material.map((m, i) => (
                <tr key={i} className="border-b border-linie align-top">
                  <td className="break-words py-1.5 pr-3">{m.bezeichnung}</td>
                  <td className="zahl whitespace-nowrap py-1.5 text-right">
                    {menge(m.menge)} {m.einheit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </BlattAbschnitt>

      <section className="zusammenhalten mt-8 grid grid-cols-2 gap-8 pt-2">
        <BlattUnterschrift rolle="Monteur" name={bericht.monteur_name} bild={bericht.monteur_unterschrift} />
        <BlattUnterschrift rolle="Kunde" name={bericht.kunde_name} bild={bericht.kunde_unterschrift} />
      </section>
    </Blatt>
  )
}
