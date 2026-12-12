import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Zeile } from '#/lib/supabase'
import type { BelegPosition, PositionenApi } from '#/features/belege/typen'

export type Angebot = Zeile<'angebote'>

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

/** Kopie als neuer Entwurf mit eigener Nummer. */
export async function angebotDuplizieren(angebot: Angebot): Promise<string> {
  const neu = daten(
    await supabase
      .from('angebote')
      .insert({
        typ: angebot.typ,
        kunde_id: angebot.kunde_id,
        objekt_id: angebot.objekt_id,
        anfrage_id: angebot.anfrage_id,
        auftrag_id: angebot.typ === 'nachtrag' ? angebot.auftrag_id : null,
        titel: angebot.titel,
        vortext: angebot.vortext,
        nachtext: angebot.nachtext,
      })
      .select('id')
      .single(),
  )
  const positionen = daten(await supabase.from('angebot_positionen').select('*').eq('angebot_id', angebot.id).order('sortierung'))
  if (positionen.length > 0) {
    daten(
      await supabase
        .from('angebot_positionen')
        .insert(positionen.map(({ id: _id, gesamt_cents: _g, betrieb_id: _b, angebot_id: _a, ...p }) => ({ ...p, angebot_id: neu.id })))
        .select('id'),
    )
  }
  return neu.id
}

export function portalUrl(token: string): string {
  return `${window.location.origin}/portal/${token}`
}
