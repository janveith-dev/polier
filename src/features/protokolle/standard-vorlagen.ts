// Mitgelieferte Vorlagen. Sie sind Arbeitshilfen: Felder, die ein Betrieb auf
// der Baustelle wirklich einträgt, ohne Sollwerte und ohne Normversprechen.
// Übernimmt ein Betrieb sie, werden daraus eigene Vorlagen, die er anpasst.

import type { Gewerk } from '#/lib/kontext'
import type { ProtokollFeld } from './typen'

export interface StandardVorlage {
  bezeichnung: string
  beschreibung: string
  /** null: passt zu jedem Gewerk */
  gewerk: Gewerk | null
  mit_maengelliste: boolean
  felder: ProtokollFeld[]
}

const ABNAHME: StandardVorlage = {
  bezeichnung: 'Abnahmeprotokoll',
  beschreibung: 'Abnahme der fertigen Leistung mit dem Auftraggeber. Mängel kommen in die Mängelliste.',
  gewerk: null,
  mit_maengelliste: true,
  felder: [
    { schluessel: 'leistung', label: 'Abgenommene Leistung', typ: 'text', pflicht: true, abschnitt: 'Leistung' },
    { schluessel: 'leistung_vollstaendig', label: 'Leistung vollständig erbracht', typ: 'ja_nein', pflicht: true, abschnitt: 'Leistung' },
    { schluessel: 'restarbeiten', label: 'Restarbeiten', typ: 'notiz', abschnitt: 'Leistung' },
    { schluessel: 'vorbehalte', label: 'Vorbehalte des Auftraggebers', typ: 'notiz', abschnitt: 'Abnahme' },
    { schluessel: 'unterlagen_uebergeben', label: 'Unterlagen übergeben', typ: 'ja_nein', abschnitt: 'Abnahme' },
    { schluessel: 'unterlagen', label: 'Übergebene Unterlagen und Schlüssel', typ: 'notiz', abschnitt: 'Abnahme' },
    { schluessel: 'abnahme_erklaert', label: 'Abnahme erklärt', typ: 'ja_nein', pflicht: true, abschnitt: 'Abnahme' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Abnahme' },
  ],
}

const UEBERGABE: StandardVorlage = {
  bezeichnung: 'Baustellenübergabe / Zustand vor Beginn',
  beschreibung: 'Zustand der Räume vor Arbeitsbeginn festhalten: Vorschäden, Zugang, Absprachen. Fotos dazu.',
  gewerk: null,
  mit_maengelliste: false,
  felder: [
    { schluessel: 'bereiche', label: 'Besichtigte Bereiche', typ: 'text', pflicht: true, abschnitt: 'Zustand' },
    { schluessel: 'vorschaeden', label: 'Vorschäden vorhanden', typ: 'ja_nein', pflicht: true, abschnitt: 'Zustand' },
    { schluessel: 'vorschaeden_beschreibung', label: 'Vorschäden (wo, was)', typ: 'notiz', abschnitt: 'Zustand' },
    { schluessel: 'fotos_gemacht', label: 'Zustand mit Fotos festgehalten', typ: 'ja_nein', abschnitt: 'Zustand' },
    { schluessel: 'zugang', label: 'Zugang geregelt', typ: 'ja_nein', abschnitt: 'Baustelle' },
    { schluessel: 'schluessel_anzahl', label: 'Schlüssel erhalten', typ: 'zahl', einheit: 'Stk', abschnitt: 'Baustelle' },
    { schluessel: 'strom_wasser', label: 'Strom und Wasser vorhanden', typ: 'ja_nein', abschnitt: 'Baustelle' },
    { schluessel: 'lagerflaeche', label: 'Lagerfläche und Stellplatz', typ: 'text', abschnitt: 'Baustelle' },
    { schluessel: 'schutzmassnahmen', label: 'Vereinbarte Schutzmaßnahmen', typ: 'notiz', abschnitt: 'Baustelle' },
    { schluessel: 'absprachen', label: 'Absprachen mit dem Auftraggeber', typ: 'notiz', abschnitt: 'Baustelle' },
  ],
}

const DICHTHEIT: StandardVorlage = {
  bezeichnung: 'Dichtheitsprüfung Trinkwasserinstallation',
  beschreibung: 'Druckprobe der Trinkwasserleitungen festhalten. Prüfdruck und Prüfdauer legst du nach deinem Prüfverfahren fest.',
  gewerk: 'shk',
  mit_maengelliste: true,
  felder: [
    { schluessel: 'anlagenteil', label: 'Geprüfter Anlagenteil', typ: 'text', pflicht: true, abschnitt: 'Anlage' },
    { schluessel: 'rohrwerkstoff', label: 'Rohrwerkstoff', typ: 'text', abschnitt: 'Anlage' },
    { schluessel: 'pruefmedium', label: 'Prüfmedium', typ: 'auswahl', optionen: ['Wasser', 'Druckluft', 'Inertgas'], pflicht: true, abschnitt: 'Prüfung' },
    { schluessel: 'pruefdruck', label: 'Prüfdruck', typ: 'zahl', einheit: 'bar', pflicht: true, abschnitt: 'Prüfung' },
    { schluessel: 'pruefdauer', label: 'Prüfdauer', typ: 'zahl', einheit: 'min', pflicht: true, abschnitt: 'Prüfung' },
    { schluessel: 'druckabfall', label: 'Druckabfall', typ: 'zahl', einheit: 'bar', abschnitt: 'Prüfung' },
    { schluessel: 'sichtpruefung', label: 'Verbindungen besichtigt, kein Austritt', typ: 'ja_nein', abschnitt: 'Prüfung' },
    { schluessel: 'dicht', label: 'Anlage dicht', typ: 'ja_nein', pflicht: true, abschnitt: 'Ergebnis' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Ergebnis' },
  ],
}

const HEIZUNG: StandardVorlage = {
  bezeichnung: 'Inbetriebnahme Heizungsanlage',
  beschreibung: 'Inbetriebnahme und Einweisung des Betreibers festhalten.',
  gewerk: 'shk',
  mit_maengelliste: true,
  felder: [
    { schluessel: 'hersteller_typ', label: 'Hersteller und Typ', typ: 'text', pflicht: true, abschnitt: 'Anlage' },
    { schluessel: 'seriennummer', label: 'Seriennummer', typ: 'text', abschnitt: 'Anlage' },
    {
      schluessel: 'energietraeger',
      label: 'Energieträger',
      typ: 'auswahl',
      optionen: ['Gas', 'Öl', 'Wärmepumpe', 'Pellets', 'Fernwärme', 'Sonstiges'],
      abschnitt: 'Anlage',
    },
    { schluessel: 'gefuellt_entlueftet', label: 'Anlage gefüllt und entlüftet', typ: 'ja_nein', pflicht: true, abschnitt: 'Inbetriebnahme' },
    { schluessel: 'anlagendruck', label: 'Anlagendruck', typ: 'zahl', einheit: 'bar', abschnitt: 'Inbetriebnahme' },
    { schluessel: 'dichtheit', label: 'Dichtheit geprüft', typ: 'ja_nein', pflicht: true, abschnitt: 'Inbetriebnahme' },
    { schluessel: 'sicherheit', label: 'Sicherheitseinrichtungen geprüft', typ: 'ja_nein', pflicht: true, abschnitt: 'Inbetriebnahme' },
    { schluessel: 'regelung', label: 'Regelung eingestellt', typ: 'ja_nein', abschnitt: 'Inbetriebnahme' },
    { schluessel: 'vorlauftemperatur', label: 'Eingestellte Vorlauftemperatur', typ: 'zahl', einheit: '°C', abschnitt: 'Inbetriebnahme' },
    { schluessel: 'hydraulischer_abgleich', label: 'Hydraulischer Abgleich durchgeführt', typ: 'ja_nein', abschnitt: 'Inbetriebnahme' },
    { schluessel: 'probelauf', label: 'Probelauf ohne Störung', typ: 'ja_nein', pflicht: true, abschnitt: 'Inbetriebnahme' },
    { schluessel: 'eingewiesen', label: 'Betreiber eingewiesen', typ: 'ja_nein', pflicht: true, abschnitt: 'Übergabe' },
    { schluessel: 'unterlagen', label: 'Unterlagen übergeben', typ: 'ja_nein', abschnitt: 'Übergabe' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Übergabe' },
  ],
}

const ERSTPRUEFUNG: StandardVorlage = {
  bezeichnung: 'Prüfprotokoll Erstprüfung (Arbeitshilfe)',
  beschreibung: 'Arbeitshilfe zum Festhalten von Besichtigung und Messwerten. Kein normgerechtes Formular: Umfang und Bewertung der Prüfung verantwortet die Elektrofachkraft.',
  gewerk: 'elektro',
  mit_maengelliste: true,
  felder: [
    { schluessel: 'anlagenteil', label: 'Geprüfter Anlagenteil / Stromkreis', typ: 'text', pflicht: true, abschnitt: 'Anlage' },
    { schluessel: 'netzform', label: 'Netzform', typ: 'auswahl', optionen: ['TN-S', 'TN-C-S', 'TN-C', 'TT', 'IT'], abschnitt: 'Anlage' },
    { schluessel: 'sichtpruefung', label: 'Sichtprüfung ohne Befund', typ: 'ja_nein', pflicht: true, abschnitt: 'Besichtigen' },
    { schluessel: 'schutzleiter', label: 'Schutzleiter durchgängig', typ: 'ja_nein', pflicht: true, abschnitt: 'Messen' },
    { schluessel: 'isolationswiderstand', label: 'Isolationswiderstand', typ: 'zahl', einheit: 'MΩ', abschnitt: 'Messen' },
    { schluessel: 'schleifenimpedanz', label: 'Schleifenimpedanz', typ: 'zahl', einheit: 'Ω', abschnitt: 'Messen' },
    { schluessel: 'rcd_ausloesezeit', label: 'RCD-Auslösezeit', typ: 'zahl', einheit: 'ms', abschnitt: 'Messen' },
    { schluessel: 'rcd_ausloesestrom', label: 'RCD-Auslösestrom', typ: 'zahl', einheit: 'mA', abschnitt: 'Messen' },
    { schluessel: 'messgeraet', label: 'Verwendetes Messgerät', typ: 'text', abschnitt: 'Messen' },
    { schluessel: 'bestanden', label: 'Prüfung bestanden', typ: 'ja_nein', pflicht: true, abschnitt: 'Ergebnis' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Ergebnis' },
  ],
}

const MALER: StandardVorlage = {
  bezeichnung: 'Übergabe Malerarbeiten',
  beschreibung: 'Fertige Malerarbeiten übergeben: was gestrichen wurde, womit, und in welchem Zustand die Räume zurückgehen.',
  gewerk: 'maler',
  mit_maengelliste: true,
  felder: [
    { schluessel: 'raeume', label: 'Bearbeitete Räume und Flächen', typ: 'text', pflicht: true, abschnitt: 'Ausführung' },
    { schluessel: 'untergrund', label: 'Untergrund', typ: 'text', abschnitt: 'Ausführung' },
    { schluessel: 'farbton_material', label: 'Farbton und Material je Raum', typ: 'notiz', abschnitt: 'Ausführung' },
    { schluessel: 'anstriche', label: 'Anzahl Anstriche', typ: 'zahl', abschnitt: 'Ausführung' },
    { schluessel: 'abdeckungen_entfernt', label: 'Abdeckungen und Abklebungen entfernt', typ: 'ja_nein', pflicht: true, abschnitt: 'Übergabe' },
    { schluessel: 'sauber', label: 'Räume sauber übergeben', typ: 'ja_nein', pflicht: true, abschnitt: 'Übergabe' },
    { schluessel: 'restmaterial', label: 'Restmaterial beim Kunden gelassen', typ: 'text', abschnitt: 'Übergabe' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Übergabe' },
  ],
}

const TROCKENBAU: StandardVorlage = {
  bezeichnung: 'Abnahme Trockenbau',
  beschreibung: 'Trockenbauarbeiten vor der Übergabe an Maler oder Auftraggeber abnehmen.',
  gewerk: 'trockenbau',
  mit_maengelliste: true,
  felder: [
    { schluessel: 'bauteil', label: 'Bauteil und Bereich', typ: 'text', pflicht: true, abschnitt: 'Ausführung' },
    { schluessel: 'beplankung', label: 'Beplankung', typ: 'text', abschnitt: 'Ausführung' },
    { schluessel: 'qualitaetsstufe', label: 'Qualitätsstufe der Verspachtelung', typ: 'auswahl', optionen: ['Q1', 'Q2', 'Q3', 'Q4'], pflicht: true, abschnitt: 'Ausführung' },
    { schluessel: 'fugen', label: 'Fugen verspachtelt und geschliffen', typ: 'ja_nein', abschnitt: 'Ausführung' },
    { schluessel: 'oeffnungen', label: 'Öffnungen und Revisionsklappen eingebaut', typ: 'ja_nein', abschnitt: 'Ausführung' },
    { schluessel: 'oeffnungen_lage', label: 'Öffnungen und Revisionsklappen (Lage, Anzahl)', typ: 'notiz', abschnitt: 'Ausführung' },
    { schluessel: 'daemmung', label: 'Dämmung eingebaut', typ: 'ja_nein', abschnitt: 'Ausführung' },
    { schluessel: 'daemmstoff', label: 'Dämmstoff und Dicke', typ: 'text', abschnitt: 'Ausführung' },
    { schluessel: 'abgenommen', label: 'Leistung abgenommen', typ: 'ja_nein', pflicht: true, abschnitt: 'Ergebnis' },
    { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Ergebnis' },
  ],
}

export const STANDARD_VORLAGEN: readonly StandardVorlage[] = [ABNAHME, UEBERGABE, MALER, DICHTHEIT, HEIZUNG, ERSTPRUEFUNG, TROCKENBAU]

/** Die gewerkübergreifenden Vorlagen und die der Gewerke des Betriebs. */
export function standardVorlagenFuer(gewerke: readonly Gewerk[]): StandardVorlage[] {
  return STANDARD_VORLAGEN.filter((v) => v.gewerk === null || gewerke.includes(v.gewerk))
}

function gleicheBezeichnung(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** Standardvorlagen, die der Betrieb noch nicht hat. Abgleich über die Bezeichnung. */
export function fehlendeStandardVorlagen(gewerke: readonly Gewerk[], vorhandene: readonly { bezeichnung: string }[]): StandardVorlage[] {
  return standardVorlagenFuer(gewerke).filter((v) => !vorhandene.some((e) => gleicheBezeichnung(e.bezeichnung, v.bezeichnung)))
}
