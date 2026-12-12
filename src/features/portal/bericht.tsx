import { anschrift, datum } from '#/lib/format'
import { menge } from '#/lib/geld'
import { GRUNDLAGEN } from '#/features/gewaehrleistung/ampel'
import { fotoAdresseErlaubt } from './adressen'

export interface BerichtAnsicht {
  art: 'bericht'
  betrieb: {
    name: string
    inhaber?: string | null
    strasse?: string | null
    plz?: string | null
    ort?: string | null
    telefon?: string | null
    email?: string | null
    website?: string | null
  }
  kunde: { name: string | null; strasse?: string | null; plz?: string | null; ort?: string | null }
  auftrag: {
    nummer: string | null
    titel: string
    beginn: string | null
    ende: string | null
    abnahme_am: string | null
    gewaehrleistung_ende: string | null
    gewaehrleistung_grundlage: 'bgb' | 'vob' | null
    objekt: { bezeichnung: string; strasse: string | null; plz: string | null; ort: string | null } | null
  }
  bericht: {
    zusammenfassung: string | null
    hinweise: string | null
    fotos: { datei_id?: string; url?: unknown; titel?: string | null }[]
    stand: string
  }
  leistungen: { art: 'position' | 'titel'; kurztext: string; menge: number | null; einheit: string | null }[]
  bautagebuch: { datum: string; text: string | null; wetter: string | null }[]
}

function Abschnitt({ titel, children, className }: { titel: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={className ?? 'mt-8'}>
      <h2 className="mb-2 border-b border-linie pb-1 text-[19px]">{titel}</h2>
      {children}
    </section>
  )
}

/** Abschlussbericht als Papier: Bildschirm, Druck und Kundenlink zeigen dasselbe. */
export function BerichtBlatt({ ansicht }: { ansicht: BerichtAnsicht }) {
  const { betrieb, kunde, auftrag, bericht, leistungen, bautagebuch } = ansicht
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const fotos = bericht.fotos.flatMap((f) => (fotoAdresseErlaubt(f.url, supabaseUrl) ? [{ url: f.url, titel: f.titel ?? '' }] : []))
  const zeitraum =
    auftrag.beginn && auftrag.ende && datum(auftrag.beginn) !== datum(auftrag.ende)
      ? `${datum(auftrag.beginn)} bis ${datum(auftrag.ende)}`
      : datum(auftrag.ende ?? auftrag.beginn)
  const hatZeitraum = Boolean(auftrag.beginn || auftrag.ende)
  const objekt = auftrag.objekt ? [auftrag.objekt.bezeichnung, anschrift(auftrag.objekt)].filter(Boolean).join(', ') : ''
  const kontaktZeilen = [betrieb.telefon, betrieb.email, betrieb.website].filter(Boolean)

  return (
    <article className="beleg-blatt relative mx-auto w-full max-w-[210mm] rounded-karte border border-linie bg-white p-6 text-[14px] leading-snug shadow-karte sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="font-display text-[26px] font-semibold leading-none">{betrieb.name}</p>
          {betrieb.inhaber && betrieb.inhaber !== betrieb.name && <p className="mt-1 text-grau">{betrieb.inhaber}</p>}
        </div>
        <address className="text-right text-[13px] not-italic text-grau">
          {betrieb.strasse && <div>{betrieb.strasse}</div>}
          {(betrieb.plz || betrieb.ort) && (
            <div>
              {betrieb.plz} {betrieb.ort}
            </div>
          )}
          {betrieb.telefon && <div className="zahl">{betrieb.telefon}</div>}
          {betrieb.email && <div className="break-all">{betrieb.email}</div>}
        </address>
      </header>

      <div className="mt-10 grid gap-8 sm:grid-cols-[1fr_auto]">
        <address className="not-italic">
          <p className="font-semibold">{kunde.name}</p>
          {kunde.strasse && <p>{kunde.strasse}</p>}
          {(kunde.plz || kunde.ort) && (
            <p>
              {kunde.plz} {kunde.ort}
            </p>
          )}
        </address>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-5 gap-y-1 text-[13px] sm:grid-cols-[auto_auto]">
          {auftrag.nummer && (
            <>
              <dt className="text-grau">Auftrag Nr.</dt>
              <dd className="zahl text-right">{auftrag.nummer}</dd>
            </>
          )}
          {hatZeitraum && (
            <>
              <dt className="text-grau">Ausgeführt</dt>
              <dd className="zahl text-right">{zeitraum}</dd>
            </>
          )}
          {auftrag.abnahme_am && (
            <>
              <dt className="text-grau">Abnahme</dt>
              <dd className="zahl text-right">{datum(auftrag.abnahme_am)}</dd>
            </>
          )}
        </dl>
      </div>

      <h1 className="mt-10 text-[24px]">Abschlussbericht: {auftrag.titel}</h1>
      {objekt && <p className="mt-1 text-grau">{objekt}</p>}

      {bericht.zusammenfassung && (
        <Abschnitt titel="Zusammenfassung">
          <p className="whitespace-pre-wrap break-words">{bericht.zusammenfassung}</p>
        </Abschnitt>
      )}

      {leistungen.length > 0 && (
        <Abschnitt titel="Ausgeführte Leistungen">
          <ul className="flex flex-col">
            {leistungen.map((l, i) =>
              l.art === 'titel' ? (
                <li key={i} className="mt-3 break-after-avoid font-semibold first:mt-0">
                  {l.kurztext}
                </li>
              ) : (
                <li key={i} className="zusammenhalten flex gap-3 border-b border-linie py-1.5">
                  <span className="min-w-0 flex-1 break-words">{l.kurztext}</span>
                  {l.menge !== null && l.menge !== 0 && (
                    <span className="zahl shrink-0 whitespace-nowrap text-grau">
                      {menge(l.menge)} {l.einheit}
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
        </Abschnitt>
      )}

      {fotos.length > 0 && (
        <Abschnitt titel="Fotos">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {fotos.map((f, i) => (
              <li key={i} className="zusammenhalten">
                <figure>
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-knopf border border-linie bg-beton">
                    <img src={f.url} alt={f.titel || `Foto ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
                  </a>
                  {f.titel && <figcaption className="mt-1 break-words text-[13px] text-grau">{f.titel}</figcaption>}
                </figure>
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}

      {bericht.hinweise && (
        <Abschnitt titel="Hinweise">
          <p className="whitespace-pre-wrap break-words">{bericht.hinweise}</p>
        </Abschnitt>
      )}

      {auftrag.abnahme_am && (
        <Abschnitt titel="Abnahme und Gewährleistung">
          <p>
            Die Arbeiten wurden am <span className="zahl">{datum(auftrag.abnahme_am)}</span> abgenommen.
            {auftrag.gewaehrleistung_ende && (
              <>
                {' '}
                Die Gewährleistung läuft bis zum <span className="zahl font-semibold">{datum(auftrag.gewaehrleistung_ende)}</span>
                {auftrag.gewaehrleistung_grundlage && ` (${GRUNDLAGEN[auftrag.gewaehrleistung_grundlage]})`}.
              </>
            )}
          </p>
        </Abschnitt>
      )}

      {bautagebuch.length > 0 && (
        <Abschnitt titel="Bautagebuch">
          <ul className="flex flex-col">
            {bautagebuch.map((t, i) => (
              <li key={i} className="zusammenhalten border-b border-linie py-2">
                <p className="text-[13px] text-grau">
                  <span className="zahl">{datum(t.datum)}</span>
                  {t.wetter && ` · ${t.wetter}`}
                </p>
                {t.text && <p className="whitespace-pre-wrap break-words">{t.text}</p>}
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}

      <Abschnitt titel="Fragen?" className="zusammenhalten mt-8">
        <p>
          Wenn etwas unklar ist oder nicht stimmt, melden Sie sich bitte bei {betrieb.name}
          {kontaktZeilen.length > 0 && ':'}
        </p>
        {kontaktZeilen.length > 0 && (
          <ul className="mt-1">
            {betrieb.telefon && (
              <li className="zahl">
                <a href={`tel:${betrieb.telefon.replace(/[^+\d]/g, '')}`} className="hover:text-signal-hover">
                  {betrieb.telefon}
                </a>
              </li>
            )}
            {betrieb.email && (
              <li>
                <a href={`mailto:${betrieb.email}`} className="break-all hover:text-signal-hover">
                  {betrieb.email}
                </a>
              </li>
            )}
            {betrieb.website && <li className="break-all">{betrieb.website}</li>}
          </ul>
        )}
      </Abschnitt>
    </article>
  )
}
