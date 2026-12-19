import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { startOfDay, subDays } from 'date-fns'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { datum, tageBis } from '#/lib/format'
import { daten, supabase, type Neu } from '#/lib/supabase'
import { TERMIN_RUECKBLICK_TAGE, geplanterTermin } from './planung'

async function vertraegeLaden() {
  // Termine nur, soweit sie noch ausstehen oder zu einer Wartung der letzten Tage gehören können.
  const ab = subDays(startOfDay(new Date()), TERMIN_RUECKBLICK_TAGE).toISOString()
  return daten(
    await supabase
      .from('wartungsvertraege')
      .select(
        // Die Mails sieht nur das Büro; für alle anderen bleibt die Liste leer.
        '*, kunden(id, anzeigename, ort), objekte(bezeichnung, strasse, plz, ort), anlagen(bezeichnung, seriennummer), termine(id, beginn, ende, notiz, termin_mitarbeiter(mitarbeiter_id)), wartungen(termin_id), mails(status, gesendet_am, stichtag)',
      )
      .gte('termine.beginn', ab)
      .eq('mails.anlass', 'wartung_erinnerung')
      .not('wartungen.termin_id', 'is', null)
      .order('naechste_faelligkeit'),
  )
}
export type Vertrag = Awaited<ReturnType<typeof vertraegeLaden>>[number]
export type VertragTermin = Vertrag['termine'][number]

/** Termine, zu denen die Wartung schon eingetragen ist. */
export const verbrauchteTermine = (v: Pick<Vertrag, 'wartungen'>): (string | null)[] => v.wartungen.map((w) => w.termin_id)

/** Der Termin in der Plantafel, der für diesen Vertrag noch aussteht. */
export const terminGeplant = (v: Pick<Vertrag, 'termine' | 'wartungen'>, jetzt: Date = new Date()): VertragTermin | null => geplanterTermin(v.termine, verbrauchteTermine(v), jetzt)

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
      daten(
        await supabase
          .from('wartungen')
          .select('*, mitarbeiter(vorname, nachname), termine(beginn), protokolle(id, titel), auftraege(id, nummer, titel)')
          .eq('vertrag_id', vertragId)
          .order('datum', { ascending: false }),
      ),
  })

/** Protokolle und Aufträge des Kunden, an die sich eine Wartung hängen lässt (die jüngsten zuerst). */
export const wartungBezuegeAbfrage = (kundeId: string) =>
  queryOptions({
    queryKey: ['wartungen', 'bezuege', kundeId],
    queryFn: async () => {
      const [protokolle, auftraege] = await Promise.all([
        supabase.from('protokolle').select('id, titel, durchgefuehrt_am').eq('kunde_id', kundeId).order('durchgefuehrt_am', { ascending: false }).limit(20),
        supabase.from('auftraege').select('id, nummer, titel').eq('kunde_id', kundeId).order('erstellt_am', { ascending: false }).limit(20),
      ])
      return { protokolle: daten(protokolle), auftraege: daten(auftraege) }
    },
  })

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
    mutationFn: async (werte: { vertrag_id: string; datum: string; notiz: string | null; termin_id?: string | null; protokoll_id?: string | null; auftrag_id?: string | null }) =>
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

export function intervallText(monate: number): string {
  if (monate === 12) return 'jährlich'
  if (monate === 6) return 'halbjährlich'
  if (monate === 3) return 'vierteljährlich'
  if (monate === 1) return 'monatlich'
  if (monate % 12 === 0) return `alle ${monate / 12} Jahre`
  return `alle ${monate} Monate`
}
