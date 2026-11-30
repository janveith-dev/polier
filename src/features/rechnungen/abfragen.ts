import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { daten, supabase, type Aenderung, type Zeile } from '#/lib/supabase'
import type { BelegPosition, PositionenApi } from '#/features/belege/typen'
import { belegSummen } from '#/lib/geld'
import type { DatevRechnung } from './datev'
import type { ERechnungDaten } from './erechnung'
import type { BelegPartei } from '#/features/belege/beleg-blatt'

export type Rechnung = Zeile<'rechnungen'>

export interface EmpfaengerAbbild {
  nummer?: string | null
  art?: string | null
  name?: string | null
  firma?: string | null
  anrede?: string | null
  vorname?: string | null
  nachname?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
  land?: string | null
  email?: string | null
  ust_id?: string | null
}

export const rechnungenAbfrage = queryOptions({
  queryKey: ['rechnungen', 'liste'],
  queryFn: async () =>
    daten(
      await supabase
        .from('rechnungen')
        .select('id, nummer, typ, status, titel, datum, faellig_am, netto_cents, brutto_cents, forderung_cents, bezahlt_cents, mahnstufe, kunde_id, kunden(anzeigename)')
        .order('datum', { ascending: false })
        .order('nummer', { ascending: false, nullsFirst: true }),
    ),
})

export const rechnungAbfrage = (id: string) =>
  queryOptions({
    queryKey: ['rechnungen', id],
    queryFn: async () => {
      const rechnung = daten(await supabase.from('rechnungen').select('*, kunden(*), auftraege(id, nummer, titel)').eq('id', id).single())
      // Das Original einer Stornorechnung kommt in einer zweiten Abfrage:
      // Eine Tabelle, die auf sich selbst verweist, lässt sich nicht eindeutig einbetten.
      const storno_von = rechnung.storno_von_id
        ? (await supabase.from('rechnungen').select('id, nummer, datum, typ').eq('id', rechnung.storno_von_id).maybeSingle()).data
        : null
      return { ...rechnung, storno_von }
    },
  })

export const rechnungPositionenAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'positionen'],
    queryFn: async (): Promise<BelegPosition[]> =>
      daten(await supabase.from('rechnung_positionen').select('*').eq('rechnung_id', rechnungId).order('sortierung').order('id')),
  })

export const zahlungenAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'zahlungen'],
    queryFn: async () => daten(await supabase.from('zahlungen').select('*').eq('rechnung_id', rechnungId).order('datum').order('erstellt_am')),
  })

export const mahnungenAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'mahnungen'],
    queryFn: async () => daten(await supabase.from('mahnungen').select('*').eq('rechnung_id', rechnungId).order('stufe')),
  })

/** Stornorechnung zu einer Rechnung, falls es eine gibt. */
export const stornoZuAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'storno'],
    queryFn: async () => (await supabase.from('rechnungen').select('id, nummer').eq('storno_von_id', rechnungId).maybeSingle()).data,
  })

export function rechnungPositionenApi(rechnungId: string): PositionenApi {
  // Rechnungen kennen keine Bedarfspositionen.
  const ohneOptional = <T extends { optional?: boolean }>({ optional: _optional, ...rest }: T) => rest
  return {
    anlegen: async (werte) => daten(await supabase.from('rechnung_positionen').insert({ ...ohneOptional(werte), rechnung_id: rechnungId }).select().single()),
    aendern: async (id, werte) => daten(await supabase.from('rechnung_positionen').update(ohneOptional(werte)).eq('id', id).select('id')),
    loeschen: async (id) => daten(await supabase.from('rechnung_positionen').delete().eq('id', id).select('id')),
  }
}

export function useRechnungAendern(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (werte: Aenderung<'rechnungen'>) => daten(await supabase.from('rechnungen').update(werte).eq('id', id).select('id')),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rechnungen'] }),
  })
}

/** Absender für das Papier: bei festgeschriebenen Rechnungen das Abbild, sonst die aktuellen Stammdaten. */
export function absenderVon(rechnung: Pick<Rechnung, 'absender'>, betrieb: BelegPartei): BelegPartei {
  return (rechnung.absender as BelegPartei | null) ?? betrieb
}

export function empfaengerVon(rechnung: Pick<Rechnung, 'empfaenger'>, kunde: Zeile<'kunden'> | null): EmpfaengerAbbild {
  const abbild = rechnung.empfaenger as EmpfaengerAbbild | null
  if (abbild) return abbild
  return kunde ? { ...kunde, name: kunde.anzeigename } : {}
}

/** Daten für den XRechnung-Export einer festgeschriebenen Rechnung. */
export function erechnungDaten(
  rechnung: Rechnung & { storno_von?: { nummer: string | null; datum: string } | null },
  positionen: readonly BelegPosition[],
  ansprechpartner: string,
): ERechnungDaten {
  const a = (rechnung.absender ?? {}) as BelegPartei & { land?: string }
  const e = (rechnung.empfaenger ?? {}) as EmpfaengerAbbild
  return {
    nummer: rechnung.nummer ?? '',
    typ: rechnung.typ,
    datum: rechnung.datum,
    faellig_am: rechnung.faellig_am,
    leistung_von: rechnung.leistung_von,
    leistung_bis: rechnung.leistung_bis,
    bemerkung: rechnung.titel,
    kaeuferreferenz: rechnung.leitweg_id || e.nummer,
    bestellreferenz: rechnung.bestellreferenz,
    reverse_charge: rechnung.reverse_charge,
    kleinunternehmer: Boolean(a.kleinunternehmer),
    verkaeufer: {
      name: a.name ?? '',
      strasse: a.strasse ?? '',
      plz: a.plz ?? '',
      ort: a.ort ?? '',
      land: a.land,
      email: a.email,
      telefon: a.telefon,
      ansprechpartner: a.inhaber || ansprechpartner,
      ust_id: a.ust_id,
      steuernummer: a.steuernummer,
    },
    kaeufer: { name: e.name ?? '', strasse: e.strasse ?? '', plz: e.plz ?? '', ort: e.ort ?? '', land: e.land, email: e.email, ust_id: e.ust_id },
    iban: a.iban,
    bic: a.bic,
    kontoinhaber: a.name,
    positionen,
    abschlaege_brutto_cents: rechnung.abschlaege_netto_cents + rechnung.abschlaege_ust_cents,
    storno_von: rechnung.storno_von?.nummer ? { nummer: rechnung.storno_von.nummer, datum: rechnung.storno_von.datum } : null,
  }
}

/** Festgeschriebene Rechnungen eines Zeitraums, aufbereitet für den DATEV-Export. */
export async function datevRechnungenLaden(von: string, bis: string): Promise<DatevRechnung[]> {
  const rechnungen = daten(
    await supabase
      .from('rechnungen')
      .select(
        'id, nummer, typ, datum, reverse_charge, abschlaege_netto_cents, abschlaege_ust_cents, empfaenger, storno_von_id, rechnung_positionen(art, menge, einzelpreis_cents, rabatt_prozent, ust_satz)',
      )
      .not('festgeschrieben_am', 'is', null)
      .gte('datum', von)
      .lte('datum', bis)
      .order('nummer'),
  )
  // Typ der stornierten Rechnungen, damit der Storno auf dieselben Konten läuft.
  const originalIds = rechnungen.map((r) => r.storno_von_id).filter((id): id is string => id !== null)
  const originale = originalIds.length ? daten(await supabase.from('rechnungen').select('id, typ').in('id', originalIds)) : []
  const typVon = new Map(originale.map((o) => [o.id, o.typ]))
  return rechnungen.map((r) => {
    const e = (r.empfaenger ?? {}) as EmpfaengerAbbild
    const summen = belegSummen(r.rechnung_positionen)
    const originalTyp = r.storno_von_id ? typVon.get(r.storno_von_id) : undefined
    return {
      nummer: r.nummer ?? '',
      typ: r.typ,
      storno_typ: originalTyp && originalTyp !== 'storno' ? originalTyp : null,
      datum: r.datum,
      kunde_nummer: e.nummer ?? null,
      kunde_name: e.name ?? '',
      reverse_charge: r.reverse_charge,
      steuern: summen.jeSatz.map((s) => ({ satz: s.satz, netto_cents: s.netto, ust_cents: s.ust })),
      abschlaege_netto_cents: r.abschlaege_netto_cents,
      abschlaege_ust_cents: r.abschlaege_ust_cents,
    }
  })
}

/** Lässt den Browser eine Datei speichern. */
export function dateiSpeichern(inhalt: BlobPart, name: string, typ: string): void {
  const url = URL.createObjectURL(new Blob([inhalt], { type: typ }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
