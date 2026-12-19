import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Neu } from '#/lib/supabase'
import { isoDatum } from '#/lib/format'

const KUNDE = 'anzeigename, telefon, mobil, strasse, plz, ort'

async function ladeTermine(von: Date, bis: Date) {
  return daten(
    await supabase
      .from('termine')
      .select(`*, termin_mitarbeiter(mitarbeiter_id), auftraege(id, nummer, titel, kunden(${KUNDE})), kunden(${KUNDE}), fahrzeuge(name, kennzeichen)`)
      .lt('beginn', bis.toISOString())
      .gte('ende', von.toISOString())
      .order('beginn'),
  )
}

export type PlanTermin = Awaited<ReturnType<typeof ladeTermine>>[number]

/** Alle Termine des Betriebs, die den Zeitraum [von, bis) berühren. */
export const termineAbfrage = (von: Date, bis: Date) =>
  queryOptions({
    queryKey: ['termine', 'zeitraum', isoDatum(von), isoDatum(bis)],
    queryFn: () => ladeTermine(von, bis),
  })

async function ladeMeineTermine(mitarbeiterId: string, von: Date, bis: Date) {
  // "eigene" filtert auf den Mitarbeiter, termin_mitarbeiter liefert daneben alle Zugeteilten.
  return daten(
    await supabase
      .from('termine')
      .select(
        `*, eigene:termin_mitarbeiter!inner(mitarbeiter_id), termin_mitarbeiter(mitarbeiter_id), auftraege(id, nummer, titel, kunden(${KUNDE})), kunden(${KUNDE}), fahrzeuge(name, kennzeichen)`,
      )
      .eq('eigene.mitarbeiter_id', mitarbeiterId)
      .lt('beginn', bis.toISOString())
      .gte('ende', von.toISOString())
      .order('beginn'),
  )
}

export type MeinTermin = Awaited<ReturnType<typeof ladeMeineTermine>>[number]

/** Termine eines Mitarbeiters im Zeitraum [von, bis) (Meine Woche). */
export const meineTermineAbfrage = (mitarbeiterId: string, von: Date, bis: Date) =>
  queryOptions({
    queryKey: ['termine', 'meine', mitarbeiterId, isoDatum(von), isoDatum(bis)],
    queryFn: () => ladeMeineTermine(mitarbeiterId, von, bis),
  })

/** Andere Termine, die dasselbe Fahrzeug im Zeitraum belegen. */
export const fahrzeugBelegungAbfrage = (fahrzeugId: string, beginn: string, ende: string, ausser?: string) =>
  queryOptions({
    queryKey: ['termine', 'fahrzeug', fahrzeugId, beginn, ende, ausser ?? ''],
    queryFn: async () => {
      let abfrage = supabase.from('termine').select('id, titel, beginn, ende').eq('fahrzeug_id', fahrzeugId).lt('beginn', ende).gt('ende', beginn)
      if (ausser) abfrage = abfrage.neq('id', ausser)
      return daten(await abfrage.order('beginn').limit(3))
    },
  })

/**
 * Die Adressen, an die eine Erinnerung zu einem Termin gehen kann: die des
 * Kunden und die der Anfrage, zu der der Termin gehört.
 */
export const erinnerungsQuellenAbfrage = (kundeId: string | null, anfrageId: string | null) =>
  queryOptions({
    queryKey: ['kunden', 'erinnerung-an', kundeId ?? '', anfrageId ?? ''],
    queryFn: async () => {
      const kunde = kundeId ? await supabase.from('kunden').select('email').eq('id', kundeId).maybeSingle() : null
      if (kunde?.error) throw new Error(kunde.error.message)
      const anfrage = anfrageId ? await supabase.from('anfragen').select('kontakt_email, kunden(email)').eq('id', anfrageId).maybeSingle() : null
      if (anfrage?.error) throw new Error(anfrage.error.message)
      return {
        kunde: kunde?.data?.email ?? null,
        anfrageKunde: anfrage?.data?.kunden?.email ?? null,
        anfrageKontakt: anfrage?.data?.kontakt_email ?? null,
      }
    },
  })

/** Erinnerungen, die Polier zu einem Termin schon in den Postausgang gelegt hat, die neueste zuerst (Büro). */
export const terminErinnerungenAbfrage = (terminId: string) =>
  queryOptions({
    queryKey: ['mail', 'postausgang', 'termin', terminId],
    queryFn: async () =>
      daten(
        await supabase
          .from('mails')
          .select('id, an, status, gesendet_am, termin_beginn')
          .eq('termin_id', terminId)
          .eq('anlass', 'termin_plan_erinnerung')
          .order('erstellt_am', { ascending: false })
          .limit(5),
      ),
  })

export interface TerminEingabe {
  id?: string
  werte: Neu<'termine'>
  mitarbeiterIds: string[]
}

/**
 * Speichert einen Termin und gleicht die Zuteilungen ab: Wer nicht mehr
 * gewählt ist, fällt weg, neue kommen dazu.
 */
export function useTerminSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte, mitarbeiterIds }: TerminEingabe) => {
      const termin = id
        ? daten(await supabase.from('termine').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('termine').insert(werte).select('id').single())

      const vorhanden = id ? daten(await supabase.from('termin_mitarbeiter').select('mitarbeiter_id').eq('termin_id', termin.id)).map((z) => z.mitarbeiter_id) : []
      const entfallen = vorhanden.filter((m) => !mitarbeiterIds.includes(m))
      const neu = mitarbeiterIds.filter((m) => !vorhanden.includes(m))
      if (entfallen.length > 0) {
        daten(await supabase.from('termin_mitarbeiter').delete().eq('termin_id', termin.id).in('mitarbeiter_id', entfallen).select('termin_id'))
      }
      if (neu.length > 0) {
        daten(await supabase.from('termin_mitarbeiter').insert(neu.map((mitarbeiter_id) => ({ termin_id: termin.id, mitarbeiter_id }))).select('termin_id'))
      }
      return termin
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['termine'] }),
  })
}

export function useTerminLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('termine').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['termine'] }),
  })
}

/** Einsatzort eines Termins: eigener Ort, sonst die Anschrift des Kunden. */
export function einsatzort(t: Pick<PlanTermin, 'ort' | 'auftraege' | 'kunden'>): string {
  const kunde = t.auftraege?.kunden ?? t.kunden
  if (t.ort?.trim()) return t.ort.trim()
  if (!kunde) return ''
  return [kunde.strasse, [kunde.plz, kunde.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

export function kundeVon(t: Pick<PlanTermin, 'auftraege' | 'kunden'>) {
  return t.auftraege?.kunden ?? t.kunden ?? null
}

export function kartenLink(ort: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ort)}`
}
