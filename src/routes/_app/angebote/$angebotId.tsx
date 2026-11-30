import { useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Check, Copy, CopyPlus, Eye, HardHat, Mail, MoreHorizontal, Printer, Send, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Badge, Karte, KartenKopf, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { PositionenEditor, type EditorHandle } from '#/features/belege/positionen-editor'
import { Verlauf } from '#/features/verlauf/verlauf'
import {
  angebotAbfrage,
  angebotDuplizieren,
  angebotPortalAbfrage,
  angebotPositionenAbfrage,
  angebotPositionenApi,
  portalUrl,
  useAngebotAendern,
} from '#/features/angebote/abfragen'
import { daten, supabase } from '#/lib/supabase'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum, datumZeit, tageBis } from '#/lib/format'
import { euro } from '#/lib/geld'
import { ANGEBOT_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/angebote/$angebotId')({
  beforeLoad: nurBuero,
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(angebotAbfrage(params.angebotId)),
      context.queryClient.ensureQueryData(angebotPositionenAbfrage(params.angebotId)),
    ]),
  component: AngebotSeite,
})

function AngebotSeite() {
  const { angebotId } = Route.useParams()
  const { abo, betrieb, mitarbeiter } = useKontext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: angebot } = useSuspenseQuery(angebotAbfrage(angebotId))
  const { data: positionen } = useSuspenseQuery(angebotPositionenAbfrage(angebotId))
  const { data: portal } = useQuery(angebotPortalAbfrage(angebotId))
  const editor = useRef<EditorHandle>(null)
  const aendern = useAngebotAendern(angebotId)
  const [versandLink, setVersandLink] = useState<string | null>(null)
  const [frage, setFrage] = useState<'annehmen' | 'ablehnen' | 'loeschen' | null>(null)

  const entschieden = angebot.status === 'angenommen' || angebot.status === 'abgelehnt'
  const gesperrt = entschieden || !abo.schreibbar
  const kunde = angebot.kunden
  const status = ANGEBOT_STATUS[angebot.status]
  const resttage = tageBis(angebot.gueltig_bis)
  const neuLaden = () => queryClient.invalidateQueries({ queryKey: ['angebote'] })

  const versenden = useMutation({
    mutationFn: async () => {
      await editor.current?.sichern()
      return daten(await supabase.rpc('angebot_versenden', { p_angebot_id: angebotId }))
    },
    onSuccess: (token) => {
      setVersandLink(portalUrl(token))
      void neuLaden()
      void queryClient.invalidateQueries({ queryKey: ['verlauf'] })
      void queryClient.invalidateQueries({ queryKey: ['aufgaben'] })
    },
    onError: (e) => toast.error(e.message),
  })

  const annehmen = useMutation({
    mutationFn: async () => {
      await editor.current?.sichern()
      return daten(await supabase.rpc('angebot_annehmen', { p_angebot_id: angebotId }))
    },
    onSuccess: (auftragId) => {
      toast.success('Angebot angenommen, Auftrag angelegt')
      void neuLaden()
      void queryClient.invalidateQueries({ queryKey: ['auftraege'] })
      void navigate({ to: '/auftraege/$auftragId', params: { auftragId } })
    },
    onError: (e) => toast.error(e.message),
  })

  const ablehnen = useMutation({
    mutationFn: async () => daten(await supabase.from('angebote').update({ status: 'abgelehnt', abgelehnt_am: new Date().toISOString() }).eq('id', angebotId).select('id')),
    onSuccess: () => {
      toast.success('Angebot als abgelehnt markiert')
      setFrage(null)
      void neuLaden()
    },
    onError: (e) => toast.error(e.message),
  })

  const loeschen = useMutation({
    mutationFn: async () => daten(await supabase.from('angebote').delete().eq('id', angebotId).select('id')),
    onSuccess: () => {
      toast.success('Angebot gelöscht')
      void neuLaden()
      void navigate({ to: '/angebote' })
    },
    onError: (e) => toast.error(e.message),
  })

  const duplizieren = useMutation({
    mutationFn: () => angebotDuplizieren(angebot),
    onSuccess: (id) => {
      toast.success('Kopie angelegt')
      void neuLaden()
      void navigate({ to: '/angebote/$angebotId', params: { angebotId: id } })
    },
    onError: (e) => toast.error(e.message),
  })

  // Kopf-Felder speichern beim Verlassen, wie die Positionen.
  type KopfFeld = 'titel' | 'datum' | 'gueltig_bis' | 'vortext' | 'nachtext'
  const [kopf, setKopf] = useState<Record<KopfFeld, string>>({
    titel: angebot.titel,
    datum: angebot.datum,
    gueltig_bis: angebot.gueltig_bis ?? '',
    vortext: angebot.vortext ?? '',
    nachtext: angebot.nachtext ?? '',
  })
  const feld = (name: KopfFeld) => ({
    value: kopf[name],
    disabled: gesperrt,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setKopf((alt) => ({ ...alt, [name]: e.target.value })),
    onBlur: () => {
      const wert = kopf[name].trim()
      if (wert === (angebot[name] ?? '')) return
      if ((name === 'titel' || name === 'datum') && wert === '') {
        setKopf((alt) => ({ ...alt, [name]: angebot[name] ?? '' }))
        return
      }
      aendern.mutate({ [name]: wert === '' ? null : wert }, { onError: (err) => toast.error(err.message) })
    },
  })

  return (
    <>
      <Seitenkopf
        titel={angebot.titel}
        zurueck={{ to: '/angebote' }}
        badge={
          <>
            <Badge variante={status.variante}>{status.label}</Badge>
            {angebot.typ === 'nachtrag' && <Badge>Nachtrag</Badge>}
          </>
        }
        untertitel={
          <>
            <span className="zahl">{angebot.nummer}</span> ·{' '}
            <Link to="/kunden/$kundeId" params={{ kundeId: angebot.kunde_id }} className="font-semibold hover:text-signal-hover">
              {kunde?.anzeigename}
            </Link>
          </>
        }
        aktionen={
          <>
            {angebot.status === 'entwurf' && abo.schreibbar && (
              <Knopf onClick={() => versenden.mutate()} laedt={versenden.isPending}>
                <Send className="h-4 w-4" />
                Versenden
              </Knopf>
            )}
            {angebot.status === 'versendet' && abo.schreibbar && (
              <>
                <Knopf onClick={() => setFrage('annehmen')}>
                  <Check className="h-4 w-4" />
                  Angenommen
                </Knopf>
                <Knopf variante="sekundaer" onClick={() => versenden.mutate()} laedt={versenden.isPending}>
                  <Mail className="h-4 w-4" />
                  Link
                </Knopf>
              </>
            )}
            {angebot.status === 'angenommen' && angebot.auftrag_id && (
              <KnopfLink to="/auftraege/$auftragId" params={{ auftragId: angebot.auftrag_id }}>
                <HardHat className="h-4 w-4" />
                Zum Auftrag
              </KnopfLink>
            )}
            <KnopfLink variante="sekundaer" to="/angebote/$angebotId/druck" params={{ angebotId }}>
              <Printer className="h-4 w-4" />
              <span className="max-sm:hidden">Druckansicht</span>
            </KnopfLink>
            <Menue
              ausloeser={
                <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                  <MoreHorizontal className="h-4 w-4" />
                </Knopf>
              }
            >
              {abo.schreibbar && (
                <MenuePunkt icon={CopyPlus} onSelect={() => duplizieren.mutate()}>
                  Kopie anlegen
                </MenuePunkt>
              )}
              {angebot.status === 'entwurf' && abo.schreibbar && (
                <MenuePunkt icon={Check} onSelect={() => setFrage('annehmen')}>
                  Direkt als angenommen markieren
                </MenuePunkt>
              )}
              {angebot.status === 'versendet' && abo.schreibbar && (
                <MenuePunkt icon={X} onSelect={() => setFrage('ablehnen')}>
                  Als abgelehnt markieren
                </MenuePunkt>
              )}
              {angebot.status !== 'angenommen' && abo.schreibbar && (
                <>
                  <MenueTrenner />
                  <MenuePunkt icon={Trash2} gefahr onSelect={() => setFrage('loeschen')}>
                    Löschen
                  </MenuePunkt>
                </>
              )}
            </Menue>
          </>
        }
      />

      {entschieden && (
        <Meldung variante={angebot.status === 'angenommen' ? 'erfolg' : 'fehler'} className="mb-5">
          {angebot.status === 'angenommen' ? (
            <>
              <strong>Angenommen am {datum(angebot.angenommen_am)}</strong>
              {angebot.unterschrift_name ? ` von ${angebot.unterschrift_name}, online mit Unterschrift.` : '.'} Der Inhalt ist jetzt fest. Für Änderungen legst du eine Kopie oder
              einen Nachtrag an.
            </>
          ) : (
            <>
              <strong>Abgelehnt am {datum(angebot.abgelehnt_am)}.</strong> Für einen neuen Anlauf legst du eine Kopie an.
            </>
          )}
        </Meldung>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Karte>
            <div className="grid gap-x-4 gap-y-3.5 p-5 sm:grid-cols-4">
              <Feld label="Titel" className="sm:col-span-2">
                {(id) => <Eingabe id={id} {...feld('titel')} />}
              </Feld>
              <Feld label="Datum">{(id) => <Eingabe id={id} type="date" {...feld('datum')} />}</Feld>
              <Feld label="Gültig bis">{(id) => <Eingabe id={id} type="date" {...feld('gueltig_bis')} />}</Feld>
              <Feld label="Einleitung" className="sm:col-span-4">
                {(id) => (
                  <Textfeld
                    id={id}
                    rows={2}
                   
                    placeholder="Vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen folgende Leistungen an:"
                    {...feld('vortext')}
                  />
                )}
              </Feld>
            </div>
          </Karte>

          <Karte>
            <KartenKopf titel="Positionen" />
            <PositionenEditor
              ref={editor}
              positionen={positionen}
              api={angebotPositionenApi(angebotId)}
              gesperrt={gesperrt}
              mitOptional
              standardUst={betrieb.kleinunternehmer ? 0 : 19}
              onGespeichert={() => void queryClient.invalidateQueries({ queryKey: ['angebote', angebotId] })}
            />
          </Karte>

          <Karte>
            <div className="p-5">
              <Feld label="Schlusstext">
                {(id) => (
                  <Textfeld
                    id={id}
                    rows={3}
                   
                    placeholder="Zahlungsbedingungen, Ausführungszeitraum, Hinweise"
                    {...feld('nachtext')}
                  />
                )}
              </Feld>
            </div>
          </Karte>
        </div>

        <div className="flex flex-col gap-5">
          <Karte>
            <KartenKopf titel="Stand" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-4 p-5">
              <Angabe label="Netto">
                <span className="zahl">{euro(angebot.netto_cents)}</span>
              </Angabe>
              <Angabe label="Brutto">
                <span className="zahl font-medium">{euro(angebot.brutto_cents)}</span>
              </Angabe>
              <Angabe label="Versendet">{angebot.versendet_am && datum(angebot.versendet_am)}</Angabe>
              <Angabe label="Gültig">
                {angebot.gueltig_bis &&
                  (entschieden || resttage === null ? (
                    datum(angebot.gueltig_bis)
                  ) : resttage < 0 ? (
                    <span className="font-semibold text-fehler">abgelaufen</span>
                  ) : (
                    `noch ${resttage} ${resttage === 1 ? 'Tag' : 'Tage'}`
                  ))}
              </Angabe>
              {portal && (
                <Angabe label="Kundenportal" className="col-span-2">
                  <span className="inline-flex items-center gap-2">
                    <Eye className="h-4 w-4 text-grau" strokeWidth={1.7} />
                    {portal.erstmals_geoeffnet_am ? (
                      <span>
                        {portal.aufrufe} {portal.aufrufe === 1 ? 'Aufruf' : 'Aufrufe'}, zuletzt {datumZeit(portal.zuletzt_geoeffnet_am)}
                      </span>
                    ) : (
                      <span className="text-grau">Noch nicht geöffnet</span>
                    )}
                  </span>
                </Angabe>
              )}
              {angebot.objekte && (
                <Angabe label="Objekt" className="col-span-2">
                  {angebot.objekte.bezeichnung}
                </Angabe>
              )}
              {angebot.auftraege && (
                <Angabe label="Auftrag" className="col-span-2">
                  <Link to="/auftraege/$auftragId" params={{ auftragId: angebot.auftraege.id }} className="font-semibold hover:text-signal-hover">
                    <span className="zahl font-normal text-grau">{angebot.auftraege.nummer}</span> {angebot.auftraege.titel}
                  </Link>
                </Angabe>
              )}
            </div>
            {angebot.unterschrift_bild && (
              <div className="border-t border-linie p-5">
                <div className="eyebrow">Unterschrift</div>
                <img src={angebot.unterschrift_bild} alt={`Unterschrift ${angebot.unterschrift_name ?? ''}`} className="mt-1 h-20 w-auto" />
              </div>
            )}
          </Karte>
          <Verlauf bezug={{ angebot_id: angebotId }} weitere={{ kunde_id: angebot.kunde_id, anfrage_id: angebot.anfrage_id ?? undefined }} />
        </div>
      </div>

      <VersandDialog
        link={versandLink}
        onZu={() => setVersandLink(null)}
        empfaenger={kunde?.email ?? ''}
        betreff={`Ihr Angebot ${angebot.nummer} von ${betrieb.name}`}
        text={
          `Guten Tag${kunde?.nachname ? ` ${[kunde.anrede, kunde.nachname].filter(Boolean).join(' ')}` : ''},\n\n` +
          `vielen Dank für Ihre Anfrage. Ihr Angebot ${angebot.nummer} „${angebot.titel}“ können Sie hier ansehen und direkt online annehmen:\n\n` +
          `${versandLink}\n\nBei Fragen melden Sie sich gern.\n\nFreundliche Grüße\n${mitarbeiter.vorname} ${mitarbeiter.nachname}\n${betrieb.name}`
        }
      />

      <Bestaetigen
        offen={frage === 'annehmen'}
        onOffen={(o) => !o && setFrage(null)}
        titel="Angebot annehmen?"
        text="Polier legt daraus den Auftrag an. Das Angebot lässt sich danach nicht mehr ändern."
        aktion="Annehmen und Auftrag anlegen"
        laedt={annehmen.isPending}
        onBestaetigt={() => annehmen.mutate()}
      />
      <Bestaetigen
        offen={frage === 'ablehnen'}
        onOffen={(o) => !o && setFrage(null)}
        titel="Als abgelehnt markieren?"
        text="Der Kunde kann das Angebot danach nicht mehr online annehmen."
        aktion="Als abgelehnt markieren"
        gefahr
        laedt={ablehnen.isPending}
        onBestaetigt={() => ablehnen.mutate()}
      />
      <Bestaetigen
        offen={frage === 'loeschen'}
        onOffen={(o) => !o && setFrage(null)}
        titel="Angebot löschen?"
        text={`${angebot.nummer} „${angebot.titel}“ wird mit allen Positionen gelöscht. Das lässt sich nicht zurücknehmen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() => loeschen.mutate()}
      />
    </>
  )
}

function VersandDialog({ link, onZu, empfaenger, betreff, text }: { link: string | null; onZu: () => void; empfaenger: string; betreff: string; text: string }) {
  return (
    <Dialog offen={link !== null} onOffen={(o) => !o && onZu()} titel="Angebot ist raus" beschreibung="Über diesen Link sieht dein Kunde das Angebot und nimmt es mit Unterschrift an.">
      <div className="flex gap-2">
        <Eingabe readOnly value={link ?? ''} onFocus={(e) => e.currentTarget.select()} aria-label="Link zum Kundenportal" className="zahl text-sm" />
        <Knopf
          variante="sekundaer"
          className="shrink-0"
          onClick={() => {
            void navigator.clipboard.writeText(link ?? '').then(() => toast.success('Link kopiert'))
          }}
        >
          <Copy className="h-4 w-4" />
          Kopieren
        </Knopf>
      </div>
      <p className="mt-3 text-sm text-grau">
        Polier verschickt die Mail noch nicht selbst. Öffne sie in deinem Mailprogramm oder schick den Link per WhatsApp. In fünf Tagen erinnert dich Polier ans Nachfassen.
      </p>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onZu}>
          Fertig
        </Knopf>
        <a
          className="inline-flex h-10 items-center justify-center gap-2 rounded-knopf bg-signal px-4 font-semibold text-white hover:bg-signal-hover"
          href={`mailto:${encodeURIComponent(empfaenger)}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`}
        >
          <Mail className="h-4 w-4" />
          Im Mailprogramm öffnen
        </a>
      </DialogAktionen>
    </Dialog>
  )
}
