import type { BadgeVariante } from '#/components/ui/bausteine'
import { heuteInDeutschland } from './format'
import type { Enums } from './supabase'

// Beschriftungen und Farben für alle Statuswerte. Eine Stelle, damit ein
// Status überall gleich heißt und gleich aussieht.

type Anzeige = { label: string; variante: BadgeVariante }

export const ANFRAGE_STATUS: Record<Enums['anfrage_status'], Anzeige> = {
  anfrage: { label: 'Neu', variante: 'signal' },
  besichtigung: { label: 'Termin', variante: 'stahl' },
  angebot: { label: 'Angebot', variante: 'hinweis' },
  gewonnen: { label: 'Auftrag', variante: 'erfolg' },
  verloren: { label: 'Verloren', variante: 'neutral' },
}
export const ANFRAGE_SPALTEN: Enums['anfrage_status'][] = ['anfrage', 'besichtigung', 'angebot', 'gewonnen', 'verloren']

export const ANFRAGE_QUELLEN: Record<Enums['anfrage_quelle'], string> = {
  empfehlung: 'Empfehlung',
  google: 'Google',
  website: 'Website',
  portal: 'Portal',
  bestandskunde: 'Bestandskunde',
  social: 'Social Media',
  sonstiges: 'Sonstiges',
}

export const VERLUST_GRUENDE: Record<Enums['verlust_grund'], string> = {
  preis: 'Preis',
  termin: 'Termin',
  kein_bedarf: 'Kein Bedarf mehr',
  keine_rueckmeldung: 'Keine Rückmeldung',
  wettbewerb: 'Wettbewerb',
  sonstiges: 'Sonstiges',
}

export const ANGEBOT_STATUS: Record<Enums['angebot_status'], Anzeige> = {
  entwurf: { label: 'Entwurf', variante: 'neutral' },
  versendet: { label: 'Versendet', variante: 'stahl' },
  angenommen: { label: 'Angenommen', variante: 'erfolg' },
  abgelehnt: { label: 'Abgelehnt', variante: 'fehler' },
  abgelaufen: { label: 'Abgelaufen', variante: 'hinweis' },
}

export const AUFTRAG_STATUS: Record<Enums['auftrag_status'], Anzeige> = {
  geplant: { label: 'Geplant', variante: 'stahl' },
  in_arbeit: { label: 'In Arbeit', variante: 'signal' },
  abgeschlossen: { label: 'Abgeschlossen', variante: 'hinweis' },
  abgerechnet: { label: 'Abgerechnet', variante: 'erfolg' },
  storniert: { label: 'Storniert', variante: 'neutral' },
}

export const RECHNUNG_STATUS: Record<Enums['rechnung_status'], Anzeige> = {
  entwurf: { label: 'Entwurf', variante: 'neutral' },
  offen: { label: 'Offen', variante: 'stahl' },
  teilbezahlt: { label: 'Teilbezahlt', variante: 'hinweis' },
  bezahlt: { label: 'Bezahlt', variante: 'erfolg' },
  storniert: { label: 'Storniert', variante: 'neutral' },
}

export const RECHNUNG_TYPEN: Record<Enums['rechnung_typ'], string> = {
  rechnung: 'Rechnung',
  abschlag: 'Abschlagsrechnung',
  schluss: 'Schlussrechnung',
  teil: 'Teilrechnung',
  gutschrift: 'Gutschrift',
  storno: 'Stornorechnung',
}

export const LEISTUNGSARTEN: Record<Enums['leistungsart'], string> = {
  lohn: 'Lohn',
  material: 'Material',
  fremd: 'Fremdleistung',
  geraet: 'Gerät',
  sonstiges: 'Sonstiges',
}

export const TERMIN_ARTEN: Record<Enums['termin_art'], string> = {
  einsatz: 'Einsatz',
  besichtigung: 'Besichtigung',
  wartung: 'Wartung',
  urlaub: 'Urlaub',
  krankheit: 'Krank',
  abwesenheit: 'Abwesenheit',
  sonstiges: 'Sonstiges',
}

/** Urlaub, Krankheit und sonstige Abwesenheit: keine Arbeitszeit, keine Auslastung. */
export function istAbwesenheit(art: Enums['termin_art']): boolean {
  return art === 'abwesenheit' || art === 'urlaub' || art === 'krankheit'
}

export const KUNDEN_ARTEN: Record<string, string> = {
  privat: 'Privat',
  firma: 'Firma',
  oeffentlich: 'Öffentliche Hand',
}

export const MAHNSTUFEN = ['', 'Zahlungserinnerung', 'Mahnung', 'Letzte Mahnung'] as const

export const EINHEITEN = ['Stk', 'm²', 'm', 'lfm', 'm³', 'Std', 'psch', 'kg', 'l', 'Eimer', 'Rolle', 'Tag'] as const

/** Rechnungen mit offenem Betrag, deren Fälligkeit überschritten ist. */
export function istUeberfaellig(r: { status: Enums['rechnung_status']; faellig_am: string | null }): boolean {
  return (r.status === 'offen' || r.status === 'teilbezahlt') && r.faellig_am !== null && r.faellig_am < heuteInDeutschland()
}
