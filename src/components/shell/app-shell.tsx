import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Dialog as Radix } from 'radix-ui'
import { LogOut, Menu, Search, Settings, X } from 'lucide-react'
import { cn } from '#/lib/cn'
import { supabase } from '#/lib/supabase'
import { freigabenAbfrage } from '#/features/regeln/abfragen'
import { GEWERKE, ROLLEN_NAMEN, testtageUebrig, useKontext, type Rolle } from '#/lib/kontext'
import { initialen } from '#/lib/format'
import { Logo } from '../logo'
import { Avatar, Menue, MenuePunkt, MenueTrenner } from '../ui/bausteine'
import { PufferAnzeige } from './puffer-anzeige'
import { Suche } from './suche'
import { NAVIGATION, leistenPunkte, type NavPunkt } from './navigation'

function useAktiv() {
  const pfad = useRouterState({ select: (s) => s.location.pathname })
  return (punkt: NavPunkt) => pfad === punkt.zu || pfad.startsWith(punkt.zu + '/')
}

function Navigation({ rolle, onNavigiert }: { rolle: Rolle; onNavigiert?: () => void }) {
  const aktiv = useAktiv()
  // Wie viele Vorschläge auf ein Ja oder Nein warten, steht am Menüpunkt. Nur das Büro sieht Freigaben.
  const freigaben = useQuery({ ...freigabenAbfrage, enabled: rolle !== 'monteur' })
  const wartend = freigaben.data?.length ?? 0
  return (
    <nav className="flex flex-col gap-5 px-3 pb-6" aria-label="Hauptnavigation">
      {NAVIGATION.map((gruppe) => {
        const punkte = gruppe.punkte.filter((p) => p.rollen.includes(rolle))
        if (punkte.length === 0) return null
        return (
          <div key={gruppe.titel}>
            <div className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40">{gruppe.titel}</div>
            <ul className="flex flex-col gap-0.5">
              {punkte.map((p) => (
                <li key={p.zu}>
                  <Link
                    to={p.zu}
                    onClick={onNavigiert}
                    className={cn(
                      'flex h-10 items-center gap-3 rounded-knopf px-3 text-[15px] font-medium transition-colors',
                      aktiv(p) ? 'bg-graphit-3 text-white' : 'text-white/70 hover:bg-graphit-2 hover:text-white',
                    )}
                  >
                    <p.icon className={cn('h-[18px] w-[18px]', aktiv(p) && 'text-signal')} strokeWidth={1.7} />
                    {p.label}
                    {p.zu === '/freigaben' && wartend > 0 && (
                      <span className="zahl ml-auto rounded-full bg-signal px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${wartend} offen`}>
                        {wartend}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

/** Kopf der Seitenleiste: Logo und der Spruch zum Gewerk, darunter die Maßband-Kante. */
function Motiv() {
  const { betrieb } = useKontext()
  const gewerk = GEWERKE[betrieb.gewerke[0] ?? 'maler']
  return (
    <div className="mb-4">
      <div className="px-6 pb-5 pt-6">
        <Link to="/" aria-label="Polier Startseite">
          <Logo hell absender />
        </Link>
        <p className="mt-5 font-display text-[19px] font-semibold leading-tight text-white/90">{gewerk.spruch}</p>
        <p className="mt-1 truncate text-sm text-white/45">{betrieb.name}</p>
      </div>
      <div className="masskante" aria-hidden />
    </div>
  )
}

function Lesemodus() {
  const { abo, mitarbeiter } = useKontext()
  if (abo.schreibbar) return null
  return (
    <div className="border-b border-hinweis/30 bg-hinweis-tint px-4 py-2.5 text-sm lg:px-8">
      <strong>Dein Test ist beendet.</strong> Polier ist im Lesemodus: Deine Daten bleiben erhalten, Neues anlegen geht gerade nicht.{' '}
      {mitarbeiter.rolle === 'admin' ? (
        <Link to="/einstellungen" search={{ reiter: 'abo' }} className="font-semibold underline">
          Abo starten
        </Link>
      ) : (
        'Sprich mit deinem Chef.'
      )}
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { mitarbeiter, abo } = useKontext()
  const rolle = mitarbeiter.rolle
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [menueOffen, setMenueOffen] = useState(false)
  const [sucheOffen, setSucheOffen] = useState(false)
  const aktiv = useAktiv()
  const testtage = testtageUebrig(abo)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((ereignis) => {
      if (ereignis === 'SIGNED_OUT') {
        queryClient.clear()
        void navigate({ to: '/login' })
      }
    })
    return () => data.subscription.unsubscribe()
  }, [navigate, queryClient])

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSucheOffen(true)
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [])

  return (
    <div className="min-h-dvh lg:pl-[236px] print:pl-0">
      <aside className="nicht-drucken fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col overflow-y-auto bg-graphit lg:flex">
        <Motiv />
        <Navigation rolle={rolle} />
      </aside>

      <Radix.Root open={menueOffen} onOpenChange={setMenueOffen}>
        <Radix.Portal>
          <Radix.Overlay className="fixed inset-0 z-40 bg-graphit/60 lg:hidden" />
          <Radix.Content className="fixed inset-y-0 left-0 z-50 w-[280px] overflow-y-auto bg-graphit focus:outline-none lg:hidden">
            <Radix.Title className="sr-only">Navigation</Radix.Title>
            <Radix.Description className="sr-only">Alle Bereiche von Polier</Radix.Description>
            <Radix.Close className="absolute right-3 top-4 rounded-knopf p-2 text-white/70 hover:bg-graphit-2" aria-label="Schließen">
              <X className="h-5 w-5" />
            </Radix.Close>
            <Motiv />
            <Navigation rolle={rolle} onNavigiert={() => setMenueOffen(false)} />
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>

      <header className="nicht-drucken sticky top-0 z-20 flex h-[60px] items-center gap-3 border-b border-linie bg-white/95 px-4 backdrop-blur lg:px-8">
        <button className="-ml-2 rounded-knopf p-2 text-graphit hover:bg-beton lg:hidden" onClick={() => setMenueOffen(true)} aria-label="Navigation öffnen">
          <Menu className="h-5 w-5" />
        </button>
        <button
          onClick={() => setSucheOffen(true)}
          className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-knopf border border-linie bg-beton px-3 text-left text-grau hover:border-linie-stark sm:max-w-md"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.7} />
          <span className="flex-1 truncate">Kunde, Angebot, Auftrag, Rechnung …</span>
          <kbd className="zahl hidden rounded border border-linie-stark bg-white px-1.5 text-xs text-grau sm:block">⌘K</kbd>
        </button>
        <div className="flex-1 max-sm:hidden" />
        <PufferAnzeige />
        {abo.status === 'test' && testtage > 0 && (
          <Link
            to="/einstellungen"
            search={{ reiter: 'abo' }}
            className="hidden h-8 items-center rounded-full border border-mass/60 bg-mass/15 px-3 text-sm font-semibold text-graphit hover:bg-mass/25 md:inline-flex"
          >
            Test: noch {testtage} {testtage === 1 ? 'Tag' : 'Tage'}
          </Link>
        )}
        <Menue
          ausloeser={
            <button className="flex items-center gap-2.5 rounded-knopf p-1 hover:bg-beton" aria-label="Konto">
              <Avatar kuerzel={initialen(mitarbeiter.vorname, mitarbeiter.nachname)} farbe={mitarbeiter.farbe} />
              <span className="hidden pr-1 text-left leading-tight md:block">
                <span className="block text-sm font-semibold">
                  {mitarbeiter.vorname} {mitarbeiter.nachname}
                </span>
                <span className="block text-xs text-grau">{ROLLEN_NAMEN[rolle]}</span>
              </span>
            </button>
          }
        >
          {rolle === 'admin' && (
            <>
              <MenuePunkt icon={Settings} onSelect={() => void navigate({ to: '/einstellungen' })}>
                Einstellungen
              </MenuePunkt>
              <MenueTrenner />
            </>
          )}
          <MenuePunkt icon={LogOut} onSelect={() => void supabase.auth.signOut()}>
            Abmelden
          </MenuePunkt>
        </Menue>
      </header>

      <Lesemodus />

      <main className="mx-auto w-full max-w-[1480px] px-4 pb-28 pt-6 lg:px-8 lg:pb-12 print:max-w-none print:p-0">{children}</main>

      <nav
        className="nicht-drucken fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-linie bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Schnellzugriff"
      >
        {leistenPunkte(rolle).map((p) => (
          <Link
            key={p.zu}
            to={p.zu}
            className={cn('flex h-14 flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold', aktiv(p) ? 'text-signal-hover' : 'text-grau')}
          >
            <p.icon className="h-5 w-5" strokeWidth={1.7} />
            {p.kurz ?? p.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMenueOffen(true)}
          className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold text-grau"
          aria-label="Alle Bereiche öffnen"
        >
          <Menu className="h-5 w-5" strokeWidth={1.7} />
          Menü
        </button>
      </nav>

      <Suche offen={sucheOffen} onOffen={setSucheOffen} />
    </div>
  )
}
