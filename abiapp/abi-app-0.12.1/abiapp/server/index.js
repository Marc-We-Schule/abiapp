import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { erstelleKern } from './kern/index.js';
import { erstelleApp } from './app.js';

const wurzel = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Version mitloggen, damit bei Problemen klar ist, was läuft
const EXPRESS_VERSION = createRequire(import.meta.url)('express/package.json').version;
const produktion = process.env.NODE_ENV === 'production';

const PORT = Number(process.env.PORT ?? 3010);
const HOST = process.env.HOST ?? '127.0.0.1';
const DB_PFAD = resolve(wurzel, process.env.DB_PFAD ?? 'daten/abi.db');
const ORIGIN = process.env.ORIGIN ?? null;

mkdirSync(dirname(DB_PFAD), { recursive: true });
// Bilder liegen neben der Datenbank, nicht im öffentlichen Ordner:
// sie sollen nur über die API und nur für Mitglieder der Stufe erreichbar sein.
const FOTO_ORDNER = resolve(wurzel, process.env.FOTO_ORDNER ?? 'daten/fotos');
mkdirSync(FOTO_ORDNER, { recursive: true });

const kern = erstelleKern({ dbPfad: DB_PFAD, fotoOrdner: FOTO_ORDNER });
const app = erstelleApp({
  kern,
  cookieSicher: produktion, // lokal über http:// ohne "Secure", sonst würde der Browser das Cookie ignorieren
  origin: ORIGIN,
  oeffentlichOrdner: resolve(wurzel, 'public'),
});

function aufraeumen() {
  const sitzungen = kern.konten.abgelaufeneSitzungenLoeschen();
  const resets = kern.stufen.abgelaufeneResetCodesLoeschen();
  const vorschlaege = kern.stufen.abgelaufeneVorschlaegeLoeschen();
  if (sitzungen || resets || vorschlaege) {
    console.log(`Aufgeräumt: ${sitzungen} Sitzungen, ${resets} Reset-Codes, ${vorschlaege} Vorschläge`);
  }
}
aufraeumen();
setInterval(aufraeumen, 24 * 3_600_000).unref();

// Letzte Absicherung: ein einzelner Fehler darf den Server nie beenden.
// Sonst wären für alle anderen auch die Seiten weg.
process.on('unhandledRejection', (fehler) => {
  console.error(new Date().toISOString(), 'Unbehandelte Zusage (Server läuft weiter):', fehler);
});
process.on('uncaughtException', (fehler) => {
  console.error(new Date().toISOString(), 'Unerwarteter Fehler (Server läuft weiter):', fehler);
});

const server = app.listen(PORT, HOST, () => {
  // Den tatsächlichen Port ausgeben – mit PORT=0 sucht sich Node einen freien
  const port = server.address().port;
  console.log(`Abi-App läuft auf http://${HOST}:${port} (DB: ${DB_PFAD}, ${produktion ? 'Produktion' : 'Entwicklung'})`);
  console.log(`Node ${process.version}, Express ${EXPRESS_VERSION}`);
});

server.on('error', (fehler) => {
  console.error(fehler.code === 'EADDRINUSE' ? `Port ${PORT} ist schon belegt.` : fehler);
  process.exit(1);
});

function beenden() {
  server.close(() => {
    kern.schliessen();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', beenden);
process.on('SIGTERM', beenden);
