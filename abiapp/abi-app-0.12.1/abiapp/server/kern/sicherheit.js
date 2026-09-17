import { scrypt, randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

// Aufwand pro Passwortprüfung. Höheres N macht das Durchprobieren geklauter
// Hashes teurer, kostet aber auch bei jeder echten Anmeldung Zeit und Speicher:
// N=65536 braucht rund 200 ms und 64 MB. Der Speicherbedarf ist 128 * r * N Byte,
// und node braucht dafür ein ausdrücklich erhöhtes maxmem.
const STANDARD_N = 65536;
// Nur für Tests herabsetzbar: Sonst dauert jeder Testlauf minutenlang, weil dabei
// hunderte Konten angelegt werden. Im Betrieb bleibt es bei der vollen Stärke.
function gewaehltesN() {
  const aus_umgebung = Number(process.env.ABI_SCRYPT_N);
  if (!Number.isSafeInteger(aus_umgebung) || aus_umgebung < 1024) return STANDARD_N;
  // Eine Zweierpotenz ist Pflicht, sonst lehnt scrypt den Wert ab
  return 2 ** Math.round(Math.log2(aus_umgebung));
}

export const N = gewaehltesN(), R = 8, P = 1;
const LAENGE = 64;
const MAXMEM = 256 * 1024 * 1024;

// Die Einstellungen stehen im Hash selbst. Deshalb lassen sich ältere,
// schwächere Hashes weiter prüfen – und beim nächsten Anmelden erneuern.
export const VOLLE_STAERKE = STANDARD_N;

export const istVeraltet = (gespeichert) => {
  if (typeof gespeichert !== 'string') return false;
  const [alg, n, r, p] = gespeichert.split('$');
  return alg === 'scrypt' && (Number(n) < N || Number(r) !== R || Number(p) !== P);
};

export async function passwortHashen(passwort) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(passwort.normalize('NFC'), salt, LAENGE, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function passwortVergleichen(passwort, gespeichert) {
  if (typeof gespeichert !== 'string') return false;
  const [alg, n, r, p, salt, hash] = gespeichert.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const werte = [Number(n), Number(r), Number(p)];
  // Unsinnige oder absurd hohe Werte aus der Datenbank nicht blind ausführen,
  // sonst ließe sich über einen manipulierten Eintrag der Server lahmlegen.
  if (!werte.every((w) => Number.isSafeInteger(w) && w > 0) || 128 * werte[1] * werte[0] > MAXMEM) return false;

  const erwartet = Buffer.from(hash, 'base64');
  if (erwartet.length === 0) return false;
  const ist = await scryptAsync(passwort.normalize('NFC'), Buffer.from(salt, 'base64'), erwartet.length, {
    N: werte[0], r: werte[1], p: werte[2], maxmem: MAXMEM,
  });
  return timingSafeEqual(ist, erwartet);
}

// Hash eines festen Passworts, damit "Benutzer existiert nicht" genauso lange dauert
let dummyHashPromise = null;
export function dummyHash() {
  dummyHashPromise ??= passwortHashen('kein-echtes-passwort');
  return dummyHashPromise;
}

export const tokenErzeugen = () => randomBytes(32).toString('base64url');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// Ohne verwechselbare Zeichen: kein I, L, O, 0, 1
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function codeErzeugen(laenge) {
  let code = '';
  for (let i = 0; i < laenge; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

// "abcd-efgh " -> "ABCDEFGH"
export const codeNormalisieren = (eingabe) =>
  (typeof eingabe === 'string' ? eingabe.slice(0, 40) : '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// "ABCDEFGH" -> "ABCD-EFGH"
export const codeFormatieren = (code) => code.replace(/(.{4})(?=.)/g, '$1-');
