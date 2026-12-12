import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, subDays } from 'date-fns'
import { toast } from 'sonner'
import { daten, supabase } from '#/lib/supabase'
import type { Json } from '#/lib/datenbank.typen'
import { useKontext } from '#/lib/kontext'
import { einstellungenLesen, einstellungenSchreiben, type DashboardEinstellungen } from './einstellungen'

// Alle Abfragen des Dashboards liegen unter dem Schlüssel ['dashboard', …]:
// Wer Zahlen ändert (zum Beispiel die Bank), kann sie gemeinsam auffrischen.
// Was die Datenbank einer Rolle verweigert, fragt die Oberfläche gar nicht
// erst: Die Kacheln laden nur, wenn sie sichtbar sind.

const FRISCH = 30_000

/** Ab so vielen Tagen ohne Antwort gilt ein versendetes Angebot als „ohne Antwort“. */
export const ANGEBOT_WARTETAGE = 7

export interface Kennzahlen {
  forderungen_offen_cents: number
  forderungen_ueberfaellig_cents: number
  rechnungen_ueberfaellig: number
  guthaben_offen_cents: number
  einbehalte_offen_cents: number
  umsatz_monat_cents: number
  umsatz_vormonat_cents: number
  angebote_offen: number
  angebote_offen_cents: number
  anfragen_offen: number
  anfragen_neu: number
  auftraege_aktiv: number
  aufgaben_faellig: number
  wartungen_faellig: number
}

export const kennzahlenAbfrage = queryOptions({
  queryKey: ['dashboard', 'kennzahlen'],
  queryFn: async () => daten(await supabase.rpc('dashboard_kennzahlen')) as unknown as Kennzahlen,
  staleTime: FRISCH,
})

export interface ZeitraumWerte {
  umsatz_cents: number
  zahlungseingang_cents: number
  skonto_cents: number
  kosten_cents: number
  angebote_versendet: number
  angebote_versendet_cents: number
  angebote_angenommen: number
  angebote_angenommen_cents: number
  angebote_abgelehnt: number
  anfragen_neu: number
  auftraege_neu: number
  auftraege_abgeschlossen: number
  arbeitsminuten: number
}

export const zeitraumAbfrage = (von: string, bis: string) =>
  queryOptions({
    queryKey: ['dashboard', 'zeitraum', von, bis],
    queryFn: async () => daten(await supabase.rpc('dashboard_zeitraum', { p_von: von, p_bis: bis })) as unknown as ZeitraumWerte,
    staleTime: FRISCH,
  })

export const verlaufAbfrage = queryOptions({
  queryKey: ['dashboard', 'verlauf'],
  queryFn: async () => daten(await supabase.rpc('umsatz_verlauf', { p_monate: 6 })),
  staleTime: FRISCH,
})

/** Der Betrieb ist neu: noch kein Kunde, kein Angebot, keine Rechnung. Nur fürs Büro lesbar. */
export const startstandAbfrage = queryOptions({
  queryKey: ['dashboard', 'startstand'],
  queryFn: async () => {
    const zaehle = (tabelle: 'kunden' | 'angebote' | 'rechnungen') => supabase.from(tabelle).select('id', { count: 'exact', head: true })
    const [kunden, angebote, rechnungen] = await Promise.all([zaehle('kunden'), zaehle('angebote'), zaehle('rechnungen')])
    return { kunden: kunden.count ?? 0, angebote: angebote.count ?? 0, rechnungen: rechnungen.count ?? 0 }
  },
  staleTime: FRISCH,
})

/** Dinge, die nur als Zahl gebraucht werden: Angebote ohne Antwort, eingereichte Zeiten. */
export const fokusAbfrage = queryOptions({
  queryKey: ['dashboard', 'fokus'],
  queryFn: async () => {
    const grenze = subDays(new Date(), ANGEBOT_WARTETAGE).toISOString()
    const [angebote, zeiten] = await Promise.all([
      supabase.from('angebote').select('id', { count: 'exact', head: true }).eq('status', 'versendet').is('archiviert_am', null).lt('versendet_am', grenze),
      supabase.from('zeiten').select('id', { count: 'exact', head: true }).eq('status', 'eingereicht'),
    ])
    if (angebote.error) throw new Error(angebote.error.message)
    if (zeiten.error) throw new Error(zeiten.error.message)
    return { angeboteOhneAntwort: angebote.count ?? 0, zeitenEingereicht: zeiten.count ?? 0 }
  },
  staleTime: FRISCH,
})

/** Offene Ausgangsrechnungen ohne Gutschriften, mit dem, was noch aussteht. */
export const offeneRechnungenAbfrage = queryOptions({
  queryKey: ['dashboard', 'offene-rechnungen'],
  queryFn: async () =>
    daten(
      await supabase
        .from('rechnungen')
        .select('id, nummer, datum, faellig_am, forderung_cents, bezahlt_cents, mahnstufe, kunden(anzeigename)')
        .in('status', ['offen', 'teilbezahlt'])
        .neq('typ', 'gutschrift')
        .order('faellig_am', { ascending: true, nullsFirst: true }),
    ),
  staleTime: FRISCH,
})

/** Offene Eingangsrechnungen (noch nicht bezahlt), brutto. */
export const offeneEingangsrechnungenAbfrage = queryOptions({
  queryKey: ['dashboard', 'offene-eingangsrechnungen'],
  queryFn: async () => daten(await supabase.from('eingangsrechnungen').select('id, faellig_am, rechnungsdatum, brutto_cents').in('status', ['neu', 'geprueft'])),
  staleTime: FRISCH,
})

export const zahlungsmoralAbfrage = queryOptions({
  queryKey: ['dashboard', 'zahlungsmoral'],
  queryFn: async () => daten(await supabase.rpc('zahlungsmoral', { p_monate: 12 })),
  staleTime: FRISCH,
})

/** Aufträge des Zeitraums mit Erlös und Kosten, dieselbe Quelle wie die Auswertung. */
export const auftraegeAmpelAbfrage = (von: string, bis: string) =>
  queryOptions({
    // Gleicher Wurzelschlüssel wie die Auswertung: Wer dort Kosten bucht, frischt beides auf.
    queryKey: ['auswertung', 'dashboard', von, bis],
    queryFn: async () => daten(await supabase.rpc('auswertung_auftraege', { p_von: von, p_bis: bis })),
    staleTime: FRISCH,
  })

export const aktivitaetenAbfrage = queryOptions({
  queryKey: ['dashboard', 'aktivitaeten'],
  queryFn: async () =>
    daten(
      await supabase
        .from('aktivitaeten')
        .select('id, art, text, erstellt_am, kunde_id, angebot_id, auftrag_id, rechnung_id, anfrage_id, kunden(anzeigename), mitarbeiter(vorname)')
        .order('erstellt_am', { ascending: false })
        .limit(8),
    ),
  staleTime: FRISCH,
})

export const meineAufgabenAbfrage = (mitarbeiterId: string) =>
  queryOptions({
    queryKey: ['dashboard', 'aufgaben', mitarbeiterId],
    queryFn: async () =>
      daten(
        await supabase
          .from('aufgaben')
          .select('id, titel, art, faellig_am, angebot_id, kunden(anzeigename)')
          .eq('zugewiesen_an', mitarbeiterId)
          .is('erledigt_am', null)
          .order('faellig_am')
          .limit(6),
      ),
    staleTime: FRISCH,
  })

/** Termine der nächsten vier Wochen samt Zuteilung, für die Auslastung. */
export const auslastungTermineAbfrage = (von: Date, wochen: number) =>
  queryOptions({
    queryKey: ['dashboard', 'auslastung', von.toISOString(), wochen],
    queryFn: async () =>
      daten(
        await supabase
          .from('termine')
          .select('id, art, beginn, ende, ganztaegig, termin_mitarbeiter(mitarbeiter_id)')
          .lt('beginn', addDays(von, wochen * 7).toISOString())
          .gte('ende', von.toISOString()),
      ),
    staleTime: FRISCH,
  })

// --- Einstellungen je Mitarbeiter -------------------------------------------

const einstellungenSchluessel = (mitarbeiterId: string) => ['dashboard', 'einstellungen', mitarbeiterId] as const

/** Roh gespeichert, gelesen wird mit einstellungenLesen. Ohne Zeile: noch nichts eingestellt. */
const einstellungenAbfrage = (mitarbeiterId: string) =>
  queryOptions({
    queryKey: einstellungenSchluessel(mitarbeiterId),
    queryFn: async (): Promise<Json | null> => {
      const zeile = daten(await supabase.from('mitarbeiter_einstellungen').select('dashboard').maybeSingle())
      return zeile?.dashboard ?? null
    },
    staleTime: Infinity,
  })

/**
 * Die Einstellungen des angemeldeten Mitarbeiters und ein Setter. Speichern
 * geht sofort in die Anzeige und dann in die Datenbank; bei einem Fehler
 * kommt der alte Stand zurück.
 */
export function useDashboardEinstellungen(): { einstellungen: DashboardEinstellungen; bereit: boolean; setze: (aenderung: Partial<DashboardEinstellungen>) => void } {
  const { mitarbeiter } = useKontext()
  const queryClient = useQueryClient()
  const schluessel = einstellungenSchluessel(mitarbeiter.id)
  const { data: roh, isPending } = useQuery(einstellungenAbfrage(mitarbeiter.id))

  const speichern = useMutation({
    mutationFn: async (neu: Record<string, unknown>) => daten(await supabase.from('mitarbeiter_einstellungen').upsert({ dashboard: neu as NonNullable<Json> }).select('dashboard').single()),
    onError: (e) => {
      toast.error(e.message, { duration: 8000 })
      void queryClient.invalidateQueries({ queryKey: schluessel })
    },
  })

  return {
    einstellungen: einstellungenLesen(roh, mitarbeiter.rolle),
    bereit: !isPending,
    setze: (aenderung) => {
      const neu = einstellungenSchreiben(queryClient.getQueryData(schluessel) ?? roh, aenderung)
      queryClient.setQueryData(schluessel, neu)
      speichern.mutate(neu)
    },
  }
}
