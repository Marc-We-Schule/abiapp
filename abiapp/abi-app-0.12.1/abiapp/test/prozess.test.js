import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Startet den Server als eigenen Prozess – nur so lässt sich prüfen,
// dass ein Fehler in einer Route den Server nicht beendet.
async function serverStarten(t) {
  const ordner = mkdtempSync(join(tmpdir(), 'abi-prozess-'));
  const prozess = spawn(process.execPath, ['server/start.js'], {
    cwd: WURZEL,
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DB_PFAD: join(ordner, 'abi.db'), NODE_ENV: 'development' },
  });

  let ausgabe = '';
  prozess.stdout.on('data', (d) => { ausgabe += d; });
  prozess.stderr.on('data', (d) => { ausgabe += d; });

  t.after(async () => {
    prozess.kill();
    await new Promise((fertig) => prozess.once('exit', fertig));
    rmSync(ordner, { recursive: true, force: true });
  });

  // Auf die Startmeldung mit dem echten Port warten
  const basis = await new Promise((fertig, scheitern) => {
    const frist = setTimeout(() => scheitern(new Error('Server ist nicht gestartet: ' + ausgabe)), 15000);
    const pruefen = () => {
      const treffer = /http:\/\/127\.0\.0\.1:(\d+)/.exec(ausgabe);
      if (treffer) {
        clearTimeout(frist);
        fertig(`http://127.0.0.1:${treffer[1]}`);
      } else setTimeout(pruefen, 50);
    };
    pruefen();
    prozess.once('exit', (code) => scheitern(new Error(`Server sofort beendet (${code}): ${ausgabe}`)));
  });

  const ruf = async (methode, pfad, koerper) => {
    const antwort = await fetch(basis + pfad, {
      method: methode,
      headers: methode === 'GET' ? {} : { 'content-type': 'application/json' },
      body: methode === 'GET' ? undefined : JSON.stringify(koerper ?? {}),
    });
    return { status: antwort.status, daten: await antwort.json().catch(() => null) };
  };

  return { prozess, ruf, ausgabe: () => ausgabe, lebt: () => prozess.exitCode === null && prozess.signalCode === null };
}

test('Ein falsches Passwort beendet den Server nicht', async (t) => {
  const server = await serverStarten(t);
  await server.ruf('POST', '/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });

  const falsch = await server.ruf('POST', '/api/anmelden', { benutzername: 'Marc', passwort: 'falschfalsch' });
  assert.equal(falsch.status, 401);
  assert.equal(falsch.daten.fehler.code, 'ANMELDUNG_FEHLGESCHLAGEN');

  await new Promise((f) => setTimeout(f, 300));
  assert.ok(server.lebt(), 'Prozess läuft weiter');

  // Und er arbeitet danach normal weiter
  const richtig = await server.ruf('POST', '/api/anmelden', { benutzername: 'Marc', passwort: 'geheim123' });
  assert.equal(richtig.status, 200);
});

test('Erwartete Fehler landen nicht als Stapelspur in den Logs', async (t) => {
  const server = await serverStarten(t);
  await server.ruf('POST', '/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });

  await server.ruf('POST', '/api/anmelden', { benutzername: 'Marc', passwort: 'falschfalsch' });
  await server.ruf('POST', '/api/anmelden', { benutzername: 'GibtsNicht', passwort: 'egal1234' });
  await server.ruf('POST', '/api/beitreten', { code: 'AAAA-AAAA', benutzername: 'Neu' });
  await server.ruf('POST', '/api/stufen', { name: 'Ohne Anmeldung' });
  await server.ruf('GET', '/api/gibtsnicht');

  await new Promise((f) => setTimeout(f, 300));
  const ausgabe = server.ausgabe();
  assert.ok(server.lebt(), 'Prozess läuft weiter');
  assert.doesNotMatch(ausgabe, /KernFehler/, 'normale Fehler werden nicht geloggt');
  assert.doesNotMatch(ausgabe, /Unbehandelte Zusage/);
  assert.doesNotMatch(ausgabe, /at Layer\.handleRequest/);
});

test('Viele Fehlversuche hintereinander überleben', async (t) => {
  const server = await serverStarten(t);
  await server.ruf('POST', '/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });

  for (let i = 0; i < 25; i++) {
    const antwort = await server.ruf('POST', '/api/anmelden', { benutzername: 'Marc', passwort: `falsch${i}` });
    assert.ok(antwort.status === 401 || antwort.status === 429, `Antwort ${i}: ${antwort.status}`);
  }
  await new Promise((f) => setTimeout(f, 300));
  assert.ok(server.lebt(), 'Prozess läuft auch nach 25 Fehlversuchen');
});

// Der Wrapper wird hier direkt geprüft: In der Testumgebung fängt Express Fehler
// aus Routen selbst ab, deshalb würde ein fehlender Wrapper in den übrigen Tests
// nicht auffallen. Auf anderen Node- oder Express-Fassungen tut er es aber.
test('fange() gibt Fehler genau einmal weiter', async () => {
  const { fange } = await import('../server/web/antworten.js');

  // Fehler aus einer async-Funktion
  let weitergegeben = [];
  const rueckgabe = fange(async () => { throw new Error('kaputt'); })(
    {}, {}, (f) => weitergegeben.push(f));
  assert.ok(rueckgabe && typeof rueckgabe.then === 'function');
  await rueckgabe; // darf NICHT abweisen, sonst sammelt Express denselben Fehler erneut ein
  assert.equal(weitergegeben.length, 1);
  assert.equal(weitergegeben[0].message, 'kaputt');

  // Fehler aus einer normalen Funktion
  weitergegeben = [];
  assert.doesNotThrow(() => fange(() => { throw new Error('auch kaputt'); })(
    {}, {}, (f) => weitergegeben.push(f)));
  assert.equal(weitergegeben.length, 1);

  // Erfolgreiche Routen laufen unverändert durch
  weitergegeben = [];
  let gelaufen = false;
  await fange(async () => { gelaufen = true; })({}, {}, (f) => weitergegeben.push(f));
  assert.equal(gelaufen, true);
  assert.deepEqual(weitergegeben, []);
});

test('Der Start ergänzt den SQLite-Schalter, wenn dieses Node ihn braucht', async (t) => {
  const { sqliteSchalter } = await import('../werkzeuge/sqlite-schalter.js');
  assert.deepEqual(sqliteSchalter(), [], 'auf diesem Node ist kein Schalter nötig');

  // Die Lage auf einem Server nachstellen, auf dem node:sqlite ohne Schalter fehlt:
  // NODE_OPTIONS schaltet das Modul ab, genau wie es dort von Haus aus fehlt.
  const ordner = mkdtempSync(join(tmpdir(), 'abi-schalter-'));
  const prozess = spawn(process.execPath, ['server/start.js'], {
    cwd: WURZEL,
    env: {
      ...process.env,
      NODE_OPTIONS: '--no-experimental-sqlite',
      PORT: '0', HOST: '127.0.0.1',
      DB_PFAD: join(ordner, 'abi.db'), NODE_ENV: 'development',
    },
  });

  let ausgabe = '';
  prozess.stdout.on('data', (d) => { ausgabe += d; });
  prozess.stderr.on('data', (d) => { ausgabe += d; });
  t.after(() => {
    prozess.kill();
    rmSync(ordner, { recursive: true, force: true });
  });

  await new Promise((fertig) => setTimeout(fertig, 2000));
  const treffer = /http:\/\/127\.0\.0\.1:(\d+)/.exec(ausgabe);
  assert.ok(treffer, `Server ist nicht gestartet. Ausgabe: ${ausgabe}`);
  assert.equal(prozess.exitCode, null, 'der Startprozess läuft weiter');

  const antwort = await fetch(`http://127.0.0.1:${treffer[1]}/api/ich`);
  assert.equal(antwort.status, 200);
  assert.deepEqual(await antwort.json(), { benutzer: null, stufen: [] });

  // Beenden muss weiterhin durchgereicht werden, sonst ließe pm2 stop den Server stehen
  prozess.kill('SIGTERM');
  await new Promise((fertig) => setTimeout(fertig, 500));
  assert.notEqual(prozess.exitCode, null, 'nach SIGTERM ist der Startprozess beendet');
});
