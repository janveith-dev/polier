// Fotolager des Geräts. Ein Foto, das ohne Netz aufgenommen wurde, liegt
// hier, bis es hochgeladen ist. Der Zwischenspeicher (#/lib/puffer) merkt
// sich nur die Angaben zum Foto; das Bild selbst ist zu groß für den
// einfachen Speicher des Browsers und kommt deshalb in dessen Datenbank.
//
// Schlüssel ist die Kennung des Vorgangs. Ist ein Foto übertragen oder hat
// der Nutzer den Hinweis auf ein abgelehntes entfernt, wird es hier gelöscht.

const DATENBANK = 'polier-fotolager'
const LAGER = 'fotos'

function oeffnen(): Promise<IDBDatabase> {
  return new Promise((fertig, fehler) => {
    if (typeof indexedDB === 'undefined') {
      fehler(new Error('Dieses Gerät kann Fotos nicht zwischenspeichern.'))
      return
    }
    const anfrage = indexedDB.open(DATENBANK, 1)
    anfrage.onupgradeneeded = () => {
      if (!anfrage.result.objectStoreNames.contains(LAGER)) anfrage.result.createObjectStore(LAGER)
    }
    anfrage.onsuccess = () => fertig(anfrage.result)
    anfrage.onerror = () => fehler(anfrage.error ?? new Error('Das Fotolager lässt sich nicht öffnen.'))
    anfrage.onblocked = () => fehler(new Error('Das Fotolager ist gerade gesperrt.'))
  })
}

async function ausfuehren<T>(modus: IDBTransactionMode, tun: (lager: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await oeffnen()
  try {
    return await new Promise<T>((fertig, fehler) => {
      const vorgang = db.transaction(LAGER, modus)
      const anfrage = tun(vorgang.objectStore(LAGER))
      // Erst mit dem Abschluss des Vorgangs liegt das Bild sicher auf dem Gerät.
      vorgang.oncomplete = () => fertig(anfrage.result)
      vorgang.onerror = () => fehler(vorgang.error ?? anfrage.error ?? new Error('Das Fotolager hat nicht geantwortet.'))
      vorgang.onabort = () => fehler(vorgang.error ?? new Error('Der Speicher dieses Geräts ist voll.'))
    })
  } finally {
    db.close()
  }
}

/** Legt das Bild ab. Wirft, wenn das Gerät es nicht speichern kann (Speicher voll, privater Modus). */
export async function fotoAblegen(id: string, bild: Blob): Promise<void> {
  await ausfuehren('readwrite', (lager) => lager.put(bild, id))
}

/** Das abgelegte Bild oder `null`, wenn es nicht mehr auf dem Gerät liegt. */
export async function fotoHolen(id: string): Promise<Blob | null> {
  try {
    const wert: unknown = await ausfuehren('readonly', (lager) => lager.get(id))
    return wert instanceof Blob ? wert : null
  } catch {
    return null
  }
}

/** Räumt ein Bild weg. Fehlt es schon, ist das auch recht. */
export async function fotoEntfernen(id: string): Promise<void> {
  try {
    await ausfuehren('readwrite', (lager) => lager.delete(id))
  } catch {
    // Ein Bild, das liegen bleibt, schadet nicht; es belegt nur Platz.
  }
}
