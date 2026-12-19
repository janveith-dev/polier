import { describe, expect, it } from 'vitest'
import { absageHinweis } from './absage'

const jetzt = new Date('2026-12-19T10:00:00Z')
const morgen = '2026-12-20T10:00:00Z'

describe('absageHinweis', () => {
  it('verspricht eine Absage nur, wenn Polier sie auch schickt', () => {
    expect(absageHinweis(true, { email: 'kundin@example.org', beginn: morgen }, jetzt)).toBe('Polier schickt dem Kunden eine Absage per E-Mail.')
  })

  it('bittet um einen Anruf, solange die E-Mails aus sind', () => {
    expect(absageHinweis(false, { email: 'kundin@example.org', beginn: morgen }, jetzt)).toMatch(/sag ihm bitte selbst Bescheid/)
  })

  it('bittet um einen Anruf, wenn keine Adresse da ist', () => {
    expect(absageHinweis(true, { email: null, beginn: morgen }, jetzt)).toMatch(/keine E-Mail-Adresse/)
    expect(absageHinweis(true, { email: '  ', beginn: morgen }, jetzt)).toMatch(/keine E-Mail-Adresse/)
    expect(absageHinweis(true, null, jetzt)).toMatch(/keine E-Mail-Adresse/)
  })

  it('verspricht nichts mehr, wenn der Termin schon begonnen hat', () => {
    expect(absageHinweis(true, { email: 'kundin@example.org', beginn: '2026-12-19T09:00:00Z' }, jetzt)).toMatch(/schon begonnen/)
    expect(absageHinweis(true, { email: 'kundin@example.org', beginn: jetzt.toISOString() }, jetzt)).toMatch(/schon begonnen/)
  })
})
