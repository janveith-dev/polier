import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Enums, type Neu, type Zeile } from '#/lib/supabase'
import { loeschenMitDateien } from '#/features/dateien/abfragen'
import { neueKennung, pufferAusfuehren } from '#/features/zeiten/puffer-speicher'
import { useKontext } from '#/lib/kontext'
import { anschrift } from '#/lib/format'

export type Auftrag = Zeile<'auftraege'>
export type AuftragStatus = Enums['auftrag_status']
export type Bautagebucheintrag = Zeile<'bautagebuch'>
export type Mangel = Zeile<'maengel'>

type Ort = { strasse: string | null; plz: string | null; ort: string | null }

/** Einsatzort: das Objekt, wenn es eine Anschrift hat, sonst der Kunde. */
export function einsatzort(a: { objekte: (Ort & { bezeichnung: string }) | null; kunden: Ort | null }): { bezeichnung: string | null; text: string } {
  const objekt = a.objekte ? anschrift(a.objekte) : ''
  if (a.objekte && objekt) return { bezeichnung: a.objekte.bezeichnung, text: objekt }
  return { bezeichnung: a.objekte?.bezeichnung ?? null, text: a.kunden ? anschrift(a.kunden) : '' }
}

export function kartenLink(ort: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ort)}`
}

// --- Aufträge ----------------------------------------------------------------

export const auftraegeAbfrage = queryOptions({
  queryKey: ['auftraege', 'liste'],
  queryFn: async () =>
    daten(
      await supabase
        .from('auftraege')
        .select('id, nummer, titel, status, start_geplant, ende_geplant, kunde_id, kunden(anzeigename, strasse, plz, ort), objekte(bezeichnung, strasse, plz, ort)')
        .is('archiviert_am', null)
        .order('erstellt_am', { ascending: false }),
    ),
})

async function auftragLaden(id: string) {
  return daten(
    await supabase
      .from('auftraege')
      .select(
        '*, kunden(id, anzeigename, nummer, strasse, plz, ort, telefon, mobil), objekte(id, bezeichnung, strasse, plz, ort, notiz), mitarbeiter(id, vorname, nachname)',
      )
      .eq('id', id)
      .single(),
  )
}

export type AuftragDetail = Awaited<ReturnType<typeof auftragLaden>>

export const auftragAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['auftraege', id],
    queryFn: () => auftragLaden(id),
  })

function useAuftraegeNeuLaden() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ['auftraege'] })
}

export function useAuftragSpeichern() {
  const neuLaden = useAuftraegeNeuLaden()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'auftraege'> }) =>
      id
        ? daten(await supabase.from('auftraege').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('auftraege').insert(werte).select('id').single()),
    onSuccess: neuLaden,
  })
}

export function useAuftragAendern(id: string) {
  const neuLaden = useAuftraegeNeuLaden()
  return useMutation({
    mutationFn: async (werte: Aenderung<'auftraege'>) => daten(await supabase.from('auftraege').update(werte).eq('id', id).select('id').single()),
    onSuccess: neuLaden,
  })
}

// --- Angebote und Rechnungen zum Auftrag (nur Büro) --------------------------

export const auftragAngeboteAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['angebote', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('angebote')
          .select('id, nummer, titel, typ, status, netto_cents, brutto_cents, datum')
          .eq('auftrag_id', auftragId)
          .order('erstellt_am'),
      ),
  })

export const auftragRechnungenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['rechnungen', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('rechnungen')
          .select('id, nummer, titel, typ, status, netto_cents, brutto_cents, forderung_cents, bezahlt_cents, datum, faellig_am')
          .eq('auftrag_id', auftragId)
          .order('erstellt_am'),
      ),
  })

export function useNachtragAnlegen(auftrag: Pick<Auftrag, 'id' | 'kunde_id' | 'objekt_id'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (titel: string) =>
      daten(
        await supabase
          .from('angebote')
          .insert({ typ: 'nachtrag', auftrag_id: auftrag.id, kunde_id: auftrag.kunde_id, objekt_id: auftrag.objekt_id, titel })
          .select('id')
          .single(),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['angebote'] }),
  })
}

export function useRechnungErstellen(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ typ, prozent }: { typ: 'rechnung' | 'abschlag' | 'schluss' | 'teil'; prozent?: number }) =>
      daten(await supabase.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: typ, p_abschlag_prozent: prozent })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rechnungen'] }),
  })
}

// --- Termine und Zeiten (nur lesen) ------------------------------------------

export const auftragTermineAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['termine', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('termine')
          .select('id, titel, art, beginn, ende, ganztaegig, ort, termin_mitarbeiter(mitarbeiter(id, vorname, nachname, farbe))')
          .eq('auftrag_id', auftragId)
          .order('beginn'),
      ),
  })

export const auftragZeitenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['zeiten', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('zeiten')
          .select('id, beginn, ende, pause_minuten, minuten, taetigkeit, status, angebot_position_id, mitarbeiter_id, mitarbeiter!zeiten_mitarbeiter_fkey(vorname, nachname, farbe)')
          .eq('auftrag_id', auftragId)
          .order('beginn', { ascending: false }),
      ),
  })

// --- Bautagebuch ---------------------------------------------------------------

export const bautagebuchAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['bautagebuch', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('bautagebuch')
          .select('*, mitarbeiter(vorname, nachname)')
          .eq('auftrag_id', auftragId)
          .order('datum', { ascending: false })
          .order('erstellt_am', { ascending: false }),
      ),
  })

/**
 * Speichert einen Eintrag. Ein neuer Eintrag geht ohne Netz in den
 * Zwischenspeicher des Geräts (`'gepuffert'`); ändern braucht Netz.
 */
export function useBautagebuchSpeichern(auftragId: string) {
  const queryClient = useQueryClient()
  const { mitarbeiter } = useKontext()
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, werte }: { id?: string; werte: { datum: string; wetter: string | null; text: string } }): Promise<'ok' | 'gepuffert'> => {
      if (!id) return pufferAusfuehren(mitarbeiter.id, { art: 'tagebuch_anlegen', id: neueKennung(), werte: { auftrag_id: auftragId, ...werte } })
      daten(await supabase.from('bautagebuch').update(werte).eq('id', id).select('id').single())
      return 'ok'
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bautagebuch'] }),
  })
}

export function useBautagebuchLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => loeschenMitDateien('bautagebuch', [id], async () => daten(await supabase.from('bautagebuch').delete().eq('id', id).select('id'))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bautagebuch'] }),
  })
}

// --- Mängel ----------------------------------------------------------------------

export const maengelAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['maengel', { auftragId }],
    queryFn: async () =>
      daten(
        await supabase
          .from('maengel')
          .select('*')
          .eq('auftrag_id', auftragId)
          .order('behoben_am', { ascending: false, nullsFirst: true })
          .order('frist', { nullsFirst: false })
          .order('erstellt_am'),
      ),
  })

export function useMangelSpeichern(auftragId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Aenderung<'maengel'> & { titel?: string } }) =>
      id
        ? daten(await supabase.from('maengel').update(werte).eq('id', id).select('id').single())
        : daten(
            await supabase
              .from('maengel')
              .insert({ ...werte, titel: werte.titel ?? '', auftrag_id: auftragId })
              .select('id')
              .single(),
          ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maengel'] }),
  })
}

export function useMangelLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => loeschenMitDateien('mangel', [id], async () => daten(await supabase.from('maengel').delete().eq('id', id).select('id'))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maengel'] }),
  })
}
