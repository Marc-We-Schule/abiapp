// Startet die App und ergänzt den SQLite-Schalter, falls dieses Node ihn braucht.
// Eigentlich gestartet wird server/index.js.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sqliteSchalter } from '../werkzeuge/sqlite-schalter.js';

const echteApp = fileURLToPath(new URL('./index.js', import.meta.url));
const schalter = sqliteSchalter();

if (schalter.length === 0) {
  // Nichts nötig: die App direkt in diesem Prozess laden
  await import('./index.js');
} else {
  const kind = spawn(process.execPath, [...schalter, echteApp, ...process.argv.slice(2)], { stdio: 'inherit' });
  // Signale weiterreichen, damit pm2 stop und Strg+C weiterhin sauber beenden
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => kind.kill(signal));
  kind.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
}
