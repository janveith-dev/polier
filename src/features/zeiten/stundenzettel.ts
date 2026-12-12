import { parseISO } from 'date-fns'
import { isoDatum } from '#/lib/format'
import { zeitStatus, type ZeitStatus } from './freigabe'

// Der Stundenzettel einer Person für einen Zeitraum: eine Zeile je Eintrag,
// nach Tag sortiert, mit Tagessumme, wenn an einem Tag mehrfach gestempelt wurde.

export interface StundenzettelEintrag {
  id: string
  beginn: string
  ende: string | null
  pause_minuten: number
  minuten: number | null
  taetigkeit: string | null
  status: string
  auftraege: { nummer: string | null; titel: string } | null
}

export interface StundenzettelZeile {
  id: string
  /** Kalendertag in Ortszeit, yyyy-MM-dd */
  tag: string
  /** Das Datum steht nur in der ersten Zeile eines Tages. */
  ersteDesTages: boolean
  beginn: string
  ende: string
  pause_minuten: number
  minuten: number
  auftrag: string
  taetigkeit: string
  status: ZeitStatus
  /** Summe des Tages, an seiner letzten Zeile und nur bei mehreren Einträgen. */
  tagMinuten: number | null
}

export interface Stundenzettel {
  zeilen: StundenzettelZeile[]
  minuten: number
  freigegebenMinuten: number
  /** Tage, an denen gearbeitet wurde */
  tage: number
  /** Laufende Uhren im Zeitraum. Sie stehen nicht auf dem Zettel. */
  laufend: number
}

export function stundenzettel(eintraege: readonly StundenzettelEintrag[]): Stundenzettel {
  const fertig = eintraege
    .filter((e): e is StundenzettelEintrag & { ende: string } => e.ende !== null)
    .slice()
    .sort((a, b) => new Date(a.beginn).getTime() - new Date(b.beginn).getTime() || a.id.localeCompare(b.id))

  const zeilen: StundenzettelZeile[] = fertig.map((e) => ({
    id: e.id,
    tag: isoDatum(parseISO(e.beginn)),
    ersteDesTages: false,
    beginn: e.beginn,
    ende: e.ende,
    pause_minuten: e.pause_minuten,
    minuten: e.minuten ?? 0,
    auftrag: e.auftraege ? [e.auftraege.nummer, e.auftraege.titel].filter(Boolean).join(' · ') : '',
    taetigkeit: e.taetigkeit?.trim() ?? '',
    status: zeitStatus(e.status),
    tagMinuten: null,
  }))

  let tage = 0
  for (let i = 0; i < zeilen.length; ) {
    let ende = i
    let summe = 0
    while (ende < zeilen.length && zeilen[ende].tag === zeilen[i].tag) {
      summe += zeilen[ende].minuten
      ende += 1
    }
    zeilen[i].ersteDesTages = true
    if (ende - i > 1) zeilen[ende - 1].tagMinuten = summe
    tage += 1
    i = ende
  }

  return {
    zeilen,
    minuten: zeilen.reduce((s, z) => s + z.minuten, 0),
    freigegebenMinuten: zeilen.reduce((s, z) => s + (z.status === 'freigegeben' ? z.minuten : 0), 0),
    tage,
    laufend: eintraege.length - fertig.length,
  }
}

/** Suchparameter der Druckansicht: ein Datum als yyyy-MM-dd, sonst nichts. */
export function datumAusParameter(wert: unknown): string | undefined {
  if (typeof wert !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(wert)) return undefined
  return Number.isNaN(parseISO(wert).getTime()) ? undefined : wert
}
