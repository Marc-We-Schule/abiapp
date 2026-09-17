import { KernFehler } from '../kern/index.js';
import { routen, angemeldet, begrenzt } from './antworten.js';
import { sitzungsCookieSetzen, sitzungsCookieLoeschen } from './cookies.js';

const nameSchluessel = (name) => (typeof name === 'string' ? name.trim().toLowerCase().slice(0, 50) : '');

export function kontoRouten({ kern, cookieSicher, limiter }) {
  const r = routen();

  // Neue Sitzung setzen und eine evtl. vorhandene alte auf diesem Gerät beenden
  function sitzungWechseln(req, res, token) {
    if (req.token) kern.konten.abmelden(req.token);
    sitzungsCookieSetzen(res, token, cookieSicher);
  }

  function neuesKontoZaehlen(req, res) {
    const sekunden = limiter.neueKontenProIp.wartezeit(req.ip);
    if (sekunden > 0) {
      res.set('Retry-After', String(sekunden));
      throw new KernFehler('ZU_VIELE_VERSUCHE', 429, 'Von diesem Netzwerk wurden gerade zu viele Konten angelegt.');
    }
    limiter.neueKontenProIp.zaehlen(req.ip);
  }

  r.get('/ich', (req, res) => {
    if (!req.benutzer) return res.json({ benutzer: null, stufen: [] });
    res.json({ benutzer: req.benutzer, stufen: kern.stufen.meineStufen(req.benutzer.id) });
  });

  r.post('/konto/registrieren', async (req, res) => {
    neuesKontoZaehlen(req, res);
    const { benutzername, passwort } = req.body ?? {};
    const { benutzer, token } = await kern.konten.registrieren({ benutzername, passwort });
    sitzungWechseln(req, res, token);
    res.status(201).json({ benutzer });
  });

  r.post('/anmelden', async (req, res) => {
    const { benutzername, passwort } = req.body ?? {};
    const name = nameSchluessel(benutzername);
    const { benutzer, token } = await begrenzt(res,
      [[limiter.anmeldungProName, name], [limiter.fehlversucheProIp, req.ip]],
      ['ANMELDUNG_FEHLGESCHLAGEN'],
      () => kern.konten.anmelden({ benutzername, passwort }));
    limiter.anmeldungProName.zuruecksetzen(name);
    sitzungWechseln(req, res, token);
    res.json({ benutzer, stufen: kern.stufen.meineStufen(benutzer.id) });
  });

  r.post('/abmelden', (req, res) => {
    if (req.token) kern.konten.abmelden(req.token);
    sitzungsCookieLoeschen(res, cookieSicher);
    res.json({ ok: true });
  });

  r.post('/konto/passwort', angemeldet, async (req, res) => {
    const { altesPasswort, neuesPasswort } = req.body ?? {};
    const benutzer = await begrenzt(res,
      [[limiter.anmeldungProName, `konto:${req.benutzer.id}`]],
      ['ALTES_PASSWORT_FALSCH'],
      () => kern.konten.passwortSetzen(req.benutzer.id, { altesPasswort, neuesPasswort, aktuellerToken: req.token }));
    res.json({ benutzer });
  });

  r.post('/konto/loeschen', angemeldet, async (req, res) => {
    const ergebnis = await kern.konten.kontoLoeschen(req.benutzer.id, req.body ?? {});
    sitzungsCookieLoeschen(res, cookieSicher);
    res.json(ergebnis);
  });

  r.post('/konto/andere-geraete-abmelden', angemeldet, (req, res) => {
    kern.konten.andereGeraeteAbmelden(req.benutzer.id, req.token);
    res.json({ ok: true });
  });

  r.post('/reset', async (req, res) => {
    const { benutzername, code, neuesPasswort } = req.body ?? {};
    const { benutzer, token } = await begrenzt(res,
      [[limiter.anmeldungProName, `reset:${nameSchluessel(benutzername)}`], [limiter.fehlversucheProIp, req.ip]],
      ['RESET_UNGUELTIG'],
      () => kern.stufen.resetEinloesen({ benutzername, code, neuesPasswort }));
    sitzungWechseln(req, res, token);
    res.json({ benutzer, stufen: kern.stufen.meineStufen(benutzer.id) });
  });

  return { router: r, neuesKontoZaehlen, sitzungWechseln };
}
