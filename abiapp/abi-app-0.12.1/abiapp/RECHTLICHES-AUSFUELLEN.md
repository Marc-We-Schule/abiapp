# Was du in den Rechtstexten noch eintragen musst

Die drei Seiten liegen unter `public/rechtliches/` und sind im Fuß der App verlinkt:

- `impressum.html` – **hier musst du selbst Angaben eintragen**
- `datenschutz.html` – fertig, bis auf das Datum
- `nutzungsbedingungen.html` – fertig, bis auf das Datum

Alles, was noch fehlt, steht in doppelten eckigen Klammern: `[[so]]`.
Mit `npm run rechtliches` bekommst du eine Liste aller offenen Stellen.

## Impressum: was wohin gehört

| Platzhalter | Was eintragen |
|---|---|
| `[[Vorname Nachname]]` | Dein voller Name |
| `[[Straße und Hausnummer]]` usw. | Deine ladungsfähige Anschrift. Ein Postfach reicht nicht. |
| `[[Vorname Nachname des Elternteils]]` | Solange du minderjährig bist, siehe unten |
| `[[deine-adresse@example.de]]` | Eine E-Mail-Adresse, die du wirklich liest |
| `[[Telefonnummer …]]` | Freiwillig. Wenn du sie nicht angeben willst, die ganze Zeile löschen |
| `[[Jahrgang, z. B. Abitur 2027]]` | Euer Jahrgang |
| `[[Name der Schule]]` | Gymnasium am Rittersberg, Kaiserslautern |
| `[[Monat Jahr]]` | In allen drei Dateien, z. B. „September 2026" |

Danach den großen HTML-Kommentar oben im Impressum löschen.

## Drei Punkte, die du klären solltest, bevor das live geht

### 1. Du bist minderjährig
Der Betreiber eines Angebots muss für das haften, was dort passiert. Als Minderjähriger
bist du nur beschränkt geschäftsfähig (§§ 106 ff. BGB), und deine Eltern haften unter
Umständen mit. Deshalb steht im Impressum ein Abschnitt „Vertreten durch".
**Sprich mit deinen Eltern, bevor die Seite öffentlich erreichbar ist**, und trag eine
Person ein, die einverstanden ist. Eine Alternative: Ein volljähriges Mitglied der Stufe
oder eine Lehrkraft übernimmt den Betrieb offiziell.

### 2. Der Vertrag mit Hetzner
In der Datenschutzerklärung steht, dass mit Hetzner ein Vertrag zur Auftragsverarbeitung
nach Art. 28 DSGVO besteht. **Das musst du noch abschließen** – im Hetzner-Kundenbereich
unter „Rechtliches" bzw. „Auftragsverarbeitung" mit wenigen Klicks. Solange das nicht
erledigt ist, stimmt der Satz nicht.

### 3. Eure Schule
Wenn ihr eine Abizeitung macht, ist die Schule meistens beteiligt. Es lohnt sich, der
Schulleitung oder der betreuenden Lehrkraft kurz zu sagen, dass ihr die Inhalte über eine
eigene Seite sammelt. Manche Schulen haben eigene Vorgaben für Fotos von Lehrkräften.

## Wenn ihr die Zeitung druckt

Zwei Dinge, die diese App nicht prüfen kann:

- **Fotos**: Vor dem Druck braucht ihr das Einverständnis aller erkennbar abgebildeten
  Personen, auch der Lehrkräfte (§§ 22, 23 KUG).
- **Kommentare**: Die Redaktion sollte jeden Beitrag vor dem Druck ansehen. Was einmal
  gedruckt ist, lässt sich nicht mehr löschen.

## Warum „Nutzungsbedingungen" und nicht „AGB"

AGB regeln Geschäfte: Preise, Lieferung, Widerruf, Zahlungsverzug. Ihr verkauft nichts
und rechnet nichts ab, also wäre das meiste davon leer oder sogar irreführend. Der Text
heißt deshalb „Nutzungsbedingungen" und regelt, was in der App gilt: Zugang, erlaubte
Beiträge, Fotos, Moderation, Haftung. Wenn du trotzdem „AGB" als Überschrift willst,
kannst du sie in der Datei umbenennen – der Inhalt bleibt derselbe.

## Und der übliche Hinweis

Ich bin kein Anwalt, und diese Texte sind keine Rechtsberatung. Sie sind sorgfältig auf
eure Anwendung zugeschnitten und decken ab, was üblicherweise verlangt wird. Wenn ihr
sichergehen wollt, lasst jemanden mit juristischer Ausbildung draufschauen – an eurer
Schule vielleicht die Lehrkraft für Sozialkunde oder Recht.
