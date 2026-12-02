// Legt den Demo-Betrieb „Malermeister Kett“ in der lokalen Supabase an.
// Aufruf: pnpm db:demo   (vorher: pnpm db:start)
//
// Die Konten entstehen über die Admin-API, alle Fachdaten schreibt danach der
// angemeldete Inhaber über die normale API. So läuft das Skript durch
// dieselben Regeln (RLS, Trigger, Fachfunktionen) wie die App.
// Nur für die lokale Entwicklung gedacht, nicht für eine echte Umgebung.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import { addDays, addMonths, format, setHours, setMinutes, startOfISOWeek, startOfMonth } from 'date-fns'
import type { Database, Json } from '../src/lib/datenbank.typen'
import { standardVorlagenFuer } from '../src/features/protokolle/standard-vorlagen'

const env: Record<string, string> = {}
try {
  for (const zeile of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const t = zeile.match(/^([A-Z0-9_]+)=(.*)$/)
    if (t) env[t[1]] = t[2]
  }
} catch {
  // ohne .env gelten die Umgebungsvariablen
}
const URL_ = process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY
if (!ANON || !SERVICE) throw new Error('Schlüssel fehlen: .env anlegen (siehe .env.example).')
if (!/127\.0\.0\.1|localhost/.test(URL_)) throw new Error(`Demo-Daten gibt es nur lokal, nicht für ${URL_}.`)

type Client = SupabaseClient<Database>
const optionen = { auth: { persistSession: false, autoRefreshToken: false } }
const admin: Client = createClient<Database>(URL_, SERVICE, optionen)

const PASSWORT = 'polier-demo-2026'
const KONTEN = {
  chef: 'kai@malermeister-kett.test',
  buero: 'bea@malermeister-kett.test',
  monteur: 'mo@malermeister-kett.test',
}

function ok<T>(antwort: { data: T; error: { message: string } | null }, was: string): NonNullable<T> {
  if (antwort.error) throw new Error(`${was}: ${antwort.error.message}`)
  return antwort.data as NonNullable<T>
}

const tag = (d: Date) => format(d, 'yyyy-MM-dd')
const heute = new Date()
const montag = startOfISOWeek(heute)
const um = (d: Date, h: number, m = 0) => setMinutes(setHours(d, h), m).toISOString()

/** Ein gekritzelter Namenszug als PNG-Data-URL, damit das fertige Protokoll unterschrieben aussieht. */
function unterschrift(schwung: number): string {
  const breite = 320
  const hoehe = 96
  const bild = Buffer.alloc((breite * 4 + 1) * hoehe) // je Zeile ein Filterbyte, dann RGBA, alles durchsichtig
  const punkt = (x: number, y: number) => {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const px = Math.round(x) + dx
      const py = Math.round(y) + dy
      if (px < 0 || py < 0 || px >= breite || py >= hoehe) continue
      bild.set([28, 30, 33, 255], py * (breite * 4 + 1) + 1 + px * 4)
    }
  }
  for (let t = 0; t <= 1; t += 0.0004) {
    const x = 18 + t * 280
    const y = 50 + Math.sin(t * schwung) * 22 * (1 - t * 0.5) + Math.sin(t * schwung * 2.7) * 9 - t * 10
    punkt(x, y)
  }
  const stueck = (typ: string, daten: Buffer) => {
    const kopf = Buffer.alloc(4)
    kopf.writeUInt32BE(daten.length)
    const inhalt = Buffer.concat([Buffer.from(typ, 'ascii'), daten])
    const pruef = Buffer.alloc(4)
    pruef.writeUInt32BE(crc32(inhalt))
    return Buffer.concat([kopf, inhalt, pruef])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(breite, 0)
  ihdr.writeUInt32BE(hoehe, 4)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8 Bit, RGBA
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), stueck('IHDR', ihdr), stueck('IDAT', deflateSync(bild)), stueck('IEND', Buffer.alloc(0))])
  return `data:image/png;base64,${png.toString('base64')}`
}

async function aufraeumen() {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const alte = (data?.users ?? []).filter((u) => Object.values(KONTEN).includes(u.email ?? ''))
  for (const u of alte) {
    const m = await admin.from('mitarbeiter').select('betrieb_id').eq('user_id', u.id).maybeSingle()
    if (m.data) ok(await admin.from('betriebe').delete().eq('id', m.data.betrieb_id).select('id'), 'Alten Demo-Betrieb löschen')
    await admin.auth.admin.deleteUser(u.id)
  }
}

async function anmelden(email: string): Promise<Client> {
  const konto = await admin.auth.admin.createUser({ email, password: PASSWORT, email_confirm: true })
  if (konto.error) throw new Error(`Konto ${email}: ${konto.error.message}`)
  const client: Client = createClient<Database>(URL_, ANON!, optionen)
  const anmeldung = await client.auth.signInWithPassword({ email, password: PASSWORT })
  if (anmeldung.error) throw new Error(`Anmeldung ${email}: ${anmeldung.error.message}`)
  return client
}

type Pos = { kurztext: string; menge?: number; einheit?: string; einzelpreis_cents?: number; art?: 'position' | 'titel' | 'text'; leistungsart?: 'lohn' | 'material'; optional?: boolean; rabatt_prozent?: number; katalog_id?: string; ek_cents?: number }

async function angebot(c: Client, kunde_id: string, titel: string, positionen: Pos[], extra: Partial<Database['public']['Tables']['angebote']['Insert']> = {}) {
  const a = ok(await c.from('angebote').insert({ kunde_id, titel, ...extra }).select('id, nummer').single(), `Angebot ${titel}`)
  ok(
    await c.from('angebot_positionen').insert(positionen.map((p, i) => ({ ...p, angebot_id: a.id, sortierung: i + 1 })), { defaultToNull: false }).select('id'),
    `Positionen ${titel}`,
  )
  return a
}

/** Festgeschriebene Rechnung ohne Auftrag, optional sofort bezahlt. */
async function rechnung(c: Client, kunde_id: string, titel: string, datum: Date, positionen: Pos[], bezahltNachTagen?: number) {
  const r = ok(await c.from('rechnungen').insert({ kunde_id, titel, datum: tag(datum), leistung_bis: tag(addDays(datum, -2)) }).select('id').single(), `Rechnung ${titel}`)
  ok(
    await c
      .from('rechnung_positionen')
      .insert(positionen.map(({ optional: _o, katalog_id: _k, ek_cents: _e, ...p }, i) => ({ ...p, rechnung_id: r.id, sortierung: i + 1 })), { defaultToNull: false })
      .select('id'),
    `Positionen ${titel}`,
  )
  ok(await c.rpc('rechnung_festschreiben', { p_rechnung_id: r.id }), `Festschreiben ${titel}`)
  if (bezahltNachTagen !== undefined) {
    const fest = ok(await c.from('rechnungen').select('forderung_cents').eq('id', r.id).single(), 'Forderung lesen')
    ok(
      await c.from('zahlungen').insert({ rechnung_id: r.id, betrag_cents: fest.forderung_cents!, datum: tag(addDays(datum, bezahltNachTagen)) }).select('id'),
      `Zahlung ${titel}`,
    )
  }
  return r.id
}

async function main() {
  await aufraeumen()
  const chef = await anmelden(KONTEN.chef)

  const betriebId = ok(await chef.rpc('betrieb_anlegen', { p_name: 'Malermeister Kett', p_gewerk: 'maler', p_vorname: 'Kai', p_nachname: 'Kett', p_quelle: 'maler' }), 'Betrieb')
  ok(
    await chef
      .from('betriebe')
      .update({
        inhaber: 'Kai Kett',
        strasse: 'Werkstr. 1',
        plz: '68219',
        ort: 'Mannheim',
        telefon: '0621 4407710',
        email: 'buero@malermeister-kett.test',
        website: 'malermeister-kett.test',
        steuernummer: '38/123/45678',
        bank_name: 'Sparkasse Rhein Neckar Nord',
        iban: 'DE02120300000000202051',
        bic: 'BYLADEM1001',
        angebot_vortext: 'vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen folgende Leistungen an:',
        angebot_nachtext: 'Wir freuen uns auf Ihren Auftrag. Ausführung nach Absprache, in der Regel innerhalb von vier Wochen nach Auftragserteilung.',
        rechnung_nachtext: 'Vielen Dank für Ihren Auftrag.',
      })
      .eq('id', betriebId)
      .select('id'),
    'Stammdaten',
  )

  // Team: Bea und Mo bekommen Konten, Lena wird nur eingeplant.
  const team = ok(
    await chef
      .from('mitarbeiter')
      .insert([
        { vorname: 'Bea', nachname: 'Brandt', rolle: 'buero', email: KONTEN.buero, farbe: '#E4530B' },
        { vorname: 'Mo', nachname: 'Yilmaz', rolle: 'monteur', email: KONTEN.monteur, farbe: '#F2B705', stundensatz_cents: 5800 },
        { vorname: 'Lena', nachname: 'Vogel', rolle: 'monteur', farbe: '#2E7D4F', stundensatz_cents: 5800 },
      ], { defaultToNull: false })
      .select('id, vorname'),
    'Team',
  )
  const bea = await anmelden(KONTEN.buero)
  ok(await bea.rpc('mein_kontext'), 'Bea verknüpfen')
  const mo = await anmelden(KONTEN.monteur)
  ok(await mo.rpc('mein_kontext'), 'Mo verknüpfen')
  const ich = ok(await chef.from('mitarbeiter').select('id').eq('rolle', 'admin').single(), 'Kai')
  const moId = team.find((t) => t.vorname === 'Mo')!.id
  const lenaId = team.find((t) => t.vorname === 'Lena')!.id

  // Was eine Stunde kostet (nicht, was sie dem Kunden berechnet wird). Nur der Inhaber sieht die Sätze.
  ok(await chef.from('kostensaetze').insert([{ mitarbeiter_id: null, kostensatz_cents: 3800 }, { mitarbeiter_id: moId, kostensatz_cents: 4250 }]).select('id'), 'Kostensätze')

  const lieferanten = ok(
    await chef
      .from('lieferanten')
      .insert([
        { name: 'Farbenhaus Rhein-Neckar GmbH', kundennummer: 'K-20417', ansprechpartner: 'Frau Lorenz', strasse: 'Industriestr. 35', plz: '68169', ort: 'Mannheim', telefon: '0621 5550301', email: 'bestellung@farbenhaus-rn.test', notiz: 'Lieferung bis 12 Uhr bestellt, am nächsten Werktag da. Ab 250 € frei Haus.' },
        { name: 'Werkzeug Brenner', kundennummer: '88120', strasse: 'Casterfeldstr. 74', plz: '68199', ort: 'Mannheim', telefon: '0621 5550344', email: 'verkauf@werkzeug-brenner.test' },
      ], { defaultToNull: false })
      .select('id, name'),
    'Lieferanten',
  )
  const lieferant = (name: string) => lieferanten.find((l) => l.name.includes(name))!.id

  const katalog = ok(
    await chef
      .from('katalog')
      .insert([
        { nummer: 'M-100', kurztext: 'Wände streichen, zweifach', langtext: 'Dispersionsfarbe weiß, Untergrund vorbereiten, abkleben', einheit: 'm²', preis_cents: 1250, kategorie: 'Innen' },
        { nummer: 'M-110', kurztext: 'Decke streichen, zweifach', einheit: 'm²', preis_cents: 1400, kategorie: 'Innen' },
        { nummer: 'M-120', kurztext: 'Raufaser tapezieren', einheit: 'm²', preis_cents: 1650, kategorie: 'Innen' },
        { nummer: 'M-130', kurztext: 'Alte Tapete entfernen', einheit: 'm²', preis_cents: 900, kategorie: 'Innen' },
        { nummer: 'M-200', kurztext: 'Fassade streichen, Silikatfarbe', einheit: 'm²', preis_cents: 2850, kategorie: 'Außen' },
        { nummer: 'M-210', kurztext: 'Gerüst stellen und abbauen', einheit: 'psch', preis_cents: 185000, leistungsart: 'fremd', ek_cents: 140000, kategorie: 'Außen' },
        { nummer: 'M-300', kurztext: 'Türen lackieren, beidseitig', einheit: 'Stk', preis_cents: 14500, kategorie: 'Lack' },
        { nummer: 'W-010', kurztext: 'Wandfarbe Premiumweiß 12,5 l', einheit: 'Eimer', preis_cents: 8990, ek_cents: 5400, leistungsart: 'material', kategorie: 'Material', lieferant_id: lieferant('Farbenhaus'), lieferant_artikelnummer: 'FH-110125' },
        { nummer: 'W-020', kurztext: 'Tiefgrund LF 10 l', einheit: 'Kanister', preis_cents: 5490, ek_cents: 3200, leistungsart: 'material', kategorie: 'Material', lieferant_id: lieferant('Farbenhaus'), lieferant_artikelnummer: 'FH-200310' },
        { nummer: 'W-030', kurztext: 'Lack seidenmatt weiß 2,5 l', einheit: 'Dose', preis_cents: 4990, ek_cents: 2950, leistungsart: 'material', kategorie: 'Material', lieferant_id: lieferant('Farbenhaus'), lieferant_artikelnummer: 'FH-310025' },
        { nummer: 'W-040', kurztext: 'Abdeckvlies 50 m', einheit: 'Rolle', preis_cents: 3200, ek_cents: 1890, leistungsart: 'material', kategorie: 'Material', lieferant_id: lieferant('Brenner'), lieferant_artikelnummer: '40-5512' },
        { nummer: 'S-001', kurztext: 'Regiestunde Geselle', einheit: 'Std', preis_cents: 5800, kategorie: 'Stunden' },
      ], { defaultToNull: false })
      .select('id, nummer'),
    'Katalog',
  )
  const artikel = (nummer: string) => katalog.find((a) => a.nummer === nummer)!.id
  ok(
    await chef
      .from('lagerbestand')
      .insert([
        { katalog_id: artikel('W-010'), menge: 6, mindestmenge: 4, lagerort: 'Regal A1' },
        { katalog_id: artikel('W-020'), menge: 1, mindestmenge: 2, lagerort: 'Regal A2' },
        { katalog_id: artikel('W-030'), menge: 5, mindestmenge: 2, lagerort: 'Lackschrank' },
        { katalog_id: artikel('W-040'), menge: 4, mindestmenge: 2, lagerort: 'Regal C' },
      ])
      .select('id'),
    'Lager',
  )

  const kunden = ok(
    await chef
      .from('kunden')
      .insert(
        [
          { art: 'privat', anrede: 'Familie', vorname: 'Petra', nachname: 'Wagner', strasse: 'Lindenstr. 4', plz: '68163', ort: 'Mannheim', email: 'petra@wagner.test', mobil: '0170 5550142', quelle: 'empfehlung' },
          { art: 'firma', firma: 'Praxis Dr. Seidel', anrede: 'Frau', vorname: 'Ines', nachname: 'Seidel', strasse: 'Augustaanlage 22', plz: '68165', ort: 'Mannheim', email: 'praxis@seidel.test', telefon: '0621 5550177', quelle: 'google' },
          { art: 'firma', firma: 'Hausverwaltung Lindenhof GmbH', anrede: 'Herr', vorname: 'Tobias', nachname: 'Reimann', strasse: 'Meerfeldstr. 51', plz: '68163', ort: 'Mannheim', email: 'reimann@hv-lindenhof.test', telefon: '0621 5550190', ust_id: 'DE811234567', zahlungsziel_tage: 30, quelle: 'bestandskunde' },
          { art: 'oeffentlich', firma: 'Stadt Mannheim, Fachbereich Bau', strasse: 'Rathaus E 5', plz: '68159', ort: 'Mannheim', email: 'xrechnung@mannheim.test', leitweg_id: '08222000-12345-06', zahlungsziel_tage: 30, quelle: 'portal' },
          { art: 'privat', anrede: 'Herr', vorname: 'Jürgen', nachname: 'Krause', strasse: 'Am Aubuckel 9', plz: '68259', ort: 'Mannheim', email: 'j.krause@post.test', mobil: '0171 5550163', quelle: 'website' },
          { art: 'firma', firma: 'Bäckerei Hartmann', anrede: 'Frau', vorname: 'Sabine', nachname: 'Hartmann', strasse: 'Schwetzinger Str. 88', plz: '68165', ort: 'Mannheim', email: 'info@baeckerei-hartmann.test', telefon: '0621 5550121', quelle: 'empfehlung' },
        ],
        { defaultToNull: false },
      )
      .select('id, anzeigename'),
    'Kunden',
  )
  const k = (name: string) => kunden.find((x) => x.anzeigename?.includes(name))!.id

  const objekte = ok(
    await chef
      .from('objekte')
      .insert([
        { kunde_id: k('Wagner'), bezeichnung: 'Einfamilienhaus', strasse: 'Lindenstr. 4', plz: '68163', ort: 'Mannheim', objekttyp: 'einfamilienhaus', baujahr: 1987, notiz: 'Schlüssel bei Nachbarin Frau Öztürk, Hausnummer 6. Parken im Hof.' },
        { kunde_id: k('Lindenhof'), bezeichnung: 'Mehrfamilienhaus Meerfeldstr. 60', strasse: 'Meerfeldstr. 60', plz: '68163', ort: 'Mannheim', objekttyp: 'mehrfamilienhaus', baujahr: 1962, notiz: 'Treppenhaus, vier Etagen. Hausmeister Herr Demir, 0172 5550111.' },
      ])
      .select('id, bezeichnung'),
    'Objekte',
  )
  const objekt = (name: string) => objekte.find((o) => o.bezeichnung.includes(name))!.id

  // Abgeschlossene Monate: fünf Monate Umsatz, damit das Dashboard etwas zeigt.
  const monat = (zurueck: number, t: number) => addDays(startOfMonth(addMonths(heute, -zurueck)), t)
  await rechnung(chef, k('Seidel'), 'Praxisräume streichen', monat(5, 6), [{ kurztext: 'Wände und Decken streichen', menge: 210, einheit: 'm²', einzelpreis_cents: 1320 }], 9)
  await rechnung(chef, k('Hartmann'), 'Verkaufsraum renovieren', monat(5, 19), [{ kurztext: 'Verkaufsraum komplett', menge: 1, einheit: 'psch', einzelpreis_cents: 348000 }], 12)
  await rechnung(chef, k('Lindenhof'), 'Treppenhaus Meerfeldstr. 51', monat(4, 9), [{ kurztext: 'Treppenhaus streichen', menge: 320, einheit: 'm²', einzelpreis_cents: 1450 }, { kurztext: 'Geländer lackieren', menge: 42, einheit: 'lfm', einzelpreis_cents: 2400 }], 26)
  await rechnung(chef, k('Krause'), 'Wohnzimmer tapezieren', monat(4, 21), [{ kurztext: 'Raufaser tapezieren und streichen', menge: 64, einheit: 'm²', einzelpreis_cents: 2900 }], 5)
  await rechnung(chef, k('Stadt'), 'Kita Almenhof, Gruppenräume', monat(3, 11), [{ kurztext: 'Gruppenräume streichen, emissionsarm', menge: 480, einheit: 'm²', einzelpreis_cents: 1380 }], 28)
  await rechnung(chef, k('Seidel'), 'Wartezimmer Akzentwand', monat(3, 24), [{ kurztext: 'Akzentwand und Sockelleisten', menge: 1, einheit: 'psch', einzelpreis_cents: 96000 }], 8)
  await rechnung(chef, k('Lindenhof'), 'Fassade Hofseite', monat(2, 5), [{ kurztext: 'Fassade streichen, Silikatfarbe', menge: 260, einheit: 'm²', einzelpreis_cents: 2850 }, { kurztext: 'Gerüst', menge: 1, einheit: 'psch', einzelpreis_cents: 185000 }], 30)
  await rechnung(chef, k('Hartmann'), 'Backstube Decke', monat(2, 18), [{ kurztext: 'Decke streichen, lebensmittelecht', menge: 120, einheit: 'm²', einzelpreis_cents: 1900 }], 14)
  await rechnung(chef, k('Wagner'), 'Kinderzimmer streichen', monat(1, 4), [{ kurztext: 'Wände streichen, zweifach', menge: 58, einheit: 'm²', einzelpreis_cents: 1250 }, { kurztext: 'Wandfarbe Premiumweiß', menge: 2, einheit: 'Eimer', einzelpreis_cents: 8990, leistungsart: 'material' }], 6)
  // Zwei offene Posten: einer überfällig und gemahnt, einer knapp überfällig.
  const ueberfaellig = await rechnung(chef, k('Krause'), 'Flur und Küche streichen', monat(1, 2), [{ kurztext: 'Wände und Decken streichen', menge: 96, einheit: 'm²', einzelpreis_cents: 1300 }, { kurztext: 'Türen lackieren', menge: 4, einheit: 'Stk', einzelpreis_cents: 14500 }])
  ok(await chef.rpc('mahnung_erstellen', { p_rechnung_id: ueberfaellig, p_text: 'sicher ist es Ihnen im Alltag untergegangen: Unsere Rechnung ist noch offen. Bitte überweisen Sie den Betrag in den nächsten Tagen.' }), 'Mahnung')
  const teil = await rechnung(chef, k('Hartmann'), 'Schaufensterfront lackieren', addDays(heute, -17), [{ kurztext: 'Schaufensterrahmen schleifen und lackieren', menge: 1, einheit: 'psch', einzelpreis_cents: 212000 }])
  ok(await chef.from('zahlungen').insert({ rechnung_id: teil, betrag_cents: 100000, datum: tag(addDays(heute, -6)), notiz: 'Anzahlung per Überweisung' }).select('id'), 'Teilzahlung')

  // Pipeline
  const anfragen = ok(
    await chef
      .from('anfragen')
      .insert(
        [
          { titel: 'Altbauwohnung komplett streichen', kontakt_name: 'Miriam Scholz', kontakt_telefon: '0176 5550188', ort: 'Mannheim-Neckarstadt', quelle: 'google', wert_cents: 420000, beschreibung: '3 Zimmer, hohe Decken, Stuck. Besichtigung gewünscht.' },
          { titel: 'Garagentor und Zaun lackieren', kontakt_name: 'Herr Albrecht', kontakt_email: 'albrecht@post.test', ort: 'Mannheim-Feudenheim', quelle: 'website', wert_cents: 95000 },
          { titel: 'Büroetage neu gestalten', kunde_id: k('Seidel'), quelle: 'bestandskunde', wert_cents: 780000, status: 'besichtigung', besichtigung_am: um(addDays(heute, 2), 16), zustaendig_id: ich.id },
          { titel: 'Wohnzimmer und Flur streichen', kunde_id: k('Wagner'), objekt_id: objekt('Einfamilienhaus'), quelle: 'empfehlung', wert_cents: 210000 },
          { titel: 'Treppenhaus Meerfeldstr. 60', kunde_id: k('Lindenhof'), objekt_id: objekt('Meerfeldstr. 60'), quelle: 'bestandskunde', wert_cents: 690000 },
          { titel: 'Außenanstrich Gartenhaus', kunde_id: k('Krause'), quelle: 'website', wert_cents: 160000, status: 'verloren', verlust_grund: 'preis' },
        ],
        { defaultToNull: false },
      )
      .select('id, titel'),
    'Anfragen',
  )
  const anfrage = (titel: string) => anfragen.find((a) => a.titel.includes(titel))!.id

  // Angebote: Entwurf, versendet, angenommen
  await angebot(chef, k('Seidel'), 'Büroetage neu gestalten', [
    { art: 'titel', kurztext: 'Malerarbeiten' },
    { kurztext: 'Wände streichen, zweifach', menge: 340, einheit: 'm²', einzelpreis_cents: 1250 },
    { kurztext: 'Decke streichen, zweifach', menge: 180, einheit: 'm²', einzelpreis_cents: 1400 },
    { art: 'titel', kurztext: 'Lackarbeiten' },
    { kurztext: 'Türen lackieren, beidseitig', menge: 9, einheit: 'Stk', einzelpreis_cents: 14500 },
  ], { anfrage_id: anfrage('Büroetage') })

  const versendet = await angebot(chef, k('Wagner'), 'Wohnzimmer und Flur streichen', [
    { kurztext: 'Wände streichen, zweifach', menge: 86.5, einheit: 'm²', einzelpreis_cents: 1250 },
    { kurztext: 'Decke streichen, zweifach', menge: 32, einheit: 'm²', einzelpreis_cents: 1400, rabatt_prozent: 10 },
    { kurztext: 'Wandfarbe Premiumweiß 12,5 l', menge: 3, einheit: 'Eimer', einzelpreis_cents: 8990, leistungsart: 'material' },
    { kurztext: 'Alte Tapete entfernen', menge: 20, einheit: 'm²', einzelpreis_cents: 900, optional: true },
  ], { anfrage_id: anfrage('Wohnzimmer'), objekt_id: objekt('Einfamilienhaus') })
  const token = ok(await chef.rpc('angebot_versenden', { p_angebot_id: versendet.id, p_nachfassen_in_tagen: 0 }), 'Versenden')
  ok(await chef.from('aufgaben').insert({ art: 'nachfassen', titel: `Nachfassen: Angebot ${versendet.nummer} · Wohnzimmer und Flur streichen`, faellig_am: tag(heute), kunde_id: k('Wagner'), angebot_id: versendet.id, zugewiesen_an: ich.id }).select('id'), 'Nachfassen')
  // Der Kunde hat das Angebot schon geöffnet.
  ok(await createClient<Database>(URL_, ANON!, optionen).rpc('portal_ansicht', { p_token: token }), 'Portal-Aufruf')

  const treppenhaus = await angebot(chef, k('Lindenhof'), 'Treppenhaus Meerfeldstr. 60', [
    { art: 'titel', kurztext: 'Treppenhaus, vier Etagen' },
    { kurztext: 'Wände streichen, zweifach, scheuerbeständig', menge: 410, einheit: 'm²', einzelpreis_cents: 1350 },
    { kurztext: 'Decken und Untersichten streichen', menge: 96, einheit: 'm²', einzelpreis_cents: 1450 },
    { kurztext: 'Geländer schleifen und lackieren', menge: 58, einheit: 'lfm', einzelpreis_cents: 2400 },
    { art: 'titel', kurztext: 'Material' },
    { kurztext: 'Wandfarbe Premiumweiß 12,5 l', menge: 14, einheit: 'Eimer', einzelpreis_cents: 8990, leistungsart: 'material', katalog_id: artikel('W-010'), ek_cents: 5400 },
    { kurztext: 'Lack seidenmatt weiß 2,5 l', menge: 4, einheit: 'Dose', einzelpreis_cents: 4990, leistungsart: 'material', katalog_id: artikel('W-030'), ek_cents: 2950 },
  ], { anfrage_id: anfrage('Treppenhaus'), objekt_id: objekt('Meerfeldstr. 60') })
  const auftragLaeuft = ok(await chef.rpc('angebot_annehmen', { p_angebot_id: treppenhaus.id }), 'Annahme Treppenhaus')
  ok(await chef.from('auftraege').update({ status: 'in_arbeit', start_geplant: tag(montag), ende_geplant: tag(addDays(montag, 9)), verantwortlich_id: ich.id, beschreibung: 'Etagenweise von oben nach unten. Bewohner sind per Aushang informiert.' }).eq('id', auftragLaeuft).select('id'), 'Auftrag Treppenhaus')
  const abschlag = ok(await chef.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragLaeuft, p_typ: 'abschlag', p_abschlag_prozent: 30 }), 'Abschlag')
  ok(await chef.rpc('rechnung_festschreiben', { p_rechnung_id: abschlag }), 'Abschlag festschreiben')

  const fenster = await angebot(chef, k('Hartmann'), 'Café-Bereich streichen', [
    { kurztext: 'Wände streichen, zweifach', menge: 74, einheit: 'm²', einzelpreis_cents: 1250 },
    { kurztext: 'Akzentwand in Wunschfarbton', menge: 12, einheit: 'm²', einzelpreis_cents: 1900 },
  ])
  const auftragFertig = ok(await chef.rpc('angebot_annehmen', { p_angebot_id: fenster.id }), 'Annahme Café')
  // Zwei Leute, ein Tag: damit die Nachkalkulation des fertigen Auftrags etwas zeigt.
  ok(
    await chef
      .from('zeiten')
      .insert([moId, lenaId].map((mitarbeiter_id) => ({ auftrag_id: auftragFertig, mitarbeiter_id, beginn: um(addDays(heute, -11), 7), ende: um(addDays(heute, -11), 16), pause_minuten: 45, taetigkeit: 'Café-Bereich streichen' })))
      .select('id'),
    'Zeiten Café',
  )
  ok(await chef.from('auftraege').update({ status: 'abgeschlossen', start_geplant: tag(addDays(heute, -12)), ende_geplant: tag(addDays(heute, -9)), abnahme_am: tag(addDays(heute, -8)) }).eq('id', auftragFertig).select('id'), 'Auftrag Café')

  // Fuhrpark und Geräte: eine Prüfung steht an, eine ist überfällig.
  const fahrzeuge = ok(
    await chef
      .from('fahrzeuge')
      .insert([
        { art: 'fahrzeug', name: 'Sprinter', kennzeichen: 'MA-MK 204', pruefung_bis: tag(addDays(heute, 21)), notiz: 'Leiterträger, Regal links. Tankkarte im Handschuhfach.' },
        { art: 'fahrzeug', name: 'Caddy', kennzeichen: 'MA-MK 77', pruefung_bis: tag(addMonths(heute, 14)) },
        { art: 'geraet', name: 'Airless-Spritzgerät', pruefung_bis: tag(addDays(heute, -10)), notiz: 'Jährliche Prüfung nach DGUV V3.' },
        { art: 'geraet', name: 'Rollgerüst 6 m', status: 'in_wartung', notiz: 'Eine Fahrrolle bremst nicht, Ersatz ist bestellt.' },
      ], { defaultToNull: false })
      .select('id, name'),
    'Fahrzeuge',
  )
  const fahrzeug = (name: string) => fahrzeuge.find((f) => f.name === name)!.id

  // Plantafel dieser Woche
  const termine = ok(
    await chef
      .from('termine')
      .insert(
        [0, 1, 2, 3].map((t) => ({
          art: 'einsatz' as const,
          titel: 'Treppenhaus Meerfeldstr. 60',
          auftrag_id: auftragLaeuft,
          kunde_id: k('Lindenhof'),
          beginn: um(addDays(montag, t), 7),
          ende: um(addDays(montag, t), 15, 30),
          ort: 'Meerfeldstr. 60, 68163 Mannheim',
          fahrzeug_id: fahrzeug('Sprinter'),
        })),
      )
      .select('id'),
    'Einsätze',
  )
  ok(await chef.from('termin_mitarbeiter').insert(termine.flatMap((t) => [{ termin_id: t.id, mitarbeiter_id: moId }, { termin_id: t.id, mitarbeiter_id: lenaId }])).select('termin_id'), 'Zuteilung')
  const besichtigung = ok(
    await chef
      .from('termine')
      .insert({ art: 'besichtigung', titel: 'Besichtigung Büroetage Dr. Seidel', kunde_id: k('Seidel'), anfrage_id: anfrage('Büroetage'), beginn: um(addDays(heute, 2), 16), ende: um(addDays(heute, 2), 17), ort: 'Augustaanlage 22, 68165 Mannheim' })
      .select('id')
      .single(),
    'Besichtigung',
  )
  ok(await chef.from('termin_mitarbeiter').insert({ termin_id: besichtigung.id, mitarbeiter_id: ich.id }).select('termin_id'), 'Zuteilung Besichtigung')

  // Baustelle: Zeiten, Bautagebuch und ein Mangel, eingetragen vom Monteur.
  const vergangen = [0, 1, 2, 3].map((t) => addDays(montag, t)).filter((d) => d < heute && tag(d) !== tag(heute))
  for (const d of vergangen) {
    ok(await mo.from('zeiten').insert({ auftrag_id: auftragLaeuft, beginn: um(d, 7), ende: um(d, 15, 30), pause_minuten: 45, taetigkeit: 'Streichen Treppenhaus' }).select('id'), 'Zeit Mo')
  }
  ok(await mo.from('bautagebuch').insert({ auftrag_id: auftragLaeuft, datum: tag(vergangen.at(-1) ?? heute), wetter: 'trocken, 9 °C', text: '4. und 3. OG fertig gestrichen. Geländer 4. OG angeschliffen. Material für morgen reicht.' }).select('id'), 'Bautagebuch')
  ok(await mo.from('maengel').insert({ auftrag_id: auftragLaeuft, titel: 'Wasserfleck an der Decke 2. OG', beschreibung: 'Alter Wasserschaden links neben dem Fenster. Vor dem Streichen mit Isoliergrund sperren, Hausverwaltung informieren.', frist: tag(addDays(heute, 3)) }).select('id'), 'Mangel')

  // Einkauf: eine Bestellung für die Baustelle (Farbe da, Lack fehlt noch), eine fürs Lager.
  const bestellung = ok(
    await chef.from('bestellungen').insert({ lieferant_id: lieferant('Farbenhaus'), auftrag_id: auftragLaeuft, liefertermin: tag(addDays(heute, 2)), notiz: 'Lack kommt mit der nächsten Tour.' }).select('id').single(),
    'Bestellung Treppenhaus',
  )
  const bestellt = ok(
    await chef
      .from('bestell_positionen')
      .insert([
        { bestellung_id: bestellung.id, sortierung: 1, katalog_id: artikel('W-010'), artikelnummer: 'FH-110125', bezeichnung: 'Wandfarbe Premiumweiß 12,5 l', menge: 10, einheit: 'Eimer', ek_cents: 5400 },
        { bestellung_id: bestellung.id, sortierung: 2, katalog_id: artikel('W-030'), artikelnummer: 'FH-310025', bezeichnung: 'Lack seidenmatt weiß 2,5 l', menge: 4, einheit: 'Dose', ek_cents: 2950 },
      ])
      .select('id, sortierung'),
    'Bestellpositionen',
  )
  ok(await chef.from('bestellungen').update({ status: 'bestellt', bestellt_am: tag(addDays(heute, -4)) }).eq('id', bestellung.id).select('id'), 'Bestellung raus')
  ok(await chef.rpc('wareneingang_buchen', { p_bestellung_id: bestellung.id, p_mengen: [{ position_id: bestellt.find((b) => b.sortierung === 1)!.id, menge: 10 }] }), 'Wareneingang')

  const nachschub = ok(await chef.from('bestellungen').insert({ lieferant_id: lieferant('Farbenhaus'), liefertermin: tag(addDays(heute, 3)) }).select('id').single(), 'Bestellung Lager')
  ok(
    await chef.from('bestell_positionen').insert({ bestellung_id: nachschub.id, sortierung: 1, katalog_id: artikel('W-020'), artikelnummer: 'FH-200310', bezeichnung: 'Tiefgrund LF 10 l', menge: 6, einheit: 'Kanister', ek_cents: 3200 }).select('id'),
    'Bestellposition Lager',
  )
  ok(await chef.from('bestellungen').update({ status: 'bestellt' }).eq('id', nachschub.id).select('id'), 'Bestellung Lager raus')

  // Der Monteur nimmt Vlies aus dem Lager mit, das Büro bucht die Entsorgung.
  ok(await mo.from('material_buchungen').insert({ auftrag_id: auftragLaeuft, katalog_id: artikel('W-040'), bezeichnung: 'Abdeckvlies 50 m', menge: 2, einheit: 'Rolle', aus_lager: true, datum: tag(vergangen.at(-1) ?? heute) }).select('id'), 'Material Mo')
  ok(await chef.from('kostenbuchungen').insert({ auftrag_id: auftragLaeuft, kostenart: 'sonstiges', bezeichnung: 'Entsorgung Altanstrich, Wertstoffhof', betrag_cents: 4800 }).select('id'), 'Kostenbuchung')

  // Eingangsrechnungen: eine am fertigen Auftrag, drei Betriebskosten.
  ok(
    await chef
      .from('eingangsrechnungen')
      .insert(
        [
          { lieferant_id: lieferant('Farbenhaus'), nummer: 'FH-R-66120', rechnungsdatum: tag(addDays(heute, -10)), faellig_am: tag(addDays(heute, 4)), netto_cents: 18640, ust_satz: 19, ust_cents: 3542, brutto_cents: 22182, auftrag_id: auftragFertig, kostenart: 'material' as const, status: 'geprueft' },
          { lieferant_name: 'Autohaus Kurpfalz', nummer: '2026-4471', rechnungsdatum: tag(addDays(heute, -9)), faellig_am: tag(addDays(heute, 5)), netto_cents: 41200, ust_satz: 19, ust_cents: 7828, brutto_cents: 49028, kategorie: 'fahrzeug', notiz: 'Inspektion Sprinter', status: 'geprueft' },
          { lieferant_name: 'Versicherungskontor Baden', nummer: 'BH-778120', rechnungsdatum: tag(addDays(heute, -20)), faellig_am: tag(addDays(heute, -6)), netto_cents: 89000, ust_satz: 0, ust_cents: 0, brutto_cents: 89000, kategorie: 'versicherung', notiz: 'Betriebshaftpflicht, Jahresbeitrag', status: 'bezahlt', bezahlt_am: tag(addDays(heute, -8)) },
          { lieferant_name: 'Gewerbehof Neckarau', nummer: 'M-12/2026', rechnungsdatum: tag(addDays(heute, -17)), faellig_am: tag(addDays(heute, -3)), netto_cents: 65000, ust_satz: 19, ust_cents: 12350, brutto_cents: 77350, kategorie: 'miete', notiz: 'Lager und Werkstatt' },
        ],
        { defaultToNull: false },
      )
      .select('id'),
    'Eingangsrechnungen',
  )

  // Subunternehmer mit Nachweisen: einer läuft bald ab, einer ist abgelaufen.
  const subs = ok(
    await chef
      .from('subunternehmer')
      .insert([
        { name: 'Gerüstbau Sommer GmbH', ansprechpartner: 'Dirk Sommer', gewerk: 'Gerüstbau', strasse: 'Rheintalstr. 12', plz: '68723', ort: 'Schwetzingen', telefon: '06202 5550410', email: 'dispo@geruestbau-sommer.test', ust_id: 'DE298765432' },
        { name: 'Bodenleger Aksoy', ansprechpartner: 'Emre Aksoy', gewerk: 'Bodenbeläge', ort: 'Ludwigshafen', telefon: '0172 5550433', stundensatz_cents: 4800 },
      ], { defaultToNull: false })
      .select('id, name'),
    'Subunternehmer',
  )
  const sub = (name: string) => subs.find((x) => x.name.includes(name))!.id
  ok(
    await chef
      .from('subunternehmer_nachweise')
      .insert([
        { subunternehmer_id: sub('Sommer'), art: 'freistellung_48b', ausgestellt_am: tag(addMonths(heute, -10)), gueltig_bis: tag(addMonths(heute, 26)) },
        { subunternehmer_id: sub('Sommer'), art: 'haftpflicht', bezeichnung: 'Betriebshaftpflicht 5 Mio.', ausgestellt_am: tag(addMonths(heute, -11)), gueltig_bis: tag(addDays(heute, 20)) },
        { subunternehmer_id: sub('Aksoy'), art: 'unbedenklichkeit', bezeichnung: 'Finanzamt', ausgestellt_am: tag(addMonths(heute, -13)), gueltig_bis: tag(addDays(heute, -12)) },
        { subunternehmer_id: sub('Aksoy'), art: 'gewerbeanmeldung', ausgestellt_am: '2019-04-01' },
      ], { defaultToNull: false })
      .select('id'),
    'Nachweise',
  )
  ok(
    await chef.from('subunternehmer_einsaetze').insert({ subunternehmer_id: sub('Sommer'), auftrag_id: auftragLaeuft, bezeichnung: 'Rollgerüst im Treppenauge stellen und abbauen', status: 'laufend', soll_cents: 68000, ist_cents: 34000 }).select('id'),
    'Sub-Einsatz',
  )

  // Gewährleistung für Arbeiten aus der Zeit vor Polier: eine läuft bald aus.
  ok(
    await chef
      .from('gewaehrleistungen')
      .insert([
        { kunde_id: k('Seidel'), gegenstand: 'Praxisräume, Anstrich und Lackarbeiten', abnahme_am: tag(addDays(addMonths(heute, -60), 40)), grundlage: 'bgb', frist_bis: tag(addDays(heute, 40)), notiz: 'Vor Ablauf einmal anrufen und nach Schäden fragen.' },
        { kunde_id: k('Lindenhof'), objekt_id: objekt('Meerfeldstr. 60'), gegenstand: 'Fassade Hofseite, Silikatanstrich', abnahme_am: tag(addMonths(heute, -2)), grundlage: 'vob', frist_bis: tag(addMonths(heute, 46)) },
      ], { defaultToNull: false })
      .select('id'),
    'Gewährleistungen',
  )

  // Kontoauszug: ein Eingang, der zur gemahnten Rechnung passt, und einer ohne Treffer.
  const offen = ok(await chef.from('rechnungen').select('nummer, forderung_cents').eq('id', ueberfaellig).single(), 'Offene Rechnung lesen')
  ok(
    await chef
      .from('bank_buchungen')
      .insert([
        { datum: tag(addDays(heute, -1)), betrag_cents: offen.forderung_cents!, name: 'Juergen Krause', iban: 'DE89370400440532013000', verwendungszweck: `${offen.nummer} Flur und Kueche`, referenz: 'demo-kontoauszug-0001' },
        { datum: tag(addDays(heute, -2)), betrag_cents: 35000, name: 'Miriam Scholz', iban: 'DE12500105170648489890', verwendungszweck: 'Anzahlung Altbauwohnung', referenz: 'demo-kontoauszug-0002' },
      ])
      .select('id'),
    'Kontoauszug',
  )

  // Protokolle: die mitgelieferten Vorlagen fürs Malerhandwerk, ein fertiges Protokoll, ein Entwurf.
  const vorlagen = ok(
    await chef
      .from('protokoll_vorlagen')
      .insert(standardVorlagenFuer(['maler']).map((v, i) => ({ bezeichnung: v.bezeichnung, beschreibung: v.beschreibung, gewerk: v.gewerk, mit_maengelliste: v.mit_maengelliste, felder: v.felder as unknown as NonNullable<Json>, sortierung: i + 1 })))
      .select('id, bezeichnung, felder, mit_maengelliste'),
    'Protokollvorlagen',
  )
  const vorlage = (name: string) => vorlagen.find((v) => v.bezeichnung.startsWith(name))!
  const zustand = vorlage('Baustellenübergabe')
  ok(
    await mo
      .from('protokolle')
      .insert({
        vorlage_id: zustand.id,
        auftrag_id: auftragLaeuft,
        kunde_id: k('Lindenhof'),
        objekt_id: objekt('Meerfeldstr. 60'),
        titel: 'Zustand vor Beginn, Treppenhaus Meerfeldstr. 60',
        durchgefuehrt_am: tag(montag),
        felder: zustand.felder,
        mit_maengelliste: zustand.mit_maengelliste,
        werte: {
          bereiche: 'Treppenhaus EG bis 4. OG, Kellerabgang',
          vorschaeden: true,
          vorschaeden_beschreibung: 'Wasserfleck an der Decke im 2. OG links neben dem Fenster. Putzabplatzer am Sockel im EG neben den Briefkästen.',
          fotos_gemacht: true,
          zugang: true,
          schluessel_anzahl: 2,
          strom_wasser: true,
          lagerflaeche: 'Kellerraum 3, Sprinter im Hof',
          schutzmassnahmen: 'Stufen und Podeste mit Vlies abdecken, Handläufe abkleben.',
          absprachen: 'Aushang für die Bewohner hängt seit Freitag. Kein Lärm vor 8 Uhr.',
        },
        monteur_name: 'Mo Yilmaz',
        monteur_unterschrift: unterschrift(21),
        kunde_name: 'Herr Demir, Hausmeister',
        kunde_unterschrift: unterschrift(33),
        status: 'abgeschlossen',
      })
      .select('id'),
    'Protokoll Zustand',
  )
  const abnahme = vorlage('Abnahmeprotokoll')
  ok(
    await chef
      .from('protokolle')
      .insert({ vorlage_id: abnahme.id, auftrag_id: auftragFertig, kunde_id: k('Hartmann'), titel: 'Abnahme Café-Bereich', felder: abnahme.felder, mit_maengelliste: abnahme.mit_maengelliste, werte: { leistung: 'Wände Café-Bereich und Akzentwand', leistung_vollstaendig: true } })
      .select('id'),
    'Protokoll Abnahme',
  )

  // Aufmaß, vom Monteur vor Ort aufgenommen
  const aufmass = ok(
    await mo.from('aufmasse').insert({ kunde_id: k('Seidel'), anfrage_id: anfrage('Büroetage'), titel: 'Büroetage Praxis Dr. Seidel', notiz: 'Raufaser in gutem Zustand, Decken abgehängt. Empfang hat eine Akzentwand.' }).select('id').single(),
    'Aufmaß',
  )
  const raeume = ok(
    await mo
      .from('aufmass_raeume')
      .insert([
        { aufmass_id: aufmass.id, sortierung: 1, bezeichnung: 'Empfang', laenge_m: 6.4, breite_m: 4.8, hoehe_m: 2.75 },
        { aufmass_id: aufmass.id, sortierung: 2, bezeichnung: 'Wartezimmer', laenge_m: 5.1, breite_m: 4.2, hoehe_m: 2.75 },
        { aufmass_id: aufmass.id, sortierung: 3, bezeichnung: 'Behandlung 1', laenge_m: 4.6, breite_m: 3.9, hoehe_m: 2.75, zusatz_wand_m2: 1.8 },
      ], { defaultToNull: false })
      .select('id, bezeichnung'),
    'Räume',
  )
  const raum = (name: string) => raeume.find((r) => r.bezeichnung === name)!.id
  ok(
    await mo
      .from('aufmass_abzuege')
      .insert(
        [
          { raum_id: raum('Empfang'), art: 'tuer', bezeichnung: 'Tür', breite_m: 1.01, hoehe_m: 2.135, anzahl: 2 },
          { raum_id: raum('Empfang'), art: 'fenster', bezeichnung: 'Fensterfront', breite_m: 3.2, hoehe_m: 1.6 },
          { raum_id: raum('Wartezimmer'), art: 'tuer', bezeichnung: 'Tür', breite_m: 0.885, hoehe_m: 2.01 },
          { raum_id: raum('Wartezimmer'), art: 'fenster', bezeichnung: 'Fenster', breite_m: 1.2, hoehe_m: 1.4, anzahl: 2 },
          { raum_id: raum('Behandlung 1'), art: 'tuer', bezeichnung: 'Tür', breite_m: 0.885, hoehe_m: 2.01 },
          { raum_id: raum('Behandlung 1'), art: 'fenster', bezeichnung: 'Fenster', breite_m: 1.2, hoehe_m: 1.4 },
        ],
        { defaultToNull: false },
      )
      .select('id'),
    'Abzüge',
  )

  // Service
  const anlage = ok(await chef.from('anlagen').insert({ kunde_id: k('Wagner'), objekt_id: objekt('Einfamilienhaus'), bezeichnung: 'Holzfassade Gartenseite', hersteller: 'Lärche, lasiert', baujahr: 2019, standort: 'Gartenseite, Westen' }).select('id').single(), 'Anlage')
  ok(
    await chef
      .from('wartungsvertraege')
      .insert([
        { kunde_id: k('Wagner'), objekt_id: objekt('Einfamilienhaus'), anlage_id: anlage.id, bezeichnung: 'Holzfassade prüfen und nachlasieren', intervall_monate: 24, naechste_faelligkeit: tag(addDays(heute, 17)), preis_cents: 48000 },
        { kunde_id: k('Lindenhof'), objekt_id: objekt('Meerfeldstr. 60'), bezeichnung: 'Treppenhaus-Ausbesserung jährlich', intervall_monate: 12, naechste_faelligkeit: tag(addDays(heute, -5)), preis_cents: 32000 },
      ], { defaultToNull: false })
      .select('id'),
    'Wartungsverträge',
  )
  ok(await chef.from('aufgaben').insert({ titel: 'Farbmuster für Praxis Dr. Seidel bestellen', faellig_am: tag(addDays(heute, 1)), kunde_id: k('Seidel'), zugewiesen_an: ich.id }).select('id'), 'Aufgabe')

  console.log(`
Demo-Betrieb „Malermeister Kett“ ist angelegt.

  Inhaber   ${KONTEN.chef}
  Büro      ${KONTEN.buero}
  Monteur   ${KONTEN.monteur}
  Passwort  ${PASSWORT}

  App       http://localhost:3000/login
  Portal    http://localhost:3000/portal/${token}
`)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
