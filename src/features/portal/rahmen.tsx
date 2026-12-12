import type { ReactNode } from 'react'
import { LinkIcon } from 'lucide-react'
import { Libelle } from '#/components/logo'

/** Rahmen der Seiten ohne Anmeldung: Kopfzeile mit dem Betrieb, Inhalt, Fußzeile. */
export function Rahmen({ betrieb, children }: { betrieb?: string | null; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="nicht-drucken border-b border-linie bg-white">
        <div className="mx-auto flex h-14 max-w-[230mm] items-center px-4">
          <span className="min-w-0 truncate font-display text-xl font-semibold">{betrieb ?? 'Kundenportal'}</span>
        </div>
      </header>
      <main className="mx-auto max-w-[230mm] px-3 py-6 sm:px-4">{children}</main>
      <footer className="nicht-drucken mx-auto flex max-w-[230mm] items-center justify-center gap-2 px-4 pb-10 pt-4 text-sm text-grau">
        <Libelle className="h-3.5 w-auto" />
        Erstellt mit Polier · Software fürs Handwerk von BidCraft
      </footer>
    </div>
  )
}

/** Hinweis, wenn ein Link nicht (mehr) zu etwas führt. */
export function Hinweisseite({ titel, text, children }: { titel: string; text: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-hinweis-tint">
        <LinkIcon className="h-6 w-6 text-hinweis" strokeWidth={1.7} />
      </div>
      <h1>{titel}</h1>
      <p className="mt-2 text-grau">{text}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  )
}
