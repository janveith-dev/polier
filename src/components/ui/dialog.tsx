import type { ReactNode } from 'react'
import { AlertDialog, Dialog as Radix } from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '#/lib/cn'
import { Knopf, knopfKlassen } from './knopf'

interface DialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  titel: string
  beschreibung?: string
  breite?: 'schmal' | 'normal' | 'breit'
  children: ReactNode
}

const breiten = { schmal: 'sm:max-w-md', normal: 'sm:max-w-xl', breit: 'sm:max-w-3xl' }

/** Dialog: auf dem Handy ein Blatt von unten, ab Tablet zentriert. */
export function Dialog({ offen, onOffen, titel, beschreibung, breite = 'normal', children }: DialogProps) {
  return (
    <Radix.Root open={offen} onOpenChange={onOffen}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-graphit/50 data-[state=open]:animate-in data-[state=open]:fade-in" />
        <Radix.Content
          className={cn(
            'fixed z-50 flex max-h-[92dvh] w-full flex-col bg-white shadow-karte-hover focus:outline-none',
            'inset-x-0 bottom-0 rounded-t-karte pb-[env(safe-area-inset-bottom)]',
            'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-karte sm:pb-0',
            breiten[breite],
          )}
          aria-describedby={beschreibung ? undefined : undefined}
        >
          <div className="flex items-start justify-between gap-4 border-b border-linie px-5 py-4">
            <div>
              <Radix.Title className="font-display text-[22px] font-semibold leading-tight">{titel}</Radix.Title>
              {beschreibung ? (
                <Radix.Description className="mt-0.5 text-sm text-grau">{beschreibung}</Radix.Description>
              ) : (
                <Radix.Description className="sr-only">{titel}</Radix.Description>
              )}
            </div>
            <Radix.Close className="-mr-2 -mt-1 rounded-knopf p-2 text-grau hover:bg-beton" aria-label="Schließen">
              <X className="h-5 w-5" />
            </Radix.Close>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}

/** Fußzeile mit Aktionen, am Ende eines Dialog-Formulars. */
export function DialogAktionen({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>
}

interface BestaetigenProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  titel: string
  text: string
  aktion: string
  gefahr?: boolean
  laedt?: boolean
  onBestaetigt: () => void
}

/** Rückfrage vor Schritten, die sich nicht zurücknehmen lassen. */
export function Bestaetigen({ offen, onOffen, titel, text, aktion, gefahr, laedt, onBestaetigt }: BestaetigenProps) {
  return (
    <AlertDialog.Root open={offen} onOpenChange={onOffen}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-graphit/50" />
        <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-karte bg-white p-5 shadow-karte-hover focus:outline-none">
          <AlertDialog.Title className="font-display text-[22px] font-semibold leading-tight">{titel}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-grau">{text}</AlertDialog.Description>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel className={knopfKlassen('sekundaer')}>Abbrechen</AlertDialog.Cancel>
            <Knopf variante={gefahr ? 'gefahr' : 'primaer'} laedt={laedt} onClick={onBestaetigt}>
              {aktion}
            </Knopf>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
