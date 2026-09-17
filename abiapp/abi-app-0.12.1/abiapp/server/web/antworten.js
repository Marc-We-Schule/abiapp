import { Router } from 'express';
import { KernFehler } from '../kern/index.js';

// Fängt Fehler aus einer Route ab und gibt sie an die Fehlerbehandlung weiter.
// Express kann das ab Version 5 selbst, aber nur bei passender Version und
// Node-Fassung. Ohne diese Absicherung beendet ein einziger Fehler – etwa ein
// falsches Passwort – den ganzen Serverprozess.
export const fange = (aufgabe) => (
  typeof aufgabe !== 'function' ? aufgabe : function (req, res, next) {
    try {
      const ergebnis = aufgabe.call(this, req, res, next);
      // Wichtig: then(undefined, next) gibt ein ERLEDIGTES Versprechen zurück.
      // Gäbe man das ursprüngliche zurück, würde Express denselben Fehler ein
      // zweites Mal einsammeln und ihn samt Stapelspur in die Logs schreiben.
      if (ergebnis && typeof ergebnis.then === 'function') return ergebnis.then(undefined, next);
      return undefined;
    } catch (fehler) {
      next(fehler);
      return undefined;
    }
  });

// Router, dessen Routen automatisch über fange() laufen
export function routen() {
  const router = Router();
  for (const methode of ['get', 'post', 'put', 'delete', 'patch', 'all', 'use']) {
    const original = router[methode].bind(router);
    router[methode] = (...teile) => original(...teile.map(fange));
  }
  return router;
}

export function fehlerSenden(res, status, code, nachricht) {
  res.status(status).json({ fehler: { code, nachricht } });
}

export const angemeldet = (req, res, next) =>
  req.benutzer ? next() : next(new KernFehler('NICHT_ANGEMELDET', 401, 'Bitte melde dich an.'));

// URL-Parameter "12" -> 12, alles andere -> NaN (der Kern lehnt NaN ab)
export const zahl = (wert) => (typeof wert === 'string' && /^\d{1,15}$/.test(wert) ? Number(wert) : NaN);

// Führt eine Aktion aus, die bei bestimmten Fehlern als Fehlversuch zählt.
// pruefungen: [[limiter, schluessel], ...]
export async function begrenzt(res, pruefungen, zaehlendeFehler, aktion) {
  for (const [limiter, schluessel] of pruefungen) {
    const sekunden = limiter.wartezeit(schluessel);
    if (sekunden > 0) {
      res.set('Retry-After', String(sekunden));
      throw new KernFehler('ZU_VIELE_VERSUCHE', 429,
        `Zu viele Fehlversuche. Bitte warte etwa ${Math.ceil(sekunden / 60)} Minute(n).`);
    }
  }
  try {
    return await aktion();
  } catch (fehler) {
    if (fehler instanceof KernFehler && zaehlendeFehler.includes(fehler.code)) {
      for (const [limiter, schluessel] of pruefungen) limiter.zaehlen(schluessel);
    }
    throw fehler;
  }
}
