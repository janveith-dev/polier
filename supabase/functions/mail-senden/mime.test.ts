import { domainToUnicode } from 'node:url'
import { describe, expect, it } from 'vitest'
import { adresseAscii, adresszeile, kodierteWoerter, kopfzeile, mailBauen, quotedPrintable } from './mime'

/** Macht aus kodierten Wörtern wieder Text, so wie ein Mailprogramm es täte. */
function woerterLesen(kopf: string): string {
  const bytes: number[] = []
  for (const treffer of kopf.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)) bytes.push(...Buffer.from(treffer[1], 'base64'))
  return Buffer.from(bytes).toString('utf8')
}

/** Liest quoted-printable zurück. */
function qpLesen(text: string): string {
  const roh = text.replace(/=\r\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < roh.length; i++) {
    if (roh[i] === '=') {
      bytes.push(Number.parseInt(roh.slice(i + 1, i + 3), 16))
      i += 2
    } else bytes.push(roh.charCodeAt(i))
  }
  return Buffer.from(bytes).toString('utf8')
}

describe('Kopfzeilen', () => {
  it('lässt einfachen Text, wie er ist', () => {
    expect(kopfzeile('Subject', 'Ihr Angebot AN-2026-0012')).toBe('Subject: Ihr Angebot AN-2026-0012')
  })

  it('kodiert Umlaute und bleibt lesbar', () => {
    const kopf = kopfzeile('Subject', 'Ihr Angebot für die Küche „Lindenstraße“')
    expect(kopf).toMatch(/^Subject: =\?UTF-8\?B\?/)
    expect(kopf).not.toMatch(/[^\x00-\x7f]/)
    expect(woerterLesen(kopf)).toBe('Ihr Angebot für die Küche „Lindenstraße“')
  })

  it('hält jedes kodierte Wort unter 75 Zeichen und trennt kein Zeichen', () => {
    const text = 'Größe und Maße für Fußböden, Türen, Wände '.repeat(4).trim()
    const woerter = kodierteWoerter(text)
    expect(woerter.length).toBeGreaterThan(1)
    for (const wort of woerter) {
      expect(wort.length).toBeLessThanOrEqual(75)
      // Jedes Wort für sich ist gültiges UTF-8.
      expect(Buffer.from(wort.slice(10, -2), 'base64').toString('utf8')).not.toContain('\ufffd')
    }
    expect(woerterLesen(woerter.join(' '))).toBe(text)
  })

  it('bricht lange Zeilen vor Spalte 78 um', () => {
    const kopf = kopfzeile('Subject', 'Wort '.repeat(30).trim())
    const zeilen = kopf.split('\r\n')
    expect(zeilen.length).toBeGreaterThan(1)
    for (const zeile of zeilen) expect(zeile.length).toBeLessThanOrEqual(78)
    for (const zeile of zeilen.slice(1)) expect(zeile.startsWith(' ')).toBe(true)
  })

  it('lässt keinen Zeilenumbruch in den Kopf', () => {
    const kopf = kopfzeile('Subject', 'Hallo\r\nBcc: fremd@example.org')
    expect(kopf).toBe('Subject: Hallo Bcc: fremd@example.org')
    expect(kopfzeile('Subject', 'Größe\nBcc: fremd@example.org')).not.toMatch(/\nBcc/)
  })

  it('kodiert, was wie ein kodiertes Wort aussieht', () => {
    const kopf = kopfzeile('Subject', '=?UTF-8?B?QQ==?=')
    expect(woerterLesen(kopf)).toBe('=?UTF-8?B?QQ==?=')
    expect(kopf).not.toBe('Subject: =?UTF-8?B?QQ==?=')
  })
})

describe('Adresszeilen', () => {
  it('setzt den Namen in Anführungszeichen', () => {
    expect(adresszeile('To', 'Petra Wagner', 'petra@example.org')).toBe('To: "Petra Wagner" <petra@example.org>')
  })

  it('entschärft Anführungszeichen und Rückstriche im Namen', () => {
    expect(adresszeile('To', 'Maler "Kett" \\ Söhne'.replace('ö', 'oe'), 'a@example.org')).toBe('To: "Maler \\"Kett\\" \\\\ Soehne" <a@example.org>')
  })

  it('kodiert Namen mit Umlauten', () => {
    const kopf = adresszeile('From', 'Malermeister Müller', 'versand@polier.test')
    expect(woerterLesen(kopf)).toBe('Malermeister Müller')
    expect(kopf.endsWith('<versand@polier.test>')).toBe(true)
  })

  it('kommt ohne Namen aus', () => {
    expect(adresszeile('To', null, 'a@example.org')).toBe('To: <a@example.org>')
    expect(adresszeile('To', '  ', 'a@example.org')).toBe('To: <a@example.org>')
  })

  it('lässt über den Namen keine zweite Adresse in den Kopf', () => {
    const kopf = adresszeile('To', 'Petra" <fremd@example.org>, "x\r\nBcc: y@example.org', 'petra@example.org')
    expect(kopf.split('\r\n')).toHaveLength(1)
    expect(kopf).toBe('To: "Petra\\" <fremd@example.org>, \\"x Bcc: y@example.org" <petra@example.org>')
  })
})

describe('Adressen', () => {
  it('lässt gewöhnliche Adressen durch', () => {
    expect(adresseAscii(' petra.wagner+bau@example.org ')).toBe('petra.wagner+bau@example.org')
  })

  it('macht aus Umlauten in der Domain Punycode', () => {
    const ascii = adresseAscii('info@maler-müller.de')
    expect(ascii).toBe('info@xn--maler-mller-zhb.de')
    expect(domainToUnicode(ascii!.split('@')[1])).toBe('maler-müller.de')
  })

  it.each([
    ['', 'leer'],
    ['petra', 'ohne @'],
    ['@example.org', 'ohne Namen'],
    ['pétra@example.org', 'Umlaut vor dem @'],
    ['petra@example', 'ohne Endung'],
    ['petra@example.org/pfad', 'mit Pfad'],
    ['petra@example.org?x=1', 'mit Anhang'],
    ['petra@example.org:25', 'mit Port'],
    ['petra@127.0.0.1', 'Rechneradresse'],
    ['petra@[127.0.0.1]', 'Rechneradresse in Klammern'],
    ['petra@exa mple.org', 'mit Leerzeichen'],
    ['petra@example.org\r\nRCPT TO:<x@example.org>', 'mit Zeilenumbruch'],
    ['a@b@example.org', 'zwei @'],
    ['petra@exam%70le.org', 'mit Prozentzeichen'],
  ])('weist %j ab (%s)', (adresse) => {
    expect(adresseAscii(adresse)).toBeNull()
  })
})

describe('Text', () => {
  it('kodiert Umlaute und liest sich zurück', () => {
    const text = 'Sehr geehrte Frau Wagner,\n\nIhr Angebot über 1.234,56 € liegt bei. Größe = 12 m².\n\nFreundliche Grüße'
    const kodiert = quotedPrintable(text)
    expect(kodiert).not.toMatch(/[^\x00-\x7f]/)
    expect(qpLesen(kodiert)).toBe(text.replace(/\n/g, '\r\n'))
  })

  it('hält jede Zeile bei höchstens 76 Zeichen und trennt keine Kodierung', () => {
    const text = 'Grüße aus der Größenordnung von Fußbodenbelägen und Türzargen. '.repeat(12)
    const kodiert = quotedPrintable(text)
    for (const zeile of kodiert.split('\r\n')) {
      expect(zeile.length).toBeLessThanOrEqual(76)
      // Ein weicher Umbruch steht nie mitten in einer Kodierung.
      expect(zeile).not.toMatch(/=[0-9A-F]?=$/)
    }
    expect(qpLesen(kodiert)).toBe(text)
  })

  it('schützt Leerzeichen am Zeilenende', () => {
    expect(quotedPrintable('Hallo \nWelt\t')).toBe('Hallo=20\r\nWelt=09')
  })

  it('vereinheitlicht Zeilenenden', () => {
    expect(quotedPrintable('a\rb\nc\r\nd')).toBe('a\r\nb\r\nc\r\nd')
  })
})

describe('Nachricht', () => {
  const mail = mailBauen({
    von: 'versand@polier.test',
    vonName: 'Malermeister Kett',
    an: 'petra@example.org',
    anName: 'Petra Wagner',
    antwortAn: 'buero@malermeister-kett.test',
    betreff: 'Ihr Angebot AN-2026-0012',
    text: 'Guten Tag Frau Wagner,\n\nhier ist Ihr Angebot.\n\n.\nMit Punkt.\n\n',
    datum: new Date('2026-12-17T10:00:00Z'),
    kennung: '6f1c2b6e-0000-4000-8000-000000000001.1',
  })

  it('hat die Kopfzeilen, die ein Mailprogramm braucht', () => {
    const [kopf] = mail.split('\r\n\r\n')
    expect(kopf.split('\r\n')).toEqual([
      'Date: Thu, 17 Dec 2026 10:00:00 +0000',
      'From: "Malermeister Kett" <versand@polier.test>',
      'To: "Petra Wagner" <petra@example.org>',
      'Reply-To: "Malermeister Kett" <buero@malermeister-kett.test>',
      'Subject: Ihr Angebot AN-2026-0012',
      'Message-ID: <6f1c2b6e-0000-4000-8000-000000000001.1@polier.test>',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
    ])
  })

  it('trennt Kopf und Text durch eine Leerzeile und endet mit einem Zeilenende', () => {
    const text = mail.slice(mail.indexOf('\r\n\r\n') + 4)
    expect(text).toBe('Guten Tag Frau Wagner,\r\n\r\nhier ist Ihr Angebot.\r\n\r\n.\r\nMit Punkt.\r\n')
    expect(mail).not.toMatch(/[^\r]\n/)
  })
})
