import { useState } from 'react'
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Ban, CalendarCheck, CalendarX2, MapPin } from 'lucide-react'
import { Meldung } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { Hinweisseite, Rahmen } from '#/features/portal/rahmen'
import { supabase } from '#/lib/supabase'
import { Kontaktzeile } from './termin-seite'
import { buchungAnsichtAbfrage } from './oeffentlich'
import { berlinTagLang, berlinUhr } from './zeiten'

/** Termin ansehen und absagen, über den Link aus der Bestätigung. */
export function BuchungVerwalten({ token }: { token: string }) {
  const queryClient = useQueryClient()
  const { data: b } = useSuspenseQuery(buchungAnsichtAbfrage(token))
  const [rueckfrage, setRueckfrage] = useState(false)

  const absagen = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('buchung_stornieren', { p_token: token })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      setRueckfrage(false)
      return queryClient.invalidateQueries({ queryKey: ['buchung-ansicht', token] })
    },
    onError: () => setRueckfrage(false),
  })

  if (!b) {
    return (
      <Rahmen>
        <Hinweisseite
          titel="Dieser Link ist nicht gültig."
          text="Vielleicht fehlt ein Stück der Adresse. Bitte öffnen Sie den Link noch einmal aus Ihrer Bestätigung oder wenden Sie sich an den Betrieb."
        />
      </Rahmen>
    )
  }

  const abgesagt = b.status === 'storniert'
  const vorbei = !abgesagt && !b.stornierbar

  return (
    <Rahmen betrieb={b.betrieb.name}>
      <section className="mx-auto max-w-xl rounded-karte border border-linie bg-white p-5 shadow-karte sm:p-8" aria-labelledby="verwalten-titel">
        <div className="flex items-start gap-3">
          <div className={abgesagt ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-beton' : 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-erfolg-tint'}>
            {abgesagt ? <CalendarX2 className="h-5 w-5 text-grau" strokeWidth={1.7} /> : <CalendarCheck className="h-5 w-5 text-erfolg" strokeWidth={1.7} />}
          </div>
          <div className="min-w-0">
            <h1 id="verwalten-titel" className="text-[24px]">
              {abgesagt ? 'Dieser Termin ist abgesagt.' : vorbei ? 'Dieser Termin hat stattgefunden.' : 'Ihr Termin'}
            </h1>
            <p className="text-grau">{b.name}</p>
          </div>
        </div>

        <div className={abgesagt ? 'mt-5 rounded-kachel bg-beton p-4 text-grau' : 'mt-5 rounded-kachel bg-beton p-4'}>
          <p className={abgesagt ? 'font-semibold line-through' : 'font-semibold'}>{b.bezeichnung}</p>
          <p className={abgesagt ? 'line-through' : undefined}>{berlinTagLang(b.beginn)}</p>
          <p className={abgesagt ? 'zahl line-through' : 'zahl'}>
            {berlinUhr(b.beginn)} bis {berlinUhr(b.ende)} Uhr
          </p>
          {b.adresse && (
            <p className="mt-2 flex items-start gap-1.5 text-[15px]">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
              <span>{b.adresse}</span>
            </p>
          )}
        </div>

        {absagen.isError && (
          <Meldung variante="fehler" className="mt-4">
            {absagen.error.message}
          </Meldung>
        )}
        {absagen.isSuccess && abgesagt && (
          <Meldung variante="erfolg" className="mt-4">
            Ihr Termin ist abgesagt. {b.betrieb.name} ist informiert.
          </Meldung>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          {b.stornierbar && (
            <Knopf variante="gefahr" onClick={() => setRueckfrage(true)}>
              <Ban className="h-4 w-4" />
              Termin absagen
            </Knopf>
          )}
          {b.slug && (abgesagt || b.stornierbar) && (
            <KnopfLink to="/termin/$slug" params={{ slug: b.slug }} variante={abgesagt ? 'primaer' : 'sekundaer'}>
              Neuen Termin buchen
            </KnopfLink>
          )}
        </div>
        <Kontaktzeile betrieb={b.betrieb} />
      </section>

      <Bestaetigen
        offen={rueckfrage}
        onOffen={setRueckfrage}
        titel="Termin absagen?"
        text={`Der Termin am ${berlinTagLang(b.beginn)} um ${berlinUhr(b.beginn)} Uhr entfällt. Sie können danach jederzeit einen neuen buchen.`}
        aktion="Ja, absagen"
        gefahr
        laedt={absagen.isPending}
        onBestaetigt={() => absagen.mutate()}
      />
    </Rahmen>
  )
}
