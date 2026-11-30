import { describe, expect, it } from 'vitest'
import { belegSummen, type RechenPosition } from '../../src/lib/geld'
import { betriebAnlegen, kundeAnlegen } from './helfer'

// Der Editor rechnet in TypeScript, die Datenbank in SQL. Beide müssen auf
// den Cent übereinstimmen, sonst zeigt der Bildschirm andere Summen als der
// festgeschriebene Beleg.

function zufall(seed: number) {
  let zustand = seed
  return () => {
    zustand = (zustand * 1664525 + 1013904223) % 4294967296
    return zustand / 4294967296
  }
}

describe('Rechenkern: TypeScript und SQL liefern dieselben Summen', () => {
  it('stimmt für 12 zufällige Belege mit Rabatten, drei Steuersätzen und Grenzfällen überein', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const rnd = zufall(20261201)
    const saetze = [19, 19, 19, 7, 0]
    const rabatte = [0, 0, 0, 2.5, 3, 10, 12.75, 33.33]

    for (let beleg = 0; beleg < 12; beleg++) {
      const positionen: (RechenPosition & { kurztext: string; sortierung: number })[] = []
      const anzahl = 3 + Math.floor(rnd() * 12)
      for (let i = 0; i < anzahl; i++) {
        positionen.push({
          sortierung: i,
          kurztext: `Position ${i + 1}`,
          art: rnd() < 0.1 ? 'titel' : 'position',
          menge: Math.round(rnd() * 250_000) / 1000,
          einzelpreis_cents: Math.round(rnd() * 50_000),
          rabatt_prozent: rabatte[Math.floor(rnd() * rabatte.length)],
          ust_satz: saetze[Math.floor(rnd() * saetze.length)],
          optional: rnd() < 0.1,
        })
      }
      // Grenzfälle: genau halbe Cent, auch negativ (Gutschrift)
      positionen.push({ sortierung: 100, kurztext: 'Halber Cent', art: 'position', menge: 0.5, einzelpreis_cents: 1, rabatt_prozent: 0, ust_satz: 19 })
      positionen.push({ sortierung: 101, kurztext: 'Halber Cent negativ', art: 'position', menge: -0.5, einzelpreis_cents: 3, rabatt_prozent: 0, ust_satz: 7 })
      positionen.push({ sortierung: 102, kurztext: 'Drittel', art: 'position', menge: 0.333, einzelpreis_cents: 1000, rabatt_prozent: 33.33, ust_satz: 19 })

      const angebot = await b.client.from('angebote').insert({ kunde_id: kunde.id, titel: `Rechenprobe ${beleg}` }).select('id').single()
      const einfuegen = await b.client.from('angebot_positionen').insert(positionen.map((p) => ({ ...p, angebot_id: angebot.data!.id })), { defaultToNull: false })
      expect(einfuegen.error).toBeNull()

      const db = await b.client.from('angebote').select('netto_cents, ust_cents, brutto_cents').eq('id', angebot.data!.id).single()
      const ts = belegSummen(positionen)
      expect(db.data, `Beleg ${beleg}`).toEqual({ netto_cents: ts.netto, ust_cents: ts.ust, brutto_cents: ts.brutto })
    }
  })
})
