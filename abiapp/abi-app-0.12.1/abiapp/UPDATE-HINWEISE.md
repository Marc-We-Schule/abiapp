# Abi-App – Stand 0.12.0: Löschen und Steckbrief-Porträts

## Neu: Konto und Stufe löschen
Damit löst die App ein, was in der Datenschutzerklärung steht. Bisher hättest du dafür von
Hand in der Datenbank herumschreiben müssen.

- **Konto löschen** unter „Konto". Bestätigt wird mit dem eigenen Passwort, oder – wenn
  keines gesetzt ist – mit dem eigenen Benutzernamen.
  Es verschwinden: Zugang, Steckbrief-Antworten, Porträt, Stimmen sowie alle Beiträge und
  Fotos, die die Person zeigen, samt Bilddateien auf der Platte.
  Es bleibt: was sie selbst über andere geschrieben hat. Diese Beiträge nennen ohnehin
  keinen Verfasser und gehören inhaltlich zur Zeitung.
- **Der einzige Stufen-Admin kann sein Konto nicht löschen.** Sonst wäre die Stufe nicht
  mehr zu verwalten. Erst jemand anderen zum Admin machen.
- **Stufe löschen** unter „Stufe → Verwaltung", nur für Admins und nur, wenn der Name der
  Stufe genau eingetippt wird. Danach ist alles weg, auch der Bilderordner.
  **Vorher unter „Abizeitung → Redaktion" alles herunterladen.**

## Neu: Porträt für den Steckbrief
Jede Person kann unter „Abizeitung → Steckbrief" ein Bild von sich hinterlegen. Es ist für
die ganze Stufe sichtbar, lässt sich jederzeit austauschen oder entfernen und landet im
Export unter `Portraets/<Name>.jpg`.

Porträts zählen bewusst nicht als Foto der Zeitung: Sie erscheinen nicht in der Galerie und
nicht unter „Über mich", weil man sein eigenes Bild nicht melden muss.

## Geändert
- NEU: server/kern/fotodateien.js, test/loeschen.test.js
- GEÄNDERT: konten.js, stufen.js, abizeitung.js, export.js, index.js, web/konto.js,
  web/stufen.js, web/abizeitung.js, app.js, public/js/api.js, seiten/abizeitung.js,
  seiten/verwaltung.js, stil.css, Datenschutz, Nutzungsbedingungen, DEPLOY.md

**DEPLOY.md ist jetzt auf `/webseiten/` umgeschrieben** – das ist der Pfad, unter dem deine
Apps tatsächlich liegen. Außerdem steht `unzip` jetzt bei den Voraussetzungen.

**npm ci: nicht nötig** · **Browser-Neuladen: Strg+F5**

## Zwei Fehler, die beim Bauen aufgefallen sind
- Beim Löschen eines Kontos hätte ich auch die Dateien der Fotos entfernt, die diese Person
  von *anderen* hochgeladen hat. Deren Einträge bleiben aber bestehen – in der Zeitung
  wären kaputte Bilder gelandet.
- Die Funktion zum Löschen von Bilddateien prüfte auf den Typ „foto" und ließ Porträts
  liegen. Bei jedem Austausch hätte sich eine verwaiste Datei angesammelt.

## Tests
`npm test` → 196 Tests, 0 fehlgeschlagen. Drei Gegenproben geprüft und alle erkannt:
Bilddateien bleiben liegen, letzter Admin darf sich löschen, Stufe löschen ohne Bestätigung.

Zusätzlich am laufenden Server durchgespielt: Porträt hochladen und abrufen, drei Bilder
anlegen, Konto löschen mit falschem und richtigem Passwort, Prüfung welche Dateien
verschwinden und welche bleiben, Stufe löschen mit falschem und richtigem Namen.

---

# 0.12.1: Schutz vor dem Löschen im Affekt

Zwei Regeln, die zusammengehören:

- **Die Stufe löscht nur, wer der einzige Stufen-Admin ist.** Gibt es weitere, nennt die App
  sie beim Namen; sie müssen ihre Rolle zuerst selbst abgeben. Am Ende des Abiturs ist das
  ein Schritt mehr, dafür kann niemand im Streit die Arbeit der ganzen Stufe vernichten.
- **Ein Admin kann einen anderen Admin weder entfernen noch sperren.** Ohne diese zweite
  Regel wäre die erste wirkungslos: Man hätte einfach die anderen Admins hinausgeworfen und
  wäre danach der einzige gewesen.

Die Kehrseite, die du kennen solltest: Einen Admin, der Unsinn macht, kann niemand mehr
absetzen. Er muss selbst zurücktreten. Wählt die Admins also mit Bedacht.

Angepasst sind außerdem die Nutzungsbedingungen und die Datenschutzerklärung.


> abi-app@0.12.1 test
> node --no-warnings=ExperimentalWarning werkzeuge/test.js

TAP version 13
# Subtest: Nur die Redaktion legt Fragen und Umfragen an
ok 1 - Nur die Redaktion legt Fragen und Umfragen an
  ---
  duration_ms: 43.839197
  type: 'test'
  ...
# Subtest: Steckbrief: Fragen anlegen, beantworten, ändern und leeren
ok 2 - Steckbrief: Fragen anlegen, beantworten, ändern und leeren
  ---
  duration_ms: 31.054579
  type: 'test'
  ...
# Subtest: Steckbrief: Antwortlängen und fremde Fragen
ok 3 - Steckbrief: Antwortlängen und fremde Fragen
  ---
  duration_ms: 27.321617
  type: 'test'
  ...
# Subtest: Redaktion sieht, wer den Steckbrief noch nicht ausgefüllt hat
ok 4 - Redaktion sieht, wer den Steckbrief noch nicht ausgefüllt hat
  ---
  duration_ms: 26.692189
  type: 'test'
  ...
# Subtest: Kommentar über eine Person: Betroffene sehen ihn, ohne den Autor zu erfahren
ok 5 - Kommentar über eine Person: Betroffene sehen ihn, ohne den Autor zu erfahren
  ---
  duration_ms: 26.525215
  type: 'test'
  ...
# Subtest: Kommentar über sich selbst ist nicht möglich, Zitate von Lehrkräften schon
ok 6 - Kommentar über sich selbst ist nicht möglich, Zitate von Lehrkräften schon
  ---
  duration_ms: 26.374847
  type: 'test'
  ...
# Subtest: Ohne eingestellte Grenze darf man beliebig viele Beiträge schreiben
ok 7 - Ohne eingestellte Grenze darf man beliebig viele Beiträge schreiben
  ---
  duration_ms: 29.215559
  type: 'test'
  ...
# Subtest: Die Redaktion kann eine Grenze pro Person setzen und wieder aufheben
ok 8 - Die Redaktion kann eine Grenze pro Person setzen und wieder aufheben
  ---
  duration_ms: 26.082053
  type: 'test'
  ...
# Subtest: Die Grenze darf nur die Redaktion setzen, und nur sinnvolle Werte
ok 9 - Die Grenze darf nur die Redaktion setzen, und nur sinnvolle Werte
  ---
  duration_ms: 26.2224
  type: 'test'
  ...
# Subtest: Eigene Beiträge ändern und zurückziehen
ok 10 - Eigene Beiträge ändern und zurückziehen
  ---
  duration_ms: 25.024065
  type: 'test'
  ...
# Subtest: Melden: Betroffene melden, die Redaktion entscheidet
ok 11 - Melden: Betroffene melden, die Redaktion entscheidet
  ---
  duration_ms: 24.655474
  type: 'test'
  ...
# Subtest: Melden: Redaktion kann eine Meldung auch ablehnen
ok 12 - Melden: Redaktion kann eine Meldung auch ablehnen
  ---
  duration_ms: 24.761681
  type: 'test'
  ...
# Subtest: Redaktion kann Beiträge auch ohne Meldung entfernen
ok 13 - Redaktion kann Beiträge auch ohne Meldung entfernen
  ---
  duration_ms: 24.445751
  type: 'test'
  ...
# Subtest: Phasen steuern, was noch geht
ok 14 - Phasen steuern, was noch geht
  ---
  duration_ms: 28.32076
  type: 'test'
  ...
# Subtest: Umfrage über Personen: eine Stimme pro Person, Ergebnis erst am Ende
ok 15 - Umfrage über Personen: eine Stimme pro Person, Ergebnis erst am Ende
  ---
  duration_ms: 26.532571
  type: 'test'
  ...
# Subtest: Umfrage mit festen Antwortmöglichkeiten
ok 16 - Umfrage mit festen Antwortmöglichkeiten
  ---
  duration_ms: 25.334037
  type: 'test'
  ...
# Subtest: Falsche Stimmen werden abgelehnt
ok 17 - Falsche Stimmen werden abgelehnt
  ---
  duration_ms: 26.063278
  type: 'test'
  ...
# Subtest: Umfrage löschen und wieder öffnen
ok 18 - Umfrage löschen und wieder öffnen
  ---
  duration_ms: 24.277399
  type: 'test'
  ...
# Subtest: Übersicht zeigt jedem das Passende
ok 19 - Übersicht zeigt jedem das Passende
  ---
  duration_ms: 25.18267
  type: 'test'
  ...
# Subtest: Abizeitung ist zwischen Stufen getrennt
ok 20 - Abizeitung ist zwischen Stufen getrennt
  ---
  duration_ms: 34.215665
  type: 'test'
  ...
# Subtest: Das Protokoll der Abizeitung dürfen nur Redaktion und Admin lesen
ok 21 - Das Protokoll der Abizeitung dürfen nur Redaktion und Admin lesen
  ---
  duration_ms: 24.803468
  type: 'test'
  ...
# Subtest: Gesperrte Mitglieder sind aus der Abizeitung draußen
ok 22 - Gesperrte Mitglieder sind aus der Abizeitung draußen
  ---
  duration_ms: 33.03244
  type: 'test'
  ...
# Subtest: Nur die Redaktion legt Lehrkräfte an
ok 23 - Nur die Redaktion legt Lehrkräfte an
  ---
  duration_ms: 24.978563
  type: 'test'
  ...
# Subtest: Lehrkräfte ändern und löschen, Zitate behalten den Namen
ok 24 - Lehrkräfte ändern und löschen, Zitate behalten den Namen
  ---
  duration_ms: 28.556627
  type: 'test'
  ...
# Subtest: Zitate und Fotos gehen an Lehrkräfte, Kommentare nicht
ok 25 - Zitate und Fotos gehen an Lehrkräfte, Kommentare nicht
  ---
  duration_ms: 34.105552
  type: 'test'
  ...
# Subtest: Die Grenze pro Person gilt auch je Lehrkraft getrennt
ok 26 - Die Grenze pro Person gilt auch je Lehrkraft getrennt
  ---
  duration_ms: 23.982053
  type: 'test'
  ...
# Subtest: Ranking über Lehrkräfte
ok 27 - Ranking über Lehrkräfte
  ---
  duration_ms: 24.61387
  type: 'test'
  ...
# Subtest: ZIP-Prüfsumme stimmt mit der von zlib überein
ok 28 - ZIP-Prüfsumme stimmt mit der von zlib überein
  ---
  duration_ms: 3.742195
  type: 'test'
  ...
# Subtest: Dateinamen im Archiv sind gefahrlos
ok 29 - Dateinamen im Archiv sind gefahrlos
  ---
  duration_ms: 0.389596
  type: 'test'
  ...
# Subtest: Erzeugte Archive lassen sich mit dem System-Werkzeug entpacken
ok 30 - Erzeugte Archive lassen sich mit dem System-Werkzeug entpacken
  ---
  duration_ms: 6.020992
  type: 'test'
  ...
# Subtest: Steckbriefe als CSV: eine Zeile je Person, eine Spalte je Frage
ok 31 - Steckbriefe als CSV: eine Zeile je Person, eine Spalte je Frage
  ---
  duration_ms: 35.665781
  type: 'test'
  ...
# Subtest: Kommentare und Zitate als CSV, ohne Verfasser
ok 32 - Kommentare und Zitate als CSV, ohne Verfasser
  ---
  duration_ms: 19.465504
  type: 'test'
  ...
# Subtest: Umfragen als CSV mit Ergebnis
ok 33 - Umfragen als CSV mit Ergebnis
  ---
  duration_ms: 19.772761
  type: 'test'
  ...
# Subtest: Druckbare HTML-Fassung, nach Person sortiert
ok 34 - Druckbare HTML-Fassung, nach Person sortiert
  ---
  duration_ms: 35.48087
  type: 'test'
  ...
# Subtest: HTML-Ausgabe kann kein Markup einschleusen
ok 35 - HTML-Ausgabe kann kein Markup einschleusen
  ---
  duration_ms: 18.734816
  type: 'test'
  ...
# Subtest: Fotoarchiv enthält alle Bilder, nach Person geordnet, plus Übersicht
ok 36 - Fotoarchiv enthält alle Bilder, nach Person geordnet, plus Übersicht
  ---
  duration_ms: 26.398998
  type: 'test'
  ...
# Subtest: Die Kasse als CSV mit deutschen Beträgen und Ständen
ok 37 - Die Kasse als CSV mit deutschen Beträgen und Ständen
  ---
  duration_ms: 18.906626
  type: 'test'
  ...
# Subtest: Exportieren darf nur, wer es auch sehen darf
ok 38 - Exportieren darf nur, wer es auch sehen darf
  ---
  duration_ms: 32.808538
  type: 'test'
  ...
# Subtest: Entfernte Beiträge sind im Export nicht enthalten
ok 39 - Entfernte Beiträge sind im Export nicht enthalten
  ---
  duration_ms: 18.517672
  type: 'test'
  ...
# Subtest: Porträts landen im Archiv in einem eigenen Ordner
ok 40 - Porträts landen im Archiv in einem eigenen Ordner
  ---
  duration_ms: 26.136615
  type: 'test'
  ...
# Subtest: Anfangsbestände und Zielbetrag
ok 41 - Anfangsbestände und Zielbetrag
  ---
  duration_ms: 40.109388
  type: 'test'
  ...
# Subtest: Einnahmen und Ausgaben verändern den richtigen Topf
ok 42 - Einnahmen und Ausgaben verändern den richtigen Topf
  ---
  duration_ms: 29.905531
  type: 'test'
  ...
# Subtest: Umbuchung verschiebt Geld, ohne den Gesamtstand zu ändern
ok 43 - Umbuchung verschiebt Geld, ohne den Gesamtstand zu ändern
  ---
  duration_ms: 28.704602
  type: 'test'
  ...
# Subtest: Nur Bearbeiter und Admins dürfen buchen, alle dürfen sehen
ok 44 - Nur Bearbeiter und Admins dürfen buchen, alle dürfen sehen
  ---
  duration_ms: 27.145049
  type: 'test'
  ...
# Subtest: Wer die Stufe verlässt oder gesperrt wird, sieht nichts mehr
ok 45 - Wer die Stufe verlässt oder gesperrt wird, sieht nichts mehr
  ---
  duration_ms: 25.225492
  type: 'test'
  ...
# Subtest: Ungültige Eingaben werden abgelehnt
ok 46 - Ungültige Eingaben werden abgelehnt
  ---
  duration_ms: 27.386836
  type: 'test'
  ...
# Subtest: Beträge werden als Cent gespeichert, ohne Rundungsfehler
ok 47 - Beträge werden als Cent gespeichert, ohne Rundungsfehler
  ---
  duration_ms: 25.989686
  type: 'test'
  ...
# Subtest: Bearbeiten ändert nur die angegebenen Felder und wird protokolliert
ok 48 - Bearbeiten ändert nur die angegebenen Felder und wird protokolliert
  ---
  duration_ms: 30.884391
  type: 'test'
  ...
# Subtest: Löschen ist nur eine Markierung; die Buchung bleibt nachvollziehbar
ok 49 - Löschen ist nur eine Markierung; die Buchung bleibt nachvollziehbar
  ---
  duration_ms: 27.756632
  type: 'test'
  ...
# Subtest: Buchungen einer fremden Stufe sind nicht erreichbar
ok 50 - Buchungen einer fremden Stufe sind nicht erreichbar
  ---
  duration_ms: 37.325121
  type: 'test'
  ...
# Subtest: Filter und Suche
ok 51 - Filter und Suche
  ---
  duration_ms: 26.201757
  type: 'test'
  ...
# Subtest: Kategorien mit Saldo
ok 52 - Kategorien mit Saldo
  ---
  duration_ms: 24.201051
  type: 'test'
  ...
# Subtest: Verlauf: ein Punkt je Buchungstag plus Startpunkt
ok 53 - Verlauf: ein Punkt je Buchungstag plus Startpunkt
  ---
  duration_ms: 25.620702
  type: 'test'
  ...
# Subtest: Nachträglich eingetragene Buchung landet im Verlauf am richtigen Tag
ok 54 - Nachträglich eingetragene Buchung landet im Verlauf am richtigen Tag
  ---
  duration_ms: 25.444237
  type: 'test'
  ...
# Subtest: Prozentanzeige: ohne Ziel null, bei Minusstand 0, über 100 % möglich
ok 55 - Prozentanzeige: ohne Ziel null, bei Minusstand 0, über 100 % möglich
  ---
  duration_ms: 27.916312
  type: 'test'
  ...
# Subtest: Einstellungen ändern einzelne Werte und protokollieren nur echte Änderungen
ok 56 - Einstellungen ändern einzelne Werte und protokollieren nur echte Änderungen
  ---
  duration_ms: 28.894786
  type: 'test'
  ...
# Subtest: Finanzprotokoll darf jedes Mitglied lesen, das Stufenprotokoll nur Admins
ok 57 - Finanzprotokoll darf jedes Mitglied lesen, das Stufenprotokoll nur Admins
  ---
  duration_ms: 23.998422
  type: 'test'
  ...
# Subtest: Bilderkennung prüft den Inhalt, nicht die Endung
ok 58 - Bilderkennung prüft den Inhalt, nicht die Endung
  ---
  duration_ms: 1.267473
  type: 'test'
  ...
# Subtest: Foto hochladen, abrufen und in der Galerie sehen
ok 59 - Foto hochladen, abrufen und in der Galerie sehen
  ---
  duration_ms: 32.747578
  type: 'test'
  ...
# Subtest: Ein Gruppenfoto braucht keine Zuordnung, Bildunterschrift ist freiwillig
ok 60 - Ein Gruppenfoto braucht keine Zuordnung, Bildunterschrift ist freiwillig
  ---
  duration_ms: 31.454319
  type: 'test'
  ...
# Subtest: Nur echte Bilder in vernünftiger Größe werden angenommen
ok 61 - Nur echte Bilder in vernünftiger Größe werden angenommen
  ---
  duration_ms: 24.015786
  type: 'test'
  ...
# Subtest: Fotos sehen nur Mitglieder der eigenen Stufe
ok 62 - Fotos sehen nur Mitglieder der eigenen Stufe
  ---
  duration_ms: 30.133587
  type: 'test'
  ...
# Subtest: Ein gemeldetes Foto wird beim Entfernen auch von der Platte gelöscht
ok 63 - Ein gemeldetes Foto wird beim Entfernen auch von der Platte gelöscht
  ---
  duration_ms: 20.341894
  type: 'test'
  ...
# Subtest: Behaltene Fotos bleiben erhalten, zurückgezogene verschwinden
ok 64 - Behaltene Fotos bleiben erhalten, zurückgezogene verschwinden
  ---
  duration_ms: 17.101127
  type: 'test'
  ...
# Subtest: In der Prüfphase kommen keine neuen Fotos mehr dazu
ok 65 - In der Prüfphase kommen keine neuen Fotos mehr dazu
  ---
  duration_ms: 20.377799
  type: 'test'
  ...
# Subtest: Ohne eingerichteten Speicherort gibt es eine klare Meldung
ok 66 - Ohne eingerichteten Speicherort gibt es eine klare Meldung
  ---
  duration_ms: 15.363175
  type: 'test'
  ...
# Subtest: Eine fehlende Bilddatei führt nicht zum Absturz
ok 67 - Eine fehlende Bilddatei führt nicht zum Absturz
  ---
  duration_ms: 16.593625
  type: 'test'
  ...
# Subtest: Fotos werden über die Foto-Funktion hochgeladen, nicht über Beiträge
ok 68 - Fotos werden über die Foto-Funktion hochgeladen, nicht über Beiträge
  ---
  duration_ms: 15.540603
  type: 'test'
  ...
# Subtest: Porträt für den Steckbrief: eines pro Person, ersetzbar
ok 69 - Porträt für den Steckbrief: eines pro Person, ersetzbar
  ---
  duration_ms: 16.25765
  type: 'test'
  ...
# Subtest: Porträts folgen denselben Regeln wie Fotos
ok 70 - Porträts folgen denselben Regeln wie Fotos
  ---
  duration_ms: 25.604933
  type: 'test'
  ...
# Subtest: Registrieren ohne und mit Passwort
ok 71 - Registrieren ohne und mit Passwort
  ---
  duration_ms: 24.533845
  type: 'test'
  ...
# Subtest: Benutzernamen sind unabhängig von Groß-/Kleinschreibung eindeutig (auch Umlaute)
ok 72 - Benutzernamen sind unabhängig von Groß-/Kleinschreibung eindeutig (auch Umlaute)
  ---
  duration_ms: 4.356118
  type: 'test'
  ...
# Subtest: Ungültige Benutzernamen und Passwörter werden abgelehnt
ok 73 - Ungültige Benutzernamen und Passwörter werden abgelehnt
  ---
  duration_ms: 3.669516
  type: 'test'
  ...
# Subtest: Anmelden auf neuem Gerät
ok 74 - Anmelden auf neuem Gerät
  ---
  duration_ms: 63.398464
  type: 'test'
  ...
# Subtest: Konto ohne Passwort kann sich nirgends anmelden
ok 75 - Konto ohne Passwort kann sich nirgends anmelden
  ---
  duration_ms: 15.670561
  type: 'test'
  ...
# Subtest: Sitzung prüfen, abmelden und Ablauf nach 180 Tagen Inaktivität
ok 76 - Sitzung prüfen, abmelden und Ablauf nach 180 Tagen Inaktivität
  ---
  duration_ms: 4.576732
  type: 'test'
  ...
# Subtest: Passwort nachträglich setzen und ändern
ok 77 - Passwort nachträglich setzen und ändern
  ---
  duration_ms: 74.090963
  type: 'test'
  ...
# Subtest: Aufräumen löscht nur abgelaufene Sitzungen
ok 78 - Aufräumen löscht nur abgelaufene Sitzungen
  ---
  duration_ms: 5.055508
  type: 'test'
  ...
# Subtest: Nicht-Text-Eingaben (z. B. Objekte aus JSON) werden sauber abgelehnt
ok 79 - Nicht-Text-Eingaben (z. B. Objekte aus JSON) werden sauber abgelehnt
  ---
  duration_ms: 18.714409
  type: 'test'
  ...
# Subtest: Passwörter werden mit der aktuellen Stärke gespeichert
ok 80 - Passwörter werden mit der aktuellen Stärke gespeichert
  ---
  duration_ms: 26.112088
  type: 'test'
  ...
# Subtest: Alte, schwächere Hashes funktionieren weiter und werden beim Anmelden erneuert
ok 81 - Alte, schwächere Hashes funktionieren weiter und werden beim Anmelden erneuert
  ---
  duration_ms: 59.354953
  type: 'test'
  ...
# Subtest: Ein falsches Passwort erneuert einen alten Hash nicht
ok 82 - Ein falsches Passwort erneuert einen alten Hash nicht
  ---
  duration_ms: 25.588359
  type: 'test'
  ...
# Subtest: Kaputte oder manipulierte Hashes führen nicht zum Absturz
ok 83 - Kaputte oder manipulierte Hashes führen nicht zum Absturz
  ---
  duration_ms: 14.630061
  type: 'test'
  ...
# Subtest: Konto löschen entfernt die Person und was über sie geschrieben wurde
ok 84 - Konto löschen entfernt die Person und was über sie geschrieben wurde
  ---
  duration_ms: 81.699483
  type: 'test'
  ...
# Subtest: Löschen braucht eine Bestätigung
ok 85 - Löschen braucht eine Bestätigung
  ---
  duration_ms: 37.86484
  type: 'test'
  ...
# Subtest: Der einzige Admin einer Stufe kann sein Konto nicht löschen
ok 86 - Der einzige Admin einer Stufe kann sein Konto nicht löschen
  ---
  duration_ms: 47.538724
  type: 'test'
  ...
# Subtest: Stufe löschen entfernt alles, auch die Bilddateien
ok 87 - Stufe löschen entfernt alles, auch die Bilddateien
  ---
  duration_ms: 35.92667
  type: 'test'
  ...
# Subtest: In der Datenbank bleibt nach dem Löschen nichts zurück
ok 88 - In der Datenbank bleibt nach dem Löschen nichts zurück
  ---
  duration_ms: 26.024944
  type: 'test'
  ...
# Subtest: Ohne eingerichteten Bilderordner funktioniert das Löschen trotzdem
ok 89 - Ohne eingerichteten Bilderordner funktioniert das Löschen trotzdem
  ---
  duration_ms: 15.349065
  type: 'test'
  ...
# Subtest: Die Stufe löscht nur, wer der einzige Admin ist
ok 90 - Die Stufe löscht nur, wer der einzige Admin ist
  ---
  duration_ms: 31.724208
  type: 'test'
  ...
# Subtest: Ein Admin kann einen anderen weder entfernen noch sperren
ok 91 - Ein Admin kann einen anderen weder entfernen noch sperren
  ---
  duration_ms: 29.05398
  type: 'test'
  ...
# Subtest: Beträge und Datum werden deutsch formatiert
ok 92 - Beträge und Datum werden deutsch formatiert
  ---
  duration_ms: 102.379317
  type: 'test'
  ...
# Subtest: Texte werden nie als HTML eingefügt
ok 93 - Texte werden nie als HTML eingefügt
  ---
  duration_ms: 18.006732
  type: 'test'
  ...
# Subtest: Übersicht zeigt Stände, Ziel und letzte Buchungen
ok 94 - Übersicht zeigt Stände, Ziel und letzte Buchungen
  ---
  duration_ms: 27.296738
  type: 'test'
  ...
# Subtest: Übersicht ohne Buchungen und ohne Ziel
ok 95 - Übersicht ohne Buchungen und ohne Ziel
  ---
  duration_ms: 11.444711
  type: 'test'
  ...
# Subtest: Umbuchung wird als Verschiebung dargestellt, nicht als Einnahme
ok 96 - Umbuchung wird als Verschiebung dargestellt, nicht als Einnahme
  ---
  duration_ms: 21.956697
  type: 'test'
  ...
# Subtest: Buchungsformular schickt die eingegebenen Werte an den Server
ok 97 - Buchungsformular schickt die eingegebenen Werte an den Server
  ---
  duration_ms: 44.742802
  type: 'test'
  ...
# Subtest: Fehler vom Server erscheinen im Formular statt die Seite zu zerstören
ok 98 - Fehler vom Server erscheinen im Formular statt die Seite zu zerstören
  ---
  duration_ms: 44.345375
  type: 'test'
  ...
# Subtest: Zuschauer sehen kein Formular und keine Knöpfe zum Ändern
ok 99 - Zuschauer sehen kein Formular und keine Knöpfe zum Ändern
  ---
  duration_ms: 67.261635
  type: 'test'
  ...
# Subtest: Gelöschte Buchungen werden durchgestrichen angezeigt
ok 100 - Gelöschte Buchungen werden durchgestrichen angezeigt
  ---
  duration_ms: 19.095218
  type: 'test'
  ...
# Subtest: Verwaltung: Admins vergeben keine Bereichsrollen mehr
ok 101 - Verwaltung: Admins vergeben keine Bereichsrollen mehr
  ---
  duration_ms: 37.672947
  type: 'test'
  ...
# Subtest: Verwaltung: Nicht-Admins sehen nur den Austritt
ok 102 - Verwaltung: Nicht-Admins sehen nur den Austritt
  ---
  duration_ms: 12.324056
  type: 'test'
  ...
# Subtest: Startseite: Beitreten mit Code schickt die Eingaben
ok 103 - Startseite: Beitreten mit Code schickt die Eingaben
  ---
  duration_ms: 25.317802
  type: 'test'
  ...
# Subtest: Startseite: Umschalten zwischen Beitreten, Anmelden und Registrieren
ok 104 - Startseite: Umschalten zwischen Beitreten, Anmelden und Registrieren
  ---
  duration_ms: 12.294424
  type: 'test'
  ...
# Subtest: Konto ohne Passwort: Hinweis und kein Feld für das alte Passwort
ok 105 - Konto ohne Passwort: Hinweis und kein Feld für das alte Passwort
  ---
  duration_ms: 20.874457
  type: 'test'
  ...
# Subtest: Protokollseite erklärt Änderungen in Worten
ok 106 - Protokollseite erklärt Änderungen in Worten
  ---
  duration_ms: 12.529008
  type: 'test'
  ...
# Subtest: Serverfehler beim Laden zeigt eine Meldung statt einer leeren Seite
ok 107 - Serverfehler beim Laden zeigt eine Meldung statt einer leeren Seite
  ---
  duration_ms: 5.487634
  type: 'test'
  ...
# Subtest: Abizeitung-Übersicht zeigt den eigenen Stand und führt weiter
ok 108 - Abizeitung-Übersicht zeigt den eigenen Stand und führt weiter
  ---
  duration_ms: 11.236204
  type: 'test'
  ...
# Subtest: Abizeitung-Übersicht weist die Redaktion auf offene Meldungen hin
ok 109 - Abizeitung-Übersicht weist die Redaktion auf offene Meldungen hin
  ---
  duration_ms: 7.160116
  type: 'test'
  ...
# Subtest: Steckbrief speichert eine Antwort beim Verlassen des Feldes
ok 110 - Steckbrief speichert eine Antwort beim Verlassen des Feldes
  ---
  duration_ms: 60.715169
  type: 'test'
  ...
# Subtest: Steckbrief ist in der Prüfphase gesperrt
ok 111 - Steckbrief ist in der Prüfphase gesperrt
  ---
  duration_ms: 11.117027
  type: 'test'
  ...
# Subtest: Schreiben: Kommentar über eine Person abschicken
ok 112 - Schreiben: Kommentar über eine Person abschicken
  ---
  duration_ms: 23.899306
  type: 'test'
  ...
# Subtest: Schreiben: Namen außerhalb der Stufe gibt es nur bei Zitaten
ok 113 - Schreiben: Namen außerhalb der Stufe gibt es nur bei Zitaten
  ---
  duration_ms: 21.999124
  type: 'test'
  ...
# Subtest: Schreiben: kein widersprüchlicher Zustand mit Lehrername und Kommentar
ok 114 - Schreiben: kein widersprüchlicher Zustand mit Lehrername und Kommentar
  ---
  duration_ms: 41.653213
  type: 'test'
  ...
# Subtest: Über mich: melden, und gemeldete Beiträge nicht doppelt
ok 115 - Über mich: melden, und gemeldete Beiträge nicht doppelt
  ---
  duration_ms: 19.762506
  type: 'test'
  ...
# Subtest: Umfragen: abstimmen, kein Zwischenstand, Ergebnis nach dem Schließen
ok 116 - Umfragen: abstimmen, kein Zwischenstand, Ergebnis nach dem Schließen
  ---
  duration_ms: 21.452562
  type: 'test'
  ...
# Subtest: Umfragen: die Redaktion kann anlegen, schließen und löschen
ok 117 - Umfragen: die Redaktion kann anlegen, schließen und löschen
  ---
  duration_ms: 10.11426
  type: 'test'
  ...
# Subtest: Redaktionsseite: Meldung mit Autor, Phase und Fragen
ok 118 - Redaktionsseite: Meldung mit Autor, Phase und Fragen
  ---
  duration_ms: 42.490692
  type: 'test'
  ...
# Subtest: Redaktionsseite bleibt für alle anderen zu
ok 119 - Redaktionsseite bleibt für alle anderen zu
  ---
  duration_ms: 10.508041
  type: 'test'
  ...
# Subtest: Fotoseite: Galerie und Upload-Formular
ok 120 - Fotoseite: Galerie und Upload-Formular
  ---
  duration_ms: 22.811682
  type: 'test'
  ...
# Subtest: Fotoseite: zu große und falsche Dateien werden vor dem Senden abgefangen
ok 121 - Fotoseite: zu große und falsche Dateien werden vor dem Senden abgefangen
  ---
  duration_ms: 46.771994
  type: 'test'
  ...
# Subtest: Über mich zeigt Fotos als Bild, nicht als Text
ok 122 - Über mich zeigt Fotos als Bild, nicht als Text
  ---
  duration_ms: 12.027669
  type: 'test'
  ...
# Subtest: Schreiben: Lehrkräfte stehen nur bei Zitaten zur Auswahl
ok 123 - Schreiben: Lehrkräfte stehen nur bei Zitaten zur Auswahl
  ---
  duration_ms: 20.740106
  type: 'test'
  ...
# Subtest: Ranking über Lehrkräfte: Auswahl und Stimme
ok 124 - Ranking über Lehrkräfte: Auswahl und Stimme
  ---
  duration_ms: 18.545908
  type: 'test'
  ...
# Subtest: Redaktionsseite: Lehrkräfte anlegen und löschen
ok 125 - Redaktionsseite: Lehrkräfte anlegen und löschen
  ---
  duration_ms: 48.767643
  type: 'test'
  ...
# Subtest: Redaktionsseite bietet alle Download-Formate an
ok 126 - Redaktionsseite bietet alle Download-Formate an
  ---
  duration_ms: 12.678034
  type: 'test'
  ...
# Subtest: Die Kasse lässt sich als CSV herunterladen
ok 127 - Die Kasse lässt sich als CSV herunterladen
  ---
  duration_ms: 10.375061
  type: 'test'
  ...
# Subtest: Steckbrief: Porträt hochladen und ersetzen
ok 128 - Steckbrief: Porträt hochladen und ersetzen
  ---
  duration_ms: 24.876035
  type: 'test'
  ...
# Subtest: Steckbrief ohne Porträt zeigt den Hinweis
ok 129 - Steckbrief ohne Porträt zeigt den Hinweis
  ---
  duration_ms: 11.081371
  type: 'test'
  ...
# Subtest: Konto löschen fragt nach einer Bestätigung
ok 130 - Konto löschen fragt nach einer Bestätigung
  ---
  duration_ms: 36.431665
  type: 'test'
  ...
# Subtest: Stufe löschen verlangt den genauen Namen
ok 131 - Stufe löschen verlangt den genauen Namen
  ---
  duration_ms: 53.307566
  type: 'test'
  ...
# Subtest: Mit einem zweiten Admin lässt sich die Stufe nicht löschen
ok 132 - Mit einem zweiten Admin lässt sich die Stufe nicht löschen
  ---
  duration_ms: 8.835571
  type: 'test'
  ...
# Subtest: Ein falsches Passwort beendet den Server nicht
ok 133 - Ein falsches Passwort beendet den Server nicht
  ---
  duration_ms: 638.700443
  type: 'test'
  ...
# Subtest: Erwartete Fehler landen nicht als Stapelspur in den Logs
ok 134 - Erwartete Fehler landen nicht als Stapelspur in den Logs
  ---
  duration_ms: 601.8488
  type: 'test'
  ...
# Subtest: Viele Fehlversuche hintereinander überleben
ok 135 - Viele Fehlversuche hintereinander überleben
  ---
  duration_ms: 736.105204
  type: 'test'
  ...
# Subtest: fange() gibt Fehler genau einmal weiter
ok 136 - fange() gibt Fehler genau einmal weiter
  ---
  duration_ms: 87.888346
  type: 'test'
  ...
# Subtest: Der Start ergänzt den SQLite-Schalter, wenn dieses Node ihn braucht
ok 137 - Der Start ergänzt den SQLite-Schalter, wenn dieses Node ihn braucht
  ---
  duration_ms: 2548.338442
  type: 'test'
  ...
# Subtest: Der Gründer hält zunächst beide Leitungen, aber nur vorläufig
ok 138 - Der Gründer hält zunächst beide Leitungen, aber nur vorläufig
  ---
  duration_ms: 28.919622
  type: 'test'
  ...
# Subtest: Die vorläufige Leitung endet, sobald jemand die echte annimmt – nur im selben Bereich
ok 139 - Die vorläufige Leitung endet, sobald jemand die echte annimmt – nur im selben Bereich
  ---
  duration_ms: 34.101204
  type: 'test'
  ...
# Subtest: Eine echte Leitung behält ihre Rolle, wenn sie eine zweite ernennt
ok 140 - Eine echte Leitung behält ihre Rolle, wenn sie eine zweite ernennt
  ---
  duration_ms: 28.91068
  type: 'test'
  ...
# Subtest: Stufen-Admins haben in den Bereichen nichts zu sagen
ok 141 - Stufen-Admins haben in den Bereichen nichts zu sagen
  ---
  duration_ms: 25.445394
  type: 'test'
  ...
# Subtest: Keine Leitung regiert in den anderen Bereich hinein
ok 142 - Keine Leitung regiert in den anderen Bereich hinein
  ---
  duration_ms: 28.078226
  type: 'test'
  ...
# Subtest: Eine Person hält nur eine Leitung: Wechseln heißt abgeben
ok 143 - Eine Person hält nur eine Leitung: Wechseln heißt abgeben
  ---
  duration_ms: 25.899617
  type: 'test'
  ...
# Subtest: Wer Admin wird, gibt die Admin-Rolle ab, wenn er eine Leitung annimmt
ok 144 - Wer Admin wird, gibt die Admin-Rolle ab, wenn er eine Leitung annimmt
  ---
  duration_ms: 25.21663
  type: 'test'
  ...
# Subtest: Vorschläge: annehmen, ablehnen, zurückziehen, ersetzen
ok 145 - Vorschläge: annehmen, ablehnen, zurückziehen, ersetzen
  ---
  duration_ms: 27.909947
  type: 'test'
  ...
# Subtest: Fremde Vorschläge lassen sich nicht annehmen
ok 146 - Fremde Vorschläge lassen sich nicht annehmen
  ---
  duration_ms: 29.359834
  type: 'test'
  ...
# Subtest: Vorschläge verfallen nach 14 Tagen
ok 147 - Vorschläge verfallen nach 14 Tagen
  ---
  duration_ms: 24.836919
  type: 'test'
  ...
# Subtest: Sich selbst vorschlagen geht nicht, Herabsetzen schon
ok 148 - Sich selbst vorschlagen geht nicht, Herabsetzen schon
  ---
  duration_ms: 24.845283
  type: 'test'
  ...
# Subtest: Eine Leitung kann eine gleichrangige nicht absetzen
ok 149 - Eine Leitung kann eine gleichrangige nicht absetzen
  ---
  duration_ms: 23.969871
  type: 'test'
  ...
# Subtest: Notausgang: nur bei führungslosem Bereich, und dann direkt
ok 150 - Notausgang: nur bei führungslosem Bereich, und dann direkt
  ---
  duration_ms: 24.015805
  type: 'test'
  ...
# Subtest: Ernennt ein Admin sich selbst zur Notleitung, verliert er die Admin-Rolle
ok 151 - Ernennt ein Admin sich selbst zur Notleitung, verliert er die Admin-Rolle
  ---
  duration_ms: 27.151332
  type: 'test'
  ...
# Subtest: Sperren und Entfernen nehmen alle Rollen mit und beenden Vorschläge
ok 152 - Sperren und Entfernen nehmen alle Rollen mit und beenden Vorschläge
  ---
  duration_ms: 27.035309
  type: 'test'
  ...
# Subtest: Für Leitungen gibt es keine Reset-Codes
ok 153 - Für Leitungen gibt es keine Reset-Codes
  ---
  duration_ms: 46.877014
  type: 'test'
  ...
# Subtest: Die Mitgliederliste sehen Admins und Leitungen, sonst niemand
ok 154 - Die Mitgliederliste sehen Admins und Leitungen, sonst niemand
  ---
  duration_ms: 25.295749
  type: 'test'
  ...
# Subtest: Bestehende Stufen werden beim Update umgestellt
ok 155 - Bestehende Stufen werden beim Update umgestellt
  ---
  duration_ms: 26.125218
  type: 'test'
  ...
# Subtest: Ohne Anmeldung: /api/ich liefert null, geschützte Routen 401
ok 156 - Ohne Anmeldung: /api/ich liefert null, geschützte Routen 401
  ---
  duration_ms: 86.460767
  type: 'test'
  ...
# Subtest: Kompletter Ablauf: Stufe anlegen, beitreten, Bearbeiter ernennen, sperren
ok 157 - Kompletter Ablauf: Stufe anlegen, beitreten, Bearbeiter ernennen, sperren
  ---
  duration_ms: 158.623818
  type: 'test'
  ...
# Subtest: Anmelden auf zweitem Gerät und Abmelden
ok 158 - Anmelden auf zweitem Gerät und Abmelden
  ---
  duration_ms: 53.029341
  type: 'test'
  ...
# Subtest: Ungültiges oder abgelaufenes Cookie wird gelöscht
ok 159 - Ungültiges oder abgelaufenes Cookie wird gelöscht
  ---
  duration_ms: 9.972133
  type: 'test'
  ...
# Subtest: Passwort-Reset über die API
ok 160 - Passwort-Reset über die API
  ---
  duration_ms: 69.993918
  type: 'test'
  ...
# Subtest: Schutz: nur JSON, keine fremde Herkunft, kaputtes JSON, unbekannte Route
ok 161 - Schutz: nur JSON, keine fremde Herkunft, kaputtes JSON, unbekannte Route
  ---
  duration_ms: 27.058922
  type: 'test'
  ...
# Subtest: Ungültige IDs und Objekte statt Text führen zu 400, nicht zu Serverfehlern
ok 162 - Ungültige IDs und Objekte statt Text führen zu 400, nicht zu Serverfehlern
  ---
  duration_ms: 37.839493
  type: 'test'
  ...
# Subtest: Sicherheits-Header und Platzhalterseite
ok 163 - Sicherheits-Header und Platzhalterseite
  ---
  duration_ms: 16.481825
  type: 'test'
  ...
# Subtest: Rate-Limit: 10 falsche Passwörter sperren den Namen, nicht andere Namen
ok 164 - Rate-Limit: 10 falsche Passwörter sperren den Namen, nicht andere Namen
  ---
  duration_ms: 186.38126
  type: 'test'
  ...
# Subtest: Rate-Limit: erfolgreiche Beitritte zählen nicht als Fehlversuche (Schul-WLAN)
ok 165 - Rate-Limit: erfolgreiche Beitritte zählen nicht als Fehlversuche (Schul-WLAN)
  ---
  duration_ms: 47.754639
  type: 'test'
  ...
# Subtest: Rate-Limit für neue Konten pro IP
ok 166 - Rate-Limit für neue Konten pro IP
  ---
  duration_ms: 25.654576
  type: 'test'
  ...
# Subtest: Finanz-API: buchen, sehen, Rechte, Verlauf
ok 167 - Finanz-API: buchen, sehen, Rechte, Verlauf
  ---
  duration_ms: 59.807714
  type: 'test'
  ...
# Subtest: Finanz-API: fehlerhafte Eingaben und fremde Stufen
ok 168 - Finanz-API: fehlerhafte Eingaben und fremde Stufen
  ---
  duration_ms: 77.816152
  type: 'test'
  ...
# Subtest: Abizeitung-API: Steckbrief, Kommentar, Meldung, Umfrage
ok 169 - Abizeitung-API: Steckbrief, Kommentar, Meldung, Umfrage
  ---
  duration_ms: 80.584248
  type: 'test'
  ...
# Subtest: Abizeitung-API: fehlerhafte Eingaben
ok 170 - Abizeitung-API: fehlerhafte Eingaben
  ---
  duration_ms: 51.695231
  type: 'test'
  ...
# Subtest: Abizeitung-API: Grenze pro Person einstellen
ok 171 - Abizeitung-API: Grenze pro Person einstellen
  ---
  duration_ms: 69.069133
  type: 'test'
  ...
# Subtest: Foto-API: hochladen, abrufen, Fremdzugriff verwehren
ok 172 - Foto-API: hochladen, abrufen, Fremdzugriff verwehren
  ---
  duration_ms: 43.614628
  type: 'test'
  ...
# Subtest: Rechtstexte werden ausgeliefert und sind aus der App verlinkt
ok 173 - Rechtstexte werden ausgeliefert und sind aus der App verlinkt
  ---
  duration_ms: 17.290467
  type: 'test'
  ...
# Subtest: Die Datenschutzerklärung beschreibt, was die App wirklich tut
ok 174 - Die Datenschutzerklärung beschreibt, was die App wirklich tut
  ---
  duration_ms: 8.157564
  type: 'test'
  ...
# Subtest: Export-API: Dateien kommen als Download und nur für Berechtigte
ok 175 - Export-API: Dateien kommen als Download und nur für Berechtigte
  ---
  duration_ms: 72.022481
  type: 'test'
  ...
# Subtest: Die Rechtstexte erwähnen den Export
ok 176 - Die Rechtstexte erwähnen den Export
  ---
  duration_ms: 13.999554
  type: 'test'
  ...
# Subtest: Rollen-API: Vorschlag, Annahme und die Trennung der Bereiche
ok 177 - Rollen-API: Vorschlag, Annahme und die Trennung der Bereiche
  ---
  duration_ms: 44.909568
  type: 'test'
  ...
# Subtest: Rollen-API: Notausgang und Reset-Sperre für Leitungen
ok 178 - Rollen-API: Notausgang und Reset-Sperre für Leitungen
  ---
  duration_ms: 57.286371
  type: 'test'
  ...
# Subtest: Die Rechtstexte beschreiben die getrennten Rollen
ok 179 - Die Rechtstexte beschreiben die getrennten Rollen
  ---
  duration_ms: 9.029796
  type: 'test'
  ...
# Subtest: Lösch-API: Konto und Stufe
ok 180 - Lösch-API: Konto und Stufe
  ---
  duration_ms: 111.23146
  type: 'test'
  ...
# Subtest: Porträt-API: hochladen, ansehen, ersetzen, löschen
ok 181 - Porträt-API: hochladen, ansehen, ersetzen, löschen
  ---
  duration_ms: 45.950956
  type: 'test'
  ...
# Subtest: Die Rechtstexte beschreiben Löschen und Porträt
ok 182 - Die Rechtstexte beschreiben Löschen und Porträt
  ---
  duration_ms: 10.227092
  type: 'test'
  ...
# Subtest: Lösch-API: Stufe nur als einziger Admin, Admins nicht entfernbar
ok 183 - Lösch-API: Stufe nur als einziger Admin, Admins nicht entfernbar
  ---
  duration_ms: 51.13508
  type: 'test'
  ...
# Subtest: Stufe anlegen braucht ein Passwort
ok 184 - Stufe anlegen braucht ein Passwort
  ---
  duration_ms: 27.874114
  type: 'test'
  ...
# Subtest: Beitreten: neues Konto, bestehendes Konto, Code-Schreibweise, doppelt
ok 185 - Beitreten: neues Konto, bestehendes Konto, Code-Schreibweise, doppelt
  ---
  duration_ms: 27.004832
  type: 'test'
  ...
# Subtest: Falscher Code legt kein Konto an
ok 186 - Falscher Code legt kein Konto an
  ---
  duration_ms: 29.210794
  type: 'test'
  ...
# Subtest: Nur Admins sehen den Code und dürfen verwalten
ok 187 - Nur Admins sehen den Code und dürfen verwalten
  ---
  duration_ms: 26.947111
  type: 'test'
  ...
# Subtest: Fremde haben keinen Zugriff, auch nicht auf nicht existierende Stufen
ok 188 - Fremde haben keinen Zugriff, auch nicht auf nicht existierende Stufen
  ---
  duration_ms: 24.282814
  type: 'test'
  ...
# Subtest: Rollen: Bearbeiter ernennen und zurücksetzen
ok 189 - Rollen: Bearbeiter ernennen und zurücksetzen
  ---
  duration_ms: 28.000688
  type: 'test'
  ...
# Subtest: Entfernen wirkt sofort, Wiederbeitritt per Code ist möglich
ok 190 - Entfernen wirkt sofort, Wiederbeitritt per Code ist möglich
  ---
  duration_ms: 24.344126
  type: 'test'
  ...
# Subtest: Sperren verhindert Wiederbeitritt; Entsperren erlaubt ihn wieder
ok 191 - Sperren verhindert Wiederbeitritt; Entsperren erlaubt ihn wieder
  ---
  duration_ms: 24.492916
  type: 'test'
  ...
# Subtest: Code erneuern macht den alten ungültig
ok 192 - Code erneuern macht den alten ungültig
  ---
  duration_ms: 27.883554
  type: 'test'
  ...
# Subtest: Mindestens ein Admin bleibt immer
ok 193 - Mindestens ein Admin bleibt immer
  ---
  duration_ms: 24.733738
  type: 'test'
  ...
# Subtest: Zuschauer können die Stufe selbst verlassen
ok 194 - Zuschauer können die Stufe selbst verlassen
  ---
  duration_ms: 26.116539
  type: 'test'
  ...
# Subtest: Reset-Code: Passwort setzen, alte Geräte abmelden, nur einmal nutzbar
ok 195 - Reset-Code: Passwort setzen, alte Geräte abmelden, nur einmal nutzbar
  ---
  duration_ms: 44.861599
  type: 'test'
  ...
# Subtest: Reset-Code läuft nach 24 Stunden ab und wird durch neuen ersetzt
ok 196 - Reset-Code läuft nach 24 Stunden ab und wird durch neuen ersetzt
  ---
  duration_ms: 24.658368
  type: 'test'
  ...
# Subtest: Reset ist nicht möglich für Konten in mehreren Stufen
ok 197 - Reset ist nicht möglich für Konten in mehreren Stufen
  ---
  duration_ms: 25.099492
  type: 'test'
  ...
# Subtest: Reset wird ungültig, wenn das Konto danach einer weiteren Stufe beitritt
ok 198 - Reset wird ungültig, wenn das Konto danach einer weiteren Stufe beitritt
  ---
  duration_ms: 46.746921
  type: 'test'
  ...
# Subtest: Protokoll hält Verwaltungsaktionen fest (neueste zuerst, blätterbar)
ok 199 - Protokoll hält Verwaltungsaktionen fest (neueste zuerst, blätterbar)
  ---
  duration_ms: 24.736236
  type: 'test'
  ...
# Subtest: Datenbank überlebt Neustart (Datei statt Speicher)
ok 200 - Datenbank überlebt Neustart (Datei statt Speicher)
  ---
  duration_ms: 34.940367
  type: 'test'
  ...
1..200
# tests 200
# suites 0
# pass 200
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 15705.269717 → 200 Tests, 0 fehlgeschlagen. Zwei Gegenproben geprüft und beide erkannt.
