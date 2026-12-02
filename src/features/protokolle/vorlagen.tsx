import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ClipboardCheck, Copy, Eye, EyeOff, MoreHorizontal, PackagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Menue, MenuePunkt, MenueTrenner, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { GEWERKE, useKontext } from '#/lib/kontext'
import { useStandardVorlagenUebernehmen, useVorlageAktiv, useVorlageDuplizieren, useVorlageLoeschen, vorlagenAbfrage, type Vorlage } from './abfragen'
import { fehlendeStandardVorlagen, type StandardVorlage } from './standard-vorlagen'
import { felderLesen } from './typen'

/** Reiter „Vorlagen“ fürs Büro: eigene Vorlagen pflegen, mitgelieferte übernehmen. */
export function VorlagenReiter() {
  const { betrieb, abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: vorlagen = [], isPending } = useQuery(vorlagenAbfrage)
  const uebernehmen = useStandardVorlagenUebernehmen(betrieb.gewerke)
  const duplizieren = useVorlageDuplizieren()
  const aktivSetzen = useVorlageAktiv()
  const loeschen = useVorlageLoeschen()
  const navigate = useNavigate()
  // Die Liste steht fest, sobald die Rückfrage aufgeht, damit ihr Text beim Schließen nicht springt.
  const [standardFrage, setStandardFrage] = useState<StandardVorlage[] | null>(null)
  const [zuLoeschen, setZuLoeschen] = useState<Vorlage | null>(null)

  const fehlende = isPending ? [] : fehlendeStandardVorlagen(betrieb.gewerke, vorlagen)

  const standardKnopf = schreibbar && fehlende.length > 0 && (
    <Knopf variante="sekundaer" onClick={() => setStandardFrage(fehlende)}>
      <PackagePlus className="h-4 w-4" />
      Standardvorlagen übernehmen
    </Knopf>
  )
  const neuKnopf = schreibbar && (
    <KnopfLink to="/protokolle/vorlagen/$vorlageId" params={{ vorlageId: 'neu' }}>
      <Plus className="h-4 w-4" />
      Neue Vorlage
    </KnopfLink>
  )

  const aktionen = (v: Vorlage) => (
    <Menue
      ausloeser={
        <Knopf variante="still" groesse="icon" aria-label={`Aktionen für ${v.bezeichnung}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Knopf>
      }
    >
      <MenuePunkt icon={Pencil} onSelect={() => void navigate({ to: '/protokolle/vorlagen/$vorlageId', params: { vorlageId: v.id } })}>
        Bearbeiten
      </MenuePunkt>
      <MenuePunkt
        icon={Copy}
        onSelect={() => duplizieren.mutate(v, { onSuccess: () => toast.success('Vorlage dupliziert'), onError: (e) => toast.error(e.message) })}
      >
        Duplizieren
      </MenuePunkt>
      <MenuePunkt
        icon={v.aktiv ? EyeOff : Eye}
        onSelect={() =>
          aktivSetzen.mutate(
            { id: v.id, aktiv: !v.aktiv },
            { onSuccess: () => toast.success(v.aktiv ? 'Vorlage ist jetzt inaktiv' : 'Vorlage ist wieder aktiv'), onError: (e) => toast.error(e.message) },
          )
        }
      >
        {v.aktiv ? 'Inaktiv setzen' : 'Aktiv setzen'}
      </MenuePunkt>
      <MenueTrenner />
      <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(v)}>
        Löschen
      </MenuePunkt>
    </Menue>
  )

  const beiwerk = (v: Vorlage) => {
    const anzahl = felderLesen(v.felder).length
    return [v.gewerk ? GEWERKE[v.gewerk].name : 'Alle Gewerke', `${anzahl} ${anzahl === 1 ? 'Feld' : 'Felder'}`, v.mit_maengelliste ? 'mit Mängelliste' : null].filter(Boolean).join(' · ')
  }

  return (
    <>
      <Karte>
        {(standardKnopf || neuKnopf) && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-b border-linie p-3">
            {standardKnopf}
            {neuKnopf}
          </div>
        )}
        {isPending ? (
          <Laden />
        ) : vorlagen.length === 0 ? (
          <Leer
            icon={ClipboardCheck}
            titel="Noch keine Vorlagen"
            text="Eine Vorlage legt fest, was im Protokoll abgefragt wird. Übernimm die mitgelieferten und pass sie an, oder bau deine eigene."
            aktion={
              schreibbar && (
                <div className="flex flex-wrap justify-center gap-2">
                  {standardKnopf}
                  {neuKnopf}
                </div>
              )
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Vorlage</Th>
                    <Th>Gewerk</Th>
                    <Th rechts>Felder</Th>
                    <Th>Mängelliste</Th>
                    <Th>Status</Th>
                    {schreibbar && <Th />}
                  </tr>
                </thead>
                <tbody>
                  {vorlagen.map((v) => (
                    <tr key={v.id} className="hover:bg-beton/60">
                      <Td className="max-w-md">
                        {schreibbar ? (
                          <ZeilenLink to="/protokolle/vorlagen/$vorlageId" params={{ vorlageId: v.id }}>
                            {v.bezeichnung}
                          </ZeilenLink>
                        ) : (
                          <span className="font-semibold">{v.bezeichnung}</span>
                        )}
                        {v.beschreibung && <span className="block truncate text-sm text-grau">{v.beschreibung}</span>}
                      </Td>
                      <Td className="text-grau">{v.gewerk ? GEWERKE[v.gewerk].name : 'Alle'}</Td>
                      <Td zahl>{felderLesen(v.felder).length}</Td>
                      <Td className="text-grau">{v.mit_maengelliste ? 'Ja' : 'Nein'}</Td>
                      <Td>{v.aktiv ? <Badge variante="erfolg">Aktiv</Badge> : <Badge>Inaktiv</Badge>}</Td>
                      {schreibbar && <Td rechts>{aktionen(v)}</Td>}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {vorlagen.map((v) => (
                <li key={v.id} className="flex items-start gap-2 py-3 pl-4 pr-2">
                  <div className="min-w-0 flex-1">
                    {schreibbar ? (
                      <ZeilenLink to="/protokolle/vorlagen/$vorlageId" params={{ vorlageId: v.id }} className="block break-words">
                        {v.bezeichnung}
                      </ZeilenLink>
                    ) : (
                      <p className="break-words font-semibold">{v.bezeichnung}</p>
                    )}
                    <p className="text-sm text-grau">{beiwerk(v)}</p>
                    {!v.aktiv && <Badge className="mt-1">Inaktiv</Badge>}
                  </div>
                  {schreibbar && aktionen(v)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <Bestaetigen
        offen={standardFrage !== null}
        onOffen={(offen) => !offen && setStandardFrage(null)}
        titel="Standardvorlagen übernehmen?"
        text={`Polier legt ${standardFrage?.length === 1 ? 'diese Vorlage' : `diese ${standardFrage?.length ?? 0} Vorlagen`} als eigene an: ${(standardFrage ?? []).map((v) => `„${v.bezeichnung}“`).join(', ')}. Danach kannst du sie ändern, wie du sie brauchst.`}
        aktion="Übernehmen"
        laedt={uebernehmen.isPending}
        onBestaetigt={() =>
          uebernehmen.mutate(undefined, {
            onSuccess: (anzahl) => {
              toast.success(anzahl === 0 ? 'Alle Standardvorlagen sind schon da' : anzahl === 1 ? 'Eine Vorlage übernommen' : `${anzahl} Vorlagen übernommen`)
              setStandardFrage(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Vorlage löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ wird gelöscht. Protokolle, die damit angelegt wurden, bleiben mit ihren Feldern erhalten.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Vorlage gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
