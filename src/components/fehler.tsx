import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Compass, TriangleAlert } from 'lucide-react'
import { Knopf, knopfKlassen } from './ui/knopf'

export function Fehlerseite({ error }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-fehler-tint">
        <TriangleAlert className="h-6 w-6 text-fehler" strokeWidth={1.7} />
      </div>
      <h2>Da ist etwas schiefgegangen.</h2>
      <p className="mt-2 text-grau">{error instanceof Error ? error.message : 'Unbekannter Fehler'}</p>
      <Knopf className="mt-5" onClick={() => router.invalidate()}>
        Noch einmal versuchen
      </Knopf>
    </div>
  )
}

export function NichtGefunden() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-signal-tint">
        <Compass className="h-6 w-6 text-signal" strokeWidth={1.7} />
      </div>
      <h2>Diese Seite gibt es nicht.</h2>
      <p className="mt-2 text-grau">Der Link ist veraltet oder der Datensatz wurde gelöscht.</p>
      <Link to="/" className={knopfKlassen('primaer', 'normal', 'mt-5')}>
        Zur Startseite
      </Link>
    </div>
  )
}
