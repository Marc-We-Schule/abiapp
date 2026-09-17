# Die Abi-App auf dem Hetzner-Server einrichten

Diese Anleitung geht davon aus, dass auf dem Server schon Nginx und PM2 laufen, wie bei
deinen anderen Apps auf mwermke.de. Alles, was du eintippst, steht in Kästen. Nach jedem
Schritt steht, was herauskommen muss. **Wenn etwas anderes herauskommt, mach nicht weiter,
sondern schick mir die Ausgabe.**

Rechne mit etwa einer Stunde beim ersten Mal.

---

## Schritt 0: Voraussetzungen prüfen

Verbinde dich mit dem Server (in PowerShell):

```
ssh root@DEINE-SERVER-IP
```

### 0.1 Node-Version

```
node -v
```

**Erwartet: v22.13.0 oder höher.** Die App braucht `node:sqlite`, das gibt es erst ab
dieser Fassung ohne Zusatzschalter. Prüf das direkt:

```
node -e "require('node:sqlite'); console.log('sqlite ok')"
```

Erwartet: `sqlite ok` (die Warnung über „experimental" ist normal und in Ordnung).

### Wenn deine Version älter ist als 22.13

Dann läuft die App nicht, und zwar gar nicht: Sie startet mit
`Cannot find module 'node:sqlite'` oder verlangt einen Zusatzschalter. Du musst Node
aktualisieren. Das ist kein Drama, betrifft aber den ganzen Server, deshalb der Reihe nach.

**1. Merk dir, was gerade läuft**, damit du hinterher vergleichen kannst:

```
node -v
pm2 list
```

Schreib dir die Ausgabe von `pm2 list` kurz auf (oder mach ein Bildschirmfoto). Dort stehen
deine Darts-App, die Poker-App und was sonst noch läuft.

**2. Node 22 installieren:**

```
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
node -v
```

**Erwartet:** `v22.x.x`

**3. Deine anderen Apps neu starten und prüfen:**

```
pm2 restart all
pm2 list
pm2 logs --lines 30
```

**Erwartet:** Alle Einträge stehen auf `online`, und in den Logs stehen keine neuen Fehler.
Ruf danach im Browser deine anderen Seiten auf, also mwermke.de mit Darts und Poker, und
klick dich kurz durch.

Node 22 ist eine Fassung mit Langzeitpflege, und Express-Apps wie deine laufen darauf
normalerweise unverändert. Ärger machen fast nur alte Pakete mit nativen Bestandteilen.
Falls doch eine App streikt, hilft meistens, in ihrem Ordner einmal

```
rm -rf node_modules && npm install
```

auszuführen: Native Pakete müssen für die neue Node-Fassung neu gebaut werden.

**4. Zurück, falls gar nichts hilft.** Du kannst dieselbe Prozedur mit `setup_20.x` statt
`setup_22.x` rückgängig machen. Dann läuft aber die Abi-App nicht, und wir müssten uns eine
andere Lösung überlegen (die App könnte SQLite über ein Zusatzpaket statt über Node selbst
ansprechen – schick mir in dem Fall einfach eine Nachricht).

**Du willst deine anderen Apps gar nicht anfassen?** Dann geht es auch, zwei Node-Fassungen
parallel zu betreiben und nur die Abi-App auf Node 22 laufen zu lassen. Das ist fummeliger
und lohnt sich nur, wenn du gute Gründe hast, bei der alten Fassung zu bleiben. Sag
Bescheid, dann schreibe ich dir die Schritte dafür auf.

### 0.2 Ist der Port frei?

```
ss -tlnp | grep 3010
```

**Erwartet: keine Ausgabe.** Wenn doch etwas kommt, belegt eine andere App den Port. Dann
such dir einen freien, zum Beispiel 3015, und ersetze im Rest der Anleitung überall 3010
durch deine Zahl. Geändert werden muss er später an **zwei** Stellen:
`ecosystem.config.cjs` und der Nginx-Datei.

### 0.3 Zwei kleine Programme

```
sqlite3 --version
unzip -v
```

Fehlt eines davon („command not found"):

```
apt-get install -y sqlite3 unzip
```

`sqlite3` brauchst du fürs Backup, `unzip` für zwei der Tests – sie prüfen damit, ob die
erzeugten Foto-Archive wirklich gültig sind.

---

## Schritt 1: DNS-Eintrag anlegen

Das machst du **nicht** auf dem Server, sondern bei dem Anbieter, bei dem mwermke.de liegt
(Hetzner DNS, IONOS, Namecheap – je nachdem, wo du die Domain verwaltest).

Leg dort einen neuen Eintrag an:

| Feld | Wert |
|---|---|
| Typ | `A` |
| Name / Host | `abi` |
| Wert / Ziel | die IPv4-Adresse deines Servers |
| TTL | Standard lassen |

Hat dein Server auch eine IPv6-Adresse, leg zusätzlich denselben Eintrag mit Typ `AAAA` an.

Die IP deines Servers findest du im Hetzner-Kundenbereich oder auf dem Server selbst mit:

```
curl -4 ifconfig.me
```

**Warten.** DNS-Änderungen brauchen ein paar Minuten bis zu einer Stunde. Prüfen:

```
dig +short abi.mwermke.de
```

**Erwartet: die IP deines Servers.** Kommt nichts, warte noch und probier es erneut.
Erst wenn hier die richtige IP steht, geht Schritt 5 (das Zertifikat).

---

## Schritt 2: Dateien hochladen

Das machst du **auf deinem Windows-Rechner**, nicht auf dem Server. Öffne PowerShell in
dem Ordner, in dem `abi-app` liegt (also eine Ebene darüber).

Vor dem Hochladen: **Lösch lokal die Ordner `node_modules` und `daten`**, falls sie da sind.
`node_modules` wird auf dem Server neu installiert, und `daten` enthält nur deine lokalen
Testdaten, die du dort nicht haben willst.

```
Remove-Item -Recurse -Force .\abi-app\node_modules -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .\abi-app\daten -ErrorAction SilentlyContinue
scp -r .\abi-app root@DEINE-SERVER-IP:/webseiten/
```

Beachte den Schrägstrich am Ende: Das Ziel ist `/webseiten/`, nicht `/webseiten/abi-app`.
Sonst landet beim zweiten Mal ein Ordner im Ordner (`/webseiten/abi-app/abi-app`).

**Erwartet:** eine Liste hochgeladener Dateien, keine Fehlermeldung.

Wenn du lieber klickst statt tippst: **WinSCP** tut dasselbe. Ordner `abi-app` links
auswählen, rechts nach `/webseiten/` ziehen, `node_modules` und `daten` vorher abwählen.

Zurück auf dem Server prüfen:

```
cd /webseiten/abi-app
ls
```

**Erwartet:** `package.json`, `server`, `public`, `test`, `deploy`, `werkzeuge`,
`ecosystem.config.cjs` und die Markdown-Dateien.

---

## Schritt 3: Installieren und testen

Auf dem Server, im Ordner `/webseiten/abi-app`:

```
npm ci
```

**Erwartet:** „added N packages". `npm ci` nimmt genau die Versionen aus
`package-lock.json` – dieselben, mit denen ich getestet habe.

```
npm test
```

**Erwartet: `# pass 196`, `# fail 0`.** Das dauert ein bis zwei Minuten, weil dabei echte
Serverprozesse gestartet und Passwörter gehasht werden.

**Wenn hier etwas fehlschlägt, geh nicht weiter.** Schick mir die Ausgabe. Der häufigste
Grund ist eine zu alte Node-Version.

Wenn du Platz sparen willst, kannst du danach die Testpakete entfernen:

```
npm prune --omit=dev
```

Dann läuft `npm test` auf dem Server allerdings nicht mehr. Ich würde sie drauflassen,
jsdom braucht nur wenige Megabyte.

---

## Schritt 4: Mit PM2 starten

```
pm2 start ecosystem.config.cjs
pm2 save
```

**Wichtig: nicht `pm2 start server/index.js`.** Die App nutzt ES-Module, und PM2 startet
sie über `npm start`, das in der Konfigurationsdatei hinterlegt ist.

Prüfen, ob sie läuft:

```
pm2 status
pm2 logs abi-app --lines 20
```

**Erwartet in den Logs zwei Zeilen:**

```
Abi-App läuft auf http://127.0.0.1:3010 (DB: /webseiten/abi-app/daten/abi.db, Produktion)
Node v22.x.x, Express 5.2.1
```

Jetzt direkt ansprechen:

```
curl http://127.0.0.1:3010/api/ich
```

**Erwartet:** `{"benutzer":null,"stufen":[]}`

Damit die App nach einem Neustart des Servers von selbst wieder hochkommt:

```
pm2 startup
```

Der Befehl gibt dir eine weitere Zeile aus, die du kopieren und ausführen musst. Danach
noch einmal `pm2 save`.

---

## Schritt 5: Nginx einrichten

```
cp /webseiten/abi-app/deploy/abi.mwermke.de.conf /etc/nginx/sites-available/abi.mwermke.de
ln -s /etc/nginx/sites-available/abi.mwermke.de /etc/nginx/sites-enabled/
nginx -t
```

**Erwartet:** `syntax is ok` und `test is successful`.

```
systemctl reload nginx
```

Prüfen (noch über http, ohne Verschlüsselung):

```
curl -H "Host: abi.mwermke.de" http://127.0.0.1/api/ich
```

**Erwartet:** wieder `{"benutzer":null,"stufen":[]}`

Falls du in Schritt 0.2 einen anderen Port genommen hast: Der steht in dieser Datei in der
Zeile `proxy_pass http://127.0.0.1:3010;` und muss dort ebenfalls geändert werden.

---

## Schritt 6: Zertifikat holen

Erst jetzt, und nur wenn `dig +short abi.mwermke.de` deine Server-IP zeigt:

```
certbot --nginx -d abi.mwermke.de
```

Certbot fragt nach einer E-Mail-Adresse und ob er auf HTTPS umleiten soll. **Antworte bei
der Umleitung mit Ja** (Option 2, „Redirect"). Die App setzt ihr Anmelde-Cookie mit dem
Merkmal „Secure"; über unverschlüsseltes http funktioniert die Anmeldung sonst nicht.

Prüfen:

```
curl https://abi.mwermke.de/api/ich
```

**Erwartet:** `{"benutzer":null,"stufen":[]}` – ohne Zertifikatswarnung.

---

## Schritt 7: Im Browser ausprobieren

Öffne `https://abi.mwermke.de`.

1. „Neue Stufe anlegen" wählen, Konto mit Passwort anlegen.
2. Stufe benennen, zum Beispiel „Abi 2027".
3. Unter „Stufe → Verwaltung" steht der Beitrittscode.
4. In einem privaten Fenster den Code ausprobieren, als wärst du ein Mitschüler.
5. Eine Buchung eintragen, einen Steckbrief ausfüllen, ein Foto hochladen.

**Das Foto ist der wichtigste Test**, weil dabei Nginx und die App zusammenspielen müssen.
Schlägt es mit einem Fehler 413 fehl, hat Nginx die Datei abgelehnt: Dann fehlt in der
Konfigurationsdatei die Zeile `client_max_body_size 9m;`.

---

## Schritt 8: Impressum ausfüllen

**Bevor du den Beitrittscode an die Stufe gibst.** Auf dem Server:

```
cd /webseiten/abi-app
npm run rechtliches
```

Zeigt alle offenen Stellen. Bearbeiten kannst du sie direkt dort:

```
nano public/rechtliches/impressum.html
```

(Speichern mit Strg+O, Enter, beenden mit Strg+X.)

Einfacher ist es, die Dateien lokal auf Windows auszufüllen und neu hochzuladen. Was wohin
gehört, steht in `RECHTLICHES-AUSFUELLEN.md`. Denk an die drei Punkte, die dort unter
„bevor das live geht" stehen – besonders den Vertrag mit Hetzner zur Auftragsverarbeitung.

Danach `npm run rechtliches` noch einmal: muss „Alles ausgefüllt" melden.
Ein Neustart ist dafür nicht nötig, HTML-Dateien werden direkt ausgeliefert.

---

## Schritt 9: Backup einrichten

Die Datenbank liegt unter `daten/abi.db`, die Fotos unter `daten/fotos/`. Beides gehört
gesichert – wenn es weg ist, sind alle Kommentare und Bilder eurer Stufe weg.

Leg ein kleines Skript an:

```
nano /root/abi-backup.sh
```

Inhalt:

```sh
#!/bin/sh
ZIEL=/root/backups/abi
DATUM=$(date +%F)
mkdir -p "$ZIEL"
sqlite3 /webseiten/abi-app/daten/abi.db ".backup '$ZIEL/abi-$DATUM.db'"
tar czf "$ZIEL/fotos-$DATUM.tar.gz" -C /webseiten/abi-app/daten fotos 2>/dev/null
# Älteres als 30 Tage aufräumen
find "$ZIEL" -type f -mtime +30 -delete
```

Ausführbar machen und einmal testen:

```
chmod +x /root/abi-backup.sh
/root/abi-backup.sh
ls -la /root/backups/abi
```

**Erwartet:** eine `.db`- und eine `.tar.gz`-Datei mit dem heutigen Datum.

Täglich um 3 Uhr nachts laufen lassen:

```
crontab -e
```

Diese Zeile ans Ende:

```
0 3 * * * /root/abi-backup.sh
```

`.backup` von sqlite3 ist wichtig: Ein einfaches Kopieren der Datei während des Betriebs
kann ein unbrauchbares Backup ergeben.

**Hol dir die Sicherungen ab und zu auf deinen Rechner.** Ein Backup, das nur auf demselben
Server liegt, hilft nicht, wenn der Server ausfällt. Von Windows aus:

```
scp root@DEINE-SERVER-IP:/root/backups/abi/* .
```

---

## Wenn ich dir ein Update schicke

So spielst du eine neue Fassung ein:

```
cd /webseiten/abi-app
sqlite3 daten/abi.db ".backup 'daten/vor-update.db'"
```

Dateien hochladen wie in Schritt 2 – also wieder nach `/webseiten/`, und lokal vorher
`node_modules` und `daten` löschen. Der Ordner `daten` auf dem Server wird dabei nicht
angerührt, weil er im Hochgeladenen gar nicht vorkommt. Dann:

```
npm ci
npm test
pm2 restart abi-app
pm2 logs abi-app --lines 20
```

In den Update-Hinweisen steht jedes Mal, ob `npm ci` nötig ist und ob im Browser Strg+F5
gedrückt werden muss. Neue Tabellen und Spalten legt die App beim Start selbst an, deine
Daten bleiben erhalten.

---

## Wenn etwas nicht geht

| Was du siehst | Woran es meistens liegt |
|---|---|
| `502 Bad Gateway` | Die App läuft nicht. `pm2 status` und `pm2 logs abi-app` |
| `413` beim Foto-Upload | `client_max_body_size 9m;` fehlt in der Nginx-Datei |
| Anmeldung klappt nicht, Seite lädt neu | Kein HTTPS. Certbot-Umleitung prüfen |
| `Port 3010 ist schon belegt` | Anderer Port nötig, siehe Schritt 0.2 |
| `Cannot find module` | `npm ci` vergessen |
| `node:sqlite` unbekannt | Node zu alt, siehe Schritt 0.1 |

Nützliche Befehle:

```
pm2 logs abi-app --lines 50      # Was sagt die App?
tail -f /var/log/nginx/error.log # Was sagt Nginx?
pm2 restart abi-app              # Neu starten
systemctl reload nginx           # Nginx neu laden
```

Schick mir bei Problemen am besten die Ausgabe von `pm2 logs abi-app --lines 50`.
