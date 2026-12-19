// Erinnerung an den Kunden vor einem Termin der Plantafel. Die Regeln
// entsprechen intern.plan_empfaenger, intern.plan_bezug und
// intern.plan_erinnerungen_vormerken in der Datenbank; sie entscheidet, hier
// steht nur, was das Büro vorher sieht.

export const ERINNERUNGEN = [
  { stunden: 24, label: '1 Tag vorher' },
  { stunden: 48, label: '2 Tage vorher' },
  { stunden: 72, label: '3 Tage vorher' },
] as const

export function erinnerungLabel(stunden: number | null | undefined): string | null {
  return ERINNERUNGEN.find((e) => e.stunden === stunden)?.label ?? null
}

export interface ErinnerungsQuellen {
  /** Kunde des Auftrags, sonst der Kunde am Termin. */
  kunde?: string | null
  /** Kunde der Anfrage, zu der der Termin gehört. */
  anfrageKunde?: string | null
  /** Kontakt der Anfrage, solange es noch keinen Kunden gibt. */
  anfrageKontakt?: string | null
}

/** An wen die Erinnerung geht: die erste Adresse, die es gibt, klein geschrieben. */
export function erinnerungsAdresse(quellen: ErinnerungsQuellen): string | null {
  for (const adresse of [quellen.kunde, quellen.anfrageKunde, quellen.anfrageKontakt]) {
    const sauber = (adresse ?? '').trim().toLowerCase()
    if (sauber) return sauber
  }
  return null
}

/** Grob, ob ein Mailserver die Adresse annähme. Genau prüft die Datenbank. */
export function adresseTaugt(adresse: string): boolean {
  return adresse.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\.]+$/.test(adresse)
}

/** Von wann aus gerechnet wird: der Beginn, bei ganztägigen Terminen 8 Uhr am ersten Tag. */
export function erinnerungsBezug(beginn: Date, ganztaegig: boolean): Date {
  if (!ganztaegig) return beginn
  const acht = new Date(beginn)
  acht.setHours(8, 0, 0, 0)
  return acht
}

export type ErinnerungsPlan = { art: 'zu_spaet' } | { art: 'gleich' } | { art: 'am'; zeit: Date }

/**
 * Wann die Erinnerung hinausgeht. Ist das Fenster schon offen, geht sie mit dem
 * nächsten Lauf; später als eine Stunde vor dem Termin verschickt Polier keine mehr.
 */
export function erinnerungsPlan(beginn: Date, ganztaegig: boolean, stunden: number, jetzt: Date = new Date()): ErinnerungsPlan {
  const bezug = erinnerungsBezug(beginn, ganztaegig).getTime()
  if (bezug <= jetzt.getTime() + 3_600_000) return { art: 'zu_spaet' }
  const zeit = bezug - stunden * 3_600_000
  return zeit <= jetzt.getTime() ? { art: 'gleich' } : { art: 'am', zeit: new Date(zeit) }
}
