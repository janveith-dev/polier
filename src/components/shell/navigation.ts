import type { LinkProps } from '@tanstack/react-router'
import {
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  Clock,
  FileText,
  Filter,
  HardHat,
  LayoutDashboard,
  ListChecks,
  Receipt,
  Ruler,
  Settings,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { Rolle } from '#/lib/kontext'

export interface NavPunkt {
  zu: NonNullable<LinkProps['to']>
  label: string
  icon: LucideIcon
  rollen: readonly Rolle[]
}

export interface NavGruppe {
  titel: string
  punkte: NavPunkt[]
}

const ALLE = ['admin', 'buero', 'monteur'] as const
const BUERO = ['admin', 'buero'] as const

export const NAVIGATION: NavGruppe[] = [
  {
    titel: 'Start',
    punkte: [
      { zu: '/meine-woche', label: 'Meine Woche', icon: CalendarCheck, rollen: ['monteur'] },
      { zu: '/dashboard', label: 'Übersicht', icon: LayoutDashboard, rollen: BUERO },
    ],
  },
  {
    titel: 'Vertrieb',
    punkte: [
      { zu: '/pipeline', label: 'Anfragen', icon: Filter, rollen: BUERO },
      { zu: '/angebote', label: 'Angebote', icon: FileText, rollen: BUERO },
      { zu: '/kunden', label: 'Kunden', icon: Users, rollen: ALLE },
      { zu: '/katalog', label: 'Leistungen', icon: ClipboardList, rollen: BUERO },
    ],
  },
  {
    titel: 'Baustelle',
    punkte: [
      { zu: '/auftraege', label: 'Aufträge', icon: HardHat, rollen: ALLE },
      { zu: '/planung', label: 'Plantafel', icon: CalendarRange, rollen: ALLE },
      { zu: '/aufmass', label: 'Aufmaß', icon: Ruler, rollen: ALLE },
      { zu: '/zeiterfassung', label: 'Zeiten', icon: Clock, rollen: ALLE },
    ],
  },
  {
    titel: 'Kaufmännisch',
    punkte: [{ zu: '/rechnungen', label: 'Rechnungen', icon: Receipt, rollen: BUERO }],
  },
  {
    titel: 'Service',
    punkte: [
      { zu: '/wartung', label: 'Wartung', icon: Wrench, rollen: ALLE },
      { zu: '/aufgaben', label: 'Nachfassen', icon: ListChecks, rollen: BUERO },
    ],
  },
  {
    titel: 'System',
    punkte: [{ zu: '/einstellungen', label: 'Einstellungen', icon: Settings, rollen: ['admin'] }],
  },
]

/** Untere Leiste auf dem Handy: die vier häufigsten Ziele je Rolle. */
export function leistenPunkte(rolle: Rolle): NavPunkt[] {
  const alle = NAVIGATION.flatMap((g) => g.punkte)
  const ziele: NavPunkt['zu'][] =
    rolle === 'monteur' ? ['/meine-woche', '/auftraege', '/aufmass', '/zeiterfassung'] : ['/dashboard', '/angebote', '/auftraege', '/rechnungen']
  return ziele.map((z) => alle.find((p) => p.zu === z)!).filter(Boolean)
}
