// Baut aus einer vorgemerkten Mail den Text, den der Mailserver bekommt.
// Reines TypeScript ohne Eigenheiten der Laufzeit, damit es sich mit Vitest
// prüfen lässt. Kein Paket von außen: Die Serverfunktion soll ohne Netz
// starten und nichts mitbringen, was niemand gelesen hat.

const kodierer = new TextEncoder()

const STEUERZEICHEN = /[\u0000-\u001f\u007f]+/g

/** Druckbares ASCII ohne die Zeichenfolge, mit der ein kodiertes Wort beginnt. */
const gehtOhneKodierung = (text: string) => /^[\x20-\x7e]*$/.test(text) && !text.includes('=?')

const eineZeile = (text: string) => text.replace(STEUERZEICHEN, ' ').replace(/\s+/g, ' ').trim()

function base64(bytes: Uint8Array): string {
  let binaer = ''
  for (const b of bytes) binaer += String.fromCharCode(b)
  return btoa(binaer)
}

/**
 * RFC 2047: Text mit Umlauten als kodierte Wörter. Jedes Wort bleibt unter
 * 75 Zeichen, ein Zeichen wird nie auf zwei Wörter verteilt.
 */
export function kodierteWoerter(text: string): string[] {
  const woerter: string[] = []
  let teil: number[] = []
  const abschliessen = () => {
    if (teil.length > 0) woerter.push(`=?UTF-8?B?${base64(Uint8Array.from(teil))}?=`)
    teil = []
  }
  for (const zeichen of text) {
    const bytes = kodierer.encode(zeichen)
    if (teil.length + bytes.length > 45) abschliessen()
    teil.push(...bytes)
  }
  abschliessen()
  return woerter
}

/** Setzt die Teile einer Kopfzeile hintereinander und bricht vor Spalte 78 um. */
function falten(name: string, teile: string[]): string {
  const zeilen: string[] = []
  let zeile = `${name}:`
  for (const teil of teile) {
    if (zeile.length + 1 + teil.length > 78 && zeile !== `${name}:`) {
      zeilen.push(zeile)
      zeile = ` ${teil}`
    } else {
      zeile += ` ${teil}`
    }
  }
  zeilen.push(zeile)
  return zeilen.join('\r\n')
}

/** Kopfzeile mit freiem Text, etwa der Betreff. Zeilenumbrüche im Wert haben keine Wirkung. */
export function kopfzeile(name: string, wert: string): string {
  const sauber = eineZeile(wert)
  return falten(name, gehtOhneKodierung(sauber) ? sauber.split(' ') : kodierteWoerter(sauber))
}

/** Kopfzeile mit Name und Adresse: From, To, Reply-To. Die Adresse muss schon ASCII sein. */
export function adresszeile(feld: string, name: string | null | undefined, adresse: string): string {
  const sauber = eineZeile(name ?? '')
  if (sauber === '') return falten(feld, [`<${adresse}>`])
  if (gehtOhneKodierung(sauber)) return falten(feld, [`"${sauber.replace(/(["\\])/g, '\\$1')}"`, `<${adresse}>`])
  return falten(feld, [...kodierteWoerter(sauber), `<${adresse}>`])
}

/**
 * Die Form einer Adresse, die ein Mailserver versteht: Umlaute in der Domain
 * werden zu Punycode. Liefert null, wenn daraus keine versendbare Adresse wird.
 */
export function adresseAscii(adresse: string | null | undefined): string | null {
  const roh = (adresse ?? '').trim()
  const at = roh.lastIndexOf('@')
  if (at < 1) return null
  const lokal = roh.slice(0, at)
  const domainRoh = roh.slice(at + 1)
  if (lokal.length > 64 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(lokal)) return null
  if (domainRoh === '' || /[\s/?#:@%\\[\]<>,;"()]/.test(domainRoh)) return null
  let domain: string
  try {
    domain = new URL(`http://${domainRoh}`).hostname
  } catch {
    return null
  }
  if (domain.length > 253 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || /\.[0-9]+$/.test(domain)) return null
  return `${lokal}@${domain}`
}

function zeileKodieren(zeile: string): string {
  const bytes = kodierer.encode(zeile)
  const stuecke: string[] = []
  bytes.forEach((b, i) => {
    const amEnde = i === bytes.length - 1
    const leer = b === 32 || b === 9
    if (b === 61 || (b < 32 && b !== 9) || b > 126 || (leer && amEnde)) stuecke.push(`=${b.toString(16).toUpperCase().padStart(2, '0')}`)
    else stuecke.push(String.fromCharCode(b))
  })
  const zeilen: string[] = []
  let aktuell = ''
  for (const stueck of stuecke) {
    if (aktuell.length + stueck.length > 75) {
      zeilen.push(`${aktuell}=`)
      aktuell = ''
    }
    aktuell += stueck
  }
  zeilen.push(aktuell)
  return zeilen.join('\r\n')
}

/** RFC 2045: Text als quoted-printable, Zeilen höchstens 76 Zeichen, Zeilenenden als CRLF. */
export function quotedPrintable(text: string): string {
  return text.split(/\r\n|\r|\n/).map(zeileKodieren).join('\r\n')
}

export interface MailTeile {
  /** Adresse, von der Polier verschickt. */
  von: string
  /** Name des Betriebs: Er steht beim Empfänger als Absender. */
  vonName: string
  an: string
  anName?: string | null
  /** Adresse des Betriebs. Dorthin gehen die Antworten. */
  antwortAn: string
  betreff: string
  text: string
  datum: Date
  /** Eindeutig je Versandversuch, wird zur Message-ID. */
  kennung: string
  /** Eine Datei, die mitgeht. Polier hängt nur die E-Rechnung an. */
  anhang?: MailAnhang | null
}

export interface MailAnhang {
  name: string
  /** Etwa application/xml. Was nicht nach einem Medientyp aussieht, geht als unbestimmte Datei raus. */
  typ: string
  /** Der Inhalt als Text. Er wird als UTF-8 übertragen. */
  inhalt: string
}

/** RFC 2045: Base64 in Zeilen zu 76 Zeichen. */
export function base64Zeilen(text: string): string {
  return (base64(kodierer.encode(text)).match(/.{1,76}/g) ?? []).join('\r\n')
}

/** Der Dateiname, wie er im Kopf des Anhangs steht: nur Zeichen, die dort keine Kodierung brauchen. */
export function anhangName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) || 'anhang'
}

function anhangTeil(a: MailAnhang): string {
  const name = anhangName(a.name)
  const typ = /^[a-z]+\/[a-z0-9.+-]+$/.test(a.typ) ? a.typ : 'application/octet-stream'
  return [`Content-Type: ${typ}; charset=utf-8;`, ` name="${name}"`, 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment;', ` filename="${name}"`, '', base64Zeilen(a.inhalt)].join('\r\n')
}

/** Die fertige Nachricht mit Kopf und Text. Alle Adressen müssen schon ASCII sein. */
export function mailBauen(m: MailTeile): string {
  const domain = m.von.slice(m.von.lastIndexOf('@') + 1)
  const kopf = [
    `Date: ${m.datum.toUTCString().replace('GMT', '+0000')}`,
    adresszeile('From', m.vonName, m.von),
    adresszeile('To', m.anName, m.an),
    adresszeile('Reply-To', m.vonName, m.antwortAn),
    kopfzeile('Subject', m.betreff),
    `Message-ID: <${m.kennung.replace(/[^A-Za-z0-9.-]/g, '')}@${domain}>`,
    'MIME-Version: 1.0',
  ]
  const textKopf = ['Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable']
  const text = quotedPrintable(m.text.replace(/\s+$/, ''))
  if (!m.anhang) return `${[...kopf, ...textKopf].join('\r\n')}\r\n\r\n${text}\r\n`

  // Mit Anhang besteht die Mail aus zwei Teilen. Die Trennzeile darf im Text nicht vorkommen.
  let grenze = `polier-${m.kennung.replace(/[^A-Za-z0-9.-]/g, '').slice(0, 50)}`
  while (text.includes(`--${grenze}`)) grenze += 'x'
  return [
    ...kopf,
    'Content-Type: multipart/mixed;',
    ` boundary="${grenze}"`,
    '',
    `--${grenze}`,
    ...textKopf,
    '',
    text,
    `--${grenze}`,
    anhangTeil(m.anhang),
    `--${grenze}--`,
    '',
  ].join('\r\n')
}
