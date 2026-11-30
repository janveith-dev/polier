import { useEffect, useState, type FormEvent } from 'react'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { AuthRahmen } from '#/components/auth-rahmen'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { supabase } from '#/lib/supabase'
import { GEWERKE, kontextAbfrage, type Gewerk } from '#/lib/kontext'

// Onboarding für angemeldete Nutzer ohne Betrieb: nach der E-Mail-Bestätigung
// oder wenn die Registrierung unterbrochen wurde.
export const Route = createFileRoute('/willkommen')({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) throw redirect({ to: '/login' })
    const kontext = await context.queryClient.fetchQuery({ ...kontextAbfrage, staleTime: 0 })
    if (kontext) throw redirect({ to: '/dashboard' })
  },
  head: () => ({ meta: [{ title: 'Willkommen – Polier' }] }),
  component: Willkommen,
})

function Willkommen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [werte, setWerte] = useState({ vorname: '', nachname: '', betrieb: '', gewerk: 'maler' as Gewerk, quelle: undefined as string | undefined })
  const [fehler, setFehler] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      const m = (data.user?.user_metadata ?? {}) as Record<string, string | undefined>
      setWerte((alt) => ({
        vorname: m.vorname ?? alt.vorname,
        nachname: m.nachname ?? alt.nachname,
        betrieb: m.betrieb ?? alt.betrieb,
        gewerk: m.gewerk && m.gewerk in GEWERKE ? (m.gewerk as Gewerk) : alt.gewerk,
        quelle: m.quelle,
      }))
    })
  }, [])

  async function anlegen(e: FormEvent) {
    e.preventDefault()
    setLaedt(true)
    setFehler(null)
    const { error } = await supabase.rpc('betrieb_anlegen', {
      p_name: werte.betrieb.trim(),
      p_gewerk: werte.gewerk,
      p_vorname: werte.vorname.trim(),
      p_nachname: werte.nachname.trim(),
      p_quelle: werte.quelle,
    })
    if (error) {
      setLaedt(false)
      setFehler(error.message)
      return
    }
    await queryClient.invalidateQueries({ queryKey: kontextAbfrage.queryKey })
    await navigate({ to: '/dashboard' })
  }

  return (
    <AuthRahmen
      titel="Willkommen bei Polier."
      text="Noch drei Angaben, dann startet dein Test."
      fuss={
        <button className="font-semibold text-grau hover:text-graphit" onClick={() => void supabase.auth.signOut().then(() => navigate({ to: '/login' }))}>
          Abmelden
        </button>
      }
    >
      <form onSubmit={anlegen} className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Feld label="Vorname" pflicht>
          {(id) => <Eingabe id={id} required value={werte.vorname} onChange={(e) => setWerte({ ...werte, vorname: e.target.value })} />}
        </Feld>
        <Feld label="Nachname">{(id) => <Eingabe id={id} value={werte.nachname} onChange={(e) => setWerte({ ...werte, nachname: e.target.value })} />}</Feld>
        <Feld label="Betrieb" pflicht className="col-span-2">
          {(id) => <Eingabe id={id} required placeholder="z. B. Malermeister Kett" value={werte.betrieb} onChange={(e) => setWerte({ ...werte, betrieb: e.target.value })} />}
        </Feld>
        <Feld label="Gewerk" className="col-span-2">
          {(id) => (
            <Auswahl id={id} value={werte.gewerk} onChange={(e) => setWerte({ ...werte, gewerk: e.target.value as Gewerk })}>
              {(Object.keys(GEWERKE) as Gewerk[]).map((g) => (
                <option key={g} value={g}>
                  {GEWERKE[g].name}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        {fehler && (
          <Meldung variante="fehler" className="col-span-2">
            {fehler}
          </Meldung>
        )}
        <Knopf type="submit" laedt={laedt} className="col-span-2">
          Betrieb anlegen und Test starten
        </Knopf>
      </form>
    </AuthRahmen>
  )
}
