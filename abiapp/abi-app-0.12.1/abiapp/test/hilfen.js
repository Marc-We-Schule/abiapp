import { erstelleKern } from '../server/kern/index.js';

export function testKern() {
  let zeit = new Date('2026-09-11T12:00:00Z');
  const kern = erstelleKern({ jetzt: () => zeit });
  const uhr = {
    vorspulen: (ms) => { zeit = new Date(zeit.getTime() + ms); },
  };
  return { kern, uhr };
}

export const STUNDE = 3_600_000;
export const TAG = 24 * STUNDE;

// Vergibt eine Rolle über Vorschlag und Annahme – so, wie es die App tut.
// Der Gründer hält zu Beginn in beiden Bereichen die vorläufige Leitung und
// darf deshalb vorschlagen.
export function rolleGeben(kern, akteurId, stufeId, zielId, modul, rolle) {
  const { vorschlag } = kern.stufen.rolleVorschlagen(akteurId, stufeId, zielId, modul, rolle);
  return kern.stufen.vorschlagBeantworten(zielId, stufeId, vorschlag.id, 'annehmen');
}

// Stufe mit Admin + zwei Zuschauern
export async function stufeMitMitgliedern(kern) {
  const admin = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(admin.benutzer.id, { name: 'Abi 2027' });
  const anna = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Anna' });
  const ben = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Ben', passwort: 'benben123' });
  return { admin, stufe, beitrittscode, anna, ben };
}
