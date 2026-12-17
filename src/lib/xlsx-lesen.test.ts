import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { TabellenFehler, tabelleAusZeilen, zahlLesen } from './tabelle-lesen'
import { MAX_XLSX_BYTES, datumText, formatDeuten, xlsxLesen, zahlText } from './xlsx-lesen'

const datei = (name: string) => new Uint8Array(readFileSync(new URL(`./testdaten/${name}`, import.meta.url)))

// --- Ein kleines ZIP zum Selberbauen, für alles, was die Bibliotheken nicht schreiben ---

interface ZipWahl {
  /** Ohne Kompression ablegen. */
  roh?: boolean
  /** Größen stehen nicht im lokalen Kopf, sondern erst dahinter (so schreiben es manche Programme). */
  nachgestellt?: boolean
  kommentar?: string
  /** Was das Verzeichnis als entpackte Größe behauptet. */
  behauptet?: number
  verschluesselt?: boolean
}

function zip(dateien: Record<string, string>, wahl: ZipWahl = {}): Uint8Array {
  const teile: Buffer[] = []
  const verzeichnis: Buffer[] = []
  let ort = 0
  for (const [name, inhalt] of Object.entries(dateien)) {
    const nameBytes = Buffer.from(name, 'utf8')
    const klar = Buffer.from(inhalt, 'utf8')
    const daten = wahl.roh ? klar : deflateRawSync(klar)
    const flags = (wahl.nachgestellt ? 8 : 0) | (wahl.verschluesselt ? 1 : 0)
    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(0x04034b50, 0)
    lokal.writeUInt16LE(20, 4)
    lokal.writeUInt16LE(flags, 6)
    lokal.writeUInt16LE(wahl.roh ? 0 : 8, 8)
    lokal.writeUInt32LE(wahl.nachgestellt ? 0 : daten.length, 18)
    lokal.writeUInt32LE(wahl.nachgestellt ? 0 : klar.length, 22)
    lokal.writeUInt16LE(nameBytes.length, 26)
    const nach = wahl.nachgestellt ? Buffer.alloc(16) : Buffer.alloc(0)
    if (wahl.nachgestellt) {
      nach.writeUInt32LE(0x08074b50, 0)
      nach.writeUInt32LE(daten.length, 8)
      nach.writeUInt32LE(klar.length, 12)
    }
    const zentral = Buffer.alloc(46)
    zentral.writeUInt32LE(0x02014b50, 0)
    zentral.writeUInt16LE(20, 4)
    zentral.writeUInt16LE(20, 6)
    zentral.writeUInt16LE(flags, 8)
    zentral.writeUInt16LE(wahl.roh ? 0 : 8, 10)
    zentral.writeUInt32LE(daten.length, 20)
    zentral.writeUInt32LE(wahl.behauptet ?? klar.length, 24)
    zentral.writeUInt16LE(nameBytes.length, 28)
    zentral.writeUInt32LE(ort, 42)
    verzeichnis.push(zentral, nameBytes)
    teile.push(lokal, nameBytes, daten, nach)
    ort += 30 + nameBytes.length + daten.length + nach.length
  }
  const vz = Buffer.concat(verzeichnis)
  const kommentar = Buffer.from(wahl.kommentar ?? '', 'utf8')
  const ende = Buffer.alloc(22)
  ende.writeUInt32LE(0x06054b50, 0)
  ende.writeUInt16LE(Object.keys(dateien).length, 8)
  ende.writeUInt16LE(Object.keys(dateien).length, 10)
  ende.writeUInt32LE(vz.length, 12)
  ende.writeUInt32LE(ort, 16)
  ende.writeUInt16LE(kommentar.length, 20)
  return new Uint8Array(Buffer.concat([...teile, vz, ende, kommentar]))
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

interface Blatt {
  name: string
  /** Inhalt von <sheetData>. */
  daten: string
  zustand?: 'hidden' | 'veryHidden'
}

/** Eine Arbeitsmappe, wie Excel sie schreibt: Verweise, gemeinsame Texte, Stile, Blätter. */
function mappe(blaetter: Blatt[], extra: { texte?: string; stile?: string; mappenEigenschaft?: string } = {}): Record<string, string> {
  const dateien: Record<string, string> = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${NS}>${extra.mappenEigenschaft ?? '<workbookPr/>'}<sheets>${blaetter
      .map((b, i) => `<sheet name="${b.name}" sheetId="${i + 1}"${b.zustand ? ` state="${b.zustand}"` : ''} r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${blaetter
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId90" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId91" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  }
  blaetter.forEach((b, i) => {
    dateien[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0"?><worksheet ${NS}><cols><col min="1" max="1" width="20"/></cols><sheetData>${b.daten}</sheetData></worksheet>`
  })
  if (extra.texte !== undefined) dateien['xl/sharedStrings.xml'] = `<?xml version="1.0"?><sst ${NS}>${extra.texte}</sst>`
  if (extra.stile !== undefined) dateien['xl/styles.xml'] = `<?xml version="1.0"?><styleSheet ${NS}>${extra.stile}</styleSheet>`
  return dateien
}

const fehlerVon = async (bytes: Uint8Array) => {
  try {
    await xlsxLesen(bytes)
  } catch (e) {
    expect(e).toBeInstanceOf(TabellenFehler)
    return (e as Error).message
  }
  throw new Error('kein Fehler')
}

describe('xlsxLesen: Dateien aus fremden Bibliotheken', () => {
  it('liest die Kundenliste aus openpyxl: verstecktes Blatt übersprungen, PLZ mit führender Null, Datum, Umlaute', async () => {
    const t = await xlsxLesen(datei('kunden-openpyxl.xlsx'))
    expect(t.blatt).toBe('Kunden')
    expect(t.weitereBlaetter).toEqual(['Notizen'])
    expect(t.zeilen).toEqual([
      ['Firma', 'Anrede', 'Vorname', 'Nachname', 'E-Mail', 'Telefon', 'Straße', 'PLZ', 'Ort', 'Kunde seit', 'Notiz'],
      ['Bäckerei Müller & Söhne GmbH', 'Herr', 'Jörg', 'Müller', 'j.mueller@baeckerei.test', '0351 123456', 'Hauptstraße 5', '01067', 'Dresden', '15.03.2019', 'Zahlt pünktlich\nBitte vorher anrufen'],
      ['', 'Frau', 'Ayşe', 'Yılmaz', 'ayse@yilmaz.test', '+49 221 987654', 'Am Dom 1', '50667', 'Köln', '02.11.2024 14:30', 'Sagt "Hallo" <gern>'],
      ['Praxis Dr. Seidel', '', '', 'Seidel', '', '', 'Lindenallee 12a', '04109', 'Leipzig'],
    ])
  })

  it('liest den Katalog aus XlsxWriter: gemeinsame Texte, Zahlen mit Komma, Prozent, Formel, formatierter Text', async () => {
    const t = await xlsxLesen(datei('katalog-xlsxwriter.xlsx'))
    expect(t.blatt).toBe('Leistungen')
    expect(t.weitereBlaetter).toEqual([])
    expect(t.zeilen).toEqual([
      ['Artikelnummer', 'Bezeichnung', 'Einheit', 'Preis', 'EK', 'MwSt', 'Minuten', 'Aufschlag', 'Aktiv', 'Dauer'],
      ['M-001', 'Wand streichen, zweifach', 'm²', '12,5', '4,2', '19 %', '15', '25 %', 'WAHR', '01:30'],
      ['1002', 'Tapete entfernen und entsorgen', 'm²', '1,234', '0,3', '7 %', '30', '12,5 %', 'FALSCH'],
      ['M-003', 'Anfahrt pauschal', 'psch', '1800'],
    ])
  })

  it('liefert Zahlen so, dass der Import sie richtig liest', async () => {
    const t = tabelleAusZeilen((await xlsxLesen(datei('katalog-xlsxwriter.xlsx'))).zeilen)
    expect(t.kopf).toHaveLength(10)
    expect(t.zeilen).toHaveLength(3)
    // 1,234 ist eine Zahl mit drei Nachkommastellen und kein Tausender.
    expect(zahlLesen(t.zeilen[1][3])).toBe(1.234)
    expect(zahlLesen(t.zeilen[0][3])).toBe(12.5)
    expect(zahlLesen(t.zeilen[0][5])).toBe(19)
    expect(zahlLesen(t.zeilen[2][3])).toBe(1800)
    // Kurze Zeilen sind auf die Breite der Kopfzeile aufgefüllt.
    expect(t.zeilen[2]).toHaveLength(10)
  })

  it('liest Texte direkt in der Zelle und rechnet Datumswerte ab 1904', async () => {
    const t = await xlsxLesen(datei('datum-1904-inline.xlsx'))
    expect(t.zeilen).toEqual([
      ['Kunde', 'Termin'],
      ['Familie Wagner', '17.12.2026'],
    ])
  })
})

describe('xlsxLesen: Aufbau der Datei', () => {
  const einfach = mappe([{ name: 'Tabelle1', daten: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>3.5</v></c></row>' }], {
    texte: '<si><t>Name</t></si><si><t>Preis</t></si><si><t>Farbe</t></si>',
  })
  const erwartet = [
    ['Name', 'Preis'],
    ['Farbe', '3,5'],
  ]

  it('liest gepackte und ungepackte Archive', async () => {
    expect((await xlsxLesen(zip(einfach))).zeilen).toEqual(erwartet)
    expect((await xlsxLesen(zip(einfach, { roh: true }))).zeilen).toEqual(erwartet)
  })

  it('nimmt die Größen aus dem Verzeichnis, wenn der lokale Kopf sie nicht kennt, und stört sich nicht an einem Kommentar', async () => {
    expect((await xlsxLesen(zip(einfach, { nachgestellt: true, kommentar: 'Export vom 17.12.' }))).zeilen).toEqual(erwartet)
  })

  it('nimmt auch einen ArrayBuffer', async () => {
    const b = zip(einfach)
    expect((await xlsxLesen(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)).zeilen).toEqual(erwartet)
  })

  it('findet die Arbeitsmappe über die Verweise, auch mit anderen Pfaden und Großschreibung', async () => {
    const d: Record<string, string> = {
      '_rels/.rels': `<Relationships><Relationship Id="rId1" Type="${REL}/officeDocument" Target="/buch/Mappe.xml"/></Relationships>`,
      'buch/Mappe.xml': `<workbook ${NS}><sheets><sheet name="Liste" sheetId="7" r:id="rIdA"/></sheets></workbook>`,
      'buch/_rels/Mappe.xml.rels': `<Relationships><Relationship Id="rIdA" Type="${REL}/worksheet" Target="../blaetter/eins.xml"/><Relationship Id="rIdB" Type="${REL}/sharedStrings" Target="/buch/texte.xml"/></Relationships>`,
      'blaetter/eins.xml': `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
      'buch/texte.xml': `<sst ${NS}><si><t>gefunden</t></si></sst>`,
    }
    const t = await xlsxLesen(zip(d))
    expect(t.blatt).toBe('Liste')
    expect(t.zeilen).toEqual([['gefunden']])
  })

  it('liest Dateien, die jedes Element mit Vorsilbe schreiben', async () => {
    const d: Record<string, string> = {
      'xl/workbook.xml': `<x:workbook xmlns:x="main" xmlns:r="${REL}"><x:sheets><x:sheet name="Daten" sheetId="1" r:id="rId1" /></x:sheets></x:workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml" /></Relationships>`,
      'xl/worksheets/sheet1.xml': '<x:worksheet xmlns:x="main"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>direkt</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>',
      'xl/sharedStrings.xml': '<x:sst xmlns:x="main"><x:si><x:t>geteilt</x:t></x:si></x:sst>',
    }
    expect((await xlsxLesen(zip(d))).zeilen).toEqual([['geteilt', 'direkt']])
  })

  it('überspringt versteckte und leere Blätter und nennt die übrigen', async () => {
    const t = await xlsxLesen(
      zip(
        mappe([
          { name: 'Intern', daten: '<row r="1"><c r="A1" t="inlineStr"><is><t>geheim</t></is></c></row>', zustand: 'veryHidden' },
          { name: 'Leer', daten: '<row r="1"><c r="A1" s="1"/></row>' },
          { name: 'Kunden', daten: '<row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c></row>' },
          { name: 'Archiv & Altes', daten: '<row r="1"><c r="A1" t="inlineStr"><is><t>alt</t></is></c></row>' },
        ]),
      ),
    )
    expect(t.blatt).toBe('Kunden')
    expect(t.weitereBlaetter).toEqual(['Leer', 'Archiv & Altes'])
    expect(t.zeilen).toEqual([['Name']])
  })

  it('liest ein verstecktes Blatt, wenn es kein sichtbares gibt', async () => {
    const t = await xlsxLesen(zip(mappe([{ name: 'Einzig', daten: '<row><c t="inlineStr"><is><t>da</t></is></c></row>', zustand: 'hidden' }])))
    expect(t.zeilen).toEqual([['da']])
  })

  it('überspringt Diagrammblätter', async () => {
    const d = mappe([{ name: 'Zahlen', daten: '<row r="1"><c r="A1"><v>1</v></c></row>' }])
    d['xl/workbook.xml'] = d['xl/workbook.xml'].replace('<sheets>', '<sheets><sheet name="Diagramm" sheetId="9" r:id="rId50"/>')
    d['xl/_rels/workbook.xml.rels'] = d['xl/_rels/workbook.xml.rels'].replace('</Relationships>', `<Relationship Id="rId50" Type="${REL}/chartsheet" Target="chartsheets/sheet1.xml"/></Relationships>`)
    const t = await xlsxLesen(zip(d))
    expect(t.blatt).toBe('Zahlen')
    expect(t.weitereBlaetter).toEqual([])
  })
})

describe('xlsxLesen: Zellen', () => {
  const lesen = async (daten: string, extra: Parameters<typeof mappe>[1] = {}) => (await xlsxLesen(zip(mappe([{ name: 'T', daten }], extra)))).zeilen

  it('setzt Zellen an ihre Spalte, auch mit Lücken und ohne Bezug', async () => {
    // Spalten, in denen nirgends etwas steht, fallen weg: C und alles zwischen D und AA.
    expect(await lesen('<row r="1"><c r="B1"><v>1</v></c><c r="D1"><v>2</v></c><c r="AA1"><v>3</v></c></row><row><c><v>4</v></c><c><v>5</v></c></row>')).toEqual([
      ['', '1', '2', '3'],
      ['4', '5', '', ''],
    ])
  })

  it('wirft leere Zeilen und Spalten heraus', async () => {
    expect(await lesen('<row r="3"><c r="C3" t="inlineStr"><is><t>Name</t></is></c><c r="E3" t="inlineStr"><is><t>Ort</t></is></c></row><row r="4"/><row r="5"><c r="C5" s="2"/></row><row r="9"><c r="E9" t="inlineStr"><is><t>Köln</t></is></c></row>')).toEqual([
      ['Name', 'Ort'],
      ['', 'Köln'],
    ])
  })

  it('löst Sonderzeichen auf', async () => {
    const z = await lesen('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="str"><f>A1&amp;B1</f><v>M&#252;ller &amp; S&#xF6;hne</v></c></row>', {
      texte: '<si><t>Schmidt &amp; Partner &lt;Bau&gt; &quot;Nord&quot; &apos;22&apos;</t></si><si><t xml:space="preserve"> Zeile 1_x000D_\nZeile 2_x0007_ und _x005F_x000D_ </t></si>',
    })
    expect(z[0][0]).toBe('Schmidt & Partner <Bau> "Nord" \'22\'')
    expect(z[0][1]).toBe(' Zeile 1\nZeile 2 und _x000D_ ')
    expect(z[0][2]).toBe('Müller & Söhne')
  })

  it('setzt formatierten Text zusammen und lässt Lesehilfen weg', async () => {
    const z = await lesen('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>', {
      texte:
        '<si><r><rPr><b/><sz val="11"/><rFont val="Calibri"/></rPr><t>Wand</t></r><r><t xml:space="preserve"> streichen</t></r></si>' +
        '<si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si>' +
        '<si><t/></si>',
    })
    expect(z).toEqual([['Wand streichen', '東京']])
  })

  it('liest Wahrheitswerte, Fehler, Formeltexte und ISO-Daten', async () => {
    expect(
      await lesen(
        '<row r="1"><c r="A1" t="b"><v>1</v></c><c r="B1" t="b"><v>0</v></c><c r="C1" t="e"><v>#N/A</v></c><c r="D1" t="str"><f>"a"&amp;"b"</f><v>ab</v></c><c r="E1" t="d"><v>2026-03-05T00:00:00Z</v></c><c r="F1" t="d"><v>2026-03-05T09:15:00</v></c><c r="G1" t="n"><v>42</v></c></row>',
      ),
    ).toEqual([['WAHR', 'FALSCH', 'ab', '05.03.2026', '05.03.2026 09:15', '42']])
  })

  it('folgt dem Zahlenformat der Zelle', async () => {
    const stile =
      '<numFmts count="4"><numFmt numFmtId="164" formatCode="00000"/><numFmt numFmtId="165" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="166" formatCode="[$-407]d/\\ mmmm\\ yyyy;@"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>' +
      // Auch die Formatvorlagen haben <xf>; gezählt werden nur die unter cellXfs.
      '<cellStyleXfs count="1"><xf numFmtId="9" fontId="0"/></cellStyleXfs>' +
      '<cellXfs count="7"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"><alignment horizontal="left"/></xf><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="167"/><xf numFmtId="14"/><xf numFmtId="22"/></cellXfs>'
    const z = await lesen(
      '<row r="1"><c r="A1" s="1"><v>1067</v></c><c r="B1" s="2"><v>1234.5</v></c><c r="C1" s="3"><v>46008</v></c><c r="D1" s="4"><v>0.075</v></c><c r="E1" s="5"><v>45000</v></c><c r="F1" s="6"><v>45000.75</v></c><c r="G1"><v>1067</v></c><c r="H1" s="1"><v>12.5</v></c><c r="I1" s="99"><v>7</v></c></row>',
      { stile },
    )
    expect(z).toEqual([['01067', '1234,5', '17.12.2025', '7,5 %', '15.03.2023', '15.03.2023 18:00', '1067', '12,5', '7']])
  })

  it('rundet Rechenreste weg und schreibt sehr große und sehr kleine Zahlen aus', async () => {
    expect(await lesen('<row r="1"><c r="A1"><v>0.30000000000000004</v></c><c r="B1"><v>1E+21</v></c><c r="C1"><v>1.0000000000000001E-7</v></c><c r="D1"><v>-12.50</v></c><c r="E1"><v>491711234567</v></c></row>')).toEqual([
      ['0,3', '1000000000000000000000', '0,0000001', '-12,5', '491711234567'],
    ])
  })
})

describe('xlsxLesen: was nicht geht', () => {
  it('erkennt, was keine xlsx-Datei ist', async () => {
    expect(await fehlerVon(new TextEncoder().encode('Name;Ort\nMüller;Köln\nSchmidt;Bonn'))).toMatch(/keine Excel-Datei im Format \.xlsx/)
    expect(await fehlerVon(new Uint8Array(0))).toMatch(/keine Excel-Datei/)
    // Ein ZIP ohne Arbeitsmappe, etwa ein Word-Dokument.
    expect(await fehlerVon(zip({ 'word/document.xml': '<w:document/>' }))).toMatch(/keine Excel-Datei/)
  })

  it('erkennt das alte Format und Dateien mit Kennwort', async () => {
    const ole = new Uint8Array(600)
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    expect(await fehlerVon(ole)).toMatch(/alten Excel-Format \(\.xls\) oder mit einem Kennwort/)
    expect(await fehlerVon(zip(mappe([{ name: 'T', daten: '' }]), { verschluesselt: true }))).toMatch(/Kennwort/)
  })

  it('meldet abgeschnittene und kaputte Dateien', async () => {
    const ganz = zip(mappe([{ name: 'T', daten: '<row r="1"><c r="A1"><v>1</v></c></row>' }]))
    expect(await fehlerVon(ganz.slice(0, ganz.length - 40))).toMatch(/beschädigt/)
    // Mitten im gepackten Blatt Bytes verdrehen.
    const kaputt = zip({ 'xl/workbook.xml': 'x'.repeat(4000) })
    kaputt.fill(0xff, 60, 70)
    expect(await fehlerVon(kaputt)).toMatch(/beschädigt|keine Excel-Datei/)
  })

  it('meldet eine Mappe ohne Inhalt', async () => {
    expect(await fehlerVon(zip(mappe([{ name: 'T', daten: '' }])))).toBe('In der Excel-Datei steht nichts drin.')
    expect(await fehlerVon(zip(mappe([])))).toBe('In der Excel-Datei ist kein Tabellenblatt.')
  })

  it('nimmt keine zu großen Dateien und packt keine Bombe aus', async () => {
    expect(await fehlerVon(new Uint8Array(MAX_XLSX_BYTES + 1))).toMatch(/zu groß/)
    // Das Verzeichnis behauptet 3 GB.
    expect(await fehlerVon(zip(mappe([{ name: 'T', daten: '<row/>' }]), { behauptet: 3_000_000_000 }))).toMatch(/zu groß/)
    // Das Verzeichnis lügt: 50 MB Leerzeichen, als 10 Bytes ausgegeben.
    const d = mappe([{ name: 'T', daten: '<row r="1"><c r="A1"><v>1</v></c></row>' }])
    d['xl/worksheets/sheet1.xml'] = ' '.repeat(50 * 1024 * 1024)
    expect(await fehlerVon(zip(d, { behauptet: 10 }))).toMatch(/zu groß/)
  })

  it('bricht bei zu vielen Zeilen ab', async () => {
    const zeilen = Array.from({ length: 20_001 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join('')
    expect(await fehlerVon(zip(mappe([{ name: 'T', daten: zeilen }])))).toMatch(/mehr als 20\.000 Zeilen/)
  })

  it('lässt verirrte Zellen weit rechts weg', async () => {
    const t = await xlsxLesen(zip(mappe([{ name: 'T', daten: '<row r="1"><c r="A1"><v>1</v></c><c r="XFD1"><v>9</v></c></row>' }])))
    expect(t.zeilen).toEqual([['1']])
  })
})

describe('Zahlenformate deuten', () => {
  it('erkennt Datum, Zeit, Prozent und führende Nullen', () => {
    expect(formatDeuten('General')).toEqual({ art: 'zahl' })
    expect(formatDeuten('#,##0.00\\ "€"')).toEqual({ art: 'zahl' })
    expect(formatDeuten('#,##0.00 [$€-407];[Red]-#,##0.00 [$€-407]')).toEqual({ art: 'zahl' })
    expect(formatDeuten('0.00E+00')).toEqual({ art: 'zahl' })
    expect(formatDeuten('0 "Stunden"')).toEqual({ art: 'zahl' })
    expect(formatDeuten('@')).toEqual({ art: 'zahl' })
    expect(formatDeuten('0')).toEqual({ art: 'zahl' })
    expect(formatDeuten('00000')).toEqual({ art: 'nullen', stellen: 5 })
    expect(formatDeuten('0.0%')).toEqual({ art: 'prozent' })
    expect(formatDeuten('dd/mm/yyyy')).toEqual({ art: 'datum', tag: true, zeit: false })
    expect(formatDeuten('[$-F800]dddd\\,\\ mmmm\\ dd\\,\\ yyyy')).toEqual({ art: 'datum', tag: true, zeit: false })
    expect(formatDeuten('mmm\\ yy')).toEqual({ art: 'datum', tag: true, zeit: false })
    expect(formatDeuten('dd.mm.yyyy hh:mm')).toEqual({ art: 'datum', tag: true, zeit: true })
    expect(formatDeuten('hh:mm:ss')).toEqual({ art: 'datum', tag: false, zeit: true })
    expect(formatDeuten('h:mm AM/PM')).toEqual({ art: 'datum', tag: false, zeit: true })
    expect(formatDeuten('[h]:mm')).toEqual({ art: 'datum', tag: false, zeit: true })
  })

  it('rechnet Datumswerte aus Excel', () => {
    const tag = { tag: true, zeit: false }
    expect(datumText(1, tag, false)).toBe('01.01.1900')
    expect(datumText(59, tag, false)).toBe('28.02.1900')
    expect(datumText(61, tag, false)).toBe('01.03.1900')
    expect(datumText(45000, tag, false)).toBe('15.03.2023')
    expect(datumText(46373, tag, false)).toBe('17.12.2026')
    expect(datumText(0, tag, true)).toBe('01.01.1904')
    // Die Uhrzeit erscheint nur, wenn das Format eine hat und sie nicht Mitternacht ist.
    expect(datumText(45000.75, tag, false)).toBe('15.03.2023')
    expect(datumText(45000.75, { tag: true, zeit: true }, false)).toBe('15.03.2023 18:00')
    expect(datumText(45000, { tag: true, zeit: true }, false)).toBe('15.03.2023')
    // Knapp vor Mitternacht rundet auf den nächsten Tag.
    expect(datumText(45000.999999, { tag: true, zeit: true }, false)).toBe('16.03.2023')
    expect(datumText(0.0625, { tag: false, zeit: true }, false)).toBe('01:30')
    expect(datumText(1.5, { tag: false, zeit: true }, false)).toBe('36:00')
    expect(datumText(-1, tag, false)).toBeNull()
    expect(datumText(3_000_000, tag, false)).toBeNull()
  })

  it('schreibt Zahlen mit Komma', () => {
    expect(zahlText(12.5)).toBe('12,5')
    expect(zahlText(1.234)).toBe('1,234')
    expect(zahlText(1800)).toBe('1800')
    expect(zahlText(0.1 + 0.2)).toBe('0,3')
    expect(zahlText(-0)).toBe('0')
    expect(zahlText(1234567.89)).toBe('1234567,89')
  })
})
