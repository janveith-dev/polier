import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DESIGN_FARBWERTE, MITARBEITER_FARBEN, textfarbeAuf } from './design-farbwerte'

// styles.css und design-farbwerte.ts tragen dieselben Farben. Dieser Test
// hält sie zusammen, damit niemand nur eine der beiden Stellen ändert.

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')

function token(name: string): string | undefined {
  return css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1]?.toUpperCase()
}

const ZUORDNUNG: Record<keyof typeof DESIGN_FARBWERTE, string | null> = {
  graphit: 'graphit',
  graphit2: 'graphit-2',
  graphit3: 'graphit-3',
  beton: 'beton',
  weiss: null,
  signal: 'signal',
  signalHover: 'signal-hover',
  signalTint: 'signal-tint',
  mass: 'mass',
  grau: 'grau',
  grauHell: 'grau-hell',
  linie: 'linie',
  linieStark: 'linie-stark',
  erfolg: 'erfolg',
  erfolgTint: 'erfolg-tint',
  stahl: 'stahl',
  stahlTint: 'stahl-tint',
  hinweis: 'hinweis',
  hinweisTint: 'hinweis-tint',
  fehler: 'fehler',
  fehlerTint: 'fehler-tint',
  violett: 'violett',
  diagramm: 'diagramm',
}

describe('Design-Tokens', () => {
  it('stimmen in styles.css und design-farbwerte.ts überein', () => {
    for (const [name, cssName] of Object.entries(ZUORDNUNG)) {
      if (cssName === null) continue
      expect(token(cssName), `--color-${cssName}`).toBe(DESIGN_FARBWERTE[name as keyof typeof DESIGN_FARBWERTE].toUpperCase())
    }
  })

  it('führen acht Mitarbeiterfarben in fester Reihenfolge', () => {
    expect(MITARBEITER_FARBEN).toEqual(['#2C4A63', '#E4530B', '#F2B705', '#2E7D4F', '#B3362B', '#5F656D', '#1B1D21', '#7A5CA8'])
  })

  it('wählen lesbare Schrift auf jeder Mitarbeiterfarbe', () => {
    expect(textfarbeAuf(DESIGN_FARBWERTE.mass)).toBe(DESIGN_FARBWERTE.graphit)
    expect(textfarbeAuf(DESIGN_FARBWERTE.stahl)).toBe(DESIGN_FARBWERTE.weiss)
    expect(textfarbeAuf(DESIGN_FARBWERTE.graphit)).toBe(DESIGN_FARBWERTE.weiss)
  })
})
