/** Kopiert Text in die Zwischenablage. Gibt zurück, ob es geklappt hat. */
export async function kopieren(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Ohne sichere Verbindung fehlt die Zwischenablage-Schnittstelle: Auswahl und Kopierbefehl.
    try {
      const feld = document.createElement('textarea')
      feld.value = text
      feld.setAttribute('readonly', '')
      feld.style.position = 'fixed'
      feld.style.opacity = '0'
      document.body.appendChild(feld)
      feld.select()
      const ok = document.execCommand('copy')
      feld.remove()
      return ok
    } catch {
      return false
    }
  }
}
