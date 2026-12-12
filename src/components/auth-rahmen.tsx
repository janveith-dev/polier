import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { CookieEinstellungen, EinwilligungsHinweis } from './einwilligung'
import { Logo } from './logo'

/** Rahmen für Anmeldung, Registrierung und Passwort-Seiten. */
export function AuthRahmen({ titel, text, children, fuss }: { titel: string; text?: ReactNode; children: ReactNode; fuss?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between bg-graphit p-12 text-white lg:flex">
        <Link to="/" aria-label="Polier Startseite">
          <Logo hell absender />
        </Link>
        <div>
          <p className="eyebrow !text-mass">Software fürs Handwerk</p>
          <p className="mt-3 max-w-md font-display text-[44px] font-semibold leading-[1.05]">Von der Anfrage bis zur Rechnung.</p>
          <p className="mt-4 max-w-sm text-lg text-white/70">Angebot raus, Termin drin, Rechnung weg. Feierabend.</p>
        </div>
        <div>
          <div className="masskante mb-5 w-40 rounded-sm" aria-hidden />
          <p className="text-sm text-white/45">30 Tage kostenlos testen. Ohne Zahlungsmittel, endet automatisch.</p>
        </div>
      </aside>
      <main className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <Link to="/" className="mb-8 inline-block lg:hidden" aria-label="Polier Startseite">
            <Logo absender />
          </Link>
          <h1>{titel}</h1>
          {text && <p className="mt-1.5 text-grau">{text}</p>}
          <div className="mt-6">{children}</div>
          {fuss && <div className="mt-6 text-grau">{fuss}</div>}
          <p className="mt-8 flex flex-wrap gap-x-4 gap-y-1 text-sm text-grau">
            <a href="https://bidcraft.de/impressum" className="hover:text-graphit hover:underline">
              Impressum
            </a>
            <a href="https://bidcraft.de/datenschutz" className="hover:text-graphit hover:underline">
              Datenschutz
            </a>
            <CookieEinstellungen className="hover:text-graphit hover:underline" />
          </p>
        </div>
      </main>
      <EinwilligungsHinweis />
    </div>
  )
}
