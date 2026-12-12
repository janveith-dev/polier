// Kunden-Import: reine Logik. Spalten erkennen, Zeilen in Kunden übersetzen, Doppelte finden.
import { spaltenZuordnen, zelle, type Aliase } from '#/lib/tabelle-lesen'

export const KUNDEN_ZIELE = ['firma', 'anrede', 'vorname', 'nachname', 'name', 'email', 'telefon', 'mobil', 'strasse', 'plz', 'ort', 'ust_id', 'notiz', 'nummer'] as const
export type KundenZiel = (typeof KUNDEN_ZIELE)[number]
export type KundenZuordnung = (KundenZiel | null)[]

export const KUNDEN_ZIEL_NAMEN: Record<KundenZiel, string> = {
  firma: 'Firma',
  anrede: 'Anrede',
  vorname: 'Vorname',
  nachname: 'Nachname',
  name: 'Name (vollständig)',
  email: 'E-Mail',
  telefon: 'Telefon',
  mobil: 'Mobil',
  strasse: 'Straße und Hausnummer',
  plz: 'PLZ',
  ort: 'Ort',
  ust_id: 'USt-IdNr.',
  notiz: 'Notiz',
  nummer: 'Kundennummer',
}

const ALIASE: Record<KundenZiel, Aliase> = {
  nummer: { genau: ['Kundennummer', 'Kunden-Nr', 'Kd-Nr', 'Kd.-Nr.', 'KdNr', 'Kundennr', 'Nr', 'Nummer', 'Kunde Nr'], teil: ['kundennummer', 'kundennr'] },
  firma: { genau: ['Firma', 'Firmenname', 'Unternehmen', 'Betrieb', 'Organisation', 'Einrichtung', 'Company'], teil: ['firma', 'unternehmen'] },
  anrede: { genau: ['Anrede', 'Salutation'] },
  vorname: { genau: ['Vorname', 'Rufname', 'First name', 'Firstname'], teil: ['vorname'] },
  nachname: { genau: ['Nachname', 'Familienname', 'Last name', 'Lastname', 'Surname'], teil: ['nachname'] },
  name: { genau: ['Name', 'Kunde', 'Kundenname', 'Ansprechpartner', 'Kontakt', 'Vollständiger Name', 'Full name'] },
  email: { genau: ['E-Mail', 'Email', 'Mail', 'E-Mail-Adresse', 'Mailadresse', 'E Mail'], teil: ['email', 'mail'] },
  mobil: { genau: ['Mobil', 'Handy', 'Mobiltelefon', 'Mobilnummer', 'Handynummer', 'Mobile', 'Cell'], teil: ['mobil', 'handy'] },
  telefon: { genau: ['Telefon', 'Tel', 'Tel.', 'Telefonnummer', 'Festnetz', 'Phone', 'Rufnummer'], teil: ['telefon', 'festnetz', 'phone'] },
  strasse: { genau: ['Straße', 'Strasse', 'Str.', 'Straße und Hausnummer', 'Adresse', 'Anschrift', 'Street', 'Straße Nr'], teil: ['strasse'] },
  plz: { genau: ['PLZ', 'Postleitzahl', 'Zip', 'Postcode'], teil: ['postleitzahl'] },
  ort: { genau: ['Ort', 'Stadt', 'Wohnort', 'City', 'Ortschaft'] },
  ust_id: { genau: ['USt-IdNr', 'USt-IdNr.', 'UStId', 'USt-ID', 'Umsatzsteuer-ID', 'Umsatzsteuer-Identifikationsnummer', 'VAT', 'VAT ID'], teil: ['ustid', 'umsatzsteuer'] },
  notiz: { genau: ['Notiz', 'Notizen', 'Bemerkung', 'Bemerkungen', 'Anmerkung', 'Kommentar', 'Info', 'Hinweis'], teil: ['bemerkung', 'notiz', 'kommentar'] },
}

/** Ordnet die Spalten der Datei automatisch den Kundenfeldern zu. */
export function spaltenErraten(kopf: string[]): KundenZuordnung {
  return spaltenZuordnen<KundenZiel>(kopf, ALIASE)
}

export interface KundeWerte {
  art: 'privat' | 'firma'
  firma: string | null
  anrede: string | null
  vorname: string | null
  nachname: string | null
  email: string | null
  telefon: string | null
  mobil: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  ust_id: string | null
  notiz: string | null
  nummer: string | null
}

export type KundeErgebnis = { ok: true; kunde: KundeWerte; hinweise: string[] } | { ok: false; grund: string }

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/

const ANREDEN: Record<string, string> = { herr: 'Herr', hr: 'Herr', herrn: 'Herr', frau: 'Frau', fr: 'Frau', familie: 'Familie', fam: 'Familie', eheleute: 'Eheleute' }

/** „Nachname, Vorname“ oder „Vorname Nachname“: das letzte Wort ist der Nachname. */
export function nameTeilen(name: string): { vorname: string | null; nachname: string | null } {
  const text = name.replace(/\s+/g, ' ').trim()
  if (text === '') return { vorname: null, nachname: null }
  if (text.includes(',')) {
    const [nach, ...rest] = text.split(',')
    const vor = rest.join(' ').trim()
    return { vorname: vor || null, nachname: nach.trim() || null }
  }
  const woerter = text.split(' ')
  if (woerter.length === 1) return { vorname: null, nachname: woerter[0] }
  return { vorname: woerter.slice(0, -1).join(' '), nachname: woerter[woerter.length - 1] }
}

/** Werte für einen Kunden aus einer Tabellenzeile, oder der Grund, warum die Zeile nicht geht. */
export function kundeAusZeile(zeile: string[], zuordnung: KundenZuordnung): KundeErgebnis {
  const wert = (z: KundenZiel) => zelle(zeile, zuordnung, z)
  const hinweise: string[] = []

  let vorname = wert('vorname')
  let nachname = wert('nachname')
  const gesamt = wert('name')
  if (gesamt && !vorname && !nachname) ({ vorname, nachname } = nameTeilen(gesamt))
  const firma = wert('firma')
  if (!firma && !vorname && !nachname) return { ok: false, grund: 'Weder Name noch Firma' }

  let email = wert('email')?.toLowerCase() ?? null
  if (email && !EMAIL.test(email)) {
    hinweise.push(`E-Mail „${email}“ ist ungültig und wird nicht übernommen`)
    email = null
  }

  let anrede = wert('anrede')
  if (anrede) {
    const bekannt = ANREDEN[anrede.toLowerCase().replace(/[.\s]/g, '')]
    if (!bekannt) hinweise.push(`Anrede „${anrede}“ ist unbekannt und wird nicht übernommen`)
    anrede = bekannt ?? null
  }

  return {
    ok: true,
    hinweise,
    kunde: {
      art: firma ? 'firma' : 'privat',
      firma,
      anrede,
      vorname,
      nachname,
      email,
      telefon: wert('telefon'),
      mobil: wert('mobil'),
      strasse: wert('strasse'),
      plz: wert('plz'),
      ort: wert('ort'),
      ust_id: wert('ust_id')?.replace(/\s/g, '').toUpperCase() ?? null,
      notiz: wert('notiz'),
      nummer: wert('nummer'),
    },
  }
}

// --- Doppelte ---------------------------------------------------------------

/** Was vom bestehenden Kundenstamm für den Abgleich gebraucht wird (auch archivierte). */
export interface VorhandenerKunde {
  nummer: string | null
  firma: string | null
  vorname: string | null
  nachname: string | null
  email: string | null
  plz: string | null
}

export type DoppeltStatus = 'neu' | 'vorhanden' | 'doppelt_in_datei'

export interface DoppeltErgebnis {
  status: DoppeltStatus
  /** Woran es erkannt wurde, für die Anzeige. */
  grund: string | null
  /** Die Kundennummer ist schon vergeben (im Bestand oder weiter oben in der Datei) und wird leer gelassen. */
  nummerBelegt: boolean
}

const klein = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

type Abgleichbar = Pick<KundeWerte, 'firma' | 'vorname' | 'nachname' | 'email' | 'plz' | 'nummer'>

/** Name für den Vergleich: die Firma, sonst Vor- und Nachname. */
function nameSchluessel(k: Pick<KundeWerte, 'firma' | 'vorname' | 'nachname'>): string {
  const firma = klein(k.firma)
  return firma !== '' ? firma : klein(`${k.vorname ?? ''} ${k.nachname ?? ''}`)
}

/** Schlüssel, unter denen ein Kunde als „derselbe“ gilt: die E-Mail oder Name plus PLZ. */
function schluessel(k: Abgleichbar): { email: string | null; namePlz: string | null } {
  const email = klein(k.email)
  const name = nameSchluessel(k)
  // Ohne PLZ zählt der Name allein: lieber einmal zu viel „vorhanden“ (sichtbar, abwählbar) als stille Doppelte.
  return { email: email !== '' ? email : null, namePlz: name !== '' ? `${name}|${klein(k.plz)}` : null }
}

/**
 * Markiert jede Zeile als neu, schon vorhanden oder doppelt in der Datei. Nicht lesbare Zeilen
 * (null) bleiben außen vor und zählen nicht als Vorbild für spätere Zeilen.
 */
export function doppelteFinden(neue: (Abgleichbar | null)[], vorhandene: VorhandenerKunde[]): DoppeltErgebnis[] {
  const bestandEmail = new Set<string>()
  const bestandNamePlz = new Set<string>()
  const bestandNummer = new Set<string>()
  for (const v of vorhandene) {
    const s = schluessel(v)
    if (s.email) bestandEmail.add(s.email)
    if (s.namePlz) bestandNamePlz.add(s.namePlz)
    if (klein(v.nummer) !== '') bestandNummer.add(klein(v.nummer))
  }
  const dateiEmail = new Set<string>()
  const dateiNamePlz = new Set<string>()
  const dateiNummer = new Set<string>()

  return neue.map((k): DoppeltErgebnis => {
    if (!k) return { status: 'neu', grund: null, nummerBelegt: false }
    const s = schluessel(k)
    const nr = klein(k.nummer)
    const nummerBelegt = nr !== '' && (bestandNummer.has(nr) || dateiNummer.has(nr))

    let status: DoppeltStatus = 'neu'
    let grund: string | null = null
    if ((s.email && dateiEmail.has(s.email)) || (s.namePlz && dateiNamePlz.has(s.namePlz))) {
      status = 'doppelt_in_datei'
      grund = s.email && dateiEmail.has(s.email) ? 'Gleiche E-Mail weiter oben in der Datei' : 'Gleicher Name und PLZ weiter oben in der Datei'
    } else if ((s.email && bestandEmail.has(s.email)) || (s.namePlz && bestandNamePlz.has(s.namePlz))) {
      status = 'vorhanden'
      grund = s.email && bestandEmail.has(s.email) ? 'Gleiche E-Mail bei einem bestehenden Kunden' : 'Gleicher Name und PLZ bei einem bestehenden Kunden'
    }

    if (s.email) dateiEmail.add(s.email)
    if (s.namePlz) dateiNamePlz.add(s.namePlz)
    if (nr !== '') dateiNummer.add(nr)
    return { status, grund, nummerBelegt }
  })
}
