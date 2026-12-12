import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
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
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['buchung'] }), queryClient.invalidateQueries({ queryKey: ['termine'] }), queryClient.invalidateQueries({ queryKey: ['planung'] })]),
  })
}
