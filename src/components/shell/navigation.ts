import type { LinkProps } from '@tanstack/react-router'
import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  ClipboardCheck,
  CircleCheckBig,
  ClipboardList,
  Clock,
  FileInput,
  FileText,
  Filter,
  HardHat,
  Handshake,
  LayoutDashboard,
  Link2,
  ListChecks,
  Receipt,
  Route,
  Ruler,
  Settings,
  Smartphone,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Truck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { Rolle } from '#/lib/kontext'

export interface NavPunkt {
  zu: NonNullable<LinkProps['to']>
  label: string
  /** Kurzform für die untere Leiste auf dem Handy */
  kurz?: string
  icon: LucideIcon
  rollen: readonly Rolle[]
}

export interface NavGruppe {
  titel: string
  punkte: NavPunkt[]
}

const ALLE = ['admin', 'buero', 'monteur'] as const
const BUERO = ['admin', 'buero'] as const

// Gruppen und Reihenfolge wie im bisherigen Polier, damit sich niemand neu
// zurechtfinden muss. Was es hier noch nicht gibt, steht auch nicht im Menü.
export const NAVIGATION: NavGruppe[] = [
  {
    titel: 'Start',
    punkte: [
      { zu: '/dashboard', label: 'Dashboard', kurz: 'Start', icon: LayoutDashboard, rollen: ALLE },
      { zu: '/meine-woche', label: 'Meine Woche', kurz: 'Woche', icon: CalendarCheck, rollen: ['monteur'] },
    ],
  },
  {
    titel: 'Vertrieb',
    punkte: [
      { zu: '/pipeline', label: 'Pipeline', icon: Filter, rollen: BUERO },
      { zu: '/angebote', label: 'Angebote', icon: FileText, rollen: BUERO },
      { zu: '/kunden', label: 'Kunden', icon: Users, rollen: ALLE },
      { zu: '/objekte', label: 'Objekte', icon: Building2, rollen: ALLE },
    ],
  },
  {
    titel: 'Baustelle',
    punkte: [
      { zu: '/auftraege', label: 'Aufträge', icon: HardHat, rollen: ALLE },
      { zu: '/planung', label: 'Plantafel', icon: CalendarRange, rollen: ALLE },
      { zu: '/zeiterfassung', label: 'Zeiterfassung', kurz: 'Zeiten', icon: Clock, rollen: ALLE },
      { zu: '/aufmass', label: 'Aufmaß', icon: Ruler, rollen: ALLE },
      { zu: '/protokolle', label: 'Protokolle', icon: ClipboardCheck, rollen: ALLE },
      { zu: '/tagesrouten', label: 'Tagesrouten', icon: Route, rollen: ALLE },
      { zu: '/fahrzeuge', label: 'Fahrzeuge', icon: Truck, rollen: BUERO },
      { zu: '/subunternehmer', label: 'Subunternehmer', icon: Handshake, rollen: BUERO },
    ],
  },
  {
    titel: 'Kaufmännisch',
    punkte: [
      { zu: '/rechnungen', label: 'Rechnungen', icon: Receipt, rollen: BUERO },
      { zu: '/eingangsrechnungen', label: 'Eingangsrechnungen', icon: FileInput, rollen: BUERO },
      { zu: '/bestellungen', label: 'Bestellungen', icon: ShoppingCart, rollen: BUERO },
      { zu: '/katalog', label: 'Katalog', icon: ClipboardList, rollen: BUERO },
      { zu: '/auswertung', label: 'Auswertung', icon: BarChart3, rollen: BUERO },
    ],
  },
  {
    titel: 'Service',
    punkte: [
      { zu: '/wartung', label: 'Wartung', icon: Wrench, rollen: ALLE },
      { zu: '/gewaehrleistung', label: 'Gewährleistung', icon: ShieldCheck, rollen: BUERO },
      { zu: '/aufgaben', label: 'Nachfassen', icon: ListChecks, rollen: BUERO },
      { zu: '/bewertungen', label: 'Bewertungen', icon: Star, rollen: BUERO },
      { zu: '/online-termine', label: 'Online-Termine', kurz: 'Termine', icon: CalendarClock, rollen: BUERO },
      { zu: '/kundenlinks', label: 'Kundenlinks', icon: Link2, rollen: BUERO },
      { zu: '/regeln', label: 'Regeln', icon: SlidersHorizontal, rollen: BUERO },
      { zu: '/freigaben', label: 'Freigaben', icon: CircleCheckBig, rollen: BUERO },
    ],
  },
  {
    titel: 'System',
    punkte: [
      { zu: '/einstellungen', label: 'Einstellungen', icon: Settings, rollen: ['admin'] },
      { zu: '/app-installieren', label: 'App installieren', icon: Smartphone, rollen: ALLE },
    ],
  },
]

/** Untere Leiste auf dem Handy: die vier häufigsten Ziele je Rolle. Daneben steht „Menü“ für alles andere. */
export function leistenPunkte(rolle: Rolle): NavPunkt[] {
  const alle = NAVIGATION.flatMap((g) => g.punkte)
  const ziele: NavPunkt['zu'][] =
    rolle === 'monteur' ? ['/dashboard', '/meine-woche', '/auftraege', '/zeiterfassung'] : ['/dashboard', '/angebote', '/auftraege', '/rechnungen']
  return ziele.map((z) => alle.find((p) => p.zu === z)!).filter(Boolean)
}
