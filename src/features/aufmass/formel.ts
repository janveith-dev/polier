// Formeln im Aufmaß: eine kleine Rechnung aus Zahlen, den vier
// Grundrechenarten, Klammern und den Größen des Raums. Der Text wird Zeichen
// für Zeichen gelesen und nie als Programm ausgeführt.

export type FormelErgebnis = { ok: true; wert: number } | { ok: false; fehler: string }

export type FormelGroessen = Record<'laenge' | 'breite' | 'hoehe' | 'wand' | 'decke' | 'boden' | 'umfang' | 'tueren' | 'fenster', number>

/** Größen, die eine Formel kennt, mit ihren Schreibweisen. */
const GROESSEN = new Map<string, keyof FormelGroessen>([
  ['l', 'laenge'],
  ['laenge', 'laenge'],
  ['länge', 'laenge'],
  ['b', 'breite'],
  ['breite', 'breite'],
  ['h', 'hoehe'],
  ['hoehe', 'hoehe'],
  ['höhe', 'hoehe'],
  ['wand', 'wand'],
  ['wandflaeche', 'wand'],
  ['wandfläche', 'wand'],
  ['decke', 'decke'],
  ['deckenflaeche', 'decke'],
  ['deckenfläche', 'decke'],
  ['boden', 'boden'],
  ['grundflaeche', 'boden'],
  ['grundfläche', 'boden'],
  ['umfang', 'umfang'],
  ['tueren', 'tueren'],
  ['türen', 'tueren'],
  ['fenster', 'fenster'],
])

export const FORMEL_HILFE = 'L, B, H, Wand, Decke, Boden, Umfang, Türen, Fenster'

/** Zeichen, die eine Formel haben darf. Dieselbe Regel prüft die Datenbank beim Speichern. */
export const FORMEL_ZEICHEN = /^[0-9A-Za-zÄÖÜäöüß ,.+*/()×·:−–-]*$/

type Zeichen = { art: 'zahl'; wert: number } | { art: 'name'; wert: string } | { art: 'op'; wert: '+' | '-' | '*' | '/' | '(' | ')' }

class FormelFehler extends Error {}

function zerlegen(formel: string): Zeichen[] {
  const zeichen: Zeichen[] = []
  let rest = formel
  while (rest.length > 0) {
    const leer = /^\s+/.exec(rest)
    if (leer) {
      rest = rest.slice(leer[0].length)
      continue
    }
    const zahl = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(rest)
    if (zahl) {
      rest = rest.slice(zahl[0].length)
      // „1.234,5“ oder „1,2,3“: Tausenderpunkte gibt es in Formeln nicht.
      if (/^[.,]/.test(rest)) throw new FormelFehler(`Die Zahl „${zahl[0]}${/^[.,\d]+/.exec(rest)?.[0] ?? ''}“ lässt sich nicht lesen. Schreib sie ohne Tausenderpunkt.`)
      zeichen.push({ art: 'zahl', wert: Number(zahl[0].replace(',', '.')) })
      continue
    }
    const name = /^[A-Za-zÄÖÜäöüß]+/.exec(rest)
    if (name) {
      rest = rest.slice(name[0].length)
      const klein = name[0].toLowerCase()
      // „2 x 3,5“ schreibt man auf der Baustelle für mal.
      if (klein === 'x') zeichen.push({ art: 'op', wert: '*' })
      else zeichen.push({ art: 'name', wert: name[0] })
      continue
    }
    const z = rest[0]
    rest = rest.slice(1)
    if (z === '+' || z === '(' || z === ')') zeichen.push({ art: 'op', wert: z })
    else if (z === '-' || z === '−' || z === '–') zeichen.push({ art: 'op', wert: '-' })
    else if (z === '*' || z === '×' || z === '·') zeichen.push({ art: 'op', wert: '*' })
    else if (z === '/' || z === ':') zeichen.push({ art: 'op', wert: '/' })
    else throw new FormelFehler(`Das Zeichen „${z}“ gehört nicht in eine Formel.`)
  }
  return zeichen
}

/**
 * Rechnet eine Formel aus. Punkt vor Strich, Klammern, Komma oder Punkt als
 * Dezimaltrenner. Das Ergebnis steht auf zwei Nachkommastellen.
 */
export function formelRechnen(formel: string, groessen: FormelGroessen): FormelErgebnis {
  try {
    const zeichen = zerlegen(formel)
    if (zeichen.length === 0) return { ok: false, fehler: 'Trag eine Formel ein, zum Beispiel „L * H“.' }
    let stelle = 0
    const istOp = (wert: string) => {
      const z = zeichen[stelle]
      return z !== undefined && z.art === 'op' && z.wert === wert
    }

    const faktor = (): number => {
      const z = zeichen[stelle]
      if (z === undefined) throw new FormelFehler('Die Formel hört mitten in der Rechnung auf.')
      stelle++
      if (z.art === 'zahl') return z.wert
      if (z.art === 'name') {
        // Eine Map, kein Objekt: „constructor“ oder „toString“ sind hier keine Größen.
        const groesse = GROESSEN.get(z.wert.toLowerCase())
        if (!groesse) throw new FormelFehler(`„${z.wert}“ kenne ich nicht. Es gibt ${FORMEL_HILFE}.`)
        return groessen[groesse]
      }
      if (z.wert === '-') return -faktor()
      if (z.wert === '+') return faktor()
      if (z.wert === '(') {
        const wert = summe()
        if (!istOp(')')) throw new FormelFehler('Eine Klammer ist nicht geschlossen.')
        stelle++
        return wert
      }
      if (z.wert === ')') throw new FormelFehler('Eine Klammer schließt, ohne dass eine offen ist.')
      throw new FormelFehler(`Vor „${z.wert === '*' ? '×' : z.wert}“ fehlt eine Zahl.`)
    }
    const produkt = (): number => {
      let wert = faktor()
      while (istOp('*') || istOp('/')) {
        const teilen = istOp('/')
        stelle++
        const rechts = faktor()
        if (teilen && rechts === 0) throw new FormelFehler('Durch null lässt sich nicht teilen.')
        wert = teilen ? wert / rechts : wert * rechts
      }
      return wert
    }
    function summe(): number {
      let wert = produkt()
      while (istOp('+') || istOp('-')) {
        const minus = istOp('-')
        stelle++
        const rechts = produkt()
        wert = minus ? wert - rechts : wert + rechts
      }
      return wert
    }

    const ergebnis = summe()
    if (stelle < zeichen.length) {
      const z = zeichen[stelle]
      if (z.art === 'op' && z.wert === ')') throw new FormelFehler('Eine Klammer schließt, ohne dass eine offen ist.')
      throw new FormelFehler('Zwischen zwei Werten fehlt ein Rechenzeichen.')
    }
    if (!Number.isFinite(ergebnis)) throw new FormelFehler('Die Formel ergibt keine Zahl.')
    const gerundet = Math.round((ergebnis + Number.EPSILON) * 100) / 100
    if (gerundet < 0) return { ok: false, fehler: 'Die Formel ergibt weniger als null.' }
    if (gerundet >= 1_000_000) return { ok: false, fehler: 'Die Formel ergibt eine zu große Menge.' }
    return { ok: true, wert: gerundet === 0 ? 0 : gerundet }
  } catch (e) {
    if (e instanceof FormelFehler) return { ok: false, fehler: e.message }
    throw e
  }
}
