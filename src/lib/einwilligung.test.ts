import { describe, expect, it } from 'vitest'
import { einwilligungLesen } from './einwilligung'

describe('einwilligungLesen', () => {
  const jetzt = new Date('2026-12-03T10:00:00Z')

  it('liest eine gültige Entscheidung', () => {
    expect(einwilligungLesen('{"messung":true,"am":"2026-11-01T08:00:00.000Z"}', jetzt)).toEqual({ messung: true, am: '2026-11-01T08:00:00.000Z' })
    expect(einwilligungLesen('{"messung":false,"am":"2026-11-01T08:00:00.000Z"}', jetzt)?.messung).toBe(false)
  })

  it('behandelt Unlesbares, Unvollständiges und Abgelaufenes als nicht entschieden', () => {
    expect(einwilligungLesen(null, jetzt)).toBeNull()
    expect(einwilligungLesen('kaputt', jetzt)).toBeNull()
    expect(einwilligungLesen('null', jetzt)).toBeNull()
    expect(einwilligungLesen('{"messung":"ja","am":"2026-11-01T08:00:00.000Z"}', jetzt)).toBeNull()
    expect(einwilligungLesen('{"messung":true}', jetzt)).toBeNull()
    expect(einwilligungLesen('{"messung":true,"am":"2025-11-01T08:00:00.000Z"}', jetzt)).toBeNull()
    expect(einwilligungLesen('{"messung":true,"am":"2027-01-01T08:00:00.000Z"}', jetzt)).toBeNull()
  })
})
