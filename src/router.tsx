import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { QueryClient } from '@tanstack/react-query'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { routeTree } from './routeTree.gen'
import { Laden } from './components/ui/bausteine'
import { Fehlerseite, NichtGefunden } from './components/fehler'
import { NICHT_GEFUNDEN } from './lib/supabase'

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: true,
        // Einmal wiederholen, außer der Datensatz fehlt: Das ändert sich nicht.
        retry: (versuche, fehler) => versuche < 1 && fehler.message !== NICHT_GEFUNDEN,
      },
    },
  })

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: Laden,
    defaultErrorComponent: Fehlerseite,
    defaultNotFoundComponent: NichtGefunden,
  })

  setupRouterSsrQueryIntegration({ router, queryClient })
  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
