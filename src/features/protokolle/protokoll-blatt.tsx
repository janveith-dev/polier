import type { BelegPartei } from '#/features/belege/beleg-blatt'
import type { Datei } from '#/features/dateien/abfragen'
import { cn } from '#/lib/cn'
import { datum } from '#/lib/format'
import { protokollStatus, type ProtokollDetail } from './abfragen'
import { abschnitte, felderLesen, maengelLesen, werteLesen, wertText } from './typen'

// Das Protokoll als Papier, im Aufbau wie Angebot und Rechnung (BelegBlatt):
// Kopf mit dem Betrieb, darunter Kunde und Angaben, dann der Inhalt.

interface ProtokollBlattProps {
  protokoll: ProtokollDetail
  absender: BelegPartei
  /** Fotos mit signierter Adresse */
  fotos: Pick<Datei, 'id' | 'name' | 'url'>[]
}

export function ProtokollBlatt({ protokoll, absender, fotos }: ProtokollBlattProps) {
  const felder = felderLesen(protokoll.felder)
  const werte = werteLesen(protokoll.werte)
  const maengel = maengelLesen(protokoll.maengel)
  const gruppen = abschnitte(felder)
  const abgeschlossen = protokollStatus(protokoll.status) === 'abgeschlossen'
  const kunde = protokoll.kunden
  const objekt = protokoll.objekte
  const ortszeile = (o: { plz: string | null; ort: string | null }) => [o.plz, o.ort].filter(Boolean).join(' ')

  const angaben: { label: string; wert: string }[] = [
    { label: 'Datum', wert: datum(protokoll.durchgefuehrt_am) },
    ...(protokoll.auftraege ? [{ label: 'Auftrag', wert: protokoll.auftraege.nummer ?? protokoll.auftraege.titel }] : []),
    { label: 'Status', wert: abgeschlossen ? `abgeschlossen am ${datum(protokoll.abgeschlossen_am)}` : 'Entwurf' },
  ]

  return (
    <article className="beleg-blatt relative mx-auto w-full max-w-[210mm] rounded-karte border border-linie bg-white p-6 text-[14px] leading-snug shadow-karte sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="font-display text-[26px] font-semibold leading-none">{absender.name}</p>
          {absender.inhaber && absender.inhaber !== absender.name && <p className="mt-1 text-grau">{absender.inhaber}</p>}
        </div>
        <address className="text-right text-[13px] not-italic text-grau">
          {absender.strasse && <div>{absender.strasse}</div>}
          {(absender.plz || absender.ort) && (
            <div>
              {absender.plz} {absender.ort}
            </div>
          )}
          {absender.telefon && <div className="zahl">{absender.telefon}</div>}
          {absender.email && <div>{absender.email}</div>}
          {absender.website && <div>{absender.website}</div>}
        </address>
      </header>

      <div className="mt-10 grid gap-8 sm:grid-cols-[1fr_auto] print:grid-cols-[1fr_auto]">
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
          {objekt && (
            <div>
              <p className="eyebrow">Objekt</p>
              <address className="mt-1 not-italic">
                <p className="font-semibold">{objekt.bezeichnung}</p>
                {objekt.strasse && <p>{objekt.strasse}</p>}
                {ortszeile(objekt) && <p>{ortszeile(objekt)}</p>}
              </address>
            </div>
          )}
        </div>
        <dl className="grid grid-cols-[auto_auto] content-start gap-x-5 gap-y-1 text-[13px]">
          {angaben.map((a) => (
            <div key={a.label} className="contents">
              <dt className="text-grau">{a.label}</dt>
              <dd className="zahl text-right">{a.wert}</dd>
            </div>
          ))}
        </dl>
      </div>

      <h1 className="mt-10 text-[24px]">{protokoll.titel}</h1>
      {protokoll.auftraege && protokoll.auftraege.titel !== protokoll.titel && <p className="mt-1 text-grau">Zum Auftrag: {protokoll.auftraege.titel}</p>}

      {gruppen.map((gruppe, i) => (
        <section key={gruppe.titel ?? i} className="mt-6">
          {gruppe.titel && <h2 className="border-b-2 border-graphit pb-1 text-[11px] font-semibold uppercase tracking-wide text-grau font-sans">{gruppe.titel}</h2>}
          <table className={cn('w-full border-collapse', !gruppe.titel && 'border-t-2 border-graphit')}>
            <tbody>
              {gruppe.felder.map((feld) => {
                const text = wertText(feld, werte[feld.schluessel])
                return (
                  <tr key={feld.schluessel} className="border-b border-linie align-top">
                    <td className="w-[45%] py-2 pr-4 text-grau">{feld.label}</td>
                    <td className={cn('whitespace-pre-wrap break-words py-2 font-medium', feld.typ === 'zahl' && 'zahl')}>{text || '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      ))}

      {protokoll.mit_maengelliste && (
        <section className="mt-8">
          <h2 className="border-b-2 border-graphit pb-1 text-[11px] font-semibold uppercase tracking-wide text-grau font-sans">Mängel</h2>
          {maengel.length === 0 ? (
            <p className="border-b border-linie py-2">Keine Mängel festgestellt.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-linie text-left text-[11px] font-semibold uppercase tracking-wide text-grau">
                  <th className="w-10 py-1.5 pr-2 font-semibold">Nr.</th>
                  <th className="py-1.5 pr-2 font-semibold">Mangel</th>
                  <th className="py-1.5 pl-2 text-right font-semibold">Frist</th>
                  <th className="py-1.5 pl-4 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {maengel.map((m, i) => (
                  <tr key={m.id} className="border-b border-linie align-top">
                    <td className="zahl py-2 pr-2 text-grau">{i + 1}</td>
                    <td className="whitespace-pre-wrap break-words py-2 pr-2">{m.beschreibung}</td>
                    <td className="zahl whitespace-nowrap py-2 pl-2 text-right">{m.frist ? datum(m.frist) : '–'}</td>
                    <td className="whitespace-nowrap py-2 pl-4 text-right font-medium">{m.behoben ? 'behoben' : 'offen'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="zusammenhalten mt-10 grid grid-cols-2 gap-8">
        <UnterschriftBlock rolle="Monteur" name={protokoll.monteur_name} bild={protokoll.monteur_unterschrift} />
        <UnterschriftBlock rolle="Kunde" name={protokoll.kunde_name} bild={protokoll.kunde_unterschrift} />
      </section>

      {fotos.length > 0 && (
        <section className="mt-10">
          <h2 className="border-b-2 border-graphit pb-1 text-[11px] font-semibold uppercase tracking-wide text-grau font-sans">Fotos</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 print:grid-cols-4">
            {fotos.map((f) => (
              <img key={f.id} src={f.url ?? undefined} alt={f.name} className="zusammenhalten aspect-[4/3] w-full rounded-[4px] border border-linie object-cover" />
            ))}
          </div>
        </section>
      )}

      <footer className="mt-12 border-t border-linie pt-4 text-[11.5px] text-grau">
        <span className="font-semibold text-graphit">{absender.name}</span>
        {[absender.strasse, [absender.plz, absender.ort].filter(Boolean).join(' '), absender.telefon, absender.email].filter(Boolean).map((teil) => (
          <span key={teil}> · {teil}</span>
        ))}
      </footer>
    </article>
  )
}

function UnterschriftBlock({ rolle, name, bild }: { rolle: string; name: string | null; bild: string | null }) {
  return (
    <div>
      <div className="flex h-24 items-end border-b border-graphit">{bild && <img src={bild} alt={`Unterschrift ${rolle}`} className="max-h-full max-w-full" />}</div>
      <p className="mt-1.5 font-semibold">{name?.trim() || ' '}</p>
      <p className="text-[12px] text-grau">{rolle}</p>
    </div>
  )
}
