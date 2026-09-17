import { randomBytes } from 'node:crypto';

// Erlaubte Bildformate mit ihren Erkennungsmerkmalen am Dateianfang.
// Auf die Endung oder den mitgeschickten Typ ist kein Verlass – beides kann
// jeder frei setzen. Deshalb wird der Dateiinhalt selbst geprüft.
const FORMATE = [
  {
    typ: 'image/jpeg',
    endung: 'jpg',
    passt: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    typ: 'image/png',
    endung: 'png',
    passt: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    typ: 'image/webp',
    endung: 'webp',
    passt: (b) => b.length > 12
      && b.subarray(0, 4).toString('latin1') === 'RIFF'
      && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  {
    typ: 'image/heic',
    endung: 'heic',
    // iPhone-Fotos: "ftyp" an Position 4, dahinter heic/heif/mif1
    passt: (b) => b.length > 12
      && b.subarray(4, 8).toString('latin1') === 'ftyp'
      && ['heic', 'heix', 'heif', 'mif1', 'msf1'].includes(b.subarray(8, 12).toString('latin1')),
  },
];

export const ERLAUBTE_TYPEN = Object.freeze(FORMATE.map((f) => f.typ));

export function formatErkennen(daten) {
  if (!Buffer.isBuffer(daten) || daten.length === 0) return null;
  return FORMATE.find((f) => f.passt(daten)) ?? null;
}

// Zufälliger Dateiname – niemals der vom Hochladenden gewählte,
// sonst könnte man über den Namen aus dem Ordner ausbrechen.
export const dateinameErzeugen = (endung) => `${randomBytes(16).toString('hex')}.${endung}`;

// Zusätzliche Absicherung beim Lesen: nur genau dieses Muster wird akzeptiert
export const dateinameGueltig = (name) => typeof name === 'string' && /^[0-9a-f]{32}\.[a-z]{3,4}$/.test(name);
