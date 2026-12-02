import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'
import type { Umsatz } from './kontoauszug'

/** Importierte Zahlungseingänge, neueste zuerst. */
export const bankBuchungenAbfrage = queryOptions({
  queryKey: ['bank', 'buchungen'],
  queryFn: async () =>
    daten(
      await supabase
        .from('bank_buchungen')
        .select('*, zahlungen(rechnung_id, rechnungen(nummer, kunden(anzeigename)))')
        .order('datum', { ascending: false })
        .order('erstellt_am', { ascending: false })
        .limit(500),
    ),
})

export type BankBuchung = Awaited<ReturnType<NonNullable<typeof bankBuchungenAbfrage.queryFn>>>[number]

/** Festgeschriebene Rechnungen, auf die noch Geld fehlt. */
export const offeneRechnungenAbfrage = queryOptions({
  queryKey: ['rechnungen', 'offene-posten'],
  queryFn: async () =>
    daten(
      await supabase
        .from('rechnungen')
        .select('id, nummer, typ, titel, datum, faellig_am, forderung_cents, bezahlt_cents, mahnstufe, status, kunde_id, kunden(anzeigename)')
        .in('status', ['offen', 'teilbezahlt'])
        .order('faellig_am', { ascending: true, nullsFirst: false }),
    ),
})

export type OffenerPosten = Awaited<ReturnType<NonNullable<typeof offeneRechnungenAbfrage.queryFn>>>[number]

export const offen = (r: Pick<OffenerPosten, 'forderung_cents' | 'bezahlt_cents'>) => (r.forderung_cents ?? 0) - r.bezahlt_cents

function useAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['bank'] })
    void queryClient.invalidateQueries({ queryKey: ['rechnungen'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

/** Legt die Umsätze an. Was schon da ist, bleibt unberührt. Gibt die Zahl der neuen zurück. */
export function useUmsaetzeEinlesen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async (umsaetze: Umsatz[]) => {
      let neu = 0
      for (let i = 0; i < umsaetze.length; i += 200) {
        const teil = umsaetze.slice(i, i + 200)
        neu += daten(await supabase.from('bank_buchungen').upsert(teil, { onConflict: 'betrieb_id,referenz', ignoreDuplicates: true }).select('id')).length
      }
      return neu
    },
    onSuccess: auffrischen,
  })
}

/** Bucht den Umsatz als Zahlung auf die Rechnung. */
export function useZuordnen() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ buchungId, rechnungId }: { buchungId: string; rechnungId: string }) =>
      daten(await supabase.rpc('bankbuchung_zuordnen', { p_buchung_id: buchungId, p_rechnung_id: rechnungId })),
    onSettled: auffrischen,
  })
}

export function useIgnorieren() {
  const auffrischen = useAuffrischen()
  return useMutation({
    mutationFn: async ({ id, ignoriert }: { id: string; ignoriert: boolean }) =>
      daten(await supabase.from('bank_buchungen').update({ ignoriert }).eq('id', id).select('id').single()),
    onSuccess: auffrischen,
  })
}
