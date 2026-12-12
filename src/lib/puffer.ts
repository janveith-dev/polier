// Puffer für Einträge ohne Netz. Drückt ein Monteur im Keller auf „Kommen“
// oder „Gehen“ und der Server ist nicht erreichbar, merkt sich das Gerät den
// Vorgang und trägt ihn nach, sobald das Netz wieder da ist.
//
// Diese Datei enthält nur die Regeln (rein, ohne Browser und ohne Supabase):
// was in den Puffer darf, in welcher Reihenfolge nachgetragen wird und was mit
// einem Vorgang passiert, den der Server ablehnt. Nichts geht still verloren.

/** Spalten, die ein gepufferter Zeiteintrag setzen darf. Alles andere prüft und setzt der Server. */
const ZEIT_FELDER = ['auftrag_id', 'beginn', 'ende', 'pause_minuten', 'taetigkeit', 'notiz', 'angebot_position_id'] as const
type ZeitFeld = (typeof ZEIT_FELDER)[number]
export type ZeitWerte = Partial<Record<ZeitFeld, string | number | null>>

export type PufferVorgang =
  /** Neue Zeile mit einer Kennung, die das Gerät vergibt: doppeltes Nachtragen legt nichts doppelt an. */
  | { art: 'zeit_anlegen'; id: string; werte: ZeitWerte }
  | { art: 'zeit_aendern'; id: string; werte: ZeitWerte }

export interface PufferEintrag {
  schluessel: string
  vorgang: PufferVorgang
  /** Zeitpunkt auf dem Gerät (ISO) */
  angelegt_am: string
}

export interface PufferStand {
  wartend: PufferEintrag[]
  /** Vom Server abgelehnt: bleibt sichtbar, bis der Nutzer es gesehen hat. */
  abgelehnt: (PufferEintrag & { grund: string })[]
}

export const LEERER_PUFFER: PufferStand = { wartend: [], abgelehnt: [] }

/** Mehr als das sammelt sich nur an, wenn etwas grundsätzlich klemmt. */
export const PUFFER_GRENZE = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function werteGueltig(werte: unknown): werte is ZeitWerte {
  if (!werte || typeof werte !== 'object' || Array.isArray(werte)) return false
  return Object.entries(werte).every(
    ([k, v]) => (ZEIT_FELDER as readonly string[]).includes(k) && (v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))),
  )
}

function vorgangGueltig(v: unknown): v is PufferVorgang {
  if (!v || typeof v !== 'object') return false
  const x = v as Record<string, unknown>
  return (x.art === 'zeit_anlegen' || x.art === 'zeit_aendern') && typeof x.id === 'string' && UUID.test(x.id) && werteGueltig(x.werte)
}

function eintragGueltig(e: unknown): e is PufferEintrag {
  if (!e || typeof e !== 'object') return false
  const x = e as Record<string, unknown>
  return typeof x.schluessel === 'string' && typeof x.angelegt_am === 'string' && vorgangGueltig(x.vorgang)
}

/** Liest den gespeicherten Puffer. Was nicht der Form entspricht, wird verworfen statt ausgeführt. */
export function pufferLesen(roh: string | null): PufferStand {
  if (!roh) return LEERER_PUFFER
  try {
    const wert = JSON.parse(roh) as Partial<PufferStand> | null
    if (!wert || typeof wert !== 'object') return LEERER_PUFFER
    const wartend = Array.isArray(wert.wartend) ? wert.wartend.filter(eintragGueltig) : []
    const abgelehnt = Array.isArray(wert.abgelehnt)
      ? wert.abgelehnt.filter((e): e is PufferEintrag & { grund: string } => eintragGueltig(e) && typeof (e as { grund?: unknown }).grund === 'string')
      : []
    return { wartend, abgelehnt }
  } catch {
    return LEERER_PUFFER
  }
}

/** Reiht einen Vorgang hinten ein. Wirft, wenn der Puffer voll oder der Vorgang nicht erlaubt ist. */
export function einreihen(stand: PufferStand, vorgang: PufferVorgang, schluessel: string, jetzt = new Date()): PufferStand {
  if (!vorgangGueltig(vorgang)) throw new Error('Dieser Vorgang lässt sich nicht puffern.')
  if (stand.wartend.length >= PUFFER_GRENZE) throw new Error('Der Zwischenspeicher ist voll. Bitte erst wieder mit Netz weiterarbeiten.')
  return { ...stand, wartend: [...stand.wartend, { schluessel, vorgang, angelegt_am: jetzt.toISOString() }] }
}

export type VersuchErgebnis = { art: 'ok' } | { art: 'netz' } | { art: 'abgelehnt'; grund: string }

/**
 * Stand nach einem Nachtrag-Versuch. Abgelehnt der Server das Anlegen einer
 * Zeile, sind auch die Änderungen an genau dieser Zeile hinfällig und wandern
 * mit in die Liste der abgelehnten.
 */
export function nachVersuch(stand: PufferStand, schluessel: string, ergebnis: VersuchErgebnis): PufferStand {
  const eintrag = stand.wartend.find((e) => e.schluessel === schluessel)
  if (!eintrag || ergebnis.art === 'netz') return stand
  if (ergebnis.art === 'ok') return { ...stand, wartend: stand.wartend.filter((e) => e.schluessel !== schluessel) }
  const mit = (e: PufferEintrag) =>
    e.schluessel === schluessel || (eintrag.vorgang.art === 'zeit_anlegen' && e.vorgang.art === 'zeit_aendern' && e.vorgang.id === eintrag.vorgang.id)
  return {
    wartend: stand.wartend.filter((e) => !mit(e)),
    abgelehnt: [...stand.abgelehnt, ...stand.wartend.filter(mit).map((e) => ({ ...e, grund: ergebnis.grund }))],
  }
}

export function abgelehnteVerwerfen(stand: PufferStand): PufferStand {
  return { ...stand, abgelehnt: [] }
}

/**
 * Netzfehler oder echte Absage? Nur bei fehlendem Netz wird gepuffert; lehnt
 * der Server ab (Rechte, Prüfregeln), soll der Nutzer das sofort sehen.
 */
export function istNetzfehler(fehler: unknown, online = true): boolean {
  if (!online) return true
  const meldung = fehler instanceof Error ? fehler.message : typeof fehler === 'object' && fehler !== null && 'message' in fehler ? String((fehler as { message: unknown }).message) : String(fehler ?? '')
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|err_internet_disconnected|timeout|timed out|abort/i.test(meldung)
}

/** Die Uhr, die bisher nur auf dem Gerät läuft. */
export interface LokaleUhr {
  id: string
  beginn: string
  auftrag_id: string | null
}

export type UhrSicht = { art: 'lokal'; uhr: LokaleUhr } | { art: 'server' } | { art: 'keine' }

/**
 * Was die Stempeluhr zeigt, solange Vorgänge warten: Eine ohne Netz gestartete
 * Uhr läuft auf dem Gerät weiter. Eine Uhr vom Server, deren Stop noch wartet,
 * gilt schon als gestoppt, damit niemand zweimal drückt.
 */
export function uhrSicht(stand: PufferStand, serverUhrId: string | null): UhrSicht {
  const offen = new Map<string, LokaleUhr>()
  const gestoppt = new Set<string>()
  for (const { vorgang: v } of stand.wartend) {
    const auftrag = typeof v.werte.auftrag_id === 'string' ? v.werte.auftrag_id : null
    if (v.art === 'zeit_anlegen') {
      if (!v.werte.ende && typeof v.werte.beginn === 'string') offen.set(v.id, { id: v.id, beginn: v.werte.beginn, auftrag_id: auftrag })
      continue
    }
    if (v.werte.ende) {
      offen.delete(v.id)
      gestoppt.add(v.id)
    } else if (offen.has(v.id) && 'auftrag_id' in v.werte) {
      offen.set(v.id, { ...offen.get(v.id)!, auftrag_id: auftrag })
    }
  }
  const lokal = [...offen.values()].at(-1)
  if (lokal) return { art: 'lokal', uhr: lokal }
  if (serverUhrId && !gestoppt.has(serverUhrId)) return { art: 'server' }
  return { art: 'keine' }
}

/** Kurze Beschreibung für die Anzeige. */
export function vorgangText(v: PufferVorgang): string {
  if (v.art === 'zeit_anlegen') return v.werte.ende ? 'Zeit nachtragen' : 'Uhr starten'
  return v.werte.ende ? 'Uhr stoppen' : 'Zeit ändern'
}
