// Der eine Tarif von Polier, netto in Cent. Eine Stelle für Abo-Reiter,
// Landing und Preisseite. Mit der Stripe-Anbindung kommen die Beträge über
// die Lookup-Keys polier_monthly_4900, polier_yearly_49980,
// polier_seat_monthly_2000 und polier_seat_yearly_20400.
export const TARIF = {
  planMonat: 4900,
  planJahr: 49980,
  platzMonat: 2000,
  platzJahr: 20400,
  inklusivPlaetze: 1,
} as const

/** 4900 → "49 €", 49980 → "499,80 €" */
export function preis(cents: number): string {
  const euro = cents / 100
  return `${euro.toLocaleString('de-DE', { minimumFractionDigits: Number.isInteger(euro) ? 0 : 2, maximumFractionDigits: 2 })} €`
}

/** Ersparnis des Jahrespreises gegenüber zwölf Monatspreisen in Prozent. */
export const JAHRESRABATT = Math.round((1 - TARIF.planJahr / (TARIF.planMonat * 12)) * 100)

/** Was im Tarif steckt: nur Module, die es in dieser Version gibt. */
export const ENTHALTEN = [
  'Anfragen und Pipeline',
  'Angebote mit Kundenportal und Unterschrift',
  'Aufmaß je Raum und Blitzangebot',
  'Aufträge, Plantafel und Zeiterfassung',
  'Bautagebuch und Mängel mit Fotos, Abnahme',
  'Rechnungen, E-Rechnung, Mahnwesen, DATEV-Export',
  'Wartung und Gewährleistung',
  'Projektseite für deine Kunden',
  'Auswertung mit CSV-Export',
] as const
