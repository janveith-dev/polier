import { euro } from '#/lib/geld'
import { datum } from '#/lib/format'

// Vorschläge für die drei Mahnstufen. Der Betrieb kann den Text vor dem
// Erstellen ändern. Angesprochen wird der Kunde des Betriebs, also Sie-Form.

interface MahnDaten {
  stufe: 1 | 2 | 3
  nummer: string
  rechnungsdatum: string
  faellig_am: string
  offen_cents: number
  gebuehr_cents: number
  frist: string
}

export function mahntext({ stufe, nummer, rechnungsdatum, faellig_am, offen_cents, gebuehr_cents, frist }: MahnDaten): string {
  const summe = offen_cents + gebuehr_cents
  const gebuehr = gebuehr_cents > 0 ? ` Zuzüglich einer Mahngebühr von ${euro(gebuehr_cents)} ergibt sich ein Gesamtbetrag von ${euro(summe)}.` : ''
  if (stufe === 1) {
    return (
      `sicher ist es Ihnen im Alltag untergegangen: Unsere Rechnung ${nummer} vom ${datum(rechnungsdatum)} über ${euro(offen_cents)} war am ${datum(faellig_am)} fällig ` +
      `und ist bei uns noch nicht eingegangen.\n\nBitte überweisen Sie den Betrag bis zum ${datum(frist)}. Sollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, ` +
      `betrachten Sie es bitte als gegenstandslos.`
    )
  }
  if (stufe === 2) {
    return (
      `auf unsere Zahlungserinnerung zur Rechnung ${nummer} vom ${datum(rechnungsdatum)} haben wir keinen Zahlungseingang feststellen können. ` +
      `Offen sind ${euro(offen_cents)}.${gebuehr}\n\nBitte gleichen Sie den Betrag bis zum ${datum(frist)} aus.`
    )
  }
  return (
    `trotz Erinnerung und Mahnung ist die Rechnung ${nummer} vom ${datum(rechnungsdatum)} weiterhin offen. Der offene Betrag beläuft sich auf ${euro(offen_cents)}.${gebuehr}\n\n` +
    `Wir fordern Sie letztmalig auf, den Betrag bis zum ${datum(frist)} zu zahlen. Nach Ablauf dieser Frist behalten wir uns vor, die Forderung ohne weitere Ankündigung ` +
    `gerichtlich geltend zu machen. Die dadurch entstehenden Kosten gehen zu Ihren Lasten.`
  )
}
