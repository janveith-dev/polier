import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import {
  gewaehrleistungUebersichtAbfrage,
  useGewaehrleistungLoeschen,
  type Gewaehrleistung,
  type UebersichtZeile,
} from '#/features/gewaehrleistung/abfragen'
import { GRUNDLAGEN, gewaehrleistungAmpel } from '#/features/gewaehrleistung/ampel'
import { GewaehrleistungDialog } from '#/features/gewaehrleistung/dialog'
import { datum } from '#/lib/format'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/gewaehrleistung')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(gewaehrleistungUebersichtAbfrage),
  component: GewaehrleistungSeite,
})

type Ansicht = 'laufend' | 'abgelaufen'

function Frist({ zeile }: { zeile: UebersichtZeile }) {
  const ampel = gewaehrleistungAmpel(zeile.frist_bis)
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="zahl">{datum(zeile.frist_bis)}</span>
      {ampel.variante && <Badge variante={ampel.variante}>{ampel.text}</Badge>}
    </span>
  )
}

function GewaehrleistungSeite() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data, isPending } = useQuery(gewaehrleistungUebersichtAbfrage)
  const loeschen = useGewaehrleistungLoeschen()
  const [ansicht, setAnsicht] = useState<Ansicht>('laufend')
  const [dialog, setDialog] = useState<{ offen: boolean; eintrag?: Gewaehrleistung }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<UebersichtZeile | null>(null)

  const alle = data ?? []
  const abgelaufen = (z: UebersichtZeile) => gewaehrleistungAmpel(z.frist_bis).stufe === 'abgelaufen'
  const laufend = alle.filter((z) => !abgelaufen(z)).sort((a, b) => (a.frist_bis ?? '').localeCompare(b.frist_bis ?? ''))
  const vorbei = alle.filter(abgelaufen).sort((a, b) => (b.frist_bis ?? '').localeCompare(a.frist_bis ?? ''))
  const liste = ansicht === 'laufend' ? laufend : vorbei

  function bearbeiten(z: UebersichtZeile) {
    setDialog({
      offen: true,
      eintrag: {
        id: z.id ?? '',
        betrieb_id: z.betrieb_id ?? '',
        kunde_id: z.kunde_id ?? '',
        objekt_id: z.objekt_id,
        gegenstand: z.gegenstand ?? '',
        abnahme_am: z.abnahme_am ?? '',
        grundlage: z.grundlage ?? 'bgb',
        frist_bis: z.frist_bis ?? '',
        notiz: z.notiz,
        erstellt_am: '',
        aktualisiert_am: '',
      },
    })
  }

  const gegenstand = (z: UebersichtZeile) =>
    z.quelle === 'auftrag' && z.auftrag_id ? (
      <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: z.auftrag_id }}>
        <span className="zahl font-normal text-grau">{z.auftrag_nummer}</span> {z.gegenstand}
      </ZeilenLink>
    ) : (
      <span className="font-semibold">{z.gegenstand}</span>
    )
  const kunde = (z: UebersichtZeile) =>
    z.kunde_id && (
      <ZeilenLink to="/kunden/$kundeId" params={{ kundeId: z.kunde_id }} className="font-normal">
        {z.kunde_name}
      </ZeilenLink>
    )
  const maengel = (z: UebersichtZeile) => (z.maengel_offen ?? 0) > 0 && <Badge variante="fehler">{z.maengel_offen} {z.maengel_offen === 1 ? 'Mangel' : 'Mängel'} offen</Badge>
  const aktionen = (z: UebersichtZeile) =>
    schreibbar &&
    z.quelle === 'manuell' && (
      <div className="flex shrink-0 gap-1">
        <Knopf variante="still" groesse="klein" onClick={() => bearbeiten(z)} aria-label={`${z.gegenstand} bearbeiten`}>
          <Pencil className="h-4 w-4" />
        </Knopf>
        <Knopf variante="still" groesse="klein" onClick={() => setZuLoeschen(z)} aria-label={`${z.gegenstand} löschen`}>
          <Trash2 className="h-4 w-4" />
        </Knopf>
      </div>
    )

  return (
    <>
      <Seitenkopf
        titel="Gewährleistung"
        untertitel="Fristen aller abgenommenen Aufträge und eigener Einträge."
        aktionen={
          schreibbar && (
            <Knopf onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Neuer Eintrag
            </Knopf>
          )
        }
      />
      <Reiter
        className="mb-4"
        aktiv={ansicht}
        onWechsel={setAnsicht}
        werte={[
          { wert: 'laufend', label: 'Laufend', anzahl: laufend.length },
          { wert: 'abgelaufen', label: 'Abgelaufen', anzahl: vorbei.length },
        ]}
      />
      <Karte>
        <p className="border-b border-linie px-4 py-3 text-grau">
          Die Frist beginnt mit der Abnahme. Bei Aufträgen trägst du Abnahme und Grundlage am Auftrag ein, alles andere legst du hier als eigenen Eintrag an.
        </p>
        {isPending ? (
          <Laden />
        ) : liste.length === 0 ? (
          <Leer
            icon={ShieldCheck}
            titel={ansicht === 'laufend' ? 'Keine laufende Gewährleistung' : 'Nichts abgelaufen'}
            text={
              ansicht === 'laufend'
                ? 'Sobald du an einem Auftrag die Abnahme einträgst, läuft hier die Frist mit. Für ältere Arbeiten ohne Auftrag in Polier legst du einen eigenen Eintrag an.'
                : 'Abgelaufene Fristen landen hier, die zuletzt abgelaufene zuerst.'
            }
            aktion={ansicht === 'laufend' && schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Eintrag anlegen</Knopf>}
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Kunde</Th>
                    <Th>Gegenstand</Th>
                    <Th>Abnahme</Th>
                    <Th>Grundlage</Th>
                    <Th>Frist bis</Th>
                    <Th>Mängel</Th>
                    <Th className="w-24" />
                  </tr>
                </thead>
                <tbody>
                  {liste.map((z) => (
                    <tr key={`${z.quelle}-${z.id}`} className="hover:bg-beton/60">
                      <Td>{kunde(z)}</Td>
                      <Td>
                        {gegenstand(z)}
                        {z.notiz && <p className="max-w-xs truncate text-sm font-normal text-grau">{z.notiz}</p>}
                      </Td>
                      <Td className="zahl text-grau">{datum(z.abnahme_am)}</Td>
                      <Td className="text-grau">{z.grundlage ? GRUNDLAGEN[z.grundlage] : '–'}</Td>
                      <Td>
                        <Frist zeile={z} />
                      </Td>
                      <Td>{maengel(z)}</Td>
                      <Td className="text-right">{aktionen(z)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {liste.map((z) => (
                <li key={`${z.quelle}-${z.id}`} className="flex items-start gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{gegenstand(z)}</p>
                    <p className="text-sm text-grau">
                      {kunde(z)} · Abnahme <span className="zahl">{datum(z.abnahme_am)}</span> · {z.grundlage ? GRUNDLAGEN[z.grundlage] : '–'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-sm text-grau">bis</span>
                      <Frist zeile={z} />
                      {maengel(z)}
                    </div>
                  </div>
                  {aktionen(z)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <GewaehrleistungDialog key={dialog.eintrag?.id ?? 'neu'} offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} eintrag={dialog.eintrag} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Eintrag löschen?"
        text={`„${zuLoeschen?.gegenstand}“ wird gelöscht. Aufträge sind davon nicht betroffen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen?.id &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Eintrag gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
