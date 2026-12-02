import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, fehlertext, supabase, type Neu, type Zeile } from '#/lib/supabase'

export type Subunternehmer = Zeile<'subunternehmer'>
export type Nachweis = Zeile<'subunternehmer_nachweise'>
export type Einsatz = Zeile<'subunternehmer_einsaetze'>

export const EINSATZ_STATUS = {
  geplant: { label: 'Geplant', variante: 'stahl' },
  laufend: { label: 'Laufend', variante: 'signal' },
  abgeschlossen: { label: 'Abgeschlossen', variante: 'erfolg' },
} as const

/** Alle Subunternehmer mit den Feldern der Nachweise, die für die Ampel nötig sind. */
export const subunternehmerAbfrage = queryOptions({
  queryKey: ['subunternehmer', 'liste'],
  queryFn: async () =>
    daten(await supabase.from('subunternehmer').select('*, subunternehmer_nachweise(id, art, gueltig_bis)').order('name')),
})

export const subunternehmerEinzelAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['subunternehmer', id],
    queryFn: async () => daten(await supabase.from('subunternehmer').select('*').eq('id', id).single()),
  })

export const subunternehmerAuswahlAbfrage = queryOptions({
  queryKey: ['subunternehmer', 'auswahl'],
  queryFn: async () => daten(await supabase.from('subunternehmer').select('id, name, gewerk, aktiv').order('name')),
})

export const nachweiseAbfrage = (subId: string) =>
  queryOptions({
    queryKey: ['subunternehmer', subId, 'nachweise'],
    queryFn: async () => daten(await supabase.from('subunternehmer_nachweise').select('*').eq('subunternehmer_id', subId).order('gueltig_bis', { nullsFirst: false })),
  })

const EINSATZ_SELECT = '*, auftraege(id, nummer, titel), subunternehmer(id, name)'

export const einsaetzeVonSubAbfrage = (subId: string) =>
  queryOptions({
    queryKey: ['subunternehmer', subId, 'einsaetze'],
    queryFn: async () =>
      daten(await supabase.from('subunternehmer_einsaetze').select(EINSATZ_SELECT).eq('subunternehmer_id', subId).order('erstellt_am', { ascending: false })),
  })

export const einsaetzeVonAuftragAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['subunternehmer', 'auftrag', auftragId, 'einsaetze'],
    queryFn: async () =>
      daten(await supabase.from('subunternehmer_einsaetze').select(EINSATZ_SELECT).eq('auftrag_id', auftragId).order('erstellt_am', { ascending: false })),
  })

export type EinsatzMitBezug = Einsatz & {
  auftraege: { id: string; nummer: string | null; titel: string } | null
  subunternehmer: { id: string; name: string } | null
}

function useAlleInvalidieren() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['subunternehmer'] })
}

export function useSubunternehmerSpeichern() {
  const invalidieren = useAlleInvalidieren()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'subunternehmer'> }) =>
      id
        ? daten(await supabase.from('subunternehmer').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('subunternehmer').insert(werte).select().single()),
    onSuccess: invalidieren,
  })
}

export function useSubunternehmerLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('subunternehmer').delete().eq('id', id).select('id')
      if (error) {
        if (/subunternehmer_einsaetze_sub_fkey/.test(error.message)) {
          throw new Error('Für diesen Subunternehmer gibt es Einsätze. Setz ihn auf inaktiv, statt ihn zu löschen.')
        }
        throw new Error(fehlertext(error.message))
      }
      return data
    },
    onSuccess: (_, id) =>
      // Die Detailseite ist noch offen: ihre Abfragen nicht neu laden, sie fände nichts mehr.
      queryClient.invalidateQueries({ queryKey: ['subunternehmer'], predicate: (q) => !q.queryKey.includes(id) }),
  })
}

export function useNachweisSpeichern() {
  const invalidieren = useAlleInvalidieren()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'subunternehmer_nachweise'> }) =>
      id
        ? daten(await supabase.from('subunternehmer_nachweise').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('subunternehmer_nachweise').insert(werte).select().single()),
    onSuccess: invalidieren,
  })
}

export function useNachweisLoeschen() {
  const invalidieren = useAlleInvalidieren()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('subunternehmer_nachweise').delete().eq('id', id).select('id')),
    onSuccess: invalidieren,
  })
}

export function useEinsatzSpeichern() {
  const invalidieren = useAlleInvalidieren()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'subunternehmer_einsaetze'> }) =>
      id
        ? daten(await supabase.from('subunternehmer_einsaetze').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('subunternehmer_einsaetze').insert(werte).select().single()),
    onSuccess: invalidieren,
  })
}

export function useEinsatzLoeschen() {
  const invalidieren = useAlleInvalidieren()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('subunternehmer_einsaetze').delete().eq('id', id).select('id')),
    onSuccess: invalidieren,
  })
}
