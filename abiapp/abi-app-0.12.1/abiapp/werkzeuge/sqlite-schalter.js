// Ob node:sqlite den Schalter --experimental-sqlite braucht, hängt von der
// Node-Fassung und davon ab, wie sie gebaut wurde: Auf manchen Servern ist das
// Modul ohne Schalter nicht da, auf neueren Fassungen ist der Schalter überflüssig
// und könnte irgendwann ganz verschwinden. Deshalb wird es einmal ausprobiert,
// statt den Schalter fest einzutragen.
import { spawnSync } from 'node:child_process';

export function sqliteSchalter() {
  const ohne = spawnSync(process.execPath, ['-e', 'require("node:sqlite")'], { stdio: 'ignore' });
  if (ohne.status === 0) return [];

  const mit = spawnSync(process.execPath, ['--experimental-sqlite', '-e', 'require("node:sqlite")'], { stdio: 'ignore' });
  if (mit.status === 0) return ['--experimental-sqlite'];

  console.error(`
Dieses Node kann node:sqlite nicht laden, auch nicht mit --experimental-sqlite.
Nötig ist Node 22.13 oder neuer. Vorhanden: ${process.version} (${process.execPath}).
Prüfe die Installation oder melde dich mit dieser Ausgabe.
`.trim());
  process.exit(1);
}
