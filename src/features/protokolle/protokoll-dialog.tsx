import { useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Laden, Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { kundenAuswahlAbfrage, objekteAbfrage } from '#/features/kunden/abfragen'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { cn } from '#/lib/cn'
import { isoDatum } from '#/lib/format'
import { GEWERKE, istBuero, useKontext } from '#/lib/kontext'
import { protokollAuftraegeAbfrage, useProtokollAnlegen, vorlagenAbfrage } from './abfragen'
import { standardVorlagenFuer } from './standard-vorlagen'
import { felderLesen, type ProtokollFeld } from './typen'

/** Auftrag, für den das Protokoll angelegt wird (Karte auf der Auftragsseite). */
export interface AuftragVorgabe {
  id: string
  kundeId: string
  objektId: string | null
}

interface Wahl {
  /** eindeutig innerhalb der Liste */
  schluessel: string
  vorlageId: string | null
  bezeichnung: string
  beschreibung: string | null
  gewerk: string | null
  felder: ProtokollFeld[]
  mitMaengelliste: boolean
}

const OHNE: Wahl = {
  schluessel: 'ohne',
  vorlageId: null,
  bezeichnung: 'Ohne Vorlage',
  beschreibung: 'Nur Mängelliste, Fotos und Unterschriften.',
  gewerk: null,
  felder: [],
  mitMaengelliste: true,
}

export function ProtokollDialog({ offen, onOffen, auftrag }: { offen: boolean; onOffen: (offen: boolean) => void; auftrag?: AuftragVorgabe }) {
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Neues Protokoll" beschreibung="Prüfung, Abnahme oder Übergabe: Vorlage wählen und vor Ort ausfüllen.">
      {/* Der Inhalt lebt nur, solange der Dialog offen ist. So startet jedes Öffnen leer. */}
      <Inhalt onOffen={onOffen} auftrag={auftrag} />
    </Dialog>
  )
}

function Inhalt({ onOffen, auftrag }: { onOffen: (offen: boolean) => void; auftrag?: AuftragVorgabe }) {
  const { betrieb, mitarbeiter } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const navigate = useNavigate()
  const anlegen = useProtokollAnlegen()
  const vorlagen = useQuery(vorlagenAbfrage)
  const { data: auftraege = [] } = useQuery({ ...protokollAuftraegeAbfrage, enabled: !auftrag })
  const { data: kunden = [] } = useQuery({ ...kundenAuswahlAbfrage, enabled: !auftrag })

  const [wahl, setWahl] = useState<Wahl | null>(null)
  const [titel, setTitel] = useState('')
  const [titelVonHand, setTitelVonHand] = useState(false)
  const [datum, setDatum] = useState(isoDatum())
  const [auftragId, setAuftragId] = useState<string | null>(null)
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [objektId, setObjektId] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)

  const gewaehlterAuftrag = auftraege.find((a) => a.id === auftragId)
  const { data: objekte = [] } = useQuery({ ...objekteAbfrage(kundeId ?? ''), enabled: !auftrag && !auftragId && Boolean(kundeId) })

  // Eigene aktive Vorlagen. Hat der Betrieb noch gar keine, stehen die mitgelieferten bereit.
  const eigene = vorlagen.data ?? []
  const nurStandard = vorlagen.isSuccess && eigene.length === 0
  const auswahl: Wahl[] = nurStandard
    ? standardVorlagenFuer(betrieb.gewerke).map((v) => ({
        schluessel: `standard:${v.bezeichnung}`,
        vorlageId: null,
        bezeichnung: v.bezeichnung,
        beschreibung: v.beschreibung,
        gewerk: v.gewerk,
        felder: v.felder,
        mitMaengelliste: v.mit_maengelliste,
      }))
    : eigene
        .filter((v) => v.aktiv)
        .map((v) => ({
          schluessel: v.id,
          vorlageId: v.id,
          bezeichnung: v.bezeichnung,
          beschreibung: v.beschreibung,
          gewerk: v.gewerk,
          felder: felderLesen(v.felder),
          mitMaengelliste: v.mit_maengelliste,
        }))

  function waehlen(w: Wahl) {
    setWahl(w)
    setFehler(null)
    if (!titelVonHand) setTitel(w.schluessel === OHNE.schluessel ? '' : w.bezeichnung)
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    // Der Kunden-Dialog aus KundeWahl hängt im React-Baum unter diesem Formular.
    if (e.target !== e.currentTarget) return
    setFehler(null)
    if (!wahl) return setFehler('Wähl eine Vorlage oder „Ohne Vorlage“.')
    if (!titel.trim()) return setFehler('Gib dem Protokoll einen Titel.')
    if (!datum) return setFehler('Trag das Datum ein.')
    anlegen.mutate(
      {
        titel: titel.trim(),
        durchgefuehrt_am: datum,
        vorlage_id: wahl.vorlageId,
        felder: wahl.felder,
        mit_maengelliste: wahl.mitMaengelliste,
        auftrag_id: auftrag?.id ?? auftragId,
        kunde_id: auftrag?.kundeId ?? gewaehlterAuftrag?.kunde_id ?? kundeId,
        objekt_id: auftrag ? auftrag.objektId : gewaehlterAuftrag ? gewaehlterAuftrag.objekt_id : objektId,
      },
      {
        onSuccess: (neu) => {
          onOffen(false)
          void navigate({ to: '/protokolle/$protokollId', params: { protokollId: neu.id } })
        },
        onError: (err) => setFehler(err.message),
      },
    )
  }

  return (
    <form onSubmit={absenden} noValidate className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold">
          Vorlage<span className="text-signal"> *</span>
        </p>
        {vorlagen.isPending ? (
          <Laden className="py-8" />
        ) : vorlagen.isError ? (
          <Meldung variante="fehler" className="mt-1">
            Die Vorlagen ließen sich nicht laden. {vorlagen.error.message}
          </Meldung>
        ) : (
          <>
            {nurStandard && (
              <p className="mt-0.5 text-sm text-grau">
                {buero
                  ? 'Dein Betrieb hat noch keine eigenen Vorlagen. Diese hier liefert Polier mit; unter „Vorlagen“ kannst du sie übernehmen und anpassen.'
                  : 'Dein Betrieb hat noch keine eigenen Vorlagen. Diese hier liefert Polier mit.'}
              </p>
            )}
            {!nurStandard && auswahl.length === 0 && <p className="mt-0.5 text-sm text-grau">Alle Vorlagen deines Betriebs sind inaktiv.</p>}
            <div role="radiogroup" aria-label="Vorlage" className="mt-1.5 flex flex-col gap-2">
              {[...auswahl, OHNE].map((w) => {
                const aktiv = wahl?.schluessel === w.schluessel
                return (
                  <button
                    key={w.schluessel}
                    type="button"
                    role="radio"
                    aria-checked={aktiv}
                    onClick={() => waehlen(w)}
                    className={cn(
                      'flex min-h-14 items-start gap-3 rounded-kachel border px-3.5 py-2.5 text-left transition-colors',
                      aktiv ? 'border-signal bg-signal-tint/60' : 'border-linie-stark bg-white hover:bg-beton',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                        aktiv ? 'border-signal bg-signal text-white' : 'border-linie-stark text-transparent',
                      )}
                      aria-hidden
                    >
                      <Check className="h-3 w-3" strokeWidth={3.5} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug">{w.bezeichnung}</span>
                      <span className="block text-sm text-grau">
                        {[
                          w.gewerk && w.gewerk in GEWERKE ? GEWERKE[w.gewerk as keyof typeof GEWERKE].name : null,
                          w.schluessel === OHNE.schluessel ? null : `${w.felder.length} ${w.felder.length === 1 ? 'Feld' : 'Felder'}`,
                          w.beschreibung,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-[1fr_11rem]">
        <Feld label="Titel" pflicht>
          {(id) => (
            <Eingabe
              id={id}
              value={titel}
              onChange={(e) => {
                setTitel(e.target.value)
                setTitelVonHand(true)
              }}
              placeholder="z. B. Abnahme Treppenhaus"
            />
          )}
        </Feld>
        <Feld label="Datum" pflicht>
          {(id) => <Eingabe id={id} type="date" value={datum} onChange={(e) => setDatum(e.target.value)} />}
        </Feld>
      </div>

      {!auftrag && (
        <>
          <Feld label="Auftrag" hinweis={gewaehlterAuftrag ? `Kunde und Objekt kommen vom Auftrag: ${gewaehlterAuftrag.kunden?.anzeigename ?? 'ohne Kunde'}.` : undefined}>
            {(id) => (
              <Auswahl
                id={id}
                value={auftragId ?? ''}
                onChange={(e) => {
                  setAuftragId(e.target.value || null)
                  setObjektId(null)
                }}
              >
                <option value="">Kein Auftrag</option>
                {auftraege.map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.nummer, a.titel, a.kunden?.anzeigename].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          {!auftragId && (
            <Feld label="Kunde">
              {(id) =>
                buero ? (
                  <KundeWahl
                    id={id}
                    wert={kundeId}
                    onWert={(k) => {
                      setKundeId(k)
                      setObjektId(null)
                    }}
                  />
                ) : (
                  <Auswahl
                    id={id}
                    value={kundeId ?? ''}
                    onChange={(e) => {
                      setKundeId(e.target.value || null)
                      setObjektId(null)
                    }}
                  >
                    <option value="">Kein Kunde</option>
                    {kunden.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.anzeigename}
                        {k.ort ? ` · ${k.ort}` : ''}
                      </option>
                    ))}
                  </Auswahl>
                )
              }
            </Feld>
          )}
          {!auftragId && kundeId && objekte.length > 0 && (
            <Feld label="Objekt">
              {(id) => (
                <Auswahl id={id} value={objektId ?? ''} onChange={(e) => setObjektId(e.target.value || null)}>
                  <option value="">Kein Objekt</option>
                  {objekte.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.bezeichnung}
                    </option>
                  ))}
                </Auswahl>
              )}
            </Feld>
          )}
        </>
      )}

      {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={anlegen.isPending} disabled={vorlagen.isPending}>
          Protokoll anlegen
        </Knopf>
      </DialogAktionen>
    </form>
  )
}
