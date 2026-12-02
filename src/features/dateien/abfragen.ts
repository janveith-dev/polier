import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, fehlertext, supabase, type Zeile } from '#/lib/supabase'

// Fotos und Dateien zu einem Datensatz. Die Datei liegt im Storage-Bucket
// "dateien" unter <betrieb>/<bezug>/<bezug_id>/…, die Tabelle dateien hält
// Name, Größe und den Verweis. Lesen läuft über kurzlebige signierte Adressen.

export type DateiBezug =
  | 'kunde'
  | 'objekt'
  | 'anfrage'
  | 'angebot'
  | 'auftrag'
  | 'bautagebuch'
  | 'mangel'
  | 'rechnung'
  | 'aufmass'
  | 'aufmass_raum'
  | 'fahrzeug'
  | 'protokoll'
  | 'subunternehmer'
  | 'subunternehmer_nachweis'
  | 'eingangsrechnung'
  | 'bestellung'
export type Datei = Zeile<'dateien'> & { url: string | null }

const BUCKET = 'dateien'
export const MAX_BYTES = 25 * 1024 * 1024
const MAX_KANTE = 2000

export const dateienAbfrage = (bezug: DateiBezug, bezugId: string) =>
  queryOptions({
    queryKey: ['dateien', bezug, bezugId],
    queryFn: async (): Promise<Datei[]> => {
      const zeilen = daten(await supabase.from('dateien').select('*').eq('bezug', bezug).eq('bezug_id', bezugId).order('erstellt_am'))
      if (zeilen.length === 0) return []
      const signiert = await supabase.storage.from(BUCKET).createSignedUrls(
        zeilen.map((z) => z.pfad),
        3600,
      )
      return zeilen.map((z, i) => ({ ...z, url: signiert.data?.[i]?.signedUrl ?? null }))
    },
    // Die signierten Adressen gelten eine Stunde.
    staleTime: 40 * 60_000,
  })

export function istBild(mime: string | null | undefined): boolean {
  return Boolean(mime?.startsWith('image/'))
}

/** Dateiname ohne Zeichen, die in Pfaden Ärger machen. */
export function sichererName(name: string): string {
  const sauber = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (sauber || 'datei').slice(-80)
}

/**
 * Handyfotos sind oft 5 bis 10 MB groß. Vor dem Hochladen werden Bilder auf
 * höchstens 2000 px Kantenlänge verkleinert und als JPEG gespeichert. Alles
 * andere (PDF, bereits kleine Bilder) bleibt unverändert.
 */
export async function verkleinern(datei: File): Promise<{ blob: Blob; name: string; mime: string }> {
  const unveraendert = { blob: datei, name: datei.name, mime: datei.type || 'application/octet-stream' }
  if (!/^image\/(jpeg|png|webp)$/.test(datei.type) || typeof createImageBitmap !== 'function') return unveraendert
  try {
    const bild = await createImageBitmap(datei)
    const faktor = Math.min(1, MAX_KANTE / Math.max(bild.width, bild.height))
    if (faktor === 1 && datei.size < 600_000) return unveraendert
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bild.width * faktor)
    canvas.height = Math.round(bild.height * faktor)
    const ctx = canvas.getContext('2d')
    if (!ctx) return unveraendert
    // Weißer Grund, damit durchsichtige PNGs im JPEG nicht schwarz werden.
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bild, 0, 0, canvas.width, canvas.height)
    bild.close()
    const blob = await new Promise<Blob | null>((fertig) => canvas.toBlob(fertig, 'image/jpeg', 0.82))
    if (!blob || blob.size >= datei.size) return unveraendert
    return { blob, name: datei.name.replace(/\.[^.]+$/, '') + '.jpg', mime: 'image/jpeg' }
  } catch {
    return unveraendert
  }
}

export async function dateiHochladen(datei: File, bezug: DateiBezug, bezugId: string, betriebId: string): Promise<void> {
  if (datei.size > MAX_BYTES && !datei.type.startsWith('image/')) throw new Error(`„${datei.name}“ ist größer als 25 MB.`)
  const { blob, name, mime } = await verkleinern(datei)
  if (blob.size > MAX_BYTES) throw new Error(`„${datei.name}“ ist größer als 25 MB.`)
  const pfad = `${betriebId}/${bezug}/${bezugId}/${crypto.randomUUID()}-${sichererName(name)}`
  const hochgeladen = await supabase.storage.from(BUCKET).upload(pfad, blob, { contentType: mime, upsert: false })
  if (hochgeladen.error) throw new Error(fehlertext(hochgeladen.error.message))
  const zeile = await supabase.from('dateien').insert({ pfad, name, mime, groesse: blob.size, bezug, bezug_id: bezugId }).select('id')
  if (zeile.error) {
    // Ohne Verweis wäre die Datei unauffindbar: wieder entfernen.
    await supabase.storage.from(BUCKET).remove([pfad])
    throw new Error(fehlertext(zeile.error.message))
  }
}

export function useDateienHochladen(bezug: DateiBezug, bezugId: string, betriebId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (dateien: File[]) => {
      const fehler: string[] = []
      for (const d of dateien) {
        try {
          await dateiHochladen(d, bezug, bezugId, betriebId)
        } catch (e) {
          fehler.push(e instanceof Error ? e.message : `„${d.name}“ ließ sich nicht hochladen.`)
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['dateien', bezug, bezugId] })
      if (fehler.length > 0) throw new Error(fehler.join(' '))
      return dateien.length
    },
  })
}

export function useDateiLoeschen(bezug: DateiBezug, bezugId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (datei: Pick<Datei, 'id' | 'pfad'>) => {
      // Erst der Verweis: Ihn schützt RLS (Büro alles, Monteure nur eigene).
      const geloescht = daten(await supabase.from('dateien').delete().eq('id', datei.id).select('id'))
      if (geloescht.length === 0) throw new Error('Diese Datei darfst du nicht löschen.')
      await supabase.storage.from(BUCKET).remove([datei.pfad])
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['dateien', bezug, bezugId] }),
  })
}

/**
 * Löscht einen Datensatz samt seiner Dateien im Storage. Die Pfade werden
 * vorher gemerkt: Mit dem Datensatz räumt die Datenbank auch die Verweise weg.
 */
export async function loeschenMitDateien<T>(bezug: DateiBezug, ids: string[], loeschen: () => Promise<T>): Promise<T> {
  const verweise = ids.length ? await supabase.from('dateien').select('pfad').eq('bezug', bezug).in('bezug_id', ids) : { data: [] }
  const ergebnis = await loeschen()
  const pfade = (verweise.data ?? []).map((d) => d.pfad)
  if (pfade.length > 0) await supabase.storage.from(BUCKET).remove(pfade)
  return ergebnis
}

export function groesse(bytes: number | null | undefined): string {
  if (!bytes) return ''
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
