import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { addDays, parseISO } from 'date-fns'
import { einsatzort } from '#/features/auftraege/abfragen'
import { beruehrtTag } from '#/features/planung/woche'
import { anschrift } from '#/lib/format'
import { istAbwesenheit } from '#/lib/status'
import { daten, supabase } from '#/lib/supabase'

// Tagesroute: die Termine einer Person an einem Tag als Stopps, dazu die
// Reihenfolge, in der sie angefahren werden. Gespeichert wird nur die
// Reihenfolge (eine Zeile je Person und Tag), die Stopps kommen aus der Plantafel.

const KUNDE = 'anzeigename, telefon, mobil, strasse, plz, ort'

async function termineLaden(mitarbeiterId: string, tag: string) {
  const von = parseISO(tag)
  const bis = addDays(von, 1)
  const termine = daten(
    await supabase
      .from('termine')
      .select(
        `id, titel, art, beginn, ende, ganztaegig, ort, notiz, eigene:termin_mitarbeiter!inner(mitarbeiter_id), auftraege(id, nummer, titel, kunden(${KUNDE}), objekte(bezeichnung, strasse, plz, ort)), kunden(${KUNDE})`,
      )
      .eq('eigene.mitarbeiter_id', mitarbeiterId)
      .lt('beginn', bis.toISOString())
      .gte('ende', von.toISOString())
      .order('beginn'),
  )
  return termine.filter((t) => beruehrtTag(t, von))
}

type RoutenTerminZeile = Awaited<ReturnType<typeof termineLaden>>[number]

/** Woher die Adresse eines Stopps stammt. */
export type AdressQuelle = 'termin' | 'einsatzort' | 'kunde'

export interface Stopp {
  id: string
  titel: string
  art: RoutenTerminZeile['art']
  beginn: string
  ende: string
  ganztaegig: boolean
  notiz: string | null
  kunde: string | null
  telefon: string | null
  /** leer, wenn nirgends eine Adresse steht */
  adresse: string
  /** z. B. der Name des Objekts */
  adressZusatz: string | null
  adressQuelle: AdressQuelle | null
  auftrag: { id: string; nummer: string | null; titel: string } | null
}

/** Adresse eines Termins: der eigene Ort, sonst der Einsatzort des Auftrags, sonst die Anschrift des Kunden. */
export function stoppAdresse(t: Pick<RoutenTerminZeile, 'ort' | 'auftraege' | 'kunden'>): { adresse: string; zusatz: string | null; quelle: AdressQuelle | null } {
  const eigener = t.ort?.trim() ?? ''
  if (eigener) return { adresse: eigener, zusatz: null, quelle: 'termin' }
  if (t.auftraege) {
    const ort = einsatzort(t.auftraege)
    if (ort.text) {
      const amObjekt = t.auftraege.objekte !== null && anschrift(t.auftraege.objekte) !== ''
      return { adresse: ort.text, zusatz: amObjekt ? ort.bezeichnung : null, quelle: amObjekt ? 'einsatzort' : 'kunde' }
    }
  }
  const kunde = t.auftraege?.kunden ?? t.kunden
  const beimKunden = kunde ? anschrift(kunde) : ''
  return beimKunden ? { adresse: beimKunden, zusatz: null, quelle: 'kunde' } : { adresse: '', zusatz: null, quelle: null }
}

function alsStopp(t: RoutenTerminZeile): Stopp {
  const kunde = t.auftraege?.kunden ?? t.kunden
  const ort = stoppAdresse(t)
  return {
    id: t.id,
    titel: t.titel,
    art: t.art,
    beginn: t.beginn,
    ende: t.ende,
    ganztaegig: t.ganztaegig,
    notiz: t.notiz,
    kunde: kunde?.anzeigename ?? null,
    telefon: kunde?.mobil?.trim() || kunde?.telefon?.trim() || null,
    adresse: ort.adresse,
    adressZusatz: ort.zusatz,
    adressQuelle: ort.quelle,
    auftrag: t.auftraege ? { id: t.auftraege.id, nummer: t.auftraege.nummer, titel: t.auftraege.titel } : null,
  }
}

export interface RoutenTag {
  /** Termine mit Anfahrt, nach Uhrzeit */
  stopps: Stopp[]
  /** Urlaub, Krankheit und andere Abwesenheiten: Sie sind keine Stopps, stehen aber als Hinweis über der Route. */
  abwesend: { id: string; art: RoutenTerminZeile['art']; titel: string }[]
}

/** Was eine Person an einem Tag (yyyy-MM-dd) auf der Plantafel hat. */
export const routenTagAbfrage = (mitarbeiterId: string, tag: string) =>
  queryOptions({
    queryKey: ['termine', 'route', mitarbeiterId, tag],
    queryFn: async (): Promise<RoutenTag> => {
      const termine = await termineLaden(mitarbeiterId, tag)
      return {
        stopps: termine.filter((t) => !istAbwesenheit(t.art)).map(alsStopp),
        abwesend: termine.filter((t) => istAbwesenheit(t.art)).map((t) => ({ id: t.id, art: t.art, titel: t.titel })),
      }
    },
  })

/** Die gespeicherte Route einer Person für einen Tag, null wenn es keine gibt. */
export const tagesrouteAbfrage = (mitarbeiterId: string, tag: string) =>
  queryOptions({
    queryKey: ['tagesrouten', mitarbeiterId, tag],
    queryFn: async () => daten(await supabase.from('tagesrouten').select('id, reihenfolge, start_adresse, aktualisiert_am').eq('mitarbeiter_id', mitarbeiterId).eq('datum', tag).maybeSingle()),
  })

export interface RouteEingabe {
  mitarbeiterId: string
  tag: string
  reihenfolge: string[]
  startAdresse: string | null
}

/** Speichert Reihenfolge und Start. Je Person und Tag gibt es eine Zeile. */
export function useTagesrouteSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ mitarbeiterId, tag, reihenfolge, startAdresse }: RouteEingabe) =>
      daten(
        await supabase
          .from('tagesrouten')
          .upsert({ mitarbeiter_id: mitarbeiterId, datum: tag, reihenfolge, start_adresse: startAdresse }, { onConflict: 'betrieb_id,mitarbeiter_id,datum' })
          .select('id, reihenfolge, start_adresse, aktualisiert_am')
          .single(),
      ),
    onSuccess: (zeile, { mitarbeiterId, tag }) => {
      queryClient.setQueryData(tagesrouteAbfrage(mitarbeiterId, tag).queryKey, zeile)
    },
  })
}
