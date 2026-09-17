// Zeigt, welche Platzhalter in den Rechtstexten noch offen sind.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ordner = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'rechtliches');
let offen = 0;

for (const datei of readdirSync(ordner).filter((d) => d.endsWith('.html'))) {
  const zeilen = readFileSync(join(ordner, datei), 'utf8').split('\n');
  const treffer = [];
  zeilen.forEach((zeile, i) => {
    for (const m of zeile.matchAll(/\[\[([^\]]+)\]\]/g)) treffer.push(`  Zeile ${i + 1}: ${m[1]}`);
  });
  offen += treffer.length;
  console.log(`\n${datei}: ${treffer.length === 0 ? 'vollständig' : `${treffer.length} offen`}`);
  if (treffer.length > 0) console.log(treffer.join('\n'));
}

console.log(offen === 0
  ? '\nAlles ausgefüllt.'
  : `\nInsgesamt ${offen} offene Stellen. Was wohin gehört, steht in RECHTLICHES-AUSFUELLEN.md.`);
