import type { Enums } from '#/lib/supabase'
import { zeilenSumme, type BelegSummen } from '#/lib/geld'

/** Gemeinsame Form der Positionen von Angeboten und Rechnungen. */
export interface BelegPosition {
  id: string
  sortierung: number
  art: Enums['position_art']
  kurztext: string
  langtext: string | null
  menge: number
  einheit: string
  einzelpreis_cents: number
  rabatt_prozent: number
  ust_satz: number
  leistungsart: Enums['leistungsart']
  /** Zählt nicht in die Summe: Bedarfsposition, mit alternativ eine Alternativposition. */
  optional?: boolean
  alternativ?: boolean
  /** Unterposition der Zeile mit dieser id, eine Ebene tief. */
  eltern_id?: string | null
  /** Nur zum Anzeigen (Kundenportal, dort ohne id): Unterposition der Position davor. Keine Spalte der Datenbank. */
  unter?: boolean
  /** Kalkulation: Einkauf je Einheit, Aufschlag darauf, Arbeitszeit je Einheit. Nur am Angebot. */
  ek_cents?: number | null
  aufschlag_prozent?: number | null
  minuten?: number | null
  /** Rechnung: die Angebotsposition, die diese Zeile abrechnet. */
  angebot_position_id?: string | null
  katalog_id: string | null
}

export type PositionAenderung = Partial<Omit<BelegPosition, 'id'>>

/** Schreibzugriffe, die das jeweilige Modul (Angebot, Rechnung) für seine Tabelle bereitstellt. */
export interface PositionenApi {
  anlegen: (werte: PositionAenderung & { sortierung: number }) => Promise<BelegPosition>
  aendern: (id: string, werte: PositionAenderung) => Promise<unknown>
  loeschen: (id: string) => Promise<unknown>
}

export interface NummerierteZeile<T extends Pick<BelegPosition, 'art'>> {
  zeile: T
  /** "1", "1.2", "1.2.1" oder leer bei Textzeilen */
  nummer: string
}

/**
 * Positionsnummern wie auf dem Papier: Titel zählen durch (1, 2, 3),
 * Positionen darunter als 1.1, 1.2, Unterpositionen als 1.2.1. Ohne Titel
 * einfach 1, 2, 3 und 2.1.
 */
export function nummerieren<T extends Pick<BelegPosition, 'art' | 'eltern_id'>>(zeilen: readonly T[]): NummerierteZeile<T>[] {
  let titel = 0
  let position = 0
  let unter = 0
  return zeilen.map((zeile) => {
    if (zeile.art === 'titel') {
      titel += 1
      position = 0
      unter = 0
      return { zeile, nummer: String(titel) }
    }
    if (zeile.art !== 'position') return { zeile, nummer: '' }
    const oben = titel > 0 ? `${titel}.${position}` : String(position)
    if (zeile.eltern_id && position > 0) {
      unter += 1
      return { zeile, nummer: `${oben}.${unter}` }
    }
    position += 1
    unter = 0
    return { zeile, nummer: titel > 0 ? `${titel}.${position}` : String(position) }
  })
}

/**
 * Bringt die Zeilen in die Reihenfolge des Papiers: nach sortierung, jede
 * Unterposition direkt unter ihrer Position.
 */
export function geordnet<T extends Pick<BelegPosition, 'sortierung' | 'eltern_id'> & { id: string }>(zeilen: readonly T[]): T[] {
  const nachSortierung = [...zeilen].sort((a, b) => a.sortierung - b.sortierung)
  const ids = new Set(zeilen.map((z) => z.id))
  const kinder = new Map<string, T[]>()
  for (const z of nachSortierung) {
    if (z.eltern_id && ids.has(z.eltern_id)) kinder.set(z.eltern_id, [...(kinder.get(z.eltern_id) ?? []), z])
  }
  return nachSortierung.filter((z) => !(z.eltern_id && ids.has(z.eltern_id))).flatMap((z) => [z, ...(kinder.get(z.id) ?? [])])
}

/** Betrag je Position mit Unterpositionen: die Summe dessen, was darunter steht. */
export function unterSummen<T extends Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent' | 'eltern_id'>>(
  zeilen: readonly T[],
): Map<string, number> {
  const summen = new Map<string, number>()
  for (const z of zeilen) {
    if (z.eltern_id) summen.set(z.eltern_id, (summen.get(z.eltern_id) ?? 0) + positionSumme(z))
  }
  return summen
}

/**
 * Verkaufspreis je Einheit aus der Kalkulation: Einkauf mit Aufschlag plus
 * Arbeitszeit zum Verrechnungssatz. Null, wenn nichts zum Rechnen da ist.
 */
export function preisAusKalkulation(
  k: { ek_cents?: number | null; aufschlag_prozent?: number | null; minuten?: number | null },
  verrechnungssatzCents: number,
): number | null {
  if (k.ek_cents == null && k.minuten == null) return null
  const material = (k.ek_cents ?? 0) * (1 + (k.aufschlag_prozent ?? 0) / 100)
  const lohn = ((k.minuten ?? 0) / 60) * verrechnungssatzCents
  return Math.round(material + lohn)
}

export function positionSumme(p: Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent'>): number {
  return p.art === 'position' ? zeilenSumme(p.menge, p.einzelpreis_cents, p.rabatt_prozent) : 0
}

/** Zwischensumme je Titel: alle Positionen bis zum nächsten Titel, ohne Bedarfspositionen. */
export function titelSummen<T extends Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent' | 'optional'> & { id: string }>(
  zeilen: readonly T[],
): Map<string, number> {
  const summen = new Map<string, number>()
  let aktuell: string | null = null
  for (const z of zeilen) {
    if (z.art === 'titel') {
      aktuell = z.id
      summen.set(z.id, 0)
    } else if (z.art === 'position' && aktuell && !z.optional) {
      summen.set(aktuell, (summen.get(aktuell) ?? 0) + positionSumme(z))
    }
  }
  return summen
}

/** Nettobetrag der Lohnpositionen, für den Ausweis nach § 35a EStG. */
export function lohnanteil(zeilen: readonly Pick<BelegPosition, 'art' | 'menge' | 'einzelpreis_cents' | 'rabatt_prozent' | 'leistungsart' | 'optional'>[]): number {
  return zeilen.filter((z) => z.art === 'position' && z.leistungsart === 'lohn' && !z.optional).reduce((s, z) => s + positionSumme(z), 0)
}

// ---------------------------------------------------------------------------
// Papier: Zeilen aus der Datenbank und aus dem Kundenportal
// ---------------------------------------------------------------------------

/**
 * Zeilen fürs Papier, in der gegebenen Reihenfolge, jede mit id und eltern_id.
 * Aus der Datenbank kommen Zeilen mit id und eltern_id, aus dem Kundenportal
 * ohne id und mit `unter: true` für alles, was zur Position davor gehört.
 * Unterpositionen stehen danach immer direkt unter ihrer Position.
 */
export function papierZeilen<T extends Pick<BelegPosition, 'art' | 'eltern_id' | 'unter'> & { id?: string }>(
  zeilen: readonly T[],
): (T & { id: string; eltern_id: string | null })[] {
  const mitId = zeilen.map((z, i) => ({ ...z, id: z.id ?? `zeile-${i}` }))
  const ids = new Set(mitId.map((z) => z.id))
  let oben: string | null = null
  const verknuepft = mitId.map((z) => {
    const eltern = z.art === 'titel' ? null : z.eltern_id ? (ids.has(z.eltern_id) ? z.eltern_id : null) : z.unter ? oben : null
    if (!eltern) oben = z.art === 'position' ? z.id : null
    return { ...z, eltern_id: eltern }
  })
  const kinder = new Map<string, typeof verknuepft>()
  for (const z of verknuepft) {
    if (z.eltern_id) kinder.set(z.eltern_id, [...(kinder.get(z.eltern_id) ?? []), z])
  }
  return verknuepft.filter((z) => !z.eltern_id).flatMap((z) => [z, ...(kinder.get(z.id) ?? [])])
}

// ---------------------------------------------------------------------------
// Summenzeilen unter dem Beleg
// ---------------------------------------------------------------------------

export interface Summenzeile {
  art: 'positionen' | 'nachlass' | 'netto' | 'ust' | 'brutto'
  cents: number
  /** Bei ust der Steuersatz, bei nachlass der Nachlass in Prozent. */
  prozent?: number
}

/**
 * Die Zeilen unter den Positionen. Mit Nachlass stehen zuerst die Summe der
 * Positionen und der Abzug, dann Netto, Umsatzsteuer je Satz und Brutto.
 */
export function summenzeilen(summen: BelegSummen, rabattProzent = 0): Summenzeile[] {
  const nachlass: Summenzeile[] =
    rabattProzent > 0
      ? [
          { art: 'positionen', cents: summen.positionen },
          { art: 'nachlass', cents: -summen.rabatt, prozent: rabattProzent },
        ]
      : []
  return [
    ...nachlass,
    { art: 'netto', cents: summen.netto },
    ...summen.jeSatz.map((s): Summenzeile => ({ art: 'ust', cents: s.ust, prozent: s.satz })),
    { art: 'brutto', cents: summen.brutto },
  ]
}

// ---------------------------------------------------------------------------
// Ordnung im Editor. Alle Funktionen erwarten die Zeilen in Papierreihenfolge
// (siehe geordnet) und geben eine neue Liste zurück, null wenn es nicht geht.
// ---------------------------------------------------------------------------

type Geordnet = Pick<BelegPosition, 'eltern_id'> & { id: string }

/** Zeilen der obersten Ebene, jede mit ihren Unterpositionen. */
export function bloecke<T extends Geordnet>(zeilen: readonly T[]): T[][] {
  const ergebnis: T[][] = []
  for (const z of zeilen) {
    const letzter = ergebnis.at(-1)
    if (z.eltern_id && letzter && letzter[0].id === z.eltern_id) letzter.push(z)
    else ergebnis.push([z])
  }
  return ergebnis
}

/** Index hinter der letzten Unterposition: dort landet, was neu unter die Position kommt. */
export function blockEnde<T extends Geordnet>(zeilen: readonly T[], kopfId: string): number {
  const start = zeilen.findIndex((z) => z.id === kopfId)
  if (start < 0) return zeilen.length
  let ende = start + 1
  while (ende < zeilen.length && zeilen[ende].eltern_id === kopfId) ende += 1
  return ende
}

/**
 * Eine Zeile nach oben oder unten. Eine Position nimmt ihre Unterpositionen
 * mit und tauscht mit dem ganzen Block daneben. Eine Unterposition tauscht
 * nur mit ihren Geschwistern.
 */
export function verschoben<T extends Geordnet>(zeilen: readonly T[], id: string, richtung: -1 | 1): T[] | null {
  const alle = bloecke(zeilen)
  const b = alle.findIndex((block) => block.some((z) => z.id === id))
  if (b < 0) return null
  const block = alle[b]
  const i = block.findIndex((z) => z.id === id)
  if (i > 0) {
    const ziel = i + richtung
    if (ziel < 1 || ziel >= block.length) return null
    const neu = [...block]
    ;[neu[i], neu[ziel]] = [neu[ziel], neu[i]]
    return alle.flatMap((x, n) => (n === b ? neu : x))
  }
  const ziel = b + richtung
  if (ziel < 0 || ziel >= alle.length) return null
  const neu = [...alle]
  ;[neu[b], neu[ziel]] = [neu[ziel], neu[b]]
  return neu.flat()
}

/**
 * Macht die Zeile zur Unterposition der Position direkt darüber. Die Position
 * darüber verliert ihren eigenen Preis, Bedarf und Alternativ gelten für
 * alles darunter. So rechnet es auch die Datenbank.
 */
export function eingerueckt<T extends BelegPosition>(zeilen: readonly T[], id: string): T[] | null {
  const alle = bloecke(zeilen)
  const b = alle.findIndex((block) => block[0].id === id)
  if (b < 1) return null
  const [zeile, ...unter] = alle[b]
  const oben = alle[b - 1][0]
  if (zeile.art === 'titel' || zeile.eltern_id || unter.length > 0 || oben.art !== 'position' || oben.eltern_id) return null
  const geerbt = oben.optional === undefined ? {} : { optional: oben.optional, alternativ: Boolean(oben.alternativ) }
  return zeilen.map((z) => (z.id === id ? { ...z, eltern_id: oben.id, ...geerbt } : z.id === oben.id ? { ...z, einzelpreis_cents: 0 } : z))
}

/** Holt eine Unterposition heraus. Sie steht danach als eigene Position hinter ihrem bisherigen Block. */
export function ausgerueckt<T extends BelegPosition>(zeilen: readonly T[], id: string): T[] | null {
  const alle = bloecke(zeilen)
  const b = alle.findIndex((block) => block.slice(1).some((z) => z.id === id))
  if (b < 0) return null
  const zeile = alle[b].find((z) => z.id === id)!
  const rest = alle[b].filter((z) => z.id !== id)
  return alle.flatMap((x, n) => (n === b ? [...rest, { ...zeile, eltern_id: null }] : x))
}

/** Sortierung fortlaufend ab 1 in der Reihenfolge der Liste. Mit `luecke` bleibt an diesem Index eine Nummer frei. */
export function durchnummeriert<T extends Pick<BelegPosition, 'sortierung'>>(zeilen: readonly T[], luecke?: number): T[] {
  return zeilen.map((z, i) => {
    const sortierung = luecke !== undefined && i >= luecke ? i + 2 : i + 1
    return z.sortierung === sortierung ? z : { ...z, sortierung }
  })
}

/**
 * Was nach einem Umbau in die Datenbank muss: je Zeile nur Reihenfolge und
 * Zugehörigkeit, und nur wo sie sich geändert haben. Preis und Bedarf zieht
 * die Datenbank selbst nach.
 */
export function ordnungsAenderungen(
  vorher: readonly (Pick<BelegPosition, 'sortierung' | 'eltern_id'> & { id: string })[],
  nachher: readonly (Pick<BelegPosition, 'sortierung' | 'eltern_id'> & { id: string })[],
): { id: string; werte: Pick<PositionAenderung, 'sortierung' | 'eltern_id'> }[] {
  const alt = new Map(vorher.map((z) => [z.id, z]))
  const auftraege: { id: string; werte: Pick<PositionAenderung, 'sortierung' | 'eltern_id'> }[] = []
  for (const z of nachher) {
    const a = alt.get(z.id)
    if (!a) continue
    const werte: Pick<PositionAenderung, 'sortierung' | 'eltern_id'> = {}
    if (a.sortierung !== z.sortierung) werte.sortierung = z.sortierung
    if ((a.eltern_id ?? null) !== (z.eltern_id ?? null)) werte.eltern_id = z.eltern_id ?? null
    if (Object.keys(werte).length > 0) auftraege.push({ id: z.id, werte })
  }
  return auftraege
}
