import { useState, type FormEvent } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthRahmen } from '#/components/auth-rahmen'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { supabase } from '#/lib/supabase'

export const Route = createFileRoute('/login')({
  validateSearch: (s: Record<string, unknown>): { weiter?: string } => ({
    // Nur interne Ziele, damit der Link nicht auf fremde Seiten umleiten kann.
    weiter: typeof s.weiter === 'string' && s.weiter.startsWith('/') && !s.weiter.startsWith('//') ? s.weiter : undefined,
  }),
  head: () => ({ meta: [{ title: 'Anmelden – Polier' }] }),
  component: Login,
})

function Login() {
  const { weiter } = Route.useSearch()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)

  async function anmelden(e: FormEvent) {
    e.preventDefault()
    setLaedt(true)
    setFehler(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: passwort })
    setLaedt(false)
    if (error) {
      setFehler(
        /confirm/i.test(error.message)
          ? 'Bitte bestätige zuerst deine E-Mail-Adresse. Der Link steht in der Mail von uns.'
          : 'E-Mail oder Passwort stimmen nicht.',
      )
      return
    }
    if (weiter) await navigate({ href: weiter })
    else await navigate({ to: '/dashboard' })
  }

  return (
    <AuthRahmen
      titel="Anmelden"
      text="Schön, dass du da bist."
      fuss={
        <>
          Noch kein Konto?{' '}
          <Link to="/registrieren" className="font-semibold text-signal-hover hover:underline">
            30 Tage kostenlos testen
          </Link>
        </>
      }
    >
      <form onSubmit={anmelden} className="flex flex-col gap-4">
        <Feld label="E-Mail">
          {(id) => <Eingabe id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Feld>
        <Feld label="Passwort">
          {(id) => (
            <Eingabe id={id} type="password" autoComplete="current-password" required value={passwort} onChange={(e) => setPasswort(e.target.value)} />
          )}
        </Feld>
        {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
        <Knopf type="submit" laedt={laedt}>
          Anmelden
        </Knopf>
        <Link to="/passwort-vergessen" className="text-center text-sm font-semibold text-grau hover:text-graphit">
          Passwort vergessen?
        </Link>
      </form>
    </AuthRahmen>
  )
}
