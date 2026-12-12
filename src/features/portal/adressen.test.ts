import { describe, expect, it } from 'vitest'
import { fotoAdresseErlaubt, googleAdresseErlaubt } from './adressen'

const BASIS = 'http://127.0.0.1:54321'

describe('fotoAdresseErlaubt', () => {
  it('nimmt signierte Adressen aus dem eigenen Ordner', () => {
    expect(fotoAdresseErlaubt(`${BASIS}/storage/v1/object/sign/dateien/abc/auftrag/1/a.jpg?token=x`, BASIS)).toBe(true)
    expect(fotoAdresseErlaubt(`${BASIS}/storage/v1/object/sign/dateien/abc/a.jpg`, `${BASIS}/`)).toBe(true)
  })
  it('lehnt fremde Hosts, andere Buckets und Trickadressen ab', () => {
    expect(fotoAdresseErlaubt('https://boese.example/storage/v1/object/sign/dateien/abc/a.jpg', BASIS)).toBe(false)
    expect(fotoAdresseErlaubt(`${BASIS}/storage/v1/object/sign/andere/abc/a.jpg`, BASIS)).toBe(false)
    expect(fotoAdresseErlaubt(`${BASIS}.boese.example/storage/v1/object/sign/dateien/a.jpg`, BASIS)).toBe(false)
    expect(fotoAdresseErlaubt(`${BASIS}@boese.example/storage/v1/object/sign/dateien/a.jpg`, BASIS)).toBe(false)
    expect(fotoAdresseErlaubt('javascript:alert(1)', BASIS)).toBe(false)
    expect(fotoAdresseErlaubt(null, BASIS)).toBe(false)
    expect(fotoAdresseErlaubt(`${BASIS}/storage/v1/object/sign/dateien/a.jpg`, undefined)).toBe(false)
  })
})

describe('googleAdresseErlaubt', () => {
  it('nimmt nur https', () => {
    expect(googleAdresseErlaubt('https://g.page/r/abc/review')).toBe(true)
    expect(googleAdresseErlaubt('http://g.page/r/abc')).toBe(false)
    expect(googleAdresseErlaubt('javascript:alert(1)')).toBe(false)
    expect(googleAdresseErlaubt('https://')).toBe(false)
    expect(googleAdresseErlaubt('https://a.de/mit leerzeichen')).toBe(false)
    expect(googleAdresseErlaubt(undefined)).toBe(false)
    expect(googleAdresseErlaubt('')).toBe(false)
  })
})
