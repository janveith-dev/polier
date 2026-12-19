import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'
import { mailBereit, mailSenden, mailUebergeben, type MailEingabe } from './versand'

/** Ob Polier selbst verschicken kann. Solange nicht, bleiben Mailprogramm und WhatsApp. */
export const mailBereitAbfrage = queryOptions({
  queryKey: ['mail', 'bereit'],
  queryFn: () => mailBereit(supabase),
  staleTime: 10 * 60_000,
  retry: false,
})

/**
 * Ob diese Installation Mails von selbst verschicken kann, etwa die
 * Bestätigung zu einem Online-Termin. Dazu müssen in der Datenbank die Adresse
 * der App und die der Serverfunktion stehen.
 */
export const mailAutomatikAbfrage = queryOptions({
  queryKey: ['mail', 'automatik'],
  queryFn: async () => daten(await supabase.rpc('mail_automatik_bereit')) === true,
  staleTime: 10 * 60_000,
  retry: false,
})

export const postausgangAbfrage = queryOptions({
  queryKey: ['mail', 'postausgang'],
  queryFn: async () =>
    daten(
      await supabase
        .from('mails')
        .select('id, anlass, an, an_name, betreff, text, status, fehler, versuche, erstellt_am, abgeholt_am, gesendet_am, anhang_name, automatisch, mitarbeiter(vorname, nachname)')
        .order('erstellt_am', { ascending: false })
        .limit(100),
    ),
})

/** Die Mails zu einer Bestellung, neueste zuerst. Der Schlüssel hängt am Postausgang, damit ein Versand beide auffrischt. */
export const bestellMailsAbfrage = (bestellungId: string) =>
  queryOptions({
    queryKey: ['mail', 'postausgang', 'bestellung', bestellungId],
    queryFn: async () =>
      daten(
        await supabase
          .from('mails')
          .select('id, an, status, fehler, versuche, erstellt_am, abgeholt_am, gesendet_am, mitarbeiter(vorname, nachname)')
          .eq('bestellung_id', bestellungId)
          .order('erstellt_am', { ascending: false })
          .limit(20),
      ),
  })

export type PostausgangMail = Awaited<ReturnType<NonNullable<typeof postausgangAbfrage.queryFn>>>[number]

function useNachVersand() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['mail', 'postausgang'] })
    void queryClient.invalidateQueries({ queryKey: ['verlauf'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard', 'aktivitaeten'] })
  }
}

/** Merkt eine Mail vor und verschickt sie. */
export function useMailSenden() {
  const danach = useNachVersand()
  return useMutation({ mutationFn: (eingabe: MailEingabe) => mailSenden(supabase, eingabe), onSettled: danach })
}

/** Schickt eine Mail aus dem Postausgang noch einmal auf den Weg. */
export function useMailNochmal() {
  const danach = useNachVersand()
  return useMutation({ mutationFn: (mailId: string) => mailUebergeben(supabase, mailId), onSettled: danach })
}
