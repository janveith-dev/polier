import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Zeile } from '#/lib/supabase'
import type { BelegPosition, PositionenApi } from '#/features/belege/typen'

export const angeboteAbfrage = queryOptions({
  queryKey: ['angebote', 'liste'],
  queryFn: async () =>
    daten(
      await supabase
        .from('angebote')
        .select('id, nummer, typ, status, titel, datum, gueltig_bis, netto_cents, brutto_cents, versendet_am, kunde_id, kunden(anzeigename, ort)')
        .is('archiviert_am', null)
        .order('datum', { ascending: false })
        .order('nummer', { ascending: false }),
    ),
})

export const angebotAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['angebote', id],
    queryFn: async () =>
      daten(
        await supabase
          .from('angebote')
          .select('*, kunden(*), objekte(id, bezeichnung, strasse, plz, ort), auftraege!angebote_auftrag_id_betrieb_id_fkey(id, nummer, titel)')
          .eq('id', id)
          .single(),
      ),
  })

export const angebotPositionenAbfrage = (angebotId: string) =>
  queryOptions({
    queryKey: ['angebote', angebotId, 'positionen'],
    queryFn: async (): Promise<BelegPosition[]> =>
      daten(await supabase.from('angebot_positionen').select('*').eq('angebot_id', angebotId).order('sortierung').order('id')),
  })

export const angebotPortalAbfrage = (angebotId: string) =>
  queryOptions({
    queryKey: ['angebote', angebotId, 'portal'],
    queryFn: async () =>
      (
        await supabase
          .from('portal_links')
          .select('token, aufrufe, erstmals_geoeffnet_am, zuletzt_geoeffnet_am, gueltig_bis, widerrufen_am')
          .eq('angebot_id', angebotId)
          .is('widerrufen_am', null)
          .order('erstellt_am', { ascending: false })
          .limit(1)
          .maybeSingle()
      ).data,
  })

/** Schreibzugriffe des Positionseditors auf angebot_positionen. */
export function angebotPositionenApi(angebotId: string): PositionenApi {
  // Der Bezug zur Angebotsposition gehört nur an Rechnungszeilen, `unter` gibt es nur in der Anzeige.
  const nurAngebot = ({ angebot_position_id: _b, unter: _u, ...rest }: Partial<Omit<BelegPosition, 'id'>>) => rest
  return {
    anlegen: async (werte) => daten(await supabase.from('angebot_positionen').insert({ ...nurAngebot(werte), angebot_id: angebotId }).select().single()),
    aendern: async (id, werte) => daten(await supabase.from('angebot_positionen').update(nurAngebot(werte)).eq('id', id).select('id')),
    loeschen: async (id) => daten(await supabase.from('angebot_positionen').delete().eq('id', id).select('id')),
  }
}

export function useAngebotAendern(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: Aenderung<'angebote'>) => daten(await supabase.from('angebote').update(werte).eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['angebote'] }),
  })
}

/** Kopie als neuer Entwurf mit eigener Nummer. Liefert die ID der Kopie. */
export async function angebotKopieren(angebotId: string): Promise<string> {
  return daten(await supabase.rpc('angebot_kopieren', { p_angebot_id: angebotId }))
}

// ---------------------------------------------------------------------------
// Papierkorb
// ---------------------------------------------------------------------------

export const papierkorbAbfrage = queryOptions({
  queryKey: ['angebote', 'papierkorb'],
  queryFn: async () =>
    daten(
      await supabase
        .from('angebote')
        .select('id, nummer, typ, status, titel, datum, brutto_cents, archiviert_am, kunden(anzeigename)')
        .not('archiviert_am', 'is', null)
        .order('archiviert_am', { ascending: false }),
    ),
})

/** Legt ein Angebot in den Papierkorb oder holt es zurück. Kundenlinks widerruft die Datenbank beim Wegwerfen. */
export function useAngebotPapierkorb() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, weg }: { id: string; weg: boolean }) =>
      daten(await supabase.from('angebote').update({ archiviert_am: weg ? new Date().toISOString() : null }).eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['angebote'] }),
  })
}

export function useAngebotLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('angebote').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['angebote'] }),
  })
}

// ---------------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------------

export type AngebotVorlage = Zeile<'angebot_vorlagen'>

export const angebotVorlagenAbfrage = queryOptions({
  queryKey: ['angebote', 'vorlagen'],
  queryFn: async () => daten(await supabase.from('angebot_vorlagen').select('*').order('bezeichnung')),
})

/** Die Positionen einer Vorlage, so wie sie beim Speichern im Angebot standen. */
export function vorlagePositionen(vorlage: Pick<AngebotVorlage, 'positionen'>): BelegPosition[] {
  return Array.isArray(vorlage.positionen) ? (vorlage.positionen as unknown as BelegPosition[]) : []
}

export function useVorlageSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ angebotId, bezeichnung, beschreibung }: { angebotId: string; bezeichnung: string; beschreibung: string }) =>
      daten(await supabase.rpc('angebot_vorlage_speichern', { p_angebot_id: angebotId, p_bezeichnung: bezeichnung, p_beschreibung: beschreibung.trim() || undefined })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: angebotVorlagenAbfrage.queryKey }),
  })
}

export function useVorlageAendern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, bezeichnung, beschreibung }: { id: string; bezeichnung: string; beschreibung: string }) =>
      daten(await supabase.from('angebot_vorlagen').update({ bezeichnung: bezeichnung.trim(), beschreibung: beschreibung.trim() || null }).eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: angebotVorlagenAbfrage.queryKey }),
  })
}

export function useVorlageLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('angebot_vorlagen').delete().eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: angebotVorlagenAbfrage.queryKey }),
  })
}

/** Neues Angebot aus einer Vorlage. Liefert die ID des Entwurfs. */
export async function angebotAusVorlage(werte: { vorlageId: string; kundeId: string; objektId?: string | null }): Promise<string> {
  return daten(await supabase.rpc('angebot_aus_vorlage', { p_vorlage_id: werte.vorlageId, p_kunde_id: werte.kundeId, p_objekt_id: werte.objektId ?? undefined }))
}

export function portalUrl(token: string): string {
  return `${window.location.origin}/portal/${token}`
}
