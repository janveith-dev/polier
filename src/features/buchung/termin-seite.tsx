import { useState } from 'react'
import { useQuery, useSuspenseQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, Check, Clock, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { kopieren } from '#/lib/kopieren'
import { supabase } from '#/lib/supabase'
import { Hinweisseite, Rahmen } from '#/features/portal/rahmen'
import { buchungAnsichtAbfrage, buchungSeiteAbfrage, type BetriebKontakt, type BuchungSeite } from './oeffentlich'
import { TerminWahl } from './termin-wahl'
import { berlinTagLang, berlinUhr, terminText } from './zeiten'

type Schritt = 'art' | 'zeit' | 'kontakt' | 'fertig'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function Kontaktzeile({ betrieb }: { betrieb: BetriebKontakt }) {
  const teile = [betrieb.telefon, betrieb.email].filter(Boolean)
  if (teile.length === 0) return null
  return (
    <p className="mt-6 text-center text-sm text-grau">
      Lieber persönlich? Rufen Sie {betrieb.name} an
      {betrieb.telefon && (
        <>
          : <a className="zahl font-semibold text-graphit hover:text-signal-hover" href={`tel:${betrieb.telefon.replace(/[^+\d]/g, '')}`}>{betrieb.telefon}</a>
        </>
      )}
      {betrieb.email && (
        <>
          {' oder schreiben Sie an '}
          <a className="font-semibold text-graphit hover:text-signal-hover" href={`mailto:${betrieb.email}`}>{betrieb.email}</a>
        </>
      )}
      .
    </p>
  )
}

function Schritte({ schritt }: { schritt: Schritt }) {
  const liste: { s: Schritt; label: string }[] = [
    { s: 'art', label: 'Terminart' },
    { s: 'zeit', label: 'Zeit' },
    { s: 'kontakt', label: 'Ihre Angaben' },
  ]
  const nr = liste.findIndex((l) => l.s === schritt)
  return (
    <ol className="mb-5 flex items-center gap-2 text-sm" aria-label="Schritte">
      {liste.map((l, i) => (
        <li key={l.s} className={cn('flex items-center gap-2', i === nr ? 'font-semibold text-graphit' : 'text-grau')} aria-current={i === nr ? 'step' : undefined}>
          <span className={cn('zahl inline-flex h-6 w-6 items-center justify-center rounded-full text-xs', i < nr ? 'bg-erfolg text-white' : i === nr ? 'bg-signal text-white' : 'bg-beton')}>
            {i < nr ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
          </span>
          <span className={cn(i !== nr && 'hidden sm:inline')}>{l.label}</span>
          {i < liste.length - 1 && <span className="h-px w-4 bg-linie-stark sm:w-8" aria-hidden />}
        </li>
      ))}
    </ol>
  )
}

export function TerminSeite({ slug }: { slug: string }) {
  const { data: seite } = useSuspenseQuery(buchungSeiteAbfrage(slug))

  if (!seite) {
    return (
      <Rahmen>
        <Hinweisseite
          titel="Hier lässt sich gerade kein Termin buchen."
          text="Die Seite ist zurzeit nicht verfügbar oder die Adresse stimmt nicht ganz. Bitte wenden Sie sich direkt an den Betrieb, von dem Sie den Link haben."
        />
      </Rahmen>
    )
  }
  return (
    <Rahmen betrieb={seite.betrieb.name}>
      <Buchen slug={slug} seite={seite} />
    </Rahmen>
  )
}

function Buchen({ slug, seite }: { slug: string; seite: BuchungSeite }) {
  const queryClient = useQueryClient()
  const einzige = seite.terminarten.length === 1 ? seite.terminarten[0] : null
  const [schritt, setSchritt] = useState<Schritt>(einzige ? 'zeit' : 'art')
  const [artId, setArtId] = useState<string | null>(einzige?.id ?? null)
  const [beginn, setBeginn] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const art = seite.terminarten.find((t) => t.id === artId) ?? null

  if (seite.terminarten.length === 0) {
    return (
      <section className="mx-auto max-w-xl rounded-karte border border-linie bg-white p-6 text-center shadow-karte sm:p-8">
        <h1 className="text-[24px]">Zurzeit sind keine Termine buchbar.</h1>
        <p className="mt-2 text-grau">Bitte wenden Sie sich direkt an {seite.betrieb.name}.</p>
        <Kontaktzeile betrieb={seite.betrieb} />
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-xl rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-8" aria-labelledby="termin-titel">
      {schritt !== 'fertig' && (
        <>
          <h1 id="termin-titel" className="text-[26px]">
            Termin bei {seite.betrieb.name} buchen
          </h1>
          {seite.begruessung && <p className="mt-2 whitespace-pre-wrap break-words text-grau">{seite.begruessung}</p>}
          <div className="mt-5">
            <Schritte schritt={schritt} />
          </div>
        </>
      )}

      {schritt === 'art' && (
        <div>
          <h2 className="mb-3 text-[19px]">Was möchten Sie buchen?</h2>
          <ul className="flex flex-col gap-2">
            {seite.terminarten.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setArtId(t.id)
                    setBeginn(null)
                    setSchritt('zeit')
                  }}
                  className="flex w-full flex-col items-start gap-0.5 rounded-kachel border border-linie-stark bg-white p-4 text-left hover:border-signal hover:bg-signal-tint"
                >
                  <span className="font-semibold">{t.bezeichnung}</span>
                  <span className="inline-flex items-center gap-1.5 text-sm text-grau">
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
                    {t.dauer_minuten} Minuten
                  </span>
                  {t.beschreibung && <span className="mt-1 whitespace-pre-wrap break-words text-grau">{t.beschreibung}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {schritt === 'zeit' && art && (
        <div>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[19px]">Wann passt es Ihnen?</h2>
            <p className="text-sm text-grau">
              {art.bezeichnung}, <span className="zahl">{art.dauer_minuten}</span> Minuten
            </p>
          </div>
          {fehler && <Meldung variante="hinweis" className="mb-3">{fehler}</Meldung>}
          <TerminWahl
            slug={slug}
            terminartId={art.id}
            horizontTage={seite.horizont_tage}
            onWahl={(b) => {
              setBeginn(b)
              setFehler(null)
              setSchritt('kontakt')
            }}
          />
          {!einzige && (
            <Knopf variante="still" className="mt-4" onClick={() => setSchritt('art')}>
              Andere Terminart wählen
            </Knopf>
          )}
        </div>
      )}

      {schritt === 'kontakt' && art && beginn && (
        <Kontakt
          slug={slug}
          seite={seite}
          artName={art.bezeichnung}
          artId={art.id}
          dauer={art.dauer_minuten}
          beginn={beginn}
          onZurueck={() => setSchritt('zeit')}
          onNichtFrei={(text) => {
            setFehler(text)
            void queryClient.invalidateQueries({ queryKey: ['termin', slug, 'zeiten'] })
            setSchritt('zeit')
          }}
          onFertig={(t) => {
            setToken(t)
            setSchritt('fertig')
          }}
        />
      )}

      {schritt === 'fertig' && art && beginn && <Fertig betrieb={seite.betrieb} artName={art.bezeichnung} beginn={beginn} dauer={art.dauer_minuten} token={token} />}

      {schritt !== 'fertig' && <Kontaktzeile betrieb={seite.betrieb} />}
    </section>
  )
}

function Kontakt({
  slug,
  seite,
  artName,
  artId,
  dauer,
  beginn,
  onZurueck,
  onNichtFrei,
  onFertig,
}: {
  slug: string
  seite: BuchungSeite
  artName: string
  artId: string
  dauer: number
  beginn: string
  onZurueck: () => void
  onNichtFrei: (text: string) => void
  onFertig: (token: string | null) => void
}) {
  const [werte, setWerte] = useState({ name: '', email: '', telefon: '', strasse: '', plz: '', ort: '', nachricht: '' })
  // Fallenfeld: Menschen sehen es nicht und lassen es leer.
  const [falle, setFalle] = useState('')
  const [fehler, setFehler] = useState<Record<string, string>>({})
  const [meldung, setMeldung] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)
  const setze = (feld: keyof typeof werte, wert: string) => {
    setWerte((alt) => ({ ...alt, [feld]: wert }))
    setFehler((alt) => ({ ...alt, [feld]: '' }))
  }

  async function absenden(e: React.FormEvent) {
    e.preventDefault()
    const neu: Record<string, string> = {}
    if (werte.name.trim().length < 2) neu.name = 'Bitte geben Sie Ihren Namen an.'
    if (!werte.email.trim() && !werte.telefon.trim()) {
      neu.email = 'Bitte geben Sie eine E-Mail-Adresse oder eine Telefonnummer an.'
      neu.telefon = ' '
    } else if (werte.email.trim() && !EMAIL.test(werte.email.trim())) {
      neu.email = 'Bitte prüfen Sie die E-Mail-Adresse.'
    }
    setFehler(neu)
    setMeldung(null)
    if (Object.keys(neu).length > 0) return
    // Ein ausgefülltes Fallenfeld heißt: ein Programm war am Werk. Still nichts senden.
    if (falle.trim() !== '') {
      onFertig(null)
      return
    }
    setLaedt(true)
    const { data, error } = await supabase.rpc('buchung_anlegen', {
      p_slug: slug,
      p_terminart_id: artId,
      p_beginn: beginn,
      p_name: werte.name.trim(),
      p_email: werte.email.trim() || undefined,
      p_telefon: werte.telefon.trim() || undefined,
      p_strasse: werte.strasse.trim() || undefined,
      p_plz: werte.plz.trim() || undefined,
      p_ort: werte.ort.trim() || undefined,
      p_nachricht: werte.nachricht.trim() || undefined,
    })
    setLaedt(false)
    if (error) {
      if (/nicht mehr frei/i.test(error.message)) onNichtFrei(error.message)
      else setMeldung(error.message)
      return
    }
    onFertig(data)
  }

  return (
    <form onSubmit={absenden} noValidate>
      <div className="mb-5 flex items-start justify-between gap-3 rounded-kachel bg-beton p-4">
        <div className="min-w-0">
          <p className="font-semibold">{artName}</p>
          <p className="break-words">{terminText(beginn, new Date(new Date(beginn).getTime() + dauer * 60_000).toISOString())}</p>
        </div>
        <Knopf variante="still" groesse="klein" onClick={onZurueck}>
          Ändern
        </Knopf>
      </div>

      <h2 className="mb-3 text-[19px]">Ihre Angaben</h2>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <Feld label="Name" pflicht fehler={fehler.name} className="sm:col-span-2">
          {(id) => <Eingabe id={id} autoComplete="name" value={werte.name} maxLength={120} onChange={(e) => setze('name', e.target.value)} />}
        </Feld>
        <Feld
          label="E-Mail"
          fehler={fehler.email?.trim() ? fehler.email : undefined}
          hinweis={seite.mail_bestaetigung ? 'An diese Adresse schicken wir Ihnen die Bestätigung. E-Mail oder Telefon genügt.' : 'E-Mail oder Telefon genügt.'}
        >
          {(id) => <Eingabe id={id} type="email" autoComplete="email" value={werte.email} maxLength={200} onChange={(e) => setze('email', e.target.value)} />}
        </Feld>
        <Feld label="Telefon" fehler={fehler.telefon?.trim() ? fehler.telefon : undefined}>
          {(id) => <Eingabe id={id} type="tel" autoComplete="tel" value={werte.telefon} maxLength={40} onChange={(e) => setze('telefon', e.target.value)} />}
        </Feld>
        <Feld label="Straße und Hausnummer" className="sm:col-span-2" hinweis="Freiwillig. Wo sollen wir hinkommen?">
          {(id) => <Eingabe id={id} autoComplete="street-address" value={werte.strasse} maxLength={200} onChange={(e) => setze('strasse', e.target.value)} />}
        </Feld>
        <Feld label="PLZ">{(id) => <Eingabe id={id} autoComplete="postal-code" inputMode="numeric" value={werte.plz} maxLength={12} onChange={(e) => setze('plz', e.target.value)} />}</Feld>
        <Feld label="Ort">{(id) => <Eingabe id={id} autoComplete="address-level2" value={werte.ort} maxLength={120} onChange={(e) => setze('ort', e.target.value)} />}</Feld>
        <Feld label="Nachricht" className="sm:col-span-2" hinweis="Freiwillig. Worum geht es?">
          {(id) => <Textfeld id={id} rows={3} maxLength={2000} value={werte.nachricht} onChange={(e) => setze('nachricht', e.target.value)} />}
        </Feld>
        {/* Fallenfeld, für Menschen unsichtbar und nicht per Tab erreichbar */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Bitte leer lassen
            <input type="text" name="website_url" tabIndex={-1} autoComplete="off" value={falle} onChange={(e) => setFalle(e.target.value)} />
          </label>
        </div>
      </div>

      {meldung && (
        <Meldung variante="fehler" className="mt-4">
          {meldung}
        </Meldung>
      )}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Knopf variante="still" onClick={onZurueck}>
          Zurück
        </Knopf>
        <Knopf type="submit" laedt={laedt}>
          <CalendarCheck className="h-4 w-4" />
          Termin verbindlich buchen
        </Knopf>
      </div>
      <p className="mt-3 text-sm text-grau">Ihre Angaben verwendet {seite.betrieb.name} nur für diesen Termin.</p>
    </form>
  )
}

function Fertig({ betrieb, artName, beginn, dauer, token }: { betrieb: BetriebKontakt; artName: string; beginn: string; dauer: number; token: string | null }) {
  const ende = new Date(new Date(beginn).getTime() + dauer * 60_000).toISOString()
  const link = token ? `${window.location.origin}/buchung/${token}` : null
  // Nur wenn wirklich eine Bestätigung vorgemerkt ist, steht das auch da.
  const ansicht = useQuery({ ...buchungAnsichtAbfrage(token ?? ''), enabled: token !== null })
  const perMail = ansicht.data?.bestaetigung_per_mail === true
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-erfolg-tint">
        <CalendarCheck className="h-6 w-6 text-erfolg" strokeWidth={1.7} />
      </div>
      <h1 id="termin-titel" className="text-[26px]">
        Ihr Termin ist gebucht.
      </h1>
      <div className="mx-auto mt-4 max-w-sm rounded-kachel bg-beton p-4 text-left">
        <p className="font-semibold">{artName}</p>
        <p>{berlinTagLang(beginn)}</p>
        <p className="zahl">
          {berlinUhr(beginn)} bis {berlinUhr(ende)} Uhr
        </p>
        <p className="mt-1 text-sm text-grau">{betrieb.name}</p>
      </div>
      {link ? (
        <div className="mt-5">
          <p className="text-grau">
            {perMail
              ? 'Die Bestätigung ist per E-Mail an Sie unterwegs. Sie enthält diesen Link, über den Sie Ihren Termin sehen und absagen können.'
              : 'Bewahren Sie diesen Link auf. Darüber sehen Sie Ihren Termin und können ihn absagen.'}
          </p>
          <p className="mx-auto mt-2 max-w-md break-all rounded-knopf border border-linie bg-white px-3 py-2 text-[14px]">{link}</p>
          <div className="mt-3 flex flex-col justify-center gap-2 sm:flex-row">
            <Knopf
              variante="sekundaer"
              onClick={async () => ((await kopieren(link)) ? toast.success('Link kopiert') : toast.error('Der Link ließ sich nicht kopieren.'))}
            >
              <Copy className="h-4 w-4" />
              Link kopieren
            </Knopf>
            <a href={link} className="inline-flex h-10 items-center justify-center rounded-knopf bg-signal px-4 text-[15px] font-semibold text-white hover:bg-signal-hover">
              Termin ansehen oder absagen
            </a>
          </div>
        </div>
      ) : (
        <p className="mt-5 text-grau">Vielen Dank.</p>
      )}
      <Kontaktzeile betrieb={betrieb} />
    </div>
  )
}
