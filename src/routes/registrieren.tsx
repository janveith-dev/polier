import { useState, type FormEvent } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { MailCheck } from 'lucide-react'
import { AuthRahmen } from '#/components/auth-rahmen'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { supabase } from '#/lib/supabase'
import { GEWERKE, kontextAbfrage, type Gewerk } from '#/lib/kontext'

export const Route = createFileRoute('/registrieren')({
  validateSearch: (s: Record<string, unknown>): { quelle?: string } => ({
    quelle: typeof s.quelle === 'string' ? s.quelle.slice(0, 40) : undefined,
  }),
  head: () => ({ meta: [{ title: '30 Tage kostenlos testen – Polier' }] }),
  component: Registrieren,
})

function Registrieren() {
  const { quelle } = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [werte, setWerte] = useState({
    vorname: '',
    nachname: '',
    betrieb: '',
    gewerk: (quelle === 'maler' ? 'maler' : 'maler') as Gewerk,
    email: '',
    passwort: '',
  })
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [bestaetigen, setBestaetigen] = useState(false)
  const setze = (name: keyof typeof werte) => (e: { target: { value: string } }) => setWerte((alt) => ({ ...alt, [name]: e.target.value }))

  async function registrieren(e: FormEvent) {
    e.preventDefault()
    if (werte.passwort.length < 10) {
      setFehler('Das Passwort braucht mindestens 10 Zeichen.')
      return
    }
    setLaedt(true)
    setFehler(null)
    const { data, error } = await supabase.auth.signUp({
      email: werte.email.trim(),
      password: werte.passwort,
      options: {
        // Die Angaben reisen mit dem Konto, damit das Onboarding nach der
        // E-Mail-Bestätigung dort weitermacht, wo es hier aufgehört hat.
        data: { vorname: werte.vorname.trim(), nachname: werte.nachname.trim(), betrieb: werte.betrieb.trim(), gewerk: werte.gewerk, quelle },
        emailRedirectTo: `${window.location.origin}/willkommen`,
      },
    })
    if (error) {
      setLaedt(false)
      setFehler(/already registered/i.test(error.message) ? 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.' : error.message)
      return
    }
    if (!data.session) {
      setLaedt(false)
      setBestaetigen(true)
      return
    }
    // Wer per Einladung kommt, gehört schon zu einem Betrieb.
    const kontext = await queryClient.fetchQuery({ ...kontextAbfrage, staleTime: 0 })
    if (!kontext) {
      const anlage = await supabase.rpc('betrieb_anlegen', {
        p_name: werte.betrieb.trim(),
        p_gewerk: werte.gewerk,
        p_vorname: werte.vorname.trim(),
        p_nachname: werte.nachname.trim(),
        p_quelle: quelle,
      })
      if (anlage.error) {
        setLaedt(false)
        setFehler(anlage.error.message)
        return
      }
      await queryClient.invalidateQueries({ queryKey: kontextAbfrage.queryKey })
    }
    await navigate({ to: '/dashboard' })
  }

  if (bestaetigen) {
    return (
      <AuthRahmen titel="Fast geschafft." text="Wir haben dir eine Mail geschickt.">
        <Meldung variante="stahl" className="flex gap-3">
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-stahl" strokeWidth={1.7} />
          <span>
            Klick auf den Link in der Mail an <strong>{werte.email}</strong>. Danach richten wir deinen Betrieb ein und dein Test startet.
          </span>
        </Meldung>
      </AuthRahmen>
    )
  }

  return (
    <AuthRahmen
      titel="30 Tage kostenlos testen"
      text="Ohne Zahlungsmittel. Endet automatisch. Alle Module sind dabei."
      fuss={
        <>
          Schon ein Konto?{' '}
          <Link to="/login" className="font-semibold text-signal-hover hover:underline">
            Anmelden
          </Link>
        </>
      }
    >
      <form onSubmit={registrieren} className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Feld label="Vorname" pflicht>
          {(id) => <Eingabe id={id} required autoComplete="given-name" value={werte.vorname} onChange={setze('vorname')} />}
        </Feld>
        <Feld label="Nachname" pflicht>
          {(id) => <Eingabe id={id} required autoComplete="family-name" value={werte.nachname} onChange={setze('nachname')} />}
        </Feld>
        <Feld label="Betrieb" pflicht className="col-span-2">
          {(id) => <Eingabe id={id} required autoComplete="organization" placeholder="z. B. Malermeister Kett" value={werte.betrieb} onChange={setze('betrieb')} />}
        </Feld>
        <Feld label="Gewerk" className="col-span-2">
          {(id) => (
            <Auswahl id={id} value={werte.gewerk} onChange={setze('gewerk')}>
              {(Object.keys(GEWERKE) as Gewerk[]).map((g) => (
                <option key={g} value={g}>
                  {GEWERKE[g].name}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label="E-Mail" pflicht className="col-span-2">
          {(id) => <Eingabe id={id} type="email" required autoComplete="email" value={werte.email} onChange={setze('email')} />}
        </Feld>
        <Feld label="Passwort" pflicht hinweis="Mindestens 10 Zeichen." className="col-span-2">
          {(id) => <Eingabe id={id} type="password" required autoComplete="new-password" value={werte.passwort} onChange={setze('passwort')} />}
        </Feld>
        {fehler && (
          <Meldung variante="fehler" className="col-span-2">
            {fehler}
          </Meldung>
        )}
        <Knopf type="submit" laedt={laedt} className="col-span-2">
          Test starten
        </Knopf>
        <p className="col-span-2 text-sm text-grau">
          Mit dem Start akzeptierst du die AGB und die Datenschutzhinweise von BidCraft. Nach 30 Tagen schaltet Polier in den Lesemodus, es wird nichts
          abgebucht.
        </p>
      </form>
    </AuthRahmen>
  )
}
