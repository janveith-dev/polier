import type { Gewerk } from '#/lib/kontext'
import type { Enums } from '#/lib/supabase'

// Starter-Katalog je Gewerk: ein Dutzend typische Positionen, damit das erste
// Angebot nicht bei null anfängt. Preise netto in Cent, als Ausgangswert
// gedacht. Jeder Betrieb passt sie an seine Kalkulation an.

export interface KatalogVorlage {
  nummer: string
  kurztext: string
  langtext?: string
  einheit: string
  leistungsart: Enums['leistungsart']
  preis_cents: number
  ek_cents?: number
  kategorie: string
}

export const KATALOG_VORLAGEN: Record<Gewerk, KatalogVorlage[]> = {
  maler: [
    { nummer: 'M-100', kurztext: 'Abdecken und Abkleben', langtext: 'Böden, Fenster, Türen und Einbauten mit Folie und Malervlies schützen, Kanten abkleben.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 220, kategorie: 'Vorarbeiten' },
    { nummer: 'M-110', kurztext: 'Untergrund spachteln und schleifen', langtext: 'Risse und Löcher schließen, Flächen beispachteln und schleifen, staubfrei übergeben.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 950, kategorie: 'Vorarbeiten' },
    { nummer: 'M-120', kurztext: 'Tiefgrund auftragen', einheit: 'm²', leistungsart: 'lohn', preis_cents: 240, kategorie: 'Vorarbeiten' },
    { nummer: 'M-130', kurztext: 'Alte Tapeten entfernen', langtext: 'Tapeten einweichen, restlos entfernen, Untergrund nachwaschen.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 690, kategorie: 'Vorarbeiten' },
    { nummer: 'M-200', kurztext: 'Wände streichen, zweifach', langtext: 'Deckender Anstrich mit Dispersionsfarbe, weiß, Nassabriebklasse 2, in zwei Arbeitsgängen.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 980, kategorie: 'Anstrich' },
    { nummer: 'M-210', kurztext: 'Decke streichen, zweifach', langtext: 'Deckender Anstrich mit Dispersionsfarbe, weiß, in zwei Arbeitsgängen.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 1150, kategorie: 'Anstrich' },
    { nummer: 'M-220', kurztext: 'Raufaser tapezieren und streichen', einheit: 'm²', leistungsart: 'lohn', preis_cents: 1450, kategorie: 'Tapezieren' },
    { nummer: 'M-300', kurztext: 'Tür lackieren, beidseitig mit Zarge', langtext: 'Anschleifen, grundieren, zweifach lackieren, seidenmatt weiß.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 13500, kategorie: 'Lackieren' },
    { nummer: 'M-310', kurztext: 'Heizkörper lackieren', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 6800, kategorie: 'Lackieren' },
    { nummer: 'M-400', kurztext: 'Fassade streichen, zweifach', langtext: 'Reinigen, grundieren, zweifacher Anstrich mit Silikonharzfarbe. Gerüst nach Aufwand.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 1850, kategorie: 'Fassade' },
    { nummer: 'M-800', kurztext: 'Dispersionsfarbe weiß, 12,5 l', einheit: 'Eimer', leistungsart: 'material', preis_cents: 8990, ek_cents: 5400, kategorie: 'Material' },
    { nummer: 'M-900', kurztext: 'Stundenlohn Geselle', einheit: 'Std', leistungsart: 'lohn', preis_cents: 5800, kategorie: 'Regie' },
    { nummer: 'M-910', kurztext: 'Anfahrt pauschal', einheit: 'psch', leistungsart: 'sonstiges', preis_cents: 3500, kategorie: 'Regie' },
  ],
  shk: [
    { nummer: 'S-100', kurztext: 'Wartung Gas-Brennwertgerät', langtext: 'Reinigung Brenner und Wärmetauscher, Prüfung Sicherheitseinrichtungen, Abgasmessung, Wartungsprotokoll.', einheit: 'psch', leistungsart: 'lohn', preis_cents: 18900, kategorie: 'Wartung' },
    { nummer: 'S-110', kurztext: 'Legionellenprüfung, Probenahme', langtext: 'Probenahme nach Trinkwasserverordnung je Entnahmestelle, Laboruntersuchung nach Aufwand.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 8500, kategorie: 'Wartung' },
    { nummer: 'S-120', kurztext: 'Hydraulischer Abgleich je Heizkörper', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 4500, kategorie: 'Heizung' },
    { nummer: 'S-200', kurztext: 'Heizkörper tauschen, Typ 22, 600 × 1000', langtext: 'Alten Heizkörper demontieren und entsorgen, neuen Ventilheizkörper montieren, anschließen, entlüften.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 42000, ek_cents: 18000, kategorie: 'Heizung' },
    { nummer: 'S-210', kurztext: 'Thermostatventil tauschen', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 6800, ek_cents: 2200, kategorie: 'Heizung' },
    { nummer: 'S-300', kurztext: 'Wand-WC mit Vorwandelement montieren', langtext: 'Vorwandelement setzen, WC und Drückerplatte montieren, anschließen, Dichtheit prüfen.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 39000, kategorie: 'Sanitär' },
    { nummer: 'S-310', kurztext: 'Waschtisch mit Armatur montieren', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 28000, kategorie: 'Sanitär' },
    { nummer: 'S-320', kurztext: 'Spülkasten instand setzen', langtext: 'Füll- und Ablaufgarnitur tauschen, Funktion prüfen.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 9500, ek_cents: 2800, kategorie: 'Sanitär' },
    { nummer: 'S-400', kurztext: 'Kupferrohr 15 mm verlegen', langtext: 'Rohr mit Pressfittings verlegen, befestigen, Druckprobe.', einheit: 'm', leistungsart: 'lohn', preis_cents: 2850, kategorie: 'Installation' },
    { nummer: 'S-410', kurztext: 'Rohrdämmung nach GEG anbringen', einheit: 'm', leistungsart: 'lohn', preis_cents: 980, kategorie: 'Installation' },
    { nummer: 'S-900', kurztext: 'Stundenlohn Monteur', einheit: 'Std', leistungsart: 'lohn', preis_cents: 6800, kategorie: 'Regie' },
    { nummer: 'S-910', kurztext: 'Anfahrt pauschal', einheit: 'psch', leistungsart: 'sonstiges', preis_cents: 3900, kategorie: 'Regie' },
  ],
  elektro: [
    { nummer: 'E-100', kurztext: 'Steckdose setzen, unter Putz', langtext: 'Gerätedose setzen, Steckdose anschließen und abdecken, Standardprogramm reinweiß.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 4800, kategorie: 'Installation' },
    { nummer: 'E-110', kurztext: 'Lichtschalter setzen, unter Putz', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 4400, kategorie: 'Installation' },
    { nummer: 'E-120', kurztext: 'Leitung NYM-J 3 × 1,5 verlegen', einheit: 'm', leistungsart: 'lohn', preis_cents: 680, kategorie: 'Installation' },
    { nummer: 'E-130', kurztext: 'Schlitz stemmen und schließen', einheit: 'm', leistungsart: 'lohn', preis_cents: 1450, kategorie: 'Installation' },
    { nummer: 'E-140', kurztext: 'Leuchte montieren und anschließen', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 3900, kategorie: 'Installation' },
    { nummer: 'E-200', kurztext: 'Unterverteilung dreireihig setzen und verdrahten', langtext: 'Verteiler setzen, bestücken, verdrahten, beschriften, Messprotokoll.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 78000, ek_cents: 31000, kategorie: 'Verteilung' },
    { nummer: 'E-210', kurztext: 'FI/LS-Schalter nachrüsten', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 14500, ek_cents: 4800, kategorie: 'Verteilung' },
    { nummer: 'E-300', kurztext: 'E-Check Wohnung', langtext: 'Sichtprüfung, Messung und Erprobung der Anlage nach DIN VDE 0105-100, Prüfprotokoll.', einheit: 'psch', leistungsart: 'lohn', preis_cents: 18900, kategorie: 'Prüfung' },
    { nummer: 'E-310', kurztext: 'Prüfung ortsveränderliches Gerät nach DGUV V3', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 650, kategorie: 'Prüfung' },
    { nummer: 'E-400', kurztext: 'Wallbox 11 kW montieren und anschließen', langtext: 'Montage, Anschluss an vorbereitete Zuleitung, Inbetriebnahme, Anmeldung beim Netzbetreiber.', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 69000, kategorie: 'E-Mobilität' },
    { nummer: 'E-900', kurztext: 'Stundenlohn Elektriker', einheit: 'Std', leistungsart: 'lohn', preis_cents: 6600, kategorie: 'Regie' },
    { nummer: 'E-910', kurztext: 'Anfahrt pauschal', einheit: 'psch', leistungsart: 'sonstiges', preis_cents: 3500, kategorie: 'Regie' },
  ],
  trockenbau: [
    { nummer: 'T-100', kurztext: 'Ständerwand CW 75, einfach beplankt', langtext: 'Metallständerwand, beidseitig 12,5 mm Gipskarton, ohne Dämmung, ohne Spachtelung.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 5200, kategorie: 'Wände' },
    { nummer: 'T-110', kurztext: 'Ständerwand CW 75, doppelt beplankt', langtext: 'Metallständerwand, beidseitig 2 × 12,5 mm Gipskarton, ohne Dämmung, ohne Spachtelung.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 6800, kategorie: 'Wände' },
    { nummer: 'T-120', kurztext: 'Vorsatzschale freistehend', einheit: 'm²', leistungsart: 'lohn', preis_cents: 4600, kategorie: 'Wände' },
    { nummer: 'T-130', kurztext: 'Mineralwolle 60 mm einlegen', einheit: 'm²', leistungsart: 'lohn', preis_cents: 950, kategorie: 'Wände' },
    { nummer: 'T-200', kurztext: 'Decke abhängen, Gipskarton 12,5 mm', langtext: 'Unterkonstruktion aus CD-Profilen mit Direktabhängern, einlagig beplankt.', einheit: 'm²', leistungsart: 'lohn', preis_cents: 5800, kategorie: 'Decken' },
    { nummer: 'T-210', kurztext: 'Dachschräge beplanken mit Unterkonstruktion', einheit: 'm²', leistungsart: 'lohn', preis_cents: 6200, kategorie: 'Decken' },
    { nummer: 'T-300', kurztext: 'Spachteln Q2', einheit: 'm²', leistungsart: 'lohn', preis_cents: 850, kategorie: 'Spachteln' },
    { nummer: 'T-310', kurztext: 'Spachteln Q3', einheit: 'm²', leistungsart: 'lohn', preis_cents: 1350, kategorie: 'Spachteln' },
    { nummer: 'T-400', kurztext: 'Türöffnung herstellen mit UA-Profil', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 14500, kategorie: 'Einbauten' },
    { nummer: 'T-410', kurztext: 'Revisionsklappe 30 × 30 einbauen', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 6500, ek_cents: 2400, kategorie: 'Einbauten' },
    { nummer: 'T-900', kurztext: 'Stundenlohn Trockenbauer', einheit: 'Std', leistungsart: 'lohn', preis_cents: 5600, kategorie: 'Regie' },
    { nummer: 'T-910', kurztext: 'Anfahrt pauschal', einheit: 'psch', leistungsart: 'sonstiges', preis_cents: 3500, kategorie: 'Regie' },
  ],
}
