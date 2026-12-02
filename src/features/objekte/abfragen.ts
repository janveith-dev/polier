import { queryOptions } from '@tanstack/react-query'
import { daten, supabase } from '#/lib/supabase'

/** Alle Objekte des Betriebs mit ihrem Kunden. */
export const objekteListeAbfrage = queryOptions({
  queryKey: ['objekte', 'liste'],
  queryFn: async () => daten(await supabase.from('objekte').select('*, kunden(id, anzeigename)').is('archiviert_am', null).order('bezeichnung')),
})

export const objektAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['objekte', 'einzeln', id],
    queryFn: async () => daten(await supabase.from('objekte').select('*, kunden(*)').eq('id', id).single()),
  })

/** Alles, was am Objekt hängt: Aufträge, Anlagen, Protokolle, Gewährleistungen. */
export const objektBezuegeAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['objekte', 'bezuege', id],
    queryFn: async () => {
      const [auftraege, anlagen, protokolle, gewaehrleistung] = await Promise.all([
        supabase.from('auftraege').select('id, nummer, titel, status').eq('objekt_id', id).order('erstellt_am', { ascending: false }),
        supabase.from('anlagen').select('id, bezeichnung, hersteller, typ, standort').eq('objekt_id', id).order('bezeichnung'),
        supabase.from('protokolle').select('id, titel, durchgefuehrt_am, status').eq('objekt_id', id).order('durchgefuehrt_am', { ascending: false }),
        supabase.from('gewaehrleistung_uebersicht').select('*').eq('objekt_id', id).order('frist_bis'),
      ])
      return { auftraege: daten(auftraege), anlagen: daten(anlagen), protokolle: daten(protokolle), gewaehrleistung: daten(gewaehrleistung) }
    },
  })
