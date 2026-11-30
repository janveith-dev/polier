import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { datum, tageBis } from '#/lib/format'
import { daten, supabase, type Neu } from '#/lib/supabase'

async function vertraegeLaden() {
  return daten(
    await supabase
      .from('wartungsvertraege')
      .select('*, kunden(id, anzeigename, ort), objekte(bezeichnung), anlagen(bezeichnung, seriennummer)')
      .order('naechste_faelligkeit'),
  )
}
export type Vertrag = Awaited<ReturnType<typeof vertraegeLaden>>[number]

export const vertraegeAbfrage = queryOptions({ queryKey: ['wartungsvertraege'], queryFn: vertraegeLaden })

async function anlagenLaden() {
  return daten(await supabase.from('anlagen').select('*, kunden(id, anzeigename), objekte(bezeichnung)').order('bezeichnung'))
}
export type Anlage = Awaited<ReturnType<typeof anlagenLaden>>[number]

export const anlagenAbfrage = queryOptions({ queryKey: ['anlagen'], queryFn: anlagenLaden })

export const wartungenAbfrage = (vertragId: string) =>
  queryOptions({
    queryKey: ['wartungen', vertragId],
    queryFn: async () =>
      daten(await supabase.from('wartungen').select('*, mitarbeiter(vorname, nachname)').eq('vertrag_id', vertragId).order('datum', { ascending: false })),
  })

async function gewaehrleistungenLaden() {
  return daten(
    await supabase
      .from('auftraege')
      .select('id, nummer, titel, abnahme_am, gewaehrleistung_grundlage, gewaehrleistung_ende, kunden(id, anzeigename)')
      .not('abnahme_am', 'is', null)
      .order('gewaehrleistung_ende'),
  )
}
export type Gewaehrleistung = Awaited<ReturnType<typeof gewaehrleistungenLaden>>[number]

export const gewaehrleistungenAbfrage = queryOptions({ queryKey: ['auftraege', 'gewaehrleistung'], queryFn: gewaehrleistungenLaden })

export function useVertragSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'wartungsvertraege'> }) =>
      id
        ? daten(await supabase.from('wartungsvertraege').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('wartungsvertraege').insert(werte).select('id').single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] }),
  })
}

export function useVertragLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('wartungsvertraege').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] }),
  })
}

/** Trägt eine durchgeführte Wartung ein. Die Datenbank schiebt die Fälligkeit des Vertrags um das Intervall weiter. */
export function useWartungErledigen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: { vertrag_id: string; datum: string; notiz: string | null }) =>
      daten(await supabase.from('wartungen').insert(werte).select('id').single()),
    onSuccess: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] }), queryClient.invalidateQueries({ queryKey: ['wartungen'] })]),
  })
}

export function useAnlageSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'anlagen'> }) =>
      id
        ? daten(await supabase.from('anlagen').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('anlagen').insert(werte).select('id').single()),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['anlagen'] }), queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] })]),
  })
}

export function useAnlageLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('anlagen').delete().eq('id', id).select('id')),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['anlagen'] }), queryClient.invalidateQueries({ queryKey: ['wartungsvertraege'] })]),
  })
}

export interface Ampel {
  variante: BadgeVariante
  text: string
  /** 0 = dringend, 1 = bald, 2 = Zeit */
  stufe: 0 | 1 | 2
}

/** Fälligkeit einer Wartung: überfällig, in den nächsten 30 Tagen, später. */
export function wartungAmpel(faelligAm: string): Ampel {
  const tage = tageBis(faelligAm) ?? 0
  if (tage < 0) return { variante: 'fehler', stufe: 0, text: tage === -1 ? 'Seit gestern überfällig' : `Seit ${-tage} Tagen überfällig` }
  if (tage === 0) return { variante: 'hinweis', stufe: 1, text: 'Heute fällig' }
  if (tage === 1) return { variante: 'hinweis', stufe: 1, text: 'Morgen fällig' }
  if (tage <= 30) return { variante: 'hinweis', stufe: 1, text: `In ${tage} Tagen` }
  return { variante: 'neutral', stufe: 2, text: datum(faelligAm) }
}

/** Gewährleistung: abgelaufen, läuft in unter 90 Tagen ab, läuft. */
export function gewaehrleistungAmpel(endeAm: string | null): Ampel {
  const tage = tageBis(endeAm)
  if (tage === null) return { variante: 'neutral', stufe: 2, text: 'Ohne Frist' }
  if (tage < 0) return { variante: 'neutral', stufe: 2, text: 'Abgelaufen' }
  if (tage < 90) return { variante: 'hinweis', stufe: 0, text: tage === 0 ? 'Endet heute' : `Noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'}` }
  const jahre = Math.floor(tage / 365)
  const monate = Math.floor((tage % 365) / 30)
  return {
    variante: 'erfolg',
    stufe: 1,
    text: jahre > 0 ? `Noch ${jahre} ${jahre === 1 ? 'Jahr' : 'Jahre'}${monate > 0 ? `, ${monate} Mon.` : ''}` : `Noch ${Math.max(monate, 3)} Monate`,
  }
}

export function intervallText(monate: number): string {
  if (monate === 12) return 'jährlich'
  if (monate === 6) return 'halbjährlich'
  if (monate === 3) return 'vierteljährlich'
  if (monate === 1) return 'monatlich'
  if (monate % 12 === 0) return `alle ${monate / 12} Jahre`
  return `alle ${monate} Monate`
}
