# Konzept: Getrennte Leitungen für Kasse und Abizeitung

Stand der Abstimmung. Das ist die Vorlage für den Umbau, noch nicht gebaut.

## Warum

Bisher darf ein Stufen-Admin alles: buchen, moderieren, Rollen vergeben, Meldungen mit
Verfassernamen lesen. Künftig sollen Finanzkomitee und Redaktion ihre Bereiche selbst
führen, und niemand soll in den anderen Bereich hineinregieren.

## Die Rollen

**Stufen-Admin** verwaltet die Stufe, nicht die Inhalte: Beitrittscode anzeigen und
erneuern, Mitglieder entfernen und sperren, Reset-Codes für Mitglieder ohne Leitungsrolle.
Er sieht die Kasse wie jedes Mitglied, bucht aber nicht, sieht keine Meldungen der
Abizeitung und vergibt keine Bereichsrollen.

**Finanzleitung** führt die Kasse: buchen, Ziel und Anfangsbestände ändern, Finanzrollen
vergeben.

**Redaktionsleitung** führt die Abizeitung: Fragen, Umfragen, Lehrkräfte, Phase, Meldungen
mit Verfassernamen, Export, Abizeitungsrollen vergeben.

**Bearbeiter** (Kasse) und **Redaktion** (Abizeitung) dürfen inhaltlich mitarbeiten, aber
keine Rollen vergeben.

Von jeder Rolle darf es beliebig viele geben.

## Die zwei Grundregeln

1. **Eine Person hält höchstens eine Leitungsrolle.** Stufen-Admin, Finanzleitung und
   Redaktionsleitung schließen einander aus. Zusätzlich darf man Bearbeiter oder Redaktion
   in einem Bereich sein, in dem man nicht Leitung ist.
2. **Admins sind nicht automatisch Bearbeiter oder Redaktion.** Das ist heute so und
   entfällt, sonst bringt die Trennung nichts.

## Beförderung und Herabsetzung

Rangfolge je Bereich: kein Rang → Bearbeiter bzw. Redaktion → Leitung.

**Nach oben ist ein Vorschlag**, der angenommen werden muss. Auch der Wechsel von einer
Leitung zur anderen und die Ernennung zum Stufen-Admin zählen dazu, weil dabei eine
bestehende Leitung abgegeben wird.

**Nach unten wirkt sofort**, mit einer Einschränkung: Eine Leitung darf Bearbeiter
herabsetzen und sich selbst zurückziehen, aber **keine gleichrangige Leitung**. Wer eine
Leitung loswerden will, muss über den Stufen-Admin gehen, der sie entfernt oder sperrt.

**Entfernen und Sperren** wirken immer sofort und nehmen alle Rollen mit. Das ist die
Notbremse des Admins, keine Herabsetzung im Rollensinn.

### Ablauf eines Vorschlags

- Höchstens ein offener Vorschlag je Person und Bereich; ein neuer ersetzt den alten.
- Die betroffene Person sieht beim Öffnen der App einen Hinweis mit Annehmen und Ablehnen.
- Der Hinweis sagt vorher, was sie dabei abgibt: „Du gibst damit deine Finanzleitung ab."
- Beim Annehmen passiert alles in einem Schritt, damit kein Bereich zwischendurch ohne
  Leitung dasteht.
- Wer vorschlägt, kann zurückziehen. Verliert diese Person ihre Rolle, verfällt der
  Vorschlag.
- Vorschläge verfallen nach **14 Tagen**.
- Vorschlag, Annahme, Ablehnung und Verfall stehen im Protokoll des Bereichs.

## Der Gründer

Wer die Stufe anlegt, wird dauerhaft Stufen-Admin und erhält zusätzlich in beiden Bereichen
eine **vorläufige Leitung**. Sie ist überall sichtbar als „vorläufig, bis ihr eine Leitung
bestimmt".

Ernennt er in einem Bereich eine Leitung, fällt seine vorläufige Rolle **in diesem Bereich**
im selben Moment weg. Der andere Bereich bleibt unberührt. Da das eine Beförderung ist,
greift die Regel erst, wenn die vorgeschlagene Person angenommen hat.

Der Automatismus gilt nur für vorläufige Rollen: Eine echte Finanzleitung, die eine zweite
ernennt, behält ihre eigene.

Eine einmal abgegebene vorläufige Rolle kommt nicht von selbst zurück.

## Der Notausgang

Ist ein Bereich ohne jede Leitung, darf ein Stufen-Admin dort **eine** Leitung ernennen,
auch sich selbst, und zwar **direkt ohne Zustimmung**. Sonst wäre der Bereich blockiert,
wenn niemand auf einen Vorschlag reagiert. Sobald eine Leitung existiert, ist der Admin
dort wieder außen vor.

Ernennt er sich selbst, verliert er dabei nach Grundregel 1 seine Admin-Rolle. Es sollte
also mindestens zwei Stufen-Admins geben.

## Was diese Trennung nicht leistet

Das gehört ins Konzept, damit es später niemanden überrascht:

- **Zwei Admins zusammen kommen überall hinein.** Einer sperrt die Finanzleitung, der
  andere ernennt über den Notausgang den Ersten. Dagegen hilft nur das Protokoll, das der
  ganze Bereich mitliest.
- **Wer Zugriff auf den Server hat, sieht ohnehin alles**, auch wer welchen anonymen
  Kommentar geschrieben hat. Das steht schon in der Datenschutzerklärung.
- Deshalb: Reset-Codes darf der Admin nur noch für Mitglieder **ohne** Leitungsrolle
  erzeugen. Sonst setzt er das Passwort der Finanzleitung zurück und meldet sich als sie an.

## Umstellung bestehender Stufen

Beim ersten Start nach dem Update:

- Jeder heutige Admin behält die Admin-Rolle.
- Gibt es in einem Bereich noch keine Leitung, erhält **der älteste Admin** dort eine
  vorläufige Leitung. So ist niemand ausgesperrt, und die Regel „nur eine Leitung" bleibt
  gewahrt, weil vorläufige Rollen davon ausgenommen sind.
- Bestehende Bearbeiter und Redaktionsmitglieder bleiben unverändert.

## Was sich in der Oberfläche ändert

- **Mitgliederverwaltung:** Rollenknöpfe eines Bereichs erscheinen nur bei der jeweiligen
  Leitung. Der Admin sieht dort nur noch Entfernen, Sperren und Reset-Code.
- **Neu oben in der App:** ein Hinweisstreifen bei offenen Vorschlägen.
- **Kasse und Redaktion:** je ein Abschnitt „Wer führt diesen Bereich" mit der Liste der
  Leitungen und, für die Leitung, den Knöpfen zum Vorschlagen.
- **Beim Gründer:** ein deutlicher Hinweis, solange er vorläufige Leitungen hält.

## Technisch

- Neue Tabelle `rollen_vorschlaege` (Stufe, Bereich, Zielperson, gewünschte Rolle,
  vorgeschlagen von, Zeitpunkt, gültig bis, Status).
- Die Tabelle `rollen` bekommt eine Spalte `vorlaeufig`.
- `mitgliedschaften.ist_admin` bleibt, bekommt aber die neue, engere Bedeutung.
- Die Prüfungen `darfBearbeiten` und `darfModerieren` verlieren ihre Admin-Ausnahme.
- Aufräumlauf für verfallene Vorschläge, zusammen mit dem für Sitzungen.

## Reihenfolge beim Bauen

1. Rollenmodell im Kern samt Umstellung bestehender Daten, mit Tests.
2. Vorschläge im Kern, mit Tests.
3. API.
4. Oberfläche.

Nach Schritt 1 ist die App bereits benutzbar, nur ohne Vorschläge; Beförderungen wären
dann kurzzeitig nicht möglich. Deshalb sollten 1 und 2 zusammen ausgeliefert werden.

## Für die Rechtstexte

Die Datenschutzerklärung beschreibt heute, wer was sehen kann. Nach dem Umbau stimmt
dort zweierlei nicht mehr und wird mit angepasst:

- Admins sehen die Meldungen der Abizeitung nicht mehr, nur noch die Redaktionsleitung.
- Der Satz zu den Rollen in Abschnitt 3 muss die drei Leitungen nennen.
