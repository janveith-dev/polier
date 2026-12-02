import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'
import { kontextAbfrage } from '#/lib/kontext'
import { mitarbeiterAbfrage } from '#/features/mitarbeiter/abfragen'

export type Nummernkreis = Zeile<'nummernkreise'>
export type NummernArt = 'kunde' | 'angebot' | 'auftrag' | 'rechnung' | 'bestellung'

/** Stammdaten des eigenen Betriebs. Danach lädt der Kontext neu, damit Shell und Belege den neuen Stand zeigen. */
export function useBetriebSpeichern(betriebId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: Aenderung<'betriebe'>) => daten(await supabase.from('betriebe').update(werte).eq('id', betriebId).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: kontextAbfrage.queryKey }),
  })
}

export function useMitarbeiterSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'mitarbeiter'> }) => {
      const antwort = id
        ? await supabase.from('mitarbeiter').update(werte).eq('id', id).select().single()
        : await supabase.from('mitarbeiter').insert(werte).select().single()
      if (antwort.error && /mitarbeiter_email_je_betrieb/.test(antwort.error.message)) {
        throw new Error('Diese E-Mail ist schon einem Mitarbeiter zugeordnet.')
      }
      return daten(antwort)
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: mitarbeiterAbfrage.queryKey }),
        queryClient.invalidateQueries({ queryKey: kontextAbfrage.queryKey }),
      ]),
  })
}

export function useMitarbeiterLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const geloescht = daten(await supabase.from('mitarbeiter').delete().eq('id', id).select('id'))
      if (geloescht.length === 0) throw new Error('Dieser Mitarbeiter lässt sich nicht löschen.')
      return geloescht
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mitarbeiterAbfrage.queryKey }),
  })
}

export const nummernkreiseAbfrage = queryOptions({
  queryKey: ['nummernkreise'],
  queryFn: async () => daten(await supabase.from('nummernkreise').select('*').order('art')),
})

export function useNummernkreisSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ kreis, werte }: { kreis: Nummernkreis; werte: Aenderung<'nummernkreise'> }) =>
      daten(await supabase.from('nummernkreise').update(werte).eq('betrieb_id', kreis.betrieb_id).eq('art', kreis.art).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: nummernkreiseAbfrage.queryKey }),
  })
}

/**
 * Die Nummer, die Polier als Nächstes vergibt. Kreise mit Jahr beginnen in
 * jedem neuen Jahr wieder bei 1 (so rechnet intern.naechste_nummer).
 */
export function wirksameNaechste(kreis: Pick<Nummernkreis, 'mit_jahr' | 'jahr' | 'naechste'>, jahr = new Date().getFullYear()): number {
  return kreis.mit_jahr && kreis.jahr !== jahr ? 1 : kreis.naechste
}

export function nummerVorschau(praefix: string, mitJahr: boolean, stellen: number, naechste: number, jahr = new Date().getFullYear()): string {
  return `${praefix}${mitJahr ? `-${jahr}` : ''}-${String(naechste).padStart(stellen, '0')}`
}

/** IBAN-Prüfung nach ISO 13616 (Modulo 97). Fängt Tippfehler ab, bevor sie auf Rechnungen landen. */
export function ibanGueltig(eingabe: string): boolean {
  const iban = eingabe.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  if (iban.startsWith('DE') && iban.length !== 22) return false
  const umgestellt = iban.slice(4) + iban.slice(0, 4)
  let rest = 0
  for (const zeichen of umgestellt) {
    const wert = zeichen >= 'A' ? String(zeichen.charCodeAt(0) - 55) : zeichen
    for (const ziffer of wert) rest = (rest * 10 + Number(ziffer)) % 97
  }
  return rest === 1
}

/** DE02120300000000202051 → DE02 1203 0000 0000 2020 51 */
export function ibanGruppiert(iban: string): string {
  return iban.replace(/\s/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim()
}
