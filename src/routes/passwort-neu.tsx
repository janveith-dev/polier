import { useState, type FormEvent } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthRahmen } from '#/components/auth-rahmen'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { supabase } from '#/lib/supabase'

// Ziel des Links aus der Passwort-Mail. Supabase meldet den Nutzer über das
// Token in der Adresse an, danach darf er das Passwort setzen.
export const Route = createFileRoute('/passwort-neu')({
  ssr: false,
  head: () => ({ meta: [{ title: 'Neues Passwort – Polier' }] }),
  component: PasswortNeu,
})

function PasswortNeu() {
  const navigate = useNavigate()
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)

  async function speichern(e: FormEvent) {
    e.preventDefault()
    if (passwort.length < 10) {
      setFehler('Das Passwort braucht mindestens 10 Zeichen.')
      return
    }
    setLaedt(true)
    const { error } = await supabase.auth.updateUser({ password: passwort })
    setLaedt(false)
    if (error) {
      setFehler(/session/i.test(error.message) ? 'Der Link ist abgelaufen. Fordere einen neuen an.' : error.message)
      return
    }
    await navigate({ to: '/dashboard' })
  }

  return (
    <AuthRahmen titel="Neues Passwort" text="Wähle ein Passwort mit mindestens 10 Zeichen.">
      <form onSubmit={speichern} className="flex flex-col gap-4">
        <Feld label="Neues Passwort">
          {(id) => <Eingabe id={id} type="password" required autoComplete="new-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />}
        </Feld>
        {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
        <Knopf type="submit" laedt={laedt}>
          Passwort speichern
        </Knopf>
      </form>
    </AuthRahmen>
  )
}
