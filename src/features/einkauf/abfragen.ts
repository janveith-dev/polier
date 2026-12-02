import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Neu, type Zeile } from '#/lib/supabase'
import { bestellvorschlag, type Bedarf, type KatalogAngabe, type VorschlagZeile } from './rechnen'

export type Lieferant = Zeile<'lieferanten'>
export type Bestellung = Zeile<'bestellungen'>
export type BestellPosition = Zeile<'bestell_positionen'>

// --- Lieferanten ------------------------------------------------------------

export const lieferantenAbfrage = queryOptions({
  queryKey: ['lieferanten'],
  queryFn: async () => daten(await supabase.from('lieferanten').select('*').order('name')),
  staleTime: 30_000,
})

export function useLieferantSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Neu<'lieferanten'> }) =>
      id
        ? daten(await supabase.from('lieferanten').update(werte as Aenderung<'lieferanten'>).eq('id', id).select().single())
        : daten(await supabase.from('lieferanten').insert(werte).select().single()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lieferanten'] }),
  })
}

export function useLieferantLoeschen() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const antwort = await supabase.from('lieferanten').delete().eq('id', id).select('id')
      if (antwort.error && /bestellungen_lieferant_fkey/.test(antwort.error.message)) {
        throw new Error('Für diesen Lieferanten gibt es Bestellungen. Setz ihn auf inaktiv, statt ihn zu löschen.')
      }
      return daten(antwort)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lieferanten'] }),
  })
}

// --- Lager ------------------------------------------------------------------

/** Material aus dem Katalog mit Bestand. Artikel ohne Lagerzeile haben keinen Bestand. */
export const lagerAbfrage = queryOptions({
  queryKey: ['lager'],
  queryFn: async () => {
    const [artikel, bestand] = await Promise.all([
      supabase
        .from('katalog')
        .select('id, nummer, kurztext, einheit, ek_cents, lieferant_id, lieferant_artikelnummer, lieferanten(name)')
        .eq('aktiv', true)
        .eq('leistungsart', 'material')
        .order('kurztext'),
      supabase.from('lagerbestand').select('*'),
    ])
    const zeilen = new Map(daten(bestand).map((b) => [b.katalog_id, b]))
    return daten(artikel).map((a) => ({ ...a, bestand: zeilen.get(a.id) ?? null }))
  },
})

export type LagerArtikel = Awaited<ReturnType<NonNullable<typeof lagerAbfrage.queryFn>>>[number]

/** Bestand zählen oder Mindestmenge und Lagerort setzen. */
export function useLagerSpeichern() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: { katalog_id: string; menge: number; mindestmenge: number; lagerort: string | null }) =>
      daten(await supabase.from('lagerbestand').upsert(werte, { onConflict: 'betrieb_id,katalog_id' }).select().single()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lager'] })
      void queryClient.invalidateQueries({ queryKey: ['katalog-namen'] })
    },
  })
}

// --- Bestellungen -----------------------------------------------------------

const LISTE = '*, lieferanten(name), auftraege(nummer, titel), bestell_positionen(menge, ek_cents, geliefert)' as const

export const bestellungenAbfrage = queryOptions({
  queryKey: ['bestellungen', 'liste'],
  queryFn: async () => daten(await supabase.from('bestellungen').select(LISTE).order('erstellt_am', { ascending: false })),
})

export type BestellungZeile = Awaited<ReturnType<NonNullable<typeof bestellungenAbfrage.queryFn>>>[number]

/** Bestellungen zu einem Auftrag, für die Karte auf der Auftragsseite. */
export const auftragBestellungenAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['bestellungen', 'auftrag', auftragId],
    queryFn: async () => daten(await supabase.from('bestellungen').select(LISTE).eq('auftrag_id', auftragId).order('erstellt_am', { ascending: false })),
  })

export const bestellungAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['bestellungen', 'detail', id],
    queryFn: async () =>
      daten(
        await supabase
          .from('bestellungen')
          .select('*, lieferanten(*), auftraege(nummer, titel, kunden(anzeigename, strasse, plz, ort), objekte(strasse, plz, ort))')
          .eq('id', id)
          .single(),
      ),
  })

export const bestellPositionenAbfrage = (bestellungId: string) =>
  queryOptions({
    queryKey: ['bestellungen', 'positionen', bestellungId],
    queryFn: async () => daten(await supabase.from('bestell_positionen').select('*').eq('bestellung_id', bestellungId).order('sortierung').order('erstellt_am')),
  })

function useBestellungenAuffrischen() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['bestellungen'] })
    void queryClient.invalidateQueries({ queryKey: ['lager'] })
    void queryClient.invalidateQueries({ queryKey: ['katalog-namen'] })
    void queryClient.invalidateQueries({ queryKey: ['nachkalkulation'] })
    void queryClient.invalidateQueries({ queryKey: ['kostenbuchungen'] })
  }
}

export function useBestellungAnlegen() {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (werte: Neu<'bestellungen'>) => daten(await supabase.from('bestellungen').insert(werte).select('id, nummer').single()),
    onSuccess: auffrischen,
  })
}

export function useBestellungAendern(id: string) {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (werte: Aenderung<'bestellungen'>) => daten(await supabase.from('bestellungen').update(werte).eq('id', id).select('id').single()),
    onSuccess: auffrischen,
  })
}

export function useBestellungLoeschen() {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('bestellungen').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}

export function usePositionSpeichern(bestellungId: string) {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async ({ id, werte }: { id?: string; werte: Omit<Neu<'bestell_positionen'>, 'bestellung_id'> }) =>
      id
        ? daten(await supabase.from('bestell_positionen').update(werte).eq('id', id).select('id').single())
        : daten(await supabase.from('bestell_positionen').insert({ ...werte, bestellung_id: bestellungId }).select('id').single()),
    onSuccess: auffrischen,
  })
}

export function usePositionLoeschen() {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (id: string) => daten(await supabase.from('bestell_positionen').delete().eq('id', id).select('id')),
    onSuccess: auffrischen,
  })
}

/** Bucht die jetzt gelieferten Mengen. Kosten oder Lagerzugang entstehen in der Datenbank. */
export function useWareneingang(bestellungId: string) {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (mengen: { position_id: string; menge: number }[]) =>
      daten(await supabase.rpc('wareneingang_buchen', { p_bestellung_id: bestellungId, p_mengen: mengen })),
    onSuccess: auffrischen,
  })
}

// --- Bestellvorschlag -------------------------------------------------------

/** Was für den Auftrag noch zu bestellen ist, siehe rechnen.ts. */
export const bestellvorschlagAbfrage = (auftragId: string) =>
  queryOptions({
    queryKey: ['bestellungen', 'vorschlag', auftragId],
    queryFn: async (): Promise<VorschlagZeile[]> => {
      const [positionen, bestellt, lager, katalog] = await Promise.all([
        supabase
          .from('angebot_positionen')
          .select('katalog_id, kurztext, einheit, menge, ek_cents, angebote!inner(auftrag_id, status)')
          .eq('angebote.auftrag_id', auftragId)
          .eq('angebote.status', 'angenommen')
          .eq('art', 'position')
          .eq('leistungsart', 'material')
          .eq('optional', false),
        supabase
          .from('bestell_positionen')
          .select('katalog_id, bezeichnung, einheit, menge, bestellungen!inner(auftrag_id, status)')
          .eq('bestellungen.auftrag_id', auftragId)
          .neq('bestellungen.status', 'storniert'),
        supabase.from('lagerbestand').select('katalog_id, menge'),
        supabase.from('katalog').select('id, kurztext, einheit, ek_cents, lieferant_id, lieferant_artikelnummer'),
      ])
      const bedarf: Bedarf[] = daten(positionen).map((p) => ({
        katalog_id: p.katalog_id,
        bezeichnung: p.kurztext,
        einheit: p.einheit,
        menge: p.menge,
        ek_cents: p.ek_cents,
      }))
      return bestellvorschlag(
        bedarf,
        daten(bestellt),
        new Map(daten(lager).map((l) => [l.katalog_id, l.menge])),
        new Map(daten(katalog).map((k) => [k.id, k satisfies KatalogAngabe])),
      )
    },
  })

/** Legt je Lieferant einen Bestellentwurf für den Auftrag an. Gibt die neuen Bestellungen zurück. */
export function useBestellungenAusVorschlag(auftragId: string) {
  const auffrischen = useBestellungenAuffrischen()
  return useMutation({
    mutationFn: async (zeilen: (VorschlagZeile & { lieferant_id: string })[]) => {
      const jeLieferant = new Map<string, VorschlagZeile[]>()
      for (const z of zeilen) jeLieferant.set(z.lieferant_id, [...(jeLieferant.get(z.lieferant_id) ?? []), z])
      const angelegt: { id: string; nummer: string | null }[] = []
      for (const [lieferantId, positionen] of jeLieferant) {
        const bestellung = daten(await supabase.from('bestellungen').insert({ lieferant_id: lieferantId, auftrag_id: auftragId }).select('id, nummer').single())
        const eintrag = await supabase.from('bestell_positionen').insert(
          positionen.map((p, i) => ({
            bestellung_id: bestellung.id,
            sortierung: i + 1,
            katalog_id: p.katalog_id,
            artikelnummer: p.artikelnummer,
            bezeichnung: p.bezeichnung,
            menge: p.vorschlag,
            einheit: p.einheit,
            ek_cents: p.ek_cents,
          })),
        )
        if (eintrag.error) {
          // Keine leere Bestellung stehen lassen.
          await supabase.from('bestellungen').delete().eq('id', bestellung.id)
          daten(eintrag)
        }
        angelegt.push(bestellung)
      }
      return angelegt
    },
    onSuccess: auffrischen,
  })
}
