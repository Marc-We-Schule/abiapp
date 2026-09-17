import { KernFehler } from './fehler.js';
import { transaktion } from './db.js';
import {
  betragPruefen, betragAbNullPruefen, datumPruefen, textFeldPruefen, idPruefen,
} from './validierung.js';

export const ARTEN = Object.freeze(['einnahme', 'ausgabe', 'umbuchung']);
export const TOEPFE = Object.freeze(['bar', 'konto']);
export const MAX_KATEGORIE = 40;
export const MAX_BESCHREIBUNG = 200;
export const ZUKUNFT_TAGE = 365;

// Wirkung einer Buchung auf die beiden Töpfe.
// Umbuchung: topf ist der Topf, AUS dem das Geld geht – der Gesamtstand bleibt gleich.
export function wirkung({ art, topf, betrag_cent }) {
  if (art === 'einnahme') return topf === 'bar' ? [betrag_cent, 0] : [0, betrag_cent];
  if (art === 'ausgabe') return topf === 'bar' ? [-betrag_cent, 0] : [0, -betrag_cent];
  return topf === 'bar' ? [-betrag_cent, betrag_cent] : [betrag_cent, -betrag_cent];
}

export function erstelleFinanzen({ db, jetzt, stufen }) {
  const iso = () => jetzt().toISOString();
  const MODUL = 'finanzen';

  const q = {
    einstellungen: db.prepare('SELECT * FROM finanz_einstellungen WHERE stufe_id = ?'),
    einstellungenSetzen: db.prepare(`
      INSERT INTO finanz_einstellungen (stufe_id, ziel_cent, start_bar_cent, start_konto_cent, geaendert_am)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (stufe_id) DO UPDATE SET
        ziel_cent = excluded.ziel_cent,
        start_bar_cent = excluded.start_bar_cent,
        start_konto_cent = excluded.start_konto_cent,
        geaendert_am = excluded.geaendert_am`),

    buchungEinfuegen: db.prepare(`
      INSERT INTO buchungen (stufe_id, art, topf, betrag_cent, kategorie, beschreibung, datum, erfasst_von, erstellt_am)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    buchung: db.prepare("SELECT * FROM buchungen WHERE id = ? AND stufe_id = ?"),
    buchungMitNamen: db.prepare(`
      SELECT b.*, e.benutzername AS erfasser, l.benutzername AS loescher
      FROM buchungen b
      LEFT JOIN benutzer e ON e.id = b.erfasst_von
      LEFT JOIN benutzer l ON l.id = b.geloescht_von
      WHERE b.id = ? AND b.stufe_id = ?`),
    // Für Antworten nach außen – mit den Namen von Erfasser und Löscher
    buchungMitNamen: db.prepare(`
      SELECT b.*, e.benutzername AS erfasser, l.benutzername AS loescher
      FROM buchungen b
      LEFT JOIN benutzer e ON e.id = b.erfasst_von
      LEFT JOIN benutzer l ON l.id = b.geloescht_von
      WHERE b.id = ? AND b.stufe_id = ?`),
    buchungAendern: db.prepare(`
      UPDATE buchungen SET art = ?, topf = ?, betrag_cent = ?, kategorie = ?, beschreibung = ?, datum = ?, geaendert_am = ?
      WHERE id = ?`),
    buchungLoeschen: db.prepare('UPDATE buchungen SET geloescht_am = ?, geloescht_von = ? WHERE id = ?'),

    summen: db.prepare(`
      SELECT art, topf, SUM(betrag_cent) AS summe, COUNT(*) AS anzahl
      FROM buchungen WHERE stufe_id = ? AND geloescht_am IS NULL
      GROUP BY art, topf`),
    kategorien: db.prepare(`
      SELECT kategorie, COUNT(*) AS anzahl,
             SUM(CASE WHEN art = 'einnahme' THEN betrag_cent WHEN art = 'ausgabe' THEN -betrag_cent ELSE 0 END) AS saldo
      FROM buchungen WHERE stufe_id = ? AND geloescht_am IS NULL AND kategorie <> ''
      GROUP BY kategorie ORDER BY anzahl DESC, kategorie`),
    verlauf: db.prepare(`
      SELECT datum, art, topf, betrag_cent FROM buchungen
      WHERE stufe_id = ? AND geloescht_am IS NULL ORDER BY datum, id`),
  };

  // Filter werden hier zusammengebaut, damit nur geprüfte Werte in die Abfrage kommen
  function buchungenAbfragen(stufeId, { art, topf, kategorie, suche, vonDatum, bisDatum, limit, vorDatum, vorId, mitGeloeschten }) {
    const bedingungen = ['b.stufe_id = ?'];
    const werte = [stufeId];
    if (!mitGeloeschten) bedingungen.push('b.geloescht_am IS NULL');
    if (art !== undefined) { bedingungen.push('b.art = ?'); werte.push(artPruefen(art)); }
    if (topf !== undefined) { bedingungen.push('b.topf = ?'); werte.push(topfPruefen(topf)); }
    if (kategorie !== undefined) {
      bedingungen.push('b.kategorie = ?');
      werte.push(textFeldPruefen(kategorie, MAX_KATEGORIE, 'Kategorie'));
    }
    if (suche) {
      const text = textFeldPruefen(suche, 100, 'Suche');
      if (text) {
        bedingungen.push("(b.beschreibung LIKE ? ESCAPE '\\' OR b.kategorie LIKE ? ESCAPE '\\')");
        const muster = `%${text.replace(/[\\%_]/g, (z) => `\\${z}`)}%`;
        werte.push(muster, muster);
      }
    }
    if (vonDatum !== undefined) { bedingungen.push('b.datum >= ?'); werte.push(datumPruefen(vonDatum)); }
    if (bisDatum !== undefined) { bedingungen.push('b.datum <= ?'); werte.push(datumPruefen(bisDatum)); }
    // Weiterblättern: alles, was in der Sortierung (Datum, ID) nach der letzten Buchung kommt
    if (Number.isSafeInteger(vorId) && vorId > 0) {
      const datum = vorDatum === undefined ? null : datumPruefen(vorDatum);
      if (datum) {
        bedingungen.push('(b.datum < ? OR (b.datum = ? AND b.id < ?))');
        werte.push(datum, datum, vorId);
      } else {
        bedingungen.push('b.id < ?');
        werte.push(vorId);
      }
    }

    const anzahl = Math.min(Math.max(Number.isInteger(limit) ? limit : 50, 1), 500);
    const sql = `
      SELECT b.*, e.benutzername AS erfasser, l.benutzername AS loescher
      FROM buchungen b
      LEFT JOIN benutzer e ON e.id = b.erfasst_von
      LEFT JOIN benutzer l ON l.id = b.geloescht_von
      WHERE ${bedingungen.join(' AND ')}
      ORDER BY b.datum DESC, b.id DESC LIMIT ?`;
    return db.prepare(sql).all(...werte, anzahl);
  }

  // ---------- Rechte ----------

  // Buchen dürfen Finanzleitung und Bearbeiter. Stufen-Admins nicht:
  // Kasse und Stufenverwaltung sind bewusst getrennt.
  function darfBearbeiten(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    if (z.rollen[MODUL] !== 'leitung' && z.rollen[MODUL] !== 'bearbeiter') {
      throw new KernFehler('NUR_BEARBEITER', 403, 'Nur das Finanzkomitee darf Buchungen eintragen.');
    }
    return z;
  }

  // Ziel und Anfangsbestände ändert nur die Finanzleitung
  function darfLeiten(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    if (z.rollen[MODUL] !== 'leitung') {
      throw new KernFehler('NUR_FINANZLEITUNG', 403, 'Ziel und Anfangsbestände ändert nur die Finanzleitung.');
    }
    return z;
  }

  // ---------- Prüfungen ----------

  const artPruefen = (wert) => {
    if (!ARTEN.includes(wert)) {
      throw new KernFehler('ART_UNGUELTIG', 400, 'Art muss Einnahme, Ausgabe oder Umbuchung sein.');
    }
    return wert;
  };

  const topfPruefen = (wert) => {
    if (!TOEPFE.includes(wert)) {
      throw new KernFehler('TOPF_UNGUELTIG', 400, 'Topf muss "bar" oder "konto" sein.');
    }
    return wert;
  };

  function datumImRahmen(eingabe) {
    const datum = datumPruefen(eingabe);
    const grenze = new Date(jetzt().getTime() + ZUKUNFT_TAGE * 86_400_000).toISOString().slice(0, 10);
    if (datum > grenze) {
      throw new KernFehler('DATUM_ZU_WEIT', 400, 'Das Datum liegt mehr als ein Jahr in der Zukunft.');
    }
    return datum;
  }

  function felderPruefen(daten = {}) {
    return {
      art: artPruefen(daten.art),
      topf: topfPruefen(daten.topf),
      betragCent: betragPruefen(daten.betrag),
      kategorie: textFeldPruefen(daten.kategorie, MAX_KATEGORIE, 'Kategorie'),
      beschreibung: textFeldPruefen(daten.beschreibung, MAX_BESCHREIBUNG, 'Beschreibung'),
      datum: datumImRahmen(daten.datum ?? jetzt().toISOString().slice(0, 10)),
    };
  }

  // ---------- Darstellung ----------

  const buchungNachAussen = (b) => ({
    id: b.id,
    art: b.art,
    topf: b.topf,
    betragCent: b.betrag_cent,
    kategorie: b.kategorie,
    beschreibung: b.beschreibung,
    datum: b.datum,
    erfasser: b.erfasser ?? null,
    erstelltAm: b.erstellt_am,
    geaendertAm: b.geaendert_am,
    geloeschtAm: b.geloescht_am,
    geloeschtVon: b.loescher ?? null,
  });

  function einstellungenZeile(stufeId) {
    return q.einstellungen.get(stufeId)
      ?? { stufe_id: stufeId, ziel_cent: 0, start_bar_cent: 0, start_konto_cent: 0, geaendert_am: null };
  }

  // Stände werden IMMER neu berechnet, nie gespeichert – so können sie nicht auseinanderlaufen.
  function staende(stufeId) {
    const e = einstellungenZeile(stufeId);
    let bar = e.start_bar_cent;
    let konto = e.start_konto_cent;
    let einnahmen = 0;
    let ausgaben = 0;
    let anzahl = 0;

    for (const zeile of q.summen.all(stufeId)) {
      const [dBar, dKonto] = wirkung({ art: zeile.art, topf: zeile.topf, betrag_cent: zeile.summe });
      bar += dBar;
      konto += dKonto;
      anzahl += zeile.anzahl;
      if (zeile.art === 'einnahme') einnahmen += zeile.summe;
      if (zeile.art === 'ausgabe') ausgaben += zeile.summe;
    }

    const gesamt = bar + konto;
    return {
      barCent: bar,
      kontoCent: konto,
      gesamtCent: gesamt,
      zielCent: e.ziel_cent,
      // Bei Ziel 0 gibt es nichts zu erreichen; negative Stände zeigen 0 %
      prozent: e.ziel_cent > 0 ? Math.max(0, Math.round((gesamt / e.ziel_cent) * 1000) / 10) : null,
      fehlendCent: e.ziel_cent > 0 ? Math.max(0, e.ziel_cent - gesamt) : null,
      einnahmenCent: einnahmen,
      ausgabenCent: ausgaben,
      startBarCent: e.start_bar_cent,
      startKontoCent: e.start_konto_cent,
      anzahlBuchungen: anzahl,
    };
  }

  // ---------- Lesen ----------

  function uebersicht(akteurId, stufeId, { anzahlLetzte = 5 } = {}) {
    stufen.zugriff(akteurId, stufeId);
    const grenze = Math.min(Math.max(Number.isInteger(anzahlLetzte) ? anzahlLetzte : 5, 0), 50);
    return {
      ...staende(stufeId),
      darfBuchen: (() => {
        try { darfBearbeiten(akteurId, stufeId); return true; } catch { return false; }
      })(),
      istLeitung: (() => {
        try { darfLeiten(akteurId, stufeId); return true; } catch { return false; }
      })(),
      letzteBuchungen: grenze === 0 ? [] : buchungenAbfragen(stufeId, { limit: grenze }).map(buchungNachAussen),
    };
  }

  function buchungen(akteurId, stufeId, filter = {}) {
    stufen.zugriff(akteurId, stufeId);
    return { buchungen: buchungenAbfragen(stufeId, filter).map(buchungNachAussen) };
  }

  function kategorien(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return {
      kategorien: q.kategorien.all(stufeId).map((k) => ({
        name: k.kategorie, anzahl: k.anzahl, saldoCent: k.saldo,
      })),
    };
  }

  // Ein Punkt pro Tag mit Buchungen, plus Startpunkt – gut für ein Liniendiagramm
  function verlauf(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    const e = einstellungenZeile(stufeId);
    const zeilen = q.verlauf.all(stufeId);
    let bar = e.start_bar_cent;
    let konto = e.start_konto_cent;

    const punkte = [];
    const punktSchreiben = (datum) => {
      const letzter = punkte.at(-1);
      const punkt = { datum, barCent: bar, kontoCent: konto, gesamtCent: bar + konto };
      if (letzter && letzter.datum === datum) punkte[punkte.length - 1] = punkt;
      else punkte.push(punkt);
    };

    if (zeilen.length > 0) {
      const vortag = new Date(`${zeilen[0].datum}T00:00:00Z`);
      vortag.setUTCDate(vortag.getUTCDate() - 1);
      punktSchreiben(vortag.toISOString().slice(0, 10));
    }
    for (const zeile of zeilen) {
      const [dBar, dKonto] = wirkung(zeile);
      bar += dBar;
      konto += dKonto;
      punktSchreiben(zeile.datum);
    }
    return { punkte, zielCent: e.ziel_cent };
  }

  // ---------- Schreiben ----------

  function einstellungenSetzen(akteurId, stufeId, daten = {}) {
    darfLeiten(akteurId, stufeId);
    const alt = einstellungenZeile(stufeId);
    const neu = {
      ziel: daten.ziel === undefined ? alt.ziel_cent : betragAbNullPruefen(daten.ziel, 'Zielbetrag'),
      startBar: daten.startBar === undefined ? alt.start_bar_cent : betragAbNullPruefen(daten.startBar, 'Anfangsbestand Bar'),
      startKonto: daten.startKonto === undefined ? alt.start_konto_cent : betragAbNullPruefen(daten.startKonto, 'Anfangsbestand Konto'),
    };

    return transaktion(db, () => {
      q.einstellungenSetzen.run(stufeId, neu.ziel, neu.startBar, neu.startKonto, iso());
      const aenderungen = {};
      if (neu.ziel !== alt.ziel_cent) aenderungen.zielCent = { von: alt.ziel_cent, zu: neu.ziel };
      if (neu.startBar !== alt.start_bar_cent) aenderungen.startBarCent = { von: alt.start_bar_cent, zu: neu.startBar };
      if (neu.startKonto !== alt.start_konto_cent) aenderungen.startKontoCent = { von: alt.start_konto_cent, zu: neu.startKonto };
      if (Object.keys(aenderungen).length > 0) {
        stufen.protokollieren(stufeId, MODUL, 'einstellungen_geaendert', akteurId, null, aenderungen);
      }
      return staende(stufeId);
    });
  }

  function buchungAnlegen(akteurId, stufeId, daten = {}) {
    darfBearbeiten(akteurId, stufeId);
    const f = felderPruefen(daten);
    return transaktion(db, () => {
      const id = Number(q.buchungEinfuegen.run(
        stufeId, f.art, f.topf, f.betragCent, f.kategorie, f.beschreibung, f.datum, akteurId, iso()).lastInsertRowid);
      stufen.protokollieren(stufeId, MODUL, 'buchung_angelegt', akteurId, null,
        { buchungId: id, art: f.art, topf: f.topf, betragCent: f.betragCent, beschreibung: f.beschreibung });
      return { buchung: buchungNachAussen(q.buchungMitNamen.get(id, stufeId)), staende: staende(stufeId) };
    });
  }

  function buchungBearbeiten(akteurId, stufeId, buchungId, daten = {}) {
    darfBearbeiten(akteurId, stufeId);
    idPruefen(buchungId, 'Buchungs-ID');
    const alt = q.buchung.get(buchungId, stufeId);
    if (!alt) throw new KernFehler('BUCHUNG_NICHT_GEFUNDEN', 404, 'Diese Buchung gibt es nicht.');
    if (alt.geloescht_am) throw new KernFehler('BUCHUNG_GELOESCHT', 409, 'Diese Buchung wurde gelöscht.');

    // Nicht angegebene Felder bleiben, wie sie sind
    const f = felderPruefen({
      art: daten.art ?? alt.art,
      topf: daten.topf ?? alt.topf,
      betrag: daten.betrag ?? alt.betrag_cent / 100,
      kategorie: daten.kategorie ?? alt.kategorie,
      beschreibung: daten.beschreibung ?? alt.beschreibung,
      datum: daten.datum ?? alt.datum,
    });

    return transaktion(db, () => {
      const aenderungen = {};
      const vergleiche = [
        ['art', alt.art, f.art], ['topf', alt.topf, f.topf], ['betragCent', alt.betrag_cent, f.betragCent],
        ['kategorie', alt.kategorie, f.kategorie], ['beschreibung', alt.beschreibung, f.beschreibung],
        ['datum', alt.datum, f.datum],
      ];
      for (const [name, vorher, nachher] of vergleiche) {
        if (vorher !== nachher) aenderungen[name] = { von: vorher, zu: nachher };
      }
      if (Object.keys(aenderungen).length === 0) {
        return { buchung: buchungNachAussen(q.buchungMitNamen.get(buchungId, stufeId)), staende: staende(stufeId), geaendert: false };
      }
      q.buchungAendern.run(f.art, f.topf, f.betragCent, f.kategorie, f.beschreibung, f.datum, iso(), buchungId);
      stufen.protokollieren(stufeId, MODUL, 'buchung_geaendert', akteurId, null, { buchungId, aenderungen });
      return { buchung: buchungNachAussen(q.buchungMitNamen.get(buchungId, stufeId)), staende: staende(stufeId), geaendert: true };
    });
  }

  // Buchungen werden nie wirklich gelöscht, nur als gelöscht markiert
  function buchungLoeschen(akteurId, stufeId, buchungId) {
    darfBearbeiten(akteurId, stufeId);
    idPruefen(buchungId, 'Buchungs-ID');
    const alt = q.buchung.get(buchungId, stufeId);
    if (!alt) throw new KernFehler('BUCHUNG_NICHT_GEFUNDEN', 404, 'Diese Buchung gibt es nicht.');
    if (alt.geloescht_am) throw new KernFehler('BUCHUNG_GELOESCHT', 409, 'Diese Buchung wurde bereits gelöscht.');

    return transaktion(db, () => {
      q.buchungLoeschen.run(iso(), akteurId, buchungId);
      stufen.protokollieren(stufeId, MODUL, 'buchung_geloescht', akteurId, null, {
        buchungId, art: alt.art, topf: alt.topf, betragCent: alt.betrag_cent, beschreibung: alt.beschreibung,
      });
      return { geloescht: true, staende: staende(stufeId) };
    });
  }

  return {
    uebersicht, buchungen, kategorien, verlauf,
    einstellungenSetzen, buchungAnlegen, buchungBearbeiten, buchungLoeschen,
    staende, darfBearbeiten, darfLeiten,
  };
}
