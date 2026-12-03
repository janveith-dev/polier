import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, fehlertext, supabase, type Aenderung, type Neu } from '#/lib/supabase'
import { isoDatum } from '#/lib/format'

async function ladeZeiten(von: Date, bis: Date, mitarbeiterId: string | null) {
  let abfrage = supabase
    .from('zeiten')
    .select('*, auftraege(id, nummer, titel), mitarbeiter!zeiten_mitarbeiter_fkey(id, vorname, nachname, farbe)')
    .gte('beginn', von.toISOString())
    .lt('beginn', bis.toISOString())
    .order('beginn', { ascending: false })
  if (mitarbeiterId) abfrage = abfrage.eq('mitarbeiter_id', mitarbeiterId)
  return daten(await abfrage)
}

export type Zeit = Awaited<ReturnType<typeof ladeZeiten>>[number]

/** Zeiten, die im Zeitraum [von, bis) beginnen. Ohne Mitarbeiter: alle, die der Nutzer sehen darf. */
export const zeitenAbfrage = (von: Date, bis: Date, mitarbeiterId: string | null) =>
  queryOptions({
    queryKey: ['zeiten', 'zeitraum', isoDatum(von), isoDatum(bis), mitarbeiterId ?? 'alle'],
    queryFn: () => ladeZeiten(von, bis, mitarbeiterId),
  })

/** Die laufende Stempeluhr eines Mitarbeiters, falls eine läuft. */
export const laufendeUhrAbfrage = (mitarbeiterId: string) =>
  queryOptions({
    queryKey: ['zeiten', 'laufend', mitarbeiterId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('zeiten')
        .select('*, auftraege(id, nummer, titel)')
        .eq('mitarbeiter_id', mitarbeiterId)
        .is('ende', null)
        .maybeSingle()
      if (error) throw new Error(fehlertext(error.message))
      return data
    },
  })

function zeitFehler(e: unknown): Error {
  const meldung = e instanceof Error ? e.message : String(e)
  // daten() übersetzt den Unique-Verstoß bereits; bei Zeiten kann das nur die laufende Uhr sein.
  if (/zeiten_eine_laufende_uhr|Diesen Eintrag gibt es schon/.test(meldung)) return new Error('Für diese Person läuft schon eine Uhr. Stoppe sie zuerst.')
  if (/zeiten_check/.test(meldung)) return new Error('Das Ende muss nach dem Beginn liegen.')
  return e instanceof Error ? e : new Error(meldung)
}

export function useUhrStarten() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ auftragId }: { auftragId: string | null }) => {
      try {
        return daten(await supabase.from('zeiten').insert({ auftrag_id: auftragId, beginn: new Date().toISOString() }).select('id').single())
      } catch (e) {
        throw zeitFehler(e)
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['zeiten'] }),
  })
}

export function useZeitSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'zeiten'> | Aenderung<'zeiten'> }) => {
      try {
        return id
          ? daten(await supabase.from('zeiten').update(werte).eq('id', id).select('id').single())
          : daten(await supabase.from('zeiten').insert(werte as Neu<'zeiten'>).select('id').single())
      } catch (e) {
        throw zeitFehler(e)
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zeiten'] }),
  })
}

export function useZeitLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('zeiten').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zeiten'] }),
  })
}
