"""Erzeugt die Excel-Dateien, an denen `xlsx-lesen.test.ts` den Leser prüft.

Zwei unabhängige Bibliotheken schreiben sie (openpyxl und XlsxWriter), damit der
Leser nicht nur gegen selbst gebautes XML läuft. Die Dateien liegen im Repo;
neu erzeugen mit:  python3 src/lib/testdaten/erzeugen.py
"""
import datetime as dt
import os

import openpyxl
import xlsxwriter

HIER = os.path.dirname(os.path.abspath(__file__))


def kunden():
    wb = openpyxl.Workbook()
    deckblatt = wb.active
    deckblatt.title = "Hilfstabelle"
    deckblatt["A1"] = "Nicht lesen"
    deckblatt.sheet_state = "hidden"

    ws = wb.create_sheet("Kunden")
    ws.append(["Firma", "Anrede", "Vorname", "Nachname", "E-Mail", "Telefon", "Straße", "PLZ", "Ort", "Kunde seit", "Notiz"])
    ws.append(["Bäckerei Müller & Söhne GmbH", "Herr", "Jörg", "Müller", "j.mueller@baeckerei.test", "0351 123456", "Hauptstraße 5", 1067, "Dresden", dt.date(2019, 3, 15), "Zahlt pünktlich\nBitte vorher anrufen"])
    ws.append([None, "Frau", "Ayşe", "Yılmaz", "ayse@yilmaz.test", "+49 221 987654", "Am Dom 1", "50667", "Köln", dt.datetime(2024, 11, 2, 14, 30), 'Sagt "Hallo" <gern>'])
    ws.append([])
    ws.append(["Praxis Dr. Seidel", None, None, "Seidel", None, None, "Lindenallee 12a", 4109, "Leipzig", None, None])
    for zeile in (2, 5):
        ws.cell(row=zeile, column=8).number_format = "00000"
    ws["J2"].number_format = "DD.MM.YYYY"
    ws["J3"].number_format = "DD.MM.YYYY HH:MM"

    notizen = wb.create_sheet("Notizen")
    notizen["A1"] = "Zweites Blatt"
    wb.save(os.path.join(HIER, "kunden-openpyxl.xlsx"))


def katalog():
    wb = xlsxwriter.Workbook(os.path.join(HIER, "katalog-xlsxwriter.xlsx"))
    ws = wb.add_worksheet("Leistungen")
    fett = wb.add_format({"bold": True})
    euro = wb.add_format({"num_format": '#,##0.00 "€"'})
    prozent = wb.add_format({"num_format": "0%"})
    prozent1 = wb.add_format({"num_format": "0.0%"})
    uhr = wb.add_format({"num_format": "hh:mm"})
    ws.write_row(0, 0, ["Artikelnummer", "Bezeichnung", "Einheit", "Preis", "EK", "MwSt", "Minuten", "Aufschlag", "Aktiv", "Dauer"], fett)
    ws.write(1, 0, "M-001")
    ws.write(1, 1, "Wand streichen, zweifach")
    ws.write(1, 2, "m²")
    ws.write(1, 3, 12.5, euro)
    ws.write(1, 4, 4.2, euro)
    ws.write(1, 5, 0.19, prozent)
    ws.write(1, 6, 15)
    ws.write(1, 7, 0.25, prozent1)
    ws.write(1, 8, True)
    ws.write(1, 9, 0.0625, uhr)
    # Zeile 3 bleibt leer.
    ws.write(3, 0, 1002)
    ws.write_rich_string(3, 1, "Tapete ", fett, "entfernen", " und entsorgen")
    ws.write(3, 2, "m²")
    ws.write(3, 3, 1.234)
    ws.write(3, 4, 0.1 + 0.2)
    ws.write(3, 5, 0.07, prozent)
    ws.write_formula(3, 6, "=15*2", None, 30)
    ws.write(3, 7, 0.125, prozent1)
    ws.write(3, 8, False)
    ws.write(4, 0, "M-003")
    ws.write(4, 1, "Anfahrt pauschal")
    ws.write(4, 2, "psch")
    ws.write(4, 3, 1800, euro)
    wb.close()


def datum_1904():
    wb = xlsxwriter.Workbook(os.path.join(HIER, "datum-1904-inline.xlsx"), {"date_1904": True, "constant_memory": True})
    ws = wb.add_worksheet("Termine")
    datum = wb.add_format({"num_format": "dd/mm/yyyy"})
    ws.write(0, 0, "Kunde")
    ws.write(0, 1, "Termin")
    ws.write(1, 0, "Familie Wagner")
    ws.write_datetime(1, 1, dt.date(2026, 12, 17), datum)
    wb.close()


if __name__ == "__main__":
    kunden()
    katalog()
    datum_1904()
