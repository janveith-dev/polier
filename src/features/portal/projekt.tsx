import { format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { CalendarDays, Check, ChevronRight, FileText, Mail, Phone } from 'lucide-react'
import { Meldung } from '#/components/ui/bausteine'
import { abschnitte, felderLesen, maengelLesen, offeneMaengel, werteLesen, wertText } from '#/features/protokolle/typen'
import { cn } from '#/lib/cn'
import { anschrift, datum, uhrzeit } from '#/lib/format'

// Die Projektseite: Der Kunde sieht, wie weit sein Auftrag ist, wann jemand
// kommt und was das Büro an Protokollen freigegeben hat. Preise stehen hier
// nicht, höchstens Verweise auf Belege, die er schon bekommen hat.

export interface ProjektAnsicht {
  art: 'projekt'
  betrieb: { name: string; inhaber?: string | null; strasse?: string | null; plz?: string | null; ort?: string | null; telefon?: string | null; email?: string | null; website?: string | null }
  kunde: { name: string | null }
  auftrag: {
    nummer: string | null
    titel: string
    status: 'geplant' | 'in_arbeit' | 'abgeschlossen' | 'abgerechnet' | 'storniert'
    beginn: string | null
    ende: string | null
    abgeschlossen_am: string | null
    objekt: { bezeichnung: string; strasse: string | null; plz: string | null; ort: string | null } | null
  }
  hinweis: string | null
  /** null: Der Betrieb zeigt keine Termine. */
  termine: { beginn: string; ende: string; ganztaegig: boolean }[] | null
  protokolle: {
    titel: string
    durchgefuehrt_am: string
    felder: unknown
    werte: unknown
    maengel: unknown
    mit_maengelliste: boolean
    monteur_name: string | null
    monteur_unterschrift: string | null
    kunde_name: string | null
    kunde_unterschrift: string | null
  }[]
  /** null: Der Betrieb verweist nicht auf Unterlagen. */
  unterlagen: { art: 'angebot' | 'nachtrag' | 'rechnung' | 'bericht'; nummer: string | null; titel: string | null; datum: string | null; token: string }[] | null
}

const SCHRITTE = ['Beauftragt', 'In Arbeit', 'Fertig'] as const

/** Wie weit der Auftrag ist: Index des laufenden Schritts, 3 heißt alles erledigt. */
export function projektSchritt(status: ProjektAnsicht['auftrag']['status']): number | null {
  if (status === 'storniert') return null
  if (status === 'geplant') return 0
  if (status === 'in_arbeit') return 1
  return 3
}

const UNTERLAGE: Record<NonNullable<ProjektAnsicht['unterlagen']>[number]['art'], string> = {
  angebot: 'Angebot',
  nachtrag: 'Nachtragsangebot',
  rechnung: 'Rechnung',
  bericht: 'Abschlussbericht',
}

const tag = (wert: string) => format(parseISO(wert), 'EEEE, d. MMMM yyyy', { locale: de })

/** „Montag, 2. März 2026“ und darunter „07:00 bis 15:00 Uhr“. Über mehrere Tage: von bis. */
export function terminText(t: { beginn: string; ende: string; ganztaegig: boolean }): { tag: string; zeit: string } {
  const mehrtaegig = datum(t.beginn) !== datum(t.ende)
  if (mehrtaegig) {
    return {
      tag: `${tag(t.beginn)} bis ${tag(t.ende)}`,
      zeit: t.ganztaegig ? 'ganztägig' : `ab ${uhrzeit(t.beginn)} Uhr, am letzten Tag bis ${uhrzeit(t.ende)} Uhr`,
    }
  }
  return { tag: tag(t.beginn), zeit: t.ganztaegig ? 'ganztägig' : `${uhrzeit(t.beginn)} bis ${uhrzeit(t.ende)} Uhr` }
}

function Abschnitt({ titel, children, id }: { titel: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-7">
      <h2 id={id} className="text-[20px]">
        {titel}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function ProjektSeite({ ansicht }: { ansicht: ProjektAnsicht }) {
  const { betrieb, auftrag, hinweis, termine, protokolle, unterlagen } = ansicht
  const schritt = projektSchritt(auftrag.status)
  const fertig = schritt === 3
  const objekt = auftrag.objekt ? [auftrag.objekt.bezeichnung, anschrift(auftrag.objekt)].filter(Boolean).join(', ') : ''

  return (
    <div className="mx-auto flex max-w-[210mm] flex-col gap-4">
      <section className="rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-7">
        <p className="eyebrow">Ihr Projekt{auftrag.nummer ? ` · Auftrag ${auftrag.nummer}` : ''}</p>
        <h1 className="mt-1.5 break-words text-[28px] leading-tight sm:text-[32px]">{auftrag.titel}</h1>
        {objekt && <p className="mt-1 text-grau">{objekt}</p>}

        {schritt === null ? (
          <Meldung variante="hinweis" className="mt-5">
            Dieser Auftrag wurde storniert. Bei Fragen wenden Sie sich bitte an {betrieb.name}.
          </Meldung>
        ) : (
          <>
            <ol className="mt-6 grid grid-cols-3" aria-label="Stand des Auftrags">
              {SCHRITTE.map((name, i) => {
                const erledigt = i < schritt
                const laeuft = i === schritt
                return (
                  <li key={name} className="relative flex flex-col items-center text-center" aria-current={laeuft ? 'step' : undefined}>
                    {i > 0 && <span aria-hidden className={cn('absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2', erledigt || laeuft ? 'bg-erfolg' : 'bg-linie')} />}
                    <span
                      className={cn(
                        'relative flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-semibold',
                        erledigt ? 'border-erfolg bg-erfolg text-white' : laeuft ? 'border-erfolg bg-white text-erfolg' : 'border-linie bg-white text-grau-hell',
                      )}
                    >
                      {erledigt ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <span className="zahl">{i + 1}</span>}
                    </span>
                    <span className={cn('mt-2 text-sm', erledigt || laeuft ? 'font-semibold' : 'text-grau')}>
                      {name}
                      <span className="sr-only">{erledigt ? ', erledigt' : laeuft ? ', aktueller Stand' : ', steht noch aus'}</span>
                    </span>
                  </li>
                )
              })}
            </ol>
            <p className="mt-5">
              {fertig
                ? auftrag.abgeschlossen_am
                  ? `Die Arbeiten sind seit dem ${datum(auftrag.abgeschlossen_am)} abgeschlossen.`
                  : 'Die Arbeiten sind abgeschlossen.'
                : schritt === 1
                  ? `Die Arbeiten laufen${auftrag.beginn ? ` seit dem ${datum(auftrag.beginn)}` : ''}.${auftrag.ende ? ` Geplantes Ende: ${datum(auftrag.ende)}.` : ''}`
                  : auftrag.beginn
                    ? `Geplanter Beginn: ${datum(auftrag.beginn)}.${auftrag.ende ? ` Geplantes Ende: ${datum(auftrag.ende)}.` : ''}`
                    : 'Ihr Auftrag ist eingeplant. Der Termin für den Beginn steht noch nicht fest.'}
            </p>
          </>
        )}
      </section>

      {hinweis && (
        <Abschnitt titel={`Nachricht von ${betrieb.name}`} id="nachricht">
          <p className="whitespace-pre-wrap break-words">{hinweis}</p>
        </Abschnitt>
      )}

      {termine !== null && schritt !== null && (termine.length > 0 || !fertig) && (
        <Abschnitt titel="Nächste Termine" id="termine">
          {termine.length === 0 ? (
            <p className="text-grau">Zurzeit ist kein Termin eingeplant.</p>
          ) : (
            <ul className="divide-y divide-linie">
              {termine.map((t) => {
                const text = terminText(t)
                return (
                  <li key={t.beginn + t.ende} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                    <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-grau-hell" strokeWidth={1.7} />
                    <span>
                      <span className="block font-semibold">{text.tag}</span>
                      <span className="zahl block text-[15px] text-grau">{text.zeit}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Abschnitt>
      )}

      {protokolle.length > 0 && (
        <Abschnitt titel={protokolle.length === 1 ? 'Protokoll' : 'Protokolle'} id="protokolle">
          <div className="flex flex-col gap-3">
            {protokolle.map((p, i) => (
              <Protokoll key={i} protokoll={p} offen={protokolle.length === 1} />
            ))}
          </div>
        </Abschnitt>
      )}

      {unterlagen !== null && unterlagen.length > 0 && (
        <Abschnitt titel="Unterlagen" id="unterlagen">
          <ul className="divide-y divide-linie">
            {unterlagen.map((u) => (
              <li key={u.token}>
                <a href={`/portal/${u.token}`} className="-mx-2 flex items-center gap-3 rounded-knopf px-2 py-2.5 hover:bg-beton">
                  <FileText className="h-5 w-5 shrink-0 text-grau-hell" strokeWidth={1.7} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">
                      {UNTERLAGE[u.art]}
                      {u.art !== 'bericht' && u.nummer ? <span className="zahl"> {u.nummer}</span> : null}
                    </span>
                    <span className="block break-words text-[15px] text-grau">{[u.titel, u.datum ? `vom ${datum(u.datum)}` : null].filter(Boolean).join(', ')}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-grau-hell" />
                </a>
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}

      <Abschnitt titel="Fragen zum Projekt?" id="kontakt">
        <p>
          Wenden Sie sich direkt an <strong className="font-semibold">{betrieb.name}</strong>
          {betrieb.inhaber && betrieb.inhaber !== betrieb.name ? `, ${betrieb.inhaber}` : ''}.
        </p>
        {(betrieb.telefon || betrieb.email) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {betrieb.telefon && (
              <a href={`tel:${betrieb.telefon.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center gap-2 rounded-knopf border border-linie-stark bg-white px-4 font-semibold hover:bg-beton">
                <Phone className="h-4 w-4" />
                <span className="zahl">{betrieb.telefon}</span>
              </a>
            )}
            {betrieb.email && (
              <a href={`mailto:${betrieb.email}`} className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-knopf border border-linie-stark bg-white px-4 font-semibold hover:bg-beton">
                <Mail className="h-4 w-4 shrink-0" />
                <span className="break-all">{betrieb.email}</span>
              </a>
            )}
          </div>
        )}
      </Abschnitt>
    </div>
  )
}

function Protokoll({ protokoll, offen }: { protokoll: ProjektAnsicht['protokolle'][number]; offen: boolean }) {
  const felder = felderLesen(protokoll.felder)
  const werte = werteLesen(protokoll.werte)
  const maengel = maengelLesen(protokoll.maengel)
  const gruppen = abschnitte(felder)
  const offene = offeneMaengel(maengel)

  return (
    <details open={offen} className="group rounded-kachel border border-linie">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{protokoll.titel}</span>
          <span className="block text-[15px] text-grau">
            <span className="zahl">{datum(protokoll.durchgefuehrt_am)}</span>
            {protokoll.mit_maengelliste && (offene > 0 ? ` · ${offene} ${offene === 1 ? 'Mangel' : 'Mängel'} offen` : maengel.length > 0 ? ' · alle Mängel behoben' : ' · ohne Mängel')}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-grau-hell transition-transform group-open:rotate-90" />
      </summary>
      <div className="border-t border-linie px-4 pb-4 text-[15px]">
        {gruppen.map((gruppe, i) => (
          <div key={gruppe.titel ?? i} className="mt-4">
            {gruppe.titel && <h3 className="eyebrow mb-1">{gruppe.titel}</h3>}
            <dl className="divide-y divide-linie border-y border-linie">
              {gruppe.felder.map((feld) => (
                <div key={feld.schluessel} className="grid gap-x-4 py-1.5 sm:grid-cols-[45%_1fr]">
                  <dt className="text-grau">{feld.label}</dt>
                  <dd className={cn('whitespace-pre-wrap break-words font-medium', feld.typ === 'zahl' && 'zahl')}>{wertText(feld, werte[feld.schluessel]) || '–'}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}

        {protokoll.mit_maengelliste && (
          <div className="mt-4">
            <h3 className="eyebrow mb-1">Mängel</h3>
            {maengel.length === 0 ? (
              <p className="border-y border-linie py-1.5">Keine Mängel notiert.</p>
            ) : (
              <ol className="divide-y divide-linie border-y border-linie">
                {maengel.map((m, i) => (
                  <li key={m.id} className="grid grid-cols-[1.5rem_1fr_auto] gap-x-2 py-1.5">
                    <span className="zahl text-grau">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block whitespace-pre-wrap break-words">{m.beschreibung}</span>
                      {m.frist && !m.behoben && <span className="block text-sm text-grau">Zu beheben bis {datum(m.frist)}</span>}
                    </span>
                    <span className={cn('whitespace-nowrap font-semibold', m.behoben ? 'text-erfolg' : 'text-hinweis')}>{m.behoben ? 'behoben' : 'offen'}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-6">
          <Unterschrift rolle="Monteur" name={protokoll.monteur_name} bild={protokoll.monteur_unterschrift} />
          <Unterschrift rolle="Kunde" name={protokoll.kunde_name} bild={protokoll.kunde_unterschrift} />
        </div>
      </div>
    </details>
  )
}

function Unterschrift({ rolle, name, bild }: { rolle: string; name: string | null; bild: string | null }) {
  // Nur eingebettete Bilder: Eine fremde Adresse würde beim Öffnen der Seite aufgerufen.
  const zeigen = typeof bild === 'string' && bild.startsWith('data:image/png;base64,')
  return (
    <div className="min-w-0">
      <div className="flex h-16 items-end border-b border-graphit">{zeigen && <img src={bild} alt={`Unterschrift ${rolle}`} className="max-h-full max-w-full" />}</div>
      <p className="mt-1.5 break-words font-semibold">{name?.trim() || ' '}</p>
      <p className="text-[13px] text-grau">{rolle}</p>
    </div>
  )
}
