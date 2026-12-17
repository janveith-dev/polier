import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Copy, ExternalLink, Mail, MoreHorizontal, Star, Trash2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Laden, Leer, Menue, MenuePunkt, Meldung, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { BewertungAnfrageDialog } from '#/features/bewertungen/anfrage-dialog'
import {
  bewertungLinksAbfrage,
  bewertungenAbfrage,
  bewertungsLink,
  useBewertungLoeschen,
  type BewertungZeile,
} from '#/features/bewertungen/abfragen'
import { durchschnittText, kennzahlen } from '#/features/bewertungen/rechnen'
import { Sterne } from '#/features/bewertungen/sterne'
import { useBetriebSpeichern } from '#/features/einstellungen/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { googleAdresseErlaubt } from '#/features/portal/adressen'
import { cn } from '#/lib/cn'
import { datum } from '#/lib/format'
import { kopieren } from '#/lib/kopieren'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/bewertungen')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(bewertungenAbfrage),
  component: Bewertungen,
})

function Kennzahl({ label, children, hinweis }: { label: string; children: React.ReactNode; hinweis?: string }) {
  return (
    <Karte className="p-4">
      <div className="eyebrow">{label}</div>
      <div className="mt-1 font-display text-[30px] font-semibold leading-none">{children}</div>
      {hinweis && <p className="mt-1.5 text-sm text-grau">{hinweis}</p>}
    </Karte>
  )
}

function Bewertungen() {
  const { abo, mitarbeiter } = useKontext()
  const schreibbar = abo.schreibbar
  const istAdmin = mitarbeiter.rolle === 'admin'
  const { data: zeilen = [], isPending } = useQuery(bewertungenAbfrage)
  const { data: links = {} } = useQuery(bewertungLinksAbfrage)
  const loeschen = useBewertungLoeschen()
  const [anfrage, setAnfrage] = useState(false)
  const [zuLoeschen, setZuLoeschen] = useState<BewertungZeile | null>(null)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)

  const k = useMemo(() => kennzahlen(zeilen), [zeilen])
  const hoechste = Math.max(1, ...k.verteilung.map((v) => v.anzahl))

  async function linkKopieren(token: string) {
    if (await kopieren(bewertungsLink(token))) toast.success('Link zur Bewertung kopiert')
    else toast.error('Der Link ließ sich nicht kopieren.')
  }

  const kunde = (z: BewertungZeile) =>
    z.kunden && (
      <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: z.kunde_id }} className="break-words">
        {z.kunden.anzeigename}
      </ZeilenLink>
    )
  const auftrag = (z: BewertungZeile) =>
    z.auftrag_id && z.auftraege ? (
      <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: z.auftrag_id }} className="font-normal">
        <span className="zahl text-grau">{z.auftraege.nummer}</span> {z.auftraege.titel}
      </ZeilenLink>
    ) : null
  const wann = (z: BewertungZeile) => (z.abgegeben_am ? datum(z.abgegeben_am) : `angefragt ${datum(z.angefragt_am)}`)
  const bewertung = (z: BewertungZeile) =>
    z.sterne !== null ? (
      <div className="flex flex-col gap-1">
        <span className="inline-flex flex-wrap items-center gap-2">
          <Sterne wert={z.sterne} klein />
          {z.google_geklickt_am && <Badge variante="stahl">bei Google</Badge>}
        </span>
        {z.text && <p className="whitespace-pre-wrap break-words text-[15px]">{z.text}</p>}
        {z.name && <p className="text-sm text-grau">{z.name}</p>}
      </div>
    ) : (
      <Badge variante="hinweis">Offen</Badge>
    )

  const aktionen = (z: BewertungZeile) => {
    const token = links[z.id]
    const offen = z.abgegeben_am === null
    if (!offen && !(istAdmin && schreibbar)) return null
    if (offen && !token && !schreibbar) return null
    return (
      <Menue
        ausloeser={
          <Knopf variante="still" groesse="klein" className="-mr-2" aria-label="Aktionen">
            <MoreHorizontal className="h-4 w-4" />
          </Knopf>
        }
      >
        {offen && token && (
          <MenuePunkt icon={Copy} onSelect={() => void linkKopieren(token)}>
            Link kopieren
          </MenuePunkt>
        )}
        {offen && token && (
          <MenuePunkt
            icon={Mail}
            onSelect={() => setNachricht({ kundeId: z.kunde_id, anlass: 'bewertung', link: bewertungsLink(token), titel: z.auftraege?.titel, verlauf: { auftrag_id: z.auftrag_id } })}
          >
            Dem Kunden schreiben
          </MenuePunkt>
        )}
        {offen && schreibbar && (
          <MenuePunkt icon={Undo2} onSelect={() => setZuLoeschen(z)}>
            Zurückziehen
          </MenuePunkt>
        )}
        {!offen && istAdmin && schreibbar && (
          <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(z)}>
            Bewertung löschen
          </MenuePunkt>
        )}
      </Menue>
    )
  }

  return (
    <>
      <Seitenkopf
        titel="Bewertungen"
        untertitel="Frag nach dem Auftrag um eine Bewertung. Der Kunde bewertet per Link, ohne Konto."
        aktionen={
          schreibbar && (
            <Knopf onClick={() => setAnfrage(true)}>
              <Star className="h-4 w-4" />
              Bewertung anfragen
            </Knopf>
          )
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kennzahl label="Durchschnitt" hinweis={k.anzahl > 0 ? 'von 5 Sternen' : 'Noch keine Bewertung'}>
          <span className="zahl">{durchschnittText(k.durchschnitt)}</span>
        </Kennzahl>
        <Kennzahl label="Bewertungen">
          <span className="zahl">{k.anzahl}</span>
        </Kennzahl>
        <Kennzahl label="Offene Anfragen" hinweis="noch keine Antwort">
          <span className="zahl">{k.offen}</span>
        </Kennzahl>
        <Kennzahl label="Weiter zu Google" hinweis={k.anzahl > 0 ? `von ${k.anzahl} Bewertungen` : undefined}>
          <span className="zahl">{k.google}</span>
        </Kennzahl>
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Karte>
          <KartenKopf titel="Verteilung" />
          <ul className="flex flex-col gap-2 p-5" aria-label="Anzahl je Sternezahl">
            {k.verteilung.map((v) => (
              <li key={v.sterne} className="grid grid-cols-[3.25rem_1fr_2rem] items-center gap-3">
                <span className="text-sm text-grau">{v.sterne} {v.sterne === 1 ? 'Stern' : 'Sterne'}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-beton" aria-hidden>
                  <span className="block h-full rounded-full bg-signal" style={{ width: `${(v.anzahl / hoechste) * 100}%` }} />
                </span>
                <span className="zahl text-right text-sm">{v.anzahl}</span>
              </li>
            ))}
          </ul>
        </Karte>
        <GoogleAdresse />
      </div>

      <Karte>
        {isPending ? (
          <Laden />
        ) : zeilen.length === 0 ? (
          <Leer
            icon={Star}
            titel="Noch keine Bewertung angefragt"
            text="Frag am besten direkt nach der Abnahme. Am Auftrag findest du dafür den Menüpunkt „Bewertung anfragen“."
            aktion={schreibbar && <Knopf onClick={() => setAnfrage(true)}>Bewertung anfragen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Kunde</Th>
                    <Th>Auftrag</Th>
                    <Th>Bewertung</Th>
                    <Th>Datum</Th>
                    <Th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {zeilen.map((z) => (
                    <tr key={z.id} className="hover:bg-beton/60">
                      <Td className="max-w-[220px] align-top">{kunde(z)}</Td>
                      <Td className="max-w-[240px] align-top">{auftrag(z)}</Td>
                      <Td className="max-w-[420px] align-top">{bewertung(z)}</Td>
                      <Td className="whitespace-nowrap align-top text-grau">{wann(z)}</Td>
                      <Td rechts className="align-top">
                        {aktionen(z)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {zeilen.map((z) => (
                <li key={z.id} className="flex items-start gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p>{kunde(z)}</p>
                    {auftrag(z) && <p className="text-sm">{auftrag(z)}</p>}
                    <div className="mt-1.5">{bewertung(z)}</div>
                    <p className="mt-1 text-sm text-grau">{wann(z)}</p>
                  </div>
                  {aktionen(z)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <BewertungAnfrageDialog offen={anfrage} onOffen={setAnfrage} />
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel={zuLoeschen?.abgegeben_am ? 'Bewertung löschen?' : 'Anfrage zurückziehen?'}
        text={
          zuLoeschen?.abgegeben_am
            ? 'Die Bewertung ist dann weg, auch bei den Kennzahlen. Das lässt sich nicht zurücknehmen.'
            : 'Der Link funktioniert danach nicht mehr. Du kannst jederzeit neu anfragen.'
        }
        aktion={zuLoeschen?.abgegeben_am ? 'Löschen' : 'Zurückziehen'}
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success(zuLoeschen.abgegeben_am ? 'Bewertung gelöscht' : 'Anfrage zurückgezogen')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}

/** Adresse der Google-Bewertungsseite. Ändern darf nur der Inhaber. */
function GoogleAdresse() {
  const { betrieb, mitarbeiter, abo } = useKontext()
  const speichern = useBetriebSpeichern(betrieb.id)
  const darfAendern = mitarbeiter.rolle === 'admin' && abo.schreibbar
  const aktuell = betrieb.bewertung_google_url ?? ''
  const [wert, setWert] = useState(aktuell)
  const [fehler, setFehler] = useState<string | null>(null)
  const geaendert = wert.trim() !== aktuell

  function speichern_() {
    const neu = wert.trim()
    if (neu !== '' && !googleAdresseErlaubt(neu)) {
      setFehler('Die Adresse muss mit https:// beginnen und darf keine Leerzeichen enthalten.')
      return
    }
    setFehler(null)
    speichern.mutate(
      { bewertung_google_url: neu === '' ? null : neu },
      {
        onSuccess: () => toast.success('Google-Adresse gespeichert'),
        onError: (e) => setFehler(e.message),
      },
    )
  }

  return (
    <Karte>
      <KartenKopf titel="Bewertung bei Google" />
      <div className="flex flex-col gap-3 p-5">
        <p className="text-grau">
          Wer bei dir bewertet hat, sieht danach einen Knopf zu Google, egal wie viele Sterne er gegeben hat. Die Adresse findest du in deinem Google-Unternehmensprofil unter „Bewertungen einholen“.
        </p>
        {darfAendern ? (
          <>
            <Feld label="Adresse" fehler={fehler ?? undefined}>
              {(id) => (
                <Eingabe id={id} type="url" inputMode="url" placeholder="https://g.page/r/…/review" value={wert} onChange={(e) => setWert(e.target.value)} maxLength={500} />
              )}
            </Feld>
            <div>
              <Knopf variante="sekundaer" onClick={speichern_} laedt={speichern.isPending} disabled={!geaendert}>
                Speichern
              </Knopf>
            </div>
          </>
        ) : aktuell ? (
          <p className="flex items-start gap-2 break-all">
            <ExternalLink className={cn('mt-1 h-4 w-4 shrink-0 text-grau')} strokeWidth={1.7} />
            <span>{aktuell}</span>
          </p>
        ) : (
          <Meldung variante="hinweis">Noch keine Adresse hinterlegt. Die trägt der Inhaber hier ein.</Meldung>
        )}
        {!darfAendern && aktuell && <p className="text-sm text-grau">Ändern kann nur der Inhaber.</p>}
      </div>
    </Karte>
  )
}
