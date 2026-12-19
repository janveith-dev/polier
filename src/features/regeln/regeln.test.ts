import { describe, expect, it } from 'vitest'
import { betreffUndText, PLATZHALTER, platzhalterFuellen } from '#/features/nachrichten/nachricht'
import { REGEL_ARTEN, REGELN, istRegelArt, regelStand, regelVorlage, tageLesen, tageZwischen, vorschlagGrund, type RegelArt } from './regeln'

const werte = {
  anrede: 'Sehr geehrte Frau Wagner',
  nummer: 'RE-2026-0007',
  titel: 'Flur streichen',
  betrag: '119,00 €',
  datum: '03.12.2026',
  link: 'https://polier.example/portal/abc',
  ich: 'Bea Brandt',
  betrieb: 'Malermeister Kett',
}

describe('REGELN', () => {
  it('beschreibt jede Regel, die die Datenbank kennt', () => {
    expect([...REGEL_ARTEN].sort()).toEqual(Object.keys(REGELN).sort())
    expect(istRegelArt('zahlung_erinnern')).toBe(true)
    expect(istRegelArt('werbung')).toBe(false)
    expect(istRegelArt('toString')).toBe(false)
  })
})

describe('regelVorlage', () => {
  it('bereitet die Zahlungserinnerung mit Betreff, Betrag und Link vor', () => {
    const vorlage = regelVorlage('zahlung_erinnern', { nummer: true, datum: true, link: true })!
    const teile = betreffUndText(vorlage)
    expect(teile.betreff).toBe('Zahlungserinnerung zur Rechnung {nummer}')
    const { text, offen } = platzhalterFuellen(teile.text, werte)
    expect(offen).toEqual([])
    expect(text).toBe(
      'Sehr geehrte Frau Wagner,\n\nunsere Rechnung RE-2026-0007 war am 03.12.2026 fällig, offen sind noch 119,00 €. Sicher ist das nur untergegangen.\n\nBitte überweisen Sie den Betrag in den nächsten Tagen. Haben Sie inzwischen gezahlt, hat sich diese Nachricht erledigt.\n\nDie Rechnung finden Sie hier:\nhttps://polier.example/portal/abc\n\nFreundliche Grüße\nBea Brandt\nMalermeister Kett',
    )
  })

  it('lässt weg, wozu es keinen Wert gibt, statt eine Lücke zu hinterlassen', () => {
    for (const art of REGEL_ARTEN) {
      const vorlage = regelVorlage(art)
      if (!vorlage) continue
      const teile = betreffUndText(vorlage)
      const ohne = { anrede: werte.anrede, titel: werte.titel, betrag: werte.betrag, ich: werte.ich, betrieb: werte.betrieb }
      expect(platzhalterFuellen(teile.text, ohne).offen, art).toEqual([])
      expect(platzhalterFuellen(teile.betreff ?? '', ohne).offen, art).toEqual([])
    }
    expect(regelVorlage('zahlung_erinnern')).toContain('unsere Rechnung ist fällig, offen sind noch {betrag}.')
    expect(regelVorlage('angebot_nachfassen')).not.toContain('{link}')
  })

  it('nutzt nur Platzhalter, die es gibt, und siezt den Kunden', () => {
    for (const art of REGEL_ARTEN) {
      const vorlage = regelVorlage(art, { nummer: true, datum: true, link: true })
      if (!vorlage) continue
      for (const [, wort] of vorlage.matchAll(/\{([a-zäöüß_]+)\}/g)) expect(Object.keys(PLATZHALTER), `${art}: {${wort}}`).toContain(wort)
      expect(vorlage, art).toMatch(/^Betreff: .+\n\n\{anrede\},\n\n/)
      expect(vorlage, art).toMatch(/\b(Sie|Ihnen|Ihre)\b/)
      expect(vorlage, art).not.toMatch(/\b(du|dir|dein|deine)\b/i)
      expect(vorlage.endsWith('Freundliche Grüße\n{ich}\n{betrieb}'), art).toBe(true)
    }
  })

  it('hat für die Bewertung keine eigene Vorlage', () => {
    expect(regelVorlage('bewertung_anfragen')).toBeNull()
  })

  it('nennt beim Angebot Link und Gültigkeit, wenn es sie gibt', () => {
    const { text } = platzhalterFuellen(betreffUndText(regelVorlage('angebot_nachfassen', { nummer: true, datum: true, link: true })!).text, { ...werte, nummer: 'AN-2026-0003' })
    expect(text).toContain('unser Angebot AN-2026-0003 „Flur streichen“ geschickt')
    expect(text).toContain('\n\nSie finden das Angebot hier und können es dort auch gleich annehmen:\nhttps://polier.example/portal/abc\n\nDas Angebot gilt bis zum 03.12.2026.\n\n')
  })
})

describe('vorschlagGrund', () => {
  const heute = '2026-12-17'
  const faelle: [RegelArt, string, string][] = [
    ['zahlung_erinnern', '2026-12-12', 'fällig seit 5 Tagen'],
    ['zahlung_erinnern', '2026-12-16', 'fällig seit 1 Tag'],
    ['zahlung_erinnern', '2026-12-17', 'heute fällig'],
    ['angebot_nachfassen', '2026-12-09', 'versendet vor 8 Tagen'],
    ['angebot_nachfassen', '2026-12-16', 'versendet gestern'],
    ['anfrage_beantworten', '2026-12-17', 'eingegangen heute'],
    ['bewertung_anfragen', '2026-12-14', 'abgeschlossen vor 3 Tagen'],
    ['wartung_ankuendigen', '2026-12-27', 'fällig in 10 Tagen'],
    ['wartung_ankuendigen', '2026-12-18', 'fällig in 1 Tag'],
    ['wartung_ankuendigen', '2026-12-17', 'heute fällig'],
    ['wartung_ankuendigen', '2026-12-10', 'fällig seit 7 Tagen'],
  ]
  it.each(faelle)('%s am %s: %s', (art, stichtag, text) => {
    expect(vorschlagGrund(art, stichtag, heute)).toBe(text)
  })

  it('zählt Kalendertage, auch über die Zeitumstellung und den Jahreswechsel', () => {
    expect(tageZwischen('2026-03-28', '2026-03-30')).toBe(2)
    expect(tageZwischen('2026-12-30', '2027-01-02')).toBe(3)
    expect(tageZwischen('2026-12-17', '2026-12-10')).toBe(-7)
  })
})

describe('regelStand und tageLesen', () => {
  it('ist ohne Eintrag aus, mit dem Abstand der Vorgabe', () => {
    expect(regelStand('zahlung_erinnern', undefined)).toEqual({ modus: 'aus', tage: 3 })
    expect(regelStand('wartung_ankuendigen', undefined)).toEqual({ modus: 'aus', tage: 14 })
    expect(regelStand('zahlung_erinnern', { modus: 'vorschlag', tage: 10 })).toEqual({ modus: 'vorschlag', tage: 10 })
    expect(regelStand('zahlung_erinnern', { modus: 'unbekannt', tage: 10 })).toEqual({ modus: 'aus', tage: 10 })
  })

  it('kennt „automatisch“ nur dort, wo Polier von selbst schreiben kann', () => {
    expect(regelStand('wartung_ankuendigen', { modus: 'automatisch', tage: 14 })).toEqual({ modus: 'automatisch', tage: 14 })
    expect(regelStand('zahlung_erinnern', { modus: 'automatisch', tage: 3 })).toEqual({ modus: 'aus', tage: 3 })
    expect(REGEL_ARTEN.filter((art) => REGELN[art].automatisch)).toEqual(['wartung_ankuendigen'])
  })

  it('nimmt nur ganze Tage von 0 bis 365', () => {
    expect(tageLesen(' 7 ')).toBe(7)
    expect(tageLesen('0')).toBe(0)
    expect(tageLesen('365')).toBe(365)
    for (const falsch of ['', '366', '-1', '1,5', '1e2', 'drei', '0007']) expect(tageLesen(falsch), falsch).toBeNull()
  })
})
