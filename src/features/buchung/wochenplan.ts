// Wochenplan der Buchungsseite: je Wochentag (1 = Montag bis 7 = Sonntag) bis
// zu vier Fenster von/bis. Die Datenbank speichert { "1": [["08:00","12:00"]] }.

export type Fenster = [string, string]
export type TagNr = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Wochenplan = Record<TagNr, Fenster[]>

export const TAGE: { nr: TagNr; name: string }[] = [
  { nr: 1, name: 'Montag' },
  { nr: 2, name: 'Dienstag' },
  { nr: 3, name: 'Mittwoch' },
  { nr: 4, name: 'Donnerstag' },
  { nr: 5, name: 'Freitag' },
  { nr: 6, name: 'Samstag' },
  { nr: 7, name: 'Sonntag' },
]

export const MAX_FENSTER = 4
const UHRZEIT = /^([01][0-9]|2[0-3]):[0-5][0-9]$/

export function leererPlan(): Wochenplan {
  return { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] }
}

/** Liest das jsonb aus der Datenbank. Was nicht passt, fällt weg. */
export function wochenplanLesen(roh: unknown): Wochenplan {
  const plan = leererPlan()
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return plan
  for (const { nr } of TAGE) {
    const fenster = (roh as Record<string, unknown>)[String(nr)]
    if (!Array.isArray(fenster)) continue
    for (const f of fenster.slice(0, MAX_FENSTER)) {
      if (Array.isArray(f) && f.length === 2 && typeof f[0] === 'string' && typeof f[1] === 'string') plan[nr].push([f[0], f[1]])
    }
  }
  return plan
}

function minuten(uhr: string): number {
  const [h, m] = uhr.split(':').map(Number)
  return h * 60 + m
}

function uhrAusMinuten(min: number): string {
  const m = Math.max(0, Math.min(min, 23 * 60 + 59))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Neues Fenster am Tagesende: leer 08:00–12:00, sonst vier Stunden nach dem letzten Ende. */
export function fensterHinzufuegen(plan: Wochenplan, tag: TagNr): Wochenplan {
  const vorhanden = plan[tag]
  if (vorhanden.length >= MAX_FENSTER) return plan
  let neu: Fenster = ['08:00', '12:00']
  const letztes = vorhanden[vorhanden.length - 1]
  if (letztes && UHRZEIT.test(letztes[1])) {
    const von = minuten(letztes[1])
    neu = [uhrAusMinuten(von), uhrAusMinuten(von + 240)]
  }
  return { ...plan, [tag]: [...vorhanden, neu] }
}

export function fensterAendern(plan: Wochenplan, tag: TagNr, index: number, feld: 0 | 1, wert: string): Wochenplan {
  return {
    ...plan,
    [tag]: plan[tag].map((f, i) => (i === index ? (feld === 0 ? [wert, f[1]] : [f[0], wert]) : f) as Fenster),
  }
}

export function fensterEntfernen(plan: Wochenplan, tag: TagNr, index: number): Wochenplan {
  return { ...plan, [tag]: plan[tag].filter((_, i) => i !== index) }
}

/** Alle Fenster eines Tages von Montag-Plan auf andere Tage übertragen. */
export function tagKopieren(plan: Wochenplan, von: TagNr, nach: readonly TagNr[]): Wochenplan {
  const kopie = { ...plan }
  for (const t of nach) kopie[t] = plan[von].map((f) => [...f] as Fenster)
  return kopie
}

/** Fehlertext je Tag, Tage ohne Fehler fehlen. */
export function wochenplanPruefen(plan: Wochenplan): Partial<Record<TagNr, string>> {
  const fehler: Partial<Record<TagNr, string>> = {}
  for (const { nr } of TAGE) {
    const fenster = plan[nr]
    if (fenster.length > MAX_FENSTER) {
      fehler[nr] = `Höchstens ${MAX_FENSTER} Zeitfenster am Tag.`
      continue
    }
    if (fenster.some((f) => !UHRZEIT.test(f[0]) || !UHRZEIT.test(f[1]))) {
      fehler[nr] = 'Bitte gib Beginn und Ende als Uhrzeit an.'
      continue
    }
    if (fenster.some((f) => minuten(f[0]) >= minuten(f[1]))) {
      fehler[nr] = 'Das Ende muss nach dem Beginn liegen.'
      continue
    }
    const sortiert = [...fenster].sort((a, b) => minuten(a[0]) - minuten(b[0]))
    if (sortiert.some((f, i) => i > 0 && minuten(f[0]) < minuten(sortiert[i - 1][1]))) {
      fehler[nr] = 'Zeitfenster überschneiden sich.'
    }
  }
  return fehler
}

/** Für die Datenbank: Tage ohne Fenster fallen weg, Fenster aufsteigend. */
export function wochenplanSpeichern(plan: Wochenplan): Record<string, Fenster[]> {
  const aus: Record<string, Fenster[]> = {}
  for (const { nr } of TAGE) {
    if (plan[nr].length === 0) continue
    aus[String(nr)] = [...plan[nr]].sort((a, b) => minuten(a[0]) - minuten(b[0]))
  }
  return aus
}

export function planLeer(plan: Wochenplan): boolean {
  return TAGE.every(({ nr }) => plan[nr].length === 0)
}

// --- Kurzname -----------------------------------------------------------------

/** Gleiche Regel wie die Datenbank: 3 bis 48 Zeichen, a–z, 0–9 und Bindestrich, innen. */
export const KURZNAME_MUSTER = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/

export function kurznameGueltig(wert: string): boolean {
  return KURZNAME_MUSTER.test(wert)
}

const RECHTSFORMEN = new Set(['gmbh', 'ug', 'kg', 'ohg', 'gbr', 'ag', 'mbh', 'co', 'ek', 'e', 'k', 'und', 'haftungsbeschraenkt'])

/** Vorschlag für den Kurzname aus dem Betriebsnamen: "Malermeister Kett GmbH & Co. KG" → "malermeister-kett". */
export function kurznameVorschlag(betriebsname: string): string {
  const klein = betriebsname
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
  const woerter = klein.split(/[^a-z0-9]+/).filter(Boolean)
  const ohneForm = woerter.filter((w) => !RECHTSFORMEN.has(w))
  const kern = (ohneForm.length > 0 ? ohneForm : woerter).join('-').slice(0, 48).replace(/-+$/, '')
  return kurznameGueltig(kern) ? kern : 'termine'
}
