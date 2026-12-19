// Regeln und Freigaben: was es an Regeln gibt, wie ein Vorschlag heißt und
// welche Nachricht Polier dazu vorbereitet. Wann ein Vorschlag entsteht,
// rechnet die Datenbank (freigaben_offen); hier steht nur, wie er aussieht.

import type { NachrichtAnlass } from '#/features/nachrichten/nachricht'

export type RegelArt = 'zahlung_erinnern' | 'angebot_nachfassen' | 'anfrage_beantworten' | 'bewertung_anfragen' | 'wartung_ankuendigen'
export type RegelModus = 'aus' | 'vorschlag' | 'automatisch'

export interface RegelInfo {
  titel: string
  /** Was die Regel tut, für die Seite „Regeln“. */
  beschreibung: string
  /** Beschriftung des Abstands, z. B. „Tage nach Fälligkeit“. */
  abstand: string
  standardTage: number
  /** Wie der Vorschlag unter „Freigaben“ heißt. */
  vorschlag: string
  /** Beschriftung des Knopfs, der den Vorschlag annimmt. */
  annehmen: string
  anlass: NachrichtAnlass
  /**
   * Nur bei Regeln, die Polier auch ohne Zutun ausführen kann: wie der Schalter
   * heißt und was dann gilt. Die Datenbank lässt „automatisch“ nur dort zu.
   */
  automatisch?: { schalter: string; beschreibung: string }
}

/** In der Reihenfolge, in der die Regeln auf der Seite stehen. */
export const REGEL_ARTEN: readonly RegelArt[] = ['anfrage_beantworten', 'angebot_nachfassen', 'zahlung_erinnern', 'bewertung_anfragen', 'wartung_ankuendigen']

export const REGELN: Record<RegelArt, RegelInfo> = {
  anfrage_beantworten: {
    titel: 'Anfrage beantworten',
    beschreibung: 'Steht eine Anfrage noch ganz am Anfang, legt Polier dir die Antwort an den Interessenten vor.',
    abstand: 'Tage nach Eingang',
    standardTage: 1,
    vorschlag: 'Anfrage beantworten',
    annehmen: 'Nachricht ansehen',
    anlass: 'anfrage',
  },
  angebot_nachfassen: {
    titel: 'Angebot nachfassen',
    beschreibung: 'Kommt auf ein versendetes Angebot keine Antwort, legt Polier dir die Nachfrage vor. Wozu schon eine Wiedervorlage offen ist, das bleibt außen vor.',
    abstand: 'Tage nach Versand',
    standardTage: 7,
    vorschlag: 'Beim Angebot nachfassen',
    annehmen: 'Nachricht ansehen',
    anlass: 'angebot',
  },
  zahlung_erinnern: {
    titel: 'An die Zahlung erinnern',
    beschreibung: 'Ist eine Rechnung fällig und nicht bezahlt, legt Polier dir eine freundliche Erinnerung vor. Sobald du mahnst, übernimmt das Mahnwesen.',
    abstand: 'Tage nach Fälligkeit',
    standardTage: 3,
    vorschlag: 'An die Zahlung erinnern',
    annehmen: 'Nachricht ansehen',
    anlass: 'rechnung',
  },
  bewertung_anfragen: {
    titel: 'Um eine Bewertung bitten',
    beschreibung: 'Ist ein Auftrag abgeschlossen, schlägt Polier vor, den Kunden um eine Bewertung zu bitten. Der Link entsteht erst, wenn du zustimmst.',
    abstand: 'Tage nach Abschluss',
    standardTage: 3,
    vorschlag: 'Um eine Bewertung bitten',
    annehmen: 'Bewertung anfragen',
    anlass: 'bewertung',
  },
  wartung_ankuendigen: {
    titel: 'Wartung ankündigen',
    beschreibung: 'Steht eine Wartung an, legt Polier dir die Ankündigung an den Kunden vor.',
    abstand: 'Tage vor Fälligkeit',
    standardTage: 14,
    vorschlag: 'Wartung ankündigen',
    annehmen: 'Nachricht ansehen',
    anlass: 'wartung',
    automatisch: {
      schalter: 'Von selbst schreiben',
      beschreibung:
        'Polier schreibt dem Kunden selbst, tagsüber und mit festem Text: Bezeichnung des Vertrags, Fälligkeit und wie er zu einem Termin kommt. Wo das nicht geht, etwa ohne E-Mail-Adresse, liegt dir die Ankündigung am Tag danach wie gewohnt vor.',
    },
  },
}

export const istRegelArt = (art: string): art is RegelArt => Object.hasOwn(REGELN, art)

const GRUSS = 'Freundliche Grüße\n{ich}\n{betrieb}'

/**
 * Die Nachricht, die Polier zu einem Vorschlag vorbereitet, als Vorlage mit
 * Platzhaltern (dieselbe Schreibweise wie die Textbausteine). Kunden werden
 * gesiezt. Ein Platzhalter steht nur drin, wenn es den Wert gibt: Was leer
 * bliebe, würde im Entwurf als Lücke gemeldet. Für die Bewertung gibt es
 * keine eigene Vorlage, der Text mit dem Link kommt aus den Nachrichten.
 */
export function regelVorlage(art: RegelArt, da: { nummer?: boolean; datum?: boolean; link?: boolean } = {}): string | null {
  if (art === 'zahlung_erinnern') {
    const rechnung = da.nummer ? 'unsere Rechnung {nummer}' : 'unsere Rechnung'
    return [
      da.nummer ? 'Betreff: Zahlungserinnerung zur Rechnung {nummer}' : 'Betreff: Zahlungserinnerung',
      '{anrede},',
      `${rechnung} ${da.datum ? 'war am {datum} fällig' : 'ist fällig'}, offen sind noch {betrag}. Sicher ist das nur untergegangen.`,
      'Bitte überweisen Sie den Betrag in den nächsten Tagen. Haben Sie inzwischen gezahlt, hat sich diese Nachricht erledigt.',
      ...(da.link ? ['Die Rechnung finden Sie hier:\n{link}'] : []),
      GRUSS,
    ].join('\n\n')
  }
  if (art === 'angebot_nachfassen') {
    return [
      da.nummer ? 'Betreff: Ihr Angebot {nummer}' : 'Betreff: Ihr Angebot',
      '{anrede},',
      `vor einigen Tagen haben wir Ihnen ${da.nummer ? 'unser Angebot {nummer}' : 'unser Angebot'} „{titel}“ geschickt. Haben Sie dazu noch Fragen, oder sollen wir etwas anpassen?`,
      ...(da.link ? ['Sie finden das Angebot hier und können es dort auch gleich annehmen:\n{link}'] : []),
      ...(da.datum ? ['Das Angebot gilt bis zum {datum}.'] : []),
      GRUSS,
    ].join('\n\n')
  }
  if (art === 'anfrage_beantworten') {
    return ['Betreff: Ihre Anfrage: {titel}', '{anrede},', 'vielen Dank für Ihre Anfrage. Gern sehen wir uns das vor Ort an und machen Ihnen danach ein Angebot. Wann passt es Ihnen?', GRUSS].join('\n\n')
  }
  if (art === 'wartung_ankuendigen') {
    return [
      'Betreff: Wartung: {titel}',
      '{anrede},',
      `Ihre Wartung „{titel}“ steht wieder an${da.datum ? ', fällig ist sie am {datum}' : ''}. Wann passt es Ihnen? Schlagen Sie uns gern einen Termin vor.`,
      GRUSS,
    ].join('\n\n')
  }
  return null
}

const tage = (n: number) => (n === 1 ? '1 Tag' : `${n} Tagen`)

/** Tage zwischen zwei Kalendertagen (JJJJ-MM-TT), positiv wenn `bis` später liegt. */
export function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000)
}

/**
 * Warum der Vorschlag da ist, in einem halben Satz: „fällig seit 5 Tagen“,
 * „versendet vor 8 Tagen“. `stichtag` ist der Tag, an dem die Sache hängt.
 */
export function vorschlagGrund(art: RegelArt, stichtag: string, heute: string): string {
  const her = tageZwischen(stichtag, heute)
  if (art === 'wartung_ankuendigen') return her > 0 ? `fällig seit ${tage(her)}` : her === 0 ? 'heute fällig' : `fällig in ${tage(-her)}`
  const wann = her <= 0 ? 'heute' : her === 1 ? 'gestern' : `vor ${tage(her)}`
  if (art === 'zahlung_erinnern') return her <= 0 ? 'heute fällig' : `fällig seit ${tage(her)}`
  if (art === 'angebot_nachfassen') return `versendet ${wann}`
  if (art === 'anfrage_beantworten') return `eingegangen ${wann}`
  return `abgeschlossen ${wann}`
}

/** Was sich an einer Regel einstellen lässt, mit den Vorgaben für eine Regel, die es noch nicht gibt. */
export function regelStand(art: RegelArt, gespeichert: { modus: string; tage: number } | undefined): { modus: RegelModus; tage: number } {
  if (!gespeichert) return { modus: 'aus', tage: REGELN[art].standardTage }
  const modus: RegelModus = gespeichert.modus === 'vorschlag' ? 'vorschlag' : gespeichert.modus === 'automatisch' && REGELN[art].automatisch ? 'automatisch' : 'aus'
  return { modus, tage: gespeichert.tage }
}

/** Der Abstand aus dem Eingabefeld: ganze Tage von 0 bis 365, sonst null. */
export function tageLesen(eingabe: string): number | null {
  const sauber = eingabe.trim()
  if (!/^\d{1,3}$/.test(sauber)) return null
  const zahl = Number(sauber)
  return zahl <= 365 ? zahl : null
}
