import { useEffect, type ReactNode } from 'react'
import { HeadContent, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { installationStarten } from '#/lib/installation'
import appCss from '../styles.css?url'

interface RouterKontext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterKontext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#1B1D21' },
      { title: 'Polier – Software fürs Handwerk | BidCraft' },
      {
        name: 'description',
        content: 'Polier führt deinen Handwerksbetrieb von der Anfrage bis zur Rechnung. Mit KI, die mitarbeitet. 30 Tage kostenlos testen.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/polier-icon.svg' },
      { rel: 'apple-touch-icon', href: '/polier-apple-180.png' },
      { rel: 'manifest', href: '/manifest.json' },
    ],
  }),
  shellComponent: Dokument,
})

function Dokument({ children }: { children: ReactNode }) {
  useEffect(installationStarten, [])
  return (
    <html lang="de">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Toaster position="top-center" toastOptions={{ style: { fontFamily: 'Barlow, Arial, sans-serif', fontSize: '15px' } }} />
        <Scripts />
      </body>
    </html>
  )
}
