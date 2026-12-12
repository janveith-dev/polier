import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { daten, supabase } from '#/lib/supabase'
import { inhaltLesen, type BerichtInhalt } from './inhalt'

// Tagesberichte: was an einem Tag auf einem Auftrag gemacht wurde, mit
// Unterschrift. Stunden und Material liefert die Datenbank: als Vorschau,
// solange der Bericht ein Entwurf ist, danach als festgehaltener Stand.

export type BerichtStatus = 'entwurf' | 'abgeschlossen'

export const BERICHT_STATUS: Record<BerichtStatus, { label: string; variante: BadgeVariante }> = {
  entwurf: { label: 'Entwurf', variante: 'neutral' },
  abgeschlossen: { label: 'Abgeschlossen', variante: 'erfolg' },
}

/** Die Spalte ist Text mit Check-Constraint. Alles Unbekannte behandeln wir wie einen Entwurf. */
export function berichtStatus(status: string): BerichtStatus {
  return status === 'abgeschlossen' ? 'abgeschlossen' : 'entwurf'
}

async function vorschauLaden(auftragId: string, datum: string): Promise<BerichtInhalt> {
  return inhaltLesen(daten(await supabase.rpc('tagesbericht_vorschau', { p_auftrag_id: auftragId, p_datum: datum })))
}

/**
 * Stunden und Material eines Tages auf einem Auftrag, auch die der Kollegen.
 * Immer frisch: Die Zeit, die eben gestoppt wurde, soll gleich dastehen.
 */
export const tagesberichtVorschauAbfrage = (auftragId: string, datum: string) =>
  queryOptions({
    queryKey: ['tagesberichte', 'vorschau', auftragId, datum],
    queryFn: () => vorschauLaden(auftragId, datum),
    staleTime: 0,
  })

// Die Liste lädt bewusst keine Unterschriften: Das wären je Bericht bis zu 800 kB.
const LISTE = 'id, auftrag_id, datum, status, inhalt, erstellt_von, abgeschlossen_am' as const

async function auftragBerichteLaden(auftragId: string) {
  const liste = daten(await supabase.from('tagesberichte').select(LISTE).eq('auftrag_id', auftragId).order('datum', { ascending: false }).order('erstellt_am', { ascending: false }))
  // Entwürfe haben noch keinen festgehaltenen Stand: Ihre Stunden kommen aus der Vorschau des Tages.
  const tage = [...new Set(liste.filter((b) => berichtStatus(b.status) === 'entwurf').map((b) => b.datum))]
  const vorschau = new Map(
    await Promise.all(
      tage.map(async (tag): Promise<[string, number | null]> => {
        try {
          return [tag, (await vorschauLaden(auftragId, tag)).minuten]
        } catch {
          return [tag, null]
        }
      }),
    ),
  )
  return liste.map(({ inhalt, ...b }) => ({
    ...b,
    minuten: berichtStatus(b.status) === 'abgeschlossen' ? inhaltLesen(inhalt).minuten : (vorschau.get(b.datum) ?? null),
  }))
}

export type BerichtZeile = Awaited<ReturnType<typeof auftragBerichteLaden>>[number]

/** Tagesberichte eines Auftrags, neueste zuerst, mit den Stunden des Tages. */
export const auftragTagesberichteAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['tagesberichte', { auftragId }],
    queryFn: () => auftragBerichteLaden(auftragId),
  })

async function berichtLaden(id: string) {
  return daten(
    await supabase
      .from('tagesberichte')
      .select('*, auftraege(id, nummer, titel, kunden(id, anzeigename, strasse, plz, ort), objekte(bezeichnung, strasse, plz, ort)), mitarbeiter(vorname, nachname)')
      .eq('id', id)
      .single(),
  )
}

export type Tagesbericht = Awaited<ReturnType<typeof berichtLaden>>

export const tagesberichtAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['tagesberichte', id],
    queryFn: () => berichtLaden(id),
  })

/**
 * Öffnet den Tagesbericht eines Auftrags für einen Tag und legt ihn an, wenn
 * es noch keinen gibt. Je Auftrag und Tag gibt es einen Bericht: Er zeigt die
 * Stunden aller, und der Kunde unterschreibt für alle.
 */
export function useTagesberichtOeffnen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ auftragId, datum }: { auftragId: string; datum: string }): Promise<{ id: string; neu: boolean }> => {
      const vorhanden = daten(
        await supabase.from('tagesberichte').select('id, status').eq('auftrag_id', auftragId).eq('datum', datum).order('status', { ascending: false }).order('erstellt_am').limit(1),
      )
      if (vorhanden.length > 0) return { id: vorhanden[0].id, neu: false }
      const neu = daten(await supabase.from('tagesberichte').insert({ auftrag_id: auftragId, datum }).select('id').single())
      return { id: neu.id, neu: true }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tagesberichte'] }),
  })
}

/** Was sich am Entwurf von Hand ändern lässt: die Texte, dazu Namen und Unterschriften, damit beim Verlassen der Seite nichts verloren geht. */
export interface BerichtAenderung {
  arbeiten?: string | null
  bemerkung?: string | null
  monteur_name?: string | null
  monteur_unterschrift?: string | null
  kunde_name?: string | null
  kunde_unterschrift?: string | null
}

export function useTagesberichtSpeichern(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: BerichtAenderung) => daten(await supabase.from('tagesberichte').update(werte).eq('id', id).select('id').single()),
    onSuccess: (_, werte) => {
      // Nur das Gesendete nachziehen. Ein Neuladen würde beim Tippen dazwischenfunken
      // und jedes Mal die Unterschriften mitbringen.
      queryClient.setQueryData(tagesberichtAbfrage(id).queryKey, (alt) => (alt ? { ...alt, ...werte } : alt))
    },
  })
}

export interface Abschluss {
  monteurName: string
  monteurUnterschrift: string
  kundeName: string | null
  kundeUnterschrift: string | null
}

/** Abschließen hält Stunden und Material fest und nimmt die Unterschriften. Das geht nur über die Datenbankfunktion. */
export function useTagesberichtAbschliessen(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (a: Abschluss) =>
      daten(
        await supabase.rpc('tagesbericht_abschliessen', {
          p_tagesbericht_id: id,
          p_monteur_name: a.monteurName,
          p_monteur_unterschrift: a.monteurUnterschrift,
          // Zur Unterschrift des Kunden gehört sein Name, und umgekehrt: nur beides zusammen.
          p_kunde_name: a.kundeUnterschrift ? (a.kundeName ?? undefined) : undefined,
          p_kunde_unterschrift: a.kundeUnterschrift ?? undefined,
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['tagesberichte'] }),
  })
}

/** Wieder öffnen (nur Büro): Der festgehaltene Stand fällt weg, die Unterschriften bleiben stehen. */
export function useTagesberichtWiederOeffnen(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => daten(await supabase.from('tagesberichte').update({ status: 'entwurf' }).eq('id', id).select('id').single()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['tagesberichte'] }),
  })
}

export function useTagesberichtLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string; auftragId: string }) => {
      const geloescht = daten(await supabase.from('tagesberichte').delete().eq('id', id).select('id'))
      if (geloescht.length === 0) throw new Error('Diesen Tagesbericht darfst du nicht löschen.')
    },
    // Nur die Liste des Auftrags: Den gelöschten Bericht selbst neu zu laden, gäbe einen Fehler.
    onSuccess: (_, { auftragId }) => queryClient.invalidateQueries({ queryKey: auftragTagesberichteAbfrage(auftragId).queryKey }),
  })
}
