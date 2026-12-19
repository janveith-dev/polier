# Architektur

Die Entscheidungen hinter dem Neubau und ihre Gründe. Wer etwas ändern will, findet hier, worauf der Rest sich verlässt.

## Leitlinien

1. **Die Datenbank schützt die Daten, nicht die Oberfläche.** Mandantentrennung, Rollen und Lesemodus sind RLS-Regeln und Trigger. Die Oberfläche blendet nur aus, was ohnehin nicht geht.
2. **Was Folgen hat, läuft als eine Transaktion in der Datenbank.** Festschreiben, Storno, Annahme, Versand und Mahnung sind Funktionen. Sie vergeben Nummern, frieren Adressen ein und setzen Folgestatus in einem Schritt.
3. **Ein Rechenweg.** Der Editor rechnet in TypeScript (`src/lib/geld.ts`), die Datenbank in SQL (generierte Spalte, Summen-Trigger). Ein Test vergleicht beide auf den Cent.
4. **Wenige Tabellen, eine Sprache.** 60 Tabellen, durchgehend deutsche Fachbegriffe, die auch in Routen und Oberfläche stehen.
5. **„Heute“ ist der Tag in Deutschland.** Die Datenbank läuft in UTC, und eine Anfrage an die API kann ihre eigene Zeitzone mitbringen. Deshalb legt jede Funktion, die mit dem Tagesdatum rechnet oder einen Zeitpunkt in einen Tag umwandelt, die Zeitzone selbst fest (`set timezone to 'Europe/Berlin'`), und Vorgaben für Datumsspalten nennen sie im Ausdruck. Die Oberfläche fragt für Fristen `heuteInDeutschland()` aus `src/lib/format.ts`. `tests/db/heute.test.ts` prüft das zu jeder Uhrzeit und schlägt an, wenn eine neue Funktion oder Vorgabe die Regel auslässt.

## Stack

| Schicht | Wahl | Grund |
| --- | --- | --- |
| App | TanStack Start, React 19, Vite | wie die übrigen BidCraft-Produkte, typsichere Routen, Server-Rendering für die öffentlichen Seiten |
| Laufzeit | Cloudflare Workers | wie bisher, `wrangler.jsonc` liegt bei |
| Daten | Supabase (Postgres 17, Auth, Storage) | wie bisher, RLS als Sicherheitsgrenze, lokal vollständig lauffähig |
| Zugriff | supabase-js im Browser, TanStack Query | CRUD direkt gegen RLS, kein eigener Server dazwischen |
| Serverfunktionen | Supabase Edge Functions (Deno), ohne fremde Pakete | nur dort, wo ein Geheimnis im Spiel ist, das der Browser nicht kennen darf: bisher der Zugang zum Mailserver |
| Oberfläche | Tailwind 4, Radix, Lucide | Tokens aus dem Brand Guide, wenige eigene Bausteine |

Der angemeldete Bereich (`src/routes/_app.tsx`) rendert nur im Browser (`ssr: false`): Die Sitzung liegt dort. Das Kundenportal ebenfalls, damit Linkvorschauen von Mail- und Messenger-Diensten nicht als „Kunde hat geöffnet" zählen.

## Mandant und Rollen

- `betriebe` ist der Mandant. Jede Fachtabelle trägt `betrieb_id` mit dem Standardwert `aktueller_betrieb_id()`.
- `mitarbeiter` verbindet Konto (`user_id`) und Betrieb und trägt die Rolle. Ein Mitarbeiter ohne Konto lässt sich trotzdem einplanen.
- `intern.rls_standard(tabelle, lesen, schreiben)` legt die vier Policies je Tabelle einheitlich an. Abweichungen (Zeiten, Bautagebuch, Mängel, Portal-Links) stehen ausgeschrieben in den Migrationen.
- Kindtabellen verweisen über `(id, betrieb_id)` auf ihre Eltern. Ohne diesen zusammengesetzten Fremdschlüssel könnte ein Betrieb ein Angebot auf den Kunden eines anderen ausstellen und beim Festschreiben dessen Adresse abgreifen: Fremdschlüssel prüfen an RLS vorbei.
- `intern.rechte_haerten()` läuft am Ende jeder Migration: keine Tabellenrechte für `anon`, Funktionen nicht für `PUBLIC`. Nur `portal_ansicht` und `portal_angebot_entscheiden` sind danach wieder für `anon` freigegeben.

| Rolle | sieht | schreibt |
| --- | --- | --- |
| Inhaber (`admin`) | alles | alles, dazu Einstellungen und Mitarbeiter |
| Büro (`buero`) | alles außer Einstellungen | Vertrieb, Baustelle, Kaufmännisch, Service |
| Monteur (`monteur`) | Kunden, Objekte, Aufträge, Plantafel, Wartung, Aufmaß, Protokolle, eigene Zeiten | eigene Zeiten, Bautagebuch, Mängel, Aufmaß, Protokolle, Materialbuchungen, erledigte Wartungen |

Angebote, Rechnungen, Katalogpreise, Anfragen, Lieferanten, Bestellungen, Lagerbestand, Eingangsrechnungen, Kostenbuchungen, Subunternehmer und Kontoumsätze sind für Monteure per RLS unsichtbar. Fahrzeuge, Gewährleistungsfristen und Protokollvorlagen lesen alle, pflegen darf sie das Büro. Die Kostensätze sieht nur der Inhaber; das Büro bekommt die Summe je Auftrag über die Nachkalkulation.

## Test und Lesemodus

`abos` hält je Betrieb Status und Testende. `betrieb_schreibbar()` ist Teil jeder Schreib-Policy. Nach Testende ohne Abo liest der Betrieb weiter alles und schreibt nichts mehr, ohne dass ein Cron etwas umstellen muss. Ausnahmen: Stammdaten bleiben pflegbar, eine laufende Stempeluhr lässt sich stoppen. `abos` selbst ist über die API nur lesbar.

## Belege

- **Angebote** (`angebote`, `angebot_positionen`): Entwurf, versendet, angenommen, abgelehnt. Ein Nachtrag ist ein Angebot mit `typ = 'nachtrag'` und Auftrag. Nach der Entscheidung ist der Inhalt gesperrt.
- **Aufträge** (`auftraege`): entstehen bei der Annahme. Der Auftragswert ist die Summe der angenommenen Angebote, eigene Positionen hat der Auftrag nicht.
- **Rechnungen** (`rechnungen`, `rechnung_positionen`): Entwurf bis zur Festschreibung. `rechnung_festschreiben` prüft die Pflichtangaben, vergibt die Nummer, speichert Absender und Empfänger als Abbild und zieht bei Schlussrechnungen die festgeschriebenen Abschläge ab. Danach ist die Rechnung unveränderlich, Korrektur nur per `rechnung_stornieren`.
- **Positionen** sind eine flache, sortierte Liste aus Positionen, Titeln und Textzeilen. Zwischensummen und Nummern (1, 1.1, 1.2) entstehen bei der Anzeige.
- **Rundung**: Zeilensumme kaufmännisch auf den Cent, Umsatzsteuer je Steuersatz auf die Nettosumme. So verlangt es EN 16931, und so stimmen Bildschirm, Papier und XRechnung überein.
- **Nummernkreise**: `intern.naechste_nummer` läuft in der Transaktion des Aufrufers. Scheitert das Festschreiben, ist auch die Nummer nicht verbraucht. Jedes Jahr zählt für sich: `nummernkreise` führt das jüngste Jahr, die Stände früherer Jahre liegen in `intern.nummernkreis_vorjahre`. Eine Rechnung mit Dezemberdatum, die im Januar festgeschrieben wird, bekommt so die nächste Nummer des alten Jahres.

Seit dem Ausbau kennen Rechnungen die Typen Rechnung, Abschlag, Teilrechnung, Schlussrechnung, Storno und Gutschrift. Skonto und Sicherheitseinbehalt werden beim Festschreiben berechnet und eingefroren; die Forderung ist der Bruttobetrag abzüglich Abschlägen und Einbehalt. Skonto, Einbehalt und Verrechnung sind eigene Zahlungsarten, damit der Kontostand einer Rechnung nachvollziehbar bleibt. Eine Gutschrift entsteht als Entwurf mit den gespiegelten Positionen der Rechnung, wird wie jede Rechnung festgeschrieben und lässt sich mit dem offenen Rest verrechnen. `rechnung_verlauf` liefert das Änderungsprotokoll.

Angebote haben Unterpositionen in einer Ebene, Alternativ- und Bedarfspositionen (zählen nicht in die Summe), Rabatt je Position und Nachlass aufs Angebot je Steuersatz, dazu Kalkulation aus Einkauf, Aufschlag und Minuten. Gelöschte Angebote landen im Papierkorb (`archiviert_am`).

## Aufmaß und Blitzangebot

- `aufmasse`, `aufmass_raeume`, `aufmass_abzuege`, `aufmass_zeilen`. Alle Rollen lesen und schreiben, denn gemessen wird auf der Baustelle. Ein Aufmaß hängt am Kunden und wahlweise an Objekt, Anfrage oder Auftrag.
- Gespeichert werden nur die Maße. Flächen rechnet `src/features/aufmass/rechnen.ts` bei der Anzeige: Wand = Umfang × Höhe + Zuschlag − Abzüge, Decke und Boden = Länge × Breite + Zuschlag, Umfang abzüglich der Türbreiten (für Sockelleisten). Jeder Raum wird auf zwei Stellen gerundet, die Summe addiert die gerundeten Raumwerte. So stimmt das Aufmaßblatt mit dem Taschenrechner überein.
- `vob_uebermessen` am Aufmaß: Öffnungen bis 2,5 m² Einzelgröße werden nicht abgezogen (VOB/C DIN 18363). Der Schalter gilt für das ganze Aufmaß.
- Das Blitzangebot (`blitz.ts`, `blitz-dialog.tsx`) ordnet jeder gewählten Katalogleistung eine Mengenquelle zu: Wand, Decke, Boden, Umfang, Türen, Fenster, Räume oder eine feste Menge. Der Vorschlag kommt aus Einheit und Kurztext. Daraus entsteht ein normales Angebot im Entwurf, auf Wunsch je Raum mit Titel. Das Aufmaß merkt sich das Angebot, das Angebot weiß nichts vom Aufmaß und bleibt frei bearbeitbar.
- Leistungen je Raum (`aufmass_zeilen`, `zeilen.ts`, `raum-zeilen.tsx`): Jede Zeile nennt eine Leistung und die Quelle ihrer Menge: Wand-, Decken- oder Grundfläche, Umfang, Anzahl Türen oder Fenster, eine Zählung oder eine Formel. Gespeichert ist nur diese Angabe, die Menge folgt den Maßen des Raums, auch wenn sie sich später ändern. Die Leistung kommt aus dem Katalog oder ist eine freie Zeile mit eigenem Text und eigener Einheit.
- Monteure sehen den Katalog nicht, deshalb kommt die Auswahl aus `katalog_namen()`, also ohne Preise. Text und Einheit stehen zusätzlich in der Zeile. Solange es die Leistung im Katalog gibt, gilt der Katalog; ist sie gelöscht, bleibt die Zeile als freie Zeile stehen.
- Formeln (`formel.ts`) sind eine Rechnung aus Zahlen, den vier Grundrechenarten, Klammern und den Größen des Raums (L, B, H, Wand, Decke, Boden, Umfang, Türen, Fenster). Der Text wird Zeichen für Zeichen gelesen und nie als Programm ausgeführt; die Datenbank rechnet ihn nicht aus und lässt nur Zeichen zu, die in einer Rechnung vorkommen. Lässt sich eine Formel nicht rechnen, steht der Grund an der Zeile, die Menge ist dann null und die Zeile kommt nicht ins Angebot.
- Hat ein Aufmaß Zeilen, baut das Blitzangebot die Positionen daraus: je Raum mit Titel oder je Leistung als Summe über alle Räume. Preis, Text, Einheit, Leistungsart und Umsatzsteuer kommen beim Anlegen aus dem Katalog, auch von stillgelegten Leistungen. Freie Zeilen stehen mit 0 € im Angebot, der Dialog weist darauf hin. Der bisherige Weg, Leistungen erst im Dialog zu wählen, bleibt als zweiter Reiter.

## Einkauf und Lager

- `lieferanten`, `bestellungen`, `bestell_positionen`, `lagerbestand`. Eine Bestellung hängt am Auftrag oder geht ans Lager. Positionen lassen sich nur im Entwurf ändern.
- `wareneingang_buchen` bucht gelieferte Mengen in einer Transaktion: Mit Auftrag entsteht eine Kostenbuchung zum Einkaufspreis, ohne Auftrag wächst der Lagerbestand. Der Status der Bestellung (teilgeliefert, geliefert) folgt daraus.
- `material_buchungen` hält, was auf der Baustelle verbraucht wurde. Kommt es aus dem Lager, sinkt der Bestand und es entsteht die Kostenbuchung zum Einkaufspreis aus dem Katalog; beim Löschen geht beides zurück. Monteure buchen Material, sehen aber keine Preise: Namen und Einheiten liefert `katalog_namen()`.
- Der Bestellvorschlag (`src/features/einkauf/rechnen.ts`) rechnet im Browser: Material aus dem angenommenen Angebot, abzüglich schon Bestelltem und Lagerbestand, gruppiert nach Lieferant.

## Kosten und Nachkalkulation

- Soll kommt aus den Positionen der angenommenen Angebote: Einkaufspreis mal Menge, bei Lohn die Stunden mal Kostensatz. Stunden stehen in der Position oder ergeben sich aus dem Positionswert geteilt durch den Verrechnungssatz des Betriebs.
- Ist kommt aus erfassten Zeiten mal Kostensatz (`kostensaetze`, je Mitarbeiter oder Standard), aus `kostenbuchungen` und aus `eingangsrechnungen` mit Auftrag. Liegt zur Bestellung eine Eingangsrechnung am selben Auftrag vor, zählt die Rechnung und der Wareneingang nicht mehr.
- Gerechnet wird in der Datenbank (`intern.nachkalkulation`), ausgeliefert nur an das Büro über `auftrag_nachkalkulation` und `auswertung_auftraege`. So stimmen Auftragsseite und Auswertung überein, und Kostensätze verlassen die Datenbank nicht einzeln.
- Die Ampel steht in `src/features/nachkalkulation/rechnen.ts`: bis 5 % über Soll grün, bis 15 % gelb, darüber rot. Solange ein Auftrag läuft, zeigt die Karte den Verbrauch vom Soll statt einer Ersparnis und rechnet den Deckungsbeitrag je Kostenart mit dem höheren Wert aus Soll und Ist. In die Summen der Auswertung zählen nur fertige Aufträge.
- Eingangsrechnungen ohne Auftrag sind Betriebskosten und erscheinen in der Auswertung nach Kategorie.

## Kontoauszug

- Die CSV-Datei liest der Browser (`src/features/bank/kontoauszug.ts`): Trennzeichen und Zeichensatz erkennt er selbst, die Spalten findet er über die Überschriften. Übernommen werden nur gebuchte Zahlungseingänge. Jede Zeile bekommt eine Referenz aus ihrem Inhalt, ein zweiter Import derselben Datei legt nichts doppelt an.
- Der Vorschlag vergleicht Rechnungsnummer im Verwendungszweck, Betrag und Name. „Sicher" ist nur Nummer und Betrag zusammen. Das Buchen selbst macht `bankbuchung_zuordnen`: Zahlung anlegen und Umsatz verknüpfen in einer Transaktion.

## Protokolle

- `protokoll_vorlagen` und `protokolle` halten Felder, Werte und Mängelliste als jsonb. Ein Protokoll kopiert die Felder der Vorlage beim Anlegen; spätere Änderungen an der Vorlage ändern alte Protokolle nicht.
- `src/features/protokolle/typen.ts` liest das jsonb in feste Typen und wirft weg, was nicht passt. Die Oberfläche speichert beim Tippen zwischen.
- Nach dem Abschluss steht der Inhalt fest, nur die Mängelliste lebt weiter. Wieder öffnen und die Freigabe für die Projektseite des Kunden sind dem Büro vorbehalten, beides prüft ein Trigger. Freigeben lässt sich nur ein abgeschlossenes Protokoll; wird es wieder geöffnet, fällt die Freigabe weg und kommt mit dem nächsten Abschluss nicht von selbst zurück. Unterschriften nimmt die Tabelle nur als gezeichnetes PNG an.
- Ohne Netz läuft ein geöffnetes Protokoll als Entwurf auf dem Gerät weiter (`src/features/protokolle/entwurf.ts` mit den Regeln, `entwurf-speicher.ts` mit Speichern und Senden). Alles, was der Server noch nicht bestätigt hat, liegt je Mitarbeiter und Protokoll im Speicher des Browsers: Werte, Mängel, Namen und ein vorgemerkter Abschluss als Text, die beiden Unterschriften als Bild im Fotolager. In den Entwurf dürfen nur diese Spalten; Titel, Datum, Freigabe, Betrieb und Bezug nimmt er nicht an, und als Status nur den Abschluss. Was nicht dieser Form entspricht, gilt als nicht vorhanden und wird nie gesendet.
- Der Entwurf merkt sich, auf welchem Stand des Servers er aufbaut (`aktualisiert_am`). Nachgetragen wird mit einer Bedingung auf genau diesen Stand, im Hintergrund genauso wie von der noch offenen Seite, sobald einmal das Netz gefehlt hat. Trifft sie nicht, schreibt die Datenbank nichts, und Polier liest die Zeile nach: Steht dort schon, was der Entwurf wollte, war nur die Antwort verloren gegangen und der Entwurf ist erledigt. Hat jemand anderes inzwischen geändert oder abgeschlossen, bleibt der Entwurf liegen und die Seite des Protokolls fragt: Eingaben übernehmen oder verwerfen. Übernehmen lässt einen vorgemerkten Abschluss fallen, damit niemand ein Protokoll abschließt, das er so nicht gesehen hat. Gibt es das Protokoll nicht mehr, lässt sich der Entwurf im Zwischenspeicher entfernen.
- Alle Schreibwege eines Protokolls laufen hintereinander durch eine Reihe je Protokoll; das Nachtragen im Hintergrund lässt Protokolle aus, deren Seite gerade offen ist. So schreiben Seite und Hintergrund nie gleichzeitig. Fotos am Protokoll gehen wie alle anderen Fotos durch den Zwischenspeicher.

## Fotos und Dateien

- Die Datei liegt im Storage-Bucket `dateien` unter `<betrieb>/<bezug>/<bezug_id>/<uuid>-<name>`, die Tabelle `dateien` hält Name, Typ, Größe und den Verweis. Ein Check erzwingt, dass der Pfad mit der eigenen Betriebs-ID beginnt.
- Regeln in Tabelle und Storage sind gleich geschnitten: lesen und hochladen darf jeder im Betrieb, hochladen nur mit Schreibrecht (kein Upload im Lesemodus) und nur im eigenen Namen. Löschen darf das Büro alles, Monteure nur Eigenes. Ändern geht nicht.
- Der Browser verkleinert Bilder vor dem Hochladen auf höchstens 2000 px Kantenlänge (JPEG). Angezeigt wird über signierte Adressen, die eine Stunde gelten.
- Wird der Datensatz gelöscht, räumt ein Trigger die Verweise weg. Die Dateien selbst löscht die Oberfläche (`loeschenMitDateien`), weil Postgres den Storage nicht leeren kann. Bricht der Browser dazwischen ab, bleibt eine Datei ohne Verweis liegen.

## Kundenseiten ohne Anmeldung

`portal_links` hält ein Zufallstoken mit 192 Bit je Angebot, Rechnung, Projektseite, Abschlussbericht oder Bewertung. Ohne Anmeldung aufrufbar sind nur Funktionen, keine Tabellen: `portal_ansicht` liefert genau die Felder für das Papier und zählt den Aufruf, `portal_angebot_entscheiden` nimmt mit Name und Unterschrift an oder lehnt ab. Die Annahme legt den Auftrag an, setzt die Anfrage auf gewonnen und erledigt die Nachfass-Aufgabe. Öffnet das Büro einen Link zur Kontrolle, zählt das nicht als Aufruf des Kunden.

- **Bewertung**: `bewertung_anfragen` legt die Anfrage samt Link an, `portal_bewertung_abgeben` nimmt Sterne und Text genau einmal entgegen. Den Hinweis auf Google sieht danach jeder, unabhängig von den Sternen.
- **Abschlussbericht**: Das Büro schreibt Zusammenfassung und Hinweise und wählt Fotos, `abschlussbericht_freigeben` erzeugt den Link. Die Seite zeigt nur, was freigegeben ist.
- **Projektseite**: Ein Link je Auftrag (`portal_links.projekt`), angelegt mit `projektseite_freigeben`. Was die Seite zeigt, steht in `projektseiten`: eine Nachricht des Betriebs, ob Termine sichtbar sind und ob auf Unterlagen verwiesen wird. Der Kunde sieht den Stand des Auftrags in drei Schritten, von kommenden Einsätzen nur Tag und Uhrzeit (Titel, Notiz und Besetzung bleiben im Betrieb), dazu die freigegebenen Protokolle mit Feldern, Mängelliste und Unterschriften. Der geplante Zeitraum hängt an derselben Einstellung wie die Termine, weil er eine Zusage ist. Unterlagen sind ab Werk aus: Angebot und Rechnung zeigen Preise. Sind sie an, verweist die Seite nur auf Belege, zu denen es schon einen gültigen Kundenlink gibt; neue Links entstehen dabei nicht. Der Link zum Abschlussbericht hängt am selben Auftrag und bleibt ein eigener.
- **Online-Termine**: Je Betrieb eine Buchungsseite mit Adresse, Wochenplan und Terminarten. `buchung_zeiten` rechnet freie Zeiten aus Wochenplan, Dauer, Puffer und den Terminen der Plantafel; `buchung_anlegen` prüft dieselbe Regel noch einmal, legt Termin und auf Wunsch die Anfrage an und bremst Massenbuchungen. Der Kunde bekommt einen Link, über den er den Termin ansehen und absagen kann.

## Zeiten, Berichte, Routen

Zeiten haben drei Stufen: offen, eingereicht, freigegeben. Der Monteur reicht seine eigenen ein, das Büro gibt frei; ein Trigger verhindert, dass freigegebene Zeiten noch geändert werden. Der Tagesbericht hält die Arbeiten eines Tages am Auftrag fest und nimmt die Zeiten und das gebuchte Material dieses Tages dazu; `tagesbericht_abschliessen` friert den Inhalt mit den Unterschriften ein. Tagesrouten speichern nur die Reihenfolge der Termine eines Tages je Person; die Übergabe an die Navigation ist ein Link.

Die Stempeluhr, neue Einträge ins Bautagebuch und Fotos (Foto-Knopf und Dateiliste) schreiben ohne Netz in einen Zwischenspeicher im Browser (`src/lib/puffer.ts` mit den Regeln, `src/features/zeiten/puffer-speicher.ts` mit Speichern und Senden). Jeder Vorgang trägt eine vom Gerät vergebene Kennung, damit ein doppelt gesendeter Vorgang nur einmal ankommt: Die Zeile bekommt diese Kennung als Schlüssel, das Foto liegt unter einem Pfad, in dem sie steckt. Meldet der Server beim Wiederholen „gibt es schon“, gilt der Vorgang als angekommen. Nachgetragen wird in der Reihenfolge der Eingabe; was die Datenbank ablehnt, bleibt mit Grund sichtbar, der Text eines Eintrags lässt sich dort noch lesen und ein Foto noch sichern.

In den Zwischenspeicher darf nur, was der Form eines dieser Vorgänge genau entspricht (erlaubte Felder, Bild, Größe, Bezug zu Auftrag, Bautagebuch, Mangel, Aufmaßraum oder Protokoll). Alles andere wird beim Lesen verworfen statt ausgeführt. Was das Gerät schickt, prüft der Server wie jede andere Eingabe: RLS, Lesemodus und die Ordnerregeln des Speichers gelten unverändert. Die Bilder selbst liegen bis zur Übertragung im Fotolager des Browsers (IndexedDB, `src/features/dateien/foto-lager.ts`), höchstens 40 gleichzeitig. Eingaben in Protokollen laufen nicht über diese Warteschlange, sondern als Entwurf je Protokoll, siehe Protokolle.

## Stammdaten: eigene Felder und Importe

`eigene_felder` beschreibt je Betrieb zusätzliche Felder für Kunde, Objekt und Auftrag (Text, Zahl, Datum, Ja/Nein, Auswahl). Die Werte liegen als flaches `felder`-Objekt am Datensatz; ein Check begrenzt Größe und Form. Schlüssel und Typ stehen nach dem Anlegen fest.

Kunden- und Katalog-Import lesen Excel-Dateien, CSV oder aus Excel kopierten Text im Browser (`src/lib/tabelle-lesen.ts`), ordnen Spalten zu, prüfen jede Zeile und schreiben in Blöcken über die normalen Tabellenrechte. Es gibt keine eigene Import-Funktion in der Datenbank und keinen Upload der Datei.

Excel-Dateien liest `src/lib/xlsx-lesen.ts` ohne fremdes Paket: Eine .xlsx ist ein ZIP mit XML-Dateien, entpackt wird mit dem `DecompressionStream` des Browsers. Der Leser folgt den Verweisen des Pakets bis zum ersten sichtbaren Blatt mit Inhalt und gibt je Zelle den Text zurück, den auch eine CSV hätte. Zahlen kommen mit Dezimalkomma und ohne Tausenderpunkt heraus, damit „1,234“ nicht als 1.234 gelesen wird; Datum, Uhrzeit, Prozent und führende Nullen (die Postleitzahl 01067 steht in Excel als Zahl 1067 mit Format) folgen dem Zahlenformat der Zelle, Formeln liefern ihr letztes Ergebnis. Grenzen: 5 MB je Datei, 40 MB je entpacktem Teil (gezählt wird beim Entpacken, nicht nach der Angabe im Archiv), 20.000 Zeilen, 200 Spalten. Kennwortgeschützte Dateien und das alte Format .xls erkennt der Leser und sagt, was zu tun ist.

## Service: Wiedervorlagen, Wartungstermine, Nachrichten

Eine Aufgabe kann auf Angebot, Anfrage, Auftrag, Rechnung oder Wartungsvertrag zeigen; mit dem Vorgang verschwindet sie. Ein Wartungstermin ist ein normaler Termin der Plantafel mit `wartungsvertrag_id`. Wird die Wartung eingetragen, zeigt sie auf Termin, Protokoll und Auftrag (`wartungen.termin_id`, `protokoll_id`, `auftrag_id`). Welcher Termin dazugehört, entscheidet `src/features/wartung/planung.ts`: der späteste noch freie bis zum Tag der Wartung, höchstens zwei Wochen zurück. Fällt ein Termin oder Vertrag weg, lösen sich nur die Verweise.

Nachrichten an Kunden sind Textbausteine der Art `nachricht` mit Platzhaltern in geschweiften Klammern (`src/features/nachrichten/nachricht.ts`), je Anlass: Anfrage, Angebot, Rechnung, Wartung oder jeder. An einer Anfrage ohne Kundenakte geht die Nachricht an den freien Kontakt. Polier füllt sie und baut einen `mailto:`- oder `wa.me`-Link; verschickt wird dann im Mailprogramm oder in WhatsApp auf dem Gerät. Der Eintrag im Verlauf entsteht beim Öffnen des Links und sagt deshalb nur, dass die Nachricht vorbereitet wurde. Ist der Mailversand eingerichtet, gibt es daneben „Senden“: Dann verschickt Polier die E-Mail selbst (nächster Abschnitt). Bei einer festgeschriebenen Rechnung steht der Link zum Kundenportal als `{link}` bereit. Der Entwurf beginnt mit der ersten Vorlage, die ganz aufgeht; bleibt bei jeder ein Platzhalter ohne Wert (die Zahlungserinnerung bei einer bezahlten Rechnung), nimmt er zur Rechnung den fertigen Text mit dem Link. Solange ein bekannter Platzhalter offen ist, verschickt Polier nicht selbst: Was über „Senden“ rausgeht, sieht vorher niemand mehr.

## Mailversand

Drei Teile mit getrennten Aufgaben:

- **Postausgang** (`mails`, Migration `…_mailversand.sql`). Die Datenbank entscheidet: `mail_vormerken` legt eine Mail ab, nur für das Büro, nicht im Lesemodus, höchstens 300 in 24 Stunden je Betrieb (im Test 30, damit ein frischer Zugang kein Massenversender ist). Absendername und Antwortadresse kommen aus dem Betrieb und werden beim Vormerken festgeschrieben. Tabelle und Zeilen lassen sich nur über die Funktionen schreiben. Zur Mail an einer festgeschriebenen Rechnung nimmt `mail_vormerken` die XRechnung als Anhang an (Migration `…_mail_anhang.sql`, Prüfungen in [e-rechnung.md](e-rechnung.md)). Der Inhalt liegt in `mail_anhaenge`, einer Tabelle ohne Rechte für die Schnittstelle; `mails` trägt nur Dateiname und Größe.
- **Serverfunktion** `supabase/functions/mail-senden`. Sie ist der Bote und hat keine eigenen Rechte in der Datenbank: Jeder Zugriff läuft mit dem Token des Mitarbeiters, der sendet. `mail_abholen` gibt eine Mail für genau einen Versuch frei (gleichzeitige Aufrufe bekommen sie nur einmal; nach gemeldetem Fehler oder zwei Minuten ohne Rückmeldung ist ein weiterer Versuch möglich, höchstens drei). `mail_ergebnis` hält fest, ob der Mailserver angenommen hat, und schreibt die gesendete Mail in den Verlauf. Die Funktion kennt als Einziges den Zugang zum Mailserver. Die Nachricht baut `mime.ts` ohne fremde Bibliothek: reiner Text, mit Anhang als `multipart/mixed` mit dem Anhang in Base64.
- **Oberfläche** (`src/features/mail`). `versand.ts` merkt vor und ruft die Funktion; der Client wird hereingereicht, damit derselbe Code im Test läuft. Die App fragt die Funktion, ob der Versand eingerichtet ist, und zeigt „Senden“ nur dann. Der Postausgang steht in den Einstellungen unter „E-Mails“. Nachrichten an Kunden gehen durch den Nachrichten-Dialog (`src/features/nachrichten`), auch die Links zu Bewertung, Abschlussbericht und Projektseite: Dort beginnt der Entwurf ohne Vorlage, weil der fertige Text den Link schon enthält. Was nicht an einen Kunden geht, nimmt `mail-dialog.tsx`; bisher ist das die Bestellung an den Lieferanten. Sie hat keinen Verlauf: Ihre Mails hängen über `mails.bestellung_id` an der Bestellung und stehen dort auf der Seite. Hat Polier die Bestellung verschickt, rückt der Entwurf auf „Bestellt“; über das Mailprogramm weiß Polier nicht, ob abgeschickt wurde, und ändert nichts.

Beim Kunden steht der Betrieb als Absender, verschickt wird von der Adresse von Polier (`MAIL_ABSENDER`), Antworten gehen über `Reply-To` an die E-Mail-Adresse des Betriebs. Ohne diese Adresse verschickt Polier nichts.

### Mails ohne Anstoß

Zu Online-Terminen schreibt Polier dem Kunden von selbst (Migration `…_mail_automatik.sql`): die Bestätigung nach der Buchung, eine Erinnerung vor dem Termin und die Absage, wenn der Kunde absagt, das Büro absagt oder der Termin aus der Plantafel gelöscht wird. Je Betrieb ist das ein Schalter an der Buchungsseite (`mails_an`, dazu `erinnerung_stunden`: 24, 48, 72 oder keine) und von Haus aus aus.

- **Wer vormerkt.** Nur die Datenbank: `buchung_anlegen`, ein Auslöser an `buchungen` und der Zeitplan rufen `intern.termin_mail_vormerken`. Die Texte sind fest und in Sie-Form. Was der Besucher der Buchungsseite eintippt, steht in keiner Mail, auch sein Name nicht; die Anrede ist „Guten Tag". So lässt sich über die Buchungsseite kein fremder Text an fremde Adressen schicken. Jede Mail gibt es je Buchung, Anlass und Terminbeginn höchstens einmal.
- **Grenzen.** Je Betrieb höchstens 200 automatische Mails an Kunden in 24 Stunden (im Test 20), unabhängig von der Grenze für das Büro. Je Empfängeradresse höchstens 6 automatische Mails in 24 Stunden, über alle Betriebe. Wer die Grenze trifft, bekommt keine Mail; die Buchung gelingt trotzdem und der Link steht auf der Seite. Die Seite nach der Buchung sagt nur dann „per E-Mail unterwegs", wenn wirklich eine Bestätigung vorgemerkt ist.
- **Wer anstößt.** `intern.versand_anstossen` ruft die Serverfunktion über `pg_net`, gleich nach einer Buchung oder Absage und alle fünf Minuten aus `pg_cron` (`intern.automatik_lauf`, der auch Erinnerungen vormerkt und Altes aufräumt). Mitgegeben wird eine zufällige Kennung, die drei Minuten gilt und von der die Datenbank nur den Hash behält. Je Transaktion gibt es höchstens einen Anstoß, auch wenn eine Buchung zwei Mails vormerkt.
- **Der Bote bleibt ohne Rechte.** Die Serverfunktion bekommt auch hier keinen Schlüssel zur Datenbank. Mit der Kennung holt sie über `mail_lauf_abholen` je Aufruf eine fällige automatische Mail (höchstens 25 je Lauf) und meldet über `mail_lauf_ergebnis` das Ergebnis; melden darf nur der Lauf, der abgeholt hat. Beide Funktionen sind ohne Anmeldung aufrufbar und geben ohne gültige Kennung nichts her. Wer eine Kennung erriete, könnte nur auslösen, was ohnehin fällig ist.
- **Was nicht mehr stimmt, geht nicht hinaus.** Vor dem Herausgeben prüft `mail_lauf_abholen` noch einmal: Der Betrieb hat die Mails eingeschaltet und ist nicht im Lesemodus, die Buchung steht noch so da, wie die Mail sie nennt (gebucht mit demselben Beginn, für die Absage: abgesagt). Sonst wird die Mail zu „entfallen" (`verfallen`). Dasselbe passiert mit Ablauf des Verfallsdatums: Bestätigung und Absage höchstens zwölf Stunden und nie nach Terminbeginn, die Erinnerung bis 30 Minuten vor dem Termin. Wird ein Termin verschoben, entfällt die alte Erinnerung und eine neue entsteht.
- **Fehler.** Lehnt der Mailserver die Adresse endgültig ab, bleibt es bei dem einen Versuch. Vertröstet er, folgen bis zu zwei weitere im Abstand von mindestens fünf Minuten. Ist der Versand selbst gestört (keine Verbindung, Anmeldung abgelehnt), zählt der Versuch nicht und der Lauf bricht ab; die Mail wartet bis zum Verfallsdatum. Abgeholt wird, was am längsten nicht an der Reihe war, damit eine einzelne Mail die anderen nicht aufhält.
- **Was die Installation braucht.** In `intern.einstellungen` stehen die Adresse der App (`app_url`, für die Links in den Mails), die Adresse der Serverfunktion (`versand_url`) und der öffentliche Schlüssel für deren Aufruf (`versand_schluessel`). Die Tabelle ist über die Schnittstelle nicht erreichbar und steht nicht im Repository. Fehlt eine der beiden Adressen, merkt Polier nichts vor und die Oberfläche bietet den Schalter nicht an.

Auf demselben Weg meldet Polier dem Betrieb selbst, wenn ein Kunde online bucht oder seinen Termin über den Link absagt (Migration `…_buero_meldung.sql`). Sagt das Büro ab oder löscht es den Termin, gibt es keine Meldung. Was daran anders ist als bei den Mails an Kunden:

- **Eigener Schalter.** `buero_mails_an` an der Buchungsseite, von Haus aus aus und unabhängig von den Mails an Kunden. Die Meldung geht an die E-Mail-Adresse des Betriebs, Absender ist „Polier", die Antwortadresse ist die des Betriebs. Einen Eintrag im Verlauf gibt es nicht; im Postausgang steht die Meldung wie jede automatische Mail.
- **Fester Text, ohne den Kunden.** In der Mail stehen Terminart, Zeit und der Link zu den Online-Terminen, in Du-Form. Name, Adresse und Nachricht des Buchenden stehen nicht darin: Sonst könnte jeder über das Buchungsformular Text in eine Mail setzen, die von Polier kommt. Wer gebucht hat, sieht das Büro nach der Anmeldung.
- **Eigene Grenzen.** Je Betrieb höchstens 30 Meldungen in 24 Stunden (im Test 10), je Adresse höchstens 30 über alle Betriebe. Gezählt wird getrennt von den Mails an Kunden, damit das eine dem anderen nichts wegnimmt.
- **Vor dem Herausgeben.** `mail_lauf_abholen` prüft hier: Der Schalter ist noch an, die Adresse des Betriebs ist noch die der Mail, und die Buchung steht noch so da (gebucht mit demselben Beginn, für die Absage: abgesagt). Wer einen der beiden Schalter ausschaltet, lässt nur die wartenden Mails dieses Schalters entfallen.

An Termine, die das Büro in der Plantafel anlegt, erinnert Polier den Kunden auf demselben Weg (Migration `…_termin_erinnerung.sql`). Was daran anders ist:

- **Je Termin eingeschaltet.** `termine.erinnerung_stunden` (24, 48, 72 oder leer) setzt das Büro im Termin-Dialog; von Haus aus ist es leer. Urlaub, Krankheit und andere Abwesenheiten können keine Erinnerung haben. Hängt am Termin eine Online-Buchung, gilt allein die Erinnerung der Buchungsseite. Deren Schalter berühren diese Mails nicht.
- **An wen.** `intern.plan_empfaenger`: der Kunde des Auftrags, sonst der Kunde am Termin, sonst Kunde oder Kontakt der Anfrage, zu der der Termin gehört. Ohne taugliche Adresse entsteht keine Mail.
- **Fester Text.** Name des Betriebs, Tag und Uhrzeit, bei Besichtigung und Wartung die Art, dazu die Telefonnummer des Betriebs. Titel, Ort und Notiz stehen nicht darin: Dort schreibt das Büro für sich, und so bleibt es bei einem Text, den niemand frei füllen kann. Ganztägige Termine nennen nur den Tag; gerechnet wird dann von 8 Uhr am ersten Tag.
- **Wann.** Der Zeitplan merkt die Mail vor, sobald der Termin im Fenster liegt, auch wenn die Erinnerung erst danach eingeschaltet wird, aber nie später als eine Stunde vor dem Termin. Je Lauf kommen höchstens 25 Termine je Betrieb dran, und nur solche, für die gerade eine Mail hinausgehen dürfte: So hält ein Betrieb an seiner Grenze die anderen nicht auf. Dieselbe Regel gilt seitdem für die Erinnerung zu Online-Terminen.
- **Grenzen.** Dieselben wie für die Mails zu Online-Terminen, gemeinsam gezählt: 200 je Betrieb (im Test 20) und 6 je Empfängeradresse in 24 Stunden.
- **Vor dem Herausgeben.** Es gibt den Termin noch, er beginnt noch zur selben Zeit, die Erinnerung ist noch eingeschaltet, die Adresse des Kunden ist noch die der Mail, und der Betrieb ist nicht im Lesemodus. Sonst entfällt die Mail. Eine entfallene Erinnerung sperrt keine neue: Nach dem Verschieben oder mit der neuen Adresse merkt der nächste Lauf wieder eine vor; eine verschickte gibt es je Termin und Zeit nur einmal. Wird der Termin gelöscht, bleibt die Mail im Postausgang stehen.

An die fällige Wartung erinnert Polier den Kunden auf demselben Weg (Migration `…_wartung_erinnerung.sql`). Was daran anders ist:

- **An der Regel eingeschaltet.** Die Regel „Wartung ankündigen" kennt einen dritten Stand, `automatisch`. Die Tabelle lässt ihn nur für diese Regel zu, weil nur hier der Text fest ist. Einzelne Verträge nimmt das Büro aus (`wartungsvertraege.erinnerung_per_mail`, von Haus aus an). Die Schalter der Buchungsseite berühren diese Mails nicht.
- **Wann.** Sobald die Fälligkeit im Abstand der Regel liegt, und nicht mehr nach der Fälligkeit. Vorgemerkt wird nur zwischen 8 und 18 Uhr deutscher Zeit, je Lauf höchstens 25 Verträge je Betrieb.
- **Wann nicht.** Der Vertrag ist nicht aktiv, ausgenommen oder endet vor der Fälligkeit. Der Kunde hat keine taugliche Adresse. Für die Wartung steht schon ein Termin in der Plantafel: einer, der am Vertrag hängt, nicht länger als 14 Tage vorbei ist und zu keiner erledigten Wartung gehört. Zum Vertrag ist eine Wiedervorlage offen, oder das Büro hat den Vorschlag zu dieser Fälligkeit schon entschieden. Der Betrieb ist im Lesemodus oder hat keine E-Mail-Adresse für Antworten.
- **Fester Text.** Name des Betriebs, Bezeichnung des Vertrags (höchstens 120 Zeichen, ohne Steuerzeichen), Fälligkeit mit Wochentag und die Telefonnummer des Betriebs, in Sie-Form. Die Notiz des Vertrags steht nicht darin. Den Link zur Buchungsseite gibt es nur, wenn die Seite aktiv ist und eine aktive Terminart der Art Wartung hat.
- **Ein Versuch je Fälligkeit.** Je Vertrag und Fälligkeit gibt es höchstens eine Mail, gleich was aus ihr wird (`mails_wartung_einmal_idx`). Rückt die Fälligkeit weiter, weil die Wartung erledigt ist, beginnt es zur neuen Fälligkeit von vorn.
- **Grenzen.** Die der Mails an Kunden, gemeinsam gezählt: 200 je Betrieb (im Test 20) und 6 je Empfängeradresse in 24 Stunden.
- **Vor dem Herausgeben.** `mail_lauf_abholen` prüft: Die Fälligkeit des Vertrags ist noch die der Mail, alles unter „Wann" und „Wann nicht" gilt noch, und die Adresse des Kunden ist noch die der Mail. Sonst entfällt die Mail. Sie verfällt nach 24 Stunden, spätestens mit dem Ende des Fälligkeitstags.
- **Was übrig bleibt.** Wozu keine Mail hinausging, das liegt am Tag danach unter „Freigaben" (siehe unten). Die verschickte Mail steht im Verlauf des Kunden und in der Vertragsliste („Per E-Mail erinnert am …"); die Liste liest dafür die Mails des Vertrags, die nur das Büro sieht.

Das Büro verschickt automatische Mails nicht von Hand: `mail_abholen` und `mail_ergebnis` weisen sie ab, und die Tabelle lässt die Anlässe der automatischen Mails nur an automatischen Mails zu. Im Postausgang stehen sie mit dem Vermerk „automatisch".

Die Funktion spricht SMTP selbst (`smtp.ts`) und baut die Nachricht selbst (`mime.ts`), ohne fremdes Paket: Sie startet ohne Netz, und was Zugangsdaten und Kundentexte anfasst, ist vollständig lesbar. Betreff und Namen gehen als kodierte Wörter in den Kopf, der Text als quoted-printable; Zeilenumbrüche in Betreff oder Namen werden schon in der Datenbank zu Leerzeichen. Umlaute in der Domain werden zu Punycode. Ein Passwort geht nur über eine verschlüsselte Leitung, und was vor STARTTLS schon in der Leitung lag, gilt nicht.

Das Token prüft nicht die Funktion, sondern die Datenbank beim Abholen (`verify_jwt = false` in `supabase/config.jsonc`): So gilt für den Versand dieselbe Regel wie für jeden anderen Aufruf, und es gibt keine zweite Stelle, die Rollen kennt.

### Tagesgrenzen

Alle Grenzen gelten für 24 Stunden. Gezählt wird nicht im Postausgang, sondern in einem eigenen Zählbuch (`intern.mail_zaehler`, Migration `…_mail_grenzen.sql`). Der Grund: Eine Mail hängt an ihrem Kunden, ihrer Anfrage, ihrem Auftrag oder ihrer Buchung und geht mit ihnen. Wer nur den Postausgang zählt, hat nach dem Löschen wieder Platz.

- **Was gezählt wird.** Ein Auslöser an `mails` schreibt für jede neu angelegte Mail eine Zeile: Betrieb, Zeitpunkt, Art (`hand` für Mails aus dem Büro, `kunde` für automatische Mails an Kunden, `buero` für Meldungen an den Betrieb) und die Empfängeradresse als SHA-256-Hash der klein geschriebenen Adresse. Die Adresse selbst steht dort nicht. Was später aus der Mail wird (verschickt, gescheitert, entfallen, gelöscht), ändert die Zählung nicht.
- **Was bleibt.** Das Zählbuch verweist auf keine andere Tabelle. Es übersteht das Löschen von Kunden, Aufträgen und Buchungen und auch das des Betriebs. Die Grenze je Empfängeradresse gilt über alle Betriebe und unabhängig von Groß- und Kleinschreibung.
- **Wie lange.** Der Zeitplan löscht Zeilen, die älter als zwei Tage sind. Länger braucht sie keine Grenze.
- **Wer herankommt.** Niemand über die Schnittstelle: Tabelle und Zählfunktionen liegen im Schema `intern`.

## Regeln und Freigaben

Regeln sind eine feste Auswahl, keine freien Texte und keine KI: `regeln` hält je Betrieb und Regel den Modus (aus oder Vorschlag) und einen Abstand in Tagen. Ohne Zeile ist eine Regel aus. Den Modus „automatisch" lässt die Tabelle nur für „Wartung ankündigen" zu (siehe „Mails ohne Anstoß"); bei allen anderen Regeln wird nur verschickt, was jemand im Büro freigibt.

Vorschläge werden nicht gespeichert, sondern bei jedem Aufruf gerechnet (`freigaben_offen`, mit den Rechten des Aufrufers und dem Tag in Deutschland). So kann nichts veralten: Ist die Rechnung bezahlt oder das Angebot angenommen, ist der Vorschlag weg, ohne dass jemand aufräumt. Die Funktion sucht je eingeschalteter Regel die Vorgänge, deren Stichtag samt Abstand erreicht ist:

- Zahlung erinnern: offene oder teilbezahlte Rechnung ohne Mahnung, Stichtag ist die Fälligkeit, der Betrag ist der Rest. Sobald gemahnt ist, gehört die Rechnung dem Mahnwesen.
- Angebot nachfassen: versendetes Angebot, Stichtag ist der Versand. Wird das Angebot neu versendet, gilt der neue Tag.
- Anfrage beantworten: Anfrage in der ersten Stufe, Stichtag ist der Eingang.
- Bewertung anfragen: abgeschlossener Auftrag, zu dem es noch keine Bewertungsanfrage gibt.
- Wartung ankündigen: aktiver Vertrag, der Abstand zählt hier vor der Fälligkeit. Kein Vorschlag, wenn für die Wartung schon ein Termin in der Plantafel steht oder Polier dem Kunden zu dieser Fälligkeit geschrieben hat (die Mail wartet oder ist verschickt). Steht die Regel auf „automatisch", kommt der Vorschlag einen Tag später: So liegt nur vor, wozu keine Mail hinausging, etwa weil die Adresse fehlt, der Vertrag ausgenommen ist, die Tagesgrenze erreicht war oder der Versand gescheitert ist.

Zwei Bremsen gelten für alle: Wozu schon eine Wiedervorlage offen ist, das wird nicht noch einmal vorgeschlagen (der Versand eines Angebots legt von sich aus eine an). Und was länger als 90 Tage zurückliegt, bleibt außen vor, damit das Einschalten einer Regel nicht den ganzen Altbestand vorlegt; für Rechnungen und Wartungen gilt das nicht, eine offene Forderung bleibt eine und eine überfällige Wartung auch.

Was aus einem Vorschlag wurde, steht in `regel_entscheidungen` (erledigt oder verworfen), eindeutig je Regel, Vorgang und Stichtag. Der Stichtag gehört zum Schlüssel, damit dieselbe Wartung im nächsten Jahr und dasselbe Angebot nach neuem Versand wieder vorgeschlagen werden. Eine Entscheidung gilt für das ganze Büro; „Zurückholen" löscht sie.

Angenommen wird ein Vorschlag im Nachrichten-Dialog: `src/features/regeln/regeln.ts` liefert je Regel eine Vorlage mit Platzhaltern („Vorschlag von Polier"), der Dialog füllt sie wie jeden Textbaustein. Als erledigt gilt der Vorschlag, wenn Polier die Mail verschickt hat oder der Text ans Mailprogramm oder an WhatsApp übergeben wurde; wer den Dialog nur schließt, behält den Vorschlag. Bei der Bewertung entsteht mit der Zustimmung die Anfrage samt Link, damit ist der Vorschlag erledigt, auch wenn die Nachricht nicht rausgeht (die Anfrage steht dann unter „Bewertungen"). Beide Tabellen und die Funktion sind dem Büro vorbehalten, im Lesemodus bleibt die Liste sichtbar, entscheiden geht nicht. Wie viele Vorschläge warten, steht am Menüpunkt und im Dashboard unter „Im Fokus“.

## Pipeline

Jedes Angebot hat einen Platz in der Pipeline. Hängt beim Versand oder bei der Annahme noch keine Anfrage am Angebot, legt die Datenbank sie an (`intern.anfrage_zum_angebot`): Stufe „Angebot" oder „Auftrag", Quelle „Bestandskunde", wenn es zum Kunden schon einen Auftrag gibt, sonst „Sonstiges". Ein Entwurf allein erzeugt nichts, sonst stünden verworfene Entwürfe und Kopien im Brett. Nachträge gehören zum laufenden Auftrag und bleiben außen vor.

Der Wert einer Anfrage ist bis zum Angebot eine Schätzung. Mit dem Versand und noch einmal mit der Annahme ersetzt ihn die Netto-Summe des Angebots; eine gewonnene oder verlorene Anfrage ändert der Versand nicht mehr. Die Wahrscheinlichkeit (`anfragen.wahrscheinlichkeit`, 0 bis 100) ist freiwillig. Ohne Eintrag gilt der Richtwert der Stufe aus `src/features/anfragen/chance.ts` (10, 30, 60 Prozent), gewonnen zählt immer 100, verloren 0. Die gewichteten Summen rechnet der Browser, nicht die Datenbank.

## Dashboard

Drei Ansichten: Baustelle für alle, Büro für Büro und Inhaber, Inhaber nur für den Inhaber. Die Kennzahlen kommen aus `dashboard_zeitraum`, `zahlungsmoral` und `dashboard_kennzahlen`. Alle drei laufen mit den Rechten des Aufrufers: Wer Rechnungen oder Kosten nicht lesen darf, bekommt auch über die Funktion keine Zahlen. Welche Ansicht, welcher Zeitraum und welche Kacheln jemand sieht, liegt in `mitarbeiter_einstellungen`. Annahmen der Kennzahlen: Auslastung rechnet Montag bis Freitag mit acht Stunden je Person abzüglich Abwesenheiten, Liquidität kommt aus den offenen Posten, Rohertrag ist Umsatz minus Eingangsrechnungen netto.

## Auswertung

Vier Ansichten auf einer Seite, alle nur für Büro und Inhaber: Aufträge (Nachkalkulation je Auftrag und Betriebskosten, siehe oben), Verlauf, Kunden und Stunden.

- `auswertung_monate` liefert je Monat Umsatz, Auftragseingang, Zahlungseingang, Eingangsrechnungen und Arbeitsminuten, auch für leere Monate. Die Zahlen folgen denselben Regeln wie `dashboard_zeitraum`, damit Dashboard und Auswertung nicht auseinanderlaufen: Umsatz sind festgeschriebene Rechnungen nach Rechnungsdatum, netto, Abschläge in der Schlussrechnung abgezogen. Ein Storno zählt mit seinem eigenen Datum.
- `auswertung_kunden` liefert Umsatz, Rechnungen und neue Aufträge je Kunde im Zeitraum. „Offen" ist immer der Stand von heute, egal aus welchem Zeitraum die Rechnung stammt. Anteile, die 80-Prozent-Grenze und den Hinweis ab 30 Prozent bei einem einzelnen Kunden rechnet `src/features/auswertung/rechnen.ts`.
- `auswertung_stunden` liefert je Mitarbeiter die gebuchten Minuten, den Teil auf Aufträgen, den freigegebenen Teil und die Tage mit Buchung, dazu Urlaubs- und Krankheitstage aus der Plantafel. Ein Tag zählt von Montag bis Freitag, wenn der Eintrag seinen Mittag abdeckt.
- Alle drei Funktionen laufen mit den Rechten des Aufrufers und prüfen zusätzlich die Rolle. Der CSV-Export (`csvText`) stellt Texten, die eine Tabellenkalkulation als Formel lesen würde, ein Hochkomma voran: Kundennamen und Titel sind fremde Eingaben.
- Das Säulendiagramm (`src/components/ui/monats-saeulen.tsx`) zeigt eine Messgröße in einer Farbe, ohne Legende und ohne zweite Achse. Die Werte stehen im Tooltip und in der Tabelle daneben. Dashboard und Auswertung nutzen denselben Baustein.

## Frontend

- `src/features/<modul>/abfragen.ts` hält `queryOptions` und Mutationen eines Moduls. `daten()` aus `src/lib/supabase.ts` wirft Fehler mit verständlichem Text.
- `src/components/formular.tsx` baut Stammdaten-Dialoge aus einer Felderliste. Der Positionseditor (`src/features/belege/positionen-editor.tsx`) speichert jede Zeile beim Verlassen und reiht die Schreibzugriffe ein, damit „Versenden" und „Festschreiben" auf den letzten Stand warten.
- `src/features/belege/beleg-blatt.tsx` ist das Papier für Bildschirm, Druck und Portal. PDF entsteht über den Druckdialog des Browsers.
- Farben stehen in `src/styles.css` und `src/lib/design-farbwerte.ts`, ein Test hält beide gleich.

## Tests

| Datei | prüft |
| --- | --- |
| `tests/db/sicherheit.test.ts` | RLS auf jeder Tabelle, keine Rechte für `anon`, Mandantentrennung, Rollen, Lesemodus, Kontolöschung |
| `tests/db/kette.test.ts` | Angebot, Portal, Auftrag, Abschlag, Schlussrechnung, Zahlung, Mahnung, Storno, Pflichtangaben |
| `tests/db/rechenkern.test.ts` | TypeScript und SQL rechnen gleich |
| `tests/db/aufmass-dateien.test.ts` | Aufmaß für alle Rollen, Mandantentrennung, Upload nur in den eigenen Ordner, Löschregeln, Lesemodus, Aufräumen der Verweise |
| `tests/db/aufmass-zeilen.test.ts` | Leistungen je Raum für alle Rollen, Katalog für Monteure nur ohne Preise, Prüfregeln für Quelle, Menge und Formel, keine fremden Räume oder Leistungen, Zeile überlebt das Löschen der Katalogleistung, Lesemodus |
| `tests/db/baustelle-erweitert.test.ts` | Fahrzeuge, Subunternehmer, Protokolle (Abschluss, Wieder öffnen, Unterschrift nur als PNG), Gewährleistung, Rollen und Mandantentrennung |
| `tests/db/einkauf-kosten.test.ts` | Bestellung und Wareneingang, Lager, Materialbuchung, Eingangsrechnungen, Kostensätze nur für den Inhaber, Nachkalkulation, Auswertung, Zuordnung von Kontoumsätzen |
| `tests/db/kundenseiten.test.ts` | Bewertung, Abschlussbericht und Online-Termine: nur über Funktionen mit Token, einmalige Abgabe, freie Zeiten, Absage, Mandantentrennung |
| `tests/db/zeiten-berichte.test.ts` | Freigabe der Zeiten nach Rolle, Tagesbericht mit Abschluss, Tagesrouten |
| `tests/db/belege-ausbau.test.ts` | Rabatt, Unterpositionen, Alternativen, Teilrechnung, Einbehalt, Skonto, Gutschrift mit Verrechnung, Verlauf |
| `tests/db/stammdaten.test.ts` | Steuerschuldumkehr am Kunden, eigene Felder, Einstellungen je Mitarbeiter, Dashboard-Kennzahlen nach Rolle, Vorschau von Kundenlinks |
| `tests/db/service-ausbau.test.ts` | Wiedervorlagen zu Rechnung und Wartung, Wartungstermin mit Rollen und Mandantentrennung, Verweise beim Löschen, Nachrichten-Vorlagen |
| `tests/db/pipeline-ausbau.test.ts` | Wahrscheinlichkeit je Anfrage, Anfrage entsteht mit Versand oder Annahme, Wert folgt dem Angebot, Nachträge und verlorene Anfragen bleiben unberührt |
| `tests/db/nummernkreise.test.ts` | Nummern über den Jahreswechsel: jedes Jahr zählt weiter, auch im Wechsel; eingestellter Start, Kreis ohne Jahr, Angebote, Mandantentrennung, Rückgabe der Nummer nach einem Fehler |
| `tests/db/projektseite.test.ts` | Projektseite: Freigabe nur durch das Büro, was der Kunde sieht und was nicht (keine Preise, keine Terminnotizen, keine Verweise ins Innere), Protokolle erst nach Abschluss und Freigabe, Unterlagen nur mit gültigem Link, eigener Link neben dem Abschlussbericht, Sperren, Papierkorb, Lesemodus |
| `tests/db/puffer-nachtrag.test.ts` | Nachtragen aus dem Zwischenspeicher: Eintrag und Foto mit Kennung des Geräts, der zweite Versuch legt nichts doppelt an, eine echte Absage gilt nicht als angekommen, kein Schreiben im fremden Namen oder Betrieb, nichts im Lesemodus |
| `tests/db/protokoll-entwurf.test.ts` | Nachtragen eines Protokolls vom Gerät: Schreiben nur auf dem erwarteten Stand, ein veralteter Stand schreibt nichts, der zweite Versuch gilt als erledigt, Abschluss mit Eingaben, inzwischen abgeschlossen, kein Wiederöffnen und keine Freigabe durch den Entwurf, fremder Betrieb, gelöschtes Protokoll, Foto mit Kennung des Geräts, nichts im Lesemodus |
| `tests/db/heute.test.ts` | Tagesdatum nach deutscher Zeit, auch wenn die Anfrage eine andere Zeitzone mitbringt: Vorgaben für Datumsfelder, Stornorechnung, Abschluss eines Auftrags, Mahnung; dazu die Regel selbst für alle Funktionen und Vorgaben |
| `tests/db/auswertung-ausbau.test.ts` | Verlauf je Monat, Umsatz und offene Beträge je Kunde, Stunden, Urlaubs- und Krankheitstage je Mitarbeiter; nur für das Büro, Mandantentrennung, Zeitraumprüfung |
| `tests/db/mail.test.ts` | Postausgang: Vormerken nur fürs Büro und nicht im Lesemodus, Prüfung von Adresse, Betreff und Text, Tagesgrenze auch bei gleichzeitigen Aufrufen, genau ein Versandversuch je Freigabe, höchstens drei, Verlauf nur bei Erfolg, kein Schreiben an den Funktionen vorbei, Mandantentrennung. E-Rechnung als Anhang: nur zur eigenen festgeschriebenen Rechnung und nur mit deren Nummer, kein anderes XML, kein DOCTYPE, Größengrenze, Anhang über die Schnittstelle weder les- noch schreibbar |
| `tests/db/mail-automatik.test.ts` | Mails ohne Anstoß: aus, solange der Betrieb sie nicht einschaltet oder die Installation nicht eingerichtet ist; fester Text ohne Eingaben des Besuchers; Grenzen je Betrieb und je Empfänger; Kennung des Laufs (ungültig, abgelaufen, fremd), genau ein Versuch, höchstens 25 je Lauf, abgelehnt, endgültig gescheitert und gestört, keine Mail hält die anderen auf; nichts geht hinaus, was nicht mehr stimmt (Absage, Löschen in der Plantafel, Verschieben, Ausschalten, Verfall); Erinnerung genau einmal und nur im Fenster; das Büro kann automatische Mails weder abholen noch melden. Meldung ans Büro: fester Text ohne Eingaben des Besuchers an die Adresse des Betriebs, nichts ohne Schalter, mit unbrauchbarer Adresse oder im Lesemodus, nur bei Absage durch den Kunden, ein Anstoß je Buchung, eigene Grenzen je Betrieb und je Adresse getrennt von den Mails an Kunden, entfällt bei geänderter Adresse und beim Ausschalten nur des eigenen Schalters |
| `tests/db/regeln.test.ts` | Regeln und Freigaben: ohne Regel kein Vorschlag, nur fürs Büro, kein Modus „automatisch", Abstand in Tagen nach deutschem Datum, Restbetrag, Ausschluss bei Mahnung, Zahlung oder offener Wiedervorlage, 90-Tage-Grenze, Entscheidung je Stichtag und Zurückholen, neuer Vorschlag nach neuem Versand, Mandantentrennung, Lesemodus |
| `tests/db/portal-erechnung.test.ts` | E-Rechnung im Kundenportal: dieselbe Datei wie im Büro, auch bei Unterpositionen und Storno; laufende Nummern statt Kennungen; kein Angebot, wenn eine Pflichtangabe fehlt |
| `tests/funktionen/mail-senden.test.ts` | Der ganze Weg bis ins lokale Postfach (`pnpm funktionen` muss laufen): Umlaute, lange Zeilen, Zeilen mit Punkt, Absender und Antwortadresse, Umlaut-Domain, kein zweiter Versand, nichts für Monteur, Fremde und Unangemeldete. Die E-Rechnung kommt als Anhang unverändert an |
| `tests/db/mail-grenzen.test.ts` | Tagesgrenzen, wenn die Mails aus dem Postausgang verschwinden: Mails aus dem Büro nach dem Löschen des Kunden, automatische Mails an Kunden je Adresse (auch neu angelegt, anders geschrieben, bei einem anderen Betrieb) und je Betrieb, Meldungen ans Büro; nach 24 Stunden wieder frei; die drei Arten zählen getrennt; das Zählbuch kennt die Adresse nur als Hash, bleibt ohne den Betrieb, zählt keine Mail doppelt, ist über die Schnittstelle nicht erreichbar und wird nach zwei Tagen aufgeräumt |
| `tests/db/termin-erinnerung.test.ts` | Erinnerung an Termine aus der Plantafel: fester Text ohne Titel, Ort und Notiz, Besichtigung und Wartung beim Namen, ganztägige und mehrtägige Termine; Adresse vom Auftrag, vom Termin oder von der Anfrage; nichts ohne Eintrag, ohne taugliche Adresse, außerhalb des Fensters, für Abwesenheiten oder online gebuchte Termine; nur das Büro schaltet ein; nichts ohne Einrichtung, ohne Adresse des Betriebs oder im Lesemodus, unabhängig von den Schaltern der Buchungsseite; Grenzen je Empfänger und je Betrieb gemeinsam mit den Mails zu Online-Terminen, ein Betrieb an seiner Grenze hält die anderen nicht auf; beim Abholen: Eintrag im Verlauf des Kunden, nichts nach Löschen, Verschieben, Ausschalten, geänderter Adresse oder im Lesemodus, eine entfallene Erinnerung sperrt keine neue, nie zwei zugleich |
| `tests/db/wartung-erinnerung.test.ts` | Erinnerung an die fällige Wartung: fester Text ohne Notiz, Link zur Buchungsseite nur mit Terminart für Wartungen, gekürzte Bezeichnung; nur im Abstand der Regel, nur tagsüber, nur im Stand „automatisch"; nichts für ausgenommene, beendete oder überfällige Verträge, ohne taugliche Adresse, wenn der Termin steht, eine Wiedervorlage offen oder der Vorschlag entschieden ist, ohne Einrichtung und im Lesemodus; Tagesgrenzen und 25 je Lauf; vor dem Versand entfällt, was nicht mehr stimmt (Regel, Fälligkeit, Adresse, Vertrag, Termin); ein Versuch je Fälligkeit; unter „Freigaben" liegt nur, wozu keine Mail hinausging, und einen Tag später; „automatisch" nur für diese Regel und nur fürs Büro; von Hand lässt sich die Mail weder anlegen noch abholen |
| `tests/funktionen/mail-automatik.test.ts` | Mails ohne Anstoß bis ins lokale Postfach: Die Bestätigung kommt nach der Buchung von selbst an (Absender, Antwortadresse, Link), die Absage nach dem Absagen, die Erinnerung über den Zeitplan und nur einmal; eine überholte Bestätigung geht nicht mehr hinaus; ohne gültige Kennung tut die Funktion nichts. Die Meldung ans Büro kommt nach Buchung und Absage des Kunden an, mit „Polier" als Absender. Die Erinnerung an einen Termin aus der Plantafel kommt über den Zeitplan an, ohne Titel, Ort und Notiz und nur einmal. Die Erinnerung an die fällige Wartung kommt mit Bezeichnung, Fälligkeit und Link an, ohne die Notiz, und zu einer Fälligkeit nur einmal |
| `supabase/functions/**/*.test.ts` | Aufbau der Nachricht (Kopfzeilen, kodierte Wörter, quoted-printable, Adressen) und das Gespräch mit dem Mailserver gegen einen Server aus dem Drehbuch: Reihenfolge, Anmeldung, STARTTLS, Abbrüche, Fehlertexte, Einordnung eines Fehlers für den nächsten Versuch |
| `src/**/*.test.ts` | Rechenkern, XRechnung, DATEV, GiroCode, Mahntexte, Plantafel, Aufmaß, Formeln und Leistungen je Raum, Blitzangebot, Bestellvorschlag, Nachkalkulation, Kontoauszug, offene Posten, Protokollfelder, Prüf- und Nachweisfristen, Design-Tokens, Skonto und Gutschrift, Routen, freie Termine, Dashboard-Zeiträume und Auslastung, Zwischenspeicher der Stempeluhr, Entwurf eines Protokolls auf dem Gerät, Tag in Deutschland und Überfälligkeit um Mitternacht, eigene Felder, Tabellen lesen und beide Importe, Excel-Dateien lesen (Dateien aus zwei Bibliotheken und selbst gebaute Archive: Aufbau, Zahlenformate, Datum, Sonderzeichen, Grenzen, kaputte Dateien), Nachrichten (Platzhalter, Anrede, Links für Mail und WhatsApp), Zuordnung von Wartungsterminen, Wahrscheinlichkeit und gewichtete Summen der Pipeline, Zeiträume, Anteile je Kunde, Stundenkennzahlen und CSV der Auswertung, Achse des Säulendiagramms, Schritte und Terminangaben der Projektseite, Texte und Begründungen der Regeln |

## Bekannte Schwächen

- Termin und Zuteilungen der Plantafel gehen in getrennten Aufrufen an die Datenbank.
- Feiertage kennt Polier nicht. Urlaubs- und Krankheitstage in der Auswertung und die Auslastung im Dashboard zählen jeden Werktag von Montag bis Freitag.
- Wird eine Rechnung in einem späteren Monat storniert, steht ihr Umsatz im alten Monat und das Storno im neuen. In der Kundenauswertung für den alten Zeitraum zählt sie dann zum Umsatz, aber nicht mehr als Rechnung.
- Ein Jahr, das ein Nummernkreis nie gesehen hat, beginnt bei 1. Wer ältere Belege aus einem anderen Programm weiterführt und rückdatiert, muss auf doppelte Nummern selbst achten.
- Einen Formatierer oder Linter hat das Projekt nicht. Die Schreibweise (einfache Anführungszeichen, keine Semikolons, lange Zeilen) halten die Dateien von Hand.
- Ob eine im Mailprogramm oder in WhatsApp vorbereitete Nachricht wirklich abgeschickt wurde, weiß Polier nicht. Der Verlauf hält das Öffnen des Links fest.
- „Gesendet“ heißt: Der Mailserver hat die Nachricht angenommen. Ob sie zugestellt wurde, erfährt Polier nicht; Rückläufer landen bei der Absenderadresse und werden nicht ausgewertet.
- Den Stand einer Mail meldet die Serverfunktion mit dem Token des Mitarbeiters. Ein Büro-Nutzer könnte den Stand der eigenen Mails also selbst setzen; mehr als die eigene Anzeige verfälscht er damit nicht. Bei automatischen Mails geht das nicht, dort meldet nur der Lauf.
- Von selbst verschickt Polier Mails zu Terminen (zu online gebuchten und, wenn das Büro es am Termin einschaltet, die Erinnerung an Termine aus der Plantafel) und, wenn die Regel so steht, die Erinnerung an die fällige Wartung. Das Testende löst keine Mail aus.
- Die Erinnerung an die Wartung hat je Vertrag und Fälligkeit einen einzigen Versuch. Ändert sich die Adresse des Kunden, während die Mail wartet, oder scheitert der Versand, schreibt Polier nicht noch einmal; die Ankündigung liegt dann unter „Freigaben". Hat ein Kunde mehrere Verträge, die zugleich fällig werden, bekommt er je Vertrag eine Mail. Vorgemerkt wird nur zwischen 8 und 18 Uhr; ein weiterer Versuch nach einem vertröstenden Mailserver kann später hinausgehen. Bucht der Kunde über den Link in der Mail online, hängt der Termin nicht am Vertrag: Das Büro ordnet ihn zu, bis dahin gilt die Wartung als ungeplant.
- Die Erinnerung an einen Termin aus der Plantafel wird je Termin eingeschaltet; eine Voreinstellung je Betrieb oder Terminart gibt es nicht. Wird der Termin verschoben, nachdem die Erinnerung verschickt ist, bekommt der Kunde zur neuen Zeit eine weitere, aber keine Nachricht über das Verschieben selbst. Eine Absage per Mail gibt es für diese Termine nicht.
- Die Tagesgrenzen zählen angelegte Mails, nicht verschickte: Auch eine Mail, die nie hinausgeht (gescheitert, entfallen), verbraucht Platz. Der Hash der Empfängeradresse im Zählbuch hat kein Salz: Wer in die Datenbank schauen kann und eine Adresse kennt, kann zwei Tage lang prüfen, ob an sie eine Mail angelegt wurde.
- Die Meldung ans Büro nennt Terminart und Zeit, nicht den Kunden; dafür muss man sich anmelden. Sie geht an die eine E-Mail-Adresse des Betriebs, nicht an einzelne Mitarbeiter.
- Die E-Mail-Adresse des Betriebs prüft Polier nicht. Trägt ein Betrieb eine fremde Adresse ein und schaltet die Meldungen ein, bekommt sie Mails mit festem Text, höchstens 30 am Tag.
- Die Bestätigung geht an die Adresse, die beim Buchen eingetippt wurde, ohne dass Polier sie vorher prüft. Wer eine fremde Adresse einträgt, löst dort eine Mail mit festem Text aus; die Grenzen je Empfänger und je Betrieb halten das klein, ein Captcha gibt es nicht.
- Erreicht der Anstoß die Serverfunktion nicht, holt der Zeitplan es nach, frühestens nach fünf Minuten. Ob `pg_cron` und `pg_net` im gehosteten Projekt so laufen wie lokal, ist noch nicht geprüft.
- Die Texte der automatischen Mails sind fest. Ein Betrieb kann sie nicht anpassen.
- Nimmt der Mailserver an und lässt sich das danach nicht festhalten, bleibt die Mail „ungeklärt“ stehen. Wer sie dann noch einmal schickt, schickt sie doppelt; der Postausgang weist darauf hin.
- Mails sind reiner Text. Der einzige Anhang ist die XRechnung zur Rechnung; PDF hängt Polier nicht an, Rechnung und Angebot kommen als Link zum Kundenportal.
- Der Versand ist gegen das lokale Mailpit geprüft, also ohne Verschlüsselung und Anmeldung. TLS, STARTTLS und die Anmeldung sind nur gegen einen Server aus dem Drehbuch getestet, noch nicht gegen einen echten Mail-Dienst.
- Die Richtwerte der Wahrscheinlichkeit je Stufe stehen fest im Code. Aus den eigenen Abschlüssen lernt Polier sie noch nicht, einstellen lassen sie sich auch nicht.
- Lehnt der Kunde ein Angebot ab, bleibt die Anfrage in ihrer Stufe stehen. Auf „Verloren" setzt sie das Büro von Hand, weil zu einer Anfrage mehrere Angebote gehören können.
- Preise der Wartungsverträge sind für Monteure über die API lesbar, nur die Oberfläche blendet sie aus.
- `rechnung_aus_auftrag` lässt sich mehrfach aufrufen und erzeugt dann mehrere Entwürfe.
- Dateien im Storage können ohne Verweis zurückbleiben, wenn der Browser zwischen dem Löschen des Datensatzes und dem Löschen der Datei abbricht. Ein Aufräumlauf fehlt.
- Das Blitzangebot legt Angebot, Positionen und die Verknüpfung in drei Aufrufen an, nicht in einer Transaktion.
- Leistungen im Aufmaß lassen sich nicht umsortieren, neue stehen am Ende des Raums. Bei einer stillgelegten Katalogleistung zeigt das Aufmaß den Text vom Tag der Auswahl, das Angebot nimmt den heutigen aus dem Katalog.
- Die Summe des Blitzangebots kann sich zwischen „nach Räumen gegliedert" und „je Leistung zusammengefasst" um wenige Cent unterscheiden, weil jede Position für sich gerundet wird.
- Listen laden bis zu 1.000 Zeilen und filtern im Browser. Für größere Betriebe braucht es serverseitige Suche und Seiten.
- Der Verrechnungssatz am Mitarbeiter (`stundensatz_cents`) ist für Monteure über die API lesbar. Die Kostensätze sind es nicht.
- Der Bestellvorschlag legt Bestellung und Positionen in zwei Aufrufen an und räumt die leere Bestellung auf, wenn der zweite scheitert.
- Der Kontoauszug-Import kennt nur CSV und nur Zahlungseingänge. Ausgänge lassen sich den Eingangsrechnungen nicht zuordnen.
- Bearbeiten zwei Leute dasselbe Protokoll, gewinnt der letzte Schreiber. Der Mangel im Protokoll und der daraus angelegte Mangel am Auftrag werden danach nicht abgeglichen.
- Fotos an einem abgeschlossenen Protokoll sperrt nur die Oberfläche; die Tabelle `dateien` kennt den Protokollstatus nicht.
- Die Projektseite zeigt Protokolle ohne ihre Fotos. Signierte Bildadressen mit der Laufzeit des Links gibt es bisher nur im Abschlussbericht.
- Wer den Link zur Projektseite hat, kommt bei eingeschalteten Unterlagen auch an Angebot und Rechnung. Ein zweiter Faktor oder eine Abfrage der Kundennummer fehlt, wie bei allen Kundenlinks.
- Die Importe schreiben in Blöcken von 100 Zeilen, nicht in einer Transaktion. Bricht ein Block ab, sind die Blöcke davor schon gespeichert; ein neuer Versuch erkennt sie als vorhanden.
- Der Zwischenspeicher für Stempeluhr, Bautagebuch, Fotos und Eingaben in Protokollen liegt im Speicher des Browsers. Wer ohne Netz die Browserdaten löscht oder das Gerät wechselt, verliert die wartenden Einträge. Manche Browser räumen den Speicher einer Seite nach längerer Nichtbenutzung selbst auf; wartende Fotos sollten deshalb nicht tagelang liegen.
- Ohne Netz lässt sich nur schreiben, was schon auf dem Bildschirm ist: Die Seiten der App liegen nicht auf dem Gerät. Wer ohne Netz neu lädt, sieht die Hinweisseite; der Zwischenspeicher bleibt dabei erhalten.
- Ein neues Protokoll lässt sich ohne Netz nicht anlegen, nur ein schon geöffnetes ausfüllen. Die Vorlagen liegen nicht auf dem Gerät.
- Zwei Fenster desselben Browsers teilen sich den Entwurf eines Protokolls, stimmen sich aber nicht ab. Wer dasselbe Protokoll ohne Netz in zwei Fenstern ausfüllt und beide schließt, behält nur die Eingaben des Fensters, das zuletzt geschrieben hat. Verschiedene Geräte sind davon nicht betroffen, dort greift die Prüfung auf den Stand des Servers.
- Kommt eine Änderung beim Server an, die Antwort aber nicht mehr beim Gerät, und tippt man danach weiter, kann Polier die eigene Änderung nicht von einer fremden unterscheiden. Dann fragt die Seite nach, statt zu schreiben; „Eingaben übernehmen“ löst das ohne Verlust.
- Solange das Netz da ist, schreibt die offene Seite eines Protokolls wie bisher ohne Prüfung auf den Stand: Füllen zwei Leute dasselbe Protokoll gleichzeitig aus, gilt je Feldgruppe der letzte Stand.
- Eigene Felder kennt die Datenbank nur als freies Objekt. Dass ein Wert zum Typ des Feldes passt, prüft die Oberfläche, nicht die Tabelle.
- Die XRechnung für Gutschrift, Skonto und Einbehalt ist nur durch eigene Tests gedeckt, nicht durch den amtlichen Validator.
- Die Buchungsseite bremst Massenbuchungen über Zähler in der Datenbank. Einen Schutz gegen automatische Anfragen (Captcha) gibt es nicht.
