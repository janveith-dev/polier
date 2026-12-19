// Das Gespräch mit dem Mailserver (SMTP, RFC 5321) über eine Leitung, die nur
// lesen und schreiben kann. Wie die Leitung zustande kommt, entscheidet der
// Aufrufer; so lässt sich das Gespräch ohne Netz prüfen.

export interface Leitung {
  read(puffer: Uint8Array): Promise<number | null>
  write(daten: Uint8Array): Promise<number>
}

export type SmtpSchritt = 'verbindung' | 'begruessung' | 'verschluesselung' | 'anmeldung' | 'absender' | 'empfaenger' | 'inhalt'

export class SmtpFehler extends Error {
  readonly schritt: SmtpSchritt
  readonly code: number | null
  constructor(schritt: SmtpSchritt, code: number | null, text: string) {
    super(text)
    this.name = 'SmtpFehler'
    this.schritt = schritt
    this.code = code
  }
}

interface Antwort {
  code: number
  zeilen: string[]
}

const kodierer = new TextEncoder()

class Gespraech {
  private rest = ''
  private readonly dekodierer = new TextDecoder()
  private readonly leitung: Leitung
  constructor(leitung: Leitung) {
    this.leitung = leitung
  }

  /** Ob schon etwas gelesen wurde, nach dem noch niemand gefragt hat. */
  get hatRest(): boolean {
    return this.rest !== ''
  }

  private async zeile(): Promise<string> {
    for (;;) {
      const ende = this.rest.indexOf('\n')
      if (ende >= 0) {
        const zeile = this.rest.slice(0, ende).replace(/\r$/, '')
        this.rest = this.rest.slice(ende + 1)
        return zeile
      }
      if (this.rest.length > 8192) throw new SmtpFehler('verbindung', null, 'Der Mailserver antwortet unverständlich.')
      const puffer = new Uint8Array(2048)
      const gelesen = await this.leitung.read(puffer)
      if (gelesen === null) throw new SmtpFehler('verbindung', null, 'Der Mailserver hat die Verbindung beendet.')
      this.rest += this.dekodierer.decode(puffer.subarray(0, gelesen), { stream: true })
    }
  }

  async lesen(): Promise<Antwort> {
    const zeilen: string[] = []
    for (;;) {
      const treffer = /^(\d{3})([ -]?)(.*)$/.exec(await this.zeile())
      if (!treffer || zeilen.length >= 100) throw new SmtpFehler('verbindung', null, 'Der Mailserver antwortet unverständlich.')
      zeilen.push(treffer[3])
      if (treffer[2] !== '-') return { code: Number(treffer[1]), zeilen }
    }
  }

  async schreiben(text: string): Promise<void> {
    const daten = kodierer.encode(text)
    let weg = 0
    while (weg < daten.length) weg += await this.leitung.write(daten.subarray(weg))
  }

  async befehl(schritt: SmtpSchritt, zeile: string, erwartet: number[]): Promise<Antwort> {
    await this.schreiben(`${zeile}\r\n`)
    const antwort = await this.lesen()
    if (!erwartet.includes(antwort.code)) throw new SmtpFehler(schritt, antwort.code, antwort.zeilen.join(' '))
    return antwort
  }
}

const base64 = (text: string) => {
  let binaer = ''
  for (const b of kodierer.encode(text)) binaer += String.fromCharCode(b)
  return btoa(binaer)
}

/** Zeilen, die mit einem Punkt beginnen, bekommen einen zweiten: Ein Punkt allein beendet die Nachricht. */
export function punkteVerdoppeln(nachricht: string): string {
  return nachricht.replace(/^\./gm, '..')
}

export interface SmtpAuftrag {
  /** Name, mit dem sich Polier beim Mailserver vorstellt. */
  helo: string
  von: string
  an: string
  /** Die fertige Nachricht mit CRLF als Zeilenende. */
  nachricht: string
  nutzer?: string | null
  passwort?: string | null
  /** Ob die Leitung von Anfang an verschlüsselt ist. */
  verschluesselt: boolean
  /** Stellt die Leitung nach STARTTLS auf TLS um. Ist das gesetzt, wird es auch verlangt. */
  aufTls?: () => Promise<Leitung>
}

const faehigkeiten = (antwort: Antwort) => antwort.zeilen.slice(1).map((z) => z.toUpperCase())

/** Übergibt eine Nachricht an den Mailserver. Kommt die Funktion zurück, hat der Server sie angenommen. */
export async function smtpSenden(leitung: Leitung, auftrag: SmtpAuftrag): Promise<void> {
  let gespraech = new Gespraech(leitung)
  let verschluesselt = auftrag.verschluesselt

  const gruss = await gespraech.lesen()
  if (gruss.code !== 220) throw new SmtpFehler('begruessung', gruss.code, gruss.zeilen.join(' '))
  let kann = faehigkeiten(await gespraech.befehl('begruessung', `EHLO ${auftrag.helo}`, [250]))

  if (auftrag.aufTls) {
    if (!kann.includes('STARTTLS')) throw new SmtpFehler('verschluesselung', null, 'Der Mailserver bietet keine Verschlüsselung an.')
    await gespraech.befehl('verschluesselung', 'STARTTLS', [220])
    // Was vor der Umstellung schon in der Leitung lag, kam unverschlüsselt und gilt nicht.
    if (gespraech.hatRest) throw new SmtpFehler('verschluesselung', null, 'Der Mailserver hat sich nicht an die Reihenfolge gehalten.')
    gespraech = new Gespraech(await auftrag.aufTls())
    verschluesselt = true
    kann = faehigkeiten(await gespraech.befehl('begruessung', `EHLO ${auftrag.helo}`, [250]))
  }

  if (auftrag.nutzer) {
    if (!verschluesselt) throw new SmtpFehler('anmeldung', null, 'Ohne Verschlüsselung geht kein Passwort über die Leitung.')
    const arten = kann.find((z) => z.startsWith('AUTH'))?.split(/[ =]+/).slice(1) ?? []
    if (arten.includes('PLAIN')) {
      await gespraech.befehl('anmeldung', `AUTH PLAIN ${base64(`\u0000${auftrag.nutzer}\u0000${auftrag.passwort ?? ''}`)}`, [235])
    } else if (arten.includes('LOGIN')) {
      await gespraech.befehl('anmeldung', 'AUTH LOGIN', [334])
      await gespraech.befehl('anmeldung', base64(auftrag.nutzer), [334])
      await gespraech.befehl('anmeldung', base64(auftrag.passwort ?? ''), [235])
    } else {
      throw new SmtpFehler('anmeldung', null, 'Der Mailserver bietet keine Anmeldung an, die Polier beherrscht.')
    }
  }

  await gespraech.befehl('absender', `MAIL FROM:<${auftrag.von}>`, [250])
  await gespraech.befehl('empfaenger', `RCPT TO:<${auftrag.an}>`, [250, 251])
  await gespraech.befehl('inhalt', 'DATA', [354])
  const inhalt = punkteVerdoppeln(auftrag.nachricht)
  await gespraech.befehl('inhalt', `${inhalt}${inhalt.endsWith('\r\n') ? '' : '\r\n'}.`, [250])
  // Angenommen ist angenommen. Ob der Abschied noch ankommt, ändert daran nichts.
  await gespraech.schreiben('QUIT\r\n').catch(() => undefined)
}

/** Was der Betrieb zu einem gescheiterten Versand liest. */
export function fehlertext(fehler: unknown): string {
  if (!(fehler instanceof SmtpFehler)) return 'Der Mailserver war nicht erreichbar.'
  const server = fehler.code === null ? '' : ` (Mailserver: ${fehler.code} ${fehler.message})`
  const kurz = (text: string) => `${text}${server}`.slice(0, 400)
  // Anmeldung, Verschlüsselung und Absender sind Sache der Einrichtung, nicht des Betriebs.
  if (fehler.schritt === 'anmeldung' || fehler.schritt === 'verschluesselung' || fehler.schritt === 'absender') {
    return kurz('Der Mailversand von Polier ist gestört. Schick die Nachricht solange aus deinem Mailprogramm.')
  }
  if (fehler.code === null) return fehler.message
  if (fehler.schritt === 'empfaenger') {
    return kurz(fehler.code >= 500 ? 'Der Mailserver nimmt diese Adresse nicht an.' : 'Der Mailserver nimmt die Adresse gerade nicht an. Versuch es später noch einmal.')
  }
  return kurz(fehler.code >= 500 ? 'Der Mailserver hat die Nachricht abgelehnt.' : 'Der Mailserver nimmt gerade nichts an. Versuch es später noch einmal.')
}

/**
 * Wie es mit einer gescheiterten automatischen Mail weitergeht: „endgueltig“
 * kommt nie an, bei „stoerung“ liegt es am Versand selbst und der Versuch
 * zählt nicht, sonst folgt ein weiterer Versuch. Unbekanntes zählt als
 * Versuch, damit nichts endlos wiederholt wird.
 */
export function fehlerArt(fehler: unknown): 'versuch' | 'endgueltig' | 'stoerung' {
  if (!(fehler instanceof SmtpFehler)) return 'versuch'
  if (fehler.schritt === 'empfaenger' || fehler.schritt === 'inhalt') return fehler.code !== null && fehler.code >= 500 ? 'endgueltig' : 'versuch'
  return 'stoerung'
}
