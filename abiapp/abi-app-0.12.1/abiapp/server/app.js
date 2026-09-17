import express from 'express';
import { KernFehler, ERLAUBTE_TYPEN as BILD_TYPEN } from './kern/index.js';
import { fehlerSenden, fange } from './web/antworten.js';
import { cookiesLesen, sitzungsCookieLoeschen, COOKIE_NAME } from './web/cookies.js';
import { erstelleLimiter } from './web/limiter.js';
import { kontoRouten } from './web/konto.js';
import { stufenRouten } from './web/stufen.js';
import { finanzRouten } from './web/finanzen.js';
import { abizeitungRouten } from './web/abizeitung.js';
import { exportRouten } from './web/export.js';

const MINUTE = 60_000;

// Großzügig gewählt, weil in der Schule alle über dieselbe IP ins Internet gehen
export const STANDARD_LIMITS = Object.freeze({
  anmeldungProName: { max: 10, fensterMs: 15 * MINUTE },  // Fehlversuche pro Benutzername
  fehlversucheProIp: { max: 100, fensterMs: 15 * MINUTE }, // Fehlversuche (Login, Code, Reset) pro IP
  neueKontenProIp: { max: 300, fensterMs: 60 * MINUTE },   // neue Konten pro IP
});

const CSP = [
  "default-src 'self'", "img-src 'self' data:", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export function erstelleApp({
  kern, cookieSicher = true, origin = null, limits = {}, oeffentlichOrdner = null, jetzt = Date.now,
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback'); // echte Besucher-IP kommt von Nginx über X-Forwarded-For

  const grenzen = { ...STANDARD_LIMITS, ...limits };
  const limiter = Object.fromEntries(
    Object.entries(grenzen).map(([name, g]) => [name, erstelleLimiter({ ...g, jetzt })]));
  const ctx = { kern, cookieSicher, limiter };

  app.use(fange((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': CSP,
    });
    next();
  }));

  // Schutz vor Anfragen fremder Seiten: Änderungen nur als JSON und nur von der eigenen Adresse.
  // Wichtig, weil SameSite-Cookies andere Seiten unter *.mwermke.de NICHT als fremd ansehen.
  app.use('/api', fange((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const herkunft = req.get('origin');
    if (origin && herkunft && herkunft !== origin) {
      return fehlerSenden(res, 403, 'FALSCHE_HERKUNFT', 'Anfrage von einer fremden Seite abgelehnt.');
    }
    const typ = (req.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    // Bild-Uploads schicken das Bild roh, alles andere muss JSON sein
    const istBild = BILD_TYPEN.includes(typ) && /\/(fotos|portraet)$/.test(req.path);
    if (typ !== 'application/json' && !istBild) {
      return fehlerSenden(res, 415, 'JSON_ERWARTET', 'Anfragen müssen als JSON gesendet werden.');
    }
    next();
  }));

  // JSON nur dort, wo kein Bild erwartet wird
  app.use('/api', (req, res, next) => (
    BILD_TYPEN.includes((req.get('content-type') ?? '').split(';')[0].trim().toLowerCase())
      ? next()
      : express.json({ limit: '10kb' })(req, res, next)));

  app.use('/api', fange((req, res, next) => {
    const token = cookiesLesen(req.get('cookie'))[COOKIE_NAME] ?? null;
    req.token = token;
    req.benutzer = token ? kern.konten.sitzungPruefen(token) : null;
    if (token && !req.benutzer) {
      req.token = null;
      sitzungsCookieLoeschen(res, cookieSicher);
    }
    next();
  }));

  const konto = kontoRouten(ctx);
  app.use('/api', konto.router);
  app.use('/api', stufenRouten(ctx, konto));
  app.use('/api', finanzRouten(ctx));
  app.use('/api', abizeitungRouten(ctx));
  app.use('/api', exportRouten(ctx));
  app.use('/api', fange((req, res) => fehlerSenden(res, 404, 'NICHT_GEFUNDEN', 'Diese API-Adresse gibt es nicht.')));

  if (oeffentlichOrdner) app.use(express.static(oeffentlichOrdner));

  // eslint-disable-next-line no-unused-vars
  app.use((fehler, req, res, next) => {
    // Ein Fehler kann hier zweimal ankommen: einmal von Express selbst und einmal
    // über fange(). Ist schon geantwortet, ist nichts mehr zu tun – sonst würde
    // Express die Stapelspur in die Logs schreiben, obwohl alles richtig lief.
    if (res.headersSent) return;
    if (fehler instanceof KernFehler) return fehlerSenden(res, fehler.status, fehler.code, fehler.message);
    if (fehler.type === 'entity.parse.failed') {
      return fehlerSenden(res, 400, 'JSON_UNGUELTIG', 'Die Anfrage enthält ungültiges JSON.');
    }
    if (fehler.type === 'entity.too.large') {
      return fehlerSenden(res, 413, 'ZU_GROSS', 'Die Anfrage ist zu groß.');
    }
    console.error(new Date().toISOString(), req.method, req.originalUrl, fehler);
    fehlerSenden(res, 500, 'SERVERFEHLER', 'Unerwarteter Fehler auf dem Server.');
  });

  return app;
}
