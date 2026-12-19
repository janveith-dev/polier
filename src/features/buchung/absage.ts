// Was der Kunde erfährt, wenn der Betrieb einen online gebuchten Termin absagt
// oder aus der Plantafel löscht. Die Regeln entsprechen dem Auslöser
// buchungen_absage_melden in der Datenbank.

export interface AbsageBuchung {
  email: string | null
  beginn: string
}

export function absageHinweis(mailsAn: boolean, buchung: AbsageBuchung | null, jetzt: Date = new Date()): string {
  if (!mailsAn) return 'Der Kunde bekommt keine Nachricht von Polier, sag ihm bitte selbst Bescheid.'
  if (!buchung?.email?.trim()) return 'Der Kunde hat keine E-Mail-Adresse angegeben, sag ihm bitte selbst Bescheid.'
  if (new Date(buchung.beginn).getTime() <= jetzt.getTime()) return 'Der Termin hat schon begonnen, Polier schreibt dem Kunden nicht mehr.'
  return 'Polier schickt dem Kunden eine Absage per E-Mail.'
}
