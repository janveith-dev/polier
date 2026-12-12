// Adressen, die die Seite des Kunden lädt oder öffnet, werden vorher geprüft.
// Der Bericht steht in der Datenbank, aber nichts davon wird blind eingesetzt.

/** Foto im bericht: nur eine signierte Adresse aus dem Ordner "dateien" des eigenen Supabase. */
export function fotoAdresseErlaubt(url: unknown, supabaseUrl: string | undefined): url is string {
  if (typeof url !== 'string' || !supabaseUrl || url.length > 2000) return false
  const basis = supabaseUrl.replace(/\/+$/, '')
  if (!url.startsWith(`${basis}/storage/v1/object/sign/dateien/`)) return false
  try {
    const u = new URL(url)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === new URL(basis).origin
  } catch {
    return false
  }
}

/** Weg zu Google: nur https, keine Leerzeichen, eine gültige Adresse. */
export function googleAdresseErlaubt(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('https://') || /\s/.test(url) || url.length > 500) return false
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}
