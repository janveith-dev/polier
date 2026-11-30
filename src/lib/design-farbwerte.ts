// Farbwerte der Marke Polier (BidCraft Brand Guide v1.0).
// Quelle der Wahrheit für alles, was Farben außerhalb von CSS braucht
// (Mitarbeiterfarben, Diagramme, Druck). src/styles.css trägt dieselben Werte
// als Tailwind-Tokens, design-farbwerte.test.ts hält beide synchron.
export const DESIGN_FARBWERTE = {
  graphit: '#1B1D21',
  graphit2: '#24272C',
  graphit3: '#2E3238',
  beton: '#F3F4F2',
  weiss: '#FFFFFF',
  signal: '#E4530B',
  signalHover: '#C4470A',
  signalTint: '#FBE9DF',
  mass: '#F2B705',
  grau: '#5F656D',
  grauHell: '#8A9098',
  linie: '#E3E5E1',
  linieStark: '#C6C9C4',
  erfolg: '#2E7D4F',
  erfolgTint: '#E1F0E7',
  stahl: '#2C4A63',
  stahlTint: '#E2EAF1',
  hinweis: '#B7791F',
  hinweisTint: '#FBF0D9',
  fehler: '#B3362B',
  fehlerTint: '#F8E3E1',
  violett: '#7A5CA8',
  // Stahl ist als Fläche in Diagrammen zu dunkel und zu grau. Diese hellere
  // Stufe desselben Farbtons besteht die Prüfung auf Helligkeit, Sättigung und Kontrast.
  diagramm: '#2E6EA8',
} as const

/** Feste Reihenfolge für die Plantafel. */
export const MITARBEITER_FARBEN = [
  DESIGN_FARBWERTE.stahl,
  DESIGN_FARBWERTE.signal,
  DESIGN_FARBWERTE.mass,
  DESIGN_FARBWERTE.erfolg,
  DESIGN_FARBWERTE.fehler,
  DESIGN_FARBWERTE.grau,
  DESIGN_FARBWERTE.graphit,
  DESIGN_FARBWERTE.violett,
] as const

/** Schwarz oder Weiß, je nachdem, was auf der Fläche besser lesbar ist. */
export function textfarbeAuf(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const helligkeit = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return helligkeit > 0.62 ? DESIGN_FARBWERTE.graphit : DESIGN_FARBWERTE.weiss
}
