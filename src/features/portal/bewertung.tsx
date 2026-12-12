import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ExternalLink, Heart, Star } from 'lucide-react'
import { Meldung } from '#/components/ui/bausteine'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Sterne } from '#/features/bewertungen/sterne'
import { cn } from '#/lib/cn'
import { supabase } from '#/lib/supabase'
import { googleAdresseErlaubt } from './adressen'

export interface BewertungAnsicht {
  art: 'bewertung'
  betrieb: { name: string }
  kunde: { name: string | null }
  auftrag: { titel: string } | null
  bewertung: { abgegeben: boolean; sterne: number | null; text: string | null; name: string | null }
  google_url: string | null
}

const WORTE = ['', 'Das war nicht gut.', 'Das geht besser.', 'Okay.', 'Gut.', 'Sehr gut.']

/** Die Seite zur Bewertung: Sterne, ein paar Worte, danach der Dank und der Weg zu Google. */
export function BewertungSeite({ token, ansicht }: { token: string; ansicht: BewertungAnsicht }) {
  const [danach, setDanach] = useState<{ sterne: number; google: string | null } | null>(null)

  if (ansicht.bewertung.abgegeben && ansicht.bewertung.sterne) {
    return <Dank betrieb={ansicht.betrieb.name} sterne={ansicht.bewertung.sterne} googleUrl={ansicht.google_url} token={token} />
  }
  if (danach) return <Dank betrieb={ansicht.betrieb.name} sterne={danach.sterne} googleUrl={danach.google} token={token} />
  return <Formular token={token} ansicht={ansicht} onFertig={(sterne, google) => setDanach({ sterne, google })} />
}

function Formular({ token, ansicht, onFertig }: { token: string; ansicht: BewertungAnsicht; onFertig: (sterne: number, google: string | null) => void }) {
  const [sterne, setSterne] = useState(0)
  const [vorschau, setVorschau] = useState(0)
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  const abgeben = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('portal_bewertung_abgeben', {
        p_token: token,
        p_sterne: sterne,
        p_text: text.trim() || undefined,
        p_name: name.trim() || undefined,
      })
      if (error) throw new Error(error.message)
      return (data as { google_url?: string | null } | null)?.google_url ?? null
    },
    onSuccess: (google) => onFertig(sterne, google),
  })

  function senden(e: React.FormEvent) {
    e.preventDefault()
    if (sterne < 1) {
      setFehler('Bitte wählen Sie ein bis fünf Sterne.')
      return
    }
    setFehler(null)
    abgeben.mutate()
  }

  const gezeigt = vorschau || sterne
  return (
    <section className="mx-auto max-w-xl rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-8" aria-labelledby="bewertung-titel">
      <h1 id="bewertung-titel" className="text-[26px]">
        Wie war es mit {ansicht.betrieb.name}?
      </h1>
      <p className="mt-2 text-grau">
        {ansicht.kunde.name ? `${ansicht.kunde.name}, ` : ''}
        {ansicht.auftrag ? (
          <>
            Ihre Meinung zu „{ansicht.auftrag.titel}“ hilft uns und den Menschen, die einen Handwerker suchen.
          </>
        ) : (
          'Ihre Meinung hilft uns und den Menschen, die einen Handwerker suchen.'
        )}
      </p>

      <form onSubmit={senden} noValidate className="mt-6 flex flex-col gap-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Ihre Bewertung</legend>
          <div className="flex items-center gap-1" onMouseLeave={() => setVorschau(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="relative cursor-pointer rounded-knopf p-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-signal"
                onMouseEnter={() => setVorschau(n)}
              >
                <input
                  type="radio"
                  name="sterne"
                  value={n}
                  checked={sterne === n}
                  onChange={() => {
                    setSterne(n)
                    setFehler(null)
                  }}
                  className="sr-only"
                  aria-label={`${n} von 5 Sternen`}
                />
                <Star
                  aria-hidden
                  className={cn('h-10 w-10 transition-colors sm:h-11 sm:w-11', n <= gezeigt ? 'fill-signal text-signal' : 'text-linie-stark')}
                  strokeWidth={1.5}
                />
              </label>
            ))}
          </div>
          <p className="mt-1 h-5 text-sm text-grau" aria-live="polite">
            {gezeigt > 0 ? WORTE[gezeigt] : ''}
          </p>
        </fieldset>

        <Feld label="Was möchten Sie uns sagen?" hinweis="Freiwillig.">
          {(id) => <Textfeld id={id} rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Feld>
        <Feld label="Ihr Name" hinweis="Freiwillig. Wenn Sie ihn nennen, sehen wir, von wem die Bewertung kommt.">
          {(id) => <Eingabe id={id} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="max-w-sm" />}
        </Feld>

        {(fehler || abgeben.isError) && <Meldung variante="fehler">{fehler ?? abgeben.error?.message}</Meldung>}
        <div>
          <Knopf type="submit" laedt={abgeben.isPending}>
            Bewertung absenden
          </Knopf>
        </div>
      </form>
    </section>
  )
}

function Dank({ betrieb, sterne, googleUrl, token }: { betrieb: string; sterne: number; googleUrl: string | null; token: string }) {
  const [laedt, setLaedt] = useState(false)
  const erlaubt = googleAdresseErlaubt(googleUrl)

  async function zuGoogle() {
    if (!googleAdresseErlaubt(googleUrl)) return
    setLaedt(true)
    // Das Fenster muss im Klick aufgehen, sonst blockt es der Browser. Ziel kommt danach.
    const fenster = window.open('', '_blank')
    if (fenster) fenster.opener = null
    try {
      await Promise.race([supabase.rpc('portal_bewertung_google', { p_token: token }), new Promise((fertig) => setTimeout(fertig, 3000))])
    } catch {
      // Die Zählung ist nebensächlich. Der Weg zu Google soll nicht daran scheitern.
    }
    if (fenster) fenster.location.href = googleUrl
    else window.location.assign(googleUrl)
    setLaedt(false)
  }

  return (
    <section className="mx-auto max-w-xl rounded-karte border border-linie bg-white p-6 text-center shadow-karte sm:p-10" aria-labelledby="dank-titel">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-erfolg-tint">
        <Heart className="h-6 w-6 text-erfolg" strokeWidth={1.7} />
      </div>
      <h1 id="dank-titel" className="text-[26px]">
        Vielen Dank für Ihre Bewertung.
      </h1>
      <div className="mt-3 flex justify-center">
        <Sterne wert={sterne} />
      </div>
      <p className="mt-3 text-grau">{betrieb} freut sich über Ihre Rückmeldung.</p>
      {erlaubt && (
        <div className="mt-6 border-t border-linie pt-6">
          <p className="text-grau">Wenn Sie mögen, helfen Sie uns auch bei Google. Das dauert eine Minute.</p>
          <Knopf className="mt-3" onClick={() => void zuGoogle()} laedt={laedt}>
            <ExternalLink className="h-4 w-4" />
            Auch bei Google bewerten
          </Knopf>
        </div>
      )}
    </section>
  )
}
