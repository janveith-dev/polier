import { describe, expect, it } from 'vitest'
import {
  anredeKontakt,
  anredeZeile,
  betreffUndText,
  mailtoLink,
  passendeVorlagen,
  platzhalterFuellen,
  standardBetreff,
  standardText,
  startVorlage,
  verlaufText,
  whatsappLink,
  whatsappNummer,
} from './nachricht'

describe('platzhalterFuellen', () => {
  it('setzt bekannte Werte ein, egal wie sie geschrieben sind', () => {
    const { text, offen } = platzhalterFuellen('{anrede}, zum Angebot {Nummer} über {BETRAG}.', { anrede: 'Guten Tag', nummer: 'A-2026-0007', betrag: '1.234,00 €' })
    expect(text).toBe('Guten Tag, zum Angebot A-2026-0007 über 1.234,00 €.')
    expect(offen).toEqual([])
  })

  it('lässt Platzhalter ohne Wert stehen und meldet sie einmal', () => {
    const { text, offen } = platzhalterFuellen('{betrag} bis {datum}, also {betrag}.', { betrag: '  ', datum: null })
    expect(text).toBe('{betrag} bis {datum}, also {betrag}.')
    expect(offen).toEqual(['betrag', 'datum'])
  })

  it('rührt Unbekanntes nicht an', () => {
    const { text, offen } = platzhalterFuellen('Maße {breite} x {hoehe}, {constructor}, {ich}', { ich: 'Bea' })
    expect(text).toBe('Maße {breite} x {hoehe}, {constructor}, Bea')
    expect(offen).toEqual([])
  })

  it('setzt Werte wörtlich ein, auch mit Dollarzeichen und Klammern', () => {
    expect(platzhalterFuellen('{titel}', { titel: 'Bad $1 {nummer}' }).text).toBe('Bad $1 {nummer}')
  })
})

describe('anredeZeile', () => {
  it('siezt mit Anrede und Nachname', () => {
    expect(anredeZeile({ anrede: 'Herr', nachname: 'Krause' })).toBe('Sehr geehrter Herr Krause')
    expect(anredeZeile({ anrede: 'Frau', vorname: 'Ute', nachname: 'Wagner' })).toBe('Sehr geehrte Frau Wagner')
    expect(anredeZeile({ anrede: 'Familie', nachname: 'Hartmann' })).toBe('Sehr geehrte Familie Hartmann')
    expect(anredeZeile({ anrede: 'Eheleute', nachname: 'Seidel' })).toBe('Sehr geehrte Eheleute Seidel')
  })

  it('bleibt ohne Anrede neutral', () => {
    expect(anredeZeile({ vorname: 'Kim', nachname: 'Lang' })).toBe('Guten Tag Kim Lang')
    expect(anredeZeile({ anrede: 'Herr' })).toBe('Guten Tag')
    expect(anredeZeile({})).toBe('Guten Tag')
  })

  it('schreibt Firmen ohne Ansprechpartner förmlich an', () => {
    expect(anredeZeile({ firma: 'Wohnbau GmbH' })).toBe('Sehr geehrte Damen und Herren')
    expect(anredeZeile({ firma: 'Wohnbau GmbH', anrede: 'Frau', nachname: 'Öz' })).toBe('Sehr geehrte Frau Öz')
  })
})

describe('betreffUndText', () => {
  it('nimmt die erste Zeile als Betreff, wenn sie so beginnt', () => {
    expect(betreffUndText('Betreff: Ihr Angebot {nummer}\n\n{anrede},\nwie besprochen.')).toEqual({ betreff: 'Ihr Angebot {nummer}', text: '{anrede},\nwie besprochen.' })
    expect(betreffUndText('betreff:Kurz\r\nText')).toEqual({ betreff: 'Kurz', text: 'Text' })
  })

  it('lässt Vorlagen ohne Betreff, wie sie sind', () => {
    expect(betreffUndText('{anrede},\nBetreff: steht mittendrin')).toEqual({ betreff: null, text: '{anrede},\nBetreff: steht mittendrin' })
  })

  it('kommt mit einem leeren Betreff zurecht', () => {
    expect(betreffUndText('Betreff:\nText')).toEqual({ betreff: null, text: 'Text' })
  })
})

describe('mailtoLink', () => {
  it('kodiert Betreff und Text, Zeilenumbrüche nach Norm', () => {
    const link = mailtoLink(' ute@wagner.test ', 'Ihr Angebot A-1 & mehr', 'Guten Tag,\nzwei Zeilen?')
    expect(link).toBe('mailto:ute@wagner.test?subject=Ihr%20Angebot%20A-1%20%26%20mehr&body=Guten%20Tag%2C%0D%0Azwei%20Zeilen%3F')
  })

  it('gibt ohne brauchbare Adresse nichts zurück', () => {
    expect(mailtoLink(null, 'x', 'y')).toBeNull()
    expect(mailtoLink('', 'x', 'y')).toBeNull()
    expect(mailtoLink('ute wagner', 'x', 'y')).toBeNull()
    expect(mailtoLink('a@b.test, c@d.test', 'x', 'y')).toBeNull()
    expect(mailtoLink('a@b.test?bcc=x@y.test', 'x', 'y')).toBeNull()
  })

  it('lässt über die Adresse keine weiteren Empfänger einschleusen', () => {
    expect(mailtoLink('a?bcc=x@y.test', 'x', 'y')).toBe('mailto:a%3Fbcc%3Dx@y.test?subject=x&body=y')
    expect(mailtoLink('a&cc=x@y.test', 'x', 'y')).toBe('mailto:a%26cc%3Dx@y.test?subject=x&body=y')
  })
})

describe('whatsappNummer', () => {
  it('macht aus deutschen Schreibweisen die internationale Form', () => {
    expect(whatsappNummer('0151 2345678')).toBe('491512345678')
    expect(whatsappNummer('0151/234-56 78')).toBe('491512345678')
    expect(whatsappNummer('+49 151 2345678')).toBe('491512345678')
    expect(whatsappNummer('+49 (0) 151 2345678')).toBe('491512345678')
    expect(whatsappNummer('0049 151 2345678')).toBe('491512345678')
    expect(whatsappNummer('49 151 2345678')).toBe('491512345678')
  })

  it('lässt ausländische Nummern mit Vorwahl stehen', () => {
    expect(whatsappNummer('+43 660 1234567')).toBe('436601234567')
    expect(whatsappNummer('0041 79 123 45 67')).toBe('41791234567')
  })

  it('gibt bei Unbrauchbarem nichts zurück', () => {
    expect(whatsappNummer(null)).toBeNull()
    expect(whatsappNummer('')).toBeNull()
    expect(whatsappNummer('Zentrale')).toBeNull()
    expect(whatsappNummer('12345')).toBeNull()
    expect(whatsappNummer('151 2345678')).toBeNull()
    expect(whatsappNummer('+49 151 23456789012345')).toBeNull()
    expect(whatsappNummer('000151 2345678')).toBeNull()
  })
})

describe('whatsappLink', () => {
  it('hängt den Text kodiert an', () => {
    expect(whatsappLink('491512345678', 'Guten Tag,\nbis morgen & danke')).toBe('https://wa.me/491512345678?text=Guten%20Tag%2C%0Abis%20morgen%20%26%20danke')
  })
})

describe('passendeVorlagen', () => {
  const alle = [
    { id: 'a', art: 'nachricht', beleg: 'alle', sortierung: 1, titel: 'Allgemein' },
    { id: 'b', art: 'nachricht', beleg: 'rechnung', sortierung: 3, titel: 'Zahlungserinnerung' },
    { id: 'c', art: 'nachricht', beleg: 'angebot', sortierung: 2, titel: 'Nachfassen' },
    { id: 'd', art: 'vortext', beleg: 'angebot', sortierung: 0, titel: 'Einleitung' },
    { id: 'e', art: 'nachricht', beleg: 'wartung', sortierung: 4, titel: 'Wartung steht an' },
    { id: 'f', art: 'hinweis', beleg: 'alle', sortierung: 0, titel: 'Hinweis' },
  ]

  it('stellt die eigens angelegten vor die allgemeinen', () => {
    expect(passendeVorlagen(alle, 'angebot').map((v) => v.id)).toEqual(['c', 'a'])
    expect(passendeVorlagen(alle, 'rechnung').map((v) => v.id)).toEqual(['b', 'a'])
    expect(passendeVorlagen(alle, 'wartung').map((v) => v.id)).toEqual(['e', 'a'])
  })

  it('bietet ohne Anlass nur die allgemeinen an', () => {
    expect(passendeVorlagen(alle, null).map((v) => v.id)).toEqual(['a'])
  })
})

describe('standardBetreff', () => {
  it('richtet sich nach dem Anlass', () => {
    expect(standardBetreff('angebot', { nummer: 'A-2026-0007' })).toBe('Ihr Angebot A-2026-0007')
    expect(standardBetreff('rechnung', { nummer: 'R-2026-0012' })).toBe('Rechnung R-2026-0012')
    expect(standardBetreff('rechnung', {})).toBe('Ihre Rechnung')
    expect(standardBetreff('wartung', { titel: 'Heizungswartung' })).toBe('Wartung: Heizungswartung')
    expect(standardBetreff('anfrage', { titel: 'Zaun lackieren' })).toBe('Ihre Anfrage: Zaun lackieren')
    expect(standardBetreff('anfrage', {})).toBe('Ihre Anfrage')
    expect(standardBetreff(null, { betrieb: 'Malermeister Kett' })).toBe('Nachricht von Malermeister Kett')
    expect(standardBetreff(null, {})).toBe('Nachricht')
  })
})

describe('standardText', () => {
  const werte = { anrede: 'Sehr geehrte Frau Seidel', nummer: 'RE-2026-0001', betrag: '3.298,68 €', datum: '21.07.2026', ich: 'Kai Kett', betrieb: 'Malermeister Kett', link: 'https://polier.example/portal/abc' }

  it('lässt ohne Link Platz zum Schreiben', () => {
    expect(standardText('rechnung', { ...werte, link: null })).toBe('Sehr geehrte Frau Seidel,\n\n\n\nFreundliche Grüße\nKai Kett\nMalermeister Kett')
    expect(standardText(null, {})).toBe('Guten Tag,\n\n\n\nFreundliche Grüße')
  })

  it('stellt bei der Rechnung den Link in den Text', () => {
    expect(standardText('rechnung', werte)).toBe(
      'Sehr geehrte Frau Seidel,\n\nIhre Rechnung RE-2026-0001 über 3.298,68 € können Sie hier ansehen und ausdrucken:\n\nhttps://polier.example/portal/abc\n\nFreundliche Grüße\nKai Kett\nMalermeister Kett',
    )
  })

  it('bittet nur dann um Überweisung bis zum Fälligkeitstag, wenn die Frist noch läuft', () => {
    expect(standardText('rechnung', werte, true)).toContain('\n\nBitte überweisen Sie den Betrag bis zum 21.07.2026.\n\n')
    expect(standardText('rechnung', werte)).not.toContain('überweisen')
    expect(standardText('rechnung', { ...werte, datum: null }, true)).not.toContain('überweisen')
  })

  it('lässt den Link weg, wo es zum Anlass keinen fertigen Text gibt', () => {
    expect(standardText('wartung', werte)).not.toContain('polier.example')
    expect(standardText(null, werte)).not.toContain('polier.example')
  })

  it('schickt den Link zur Bewertung, zum Abschlussbericht und zur Projektseite mit', () => {
    const ohneDatum = { ...werte, datum: null }
    expect(standardText('bewertung', ohneDatum)).toBe(
      'Sehr geehrte Frau Seidel,\n\nvielen Dank für Ihren Auftrag. Wie zufrieden sind Sie mit unserer Arbeit? Ihre Rückmeldung dauert eine Minute:\n\nhttps://polier.example/portal/abc\n\nFreundliche Grüße\nKai Kett\nMalermeister Kett',
    )
    expect(standardText('bericht', ohneDatum)).toContain('\n\ndie Arbeiten sind abgeschlossen. Ihren Abschlussbericht finden Sie hier:\n\nhttps://polier.example/portal/abc\n\nFreundliche Grüße')
    expect(standardText('projekt', ohneDatum)).toContain('\n\nauf dieser Seite sehen Sie jederzeit, wie es bei Ihrem Projekt steht:\n\nhttps://polier.example/portal/abc\n\n')
  })

  it('nennt dazu, bis wann der Link gilt', () => {
    expect(standardText('bericht', werte)).toContain('polier.example/portal/abc\n\nDer Link gilt bis zum 21.07.2026.\n\nFreundliche Grüße')
    expect(standardText('bericht', { ...werte, datum: ' ' })).not.toContain('Der Link gilt')
  })

  it('bleibt ohne Link auch bei diesen Anlässen beim leeren Entwurf', () => {
    expect(standardText('bewertung', { ...werte, link: ' ' })).toBe('Sehr geehrte Frau Seidel,\n\n\n\nFreundliche Grüße\nKai Kett\nMalermeister Kett')
  })
})

describe('startVorlage', () => {
  const vorlagen = [{ id: 'a' }, { id: 'b' }]

  it('beginnt mit der ersten passenden Vorlage', () => {
    expect(startVorlage(vorlagen, 'rechnung', 'https://polier.example/portal/abc')).toBe('a')
    expect(startVorlage(vorlagen, null, null)).toBe('a')
    expect(startVorlage([], 'angebot', null)).toBe('')
  })

  it('beginnt ohne Vorlage, wenn es nur um einen Link geht', () => {
    expect(startVorlage(vorlagen, 'bewertung', 'https://polier.example/bewertung/abc')).toBe('')
    expect(startVorlage(vorlagen, 'bericht', 'https://polier.example/portal/abc')).toBe('')
    expect(startVorlage(vorlagen, 'projekt', 'https://polier.example/portal/abc')).toBe('')
    expect(startVorlage(vorlagen, 'projekt', ' ')).toBe('a')
  })

  it('zieht eine Vorlage vor, die ganz aufgeht', () => {
    expect(startVorlage(vorlagen, 'angebot', null, (v) => v.id === 'b')).toBe('b')
    expect(startVorlage(vorlagen, 'rechnung', 'https://polier.example/portal/abc', (v) => v.id === 'b')).toBe('b')
  })

  it('bleibt bei der ersten Vorlage, wenn keine ganz aufgeht und es keinen fertigen Text gibt', () => {
    expect(startVorlage(vorlagen, 'angebot', 'https://polier.example/portal/abc', () => false)).toBe('a')
    expect(startVorlage(vorlagen, 'rechnung', null, () => false)).toBe('a')
    expect(startVorlage([], 'rechnung', null, () => false)).toBe('')
  })

  it('nimmt zur Rechnung mit Link den fertigen Text, wenn jede Vorlage eine Lücke hätte', () => {
    expect(startVorlage(vorlagen, 'rechnung', 'https://polier.example/portal/abc', () => false)).toBe('')
  })
})

describe('standardBetreff für Links', () => {
  it('nennt den Anlass und, wo es hilft, den Titel', () => {
    expect(standardBetreff('bewertung', { titel: 'Praxis streichen' })).toBe('Wie zufrieden sind Sie mit unserer Arbeit?')
    expect(standardBetreff('bericht', { titel: 'Praxis streichen' })).toBe('Abschlussbericht: Praxis streichen')
    expect(standardBetreff('bericht', {})).toBe('Ihr Abschlussbericht')
    expect(standardBetreff('projekt', { titel: 'Praxis streichen' })).toBe('Ihr Projekt: Praxis streichen')
    expect(standardBetreff('projekt', {})).toBe('Ihre Projektseite')
  })
})

describe('verlaufText', () => {
  it('hält Empfänger, Betreff und Text fest', () => {
    expect(verlaufText('email', 'ute@wagner.test', 'Ihr Angebot', 'Guten Tag\n')).toBe('An ute@wagner.test · Ihr Angebot\n\nGuten Tag')
    expect(verlaufText('whatsapp', '+491512345678', 'egal', 'Guten Tag')).toBe('An +491512345678\n\nGuten Tag')
  })

  it('kürzt lange Texte', () => {
    const text = verlaufText('whatsapp', '+49151', '', 'x'.repeat(4000))
    expect(text.length).toBeLessThan(1600)
    expect(text.endsWith(' …')).toBe(true)
  })
})

describe('anredeKontakt', () => {
  it('wird förmlich, wenn Herr oder Frau vor dem Namen steht', () => {
    expect(anredeKontakt('Herr Albrecht')).toBe('Sehr geehrter Herr Albrecht')
    expect(anredeKontakt('herrn  Dr. Albrecht')).toBe('Sehr geehrter Herr Dr. Albrecht')
    expect(anredeKontakt('Frau Scholz')).toBe('Sehr geehrte Frau Scholz')
    expect(anredeKontakt('Familie Wagner')).toBe('Sehr geehrte Familie Wagner')
  })

  it('bleibt sonst neutral', () => {
    expect(anredeKontakt('Miriam Scholz')).toBe('Guten Tag Miriam Scholz')
    expect(anredeKontakt('Herrmann Bau')).toBe('Guten Tag Herrmann Bau')
    expect(anredeKontakt('  ')).toBe('Guten Tag')
    expect(anredeKontakt(null)).toBe('Guten Tag')
  })
})
