// Katalog-Import: reine Logik. Spalten erkennen, Zeilen in Katalogeinträge übersetzen, mit dem Bestand abgleichen.
import { kopfNormal, spaltenZuordnen, zahlLesen, zelle, type Aliase } from '#/lib/tabelle-lesen'
import type { Enums } from '#/lib/supabase'

export const KATALOG_ZIELE = ['nummer', 'kurztext', 'langtext', 'einheit', 'preis', 'ek', 'ust_satz', 'kategorie', 'leistungsart', 'minuten', 'aufschlag_prozent'] as const
export type KatalogZiel = (typeof KATALOG_ZIELE)[number]
export type KatalogZuordnung = (KatalogZiel | null)[]

export const KATALOG_ZIEL_NAMEN: Record<KatalogZiel, string> = {
  nummer: 'Artikelnummer',
  kurztext: 'Bezeichnung (Kurztext)',
  langtext: 'Beschreibung (Langtext)',
  einheit: 'Einheit',
  preis: 'Verkaufspreis netto (€)',
  ek: 'Einkaufspreis netto (€)',
  ust_satz: 'Umsatzsteuer (%)',
  kategorie: 'Kategorie',
  leistungsart: 'Art (Lohn, Material …)',
  minuten: 'Arbeitszeit in Minuten',
  aufschlag_prozent: 'Aufschlag auf den Einkauf (%)',
}

const ALIASE: Record<KatalogZiel, Aliase> = {
  nummer: { genau: ['Artikelnummer', 'Art.-Nr.', 'Art-Nr', 'ArtNr', 'Artikel-Nr', 'Artikelnr', 'Nummer', 'Nr', 'Pos', 'Positionsnummer', 'SKU', 'Number'], teil: ['artikelnummer', 'artikelnr', 'artnr'] },
  kurztext: { genau: ['Bezeichnung', 'Kurztext', 'Leistung', 'Artikel', 'Artikelbezeichnung', 'Artikelname', 'Text', 'Titel', 'Name', 'Position', 'Produkt', 'Description'], teil: ['bezeichnung', 'kurztext'] },
  langtext: { genau: ['Beschreibung', 'Langtext', 'Details', 'Detail', 'Leistungsbeschreibung', 'Artikelbeschreibung'], teil: ['langtext', 'beschreibung'] },
  einheit: { genau: ['Einheit', 'ME', 'Mengeneinheit', 'Unit', 'VE'], teil: ['einheit'] },
  ek: { genau: ['EK', 'Einkaufspreis', 'EK-Preis', 'EK netto', 'Einkaufspreis netto', 'Einkauf', 'Kosten', 'Cost'], teil: ['einkaufspreis', 'ekpreis', 'eknetto', 'preisek'] },
  preis: { genau: ['Preis', 'VK', 'Verkaufspreis', 'VK-Preis', 'VK netto', 'Verkaufspreis netto', 'Preis netto', 'Einzelpreis', 'EP', 'Netto', 'Price'], teil: ['verkaufspreis', 'vkpreis', 'vknetto', 'preis'] },
  ust_satz: { genau: ['MwSt', 'MwSt.', 'USt', 'USt.', 'Umsatzsteuer', 'Mehrwertsteuer', 'Steuersatz', 'MwSt-Satz', 'USt-Satz', 'Steuer', 'VAT', 'Tax'], teil: ['mwst', 'umsatzsteuer', 'mehrwertsteuer', 'steuersatz'] },
  kategorie: { genau: ['Kategorie', 'Gruppe', 'Warengruppe', 'Artikelgruppe', 'Leistungsgruppe', 'Bereich', 'Category', 'Rubrik'], teil: ['kategorie', 'gruppe'] },
  leistungsart: { genau: ['Leistungsart', 'Art', 'Typ', 'Artikelart', 'Positionsart', 'Type'], teil: ['leistungsart'] },
  minuten: { genau: ['Minuten', 'Arbeitszeit', 'Zeit', 'Min', 'Min.', 'Zeitansatz', 'Dauer', 'Arbeitszeit Minuten'], teil: ['minuten', 'arbeitszeit', 'zeitansatz'] },
  aufschlag_prozent: { genau: ['Aufschlag', 'Aufschlag %', 'Aufschlag in %', 'Zuschlag', 'Aufschlag Prozent'], teil: ['aufschlag', 'zuschlag'] },
}

/** Ordnet die Spalten der Datei automatisch den Katalogfeldern zu. */
export function spaltenErraten(kopf: string[]): KatalogZuordnung {
  return spaltenZuordnen<KatalogZiel>(kopf, ALIASE)
}

type Leistungsart = Enums['leistungsart']

/** Standard wie im Katalog-Dialog. */
export const STANDARD_LEISTUNGSART: Leistungsart = 'lohn'
export const STANDARD_EINHEIT = 'Stk'

const ART_WOERTER: Record<Leistungsart, string[]> = {
  lohn: ['lohn', 'arbeit', 'arbeitszeit', 'leistung', 'dienstleistung', 'stunde', 'stunden', 'montage', 'lohnleistung', 'service'],
  material: ['material', 'ware', 'waren', 'artikel', 'werkstoff', 'materialien', 'produkt'],
  fremd: ['fremd', 'fremdleistung', 'fremdleistungen', 'subunternehmer', 'sub', 'nachunternehmer', 'fremdfirma'],
  geraet: ['geraet', 'gerat', 'maschine', 'maschinen', 'miete', 'geraetemiete', 'geraete', 'werkzeug'],
  sonstiges: ['sonstiges', 'sonstige', 'sonst', 'andere', 'diverses', 'other'],
}

/** „Lohn“, „Material“, „Fremdleistung“ … auf die Werte des Katalogs abbilden; unbekannt ergibt null. */
export function leistungsartLesen(text: string): Leistungsart | null {
  const n = kopfNormal(text)
  for (const [art, woerter] of Object.entries(ART_WOERTER) as [Leistungsart, string[]][]) {
    if (woerter.some((w) => kopfNormal(w) === n)) return art
  }
  return null
}

/**
 * Werte aus einer Tabellenzeile. null heißt: nicht zugeordnet oder leer. Beim Anlegen greifen
 * dann die Standards, beim Aktualisieren bleibt der bestehende Wert.
 */
export interface KatalogWerte {
  nummer: string | null
  kurztext: string
  langtext: string | null
  einheit: string | null
  preis_cents: number | null
  ek_cents: number | null
  ust_satz: number | null
  kategorie: string | null
  leistungsart: Leistungsart | null
  minuten: number | null
  aufschlag_prozent: number | null
}

export type KatalogErgebnis = { ok: true; eintrag: KatalogWerte; hinweise: string[] } | { ok: false; grund: string }

const UST_SAETZE = [0, 7, 19]

/** Werte für einen Katalogeintrag aus einer Tabellenzeile, oder der Grund, warum die Zeile nicht geht. */
export function eintragAusZeile(zeile: string[], zuordnung: KatalogZuordnung): KatalogErgebnis {
  const wert = (z: KatalogZiel) => zelle(zeile, zuordnung, z)
  const hinweise: string[] = []

  const kurztext = wert('kurztext')
  if (!kurztext) return { ok: false, grund: 'Keine Bezeichnung' }

  /** Zahl lesen: null bei leer, sonst Zahl oder Fehler. */
  const zahl = (ziel: KatalogZiel, name: string): number | null | { fehler: string } => {
    const text = wert(ziel)
    if (text === null) return null
    const z = zahlLesen(text)
    return z === null ? { fehler: `${name} „${text}“ ist keine Zahl` } : z
  }
  const fehlerVon = (...werte: (number | null | { fehler: string })[]) => werte.find((w): w is { fehler: string } => typeof w === 'object' && w !== null)

  const preis = zahl('preis', 'Preis')
  const ek = zahl('ek', 'Einkaufspreis')
  const ust = zahl('ust_satz', 'USt-Satz')
  const minuten = zahl('minuten', 'Arbeitszeit')
  const aufschlag = zahl('aufschlag_prozent', 'Aufschlag')
  const fehler = fehlerVon(preis, ek, ust, minuten, aufschlag)
  if (fehler) return { ok: false, grund: fehler.fehler }

  const nur = (w: number | null | { fehler: string }) => w as number | null
  if ((nur(preis) ?? 0) < 0) return { ok: false, grund: 'Der Preis ist negativ' }
  if ((nur(ek) ?? 0) < 0) return { ok: false, grund: 'Der Einkaufspreis ist negativ' }
  if ((nur(minuten) ?? 0) < 0) return { ok: false, grund: 'Die Arbeitszeit ist negativ' }
  const aufschlagWert = nur(aufschlag)
  if (aufschlagWert !== null && (aufschlagWert < 0 || aufschlagWert > 1000)) return { ok: false, grund: 'Der Aufschlag muss zwischen 0 und 1.000 % liegen' }
  const ustWert = nur(ust)
  if (ustWert !== null) {
    if (ustWert < 0 || ustWert > 100) return { ok: false, grund: `Der USt-Satz ${ustWert} % ist nicht möglich` }
    // Die Datenbank kennt nur diese drei Sätze.
    if (!UST_SAETZE.includes(ustWert)) return { ok: false, grund: `Der USt-Satz ${ustWert} % geht nicht: Polier kennt 0, 7 und 19 %` }
  }

  let leistungsart: Leistungsart | null = null
  const artText = wert('leistungsart')
  if (artText) {
    leistungsart = leistungsartLesen(artText)
    if (!leistungsart) hinweise.push(`Art „${artText}“ ist unbekannt: neue Einträge werden als Lohn angelegt, bestehende behalten ihre Art`)
  }

  // toPrecision fängt Gleitkomma-Reste ab: 1,005 € soll 101 Cent sein, nicht 100.
  const cents = (w: number | null) => (w === null ? null : Math.round(Number((w * 100).toPrecision(12))))
  return {
    ok: true,
    hinweise,
    eintrag: {
      nummer: wert('nummer'),
      kurztext,
      langtext: wert('langtext'),
      einheit: wert('einheit'),
      preis_cents: cents(nur(preis)),
      ek_cents: cents(nur(ek)),
      ust_satz: ustWert,
      kategorie: wert('kategorie'),
      leistungsart,
      minuten: nur(minuten),
      aufschlag_prozent: aufschlagWert,
    },
  }
}

/** Die Zeile eines neuen Eintrags, fertig für die Datenbank. Fehlende Angaben bekommen die Standards des Katalog-Dialogs. */
export function neuerEintrag(w: KatalogWerte, standardUst: number) {
  return {
    nummer: w.nummer,
    kurztext: w.kurztext,
    langtext: w.langtext,
    einheit: w.einheit ?? STANDARD_EINHEIT,
    leistungsart: w.leistungsart ?? STANDARD_LEISTUNGSART,
    preis_cents: w.preis_cents ?? 0,
    ek_cents: w.ek_cents,
    ust_satz: w.ust_satz ?? standardUst,
    kategorie: w.kategorie,
    minuten: w.minuten,
    aufschlag_prozent: w.aufschlag_prozent,
  }
}

/** Nur die Felder, die in der Datei zugeordnet und nicht leer sind. Leer heißt: nichts zu ändern. */
export function aenderung(w: KatalogWerte) {
  const a: Partial<ReturnType<typeof neuerEintrag>> = {}
  if (w.nummer !== null) a.nummer = w.nummer
  if (w.langtext !== null) a.langtext = w.langtext
  if (w.einheit !== null) a.einheit = w.einheit
  if (w.preis_cents !== null) a.preis_cents = w.preis_cents
  if (w.ek_cents !== null) a.ek_cents = w.ek_cents
  if (w.ust_satz !== null) a.ust_satz = w.ust_satz
  if (w.kategorie !== null) a.kategorie = w.kategorie
  if (w.leistungsart !== null) a.leistungsart = w.leistungsart
  if (w.minuten !== null) a.minuten = w.minuten
  if (w.aufschlag_prozent !== null) a.aufschlag_prozent = w.aufschlag_prozent
  return a
}

// --- Abgleich ---------------------------------------------------------------

export interface BestandsEintrag {
  id: string
  nummer: string | null
  kurztext: string
  einheit: string
}

export type AbgleichStatus = 'neu' | 'vorhanden' | 'doppelt_in_datei'

export interface AbgleichErgebnis {
  status: AbgleichStatus
  /** Der bestehende Eintrag, wenn status „vorhanden“ ist. */
  id: string | null
  grund: string | null
}

const klein = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
const namePlus = (kurztext: string, einheit: string | null) => `${klein(kurztext)}|${klein(einheit)}`

/**
 * Gleiche Artikelnummer (wenn vorhanden), sonst gleiche Bezeichnung und Einheit. Steht in der Datei
 * keine Einheit, zählt die Bezeichnung allein. Wiederholungen weiter unten in der Datei sind „doppelt“.
 */
export function bestandAbgleichen(neue: (Pick<KatalogWerte, 'nummer' | 'kurztext' | 'einheit'> | null)[], bestand: BestandsEintrag[]): AbgleichErgebnis[] {
  const nachNummer = new Map<string, BestandsEintrag>()
  const nachName = new Map<string, BestandsEintrag>()
  const nachNameOhneEinheit = new Map<string, BestandsEintrag>()
  for (const b of bestand) {
    if (klein(b.nummer) !== '' && !nachNummer.has(klein(b.nummer))) nachNummer.set(klein(b.nummer), b)
    const n = namePlus(b.kurztext, b.einheit)
    if (!nachName.has(n)) nachName.set(n, b)
    if (!nachNameOhneEinheit.has(klein(b.kurztext))) nachNameOhneEinheit.set(klein(b.kurztext), b)
  }
  const dateiNummer = new Set<string>()
  const dateiName = new Set<string>()

  return neue.map((e): AbgleichErgebnis => {
    if (!e) return { status: 'neu', id: null, grund: null }
    const nr = klein(e.nummer)
    const name = e.einheit === null ? `${klein(e.kurztext)}|` : namePlus(e.kurztext, e.einheit)
    const nummerDoppelt = nr !== '' && dateiNummer.has(nr)
    const nameDoppelt = dateiName.has(name)
    if (nr !== '') dateiNummer.add(nr)
    dateiName.add(name)
    if (nummerDoppelt || nameDoppelt) {
      return { status: 'doppelt_in_datei', id: null, grund: nummerDoppelt ? 'Gleiche Artikelnummer weiter oben in der Datei' : 'Gleiche Bezeichnung weiter oben in der Datei' }
    }

    const treffer =
      (nr !== '' ? nachNummer.get(nr) : undefined) ?? (e.einheit === null ? nachNameOhneEinheit.get(klein(e.kurztext)) : nachName.get(namePlus(e.kurztext, e.einheit)))
    if (treffer) {
      const ueberNummer = nr !== '' && nachNummer.get(nr) === treffer
      return { status: 'vorhanden', id: treffer.id, grund: ueberNummer ? 'Gleiche Artikelnummer im Katalog' : 'Gleiche Bezeichnung und Einheit im Katalog' }
    }
    return { status: 'neu', id: null, grund: null }
  })
}
