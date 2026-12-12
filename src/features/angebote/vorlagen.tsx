import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArchiveRestore, BookmarkPlus, Eye, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Laden, Leer, Meldung } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { objekteListeAbfrage } from '#/features/objekte/abfragen'
import { geordnet, nummerieren, positionSumme, unterSummen } from '#/features/belege/typen'
import { datum } from '#/lib/format'
import { euro, menge } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import {
  angebotAusVorlage,
  angebotVorlagenAbfrage,
  papierkorbAbfrage,
  useAngebotLoeschen,
  useAngebotPapierkorb,
  useVorlageAendern,
  useVorlageLoeschen,
  vorlagePositionen,
  type AngebotVorlage,
} from './abfragen'

const anzahlPositionen = (v: AngebotVorlage) => vorlagePositionen(v).filter((p) => p.art === 'position').length

/** Neues Angebot aus einer Vorlage: Vorlage wählen, Kunde wählen, fertig ist der Entwurf. */
export function AusVorlageDialog({ offen, onOffen }: { offen: boolean; onOffen: (o: boolean) => void }) {
  const navigate = useNavigate()
  const { data: vorlagen, isPending } = useQuery({ ...angebotVorlagenAbfrage, enabled: offen })
  const { data: objekte = [] } = useQuery({ ...objekteListeAbfrage, enabled: offen })
  const [vorlageId, setVorlageId] = useState<string | null>(null)
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [objektId, setObjektId] = useState('')
  const anlegen = useMutation({
    mutationFn: () => angebotAusVorlage({ vorlageId: vorlageId!, kundeId: kundeId!, objektId: objektId || null }),
    onSuccess: (id) => navigate({ to: '/angebote/$angebotId', params: { angebotId: id } }),
    onError: (e) => toast.error(e.message),
  })
  const passendeObjekte = objekte.filter((o) => o.kunde_id === kundeId)

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Angebot aus Vorlage">
      {isPending ? (
        <Laden />
      ) : (vorlagen ?? []).length === 0 ? (
        <>
          <p className="py-4 text-grau">
            Noch keine Vorlage da. Öffne ein Angebot, das du so ähnlich öfter schreibst, und wähl dort im Menü <strong className="text-graphit">Als Vorlage speichern</strong>.
          </p>
          <DialogAktionen>
            <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
              Schließen
            </Knopf>
          </DialogAktionen>
        </>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (vorlageId && kundeId) anlegen.mutate()
          }}
        >
          <fieldset>
            <legend className="mb-1 text-sm font-semibold text-graphit">Vorlage</legend>
            <ul className="max-h-64 divide-y divide-linie overflow-y-auto rounded-kachel border border-linie">
              {(vorlagen ?? []).map((v) => (
                <li key={v.id}>
                  <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 has-[:checked]:bg-signal-tint">
                    <input type="radio" name="vorlage" className="mt-1 accent-signal" checked={vorlageId === v.id} onChange={() => setVorlageId(v.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold">{v.bezeichnung}</span>
                      {v.beschreibung && <span className="block break-words text-sm text-grau">{v.beschreibung}</span>}
                      <span className="block text-sm text-grau">
                        {anzahlPositionen(v)} {anzahlPositionen(v) === 1 ? 'Position' : 'Positionen'} · <span className="zahl">{euro(v.netto_cents)}</span> netto
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <Feld label="Kunde" pflicht>
            {(id) => (
              <KundeWahl
                id={id}
                wert={kundeId}
                onWert={(k) => {
                  setKundeId(k)
                  setObjektId('')
                }}
                pflicht
              />
            )}
          </Feld>
          {passendeObjekte.length > 0 && (
            <Feld label="Objekt">
              {(id) => (
                <Auswahl id={id} value={objektId} onChange={(e) => setObjektId(e.target.value)}>
                  <option value="">Kein Objekt</option>
                  {passendeObjekte.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.bezeichnung}
                    </option>
                  ))}
                </Auswahl>
              )}
            </Feld>
          )}
          <p className="text-sm text-grau">Preise und Texte kommen aus der Vorlage. Im Entwurf passt du alles an.</p>
          <DialogAktionen>
            <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
              Abbrechen
            </Knopf>
            <Knopf type="submit" laedt={anlegen.isPending} disabled={!vorlageId || !kundeId}>
              Angebot anlegen
            </Knopf>
          </DialogAktionen>
        </form>
      )}
    </Dialog>
  )
}

/** Vorlagen ansehen, umbenennen, löschen. */
export function VorlagenListe() {
  const { abo } = useKontext()
  const { data: vorlagen, isPending, error } = useQuery(angebotVorlagenAbfrage)
  const aendern = useVorlageAendern()
  const loeschen = useVorlageLoeschen()
  const [ansehen, setAnsehen] = useState<AngebotVorlage | null>(null)
  const [bearbeiten, setBearbeiten] = useState<AngebotVorlage | null>(null)
  const [weg, setWeg] = useState<AngebotVorlage | null>(null)

  if (isPending) return <Laden />
  if (error) return <Meldung variante="fehler">{error.message}</Meldung>
  if (vorlagen.length === 0)
    return (
      <Leer
        icon={BookmarkPlus}
        titel="Noch keine Vorlage"
        text="Öffne ein Angebot, das du so ähnlich öfter schreibst, und wähl im Menü „Als Vorlage speichern“. Beim nächsten Mal ist das Angebot in einer Minute fertig."
      />
    )

  return (
    <>
      <ul className="divide-y divide-linie">
        {vorlagen.map((v) => (
          <li key={v.id} className="flex items-start gap-2 px-4 py-3">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setAnsehen(v)}>
              <span className="block break-words font-semibold hover:text-signal-hover">{v.bezeichnung}</span>
              {v.beschreibung && <span className="block break-words text-sm text-grau">{v.beschreibung}</span>}
              <span className="block text-sm text-grau">
                {anzahlPositionen(v)} {anzahlPositionen(v) === 1 ? 'Position' : 'Positionen'} · <span className="zahl">{euro(v.netto_cents)}</span> netto · gespeichert am{' '}
                {datum(v.erstellt_am)}
              </span>
            </button>
            <div className="flex shrink-0 items-center">
              <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${v.bezeichnung} ansehen`} onClick={() => setAnsehen(v)}>
                <Eye className="h-4 w-4" />
              </Knopf>
              <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${v.bezeichnung} umbenennen`} disabled={!abo.schreibbar} onClick={() => setBearbeiten(v)}>
                <Pencil className="h-4 w-4" />
              </Knopf>
              <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${v.bezeichnung} löschen`} disabled={!abo.schreibbar} onClick={() => setWeg(v)}>
                <Trash2 className="h-4 w-4" />
              </Knopf>
            </div>
          </li>
        ))}
      </ul>

      <Dialog offen={ansehen !== null} onOffen={(o) => !o && setAnsehen(null)} titel={ansehen?.bezeichnung ?? ''} beschreibung={ansehen?.beschreibung ?? undefined} breite="breit">
        {ansehen && <VorlageInhalt vorlage={ansehen} />}
      </Dialog>

      <Dialog offen={bearbeiten !== null} onOffen={(o) => !o && setBearbeiten(null)} titel="Vorlage umbenennen" breite="schmal">
        {bearbeiten && (
          <VorlageNamen
            key={bearbeiten.id}
            vorlage={bearbeiten}
            laedt={aendern.isPending}
            onAbbrechen={() => setBearbeiten(null)}
            onSpeichern={(werte) =>
              aendern.mutate(
                { id: bearbeiten.id, ...werte },
                {
                  onSuccess: () => {
                    toast.success('Vorlage gespeichert')
                    setBearbeiten(null)
                  },
                  onError: (e) => toast.error(e.message),
                },
              )
            }
          />
        )}
      </Dialog>

      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Vorlage löschen?"
        text={`„${weg?.bezeichnung ?? ''}“ verschwindet aus der Auswahl. Angebote, die daraus entstanden sind, bleiben, wie sie sind.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Vorlage gelöscht')
              setWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}

function VorlageNamen({
  vorlage,
  laedt,
  onAbbrechen,
  onSpeichern,
}: {
  vorlage: AngebotVorlage
  laedt: boolean
  onAbbrechen: () => void
  onSpeichern: (werte: { bezeichnung: string; beschreibung: string }) => void
}) {
  const [bezeichnung, setBezeichnung] = useState(vorlage.bezeichnung)
  const [beschreibung, setBeschreibung] = useState(vorlage.beschreibung ?? '')
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (bezeichnung.trim()) onSpeichern({ bezeichnung, beschreibung })
      }}
    >
      <Feld label="Name der Vorlage" pflicht>
        {(id) => <Eingabe id={id} required maxLength={120} value={bezeichnung} onChange={(e) => setBezeichnung(e.target.value)} />}
      </Feld>
      <Feld label="Wofür ist sie gedacht?">{(id) => <Textfeld id={id} rows={2} maxLength={1000} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} />}</Feld>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={laedt} disabled={!bezeichnung.trim()}>
          Speichern
        </Knopf>
      </DialogAktionen>
    </form>
  )
}

/** Was in der Vorlage steckt: Texte und Positionen, ohne Kunde. */
function VorlageInhalt({ vorlage }: { vorlage: AngebotVorlage }) {
  const zeilen = geordnet(vorlagePositionen(vorlage))
  const unter = unterSummen(zeilen)
  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">{vorlage.titel}</p>
      {vorlage.vortext && <p className="whitespace-pre-line break-words text-grau">{vorlage.vortext}</p>}
      {zeilen.length === 0 ? (
        <p className="text-grau">Diese Vorlage hat keine Positionen.</p>
      ) : (
        <ul className="divide-y divide-linie rounded-kachel border border-linie">
          {nummerieren(zeilen).map(({ zeile: z, nummer }) =>
            z.art === 'titel' ? (
              <li key={z.id} className="bg-beton/70 px-3 py-2 font-semibold">
                <span className="zahl mr-2 font-normal text-grau">{nummer}</span>
                {z.kurztext}
              </li>
            ) : z.art === 'text' ? (
              <li key={z.id} className="whitespace-pre-line break-words px-3 py-2 text-grau">
                {z.kurztext}
              </li>
            ) : (
              <li key={z.id} className={`flex items-start gap-3 py-2 pr-3 ${z.eltern_id ? 'pl-8' : 'pl-3'}`}>
                <span className="zahl w-10 shrink-0 text-sm text-grau">{nummer}</span>
                <span className="min-w-0 flex-1">
                  <span className="break-words">{z.kurztext}</span>
                  {z.optional && <Badge className="ml-2">{z.alternativ ? 'Alternativ' : 'Bedarf'}</Badge>}
                  {!unter.has(z.id) && (
                    <span className="block text-sm text-grau">
                      {menge(z.menge)} {z.einheit} × <span className="zahl">{euro(z.einzelpreis_cents)}</span>
                    </span>
                  )}
                </span>
                <span className="zahl shrink-0">{euro(unter.get(z.id) ?? positionSumme(z))}</span>
              </li>
            ),
          )}
        </ul>
      )}
      {vorlage.nachtext && <p className="whitespace-pre-line break-words text-grau">{vorlage.nachtext}</p>}
      <p className="text-right">
        {vorlage.rabatt_prozent > 0 && <span className="mr-3 text-grau">Nachlass {menge(vorlage.rabatt_prozent)} %</span>}
        Netto <span className="zahl font-medium">{euro(vorlage.netto_cents)}</span>
      </p>
    </div>
  )
}

/** Papierkorb: weggelegte Angebote zurückholen oder endgültig löschen. */
export function PapierkorbListe() {
  const { abo } = useKontext()
  const { data: angebote, isPending, error } = useQuery(papierkorbAbfrage)
  const papierkorb = useAngebotPapierkorb()
  const loeschen = useAngebotLoeschen()
  const [weg, setWeg] = useState<{ id: string; nummer: string | null; titel: string } | null>(null)

  if (isPending) return <Laden />
  if (error) return <Meldung variante="fehler">{error.message}</Meldung>
  if (angebote.length === 0) return <Leer icon={Trash2} titel="Der Papierkorb ist leer" text="Angebote, die du wegwirfst, landen hier. Du holst sie zurück oder löschst sie endgültig." />

  return (
    <>
      <ul className="divide-y divide-linie">
        {angebote.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <Link to="/angebote/$angebotId" params={{ angebotId: a.id }} className="min-w-0 flex-1 basis-56">
              <span className="block truncate font-semibold hover:text-signal-hover">{a.titel}</span>
              <span className="block truncate text-sm text-grau">
                <span className="zahl">{a.nummer}</span> · {a.kunden?.anzeigename} · <span className="zahl">{euro(a.brutto_cents)}</span> · weggelegt am {datum(a.archiviert_am)}
              </span>
            </Link>
            {abo.schreibbar && (
              <div className="flex shrink-0 gap-2">
                <Knopf
                  variante="sekundaer"
                  groesse="klein"
                  disabled={papierkorb.isPending}
                  onClick={() => papierkorb.mutate({ id: a.id, weg: false }, { onSuccess: () => toast.success('Angebot wiederhergestellt'), onError: (e) => toast.error(e.message) })}
                >
                  <ArchiveRestore className="h-4 w-4" />
                  Wiederherstellen
                </Knopf>
                <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label={`${a.titel} endgültig löschen`} onClick={() => setWeg(a)}>
                  <Trash2 className="h-4 w-4" />
                </Knopf>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Endgültig löschen?"
        text={`${weg?.nummer ?? ''} „${weg?.titel ?? ''}“ wird mit allen Positionen gelöscht. Das lässt sich nicht zurücknehmen.`}
        aktion="Endgültig löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Angebot gelöscht')
              setWeg(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
