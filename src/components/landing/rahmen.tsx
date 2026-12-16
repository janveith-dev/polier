import { useEffect, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { CookieEinstellungen, EinwilligungsHinweis } from '#/components/einwilligung'
import { Logo } from '#/components/logo'
import { KnopfLink } from '#/components/ui/knopf'
import { supabase } from '#/lib/supabase'

/** true, sobald im Browser eine Sitzung gefunden wurde. Auf dem Server und beim ersten Rendern immer false. */
function useAngemeldet(): boolean {
  const [angemeldet, setAngemeldet] = useState(false)
  useEffect(() => {
    let aktiv = true
    void supabase.auth.getSession().then(({ data }) => {
      if (aktiv) setAngemeldet(Boolean(data.session))
    })
    return () => {
      aktiv = false
    }
  }, [])
  return angemeldet
}

function Kopf() {
  const angemeldet = useAngemeldet()
  const navLink = 'rounded-knopf px-3 py-2 text-[15px] font-semibold text-graphit hover:bg-graphit/5'
  return (
    <header className="sticky top-0 z-30 border-b border-linie bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-2 px-4 sm:px-6">
        <Link to="/" aria-label="Polier Startseite" className="mr-auto">
          <Logo absender />
        </Link>
        <nav aria-label="Hauptnavigation" className="hidden items-center md:flex">
          <Link to="/funktionen" className={navLink}>
            Funktionen
          </Link>
          <Link to="/maler" className={navLink}>
            Für Maler
          </Link>
          <Link to="/preise" className={navLink}>
            Preise
          </Link>
        </nav>
        {angemeldet ? (
          <KnopfLink to="/dashboard">Zur App</KnopfLink>
        ) : (
          <>
            <Link to="/login" className={navLink}>
              Anmelden
            </Link>
            <KnopfLink to="/registrieren">
              <span className="sm:hidden">Testen</span>
              <span className="max-sm:hidden">30 Tage kostenlos testen</span>
            </KnopfLink>
          </>
        )}
      </div>
    </header>
  )
}

function Fuss() {
  const spalte = 'flex flex-col gap-2'
  const titel = 'mb-1 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/60'
  const link = 'text-white/85 hover:text-white hover:underline'
  return (
    <footer className="bg-graphit text-white">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <Logo hell absender />
          <p className="mt-4 max-w-xs text-white/70">Polier. Software fürs Handwerk. Von der Anfrage bis zur Rechnung.</p>
        </div>
        <nav aria-label="Produkt" className={spalte}>
          <p className={titel}>Produkt</p>
          <Link to="/funktionen" className={link}>
            Funktionen
          </Link>
          <Link to="/maler" className={link}>
            Für Maler
          </Link>
          <Link to="/preise" className={link}>
            Preise
          </Link>
          <Link to="/registrieren" className={link}>
            Kostenlos testen
          </Link>
          <Link to="/login" className={link}>
            Anmelden
          </Link>
        </nav>
        <nav aria-label="BidCraft" className={spalte}>
          <p className={titel}>BidCraft</p>
          <a href="https://bidcraft.de" className={link}>
            bidcraft.de
          </a>
          <a href="mailto:hallo@bidcraft.de" className={link}>
            hallo@bidcraft.de
          </a>
        </nav>
        <nav aria-label="Rechtliches" className={spalte}>
          <p className={titel}>Rechtliches</p>
          <a href="https://bidcraft.de/impressum" className={link}>
            Impressum
          </a>
          <a href="https://bidcraft.de/datenschutz" className={link}>
            Datenschutz
          </a>
          <CookieEinstellungen className={`${link} text-left`} />
        </nav>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-[1200px] px-4 py-5 text-sm text-white/60 sm:px-6">© {new Date().getFullYear()} BidCraft. Polier ist ein Produkt von BidCraft, Mannheim.</p>
      </div>
    </footer>
  )
}

/** Rahmen der öffentlichen Seiten: Kopf mit Navigation, Inhalt, Fußzeile mit Absender BidCraft. */
export function LandingRahmen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Kopf />
      <main className="flex-1">{children}</main>
      <Fuss />
      <EinwilligungsHinweis />
    </div>
  )
}

/** Abschnitt mit einheitlicher Breite und einheitlichem Abstand. */
export function Abschnitt({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={className}>
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 lg:py-24">{children}</div>
    </section>
  )
}

export function AbschnittKopf({ kicker, titel, text, hell }: { kicker?: string; titel: string; text?: string; hell?: boolean }) {
  return (
    <div className="mb-10 max-w-2xl">
      {kicker && <p className={hell ? 'eyebrow !text-mass' : 'eyebrow !text-grau'}>{kicker}</p>}
      <h2 className={`mt-2 text-[34px] leading-[1.1] sm:text-[42px] ${hell ? 'text-white' : ''}`}>{titel}</h2>
      {text && <p className={`mt-3 text-lg ${hell ? 'text-white/70' : 'text-grau'}`}>{text}</p>}
    </div>
  )
}
