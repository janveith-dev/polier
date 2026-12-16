import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { BadgeVariante } from '#/components/ui/bausteine'
import { loeschenMitDateien } from '#/features/dateien/abfragen'
import type { Json } from '#/lib/datenbank.typen'
import type { Gewerk } from '#/lib/kontext'
import { daten, fehlertext, supabase, type Aenderung, type Zeile } from '#/lib/supabase'
import { fehlendeStandardVorlagen } from './standard-vorlagen'
import { mangelTitel, type ProtokollFeld, type ProtokollMangel } from './typen'

// Protokolle (Prüfung, Abnahme, Übergabe) und ihre Vorlagen. Nicht zu
// verwechseln mit der Tabelle `protokoll`: Das ist das Änderungsprotokoll.

export type Vorlage = Zeile<'protokoll_vorlagen'>
export type ProtokollStatus = 'entwurf' | 'abgeschlossen'

export const PROTOKOLL_STATUS: Record<ProtokollStatus, { label: string; variante: BadgeVariante }> = {
  entwurf: { label: 'Entwurf', variante: 'neutral' },
  abgeschlossen: { label: 'Abgeschlossen', variante: 'erfolg' },
}

/** Die Spalte ist Text mit Check-Constraint. Alles Unbekannte behandeln wir wie einen Entwurf. */
export function protokollStatus(status: string): ProtokollStatus {
  return status === 'abgeschlossen' ? 'abgeschlossen' : 'entwurf'
}

/** Unterschriften sind PNG-Data-URLs. Mehr nimmt die Spalte nicht an. */
export const UNTERSCHRIFT_MAX_ZEICHEN = 400_000

/** jsonb-Spalten nehmen nur `Json`; unsere Typen sind enger und passen hinein. */
export const alsJson = (wert: unknown): NonNullable<Json> => wert as NonNullable<Json>

// --- Vorlagen ----------------------------------------------------------------

export const vorlagenAbfrage = queryOptions({
  queryKey: ['protokoll-vorlagen'],
  queryFn: async () => daten(await supabase.from('protokoll_vorlagen').select('*').order('sortierung').order('bezeichnung')),
})

export const vorlageAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['protokoll-vorlagen', id],
    queryFn: async () => daten(await supabase.from('protokoll_vorlagen').select('*').eq('id', id).single()),
  })

export interface VorlageWerte {
  bezeichnung: string
  beschreibung: string | null
  gewerk: Gewerk | null
  felder: ProtokollFeld[]
  mit_maengelliste: boolean
  aktiv: boolean
}

export function useVorlageSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: VorlageWerte }) => {
      const zeile = { ...werte, felder: alsJson(werte.felder) }
      return id
        ? daten(await supabase.from('protokoll_vorlagen').update(zeile).eq('id', id).select('id').single())
        : daten(await supabase.from('protokoll_vorlagen').insert(zeile).select('id').single())
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['protokoll-vorlagen'] }),
  })
}

export function useVorlageAktiv() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, aktiv }: { id: string; aktiv: boolean }) =>
      daten(await supabase.from('protokoll_vorlagen').update({ aktiv }).eq('id', id).select('id').single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['protokoll-vorlagen'] }),
  })
}

/** Legt eine Kopie an. Die Schlüssel der Felder bleiben, sie gelten nur innerhalb einer Vorlage. */
export function useVorlageDuplizieren() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vorlage: Vorlage) =>
      daten(
        await supabase
          .from('protokoll_vorlagen')
          .insert({
            bezeichnung: `${vorlage.bezeichnung} (Kopie)`,
            beschreibung: vorlage.beschreibung,
            gewerk: vorlage.gewerk,
            felder: vorlage.felder,
            mit_maengelliste: vorlage.mit_maengelliste,
            aktiv: vorlage.aktiv,
            sortierung: vorlage.sortierung,
          })
          .select('id')
          .single(),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['protokoll-vorlagen'] }),
  })
}

export function useVorlageLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const geloescht = daten(await supabase.from('protokoll_vorlagen').delete().eq('id', id).select('id'))
      if (geloescht.length === 0) throw new Error('Diese Vorlage darfst du nicht löschen.')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['protokoll-vorlagen'] }),
  })
}

/**
 * Legt die mitgelieferten Vorlagen, die zum Betrieb passen, als eigene an.
 * Liest vorher frisch nach, damit zwei Klicks keine Vorlage doppelt anlegen.
 */
export function useStandardVorlagenUebernehmen(gewerke: readonly Gewerk[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const vorhandene = daten(await supabase.from('protokoll_vorlagen').select('bezeichnung, sortierung'))
      const fehlende = fehlendeStandardVorlagen(gewerke, vorhandene)
      if (fehlende.length === 0) return 0
      const start = vorhandene.reduce((max, v) => Math.max(max, v.sortierung), 0)
      daten(
        await supabase
          .from('protokoll_vorlagen')
          .insert(
            fehlende.map((v, i) => ({
              bezeichnung: v.bezeichnung,
              beschreibung: v.beschreibung,
              gewerk: v.gewerk,
              felder: alsJson(v.felder),
              mit_maengelliste: v.mit_maengelliste,
              sortierung: start + i + 1,
            })),
          )
          .select('id'),
      )
      return fehlende.length
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['protokoll-vorlagen'] }),
  })
}

// --- Protokolle --------------------------------------------------------------

// Die Liste lädt bewusst keine Unterschriften und Werte: Das wären je
// Protokoll bis zu 800 kB.
const LISTE = 'id, titel, status, durchgefuehrt_am, maengel, mit_maengelliste, auftrag_id, kunde_id, erstellt_von, kunden(id, anzeigename), auftraege(id, nummer, titel), mitarbeiter(vorname, nachname)' as const

async function protokolleLaden() {
  return daten(await supabase.from('protokolle').select(LISTE).order('durchgefuehrt_am', { ascending: false }).order('erstellt_am', { ascending: false }))
}
export type ProtokollZeile = Awaited<ReturnType<typeof protokolleLaden>>[number]

export const protokolleAbfrage = queryOptions({ queryKey: ['protokolle', 'liste'], queryFn: protokolleLaden })

export const auftragProtokolleAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['protokolle', 'auftrag', auftragId],
    queryFn: async () =>
      daten(
        await supabase
          .from('protokolle')
          .select('id, titel, status, durchgefuehrt_am, maengel, mit_maengelliste, portal_sichtbar')
          .eq('auftrag_id', auftragId)
          .order('durchgefuehrt_am', { ascending: false })
          .order('erstellt_am', { ascending: false }),
      ),
  })

const DETAIL =
  '*, kunden(id, anzeigename, strasse, plz, ort), objekte(id, bezeichnung, strasse, plz, ort), auftraege(id, nummer, titel), mitarbeiter(vorname, nachname)' as const

async function protokollLaden(id: string) {
  return daten(await supabase.from('protokolle').select(DETAIL).eq('id', id).single())
}
export type ProtokollDetail = Awaited<ReturnType<typeof protokollLaden>>

export const protokollAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['protokolle', 'detail', id],
    queryFn: () => protokollLaden(id),
  })

/** Aufträge für die Auswahl im Anlegen-Dialog, mit Kunde und Objekt zum Übernehmen. */
export const protokollAuftraegeAbfrage = queryOptions({
  queryKey: ['auftraege', 'auswahl', 'protokoll'],
  queryFn: async () =>
    daten(
      await supabase
        .from('auftraege')
        .select('id, nummer, titel, kunde_id, objekt_id, kunden(anzeigename)')
        .in('status', ['geplant', 'in_arbeit', 'abgeschlossen'])
        .is('archiviert_am', null)
        .order('erstellt_am', { ascending: false }),
    ),
  staleTime: 30_000,
})

function listenVeraltet(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['protokolle', 'liste'] }),
    queryClient.invalidateQueries({ queryKey: ['protokolle', 'auftrag'] }),
  ])
}

export interface ProtokollNeu {
  titel: string
  durchgefuehrt_am: string
  vorlage_id: string | null
  /** Schnappschuss der Vorlage: Spätere Änderungen an ihr lassen das Protokoll, wie es ist. */
  felder: ProtokollFeld[]
  mit_maengelliste: boolean
  auftrag_id: string | null
  kunde_id: string | null
  objekt_id: string | null
}

export function useProtokollAnlegen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (neu: ProtokollNeu) => daten(await supabase.from('protokolle').insert({ ...neu, felder: alsJson(neu.felder) }).select('id').single()),
    onSuccess: () => listenVeraltet(queryClient),
  })
}

/** Was sich an einem Protokoll von der Ausfüllseite aus ändern lässt. portal_sichtbar gehört bewusst nicht dazu. */
export type ProtokollAenderung = Pick<
  Aenderung<'protokolle'>,
  'titel' | 'durchgefuehrt_am' | 'werte' | 'maengel' | 'monteur_name' | 'monteur_unterschrift' | 'kunde_name' | 'kunde_unterschrift' | 'status'
>

/** So lange darf das Schreiben hängen, bevor es als „kein Netz“ gilt. Zwei Unterschriften sind bis zu 800 kB. */
const SCHREIBEN_MS = 30_000

/**
 * Schreibt eine Änderung und legt die Antwort der Datenbank gleich als Stand
 * der Detailabfrage ab. So zeigt die Seite nach dem Zurückkommen nie einen
 * älteren Stand, über den dann weitergeschrieben würde.
 *
 * Mit `erwartet` schreibt die Datenbank nur, wenn das Protokoll noch den
 * Stand von damals hat (`aktualisiert_am`). Sonst kommt `null` zurück und
 * nichts ist geändert: So überschreiben Eingaben, die auf dem Gerät gewartet
 * haben, nicht still, was inzwischen jemand anderes eingetragen hat.
 */
export async function protokollSchreiben(queryClient: QueryClient, id: string, aenderung: ProtokollAenderung, erwartet?: string): Promise<ProtokollDetail | null> {
  const schluessel = protokollAbfrage(id).queryKey
  let zeile: ProtokollDetail
  if (erwartet) {
    const antwort = await supabase.from('protokolle').update(aenderung).eq('id', id).eq('aktualisiert_am', erwartet).select(DETAIL).abortSignal(AbortSignal.timeout(SCHREIBEN_MS)).maybeSingle()
    if (antwort.error) throw new Error(fehlertext(antwort.error.message))
    if (!antwort.data) return null
    zeile = antwort.data
  } else {
    zeile = daten(await supabase.from('protokolle').update(aenderung).eq('id', id).select(DETAIL).abortSignal(AbortSignal.timeout(SCHREIBEN_MS)).single())
  }
  // Ein Nachladen, das vor dem Schreiben losging, brächte den alten Stand zurück.
  await queryClient.cancelQueries({ queryKey: schluessel })
  queryClient.setQueryData(schluessel, zeile)
  void listenVeraltet(queryClient)
  return zeile
}

/**
 * Gibt ein abgeschlossenes Protokoll für die Projektseite des Kunden frei oder
 * nimmt die Freigabe zurück. Das darf nur das Büro, die Datenbank prüft es.
 */
export function useProtokollFreigabe() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, sichtbar }: { id: string; sichtbar: boolean }) => {
      const zeile = daten(await supabase.from('protokolle').update({ portal_sichtbar: sichtbar }).eq('id', id).select('id, portal_sichtbar').single())
      // Einen Entwurf gibt die Datenbank nicht frei, sie meldet dabei aber keinen Fehler.
      if (zeile.portal_sichtbar !== sichtbar) throw new Error('Freigeben lässt sich nur ein abgeschlossenes Protokoll.')
      return zeile
    },
    onSettled: (_zeile, _fehler, { id }) => Promise.all([queryClient.invalidateQueries({ queryKey: protokollAbfrage(id).queryKey }), listenVeraltet(queryClient)]),
  })
}

export function useProtokollLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      loeschenMitDateien('protokoll', [id], async () => {
        // Ohne Recht löscht die Datenbank nichts und meldet auch keinen Fehler.
        const geloescht = daten(await supabase.from('protokolle').delete().eq('id', id).select('id'))
        if (geloescht.length === 0) throw new Error('Dieses Protokoll darfst du nicht löschen.')
      }),
    // Die Detailabfrage bleibt liegen, bis die Seite verlassen ist: Sonst lädt sie ins Leere nach.
    onSuccess: () => listenVeraltet(queryClient),
  })
}

/**
 * Legt einen Mangel aus dem Protokoll in der Mängelliste des Auftrags an und
 * gibt dessen id zurück. Den Verweis am Protokoll setzt der Aufrufer.
 */
export async function mangelAmAuftragAnlegen(auftragId: string, mangel: ProtokollMangel): Promise<string> {
  const titel = mangelTitel(mangel.beschreibung)
  // Die Beschreibung nur mitgeben, wenn sie mehr sagt als der Titel: Sonst stünde am Auftrag zweimal dasselbe.
  const beschreibung = mangel.beschreibung.trim() === titel ? null : mangel.beschreibung
  const zeile = daten(
    await supabase
      .from('maengel')
      .insert({ auftrag_id: auftragId, titel, beschreibung, frist: mangel.frist ?? null })
      .select('id')
      .single(),
  )
  return zeile.id
}

/** Nimmt einen eben angelegten Mangel zurück, wenn der Verweis am Protokoll nicht gespeichert werden konnte. */
export async function mangelAmAuftragZuruecknehmen(mangelId: string): Promise<void> {
  await supabase.from('maengel').delete().eq('id', mangelId)
}
