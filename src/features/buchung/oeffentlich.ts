import { queryOptions } from '@tanstack/react-query'
import { supabase } from '#/lib/supabase'

// Öffentliche Seiten der Online-Termine. Ohne Anmeldung läuft alles über
// Funktionen mit Kurzname oder Token. Die Fehlermeldungen der Funktionen sind
// schon deutsch und in Sie-Form und werden unverändert angezeigt.

export interface BetriebKontakt {
  name: string
  strasse: string | null
  plz: string | null
  ort: string | null
  telefon: string | null
  email: string | null
  website: string | null
}

export interface BuchungSeite {
  betrieb: BetriebKontakt
  begruessung: string | null
  horizont_tage: number
  /** Der Betrieb lässt Polier die Bestätigung per E-Mail schicken. */
  mail_bestaetigung: boolean
  terminarten: { id: string; bezeichnung: string; beschreibung: string | null; dauer_minuten: number }[]
}

export const buchungSeiteAbfrage = (slug: string) =>
  queryOptions({
    queryKey: ['termin', slug],
    queryFn: async (): Promise<BuchungSeite | null> => {
      const { data, error } = await supabase.rpc('buchung_seite', { p_slug: slug })
      if (error) throw new Error('Die Seite konnte nicht geladen werden. Bitte versuchen Sie es später noch einmal.')
      return (data as unknown as BuchungSeite | null) ?? null
    },
    staleTime: 60_000,
    retry: false,
  })

export const buchungZeitenAbfrage = (slug: string, terminartId: string, von: string, bis: string) =>
  queryOptions({
    queryKey: ['termin', slug, 'zeiten', terminartId, von, bis],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc('buchung_zeiten', { p_slug: slug, p_terminart_id: terminartId, p_von: von, p_bis: bis })
      if (error) throw new Error('Die freien Zeiten konnten nicht geladen werden. Bitte versuchen Sie es später noch einmal.')
      return (data ?? []).map((z) => z.beginn)
    },
    // Zeiten ändern sich, wenn andere buchen. Kurz halten.
    staleTime: 15_000,
    retry: false,
  })

export interface BuchungAnsicht {
  status: 'gebucht' | 'storniert'
  bezeichnung: string
  beginn: string
  ende: string
  name: string
  adresse: string | null
  stornierbar: boolean
  /** Zu dieser Buchung ist eine Bestätigung per E-Mail unterwegs oder angekommen. */
  bestaetigung_per_mail: boolean
  slug: string | null
  betrieb: BetriebKontakt
}

export const buchungAnsichtAbfrage = (token: string) =>
  queryOptions({
    queryKey: ['buchung-ansicht', token],
    queryFn: async (): Promise<BuchungAnsicht | null> => {
      const { data, error } = await supabase.rpc('buchung_ansicht', { p_token: token })
      if (error) throw new Error('Die Seite konnte nicht geladen werden. Bitte versuchen Sie es später noch einmal.')
      return (data as unknown as BuchungAnsicht | null) ?? null
    },
    staleTime: 0,
    retry: false,
  })
