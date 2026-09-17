import express from 'express';
import { createReadStream } from 'node:fs';
import { ERLAUBTE_TYPEN, MAX_FOTO_BYTES } from '../kern/index.js';
import { routen, angemeldet, zahl } from './antworten.js';

// Bilder kommen roh im Anfragekörper an, nicht als Formular –
// das spart ein weiteres Paket und ist mit fetch() im Browser einfach zu senden.
const bildKoerper = express.raw({ type: ERLAUBTE_TYPEN, limit: MAX_FOTO_BYTES });

export function abizeitungRouten({ kern }) {
  const r = routen();
  const z = kern.abizeitung;
  const ids = (req) => [req.benutzer.id, zahl(req.params.stufeId)];
  const pfad = '/stufen/:stufeId/abizeitung';

  r.get(`${pfad}/uebersicht`, angemeldet, (req, res) => res.json(z.uebersicht(...ids(req))));
  r.put(`${pfad}/phase`, angemeldet, (req, res) => res.json(z.phaseSetzen(...ids(req), req.body?.phase)));
  r.put(`${pfad}/grenze`, angemeldet, (req, res) => res.json(z.maxProZielSetzen(...ids(req), req.body?.maxProZiel)));

  // Steckbriefe
  r.get(`${pfad}/fragen`, angemeldet, (req, res) => res.json(z.fragen(...ids(req))));
  r.post(`${pfad}/fragen`, angemeldet, (req, res) => res.status(201).json(z.frageAnlegen(...ids(req), req.body ?? {})));
  r.put(`${pfad}/fragen/:frageId`, angemeldet, (req, res) => {
    res.json(z.frageAendern(...ids(req), zahl(req.params.frageId), req.body ?? {}));
  });
  r.delete(`${pfad}/fragen/:frageId`, angemeldet, (req, res) => {
    res.json(z.frageLoeschen(...ids(req), zahl(req.params.frageId)));
  });
  r.get(`${pfad}/steckbriefe/:benutzerId`, angemeldet, (req, res) => {
    res.json(z.steckbrief(...ids(req), zahl(req.params.benutzerId)));
  });
  r.put(`${pfad}/steckbrief/:frageId`, angemeldet, (req, res) => {
    res.json(z.antwortSpeichern(...ids(req), zahl(req.params.frageId), req.body?.antwort));
  });
  r.get(`${pfad}/steckbrief-stand`, angemeldet, (req, res) => res.json(z.steckbriefStand(...ids(req))));

  // Lehrkräfte
  r.get(`${pfad}/lehrer`, angemeldet, (req, res) => res.json(z.lehrer(...ids(req))));
  r.post(`${pfad}/lehrer`, angemeldet, (req, res) => res.status(201).json(z.lehrerAnlegen(...ids(req), req.body ?? {})));
  r.put(`${pfad}/lehrer/:lehrerId`, angemeldet, (req, res) => {
    res.json(z.lehrerAendern(...ids(req), zahl(req.params.lehrerId), req.body ?? {}));
  });
  r.delete(`${pfad}/lehrer/:lehrerId`, angemeldet, (req, res) => {
    res.json(z.lehrerLoeschen(...ids(req), zahl(req.params.lehrerId)));
  });

  // Kommentare und Zitate
  r.post(`${pfad}/beitraege`, angemeldet, (req, res) => res.status(201).json(z.beitragAnlegen(...ids(req), req.body ?? {})));
  r.get(`${pfad}/beitraege/meine`, angemeldet, (req, res) => res.json(z.meineBeitraege(...ids(req))));
  r.get(`${pfad}/beitraege/ueber-mich`, angemeldet, (req, res) => res.json(z.ueberMich(...ids(req))));
  r.put(`${pfad}/beitraege/:beitragId`, angemeldet, (req, res) => {
    res.json(z.beitragAendern(...ids(req), zahl(req.params.beitragId), req.body ?? {}));
  });
  r.delete(`${pfad}/beitraege/:beitragId`, angemeldet, (req, res) => {
    res.json(z.beitragZurueckziehen(...ids(req), zahl(req.params.beitragId)));
  });
  r.post(`${pfad}/beitraege/:beitragId/melden`, angemeldet, (req, res) => {
    res.json(z.melden(...ids(req), zahl(req.params.beitragId), req.body?.grund));
  });

  // Moderation
  r.get(`${pfad}/meldungen`, angemeldet, (req, res) => res.json(z.meldungen(...ids(req))));
  r.post(`${pfad}/meldungen/:beitragId`, angemeldet, (req, res) => {
    res.json(z.meldungEntscheiden(...ids(req), zahl(req.params.beitragId), req.body?.entscheidung));
  });
  r.delete(`${pfad}/moderation/beitraege/:beitragId`, angemeldet, (req, res) => {
    res.json(z.beitragEntfernen(...ids(req), zahl(req.params.beitragId)));
  });
  r.get(`${pfad}/sammlung/:typ`, angemeldet, (req, res) => res.json(z.sammlung(...ids(req), req.params.typ)));

  // Fotos
  r.post(`${pfad}/fotos`, angemeldet, bildKoerper, (req, res) => {
    res.status(201).json(kern.abizeitung.fotoHochladen(...ids(req), {
      daten: Buffer.isBuffer(req.body) ? req.body : null,
      beschreibung: typeof req.query.beschreibung === 'string' ? req.query.beschreibung : '',
      ueberBenutzerId: zahl(req.query.ueberBenutzerId) || undefined,
      ueberLehrerId: zahl(req.query.ueberLehrerId) || undefined,
      ueberName: typeof req.query.ueberName === 'string' ? req.query.ueberName : undefined,
    }));
  });

  r.get(`${pfad}/fotos`, angemeldet, (req, res) => res.json(z.fotos(...ids(req))));

  // Porträt für den eigenen Steckbrief
  r.post(`${pfad}/portraet`, angemeldet, bildKoerper, (req, res) => {
    res.status(201).json(z.portraetHochladen(...ids(req), {
      daten: Buffer.isBuffer(req.body) ? req.body : null,
    }));
  });
  r.delete(`${pfad}/portraet`, angemeldet, (req, res) => res.json(z.portraetLoeschen(...ids(req))));

  r.get(`${pfad}/fotos/:beitragId/datei`, angemeldet, (req, res) => {
    const datei = z.fotoDatei(...ids(req), zahl(req.params.beitragId));
    res.set({
      'Content-Type': datei.typ,
      'Content-Length': String(datei.groesse),
      // Privat: Bilder gehören der Stufe und dürfen nicht in fremden Zwischenspeichern landen
      'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    });
    createReadStream(datei.pfad).on('error', (fehler) => res.destroy(fehler)).pipe(res);
  });

  // Umfragen
  r.get(`${pfad}/umfragen`, angemeldet, (req, res) => res.json(z.umfragen(...ids(req))));
  r.post(`${pfad}/umfragen`, angemeldet, (req, res) => res.status(201).json(z.umfrageAnlegen(...ids(req), req.body ?? {})));
  r.put(`${pfad}/umfragen/:umfrageId`, angemeldet, (req, res) => {
    res.json(z.umfrageSchliessen(...ids(req), zahl(req.params.umfrageId), req.body?.geschlossen));
  });
  r.delete(`${pfad}/umfragen/:umfrageId`, angemeldet, (req, res) => {
    res.json(z.umfrageLoeschen(...ids(req), zahl(req.params.umfrageId)));
  });
  r.post(`${pfad}/umfragen/:umfrageId/stimme`, angemeldet, (req, res) => {
    res.json(z.stimmen(...ids(req), zahl(req.params.umfrageId), req.body ?? {}));
  });

  return r;
}
