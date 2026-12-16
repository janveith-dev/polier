// Puffer für Einträge ohne Netz. Drückt ein Monteur im Keller auf „Kommen“
// oder „Gehen“, schreibt ins Bautagebuch oder nimmt ein Foto auf und der
// Server ist nicht erreichbar, merkt sich das Gerät den Vorgang und trägt ihn
// nach, sobald das Netz wieder da ist.
//
// Diese Datei enthält nur die Regeln (rein, ohne Browser und ohne Supabase):
// was in den Puffer darf, in welcher Reihenfolge nachgetragen wird und was mit
// einem Vorgang passiert, den der Server ablehnt. Nichts geht still verloren.

/** Spalten, die ein gepufferter Zeiteintrag setzen darf. Alles andere prüft und setzt der Server. */
const ZEIT_FELDER = ['auftrag_id', 'beginn', 'ende', 'pause_minuten', 'taetigkeit', 'notiz', 'angebot_position_id'] as const
type ZeitFeld = (typeof ZEIT_FELDER)[number]
export type ZeitWerte = Partial<Record<ZeitFeld, string | number | null>>

/** Ein Eintrag ins Bautagebuch, so wie ihn das Formular abschickt. */
export interface TagebuchWerte {
  auftrag_id: string
  /** JJJJ-MM-TT */
  datum: string
  wetter: string | null
  text: string
}

/** Woran ein Foto ohne Netz gehängt werden darf: das, was auf der Baustelle fotografiert wird. */
export const FOTO_BEZUEGE = ['auftrag', 'bautagebuch', 'mangel', 'aufmass_raum', 'protokoll'] as const
export type FotoBezug = (typeof FOTO_BEZUEGE)[number]

/** Angaben zu einem Foto. Das Bild selbst liegt im Fotolager des Geräts unter der Kennung des Vorgangs. */
export interface FotoWerte {
  betrieb_id: string
  bezug: FotoBezug
  bezug_id: string
  name: string
  mime: string
  /** Bytes */
  groesse: number
}

export type PufferVorgang =
  /** Neue Zeile mit einer Kennung, die das Gerät vergibt: doppeltes Nachtragen legt nichts doppelt an. */
  | { art: 'zeit_anlegen'; id: string; werte: ZeitWerte }
  | { art: 'zeit_aendern'; id: string; werte: ZeitWerte }
  | { art: 'tagebuch_anlegen'; id: string; werte: TagebuchWerte }
  | { art: 'foto_anlegen'; id: string; werte: FotoWerte }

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
/** Fotos brauchen Platz auf dem Gerät: mehr wartet nicht gleichzeitig. */
export const FOTO_GRENZE = 40
export const FOTO_MAX_BYTES = 25 * 1024 * 1024
export const TAGEBUCH_TEXT_MAX = 8000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function werteGueltig(werte: unknown): werte is ZeitWerte {
  if (!werte || typeof werte !== 'object' || Array.isArray(werte)) return false
  return Object.entries(werte).every(
    ([k, v]) => (ZEIT_FELDER as readonly string[]).includes(k) && (v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))),
  )
}

const istUuid = (wert: unknown): wert is string => typeof wert === 'string' && UUID.test(wert)

/** Ein Objekt mit genau diesen Feldern, keinem mehr und keinem weniger. */
function genauFelder(werte: unknown, felder: readonly string[]): werte is Record<string, unknown> {
  if (!werte || typeof werte !== 'object' || Array.isArray(werte)) return false
  const vorhanden = Object.keys(werte)
  return vorhanden.length === felder.length && felder.every((f) => vorhanden.includes(f))
}

function tagebuchGueltig(w: unknown): w is TagebuchWerte {
  if (!genauFelder(w, ['auftrag_id', 'datum', 'wetter', 'text'])) return false
  return (
    istUuid(w.auftrag_id) &&
    typeof w.datum === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(w.datum) &&
    (w.wetter === null || (typeof w.wetter === 'string' && w.wetter.length <= 60)) &&
    typeof w.text === 'string' &&
    w.text.trim().length > 0 &&
    w.text.length <= TAGEBUCH_TEXT_MAX
  )
}

function fotoGueltig(w: unknown): w is FotoWerte {
  if (!genauFelder(w, ['betrieb_id', 'bezug', 'bezug_id', 'name', 'mime', 'groesse'])) return false
  return (
    istUuid(w.betrieb_id) &&
    typeof w.bezug === 'string' &&
    (FOTO_BEZUEGE as readonly string[]).includes(w.bezug) &&
    istUuid(w.bezug_id) &&
    typeof w.name === 'string' &&
    w.name.length > 0 &&
    w.name.length <= 200 &&
    typeof w.mime === 'string' &&
    /^image\/[a-z0-9.+-]+$/.test(w.mime) &&
    typeof w.groesse === 'number' &&
    Number.isFinite(w.groesse) &&
    w.groesse > 0 &&
    w.groesse <= FOTO_MAX_BYTES
  )
}

function vorgangGueltig(v: unknown): v is PufferVorgang {
  if (!v || typeof v !== 'object') return false
  const x = v as Record<string, unknown>
  if (!istUuid(x.id)) return false
  if (x.art === 'zeit_anlegen' || x.art === 'zeit_aendern') return werteGueltig(x.werte)
  if (x.art === 'tagebuch_anlegen') return tagebuchGueltig(x.werte)
  if (x.art === 'foto_anlegen') return fotoGueltig(x.werte)
  return false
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
  if (vorgang.art === 'foto_anlegen' && stand.wartend.filter((e) => e.vorgang.art === 'foto_anlegen').length >= FOTO_GRENZE) {
    throw new Error(`Auf diesem Gerät warten schon ${FOTO_GRENZE} Fotos. Bitte erst wieder mit Netz weiterarbeiten.`)
  }
  return { ...stand, wartend: [...stand.wartend, { schluessel, vorgang, angelegt_am: jetzt.toISOString() }] }
}

export type VersuchErgebnis = { art: 'ok' } | { art: 'netz' } | { art: 'abgelehnt'; grund: string }

/** Hängt `spaeter` an der Zeile, die `frueher` anlegen sollte? Ohne die Zeile ist auch der spätere Vorgang hinfällig. */
function haengtAn(spaeter: PufferVorgang, frueher: PufferVorgang): boolean {
  if (frueher.art === 'zeit_anlegen') return spaeter.art === 'zeit_aendern' && spaeter.id === frueher.id
  if (frueher.art === 'tagebuch_anlegen') return spaeter.art === 'foto_anlegen' && spaeter.werte.bezug === 'bautagebuch' && spaeter.werte.bezug_id === frueher.id
  return false
}

/**
 * Stand nach einem Nachtrag-Versuch. Lehnt der Server das Anlegen einer
 * Zeile ab, ist auch hinfällig, was an genau dieser Zeile hängt (die Änderung
 * der Zeit, das Foto zum Eintrag), und wandert mit in die Liste der abgelehnten.
 */
export function nachVersuch(stand: PufferStand, schluessel: string, ergebnis: VersuchErgebnis): PufferStand {
  const eintrag = stand.wartend.find((e) => e.schluessel === schluessel)
  if (!eintrag || ergebnis.art === 'netz') return stand
  if (ergebnis.art === 'ok') return { ...stand, wartend: stand.wartend.filter((e) => e.schluessel !== schluessel) }
  const mit = (e: PufferEintrag) => e.schluessel === schluessel || haengtAn(e.vorgang, eintrag.vorgang)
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
    if (v.art !== 'zeit_anlegen' && v.art !== 'zeit_aendern') continue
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
  if (v.art === 'tagebuch_anlegen') return 'Eintrag ins Bautagebuch'
  if (v.art === 'foto_anlegen') return 'Foto'
  if (v.art === 'zeit_anlegen') return v.werte.ende ? 'Zeit nachtragen' : 'Uhr starten'
  return v.werte.ende ? 'Uhr stoppen' : 'Zeit ändern'
}

/** Die Einträge ins Bautagebuch eines Auftrags, die noch auf dem Gerät warten, in der Reihenfolge des Schreibens. */
/** Die Fotos zu einem Datensatz, die noch auf dem Gerät warten, in der Reihenfolge der Aufnahme. */
export function wartendeFotos(stand: PufferStand, bezug: string, bezugId: string): { id: string; name: string }[] {
  return stand.wartend.flatMap((e) => (e.vorgang.art === 'foto_anlegen' && e.vorgang.werte.bezug === bezug && e.vorgang.werte.bezug_id === bezugId ? [{ id: e.vorgang.id, name: e.vorgang.werte.name }] : []))
}

export function wartendeTagebuch(stand: PufferStand, auftragId: string): { id: string; angelegt_am: string; werte: TagebuchWerte }[] {
  return stand.wartend.flatMap((e) => (e.vorgang.art === 'tagebuch_anlegen' && e.vorgang.werte.auftrag_id === auftragId ? [{ id: e.vorgang.id, angelegt_am: e.angelegt_am, werte: e.vorgang.werte }] : []))
}

/** Unter diesem Pfad liegt das Foto im Speicher. Die Kennung des Vorgangs steckt drin: Derselbe Vorgang trifft immer dieselbe Datei. */
export function fotoPfad(v: Extract<PufferVorgang, { art: 'foto_anlegen' }>, sichererName: string): string {
  return `${v.werte.betrieb_id}/${v.werte.bezug}/${v.werte.bezug_id}/${v.id}-${sichererName}`
}

/** Meldet der Speicher, dass die Datei schon da ist? Dann kam ein früherer Versuch an. */
export function istSchonHochgeladen(fehler: { message?: string; status?: number; statusCode?: string | number } | null | undefined): boolean {
  if (!fehler) return false
  return fehler.status === 409 || String(fehler.statusCode ?? '') === '409' || /already exists|duplicate/i.test(fehler.message ?? '')
}
