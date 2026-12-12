import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'
import { zeilenSumme } from '#/lib/geld'
import type { PositionAenderung } from '#/features/belege/typen'

export type KatalogPosition = Zeile<'katalog'>

/** Alle aktiven Leistungen und Materialien des Betriebs. */
export const katalogAbfrage = (nurAktive = true) =>
  queryOptions({
    queryKey: ['katalog', { nurAktive }],
    queryFn: async () => {
      const abfrage = supabase.from('katalog').select('*').order('kategorie', { nullsFirst: false }).order('kurztext')
      return daten(await (nurAktive ? abfrage.eq('aktiv', true) : abfrage))
    },
    staleTime: 60_000,
  })

export function useKatalogSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'katalog'> }) =>
      id
        ? daten(await supabase.from('katalog').update(werte).eq('id', id).select().single())
        : daten(await supabase.from('katalog').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

export function useKatalogLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('katalog').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

/** Fügt die Starter-Positionen für ein Gewerk ein (nur sinnvoll bei leerem Katalog). */
export function useStarterKatalogLaden() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ positionen }: { positionen: Neu<'katalog'>[] }) =>
      daten(await supabase.from('katalog').insert(positionen, { defaultToNull: false }).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog'] }),
  })
}

/** Marge in Prozent vom Verkaufspreis. null, wenn kein Einkaufspreis hinterlegt ist. */
export function marge(position: Pick<KatalogPosition, 'preis_cents' | 'ek_cents'>): number | null {
  if (position.ek_cents === null || position.preis_cents <= 0) return null
  return ((position.preis_cents - position.ek_cents) / position.preis_cents) * 100
}

/**
 * Eine Belegzeile aus einem Katalogeintrag, samt Kalkulation. Der Standardsatz
 * gewinnt, wenn der Betrieb keine Umsatzsteuer ausweist.
 */
export function positionAusKatalog(k: KatalogPosition, standardUst: number, menge = 1): PositionAenderung {
  return {
    art: 'position',
    kurztext: k.kurztext,
    langtext: k.langtext,
    menge,
    einheit: k.einheit,
    einzelpreis_cents: k.preis_cents,
    leistungsart: k.leistungsart,
    katalog_id: k.id,
    ust_satz: standardUst === 0 ? 0 : k.ust_satz,
    ek_cents: k.ek_cents,
    aufschlag_prozent: k.aufschlag_prozent,
    minuten: k.minuten,
  }
}

// --- Leistungs-Sets ----------------------------------------------------------
// Ein Set ist eine Liste von Katalogeinträgen mit Mengen, etwa „Zimmer
// streichen“. Im Angebot wird daraus je Eintrag eine Position.

export type KatalogSet = Zeile<'katalog_sets'>
export type KatalogSetPosition = Pick<Zeile<'katalog_set_positionen'>, 'id' | 'katalog_id' | 'menge' | 'sortierung'> & { katalog: KatalogPosition | null }
export type KatalogSetMitPositionen = KatalogSet & { katalog_set_positionen: KatalogSetPosition[] }

export const katalogSetsAbfrage = (nurAktive = true) =>
  queryOptions({
    queryKey: ['katalog', 'sets', { nurAktive }],
    queryFn: async (): Promise<KatalogSetMitPositionen[]> => {
      const abfrage = supabase.from('katalog_sets').select('*, katalog_set_positionen(id, katalog_id, menge, sortierung, katalog(*))').order('bezeichnung')
      const sets = daten(await (nurAktive ? abfrage.eq('aktiv', true) : abfrage))
      return sets.map((s) => ({ ...s, katalog_set_positionen: [...s.katalog_set_positionen].sort((a, b) => a.sortierung - b.sortierung || a.id.localeCompare(b.id)) }))
    },
    staleTime: 60_000,
  })

/** Die Einträge eines Sets, die in einen Beleg kommen: inaktive Leistungen bleiben draußen. */
export function setEintraege(set: Pick<KatalogSetMitPositionen, 'katalog_set_positionen'>): { katalog: KatalogPosition; menge: number }[] {
  return set.katalog_set_positionen.flatMap((p) => (p.katalog && p.katalog.aktiv ? [{ katalog: p.katalog, menge: p.menge }] : []))
}

/** Nettosumme eines Sets zu den Preisen des Katalogs. */
export function setSumme(set: Pick<KatalogSetMitPositionen, 'katalog_set_positionen'>): number {
  return setEintraege(set).reduce((s, e) => s + zeilenSumme(e.menge, e.katalog.preis_cents), 0)
}

/** Die Belegzeilen, die ein Set ergibt. */
export function positionenAusSet(set: Pick<KatalogSetMitPositionen, 'katalog_set_positionen'>, standardUst: number): PositionAenderung[] {
  return setEintraege(set).map((e) => positionAusKatalog(e.katalog, standardUst, e.menge))
}

export interface SetWerte {
  bezeichnung: string
  beschreibung: string | null
  kategorie: string | null
  aktiv: boolean
  eintraege: { katalog_id: string; menge: number }[]
}

/**
 * Speichert ein Set mit seinen Einträgen. Die neuen Einträge kommen zuerst
 * hinein, erst dann gehen die alten: Bricht es dazwischen ab, ist nichts
 * verloren.
 */
export function useSetSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: SetWerte }) => {
      const kopf = { bezeichnung: werte.bezeichnung, beschreibung: werte.beschreibung, kategorie: werte.kategorie, aktiv: werte.aktiv }
      const set = id
        ? daten(await supabase.from('katalog_sets').update(kopf).eq('id', id).select('id').single())
        : daten(await supabase.from('katalog_sets').insert(kopf).select('id').single())
      const alte = id ? daten(await supabase.from('katalog_set_positionen').select('id').eq('set_id', set.id)).map((p) => p.id) : []
      if (werte.eintraege.length > 0) {
        daten(
          await supabase
            .from('katalog_set_positionen')
            .insert(werte.eintraege.map((e, i) => ({ set_id: set.id, katalog_id: e.katalog_id, menge: e.menge, sortierung: i + 1 })))
            .select('id'),
        )
      }
      if (alte.length > 0) daten(await supabase.from('katalog_set_positionen').delete().in('id', alte).select('id'))
      return set.id
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['katalog', 'sets'] }),
  })
}

export function useSetAendern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id: string; werte: Aenderung<'katalog_sets'> }) => daten(await supabase.from('katalog_sets').update(werte).eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog', 'sets'] }),
  })
}

export function useSetLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('katalog_sets').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['katalog', 'sets'] }),
  })
}
