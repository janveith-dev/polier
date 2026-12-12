import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calculator,
  ChevronDown,
  Copy,
  Heading,
  IndentDecrease,
  IndentIncrease,
  Layers,
  ListPlus,
  MoreHorizontal,
  Plus,
  Quote,
  Search,
  Text,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { belegSummen, euro, menge as mengeText } from '#/lib/geld'
import { EINHEITEN, LEISTUNGSARTEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { Menue, MenuePunkt, MenueTrenner } from '#/components/ui/bausteine'
import { Auswahl, BetragEingabe, Eingabe, MengeEingabe, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import {
  katalogAbfrage,
  katalogSetsAbfrage,
  positionAusKatalog,
  positionenAusSet,
  setEintraege,
  setSumme,
  type KatalogPosition,
  type KatalogSetMitPositionen,
} from '#/features/katalog/abfragen'
import { BausteinDialog } from '#/features/textbausteine/baustein-dialog'
import { bausteinEinsetzen } from '#/features/textbausteine/abfragen'
import {
  ausgerueckt,
  blockEnde,
  durchnummeriert,
  eingerueckt,
  geordnet,
  nummerieren,
  ordnungsAenderungen,
  positionSumme,
  preisAusKalkulation,
  summenzeilen,
  unterSummen,
  verschoben,
  type BelegPosition,
  type PositionAenderung,
  type PositionenApi,
} from './typen'

export interface EditorHandle {
  /** Wartet, bis alle offenen Änderungen in der Datenbank sind. */
  sichern: () => Promise<void>
}

/** Vorgaben des Betriebs für die Kalkulation einer Position. */
export interface KalkulationVorgaben {
  /** Was der Kunde für eine Arbeitsstunde zahlt, in Cent. */
  verrechnungssatzCents: number
  /** Aufschlag auf den Einkauf in Prozent, wenn an der Position keiner steht. */
  aufschlagProzent: number
}

interface EditorProps {
  positionen: BelegPosition[]
  api: PositionenApi
  gesperrt?: boolean
  /** Angebote kennen Bedarfs- und Alternativpositionen, Rechnungen nicht. */
  mitOptional?: boolean
  standardUst: number
  /** Nach jedem Speichern, damit der Beleg seine Summen neu lädt. */
  onGespeichert: () => void
  /** Angebot: Kalkulation je Position (Einkauf, Aufschlag, Arbeitszeit) mit Preisvorschlag. */
  kalkulation?: KalkulationVorgaben
  /** Angebot: Leistungs-Sets aus dem Katalog einfügen. */
  mitSets?: boolean
  /** Textbausteine für die Beschreibung einer Position. Ohne die Angabe gibt es den Menüpunkt nicht. */
  textbausteine?: readonly { id: string; titel: string; text: string; art?: string }[]
  /** Nachlass auf den ganzen Beleg in Prozent. Er steht dann in den Summen. */
  rabattProzent?: number
  /** Macht den Nachlass in den Summen änderbar. Kommt, sobald das Feld verlassen wird. */
  onRabatt?: (prozent: number) => void
}

const UST_SAETZE = [19, 7, 0]

type Wertung = 'normal' | 'bedarf' | 'alternativ'
const wertung = (z: BelegPosition): Wertung => (z.optional ? (z.alternativ ? 'alternativ' : 'bedarf') : 'normal')

/**
 * Positionseditor für Angebote und Rechnungen. Jede Zeile speichert sich
 * selbst, sobald der Fokus sie verlässt. Die Summen rechnet der Editor sofort
 * aus dem lokalen Stand, die Datenbank zieht über ihren Trigger nach.
 *
 * Die Zeilen stehen in Papierreihenfolge, Unterpositionen direkt unter ihrer
 * Position. Alles, was die Reihenfolge ändert, läuft nacheinander durch eine
 * Schlange und schreibt `sortierung` so, dass das auch in der Datenbank gilt.
 */
export const PositionenEditor = forwardRef<EditorHandle, EditorProps>(function PositionenEditor(
  { positionen, api, gesperrt, mitOptional, standardUst, onGespeichert, kalkulation, mitSets, textbausteine, rabattProzent, onRabatt },
  ref,
) {
  const [zeilen, setZeilen] = useState<BelegPosition[]>(() => geordnet(positionen))
  const [katalogOffen, setKatalogOffen] = useState(false)
  const [setsOffen, setSetsOffen] = useState(false)
  const [bausteinFuer, setBausteinFuer] = useState<string | null>(null)
  const [zuLoeschen, setZuLoeschen] = useState<BelegPosition | null>(null)
  const geaendert = useRef(new Set<string>())
  const schlange = useRef<Promise<unknown>>(Promise.resolve())
  const laufend = useRef(0)
  const uebernommen = useRef(positionen)
  // Der Stand gilt sofort, nicht erst nach dem nächsten Rendern: Aufgaben in
  // der Schlange lesen ihn, bevor React neu gezeichnet hat.
  const stand = useRef(zeilen)
  const setze = useCallback((neu: BelegPosition[] | ((alt: BelegPosition[]) => BelegPosition[])) => {
    stand.current = typeof neu === 'function' ? neu(stand.current) : neu
    setZeilen(stand.current)
  }, [])

  // Server-Stand übernehmen, solange nichts Ungespeichertes offen ist und
  // nichts mehr unterwegs ist. Sonst beim nächsten Rendern.
  useEffect(() => {
    if (positionen !== uebernommen.current && geaendert.current.size === 0 && laufend.current === 0) {
      uebernommen.current = positionen
      setze(geordnet(positionen))
    }
  })

  const einreihen = useCallback(
    (aufgabe: () => Promise<unknown>) => {
      laufend.current += 1
      schlange.current = schlange.current.then(aufgabe).then(
        () => {
          laufend.current -= 1
          onGespeichert()
        },
        (e: unknown) => {
          laufend.current -= 1
          toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen')
        },
      )
      return schlange.current
    },
    [onGespeichert],
  )

  /**
   * Nur die Felder, die der Editor schreiben darf. Die Zeilen aus der Datenbank
   * tragen mehr (betrieb_id, die berechnete Spalte gesamt_cents), und die
   * würde die API beim Zurückschreiben ablehnen.
   */
  const schreibbar = useCallback(
    (z: BelegPosition): PositionAenderung => ({
      sortierung: z.sortierung,
      eltern_id: z.eltern_id ?? null,
      art: z.art,
      kurztext: z.kurztext,
      langtext: z.langtext,
      menge: z.menge,
      einheit: z.einheit,
      einzelpreis_cents: z.einzelpreis_cents,
      rabatt_prozent: z.rabatt_prozent,
      ust_satz: z.ust_satz,
      leistungsart: z.leistungsart,
      katalog_id: z.katalog_id,
      ...(mitOptional ? { optional: Boolean(z.optional), alternativ: Boolean(z.optional && z.alternativ) } : {}),
      ...(kalkulation ? { ek_cents: z.ek_cents ?? null, aufschlag_prozent: z.aufschlag_prozent ?? null, minuten: z.minuten ?? null } : {}),
    }),
    [mitOptional, kalkulation],
  )

  const speichern = useCallback(
    (id: string) => {
      if (!geaendert.current.has(id)) return
      geaendert.current.delete(id)
      const z = stand.current.find((x) => x.id === id)
      if (!z) return
      const werte = schreibbar(z)
      void einreihen(async () => {
        try {
          await api.aendern(id, werte)
        } catch (e) {
          // Beim nächsten Verlassen der Zeile noch einmal versuchen.
          if (stand.current.some((x) => x.id === id)) geaendert.current.add(id)
          throw e
        }
      })
    },
    [api, einreihen, schreibbar],
  )

  /** Reiht alles Ungespeicherte ein. Was danach in die Schlange kommt, sieht den gespeicherten Stand. */
  const allesEinreihen = useCallback(() => {
    for (const id of [...geaendert.current]) speichern(id)
  }, [speichern])

  const sichern = useCallback(async () => {
    allesEinreihen()
    await schlange.current
  }, [allesEinreihen])

  useImperativeHandle(ref, () => ({ sichern }), [sichern])
  useEffect(() => () => void sichern(), [sichern])

  const aendern = (id: string, werte: PositionAenderung) => {
    geaendert.current.add(id)
    // Bedarf und Alternativ gelten für alles unter der Position.
    const erben = 'optional' in werte || 'alternativ' in werte
    setze((alt) =>
      alt.map((z) => (z.id === id ? { ...z, ...werte } : erben && z.eltern_id === id ? { ...z, optional: werte.optional, alternativ: werte.alternativ } : z)),
    )
  }

  /** Umbau der Reihenfolge: lokal sofort, in der Datenbank nur was sich geändert hat. */
  function umbauen(plan: (jetzt: BelegPosition[]) => BelegPosition[] | null) {
    allesEinreihen()
    void einreihen(async () => {
      const jetzt = stand.current
      const ziel = plan(jetzt)
      if (!ziel) return
      const neu = durchnummeriert(ziel)
      setze(neu)
      try {
        await Promise.all(ordnungsAenderungen(jetzt, neu).map((a) => api.aendern(a.id, a.werte)))
      } catch (e) {
        // Zurück auf den Stand davor und neu laden, falls ein Teil schon durch ist.
        setze(jetzt)
        onGespeichert()
        throw e
      }
    })
  }

  /** Legt eine Zeile an der Stelle an. Die Zeilen dahinter rücken eine Nummer weiter. Nur in der Schlange aufrufen. */
  async function anlegenAn(stelle: number, werte: PositionAenderung): Promise<BelegPosition> {
    const jetzt = stand.current
    if (stelle >= jetzt.length) {
      const sortierung = jetzt.reduce((max, z) => Math.max(max, z.sortierung), 0) + 1
      const neu = await api.anlegen({ ust_satz: standardUst, ...werte, sortierung })
      setze((alt) => [...alt, neu])
      return neu
    }
    const mitLuecke = durchnummeriert(jetzt, stelle)
    setze(mitLuecke)
    await Promise.all(ordnungsAenderungen(jetzt, mitLuecke).map((a) => api.aendern(a.id, a.werte)))
    const neu = await api.anlegen({ ust_satz: standardUst, ...werte, sortierung: stelle + 1 })
    setze((alt) => [...alt.slice(0, stelle), neu, ...alt.slice(stelle)])
    return neu
  }

  /** Eine leere neue Zeile bekommt den Fokus: Der Nutzer will gleich lostippen. */
  function fokusAuf(id: string) {
    window.setTimeout(() => document.querySelector<HTMLInputElement>(`[data-zeile="${id}"] input`)?.focus(), 50)
  }

  /** Neue Zeile am Ende oder, mit `unterId`, als letzte Unterposition dieser Position. */
  function hinzufuegen(werte: PositionAenderung, unterId?: string) {
    allesEinreihen()
    return einreihen(async () => {
      if (!unterId) {
        const neu = await anlegenAn(stand.current.length, werte)
        if (!werte.kurztext) fokusAuf(neu.id)
        return neu
      }
      const oben = stand.current.find((z) => z.id === unterId)
      if (!oben) return
      const neu = await anlegenAn(blockEnde(stand.current, unterId), { ...werte, ust_satz: oben.ust_satz, eltern_id: unterId })
      if (!werte.kurztext) fokusAuf(neu.id)
      // Die Position darüber hat ab jetzt keinen eigenen Preis mehr.
      setze((alt) => alt.map((z) => (z.id === unterId ? { ...z, einzelpreis_cents: 0 } : z)))
    })
  }

  function mehrereHinzufuegen(liste: PositionAenderung[]) {
    allesEinreihen()
    return einreihen(async () => {
      for (const werte of liste) await anlegenAn(stand.current.length, werte)
    })
  }

  function entfernen(id: string) {
    return einreihen(async () => {
      const weg = new Set([id, ...stand.current.filter((z) => z.eltern_id === id).map((z) => z.id)])
      for (const x of weg) geaendert.current.delete(x)
      setze((alt) => alt.filter((z) => !weg.has(z.id)))
      await api.loeschen(id)
    })
  }

  /**
   * Kopie einer Zeile. Eine Position nimmt ihre Unterpositionen mit, die Kopie
   * steht am Ende. Eine Unterposition bleibt unter ihrer Position.
   */
  function duplizieren(id: string) {
    allesEinreihen()
    void einreihen(async () => {
      const z = stand.current.find((x) => x.id === id)
      if (!z) return
      const kopie = ({ sortierung: _s, eltern_id: _e, ...rest }: PositionAenderung, quelle: BelegPosition): PositionAenderung => ({
        ...rest,
        // Der Bezug zur Angebotsposition wandert mit: Die Kopie rechnet dieselbe Leistung ab.
        ...(quelle.angebot_position_id ? { angebot_position_id: quelle.angebot_position_id } : {}),
      })
      if (z.eltern_id) {
        await anlegenAn(blockEnde(stand.current, z.eltern_id), { ...kopie(schreibbar(z), z), eltern_id: z.eltern_id })
        return
      }
      const unter = stand.current.filter((x) => x.eltern_id === id)
      const kopf = await anlegenAn(stand.current.length, kopie(schreibbar(z), z))
      for (const u of unter) await anlegenAn(stand.current.length, { ...kopie(schreibbar(u), u), eltern_id: kopf.id })
    })
  }

  // --- Nachlass auf den Beleg ------------------------------------------------
  const [rabatt, setRabatt] = useState(rabattProzent ?? 0)
  const [rabattOffen, setRabattOffen] = useState(false)
  useEffect(() => setRabatt(rabattProzent ?? 0), [rabattProzent])
  const rabattAenderbar = Boolean(onRabatt) && !gesperrt
  const rabattFertig = () => {
    const wert = Math.round(Math.min(100, Math.max(0, rabatt)) * 100) / 100
    setRabatt(wert)
    if (wert === 0) setRabattOffen(false)
    if (wert !== (rabattProzent ?? 0)) onRabatt?.(wert)
  }

  const summen = useMemo(() => belegSummen(zeilen, rabatt), [zeilen, rabatt])
  const nummeriert = useMemo(() => nummerieren(zeilen), [zeilen])
  const unter = useMemo(() => unterSummen(zeilen), [zeilen])
  const letzteUnter = useMemo(() => {
    // Hinter der letzten Unterposition jeder Position steht der Knopf für die nächste.
    const letzte = new Map<string, string>()
    for (const z of zeilen) if (z.eltern_id) letzte.set(z.id, z.eltern_id)
    const ende = new Set<string>()
    zeilen.forEach((z, i) => {
      if (z.eltern_id && zeilen[i + 1]?.eltern_id !== z.eltern_id) ende.add(z.id)
    })
    return ende
  }, [zeilen])
  const neuePosition: PositionAenderung = { art: 'position', kurztext: '', menge: 1, einheit: 'Stk', einzelpreis_cents: 0 }
  const bausteinZeile = bausteinFuer ? zeilen.find((z) => z.id === bausteinFuer) : undefined
  const zeigtNachlass = rabatt > 0 || (rabattAenderbar && rabattOffen)

  return (
    <div>
      {zeilen.length === 0 ? (
        <p className="px-5 py-8 text-center text-grau">Noch keine Positionen. Füge die erste Leistung hinzu oder hol sie aus dem Katalog.</p>
      ) : (
        <div className="divide-y divide-linie">
          {nummeriert.map(({ zeile: z, nummer }) => (
            <div key={z.id}>
              <Zeile
                z={z}
                nummer={nummer}
                gesperrt={gesperrt}
                mitOptional={mitOptional}
                kalkulation={kalkulation}
                mitBausteinen={textbausteine !== undefined}
                summeUnter={unter.get(z.id)}
                moeglich={() => ({
                  hoch: verschoben(stand.current, z.id, -1) !== null,
                  runter: verschoben(stand.current, z.id, 1) !== null,
                  ein: eingerueckt(stand.current, z.id) !== null,
                  aus: ausgerueckt(stand.current, z.id) !== null,
                })}
                onAendern={(werte) => aendern(z.id, werte)}
                onVerlassen={() => speichern(z.id)}
                onLoeschen={() => (unter.has(z.id) ? setZuLoeschen(z) : void entfernen(z.id))}
                onHoch={() => umbauen((jetzt) => verschoben(jetzt, z.id, -1))}
                onRunter={() => umbauen((jetzt) => verschoben(jetzt, z.id, 1))}
                onEinruecken={() => umbauen((jetzt) => eingerueckt(jetzt, z.id))}
                onAusruecken={() => umbauen((jetzt) => ausgerueckt(jetzt, z.id))}
                onUnterposition={() => void hinzufuegen(neuePosition, z.id)}
                onDuplizieren={() => duplizieren(z.id)}
                onBaustein={() => setBausteinFuer(z.id)}
              />
              {!gesperrt && z.eltern_id && letzteUnter.has(z.id) && (
                <div className="border-t border-linie/60 py-1.5 pl-12 pr-4 sm:pl-16">
                  <Knopf variante="still" groesse="klein" className="text-grau" onClick={() => void hinzufuegen(neuePosition, z.eltern_id!)}>
                    <Plus className="h-3.5 w-3.5" />
                    Unterposition
                  </Knopf>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!gesperrt && (
        <div className="flex flex-wrap gap-2 border-t border-linie p-4">
          <Knopf variante="sekundaer" onClick={() => void hinzufuegen(neuePosition)}>
            <Plus className="h-4 w-4" />
            Position
          </Knopf>
          <Knopf variante="sekundaer" onClick={() => setKatalogOffen(true)}>
            <BookOpen className="h-4 w-4" />
            Aus Katalog
          </Knopf>
          {mitSets && (
            <Knopf variante="sekundaer" onClick={() => setSetsOffen(true)}>
              <Layers className="h-4 w-4" />
              Leistungs-Set
            </Knopf>
          )}
          <Knopf variante="still" onClick={() => void hinzufuegen({ art: 'titel', kurztext: '' })}>
            <Heading className="h-4 w-4" />
            Titel
          </Knopf>
          <Knopf variante="still" onClick={() => void hinzufuegen({ art: 'text', kurztext: '' })}>
            <Text className="h-4 w-4" />
            Textzeile
          </Knopf>
        </div>
      )}

      <div className="flex flex-col items-end gap-2 border-t border-linie p-5">
        <dl className="grid w-full max-w-xs grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1.5" data-testid="editor-summen">
          {zeigtNachlass && (
            <>
              <dt className="text-grau">Summe Positionen</dt>
              <dd className="zahl text-right">{euro(summen.positionen)}</dd>
              <dt className="flex items-center gap-2 text-grau">
                Nachlass
                {rabattAenderbar ? (
                  <>
                    <MengeEingabe
                      wert={rabatt || null}
                      placeholder="0"
                      onWert={(w) => setRabatt(Math.max(0, w ?? 0))}
                      onBlur={rabattFertig}
                      autoFocus={rabattOffen && rabatt === 0}
                      className="h-8 w-16 px-2"
                      aria-label="Nachlass auf den Beleg in Prozent"
                    />
                    %
                  </>
                ) : (
                  <span className="zahl">{mengeText(rabatt)} %</span>
                )}
              </dt>
              <dd className="zahl text-right">{euro(-summen.rabatt)}</dd>
            </>
          )}
          {summenzeilen(summen).map((s) =>
            s.art === 'netto' ? (
              <div key="netto" className="contents">
                <dt className="text-grau">Netto</dt>
                <dd className="zahl text-right">{euro(s.cents)}</dd>
              </div>
            ) : s.art === 'ust' ? (
              <div key={`ust-${s.prozent}`} className="contents">
                <dt className="text-grau">USt {s.prozent} %</dt>
                <dd className="zahl text-right">{euro(s.cents)}</dd>
              </div>
            ) : (
              <div key="brutto" className="contents">
                <dt className="border-t border-linie-stark pt-2 font-semibold">Gesamt</dt>
                <dd className="zahl border-t border-linie-stark pt-2 text-right text-lg font-medium">{euro(s.cents)}</dd>
              </div>
            ),
          )}
        </dl>
        {rabattAenderbar && !zeigtNachlass && (
          <Knopf variante="still" groesse="klein" className="text-grau" onClick={() => setRabattOffen(true)}>
            Nachlass auf alles geben
          </Knopf>
        )}
      </div>

      <KatalogDialog offen={katalogOffen} onOffen={setKatalogOffen} onGewaehlt={(k) => void hinzufuegen(positionAusKatalog(k, standardUst))} />
      {mitSets && (
        <SetDialog
          offen={setsOffen}
          onOffen={setSetsOffen}
          onGewaehlt={(set) => {
            const liste = positionenAusSet(set, standardUst)
            const ausgelassen = set.katalog_set_positionen.length - liste.length
            void mehrereHinzufuegen(liste)
            toast.success(
              `„${set.bezeichnung}“ eingefügt: ${liste.length} ${liste.length === 1 ? 'Position' : 'Positionen'}` +
                (ausgelassen > 0 ? `. ${ausgelassen} inaktive ${ausgelassen === 1 ? 'Leistung' : 'Leistungen'} ausgelassen.` : ''),
            )
          }}
        />
      )}
      {textbausteine && (
        <BausteinDialog
          offen={bausteinZeile !== undefined}
          onOffen={(o) => !o && setBausteinFuer(null)}
          titel="Textbaustein für die Beschreibung"
          bausteine={textbausteine}
          vorhanden={Boolean(bausteinZeile?.langtext?.trim())}
          onGewaehlt={(text, modus) => {
            if (!bausteinZeile) return
            aendern(bausteinZeile.id, { langtext: bausteinEinsetzen(bausteinZeile.langtext, text, modus, '\n') })
            speichern(bausteinZeile.id)
          }}
        />
      )}
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(o) => !o && setZuLoeschen(null)}
        titel="Position mit Unterpositionen löschen?"
        text={`„${zuLoeschen?.kurztext || 'Position'}“ wird mit allem gelöscht, was darunter steht.`}
        aktion="Löschen"
        gefahr
        onBestaetigt={() => {
          if (zuLoeschen) void entfernen(zuLoeschen.id)
          setZuLoeschen(null)
        }}
      />
    </div>
  )
})

interface Moeglich {
  hoch: boolean
  runter: boolean
  ein: boolean
  aus: boolean
}

interface ZeileProps {
  z: BelegPosition
  nummer: string
  gesperrt?: boolean
  mitOptional?: boolean
  kalkulation?: KalkulationVorgaben
  mitBausteinen: boolean
  /** Summe der Unterpositionen, wenn die Zeile welche hat. */
  summeUnter: number | undefined
  /** Was im Menü gerade geht. Wird erst gefragt, wenn das Menü aufgeht. */
  moeglich: () => Moeglich
  onAendern: (werte: PositionAenderung) => void
  onVerlassen: () => void
  onLoeschen: () => void
  onHoch: () => void
  onRunter: () => void
  onEinruecken: () => void
  onAusruecken: () => void
  onUnterposition: () => void
  onDuplizieren: () => void
  onBaustein: () => void
}

function Zeile(props: ZeileProps) {
  const { z, nummer, gesperrt, mitOptional, kalkulation, summeUnter, onAendern, onVerlassen } = props
  const [langtextOffen, setLangtextOffen] = useState(Boolean(z.langtext))
  const [kalkOffen, setKalkOffen] = useState(false)
  const istUnter = Boolean(z.eltern_id)
  const hatUnter = summeUnter !== undefined
  // Kommt Text von außen dazu (Textbaustein), geht das Feld mit auf.
  useEffect(() => {
    if (z.langtext) setLangtextOffen(true)
  }, [z.langtext])
  const verlassen = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) onVerlassen()
  }

  const menue = !gesperrt && (
    <Menue
      ausloeser={
        <Knopf variante="still" groesse="klein" className="w-8 shrink-0 px-0" aria-label="Zeile bearbeiten">
          <MoreHorizontal className="h-4 w-4" />
        </Knopf>
      }
    >
      <ZeilenMenue {...props} langtextOffen={langtextOffen} onLangtext={() => setLangtextOffen(true)} />
    </Menue>
  )

  if (z.art !== 'position') {
    return (
      <div onBlur={verlassen} data-zeile={z.id} className={cn('flex items-center gap-2 py-2 pr-4', istUnter ? 'pl-8 sm:pl-12' : 'pl-4', z.art === 'titel' && 'bg-beton/70')}>
        <span className="zahl w-10 shrink-0 text-sm text-grau">{nummer}</span>
        <Eingabe
          value={z.kurztext}
          disabled={gesperrt}
          onChange={(e) => onAendern({ kurztext: e.target.value })}
          placeholder={z.art === 'titel' ? 'Titel, z. B. Malerarbeiten Wohnzimmer' : 'Freier Text zwischen den Positionen'}
          className={cn(z.art === 'titel' && 'font-semibold')}
          aria-label={z.art === 'titel' ? 'Titel' : 'Textzeile'}
        />
        {menue}
      </div>
    )
  }

  const vorschlag = kalkulation ? preisAusKalkulation({ ...z, aufschlag_prozent: z.aufschlag_prozent ?? kalkulation.aufschlagProzent }, kalkulation.verrechnungssatzCents) : null

  return (
    <div
      onBlur={verlassen}
      data-zeile={z.id}
      data-position={nummer}
      className={cn('@container flex items-start gap-2 py-3 pr-4', istUnter ? 'pl-8 sm:pl-12' : 'pl-4', z.optional && 'bg-hinweis-tint/40')}
    >
      <span className={cn('zahl flex h-10 shrink-0 items-center text-sm text-grau', istUnter ? 'w-11' : 'w-9')}>{nummer}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Eingabe
          value={z.kurztext}
          disabled={gesperrt}
          onChange={(e) => onAendern({ kurztext: e.target.value })}
          placeholder={istUnter ? 'Was gehört dazu?' : 'Was wird gemacht?'}
          className={cn(hatUnter && 'font-semibold')}
          aria-label="Leistung"
        />
        {langtextOffen && (
          <Textfeld
            rows={2}
            value={z.langtext ?? ''}
            disabled={gesperrt}
            onChange={(e) => onAendern({ langtext: e.target.value || null })}
            placeholder="Beschreibung, Material, Ausführung"
            className="text-sm"
            aria-label="Beschreibung"
          />
        )}
        {hatUnter ? (
          // Der Preis steht in den Unterpositionen, hier nur ihre Summe.
          <div className="flex items-center justify-between gap-3 rounded-knopf bg-beton/70 px-3 py-2">
            <span className="text-sm text-grau">Summe der Unterpositionen</span>
            <span className={cn('zahl font-medium', z.optional && 'text-grau line-through decoration-grau-hell')} data-testid="summe-unter">
              {euro(summeUnter)}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.4fr)]">
            <Zelle label="Menge">
              <MengeEingabe wert={z.menge} disabled={gesperrt} onWert={(w) => onAendern({ menge: w ?? 0 })} aria-label="Menge" />
            </Zelle>
            <Zelle label="Einheit">
              <Auswahl value={z.einheit} disabled={gesperrt} onChange={(e) => onAendern({ einheit: e.target.value })} className="px-2" aria-label="Einheit">
                {(EINHEITEN as readonly string[]).includes(z.einheit) ? null : <option value={z.einheit}>{z.einheit}</option>}
                {EINHEITEN.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </Auswahl>
            </Zelle>
            <Zelle label="Einzelpreis">
              <BetragEingabe wert={z.einzelpreis_cents} disabled={gesperrt} onWert={(w) => onAendern({ einzelpreis_cents: w ?? 0 })} aria-label="Einzelpreis netto" />
            </Zelle>
            <Zelle label="Rabatt %">
              <MengeEingabe
                wert={z.rabatt_prozent || null}
                disabled={gesperrt}
                placeholder="0"
                onWert={(w) => onAendern({ rabatt_prozent: Math.min(100, Math.max(0, w ?? 0)) })}
                aria-label="Rabatt in Prozent"
              />
            </Zelle>
            <Zelle label="USt">
              <Auswahl value={String(z.ust_satz)} disabled={gesperrt} onChange={(e) => onAendern({ ust_satz: Number(e.target.value) })} className="px-2" aria-label="Umsatzsteuer">
                {UST_SAETZE.map((s) => (
                  <option key={s} value={s}>
                    {s} %
                  </option>
                ))}
              </Auswahl>
            </Zelle>
            <Zelle label="Gesamt">
              <span className={cn('zahl flex h-10 items-center justify-end font-medium', z.optional && 'text-grau line-through decoration-grau-hell')}>{euro(positionSumme(z))}</span>
            </Zelle>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-grau">
          {!hatUnter && (
            <label className="inline-flex items-center gap-1.5">
              Art
              <select
                value={z.leistungsart}
                disabled={gesperrt}
                onChange={(e) => onAendern({ leistungsart: e.target.value as Enums['leistungsart'] })}
                className="rounded border border-linie bg-white px-1 py-0.5 text-graphit"
                aria-label="Art der Leistung"
              >
                {Object.entries(LEISTUNGSARTEN).map(([wert, label]) => (
                  <option key={wert} value={wert}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {mitOptional && !istUnter && (
            <label className="inline-flex items-center gap-1.5">
              Zählt als
              <select
                value={wertung(z)}
                disabled={gesperrt}
                onChange={(e) => {
                  const w = e.target.value as Wertung
                  onAendern({ optional: w !== 'normal', alternativ: w === 'alternativ' })
                }}
                className="rounded border border-linie bg-white px-1 py-0.5 text-graphit"
                aria-label="Zählt als"
              >
                <option value="normal">Position</option>
                <option value="bedarf">Bedarf</option>
                <option value="alternativ">Alternativ</option>
              </select>
            </label>
          )}
          {mitOptional && z.optional && (
            <span>
              {istUnter ? `${z.alternativ ? 'Alternativ' : 'Bedarf'} wie die Position darüber, ` : ''}zählt nicht zur Summe
            </span>
          )}
          {kalkulation && !hatUnter && (
            <button
              type="button"
              onClick={() => setKalkOffen((o) => !o)}
              aria-expanded={kalkOffen}
              className="inline-flex items-center gap-1 rounded font-semibold text-graphit hover:text-signal-hover"
            >
              <Calculator className="h-3.5 w-3.5" strokeWidth={1.7} />
              Kalkulation
              {vorschlag !== null && !kalkOffen && <span className="zahl font-normal text-grau">{euro(vorschlag)}</span>}
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', kalkOffen && 'rotate-180')} />
            </button>
          )}
        </div>
        {kalkulation && !hatUnter && kalkOffen && (
          <Kalkulation
            z={z}
            vorgaben={kalkulation}
            vorschlag={vorschlag}
            gesperrt={gesperrt}
            onAendern={onAendern}
            onUebernehmen={(werte) => {
              onAendern(werte)
              onVerlassen()
            }}
          />
        )}
      </div>
      {menue}
    </div>
  )
}

/** Inhalt des Zeilenmenüs. Eigene Komponente, damit `moeglich` erst läuft, wenn das Menü offen ist. */
function ZeilenMenue({
  z,
  mitBausteinen,
  summeUnter,
  moeglich,
  onHoch,
  onRunter,
  onEinruecken,
  onAusruecken,
  onUnterposition,
  onDuplizieren,
  onBaustein,
  onLoeschen,
  langtextOffen,
  onLangtext,
}: ZeileProps & { langtextOffen: boolean; onLangtext: () => void }) {
  const geht = moeglich()
  const istUnter = Boolean(z.eltern_id)
  return (
    <>
      <MenuePunkt icon={ArrowUp} disabled={!geht.hoch} onSelect={onHoch}>
        Nach oben
      </MenuePunkt>
      <MenuePunkt icon={ArrowDown} disabled={!geht.runter} onSelect={onRunter}>
        Nach unten
      </MenuePunkt>
      {istUnter ? (
        <MenuePunkt icon={IndentDecrease} disabled={!geht.aus} onSelect={onAusruecken}>
          Ausrücken
        </MenuePunkt>
      ) : (
        z.art !== 'titel' &&
        summeUnter === undefined && (
          <MenuePunkt icon={IndentIncrease} disabled={!geht.ein} onSelect={onEinruecken}>
            Einrücken
          </MenuePunkt>
        )
      )}
      {z.art === 'position' && !istUnter && (
        <MenuePunkt icon={ListPlus} onSelect={onUnterposition}>
          Unterposition hinzufügen
        </MenuePunkt>
      )}
      <MenuePunkt icon={Copy} onSelect={onDuplizieren}>
        Duplizieren
      </MenuePunkt>
      {z.art === 'position' && !langtextOffen && (
        <MenuePunkt icon={Text} onSelect={onLangtext}>
          Beschreibung ergänzen
        </MenuePunkt>
      )}
      {z.art === 'position' && mitBausteinen && (
        <MenuePunkt icon={Quote} onSelect={onBaustein}>
          Textbaustein einfügen
        </MenuePunkt>
      )}
      <MenueTrenner />
      <MenuePunkt icon={Trash2} gefahr onSelect={onLoeschen}>
        Löschen
      </MenuePunkt>
    </>
  )
}

/**
 * Kalkulation einer Position: Einkauf mit Aufschlag plus Arbeitszeit zum
 * Verrechnungssatz ergibt einen Preisvorschlag. Der Einzelpreis bleibt frei.
 */
function Kalkulation({
  z,
  vorgaben,
  vorschlag,
  gesperrt,
  onAendern,
  onUebernehmen,
}: {
  z: BelegPosition
  vorgaben: KalkulationVorgaben
  vorschlag: number | null
  gesperrt?: boolean
  onAendern: (werte: PositionAenderung) => void
  onUebernehmen: (werte: PositionAenderung) => void
}) {
  const aufschlag = z.aufschlag_prozent ?? vorgaben.aufschlagProzent
  const material = preisAusKalkulation({ ek_cents: z.ek_cents ?? 0, aufschlag_prozent: aufschlag }, 0) ?? 0
  const lohn = preisAusKalkulation({ minuten: z.minuten ?? 0 }, vorgaben.verrechnungssatzCents) ?? 0
  return (
    <div className="rounded-kachel border border-linie bg-beton/50 p-3" data-testid="kalkulation">
      <div className="grid grid-cols-2 gap-2 @md:grid-cols-3">
        <Zelle label={`Einkauf je ${z.einheit}`}>
          <BetragEingabe wert={z.ek_cents ?? null} disabled={gesperrt} placeholder="0,00" onWert={(w) => onAendern({ ek_cents: w === null ? null : Math.max(0, w) })} aria-label="Einkauf je Einheit" />
        </Zelle>
        <Zelle label="Aufschlag %">
          <MengeEingabe
            wert={z.aufschlag_prozent ?? null}
            disabled={gesperrt}
            placeholder={mengeText(vorgaben.aufschlagProzent)}
            onWert={(w) => onAendern({ aufschlag_prozent: w === null ? null : Math.min(1000, Math.max(0, w)) })}
            aria-label="Aufschlag auf den Einkauf in Prozent"
          />
        </Zelle>
        <Zelle label={`Minuten je ${z.einheit}`}>
          <MengeEingabe
            wert={z.minuten ?? null}
            disabled={gesperrt}
            placeholder="0"
            onWert={(w) => onAendern({ minuten: w === null ? null : Math.max(0, w) })}
            aria-label="Arbeitszeit in Minuten je Einheit"
          />
        </Zelle>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        {vorschlag === null ? (
          <span className="text-grau">Trag Einkauf oder Arbeitszeit ein, dann rechnet Polier dir den Preis aus.</span>
        ) : (
          <>
            <span className="text-grau">
              Material <span className="zahl">{euro(material)}</span> + Lohn <span className="zahl">{euro(lohn)}</span>
              <span className="max-sm:hidden"> (bei {euro(vorgaben.verrechnungssatzCents)} je Stunde)</span>
            </span>
            <span className="flex flex-wrap items-center gap-3">
              <span>
                Preisvorschlag{' '}
                <span className="zahl font-semibold text-graphit" data-testid="preisvorschlag">
                  {euro(vorschlag)}
                </span>
              </span>
              {!gesperrt && (
                <Knopf
                  variante="sekundaer"
                  groesse="klein"
                  disabled={vorschlag === z.einzelpreis_cents}
                  // Der Aufschlag, mit dem gerechnet wurde, bleibt an der Position stehen.
                  onClick={() => onUebernehmen({ einzelpreis_cents: vorschlag, ...(z.ek_cents != null ? { aufschlag_prozent: aufschlag } : {}) })}
                >
                  Preis übernehmen
                </Knopf>
              )}
            </span>
          </>
        )}
      </div>
    </div>
  )
}

function Zelle({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="eyebrow mb-0.5 block truncate">{label}</span>
      {children}
    </div>
  )
}

function KatalogDialog({ offen, onOffen, onGewaehlt }: { offen: boolean; onOffen: (o: boolean) => void; onGewaehlt: (k: KatalogPosition) => void }) {
  const { data: katalog = [], isPending } = useQuery({ ...katalogAbfrage(), enabled: offen })
  const [suche, setSuche] = useState('')
  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return begriff ? katalog.filter((k) => [k.kurztext, k.nummer, k.kategorie, k.langtext].some((w) => w?.toLowerCase().includes(begriff))) : katalog
  }, [katalog, suche])

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Aus dem Katalog" beschreibung="Ein Klick übernimmt die Leistung als Position." breite="breit">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
        <Eingabe autoFocus value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Leistung suchen" className="pl-9" aria-label="Katalog durchsuchen" />
      </div>
      {isPending ? (
        <p className="py-6 text-center text-grau">Lädt …</p>
      ) : gefiltert.length === 0 ? (
        <p className="py-6 text-center text-grau">
          {katalog.length === 0 ? 'Dein Katalog ist noch leer. Unter „Katalog“ legst du ihn an.' : 'Nichts gefunden.'}
        </p>
      ) : (
        <ul className="-mx-2 max-h-[50vh] divide-y divide-linie overflow-y-auto">
          {gefiltert.map((k) => (
            <li key={k.id}>
              <button
                onClick={() => {
                  onGewaehlt(k)
                  toast.success(`„${k.kurztext}“ übernommen`)
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-beton"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{k.kurztext}</span>
                  <span className="block truncate text-sm text-grau">{[k.kategorie, LEISTUNGSARTEN[k.leistungsart]].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="zahl shrink-0 text-right">
                  {euro(k.preis_cents)}
                  <span className="block text-xs text-grau">je {k.einheit}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

function SetDialog({ offen, onOffen, onGewaehlt }: { offen: boolean; onOffen: (o: boolean) => void; onGewaehlt: (set: KatalogSetMitPositionen) => void }) {
  const { data: sets = [], isPending } = useQuery({ ...katalogSetsAbfrage(), enabled: offen })
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Leistungs-Set einfügen" beschreibung="Ein Klick legt alle Leistungen des Sets mit ihren Mengen als Positionen an." breite="breit">
      {isPending ? (
        <p className="py-6 text-center text-grau">Lädt …</p>
      ) : sets.length === 0 ? (
        <p className="py-6 text-center text-grau">Noch kein Set. Unter „Katalog“ stellst du Leistungen zu Sets zusammen, etwa „Zimmer streichen“.</p>
      ) : (
        <ul className="-mx-2 max-h-[60vh] divide-y divide-linie overflow-y-auto">
          {sets.map((set) => {
            const eintraege = setEintraege(set)
            return (
              <li key={set.id}>
                <button
                  disabled={eintraege.length === 0}
                  onClick={() => {
                    onGewaehlt(set)
                    onOffen(false)
                  }}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-beton disabled:opacity-50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{set.bezeichnung}</span>
                    <span className="block text-sm text-grau">
                      {eintraege.length === 0
                        ? 'Keine aktive Leistung im Set'
                        : eintraege.map((e) => `${mengeText(e.menge)} ${e.katalog.einheit} ${e.katalog.kurztext}`).join(' · ')}
                    </span>
                  </span>
                  <span className="zahl shrink-0 text-right">
                    {euro(setSumme(set))}
                    <span className="block text-xs text-grau">
                      {eintraege.length} {eintraege.length === 1 ? 'Leistung' : 'Leistungen'}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Dialog>
  )
}
