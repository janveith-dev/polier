import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'

export type Aufgabe = Zeile<'aufgaben'>
export type AufgabenArt = 'aufgabe' | 'nachfassen' | 'rueckruf'

export const AUFGABEN_ARTEN: Record<AufgabenArt, string> = {
  nachfassen: 'Nachfassen',
  rueckruf: 'Rückruf',
  aufgabe: 'Aufgabe',
}

const SPALTEN =
  '*, kunden(anzeigename), angebote(nummer, titel, brutto_cents, gueltig_bis), anfragen(titel), auftraege(nummer, titel), rechnungen(nummer, titel, forderung_cents, bezahlt_cents, faellig_am), wartungsvertraege(bezeichnung, naechste_faelligkeit), mitarbeiter(vorname, nachname, farbe)' as const

/** Offene Aufgaben nach Fälligkeit, oder die zuletzt erledigten. */
export const aufgabenAbfrage = (erledigt: boolean) =>
  queryOptions({
    queryKey: ['aufgaben', { erledigt }],
    queryFn: async () =>
      daten(
        erledigt
          ? await supabase.from('aufgaben').select(SPALTEN).not('erledigt_am', 'is', null).order('erledigt_am', { ascending: false }).limit(100)
          : await supabase.from('aufgaben').select(SPALTEN).is('erledigt_am', null).order('faellig_am').order('erstellt_am'),
      ),
  })

export type AufgabeZeile = Awaited<ReturnType<NonNullable<ReturnType<typeof aufgabenAbfrage>['queryFn']>>>[number]

export function useAufgabeSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'aufgaben'> }) =>
      id
        ? daten(await supabase.from('aufgaben').update(werte as Aenderung<'aufgaben'>).eq('id', id).select('id').single())
        : daten(await supabase.from('aufgaben').insert(werte).select('id').single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aufgaben'] }),
  })
}

/** Abhaken oder wieder öffnen. */
export function useAufgabeErledigen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, erledigt }: { id: string; erledigt: boolean }) =>
      daten(await supabase.from('aufgaben').update({ erledigt_am: erledigt ? new Date().toISOString() : null }).eq('id', id).select('id').single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aufgaben'] }),
  })
}

export function useAufgabeLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('aufgaben').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aufgaben'] }),
  })
}
