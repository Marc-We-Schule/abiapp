import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { erstelleKern } from '../server/kern/index.js';
import { rolleGeben } from './hilfen.js';
import { zipErstellen, crc32, dateinameSaeubern } from '../server/kern/zip.js';

const fehlerCode = (code) => (e) => e.code === code;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 9)]);

// Stufe mit Inhalten in allen Bereichen
async function volleStufe(t) {
  const ordner = mkdtempSync(join(tmpdir(), 'abi-export-'));
  t.after(() => rmSync(ordner, { recursive: true, force: true }));
  const kern = erstelleKern({ fotoOrdner: ordner });
  const z = kern.abizeitung;

  const marc = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(marc.benutzer.id, { name: 'Abi 2027' });
  const anna = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Anna' });
  const ben = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Ben' });
  const m = marc.benutzer.id, a = anna.benutzer.id, b = ben.benutzer.id, s = stufe.id;

  const f1 = z.frageAnlegen(m, s, { text: 'Dein Spitzname?' }).frage;
  const f2 = z.frageAnlegen(m, s, { text: 'Peinlichster Moment?', typ: 'lang' }).frage;
  z.antwortSpeichern(a, s, f1.id, 'Anni');
  z.antwortSpeichern(a, s, f2.id, 'Im Bus eingeschlafen; "Endstation" war peinlich');
  z.antwortSpeichern(b, s, f1.id, 'Benny');

  z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: a, text: 'Immer gut gelaunt.' });
  z.beitragAnlegen(a, s, { typ: 'kommentar', ueberBenutzerId: b, text: 'Kommt nie pünktlich.' });
  const haag = z.lehrerAnlegen(m, s, { name: 'Herr Haag', fach: 'Mathe' }).lehrer;
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: haag.id, text: 'Wer denkt er hat 15 Punkte?' });
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberBenutzerId: a, text: 'Wo ist mein Stift?' });

  z.fotoHochladen(b, s, { daten: JPEG, beschreibung: 'Kursfahrt nach Berlin', ueberBenutzerId: a });
  z.fotoHochladen(b, s, { daten: JPEG });

  const umfrage = z.umfrageAnlegen(m, s, { frage: 'Wer kommt am häufigsten zu spät?' }).umfrage;
  z.stimmen(a, s, umfrage.id, { zielBenutzerId: b });
  z.stimmen(b, s, umfrage.id, { zielBenutzerId: b });
  z.umfrageSchliessen(m, s, umfrage.id);

  kern.finanzen.einstellungenSetzen(m, s, { ziel: '8000', startBar: '150,50', startKonto: '1.000' });
  kern.finanzen.buchungAnlegen(m, s, {
    art: 'einnahme', topf: 'bar', betrag: '250', kategorie: 'Kuchenverkauf',
    beschreibung: 'Pausenverkauf; mit "Spende"', datum: '2026-09-01',
  });
  kern.finanzen.buchungAnlegen(m, s, { art: 'umbuchung', topf: 'bar', betrag: '100', datum: '2026-09-02' });

  return { kern, m, a, b, s, ordner };
}

test('ZIP-Prüfsumme stimmt mit der von zlib überein', async () => {
  const { crc32: zlibCrc } = await import('node:zlib');
  for (const probe of [Buffer.from(''), Buffer.from('Grüße'), Buffer.alloc(5000, 3)]) {
    assert.equal(crc32(probe), zlibCrc(probe) >>> 0);
  }
});

test('Dateinamen im Archiv sind gefahrlos', () => {
  assert.equal(dateinameSaeubern('../../daten/abi.db'), 'daten abi.db');
  assert.equal(dateinameSaeubern('Herr Haag'), 'Herr Haag');
  assert.equal(dateinameSaeubern('   '), 'datei');
  assert.equal(dateinameSaeubern('a/b\\c:d*e?f"g<h>i|j'), 'a b c d e f g h i j');
  assert.equal(dateinameSaeubern('x'.repeat(200)).length, 80);
});

test('Erzeugte Archive lassen sich mit dem System-Werkzeug entpacken', (t) => {
  const ordner = mkdtempSync(join(tmpdir(), 'abi-zip-'));
  t.after(() => rmSync(ordner, { recursive: true, force: true }));

  const archiv = zipErstellen([
    { name: 'Fotos/Anna/001 Kursfahrt.jpg', daten: JPEG },
    { name: 'Fotos/uebersicht.csv', daten: Buffer.from('Datei;Wer\r\n') },
    { name: 'Fotos/Anna/001 Kursfahrt.jpg', daten: JPEG },
  ]);
  const pfad = join(ordner, 'probe.zip');
  writeFileSync(pfad, archiv);

  const geprueft = execFileSync('unzip', ['-t', pfad], { encoding: 'utf8' });
  assert.match(geprueft, /No errors detected/);
  assert.match(geprueft, /Fotos\/Anna\/001 Kursfahrt \(2\)\.jpg/, 'doppelte Namen bekommen eine Nummer');
});

test('Steckbriefe als CSV: eine Zeile je Person, eine Spalte je Frage', async (t) => {
  const u = await volleStufe(t);
  const daten = u.kern.ausgabe.abiDaten(u.m, u.s);
  const csv = u.kern.ausgabe.steckbriefeCsv(daten);

  assert.ok(csv.startsWith('\ufeff'), 'beginnt mit dem Byte-Order-Mark für Excel');
  const zeilen = csv.trim().split('\r\n');
  // trim() entfernt das Byte-Order-Mark bereits, deshalb steht es hier nicht mehr
  assert.equal(zeilen[0], '"Name";"Dein Spitzname?";"Peinlichster Moment?"');
  assert.equal(zeilen.length, 4, 'Kopfzeile und drei Mitglieder');

  const annaZeile = zeilen.find((z) => z.includes('Anna'));
  assert.match(annaZeile, /"Anni"/);
  // Anführungszeichen im Text müssen verdoppelt werden, sonst zerfällt die Tabelle
  assert.match(annaZeile, /""Endstation""/);

  const marcZeile = zeilen.find((z) => z.startsWith('"Marc"'));
  assert.equal(marcZeile, '"Marc";"";""', 'wer nichts ausgefüllt hat, bekommt leere Felder');
});

test('Kommentare und Zitate als CSV, ohne Verfasser', async (t) => {
  const u = await volleStufe(t);
  const daten = u.kern.ausgabe.abiDaten(u.m, u.s);

  const kommentare = u.kern.ausgabe.beitraegeCsv(daten.kommentare, 'Über wen');
  assert.match(kommentare, /"Über wen";"Text"/);
  assert.match(kommentare, /"Anna";"Immer gut gelaunt\."/);
  assert.equal(/Ben";"Immer gut gelaunt/.test(kommentare), false);

  // Nirgends darf stehen, wer etwas geschrieben hat
  const alles = JSON.stringify(daten);
  assert.equal(alles.includes('autor'), false);
  assert.match(daten.hinweis, /anonym/);

  const zitate = u.kern.ausgabe.beitraegeCsv(daten.zitate, 'Von wem');
  assert.match(zitate, /"Herr Haag";"Wer denkt er hat 15 Punkte\?"/);
});

test('Umfragen als CSV mit Ergebnis', async (t) => {
  const u = await volleStufe(t);
  const csv = u.kern.ausgabe.umfragenCsv(u.kern.ausgabe.abiDaten(u.m, u.s));
  assert.match(csv, /"Umfrage";"Name";"Stimmen"/);
  assert.match(csv, /"Wer kommt am häufigsten zu spät\?";"Ben";"2"/);
});

test('Druckbare HTML-Fassung, nach Person sortiert', async (t) => {
  const u = await volleStufe(t);
  const html = u.kern.ausgabe.abiHtml(u.kern.ausgabe.abiDaten(u.m, u.s));

  assert.match(html, /<h1>Abizeitung Abi 2027<\/h1>/);
  assert.match(html, /<h2>Anna<\/h2>/);
  assert.match(html, /Immer gut gelaunt\./);
  assert.match(html, /<h2>Herr Haag<\/h2>/, 'Lehrerzitate bekommen einen eigenen Abschnitt');
  assert.match(html, /Wer kommt am häufigsten zu spät\?/);
});

test('HTML-Ausgabe kann kein Markup einschleusen', async (t) => {
  const u = await volleStufe(t);
  u.kern.abizeitung.beitragAnlegen(u.b, u.s, {
    typ: 'kommentar', ueberBenutzerId: u.a, text: '<script>alert(1)</script> & "Anführung"',
  });
  const html = u.kern.ausgabe.abiHtml(u.kern.ausgabe.abiDaten(u.m, u.s));
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;Anführung&quot;/);
});

test('Fotoarchiv enthält alle Bilder, nach Person geordnet, plus Übersicht', async (t) => {
  const u = await volleStufe(t);
  const { archiv, anzahl } = u.kern.ausgabe.fotoArchiv(u.m, u.s);
  assert.equal(anzahl, 2);

  const pfad = join(u.ordner, 'export.zip');
  writeFileSync(pfad, archiv);
  const inhalt = execFileSync('unzip', ['-l', pfad], { encoding: 'utf8' });
  assert.match(inhalt, /Fotos\/Anna\/001 Kursfahrt nach Berlin\.jpg/);
  assert.match(inhalt, /Fotos\/Ohne Zuordnung\/002\.jpg/, 'Bilder ohne Zuordnung stehen am Ende');
  assert.match(inhalt, /Fotos\/uebersicht\.csv/);
  assert.match(execFileSync('unzip', ['-t', pfad], { encoding: 'utf8' }), /No errors detected/);

  // Das Bild im Archiv ist unverändert
  const entpackt = execFileSync('unzip', ['-p', pfad, 'Fotos/Anna/001 Kursfahrt nach Berlin.jpg']);
  assert.ok(Buffer.from(entpackt).equals(JPEG));
});

test('Die Kasse als CSV mit deutschen Beträgen und Ständen', async (t) => {
  const u = await volleStufe(t);
  const csv = u.kern.ausgabe.finanzCsv(u.m, u.s);

  assert.match(csv, /"Datum";"Art";"Topf";"Betrag in Euro"/);
  assert.match(csv, /"2026-09-01";"Einnahme";"Bar";"250,00";"Kuchenverkauf";"Pausenverkauf; mit ""Spende"""/);
  assert.match(csv, /"Umbuchung"/);
  assert.match(csv, /"Stand Bar";"";"";"300,50"/);
  assert.match(csv, /"Stand gesamt";"";"";"1400,50"/);
});

test('Exportieren darf nur, wer es auch sehen darf', async (t) => {
  const u = await volleStufe(t);
  const ausgabe = u.kern.ausgabe;

  // Abizeitung: nur Redaktion und Admins
  assert.throws(() => ausgabe.abiDaten(u.a, u.s), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => ausgabe.fotoArchiv(u.a, u.s), fehlerCode('NUR_REDAKTION'));

  // Die Kasse darf jedes Mitglied herunterladen
  assert.ok(ausgabe.finanzCsv(u.a, u.s));

  // Fremde gar nichts
  const fremd = await u.kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  assert.throws(() => ausgabe.abiDaten(fremd.benutzer.id, u.s), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => ausgabe.finanzCsv(fremd.benutzer.id, u.s), fehlerCode('KEIN_ZUGRIFF'));

  // Nach der Ernennung zur Redaktion geht es
  rolleGeben(u.kern, u.m, u.s, u.a, 'abizeitung', 'leitung');
  assert.ok(ausgabe.abiDaten(u.a, u.s));
});

test('Entfernte Beiträge sind im Export nicht enthalten', async (t) => {
  const u = await volleStufe(t);
  const vorher = u.kern.ausgabe.abiDaten(u.m, u.s);
  const beitrag = u.kern.abizeitung.sammlung(u.m, u.s, 'kommentar').beitraege[0];

  u.kern.abizeitung.beitragEntfernen(u.m, u.s, beitrag.id);
  const nachher = u.kern.ausgabe.abiDaten(u.m, u.s);
  assert.equal(nachher.kommentare.length, vorher.kommentare.length - 1);
  assert.equal(JSON.stringify(nachher.kommentare).includes(beitrag.text), false);
});

test('Porträts landen im Archiv in einem eigenen Ordner', async (t) => {
  const u = await volleStufe(t);
  const namen = u.kern.stufen.mitgliederNamen(u.m, u.s).mitglieder;
  const anna = namen.find((x) => x.benutzername === 'Anna').benutzerId;
  u.kern.abizeitung.portraetHochladen(anna, u.s, { daten: JPEG });

  const { archiv, portraets } = u.kern.ausgabe.fotoArchiv(u.m, u.s);
  assert.equal(portraets, 1);
  const pfad = join(u.ordner, 'mit-portraet.zip');
  writeFileSync(pfad, archiv);
  const liste = execFileSync('unzip', ['-l', pfad], { encoding: 'utf8' });
  assert.match(liste, /Portraets\/Anna\.jpg/, 'nach dem Namen der Person benannt');
  assert.match(execFileSync('unzip', ['-t', pfad], { encoding: 'utf8' }), /No errors detected/);

  // Und stehen auch in der Übersicht
  const uebersicht = execFileSync('unzip', ['-p', pfad, 'Fotos/uebersicht.csv'], { encoding: 'utf8' });
  assert.match(uebersicht, /Porträt für den Steckbrief/);
});
