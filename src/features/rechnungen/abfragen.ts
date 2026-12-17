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
      const bezug = rechnung.bezug_rechnung_id
        ? (await supabase.from('rechnungen').select('id, nummer, datum, typ').eq('id', rechnung.bezug_rechnung_id).maybeSingle()).data
        : null
      return { ...rechnung, storno_von, bezug }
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

/** Gutschriften, die an dieser Rechnung hängen. */
export const gutschriftenZuAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'gutschriften'],
    queryFn: async () =>
      daten(
        await supabase
          .from('rechnungen')
          .select('id, nummer, titel, status, brutto_cents, forderung_cents, bezahlt_cents, datum')
          .eq('bezug_rechnung_id', rechnungId)
          .eq('typ', 'gutschrift')
          .order('erstellt_am'),
      ),
  })

/** Änderungs- und Buchungsverlauf einer Rechnung, neueste zuerst. */
export const rechnungVerlaufAbfrage = (rechnungId: string) =>
  queryOptions({
    queryKey: ['rechnungen', rechnungId, 'verlauf'],
    queryFn: async () => daten(await supabase.rpc('rechnung_verlauf', { p_rechnung_id: rechnungId })),
  })

/** Festgeschriebene Rechnungen mit offener Forderung, offenem Guthaben (Gutschrift) oder offenem Einbehalt. */
export const offenePostenAbfrage = queryOptions({
  queryKey: ['rechnungen', 'posten'],
  queryFn: async () =>
    daten(
      await supabase
        .from('rechnungen')
        .select(
          'id, nummer, typ, titel, datum, faellig_am, forderung_cents, bezahlt_cents, einbehalt_cents, einbehalt_bezahlt_cents, einbehalt_faellig_am, mahnstufe, status, kunde_id, kunden(anzeigename)',
        )
        .not('festgeschrieben_am', 'is', null)
        .neq('status', 'storniert')
        .or('status.in.(offen,teilbezahlt),einbehalt_cents.gt.0')
        .order('faellig_am', { ascending: true, nullsFirst: false }),
    ),
})

export function rechnungPositionenApi(rechnungId: string): PositionenApi {
  // Rechnungen kennen weder Bedarfspositionen noch eine Kalkulation.
  const NUR_ANGEBOT = ['optional', 'alternativ', 'ek_cents', 'aufschlag_prozent', 'minuten', 'unter']
  const nurRechnung = (werte: Partial<Omit<BelegPosition, 'id'>>) => Object.fromEntries(Object.entries(werte).filter(([k]) => !NUR_ANGEBOT.includes(k))) as Omit<Partial<BelegPosition>, 'id' | 'optional' | 'alternativ' | 'ek_cents' | 'aufschlag_prozent' | 'minuten' | 'unter'>
  return {
    anlegen: async (werte) => daten(await supabase.from('rechnung_positionen').insert({ ...nurRechnung(werte), rechnung_id: rechnungId }).select().single()),
    aendern: async (id, werte) => daten(await supabase.from('rechnung_positionen').update(nurRechnung(werte)).eq('id', id).select('id')),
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

/**
 * Was die E-Rechnung von einer Rechnung braucht. Die App reicht die ganze Zeile
 * herein, das Kundenportal nur diese Felder: So bauen beide dasselbe XML.
 */
export type ERechnungQuelle = Pick<
  Rechnung,
  | 'nummer'
  | 'typ'
  | 'datum'
  | 'faellig_am'
  | 'leistung_von'
  | 'leistung_bis'
  | 'titel'
  | 'leitweg_id'
  | 'bestellreferenz'
  | 'reverse_charge'
  | 'absender'
  | 'empfaenger'
  | 'abschlaege_netto_cents'
  | 'abschlaege_ust_cents'
  | 'skonto_prozent'
  | 'skonto_tage'
  | 'einbehalt_cents'
  | 'einbehalt_faellig_am'
> & { storno_von?: { nummer: string | null; datum: string } | null; bezug?: { nummer: string | null; datum: string } | null }

/** Daten für den XRechnung-Export einer festgeschriebenen Rechnung. */
export function erechnungDaten(rechnung: ERechnungQuelle, positionen: ERechnungDaten['positionen'], ansprechpartner: string): ERechnungDaten {
  const a = (rechnung.absender ?? {}) as BelegPartei & { land?: string }
  const e = (rechnung.empfaenger ?? {}) as EmpfaengerAbbild
  // Storno und Gutschrift nennen beide die Rechnung, auf die sie sich beziehen.
  const bezug = rechnung.storno_von ?? rechnung.bezug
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
    storno_von: bezug?.nummer ? { nummer: bezug.nummer, datum: bezug.datum } : null,
    skonto: rechnung.skonto_prozent && rechnung.skonto_tage ? { prozent: rechnung.skonto_prozent, tage: rechnung.skonto_tage } : null,
    einbehalt: rechnung.einbehalt_cents > 0 ? { cents: rechnung.einbehalt_cents, faellig_am: rechnung.einbehalt_faellig_am } : null,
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
