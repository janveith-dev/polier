import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Download, MonitorSmartphone, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf, Meldung, Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { geraetErkennen, installieren, useInstallation, type Geraet } from '#/lib/installation'

export const Route = createFileRoute('/_app/app-installieren')({
  component: AppInstallieren,
})

const GERAETE: { wert: Geraet; label: string }[] = [
  { wert: 'ios', label: 'iPhone und iPad' },
  { wert: 'android', label: 'Android' },
  { wert: 'rechner', label: 'Rechner' },
]

const SCHRITTE: Record<Geraet, { browser: string; schritte: string[] }> = {
  ios: {
    browser: 'In Safari',
    schritte: ['Unten auf „Teilen“ tippen, das Quadrat mit dem Pfeil nach oben.', '„Zum Home-Bildschirm“ wählen.', 'Mit „Hinzufügen“ bestätigen.'],
  },
  android: {
    browser: 'In Chrome',
    schritte: ['Oben rechts auf die drei Punkte tippen.', '„App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.', 'Mit „Installieren“ bestätigen.'],
  },
  rechner: {
    browser: 'In Chrome oder Edge',
    schritte: ['Rechts in der Adresszeile auf das Symbol „Installieren“ klicken.', 'Fehlt das Symbol: im Menü des Browsers „Polier installieren“ wählen.', 'Mit „Installieren“ bestätigen.'],
  },
}

function AppInstallieren() {
  const { anbietbar, installiert } = useInstallation()
  const [geraet, setGeraet] = useState<Geraet>('android')
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    setGeraet(geraetErkennen(navigator.userAgent, navigator.maxTouchPoints))
  }, [])

  const starten = async () => {
    setLaeuft(true)
    try {
      if (await installieren()) toast.success('Polier ist installiert.')
    } finally {
      setLaeuft(false)
    }
  }

  const anleitung = SCHRITTE[geraet]

  return (
    <>
      <Seitenkopf titel="App installieren" untertitel="Polier aufs Handy oder den Rechner legen. Ohne App-Store, ohne Wartezeit." />

      <div className="grid max-w-3xl gap-5">
        {installiert ? (
          <Meldung variante="erfolg">Polier läuft auf diesem Gerät schon als App.</Meldung>
        ) : (
          anbietbar && (
            <Karte className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="min-w-0">
                <p className="font-semibold">Dein Browser kann Polier direkt installieren.</p>
                <p className="text-grau">Ein Klick, dann liegt Polier bei deinen Apps.</p>
              </div>
              <Knopf onClick={starten} laedt={laeuft}>
                <Download className="h-4 w-4" />
                Jetzt installieren
              </Knopf>
            </Karte>
          )
        )}

        <Karte>
          <KartenKopf titel="So geht es von Hand" />
          <div className="px-5 pt-4 pb-5">
            <Reiter werte={GERAETE} aktiv={geraet} onWechsel={setGeraet} />
            <p className="mt-4 text-sm font-semibold text-grau">{anleitung.browser}</p>
            <ol className="mt-2 grid gap-2">
              {anleitung.schritte.map((schritt, i) => (
                <li key={schritt} className="flex gap-3">
                  <span className="zahl mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-graphit text-xs font-semibold text-white">{i + 1}</span>
                  <span>{schritt}</span>
                </li>
              ))}
            </ol>
          </div>
        </Karte>

        <Karte>
          <KartenKopf titel="Was du davon hast" />
          <ul className="grid gap-3 px-5 pt-4 pb-5">
            <li className="flex gap-3">
              <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0 text-signal" />
              <span>Polier startet mit eigenem Symbol und ohne Adresszeile, wie jede andere App. Angemeldet bleibst du.</span>
            </li>
            <li className="flex gap-3">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-signal" />
              <span>Ohne Netz sagt dir Polier Bescheid, statt eine Fehlerseite zu zeigen. Deine Daten liegen weiter auf dem Server, nicht auf dem Gerät.</span>
            </li>
          </ul>
        </Karte>
      </div>
    </>
  )
}
