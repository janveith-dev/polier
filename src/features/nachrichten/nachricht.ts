// Nachrichten an Kunden aus Vorlagen. Der fertige Text geht an das
// Mailprogramm oder an WhatsApp auf dem Gerät. Ist der Mailversand
// eingerichtet, verschickt Polier die E-Mail auch selbst (features/mail).

/** Was in einer Vorlage in geschweiften Klammern stehen darf, mit Erklärung für die Verwaltung. */
export const PLATZHALTER = {
  anrede: 'Anrede mit Namen, z. B. „Sehr geehrte Frau Wagner“',
  name: 'Name des Kunden',
  nummer: 'Nummer des Angebots oder der Rechnung',
  titel: 'Titel des Vorgangs',
  betrag: 'Angebotssumme oder offener Betrag der Rechnung',
  datum: 'Angebot gültig bis, Rechnung fällig am, Wartung fällig am, Link gültig bis',
  termin: 'Geplanter Wartungstermin mit Uhrzeit',
  link: 'Link zur Seite für den Kunden: Rechnung, Bewertung, Abschlussbericht oder Projektseite',
  betrieb: 'Name deines Betriebs',
  telefon: 'Telefonnummer deines Betriebs',
  ich: 'Dein Name',
} as const

export type Platzhalter = keyof typeof PLATZHALTER
export type PlatzhalterWerte = Partial<Record<Platzhalter, string | null | undefined>>

const istPlatzhalter = (wort: string): wort is Platzhalter => Object.hasOwn(PLATZHALTER, wort)

/**
 * Setzt die Werte in die Vorlage. Ein bekannter Platzhalter ohne Wert bleibt
 * stehen und wird gemeldet, damit er vor dem Abschicken auffällt. Was Polier
 * nicht kennt, bleibt unverändert.
 */
export function platzhalterFuellen(vorlage: string, werte: PlatzhalterWerte): { text: string; offen: Platzhalter[] } {
  const offen = new Set<Platzhalter>()
  const text = vorlage.replace(/\{([a-zäöüß_]+)\}/gi, (ganz, wort: string) => {
    const schluessel = wort.toLowerCase()
    if (!istPlatzhalter(schluessel)) return ganz
    const wert = werte[schluessel]?.trim()
    if (wert) return wert
    offen.add(schluessel)
    return `{${schluessel}}`
  })
  return { text, offen: [...offen] }
}

export interface Empfaenger {
  anrede?: string | null
  vorname?: string | null
  nachname?: string | null
  firma?: string | null
  anzeigename?: string | null
}

/** Die Grußzeile ohne Komma. Kunden werden gesiezt. */
export function anredeZeile(kunde: Empfaenger): string {
  const nachname = kunde.nachname?.trim()
  const anrede = kunde.anrede?.trim()
  if (nachname && anrede === 'Herr') return `Sehr geehrter Herr ${nachname}`
  if (nachname && (anrede === 'Frau' || anrede === 'Familie' || anrede === 'Eheleute')) return `Sehr geehrte ${anrede} ${nachname}`
  if (nachname) return `Guten Tag ${[kunde.vorname?.trim(), nachname].filter(Boolean).join(' ')}`
  if (kunde.firma?.trim()) return 'Sehr geehrte Damen und Herren'
  return 'Guten Tag'
}

/**
 * Anrede für einen freien Kontakt, von dem nur der Name bekannt ist
 * („Herr Albrecht“, „Miriam Scholz“). Steht Herr oder Frau davor, wird es
 * förmlich, sonst bleibt es beim neutralen „Guten Tag“.
 */
export function anredeKontakt(name: string | null | undefined): string {
  const sauber = name?.trim().replace(/\s+/g, ' ') ?? ''
  if (sauber === '') return 'Guten Tag'
  const treffer = /^(Herrn?|Frau|Familie|Eheleute)\s+(.+)$/i.exec(sauber)
  if (!treffer) return `Guten Tag ${sauber}`
  const anrede = treffer[1].toLowerCase()
  if (anrede.startsWith('herr')) return `Sehr geehrter Herr ${treffer[2]}`
  return `Sehr geehrte ${anrede.charAt(0).toUpperCase()}${anrede.slice(1)} ${treffer[2]}`
}

/**
 * Beginnt die Vorlage mit „Betreff: …“, wird diese Zeile zur Betreffzeile der
 * E-Mail und fällt aus dem Text.
 */
export function betreffUndText(vorlage: string): { betreff: string | null; text: string } {
  const treffer = /^\s*betreff:[ \t]*(.*)\r?\n?/i.exec(vorlage)
  if (!treffer) return { betreff: null, text: vorlage }
  return { betreff: treffer[1].trim() || null, text: vorlage.slice(treffer[0].length).replace(/^\s*\n/, '') }
}

const MAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/

/** Link, der das Mailprogramm mit fertiger Nachricht öffnet. Ohne brauchbare Adresse gibt es keinen. */
export function mailtoLink(an: string | null | undefined, betreff: string, text: string): string | null {
  const adresse = an?.trim() ?? ''
  if (!MAIL.test(adresse)) return null
  const zeilen = text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')
  return `mailto:${encodeURIComponent(adresse).replace(/%40/g, '@')}?subject=${encodeURIComponent(betreff.trim())}&body=${encodeURIComponent(zeilen)}`
}

/**
 * Macht aus einer Telefonnummer die Form, die WhatsApp erwartet: nur Ziffern
 * mit Ländervorwahl. Nummern mit führender 0 gelten als deutsche Nummern.
 * Liefert null, wenn daraus keine vollständige Nummer wird.
 */
export function whatsappNummer(roh: string | null | undefined, land = '49'): string | null {
  const eingabe = (roh ?? '').trim().replace(/\(0\)/g, '')
  if (eingabe === '') return null
  const ziffern = eingabe.replace(/\D/g, '')
  let nummer: string | null
  if (eingabe.startsWith('+')) nummer = ziffern
  else if (ziffern.startsWith('00')) nummer = ziffern.slice(2)
  else if (ziffern.startsWith('0')) nummer = land + ziffern.slice(1)
  else nummer = ziffern.startsWith(land) && ziffern.length >= 11 ? ziffern : null
  if (!nummer || nummer.startsWith('0') || nummer.length < 9 || nummer.length > 15) return null
  return nummer
}

/** Link, der WhatsApp mit Empfänger und vorbereitetem Text öffnet. */
export function whatsappLink(nummer: string, text: string): string {
  return `https://wa.me/${nummer}?text=${encodeURIComponent(text)}`
}

export type NachrichtAnlass = 'anfrage' | 'angebot' | 'rechnung' | 'wartung' | 'bewertung' | 'bericht' | 'projekt'

/** Anlässe, bei denen die Nachricht nur dazu da ist, dem Kunden einen Link zu schicken. */
const LINK_ANLASS: readonly (NachrichtAnlass | null)[] = ['bewertung', 'bericht', 'projekt']

/**
 * Mit welcher Vorlage der Entwurf beginnt: mit der ersten passenden, die ganz
 * aufgeht. Eine Vorlage mit Lücke (die Zahlungserinnerung bei einer bezahlten
 * Rechnung ohne Frist) ist selten die gemeinte. Geht es nur um einen Link,
 * beginnt der Entwurf ohne Vorlage, denn der fertige Text enthält den Link
 * schon und eine allgemeine Vorlage nicht.
 */
export function startVorlage<T extends { id: string }>(
  vorlagen: readonly T[],
  anlass: NachrichtAnlass | null,
  link: string | null | undefined,
  gehtAuf: (vorlage: T) => boolean = () => true,
): string {
  const mitLink = !!link?.trim()
  if (mitLink && LINK_ANLASS.includes(anlass)) return ''
  const ganz = vorlagen.find(gehtAuf)
  if (ganz) return ganz.id
  // Zur Rechnung mit Link gibt es einen fertigen Text; der ist besser als eine Vorlage mit Lücke.
  if (mitLink && anlass === 'rechnung') return ''
  return vorlagen[0]?.id ?? ''
}

interface Vorlage {
  art: string
  beleg: string
  sortierung: number
  titel: string
}

/** Die Nachrichten-Vorlagen für einen Anlass: erst die eigens dafür angelegten, dann die allgemeinen. */
export function passendeVorlagen<T extends Vorlage>(alle: readonly T[], anlass: NachrichtAnlass | null): T[] {
  const rang = (v: T) => (v.beleg === 'alle' ? 1 : 0)
  return alle
    .filter((v) => v.art === 'nachricht' && (v.beleg === 'alle' || v.beleg === anlass))
    .sort((a, b) => rang(a) - rang(b) || a.sortierung - b.sortierung || a.titel.localeCompare(b.titel, 'de'))
}

/** Betreff, wenn die Vorlage keinen mitbringt. */
export function standardBetreff(anlass: NachrichtAnlass | null, werte: PlatzhalterWerte): string {
  const nummer = werte.nummer?.trim()
  const titel = werte.titel?.trim()
  if (anlass === 'angebot') return nummer ? `Ihr Angebot ${nummer}` : 'Ihr Angebot'
  if (anlass === 'rechnung') return nummer ? `Rechnung ${nummer}` : 'Ihre Rechnung'
  if (anlass === 'wartung') return titel ? `Wartung: ${titel}` : 'Ihre Wartung'
  if (anlass === 'anfrage') return titel ? `Ihre Anfrage: ${titel}` : 'Ihre Anfrage'
  if (anlass === 'bewertung') return 'Wie zufrieden sind Sie mit unserer Arbeit?'
  if (anlass === 'bericht') return titel ? `Abschlussbericht: ${titel}` : 'Ihr Abschlussbericht'
  if (anlass === 'projekt') return titel ? `Ihr Projekt: ${titel}` : 'Ihre Projektseite'
  return werte.betrieb?.trim() ? `Nachricht von ${werte.betrieb.trim()}` : 'Nachricht'
}

const LINK_SATZ: Partial<Record<NachrichtAnlass, string>> = {
  bewertung: 'vielen Dank für Ihren Auftrag. Wie zufrieden sind Sie mit unserer Arbeit? Ihre Rückmeldung dauert eine Minute:',
  bericht: 'die Arbeiten sind abgeschlossen. Ihren Abschlussbericht finden Sie hier:',
  projekt: 'auf dieser Seite sehen Sie jederzeit, wie es bei Ihrem Projekt steht:',
}

/**
 * Der Text, wenn keine Vorlage gewählt ist. Gibt es einen Link (zur Rechnung,
 * zur Bewertung, zum Abschlussbericht, zur Projektseite), steht er schon drin;
 * sonst bleibt zwischen Anrede und Gruß Platz zum Schreiben.
 * `mitFrist`: Die Rechnung ist offen und noch nicht fällig, dann gehört die
 * Bitte um Überweisung bis zum Fälligkeitstag dazu.
 */
export function standardText(anlass: NachrichtAnlass | null, werte: PlatzhalterWerte, mitFrist = false): string {
  const gruss = ['Freundliche Grüße', werte.ich?.trim(), werte.betrieb?.trim()].filter(Boolean).join('\n')
  const anrede = werte.anrede?.trim() || 'Guten Tag'
  const link = werte.link?.trim()
  if (anlass === 'rechnung' && link) {
    const nummer = werte.nummer?.trim()
    const betrag = werte.betrag?.trim()
    const faellig = werte.datum?.trim()
    return [
      `${anrede},`,
      `${nummer ? `Ihre Rechnung ${nummer}` : 'Ihre Rechnung'}${betrag ? ` über ${betrag}` : ''} können Sie hier ansehen und ausdrucken:`,
      link,
      ...(faellig && mitFrist ? [`Bitte überweisen Sie den Betrag bis zum ${faellig}.`] : []),
      gruss,
    ].join('\n\n')
  }
  const satz = anlass ? LINK_SATZ[anlass] : undefined
  if (satz && link) {
    const bis = werte.datum?.trim()
    return [`${anrede},`, satz, link, ...(bis ? [`Der Link gilt bis zum ${bis}.`] : []), gruss].join('\n\n')
  }
  return `${anrede},\n\n\n\n${gruss}`
}

const VERLAUF_LAENGE = 1500

/** Was nach dem Öffnen im Verlauf steht: an wen, mit welchem Betreff, und der Text (gekürzt). */
export function verlaufText(kanal: 'email' | 'whatsapp', an: string, betreff: string, text: string): string {
  const kopf = kanal === 'email' ? `An ${an} · ${betreff.trim()}` : `An ${an}`
  const inhalt = text.trim()
  return `${kopf}\n\n${inhalt.length > VERLAUF_LAENGE ? `${inhalt.slice(0, VERLAUF_LAENGE).trimEnd()} …` : inhalt}`
}
