import { queryOptions } from '@tanstack/react-query'
import { daten, supabase, type Zeile } from '#/lib/supabase'
import type { AbzugArt, RaumMasse } from './rechnen'
import type { ZeilenQuelle } from './zeilen'

export type Abzug = Omit<Zeile<'aufmass_abzuege'>, 'art'> & { art: AbzugArt }
/** Leistung in einem Raum mit der Quelle ihrer Menge. */
export type RaumZeile = Omit<Zeile<'aufmass_zeilen'>, 'quelle'> & { quelle: ZeilenQuelle }
export type Raum = Zeile<'aufmass_raeume'> & { aufmass_abzuege: Abzug[]; aufmass_zeilen: RaumZeile[] }

const RAUM_FELDER = 'laenge_m, breite_m, hoehe_m, zusatz_wand_m2, zusatz_decke_m2, aufmass_abzuege(art, breite_m, hoehe_m, anzahl)'

export const aufmasseAbfrage = queryOptions({
  queryKey: ['aufmasse', 'liste'],
  queryFn: async () =>
    daten(
      await supabase
        .from('aufmasse')
        .select(`id, titel, datum, vob_uebermessen, kunde_id, angebot_id, kunden(anzeigename, ort), aufmass_raeume(${RAUM_FELDER})`)
        .order('datum', { ascending: false })
        .order('erstellt_am', { ascending: false }),
    ),
})

export const aufmassAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['aufmasse', id],
    queryFn: async () => {
      const aufmass = daten(
        await supabase
          .from('aufmasse')
          .select('*, kunden(id, anzeigename, strasse, plz, ort), objekte(id, bezeichnung), aufmass_raeume(*, aufmass_abzuege(*), aufmass_zeilen(*))')
          .eq('id', id)
          .order('sortierung', { referencedTable: 'aufmass_raeume' })
          .single(),
      )
      const raeume = (aufmass.aufmass_raeume as Raum[]).map((r) => ({ ...r, aufmass_zeilen: [...r.aufmass_zeilen].sort((a, b) => a.sortierung - b.sortierung) }))
      return { ...aufmass, aufmass_raeume: raeume }
    },
  })

/** Das verknüpfte Angebot, falls es eins gibt. Monteure sehen Angebote nicht, die Abfrage liefert dann nichts. */
export const aufmassAngebotAbfrage = (angebotId: string | null) =>
  queryOptions({
    queryKey: ['aufmasse', 'angebot', angebotId],
    enabled: angebotId !== null,
    queryFn: async () => (await supabase.from('angebote').select('id, nummer, titel, status').eq('id', angebotId!).maybeSingle()).data,
  })

/** Zeile aus der Datenbank als Eingabe für die Rechenregeln. */
export function masse(raum: {
  laenge_m: number
  breite_m: number
  hoehe_m: number
  zusatz_wand_m2: number
  zusatz_decke_m2: number
  aufmass_abzuege: { art: string; breite_m: number; hoehe_m: number; anzahl: number }[]
}): RaumMasse {
  return {
    laenge_m: raum.laenge_m,
    breite_m: raum.breite_m,
    hoehe_m: raum.hoehe_m,
    zusatz_wand_m2: raum.zusatz_wand_m2,
    zusatz_decke_m2: raum.zusatz_decke_m2,
    abzuege: raum.aufmass_abzuege.map((a) => ({ art: a.art as AbzugArt, breite_m: a.breite_m, hoehe_m: a.hoehe_m, anzahl: a.anzahl })),
  }
}
