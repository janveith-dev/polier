import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { portalUrl } from '#/features/angebote/abfragen'
import { istBild } from '#/features/dateien/abfragen'
import { daten, fehlertext, supabase, type Zeile } from '#/lib/supabase'

export type Abschlussbericht = Zeile<'abschlussberichte'>

export type BerichtFoto = {
  datei_id: string
  url: string
  titel: string
}

/** Signierte Fotoadressen gelten so lange wie der Kundenlink. */
export const FOTO_GUELTIG_SEKUNDEN = 180 * 24 * 3600
export const MAX_FOTOS = 24

/** Fotos aus dem jsonb lesen. Was nicht passt, fällt weg. */
export function fotosLesen(roh: unknown): BerichtFoto[] {
  if (!Array.isArray(roh)) return []
  return roh.flatMap((f) => {
    if (!f || typeof f !== 'object') return []
    const { datei_id, url, titel } = f as Record<string, unknown>
    if (typeof datei_id !== 'string' || typeof url !== 'string') return []
    return [{ datei_id, url, titel: typeof titel === 'string' ? titel : '' }]
  })
}

export const berichtAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['abschlussbericht', auftragId],
    queryFn: async (): Promise<Abschlussbericht | null> => {
      const antwort = await supabase.from('abschlussberichte').select('*').eq('auftrag_id', auftragId).maybeSingle()
      if (antwort.error) throw new Error(fehlertext(antwort.error.message))
      return antwort.data
    },
  })

export const berichtLinksAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['abschlussbericht', auftragId, 'links'],
    // Der Link zur Projektseite hängt am selben Auftrag und gehört nicht hierher.
    queryFn: async () => daten(await supabase.from('portal_links').select('*').eq('auftrag_id', auftragId).eq('projekt', false).order('erstellt_am', { ascending: false }).limit(20)),
  })

export interface FotoKandidat {
  id: string
  name: string
  pfad: string
  /** Woher das Foto stammt: Auftrag, Bautagebuch oder Mangel */
  bezug: string
  /** Vorschau, eine Stunde gültig */
  vorschau: string | null
}

/** Alle Bilder des Auftrags: am Auftrag selbst, an Bautagebuch-Einträgen und an Mängeln. */
export const fotoKandidatenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['abschlussbericht', auftragId, 'kandidaten'],
    queryFn: async (): Promise<FotoKandidat[]> => {
      const [tagebuch, maengel] = await Promise.all([
        supabase.from('bautagebuch').select('id').eq('auftrag_id', auftragId),
        supabase.from('maengel').select('id').eq('auftrag_id', auftragId),
      ])
      const tagebuchIds = daten(tagebuch).map((z) => z.id)
      const maengelIds = daten(maengel).map((z) => z.id)
      const abfragen = [
        supabase.from('dateien').select('id, name, pfad, mime, bezug, erstellt_am').eq('bezug', 'auftrag').eq('bezug_id', auftragId),
        ...(tagebuchIds.length ? [supabase.from('dateien').select('id, name, pfad, mime, bezug, erstellt_am').eq('bezug', 'bautagebuch').in('bezug_id', tagebuchIds)] : []),
        ...(maengelIds.length ? [supabase.from('dateien').select('id, name, pfad, mime, bezug, erstellt_am').eq('bezug', 'mangel').in('bezug_id', maengelIds)] : []),
      ]
      const zeilen = (await Promise.all(abfragen)).flatMap((a) => daten(a)).filter((d) => istBild(d.mime))
      zeilen.sort((a, b) => a.erstellt_am.localeCompare(b.erstellt_am))
      if (zeilen.length === 0) return []
      const signiert = await supabase.storage.from('dateien').createSignedUrls(
        zeilen.map((z) => z.pfad),
        3600,
      )
      return zeilen.map((z, i) => ({ id: z.id, name: z.name, pfad: z.pfad, bezug: z.bezug, vorschau: signiert.data?.[i]?.signedUrl ?? null }))
    },
    staleTime: 40 * 60_000,
  })

/**
 * Erzeugt für gewählte Dateien signierte Adressen mit 180 Tagen Laufzeit.
 * Dateien, die es nicht mehr gibt, fallen weg. Die Reihenfolge bleibt.
 */
export async function fotosSignieren(auswahl: readonly { datei_id: string; titel: string }[]): Promise<BerichtFoto[]> {
  if (auswahl.length === 0) return []
  const zeilen = daten(
    await supabase
      .from('dateien')
      .select('id, pfad')
      .in(
        'id',
        auswahl.map((a) => a.datei_id),
      ),
  )
  const pfade = new Map(zeilen.map((z) => [z.id, z.pfad]))
  const vorhanden = auswahl.filter((a) => pfade.has(a.datei_id))
  if (vorhanden.length === 0) return []
  const signiert = await supabase.storage.from('dateien').createSignedUrls(
    vorhanden.map((a) => pfade.get(a.datei_id)!),
    FOTO_GUELTIG_SEKUNDEN,
  )
  if (signiert.error) throw new Error(fehlertext(signiert.error.message))
  return vorhanden.flatMap((a, i) => {
    const url = signiert.data?.[i]?.signedUrl
    return url ? [{ datei_id: a.datei_id, url, titel: a.titel }] : []
  })
}

/** Signiert die Fotos eines bestehenden Berichts neu, damit sie so lange gelten wie der Link. */
export async function berichtFotosErneuern(auftragId: string): Promise<void> {
  const antwort = await supabase.from('abschlussberichte').select('fotos').eq('auftrag_id', auftragId).maybeSingle()
  if (antwort.error) throw new Error(fehlertext(antwort.error.message))
  if (!antwort.data) return
  const alt = fotosLesen(antwort.data.fotos)
  if (alt.length === 0) return
  const neu = await fotosSignieren(alt)
  daten(await supabase.from('abschlussberichte').update({ fotos: neu }).eq('auftrag_id', auftragId).select('auftrag_id'))
}

export interface BerichtWerte {
  zusammenfassung: string | null
  hinweise: string | null
  leistungen_zeigen: boolean
  bautagebuch_zeigen: boolean
  fotos: { datei_id: string; titel: string }[]
}

export function useBerichtSpeichern(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: BerichtWerte) => {
      const fotos = await fotosSignieren(werte.fotos)
      return daten(
        await supabase
          .from('abschlussberichte')
          .upsert({ auftrag_id: auftragId, zusammenfassung: werte.zusammenfassung, hinweise: werte.hinweise, leistungen_zeigen: werte.leistungen_zeigen, bautagebuch_zeigen: werte.bautagebuch_zeigen, fotos }, { onConflict: 'auftrag_id' })
          .select()
          .single(),
      )
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['abschlussbericht', auftragId] }),
  })
}

/** Gibt den Bericht frei und liefert den Link. Die Fotos werden vorher frisch signiert, damit sie so lange gelten wie der Link. */
export function useBerichtFreigeben(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      await berichtFotosErneuern(auftragId)
      const token = daten(await supabase.rpc('abschlussbericht_freigeben', { p_auftrag_id: auftragId }))
      return portalUrl(token)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['abschlussbericht', auftragId] })
      void queryClient.invalidateQueries({ queryKey: ['kundenlinks'] })
      void queryClient.invalidateQueries({ queryKey: ['verlauf'] })
    },
  })
}
