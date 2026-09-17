// Führt die Tests aus und ergänzt den SQLite-Schalter, falls nötig.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sqliteSchalter } from './sqlite-schalter.js';

const wurzel = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dateien = readdirSync(join(wurzel, 'test'))
  .filter((d) => d.endsWith('.test.js'))
  .map((d) => join('test', d));

const ergebnis = spawnSync(
  process.execPath,
  [...sqliteSchalter(), '--test', '--no-warnings=ExperimentalWarning', ...dateien],
  {
    cwd: wurzel,
    stdio: 'inherit',
    // Schwächeres Hashing nur für den Testlauf – siehe server/kern/sicherheit.js
    env: { ...process.env, ABI_SCRYPT_N: process.env.ABI_SCRYPT_N ?? '4096' },
  });

process.exit(ergebnis.status ?? 1);
