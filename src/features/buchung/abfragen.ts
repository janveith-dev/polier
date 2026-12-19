import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { mailAutomatikAbfrage, mailBereitAbfrage } from '#/features/mail/abfragen'
import { useKontext } from '#/lib/kontext'
import { daten, fehlertext, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'

export type Buchungsseite = Zeile<'buchungsseiten'>
export type Terminart = Zeile<'terminarten'>
export type Buchung = Zeile<'buchungen'>

/** Öffentliche Adresse der Buchungsseite. */
export function buchungsAdresse(slug: string): string {
  return `${window.location.origin}/termin/${slug}`
}

/** Die Buchungsseite des Betriebs, null solange sie nicht eingerichtet ist. */
export const buchungsseiteAbfrage = queryOptions({
  queryKey: ['buchung', 'seite'],
  queryFn: async (): Promise<Buchungsseite | null> => {
    const antwort = await supabase.from('buchungsseiten').select('*').maybeSingle()
    if (antwort.error) throw new Error(antwort.error.message)
    return antwort.data
  },
})

export const terminartenAbfrage = queryOptions({
  queryKey: ['buchung', 'terminarten'],
  queryFn: async () => daten(await supabase.from('terminarten').select('*').order('sortierung').order('bezeichnung')),
})

export const buchungenAbfrage = queryOptions({
  queryKey: ['buchung', 'buchungen'],
  queryFn: async () => daten(await supabase.from('buchungen').select('*').order('beginn', { ascending: false }).limit(300)),
})

/** Die gebuchte Online-Buchung hinter einem Termin der Plantafel, null wenn es keine gibt. */
export const buchungZuTerminAbfrage = (terminId: string) =>
  queryOptions({
    queryKey: ['buchung', 'termin', terminId],
    queryFn: async (): Promise<{ id: string; email: string | null; beginn: string } | null> => {
      const antwort = await supabase.from('buchungen').select('id, email, beginn').eq('termin_id', terminId).eq('status', 'gebucht').maybeSingle()
      // Wer keine Buchungen lesen darf, sieht hier schlicht keine.
      return antwort.error ? null : antwort.data
    },
  })

export interface TerminMails {
  /** Versand und Zeitplan sind in dieser Installation eingerichtet. */
  moeglich: boolean
  /** Dem Betrieb fehlt die E-Mail-Adresse, an die Antworten gehen. */
  adresseFehlt: boolean
  /** Polier schreibt den Kunden wirklich: eingerichtet, eingeschaltet, Adresse da, Betrieb nicht im Lesemodus. */
  an: boolean
  laedt: boolean
}

/** Ob Polier dem Kunden zu Online-Terminen schreibt. Die Regeln entsprechen intern.termin_mails_an in der Datenbank. */
export function useTerminMails(): TerminMails {
  const { betrieb, abo } = useKontext()
  const bereit = useQuery(mailBereitAbfrage)
  const automatik = useQuery(mailAutomatikAbfrage)
  const seite = useQuery(buchungsseiteAbfrage)
  const moeglich = bereit.data === true && automatik.data === true
  const adresseFehlt = (betrieb.email ?? '').trim() === ''
  return { moeglich, adresseFehlt, an: moeglich && !adresseFehlt && abo.schreibbar && seite.data?.mails_an === true, laedt: bereit.isPending || automatik.isPending || seite.isPending }
}

function meldung(fehler: { message: string } | null): never {
  const text = fehler?.message ?? ''
  if (/duplicate key/i.test(text) && /slug/i.test(text)) throw new Error('Der Kurzname ist schon vergeben.')
  throw new Error(text)
}

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['buchung'] })
}

export function useBuchungsseiteSpeichern() {
  const auffrischen = useAuffrischen()
  const { betrieb } = useKontext()
  return useMutation({
    mutationFn: async ({ neu, werte }: { neu: boolean; werte: Neu<'buchungsseiten'> | Aenderung<'buchungsseiten'> }) => {
      const antwort = neu
        ? await supabase.from('buchungsseiten').insert(werte as Neu<'buchungsseiten'>).select().single()
        : await supabase.from('buchungsseiten').update(werte as Aenderung<'buchungsseiten'>).eq('betrieb_id', betrieb.id).select().single()
      if (antwort.error) meldung(antwort.error)
      return antwort.data
    },
    onSuccess: auffrischen,
  })
}

export function useTerminartSpeichern() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'terminarten'> }) =>
      id
        ? daten(await supabase.from('terminarten').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('terminarten').insert(werte).select().single()),
    onSuccess: auffrischen,
  })
}

export function useTerminartLoeschen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('terminarten').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}

export function useTerminartAktiv() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, aktiv }: { id: string; aktiv: boolean }) => daten(await supabase.from('terminarten').update({ aktiv }).eq('id', id).select('id').single()),
    onSuccess: auffrischen,
  })
}

export function useBuchungAbsagen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const antwort = await supabase.rpc('buchung_absagen', { p_buchung_id: id })
      if (antwort.error) throw new Error(fehlertext(antwort.error.message))
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['buchung'] }),
        queryClient.invalidateQueries({ queryKey: ['termine'] }),
        queryClient.invalidateQueries({ queryKey: ['planung'] }),
        queryClient.invalidateQueries({ queryKey: ['mail', 'postausgang'] }),
      ]),
  })
}
