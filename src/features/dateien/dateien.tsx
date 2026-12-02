import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Camera, ExternalLink, FileText, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { Karte, KartenKopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { istBuero, useKontext } from '#/lib/kontext'
import { datumZeit } from '#/lib/format'
import { dateienAbfrage, groesse, istBild, useDateiLoeschen, useDateienHochladen, type Datei, type DateiBezug } from './abfragen'

interface DateienProps {
  bezug: DateiBezug
  bezugId: string
  /** Kleine Kacheln für Listen (Bautagebuch, Mängel, Räume). */
  kompakt?: boolean
  className?: string
}

/** Fotos und Dateien zu einem Datensatz: ansehen, aufnehmen, hochladen, löschen. */
export function Dateien({ bezug, bezugId, kompakt, className }: DateienProps) {
  const { betrieb, mitarbeiter, abo } = useKontext()
  const { data: dateien = [] } = useQuery(dateienAbfrage(bezug, bezugId))
  const hochladen = useDateienHochladen(bezug, bezugId, betrieb.id)
  const loeschen = useDateiLoeschen(bezug, bezugId)
  const eingabe = useRef<HTMLInputElement>(null)
  const [offen, setOffen] = useState<Datei | null>(null)
  const kachel = kompakt ? 'h-16 w-16' : 'h-24 w-24'
  const darfLoeschen = (d: Datei) => abo.schreibbar && (istBuero(mitarbeiter.rolle) || d.erstellt_von === mitarbeiter.id)

  function gewaehlt(liste: FileList | null) {
    if (!liste || liste.length === 0) return
    hochladen.mutate([...liste], {
      onSuccess: (anzahl) => toast.success(anzahl === 1 ? 'Datei hochgeladen' : `${anzahl} Dateien hochgeladen`),
      onError: (e) => toast.error(e.message, { duration: 8000 }),
    })
    if (eingabe.current) eingabe.current.value = ''
  }

  if (dateien.length === 0 && !abo.schreibbar) return null

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {dateien.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => setOffen(d)}
          className={cn('group relative shrink-0 overflow-hidden rounded-knopf border border-linie bg-beton', kachel)}
          aria-label={`${d.name} ansehen`}
        >
          {istBild(d.mime) && d.url ? (
            <img src={d.url} alt={d.name} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
          ) : (
            <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-grau">
              <FileText className={kompakt ? 'h-5 w-5' : 'h-6 w-6'} strokeWidth={1.7} />
              <span className="w-full truncate text-center text-[10px] leading-none">{d.name.split('.').pop()?.toUpperCase()}</span>
            </span>
          )}
        </button>
      ))}
      {abo.schreibbar && (
        <label
          className={cn(
            'flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-knopf border border-dashed border-linie-stark text-grau transition-colors hover:border-signal hover:text-signal-hover focus-within:border-signal',
            kachel,
            hochladen.isPending && 'pointer-events-none opacity-70',
          )}
        >
          {hochladen.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className={kompakt ? 'h-5 w-5' : 'h-6 w-6'} strokeWidth={1.7} />}
          <span className={cn('font-semibold leading-none', kompakt ? 'text-[10.5px]' : 'text-xs')}>{hochladen.isPending ? 'Lädt' : 'Foto'}</span>
          <input
            ref={eingabe}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            aria-label="Foto oder Datei hinzufügen"
            onChange={(e) => gewaehlt(e.target.files)}
          />
        </label>
      )}

      <Dialog offen={offen !== null} onOffen={(o) => !o && setOffen(null)} titel={offen?.name ?? ''} beschreibung={offen ? [datumZeit(offen.erstellt_am), groesse(offen.groesse)].filter(Boolean).join(' · ') : undefined} breite="breit">
        {offen &&
          (istBild(offen.mime) && offen.url ? (
            <img src={offen.url} alt={offen.name} className="mx-auto max-h-[62vh] w-auto rounded-knopf object-contain" />
          ) : (
            <p className="flex items-center gap-3 rounded-kachel border border-linie p-4 text-grau">
              <FileText className="h-6 w-6 shrink-0" strokeWidth={1.7} />
              Diese Datei lässt sich nicht als Vorschau zeigen. Öffne sie in einem neuen Fenster.
            </p>
          ))}
        <DialogAktionen>
          {offen && darfLoeschen(offen) && (
            <Knopf
              variante="gefahr"
              laedt={loeschen.isPending}
              onClick={() =>
                loeschen.mutate(offen, {
                  onSuccess: () => {
                    toast.success('Datei gelöscht')
                    setOffen(null)
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              <Trash2 className="h-4 w-4" />
              Löschen
            </Knopf>
          )}
          {offen?.url && (
            <a href={offen.url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center gap-2 rounded-knopf border border-linie-stark bg-white px-4 font-semibold hover:bg-beton">
              <ExternalLink className="h-4 w-4" />
              In neuem Fenster öffnen
            </a>
          )}
        </DialogAktionen>
      </Dialog>
    </div>
  )
}

/** Dateien als eigene Karte, etwa in der Auftragsakte. */
export function DateienKarte({ bezug, bezugId, titel = 'Fotos und Dateien' }: { bezug: DateiBezug; bezugId: string; titel?: string }) {
  const { abo } = useKontext()
  const { data: dateien = [] } = useQuery(dateienAbfrage(bezug, bezugId))
  return (
    <Karte>
      <KartenKopf titel={titel} aktion={dateien.length > 0 ? <span className="zahl text-sm text-grau">{dateien.length}</span> : undefined} />
      <div className="p-5">
        {dateien.length === 0 && !abo.schreibbar ? <p className="text-grau">Keine Dateien.</p> : <Dateien bezug={bezug} bezugId={bezugId} />}
        {dateien.length === 0 && abo.schreibbar && <p className="mt-3 text-sm text-grau">Fotos vom Handy werden vor dem Hochladen verkleinert. Auch PDFs gehen.</p>}
      </div>
    </Karte>
  )
}
