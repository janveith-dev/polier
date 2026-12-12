import { CalendarOff, Thermometer, TreePalm, type LucideIcon } from 'lucide-react'
import type { Enums } from '#/lib/supabase'

// Urlaub, Krankheit und sonstige Abwesenheit auf der Plantafel: je Art ein
// eigenes Zeichen und ein eigener Ton. Die Beschriftung steht immer dabei,
// die Farbe allein soll nichts sagen müssen.

type Art = Enums['termin_art']
export type AbwesenheitsArt = 'urlaub' | 'krankheit' | 'abwesenheit'

export const ABWESENHEIT: Record<AbwesenheitsArt, { icon: LucideIcon; chip: string }> = {
  urlaub: { icon: TreePalm, chip: 'border border-dashed border-stahl/50 bg-stahl-tint text-graphit' },
  krankheit: { icon: Thermometer, chip: 'border border-dashed border-hinweis/60 bg-hinweis-tint text-graphit' },
  abwesenheit: { icon: CalendarOff, chip: 'border border-dashed border-linie-stark bg-beton text-grau' },
}

export function abwesenheit(art: Art): (typeof ABWESENHEIT)[AbwesenheitsArt] | null {
  return art === 'urlaub' || art === 'krankheit' || art === 'abwesenheit' ? ABWESENHEIT[art] : null
}

/** Urlaub und Krankheit: ganze Tage frei, ohne Auftrag, Fahrzeug und Ort. */
export function istFrei(art: Art): art is 'urlaub' | 'krankheit' {
  return art === 'urlaub' || art === 'krankheit'
}
