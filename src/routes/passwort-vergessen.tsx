import { useState, type FormEvent } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { AuthRahmen } from '#/components/auth-rahmen'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { supabase } from '#/lib/supabase'

export const Route = createFileRoute('/passwort-vergessen')({
  head: () => ({ meta: [{ title: 'Passwort vergessen – Polier' }] }),
  component: PasswortVergessen,
})

function PasswortVergessen() {
  const [email, setEmail] = useState('')
  const [gesendet, setGesendet] = useState(false)
  const [laedt, setLaedt] = useState(false)

  async function senden(e: FormEvent) {
    e.preventDefault()
    setLaedt(true)
    // Die Antwort ist immer gleich, damit niemand herausfindet, welche Adressen ein Konto haben.
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/passwort-neu` })
    setLaedt(false)
    setGesendet(true)
  }

  return (
    <AuthRahmen
      titel="Passwort vergessen"
      text="Wir schicken dir einen Link, mit dem du ein neues Passwort setzt."
      fuss={
        <Link to="/login" className="font-semibold text-signal-hover hover:underline">
          Zurück zur Anmeldung
        </Link>
      }
    >
      {gesendet ? (
        <Meldung variante="erfolg">Wenn es zu dieser Adresse ein Konto gibt, ist die Mail unterwegs. Schau auch im Spam-Ordner nach.</Meldung>
      ) : (
        <form onSubmit={senden} className="flex flex-col gap-4">
          <Feld label="E-Mail">
            {(id) => <Eingabe id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Feld>
          <Knopf type="submit" laedt={laedt}>
            Link schicken
          </Knopf>
        </form>
      )}
    </AuthRahmen>
  )
}
