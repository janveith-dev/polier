import { describe, expect, it } from 'vitest'
import { fehlerArt, fehlertext, punkteVerdoppeln, smtpSenden, SmtpFehler, type Leitung, type SmtpAuftrag } from './smtp'

/**
 * Ein Mailserver aus dem Drehbuch: Er grüßt und antwortet auf jede Zeile des
 * Clients mit dem, was das Drehbuch für diesen Befehl vorsieht. Während DATA
 * schweigt er bis zum einzelnen Punkt.
 */
class Drehbuch implements Leitung {
  gesendet = ''
  private wartend: string[]
  private rest = ''
  private inDaten = false
  private wecker: (() => void) | null = null
  private zu = false
  private readonly antworten: (zeile: string) => string | null
  private readonly haeppchen: number
  constructor(gruss: string, antworten: (zeile: string) => string | null, haeppchen = 0) {
    this.wartend = [gruss]
    this.antworten = antworten
    this.haeppchen = haeppchen
  }

  async read(puffer: Uint8Array): Promise<number | null> {
    while (this.wartend.length === 0) {
      if (this.zu) return null
      await new Promise<void>((weiter) => (this.wecker = weiter))
    }
    let text = this.wartend.shift()!
    if (this.haeppchen > 0 && text.length > this.haeppchen) {
      this.wartend.unshift(text.slice(this.haeppchen))
      text = text.slice(0, this.haeppchen)
    }
    const bytes = new TextEncoder().encode(text)
    puffer.set(bytes)
    return bytes.length
  }

  write(daten: Uint8Array): Promise<number> {
    // Absichtlich häppchenweise: Der Client muss mit Teilschreiben umgehen.
    const stueck = daten.subarray(0, Math.max(1, Math.ceil(daten.length / 2)))
    const text = new TextDecoder().decode(stueck)
    this.gesendet += text
    this.rest += text
    for (;;) {
      const ende = this.rest.indexOf('\r\n')
      if (ende < 0) break
      const zeile = this.rest.slice(0, ende)
      this.rest = this.rest.slice(ende + 2)
      if (this.inDaten && zeile !== '.') continue
      if (this.inDaten) this.inDaten = false
      const antwort = this.antworten(zeile)
      if (zeile === 'DATA' && antwort?.startsWith('354')) this.inDaten = true
      if (antwort === null) this.zu = true
      else this.wartend.push(antwort)
      this.wecker?.()
    }
    return Promise.resolve(stueck.length)
  }
}

const ublich = (zeile: string): string | null => {
  if (zeile.startsWith('EHLO')) return '250-mail.example.org\r\n250-SIZE 1000000\r\n250-AUTH LOGIN PLAIN\r\n250 STARTTLS\r\n'
  if (zeile.startsWith('AUTH PLAIN')) return '235 2.7.0 ok\r\n'
  if (zeile.startsWith('MAIL FROM')) return '250 ok\r\n'
  if (zeile.startsWith('RCPT TO')) return '250 ok\r\n'
  if (zeile === 'DATA') return '354 los\r\n'
  if (zeile === '.') return '250 2.0.0 angenommen\r\n'
  if (zeile === 'QUIT') return '221 bye\r\n'
  return '500 unbekannt\r\n'
}

const auftrag: SmtpAuftrag = {
  helo: 'polier.test',
  von: 'versand@polier.test',
  an: 'petra@example.org',
  nachricht: 'Subject: Test\r\n\r\nHallo\r\n.\r\n.versteckt\r\nEnde\r\n',
  verschluesselt: true,
}

async function scheitert(leitung: Leitung, a: SmtpAuftrag): Promise<SmtpFehler> {
  try {
    await smtpSenden(leitung, a)
  } catch (e) {
    if (e instanceof SmtpFehler) return e
    throw e
  }
  throw new Error('Der Versand hätte scheitern müssen.')
}

describe('Gespräch mit dem Mailserver', () => {
  it('übergibt eine Nachricht in der richtigen Reihenfolge', async () => {
    const server = new Drehbuch('220 mail.example.org ESMTP\r\n', ublich)
    await smtpSenden(server, auftrag)
    expect(server.gesendet.split('\r\n')).toEqual([
      'EHLO polier.test',
      'MAIL FROM:<versand@polier.test>',
      'RCPT TO:<petra@example.org>',
      'DATA',
      'Subject: Test',
      '',
      'Hallo',
      '..',
      '..versteckt',
      'Ende',
      '.',
      'QUIT',
      '',
    ])
  })

  it('versteht Antworten, die in Stücken ankommen', async () => {
    const server = new Drehbuch('220-mail.example.org\r\n220 bereit\r\n', ublich, 3)
    await smtpSenden(server, auftrag)
    expect(server.gesendet).toContain('\r\n.\r\nQUIT\r\n')
  })

  it('meldet sich mit AUTH PLAIN an, wenn die Leitung verschlüsselt ist', async () => {
    const server = new Drehbuch('220 ok\r\n', ublich)
    await smtpSenden(server, { ...auftrag, nutzer: 'versand', passwort: 'geheim-ä' })
    const zeile = server.gesendet.split('\r\n').find((z) => z.startsWith('AUTH PLAIN '))!
    expect(Buffer.from(zeile.slice(11), 'base64').toString('utf8')).toBe('\u0000versand\u0000geheim-ä')
    expect(server.gesendet.indexOf('AUTH PLAIN')).toBeLessThan(server.gesendet.indexOf('MAIL FROM'))
  })

  it('nimmt AUTH LOGIN, wenn der Server nichts anderes bietet', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => {
      if (zeile.startsWith('EHLO')) return '250-mail\r\n250 AUTH=LOGIN\r\n'
      if (zeile === 'AUTH LOGIN') return '334 VXNlcm5hbWU6\r\n'
      if (zeile === Buffer.from('versand').toString('base64')) return '334 UGFzc3dvcmQ6\r\n'
      if (zeile === Buffer.from('geheim').toString('base64')) return '235 ok\r\n'
      return ublich(zeile)
    })
    await smtpSenden(server, { ...auftrag, nutzer: 'versand', passwort: 'geheim' })
    expect(server.gesendet).toContain('MAIL FROM')
  })

  it('schickt kein Passwort über eine offene Leitung', async () => {
    const server = new Drehbuch('220 ok\r\n', ublich)
    const fehler = await scheitert(server, { ...auftrag, verschluesselt: false, nutzer: 'versand', passwort: 'geheim' })
    expect(fehler.schritt).toBe('anmeldung')
    expect(server.gesendet).not.toContain('AUTH')
    expect(server.gesendet).not.toContain(Buffer.from('\u0000versand\u0000geheim').toString('base64'))
  })

  it('stellt mit STARTTLS um und beginnt danach neu', async () => {
    const offen = new Drehbuch('220 ok\r\n', (zeile) => (zeile === 'STARTTLS' ? '220 los\r\n' : ublich(zeile)))
    const sicher = new Drehbuch('', ublich)
    // Nach der Umstellung grüßt der Server nicht noch einmal.
    ;(sicher as unknown as { wartend: string[] }).wartend = []
    await smtpSenden(offen, { ...auftrag, verschluesselt: false, nutzer: 'versand', passwort: 'geheim', aufTls: () => Promise.resolve(sicher) })
    expect(offen.gesendet).toBe('EHLO polier.test\r\nSTARTTLS\r\n')
    expect(sicher.gesendet.startsWith('EHLO polier.test\r\nAUTH PLAIN ')).toBe(true)
    expect(sicher.gesendet).toContain('RCPT TO:<petra@example.org>')
  })

  it('bricht ab, wenn STARTTLS verlangt ist und der Server es nicht bietet', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => (zeile.startsWith('EHLO') ? '250 mail\r\n' : ublich(zeile)))
    const fehler = await scheitert(server, { ...auftrag, verschluesselt: false, aufTls: () => Promise.reject(new Error('nie')) })
    expect(fehler.schritt).toBe('verschluesselung')
    expect(server.gesendet).not.toContain('MAIL FROM')
  })

  it('traut keinem Text, der vor der Verschlüsselung schon in der Leitung lag', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => (zeile === 'STARTTLS' ? '220 los\r\n250 untergeschoben\r\n' : ublich(zeile)))
    const fehler = await scheitert(server, { ...auftrag, verschluesselt: false, aufTls: () => Promise.reject(new Error('nie')) })
    expect(fehler.schritt).toBe('verschluesselung')
  })

  it('meldet eine abgelehnte Adresse mit dem Schritt und dem Code', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => (zeile.startsWith('RCPT') ? '550 5.1.1 User unknown\r\n' : ublich(zeile)))
    const fehler = await scheitert(server, auftrag)
    expect(fehler.schritt).toBe('empfaenger')
    expect(fehler.code).toBe(550)
    expect(server.gesendet).not.toContain('DATA')
    expect(fehlertext(fehler)).toBe('Der Mailserver nimmt diese Adresse nicht an. (Mailserver: 550 5.1.1 User unknown)')
  })

  it('meldet einen Server, der mitten im Gespräch auflegt', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => (zeile.startsWith('MAIL') ? null : ublich(zeile)))
    const fehler = await scheitert(server, auftrag)
    expect(fehler.schritt).toBe('verbindung')
    expect(fehlertext(fehler)).toBe('Der Mailserver hat die Verbindung beendet.')
  })

  it('nimmt einen Server nicht an, der sich nicht mit 220 meldet', async () => {
    const fehler = await scheitert(new Drehbuch('554 kein Dienst\r\n', ublich), auftrag)
    expect(fehler.schritt).toBe('begruessung')
    expect(fehler.code).toBe(554)
  })

  it('gilt als gesendet, auch wenn der Abschied nicht mehr ankommt', async () => {
    const server = new Drehbuch('220 ok\r\n', (zeile) => (zeile === 'QUIT' ? null : ublich(zeile)))
    await expect(smtpSenden(server, auftrag)).resolves.toBeUndefined()
  })
})

describe('Fehlertexte', () => {
  it('unterscheidet vorübergehend und endgültig', () => {
    expect(fehlertext(new SmtpFehler('empfaenger', 450, 'Greylisted'))).toContain('später noch einmal')
    expect(fehlertext(new SmtpFehler('inhalt', 554, 'Spam'))).toContain('abgelehnt')
    expect(fehlertext(new SmtpFehler('inhalt', 451, 'busy'))).toContain('später noch einmal')
  })

  it('verrät bei einer gestörten Einrichtung nicht mehr als nötig und bleibt kurz', () => {
    const text = fehlertext(new SmtpFehler('anmeldung', 535, 'x'.repeat(1000)))
    expect(text.startsWith('Der Mailversand von Polier ist gestört.')).toBe(true)
    expect(text.length).toBeLessThanOrEqual(400)
  })

  it('gibt eigene Sätze ohne Servercode unverändert weiter', () => {
    expect(fehlertext(new SmtpFehler('verbindung', null, 'Der Mailserver hat zu lange nicht geantwortet.'))).toBe('Der Mailserver hat zu lange nicht geantwortet.')
    expect(fehlertext(new SmtpFehler('anmeldung', null, 'Ohne Verschlüsselung geht kein Passwort über die Leitung.'))).toMatch(/^Der Mailversand von Polier ist gestört\./)
  })

  it('hat auch für Unbekanntes einen Satz', () => {
    expect(fehlertext(new Error('ECONNRESET'))).toBe('Der Mailserver war nicht erreichbar.')
  })
})

describe('Wie es nach einem Fehler weitergeht', () => {
  it('gibt eine Adresse auf, die der Mailserver endgültig ablehnt', () => {
    expect(fehlerArt(new SmtpFehler('empfaenger', 550, 'No such user'))).toBe('endgueltig')
    expect(fehlerArt(new SmtpFehler('inhalt', 554, 'Spam'))).toBe('endgueltig')
  })

  it('versucht es noch einmal, wenn der Mailserver nur vertröstet', () => {
    expect(fehlerArt(new SmtpFehler('empfaenger', 450, 'Greylisted'))).toBe('versuch')
    expect(fehlerArt(new SmtpFehler('inhalt', 451, 'busy'))).toBe('versuch')
    expect(fehlerArt(new SmtpFehler('inhalt', null, 'abgebrochen'))).toBe('versuch')
  })

  it('zählt den Versuch nicht, wenn der Versand selbst gestört ist', () => {
    expect(fehlerArt(new SmtpFehler('verbindung', null, 'Der Mailserver war nicht erreichbar.'))).toBe('stoerung')
    expect(fehlerArt(new SmtpFehler('anmeldung', 535, 'Authentication failed'))).toBe('stoerung')
    expect(fehlerArt(new SmtpFehler('absender', 550, 'Sender rejected'))).toBe('stoerung')
  })

  it('wiederholt Unbekanntes nicht endlos', () => {
    expect(fehlerArt(new Error('irgendwas'))).toBe('versuch')
    expect(fehlerArt('text')).toBe('versuch')
  })
})

describe('Punkte', () => {
  it('verdoppelt nur den Punkt am Zeilenanfang', () => {
    expect(punkteVerdoppeln('a.b\r\n.c\r\n.\r\n..d\r\n')).toBe('a.b\r\n..c\r\n..\r\n...d\r\n')
  })
})
