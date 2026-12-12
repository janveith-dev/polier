// Zeiten der Online-Termine. Betrieb und Kunde sitzen in Deutschland: Alles,
// was angezeigt oder nach Tagen sortiert wird, gilt in Europe/Berlin, egal wo
// der Browser steht.

export const ZEITZONE = 'Europe/Berlin'

const TAG = new Intl.DateTimeFormat('en-CA', { timeZone: ZEITZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const UHR = new Intl.DateTimeFormat('de-DE', { timeZone: ZEITZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const TAG_LANG = new Intl.DateTimeFormat('de-DE', { timeZone: ZEITZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export const WOCHENTAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const

/** Kalendertag in Berlin als 2026-12-04. */
export function berlinTag(wert: Date | string): string {
  return TAG.format(typeof wert === 'string' ? new Date(wert) : wert)
}

/** Uhrzeit in Berlin als 09:30. */
export function berlinUhr(wert: Date | string): string {
  return UHR.format(typeof wert === 'string' ? new Date(wert) : wert)
}

/** Freitag, 4. Dezember 2026 */
export function berlinTagLang(wert: Date | string): string {
  return TAG_LANG.format(typeof wert === 'string' ? new Date(wert) : wert)
}

function teile(tag: string): [number, number, number] {
  const [j, m, t] = tag.split('-').map(Number)
  return [j, m, t]
}

/** Tag um n Tage verschoben, beide als 2026-12-04. Rechnet im Kalender, nicht in Stunden. */
export function tagPlus(tag: string, n: number): string {
  const [j, m, t] = teile(tag)
  return new Date(Date.UTC(j, m - 1, t + n)).toISOString().slice(0, 10)
}

/** 1 = Montag bis 7 = Sonntag. */
export function wochentagNr(tag: string): number {
  const [j, m, t] = teile(tag)
  const tagNr = new Date(Date.UTC(j, m - 1, t)).getUTCDay()
  return tagNr === 0 ? 7 : tagNr
}

/** Montag der Woche, in der der Tag liegt. */
export function wochenstart(tag: string): string {
  return tagPlus(tag, -(wochentagNr(tag) - 1))
}

/** 2026-12-04 → 04.12. */
export function tagKurz(tag: string): string {
  const [, m, t] = teile(tag)
  return `${String(t).padStart(2, '0')}.${String(m).padStart(2, '0')}.`
}

export interface TagMitZeiten {
  tag: string
  zeiten: { beginn: string; uhr: string }[]
}

/** Freie Anfangszeiten nach Berlin-Tag gruppiert, Tage und Zeiten aufsteigend, ohne Doppelte. */
export function nachTagGruppieren(beginne: readonly string[]): TagMitZeiten[] {
  const sortiert = [...new Set(beginne.map((b) => new Date(b).getTime()))].sort((a, b) => a - b)
  const gruppen: TagMitZeiten[] = []
  for (const ms of sortiert) {
    const d = new Date(ms)
    const tag = berlinTag(d)
    let gruppe = gruppen[gruppen.length - 1]
    if (!gruppe || gruppe.tag !== tag) {
      gruppe = { tag, zeiten: [] }
      gruppen.push(gruppe)
    }
    gruppe.zeiten.push({ beginn: d.toISOString(), uhr: berlinUhr(d) })
  }
  return gruppen
}

/** "Freitag, 4. Dezember 2026, 09:30 bis 10:30 Uhr" */
export function terminText(beginn: string, ende: string): string {
  return `${berlinTagLang(beginn)}, ${berlinUhr(beginn)} bis ${berlinUhr(ende)} Uhr`
}
