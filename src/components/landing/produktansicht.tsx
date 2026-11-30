import { CalendarRange, FileText, Filter, HardHat, LayoutDashboard, Receipt } from 'lucide-react'
import { Libelle } from '#/components/logo'

// Stilisierte Ansicht der Übersicht, komplett aus HTML und CSS. Rein
// dekorativ, deshalb für Screenreader ausgeblendet. Namen und Zahlen sind erfunden.

const SPALTEN = [
  { titel: 'Neu', farbe: 'bg-signal', karten: ['Bad neu fliesen', 'Fassade Nordseite'] },
  { titel: 'Termin', farbe: 'bg-stahl', karten: ['Praxis Dr. Lenz'] },
  { titel: 'Angebot', farbe: 'bg-hinweis', karten: ['Treppenhaus', 'Wohnung 3. OG'] },
  { titel: 'Auftrag', farbe: 'bg-erfolg', karten: ['Familie Wagner'] },
]

const NAV = [
  { icon: LayoutDashboard, label: 'Übersicht', aktiv: true },
  { icon: Filter, label: 'Anfragen' },
  { icon: FileText, label: 'Angebote' },
  { icon: HardHat, label: 'Aufträge' },
  { icon: CalendarRange, label: 'Plantafel' },
  { icon: Receipt, label: 'Rechnungen' },
]

export function Produktansicht() {
  return (
    <figure className="w-full">
      <div aria-hidden className="overflow-hidden rounded-karte border border-white/10 bg-beton text-graphit shadow-[0_30px_80px_-30px_rgb(0_0_0/0.7)]">
        <div className="flex">
          <div className="hidden w-[140px] shrink-0 flex-col bg-graphit-2 sm:flex">
            <div className="flex items-center gap-2 px-3.5 pb-3 pt-4">
              <Libelle className="h-3.5 w-auto" />
              <span className="text-[13px] font-semibold text-white">Polier</span>
            </div>
            <div className="masskante !h-1 opacity-90" />
            <ul className="flex flex-col gap-0.5 p-2 pt-3">
              {NAV.map((n) => (
                <li
                  key={n.label}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] font-medium ${n.aktiv ? 'bg-graphit-3 text-white' : 'text-white/60'}`}
                >
                  <n.icon className={`h-3.5 w-3.5 ${n.aktiv ? 'text-signal' : ''}`} strokeWidth={1.7} />
                  {n.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0 flex-1 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-display text-[19px] font-semibold leading-none">Guten Morgen, Kai.</p>
              <span className="zahl rounded-full border border-linie bg-white px-2 py-0.5 text-[11px] text-grau">KW 49</span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { label: 'Angebote', wert: '7', zusatz: '3 nachfassen' },
                { label: 'Offene Posten', wert: '12.480 €', zusatz: '1 überfällig' },
                { label: 'Aufträge', wert: '5', zusatz: 'in Arbeit' },
              ].map((k) => (
                <div key={k.label} className="rounded-kachel border border-linie bg-white p-2.5">
                  <p className="truncate text-[9.5px] font-semibold uppercase tracking-[0.1em] text-grau">{k.label}</p>
                  <p className="zahl mt-1 text-[17px] font-medium leading-none sm:text-[20px]">{k.wert}</p>
                  <p className="mt-1 truncate text-[10.5px] text-grau">{k.zusatz}</p>
                </div>
              ))}
            </div>

            <div className="mt-2.5 rounded-kachel border border-linie bg-white p-2.5">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-grau">Anfragen</p>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {SPALTEN.map((s) => (
                  <div key={s.titel} className="min-w-0">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${s.farbe}`} />
                      <span className="truncate text-[10.5px] font-semibold">{s.titel}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      {s.karten.map((k) => (
                        <div key={k} className="truncate rounded-md border border-linie bg-beton px-1.5 py-1 text-[10px]">
                          {k}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-2.5 rounded-kachel border border-linie bg-white p-2.5">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-grau">Heute</p>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {[
                  { zeit: '07:30', text: 'Familie Wagner · Wohnzimmer streichen', farbe: '#2C4A63' },
                  { zeit: '13:00', text: 'Besichtigung · Praxis Dr. Lenz', farbe: '#E4530B' },
                ].map((t) => (
                  <li key={t.zeit} className="flex items-center gap-2 text-[11px]">
                    <span className="h-5 w-1 rounded-full" style={{ backgroundColor: t.farbe }} />
                    <span className="zahl text-grau">{t.zeit}</span>
                    <span className="truncate font-medium">{t.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-white/60">Beispielansicht. Namen und Zahlen sind erfunden.</figcaption>
    </figure>
  )
}
