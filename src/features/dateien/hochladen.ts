import { neueKennung, pufferAusfuehren } from '#/features/zeiten/puffer-speicher'
import { FOTO_BEZUEGE, type FotoBezug } from '#/lib/puffer'
import { MAX_BYTES, verkleinern, type DateiBezug } from './abfragen'

/** Woran ein Foto auch ohne Netz gehängt werden kann: Es wartet dann auf dem Gerät. */
export const istPufferbar = (bezug: DateiBezug): bezug is FotoBezug => (FOTO_BEZUEGE as readonly string[]).includes(bezug)

/**
 * Legt ein Bild am Datensatz ab. Mit Netz geht es sofort hoch; ohne Netz
 * bleibt es auf dem Gerät und Polier lädt es nach (siehe #/lib/puffer).
 * Wirft, wenn die Datei kein Bild oder zu groß ist oder der Server ablehnt.
 */
export async function fotoMitPuffer(mitarbeiterId: string, betriebId: string, bezug: FotoBezug, bezugId: string, datei: File): Promise<'ok' | 'gepuffert'> {
  if (!datei.type.startsWith('image/')) throw new Error(`„${datei.name}“ ist kein Bild.`)
  const { blob, name, mime } = await verkleinern(datei)
  if (blob.size > MAX_BYTES) throw new Error(`„${datei.name}“ ist größer als 25 MB.`)
  return pufferAusfuehren(mitarbeiterId, { art: 'foto_anlegen', id: neueKennung(), werte: { betrieb_id: betriebId, bezug, bezug_id: bezugId, name: name.slice(-200), mime, groesse: blob.size } }, blob)
}
