// Serverfunktion „mail-senden“: der Bote zwischen Postausgang und Mailserver.
//
// Sie hat keine eigenen Rechte in der Datenbank. Jeder Zugriff läuft mit dem
// Token des Mitarbeiters, der senden will; ob er darf, entscheidet die
// Datenbank in mail_abholen. Die Funktion kennt nur den Zugang zum Mailserver.
//
//   GET   sagt, ob der Versand eingerichtet ist
//   POST  { mail_id } holt die Mail ab, übergibt sie und meldet das Ergebnis
//
// Einstellungen (Secrets der Funktion):
//   MAIL_SMTP_HOST, MAIL_SMTP_PORT (465), MAIL_SMTP_SICHERHEIT (tls | starttls | keine),
//   MAIL_SMTP_NUTZER, MAIL_SMTP_PASSWORT, MAIL_ABSENDER (Adresse), MAIL_HELO (sonst Domain des Absenders)

import { adresseAscii, mailBauen } from './mime.ts'
import { fehlertext, smtpSenden, SmtpFehler } from './smtp.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const antwort = (inhalt: unknown, status = 200) =>
  new Response(JSON.stringify(inhalt), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } })

interface Zugang {
  host: string
  port: number
  sicherheit: 'tls' | 'starttls' | 'keine'
  nutzer: string | null
  passwort: string | null
  absender: string
  helo: string
}

/** Liest den Zugang zum Mailserver. Ohne vollständige Angaben gibt es keinen Versand. */
function zugangLesen(): Zugang | null {
  const host = Deno.env.get('MAIL_SMTP_HOST')?.trim()
  const absender = adresseAscii(Deno.env.get('MAIL_ABSENDER'))
  if (!host || !absender) return null
  const sicherheit = (Deno.env.get('MAIL_SMTP_SICHERHEIT') ?? 'tls').trim().toLowerCase()
  if (sicherheit !== 'tls' && sicherheit !== 'starttls' && sicherheit !== 'keine') return null
  const port = Number(Deno.env.get('MAIL_SMTP_PORT') ?? (sicherheit === 'tls' ? 465 : 587))
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  const nutzer = Deno.env.get('MAIL_SMTP_NUTZER')?.trim() || null
  // Ein Passwort geht nie über eine offene Leitung.
  if (nutzer && sicherheit === 'keine') return null
  return {
    host,
    port,
    sicherheit,
    nutzer,
    passwort: Deno.env.get('MAIL_SMTP_PASSWORT') ?? null,
    absender,
    helo: Deno.env.get('MAIL_HELO')?.trim() || absender.slice(absender.lastIndexOf('@') + 1),
  }
}

class Abgelehnt extends Error {
  readonly status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}

/** Ruft eine Funktion der Datenbank mit dem Token des Aufrufers. */
async function rpc(name: string, werte: Record<string, unknown>, kopf: { authorization: string; apikey: string }): Promise<unknown> {
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: kopf.authorization, apikey: kopf.apikey },
    body: JSON.stringify(werte),
  })
  const text = await r.text()
  let daten: unknown = null
  try {
    daten = text ? JSON.parse(text) : null
  } catch {
    daten = null
  }
  if (!r.ok) {
    const meldung = typeof daten === 'object' && daten !== null && 'message' in daten && typeof daten.message === 'string' ? daten.message : 'Die Anfrage wurde abgelehnt.'
    throw new Abgelehnt(r.status >= 400 && r.status < 500 ? r.status : 502, meldung)
  }
  return daten
}

interface Abgeholt {
  id: string
  versuch: number
  an: string
  an_name: string | null
  betreff: string
  text: string
  absender_name: string
  antwort_an: string
  anhang?: { name: string; typ: string; inhalt: string } | null
}

const ZEIT_MS = 25_000

/** Die Mail geht gar nicht erst zum Mailserver. Der Text ist für den Betrieb gedacht. */
class Unversendbar extends Error {}

async function uebergeben(zugang: Zugang, mail: Abgeholt): Promise<void> {
  const an = adresseAscii(mail.an)
  if (!an) throw new Unversendbar('An diese Adresse kann Polier nicht schreiben. Prüf die Schreibweise.')
  const antwortAn = adresseAscii(mail.antwort_an)
  if (!antwortAn) throw new Unversendbar('Die E-Mail-Adresse deines Betriebs taugt nicht als Antwortadresse. Prüf sie in den Einstellungen.')
  const nachricht = mailBauen({
    von: zugang.absender,
    vonName: mail.absender_name,
    an,
    anName: mail.an_name,
    antwortAn,
    betreff: mail.betreff,
    text: mail.text,
    datum: new Date(),
    kennung: `${mail.id}.${mail.versuch}`,
    anhang: mail.anhang && typeof mail.anhang.inhalt === 'string' && mail.anhang.inhalt !== '' ? mail.anhang : null,
  })

  let leitung: Deno.Conn
  try {
    leitung = zugang.sicherheit === 'tls' ? await Deno.connectTls({ hostname: zugang.host, port: zugang.port }) : await Deno.connect({ hostname: zugang.host, port: zugang.port })
  } catch {
    throw new SmtpFehler('verbindung', null, 'Der Mailserver war nicht erreichbar.')
  }
  // Nach STARTTLS ist die verschlüsselte Leitung die, die am Ende zugemacht wird.
  let offen = leitung
  let abgelaufen = false
  const wecker = setTimeout(() => {
    abgelaufen = true
    try {
      offen.close()
    } catch {
      // schon zu
    }
  }, ZEIT_MS)
  try {
    await smtpSenden(leitung, {
      helo: zugang.helo,
      von: zugang.absender,
      an,
      nachricht,
      nutzer: zugang.nutzer,
      passwort: zugang.passwort,
      verschluesselt: zugang.sicherheit === 'tls',
      aufTls:
        zugang.sicherheit === 'starttls'
          ? async () => {
              offen = await Deno.startTls(leitung, { hostname: zugang.host })
              return offen
            }
          : undefined,
    })
  } catch (e) {
    if (abgelaufen) throw new SmtpFehler('verbindung', null, 'Der Mailserver hat zu lange nicht geantwortet.')
    if (e instanceof SmtpFehler) throw e
    throw new SmtpFehler('verbindung', null, 'Die Verbindung zum Mailserver ist abgebrochen.')
  } finally {
    clearTimeout(wecker)
    try {
      offen.close()
    } catch {
      // schon zu
    }
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (anfrage) => {
  if (anfrage.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const zugang = zugangLesen()
  if (anfrage.method === 'GET') return antwort({ bereit: zugang !== null })
  if (anfrage.method !== 'POST') return antwort({ fehler: 'Nicht vorgesehen.' }, 405)

  const authorization = anfrage.headers.get('authorization')
  const apikey = anfrage.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!authorization || !apikey) return antwort({ fehler: 'Bitte melde dich an.' }, 401)
  if (!zugang) return antwort({ fehler: 'Der Mailversand ist noch nicht eingerichtet.' }, 503)

  let mailId: unknown
  try {
    mailId = ((await anfrage.json()) as { mail_id?: unknown }).mail_id
  } catch {
    mailId = null
  }
  if (typeof mailId !== 'string' || !UUID.test(mailId)) return antwort({ fehler: 'Es fehlt die Angabe, welche Mail gemeint ist.' }, 400)

  const kopf = { authorization, apikey }
  let mail: Abgeholt
  try {
    mail = (await rpc('mail_abholen', { p_mail_id: mailId }, kopf)) as Abgeholt
  } catch (e) {
    if (e instanceof Abgelehnt) return antwort({ fehler: e.message }, e.status)
    return antwort({ fehler: 'Die Mail ließ sich nicht abholen.' }, 502)
  }

  try {
    await uebergeben(zugang, mail)
  } catch (e) {
    const grund = e instanceof Unversendbar ? e.message : fehlertext(e)
    console.error(`mail-senden: ${mail.id} gescheitert, ${e instanceof SmtpFehler ? `${e.schritt} ${e.code ?? ''} ${e.message}` : e instanceof Unversendbar ? 'Adresse' : 'unbekannt'}`)
    await rpc('mail_ergebnis', { p_mail_id: mail.id, p_gesendet: false, p_fehler: grund }, kopf).catch(() => undefined)
    return antwort({ status: 'fehlgeschlagen', fehler: grund })
  }

  // Die Mail ist beim Mailserver. Lässt sich das nicht festhalten, bleibt sie
  // „in Arbeit“ stehen; ein zweiter Versuch käme beim Kunden doppelt an.
  for (let versuch = 0; versuch < 2; versuch++) {
    try {
      await rpc('mail_ergebnis', { p_mail_id: mail.id, p_gesendet: true }, kopf)
      return antwort({ status: 'gesendet' })
    } catch {
      // gleich noch einmal
    }
  }
  console.error(`mail-senden: ${mail.id} gesendet, Ergebnis nicht festgehalten`)
  return antwort({ status: 'gesendet', unbestaetigt: true })
})
