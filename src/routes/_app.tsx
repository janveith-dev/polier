import { Outlet, createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell } from '#/components/shell/app-shell'
import { kontextAbfrage } from '#/lib/kontext'
import { supabase } from '#/lib/supabase'

// Der angemeldete Bereich. Rendert nur im Browser: Die Sitzung liegt dort,
// und hinter der Anmeldung bringt Server-Rendering nichts.
export const Route = createFileRoute('/_app')({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) {
      throw redirect({ to: '/login', search: { weiter: location.href } })
    }
    const kontext = await context.queryClient.ensureQueryData(kontextAbfrage)
    if (!kontext) {
      throw redirect({ to: '/willkommen' })
    }
    return { kontext }
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
})
