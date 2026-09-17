import { api, frage } from '../api.js';
import { el, euro, centAlsFeld, prozent, datum, zeitpunkt, heute, fehlerFeld, beiKlick, melden } from '../dom.js';
import { leitungsKarte } from './rollen.js';

const ART_TEXT = { einnahme: 'Einnahme', ausgabe: 'Ausgabe', umbuchung: 'Umbuchung' };
const TOPF_TEXT = { bar: 'Bar', konto: 'Konto' };

// Wie eine Buchung in der Liste erscheint: Vorzeichen und Farbe
function betragAnzeige(b) {
  if (b.art === 'umbuchung') {
    const richtung = b.topf === 'bar' ? 'Bar → Konto' : 'Konto → Bar';
    return { text: euro(b.betragCent), klasse: '', zusatz: richtung };
  }
  const plus = b.art === 'einnahme';
  return {
    text: (plus ? '+' : '−') + euro(b.betragCent).replace('-', ''),
    klasse: plus ? 'plus' : 'minus',
    zusatz: TOPF_TEXT[b.topf],
  };
}

function buchungsZeile(b, { darfBuchen, aufBearbeiten, aufLoeschen }) {
  const a = betragAnzeige(b);
  const beschriftung = b.beschreibung || b.kategorie || ART_TEXT[b.art];
  const unterzeile = [b.kategorie && b.beschreibung ? b.kategorie : null, a.zusatz, b.erfasser]
    .filter(Boolean).join(' · ');

  return el('tr', { klasse: b.geloeschtAm ? 'geloescht' : '' },
    el('td', {},
      el('div', { text: beschriftung }),
      el('div', { klasse: 'gedaempft', text: `${datum(b.datum)} · ${unterzeile}` }),
      b.geaendertAm ? el('div', { klasse: 'gedaempft', text: 'nachträglich geändert' }) : null),
    el('td', { klasse: `betrag ${a.klasse}`, text: a.text }),
    darfBuchen && !b.geloeschtAm
      ? el('td', { klasse: 'betrag' },
        el('div', { klasse: 'knopfreihe' },
          el('button', { klasse: 'klein', text: 'Ändern', onclick: () => aufBearbeiten(b) }),
          el('button', { klasse: 'klein gefahr', text: 'Löschen', onclick: () => aufLoeschen(b) })))
      : (darfBuchen ? el('td') : null));
}

// Formular zum Anlegen und Ändern einer Buchung
function buchungsFormular({ stufeId, buchung, kategorien, fertig, abbrechen }) {
  const ist = buchung ?? {};
  const fehler = fehlerFeld();

  const art = el('select', { name: 'art' },
    Object.entries(ART_TEXT).map(([wert, text]) =>
      el('option', { value: wert, text, selected: (ist.art ?? 'einnahme') === wert })));

  const topf = el('select', { name: 'topf' },
    Object.entries(TOPF_TEXT).map(([wert, text]) =>
      el('option', { value: wert, text, selected: (ist.topf ?? 'bar') === wert })));

  const topfLabel = el('label', {}, 'Topf', topf);
  const topfHinweis = el('span', { klasse: 'gedaempft' });
  topfLabel.append(topfHinweis);

  function topfTextSetzen() {
    const umbuchung = art.value === 'umbuchung';
    topfHinweis.textContent = umbuchung ? 'Aus welchem Topf geht das Geld?' : '';
    for (const option of topf.options) {
      option.textContent = umbuchung
        ? (option.value === 'bar' ? 'Bar → Konto' : 'Konto → Bar')
        : TOPF_TEXT[option.value];
    }
  }
  art.addEventListener('change', topfTextSetzen);
  topfTextSetzen();

  const betrag = el('input', {
    name: 'betrag', inputMode: 'decimal', placeholder: '12,50',
    value: ist.betragCent ? centAlsFeld(ist.betragCent) : '',
  });
  const datumFeld = el('input', { name: 'datum', type: 'date', value: ist.datum ?? heute() });
  const liste = el('datalist', { id: 'kategorienliste' },
    kategorien.map((k) => el('option', { value: k.name })));
  const kategorie = el('input', {
    name: 'kategorie', maxLength: 40, value: ist.kategorie ?? '',
    placeholder: 'z. B. Kuchenverkauf', list: 'kategorienliste',
  });
  const beschreibung = el('input', {
    name: 'beschreibung', maxLength: 200, value: ist.beschreibung ?? '', placeholder: 'Wofür genau?',
  });

  const speichern = el('button', { klasse: 'haupt', type: 'submit', text: buchung ? 'Änderung speichern' : 'Eintragen' });

  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(speichern, fehler, async () => {
        const daten = {
          art: art.value, topf: topf.value, betrag: betrag.value,
          kategorie: kategorie.value, beschreibung: beschreibung.value, datum: datumFeld.value,
        };
        const pfad = `/stufen/${stufeId}/finanzen/buchungen`;
        if (buchung) await api.put(`${pfad}/${buchung.id}`, daten);
        else await api.post(pfad, daten);
        melden(buchung ? 'Buchung geändert.' : 'Buchung eingetragen.');
        await fertig();
      });
    },
  },
    el('div', { klasse: 'reihe' }, el('label', {}, 'Art', art), topfLabel),
    el('div', { klasse: 'reihe' }, el('label', {}, 'Betrag in €', betrag), el('label', {}, 'Datum', datumFeld)),
    el('div', { klasse: 'reihe' }, el('label', {}, 'Kategorie', kategorie), el('label', {}, 'Beschreibung', beschreibung)),
    liste,
    fehler,
    el('div', { klasse: 'knopfreihe' }, speichern,
      abbrechen ? el('button', { type: 'button', text: 'Abbrechen', onclick: abbrechen }) : null));

  return el('section', { klasse: 'karte' },
    el('h2', { text: buchung ? 'Buchung ändern' : 'Neue Buchung' }), form);
}

function fortschritt(u) {
  if (u.zielCent <= 0) {
    return el('p', { klasse: 'gedaempft', text: 'Kein Zielbetrag festgelegt.' });
  }
  return el('div', {},
    el('div', { klasse: 'balken' }, el('div', { style: `width: ${Math.min(100, u.prozent)}%` })),
    el('div', { klasse: 'gedaempft', text: `${prozent(u.prozent)} % von ${euro(u.zielCent)} · noch ${euro(u.fehlendCent)}` }));
}

// Einfaches Liniendiagramm aus dem Verlauf
function verlaufsDiagramm(punkte, zielCent) {
  if (punkte.length < 2) return el('p', { klasse: 'gedaempft', text: 'Noch zu wenige Buchungen für einen Verlauf.' });

  const breite = 600, hoehe = 180, rand = 4;
  const werte = punkte.map((p) => p.gesamtCent);
  const max = Math.max(...werte, zielCent > 0 ? zielCent : 0, 1);
  const min = Math.min(...werte, 0);
  const spanne = max - min || 1;
  const x = (i) => rand + (i * (breite - 2 * rand)) / (punkte.length - 1);
  const y = (wert) => hoehe - rand - ((wert - min) / spanne) * (hoehe - 2 * rand);

  const svg = (tag, eigenschaften) => {
    const knoten = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, wert] of Object.entries(eigenschaften)) knoten.setAttribute(name, wert);
    return knoten;
  };

  const grafik = svg('svg', { viewBox: `0 0 ${breite} ${hoehe}`, class: 'verlauf', preserveAspectRatio: 'none' });
  if (zielCent > 0 && zielCent <= max) {
    grafik.append(svg('line', {
      x1: rand, x2: breite - rand, y1: y(zielCent), y2: y(zielCent),
      stroke: 'currentColor', 'stroke-dasharray': '4 4', 'stroke-opacity': '.35',
    }));
  }
  grafik.append(svg('polyline', {
    points: punkte.map((p, i) => `${x(i)},${y(p.gesamtCent)}`).join(' '),
    fill: 'none', stroke: 'var(--akzent)', 'stroke-width': '2',
    'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
  }));

  return el('div', {}, grafik,
    el('div', { klasse: 'gedaempft', text: `${datum(punkte[0].datum)} bis ${datum(punkte.at(-1).datum)}` }));
}

export async function uebersichtSeite(zustand) {
  const stufeId = zustand.stufe.id;
  const [u, verlauf] = await Promise.all([
    api.get(`/stufen/${stufeId}/finanzen/uebersicht${frage({ anzahl: 5 })}`),
    api.get(`/stufen/${stufeId}/finanzen/verlauf`),
  ]);

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('div', { klasse: 'gedaempft', text: 'Kassenstand gesamt' }),
      el('div', { klasse: 'stand-gross', text: euro(u.gesamtCent) }),
      fortschritt(u),
      el('div', { klasse: 'toepfe' },
        el('div', {}, el('div', { klasse: 'gedaempft', text: 'Bar' }), el('div', { klasse: 'topf-wert', text: euro(u.barCent) })),
        el('div', {}, el('div', { klasse: 'gedaempft', text: 'Konto' }), el('div', { klasse: 'topf-wert', text: euro(u.kontoCent) })))),

    el('section', { klasse: 'karte' },
      el('h2', { text: 'Verlauf' }),
      verlaufsDiagramm(verlauf.punkte, verlauf.zielCent)),

    el('section', { klasse: 'karte' },
      el('h2', { text: 'Ein- und Ausgaben gesamt' }),
      el('div', { klasse: 'toepfe' },
        el('div', {}, el('div', { klasse: 'gedaempft', text: 'Einnahmen' }),
          el('div', { klasse: 'topf-wert plus', text: euro(u.einnahmenCent) })),
        el('div', {}, el('div', { klasse: 'gedaempft', text: 'Ausgaben' }),
          el('div', { klasse: 'topf-wert minus', text: euro(u.ausgabenCent) })),
        el('div', {}, el('div', { klasse: 'gedaempft', text: 'Buchungen' }),
          el('div', { klasse: 'topf-wert', text: String(u.anzahlBuchungen) })))),

    el('section', { klasse: 'karte' },
      el('h2', { text: 'Letzte Buchungen' }),
      u.letzteBuchungen.length === 0
        ? el('p', { klasse: 'leer', text: 'Noch keine Buchungen eingetragen.' })
        : el('table', {}, el('tbody', {},
          u.letzteBuchungen.map((b) => buchungsZeile(b, { darfBuchen: false }))))));
}

export async function buchungenSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const filter = { art: '', topf: '', kategorie: '', suche: '' };

  const [ersteSeite, kategorienAntwort, uebersicht] = await Promise.all([
    api.get(`/stufen/${stufeId}/finanzen/buchungen${frage({ limit: 50 })}`),
    api.get(`/stufen/${stufeId}/finanzen/kategorien`),
    api.get(`/stufen/${stufeId}/finanzen/uebersicht${frage({ anzahl: 0 })}`),
  ]);

  const darfBuchen = uebersicht.darfBuchen;
  const kategorien = kategorienAntwort.kategorien;
  const seite = el('div');
  const formularPlatz = el('div');
  const tabellenKoerper = el('tbody');
  const mehrPlatz = el('div', { klasse: 'knopfreihe' });
  const fehler = fehlerFeld();

  function formularZeigen(buchung) {
    formularPlatz.replaceChildren(buchungsFormular({
      stufeId, buchung, kategorien,
      fertig: neuZeichnen,
      abbrechen: buchung ? () => formularZeigen(null) : null,
    }));
    if (buchung) formularPlatz.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function loeschen(b) {
    const beschriftung = b.beschreibung || b.kategorie || ART_TEXT[b.art];
    if (!confirm(`Buchung "${beschriftung}" über ${euro(b.betragCent)} wirklich löschen?\n\nSie bleibt im Protokoll sichtbar.`)) return;
    try {
      await api.delete(`/stufen/${stufeId}/finanzen/buchungen/${b.id}`);
      melden('Buchung gelöscht.');
      await neuZeichnen();
    } catch (f) {
      fehler.textContent = f.message;
      fehler.hidden = false;
    }
  }

  function zeilenAnhaengen(buchungen) {
    for (const b of buchungen) {
      tabellenKoerper.append(buchungsZeile(b, { darfBuchen, aufBearbeiten: formularZeigen, aufLoeschen: loeschen }));
    }
    mehrPlatz.replaceChildren();
    const letzte = buchungen.at(-1);
    if (buchungen.length === 50 && letzte) {
      const mehr = el('button', {
        text: 'Ältere laden',
        onclick: () => beiKlick(mehr, fehler, async () => {
          const naechste = await api.get(`/stufen/${stufeId}/finanzen/buchungen${frage({
            ...filter, limit: 50, vorDatum: letzte.datum, vorId: letzte.id,
          })}`);
          zeilenAnhaengen(naechste.buchungen);
        }),
      });
      mehrPlatz.append(mehr);
    }
  }

  async function neuFiltern() {
    const antwort = await api.get(`/stufen/${stufeId}/finanzen/buchungen${frage({ ...filter, limit: 50 })}`);
    tabellenKoerper.replaceChildren();
    if (antwort.buchungen.length === 0) {
      tabellenKoerper.append(el('tr', {}, el('td', { colSpan: 3, klasse: 'leer', text: 'Keine Buchungen gefunden.' })));
      mehrPlatz.replaceChildren();
      return;
    }
    zeilenAnhaengen(antwort.buchungen);
  }

  const auswahl = (name, standardText, werte) => el('select', {
    onchange: (e) => { filter[name] = e.target.value; neuFiltern(); },
  }, el('option', { value: '', text: standardText }),
    werte.map(([wert, text]) => el('option', { value: wert, text })));

  let sucheZeit = null;
  const suchfeld = el('input', {
    type: 'search', placeholder: 'Suchen…', maxLength: 100,
    oninput: (e) => {
      filter.suche = e.target.value;
      clearTimeout(sucheZeit);
      sucheZeit = setTimeout(neuFiltern, 300);
    },
  });

  if (darfBuchen) formularZeigen(null);
  zeilenAnhaengen(ersteSeite.buchungen);
  if (ersteSeite.buchungen.length === 0) {
    tabellenKoerper.append(el('tr', {}, el('td', { colSpan: 3, klasse: 'leer', text: 'Noch keine Buchungen eingetragen.' })));
  }

  seite.append(
    formularPlatz,
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Alle Buchungen' }),
      el('div', { klasse: 'filter' },
        auswahl('art', 'Alle Arten', Object.entries(ART_TEXT)),
        auswahl('topf', 'Bar und Konto', Object.entries(TOPF_TEXT)),
        auswahl('kategorie', 'Alle Kategorien', kategorien.map((k) => [k.name, `${k.name} (${k.anzahl})`])),
        suchfeld),
      fehler,
      el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { text: 'Buchung' }),
          el('th', { klasse: 'betrag', text: 'Betrag' }),
          darfBuchen ? el('th', {}) : null)),
        tabellenKoerper),
      mehrPlatz),
    kategorien.length > 0
      ? el('section', { klasse: 'karte' },
        el('h2', { text: 'Nach Kategorie' }),
        el('table', {}, el('tbody', {},
          kategorien.map((k) => el('tr', {},
            el('td', {}, el('div', { text: k.name }), el('div', { klasse: 'gedaempft', text: `${k.anzahl} Buchungen` })),
            el('td', {
              klasse: `betrag ${k.saldoCent >= 0 ? 'plus' : 'minus'}`,
              text: (k.saldoCent >= 0 ? '+' : '−') + euro(k.saldoCent).replace('-', ''),
            }))))))
      : null);

  return seite;
}

export async function einstellungenSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const u = await api.get(`/stufen/${stufeId}/finanzen/uebersicht${frage({ anzahl: 0 })}`);
  const fehler = fehlerFeld();

  const leitung = await leitungsKarte(zustand, 'finanzen', u.istLeitung, neuZeichnen);

  if (!u.istLeitung) {
    return el('div', {},
      el('section', { klasse: 'karte' },
        el('h2', { text: 'Einstellungen' }),
        el('p', { klasse: 'gedaempft', text: 'Ziel und Anfangsbestände ändert nur die Finanzleitung.' })),
      leitung);
  }

  const ziel = el('input', { inputMode: 'decimal', value: centAlsFeld(u.zielCent) });
  const startBar = el('input', { inputMode: 'decimal', value: centAlsFeld(u.startBarCent) });
  const startKonto = el('input', { inputMode: 'decimal', value: centAlsFeld(u.startKontoCent) });

  const speichern = el('button', {
    klasse: 'haupt', type: 'submit', text: 'Speichern',
  });

  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(speichern, fehler, async () => {
        await api.put(`/stufen/${stufeId}/finanzen/einstellungen`, {
          ziel: ziel.value, startBar: startBar.value, startKonto: startKonto.value,
        });
        melden('Gespeichert.');
        await neuZeichnen();
      });
    },
  },
    el('label', {}, 'Zielbetrag in €', ziel,
      el('span', { klasse: 'gedaempft', text: '0 bedeutet: kein Ziel anzeigen.' })),
    el('div', { klasse: 'reihe' },
      el('label', {}, 'Anfangsbestand Bar in €', startBar),
      el('label', {}, 'Anfangsbestand Konto in €', startKonto)),
    el('p', { klasse: 'gedaempft', text: 'Die Anfangsbestände sind der Stand, bevor ihr angefangen habt, hier Buchungen einzutragen.' }),
    fehler,
    speichern);

  return el('div', {},
    el('section', { klasse: 'karte' }, el('h2', { text: 'Ziel und Anfangsbestände' }), form),
    leitung,
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Kasse herunterladen' }),
      el('div', { klasse: 'download' },
        el('a', {
          href: `/api/stufen/${stufeId}/finanzen/export/buchungen.csv`,
          download: '',
          text: 'Alle Buchungen (CSV)',
        }),
        el('div', { klasse: 'gedaempft', text: 'Mit Ständen am Ende. Öffnet sich in Excel und LibreOffice.' }))));
}

export async function protokollSeite(zustand) {
  const stufeId = zustand.stufe.id;
  const antwort = await api.get(`/stufen/${stufeId}/protokoll${frage({ modul: 'finanzen', limit: 100 })}`);

  const TEXTE = {
    buchung_angelegt: 'Buchung eingetragen',
    buchung_geaendert: 'Buchung geändert',
    buchung_geloescht: 'Buchung gelöscht',
    einstellungen_geaendert: 'Ziel oder Anfangsbestände geändert',
  };

  function beschreibung(e) {
    const d = e.details ?? {};
    if (e.aktion === 'buchung_geaendert' && d.aenderungen) {
      return Object.entries(d.aenderungen).map(([feld, wert]) => {
        const alt = feld === 'betragCent' ? euro(wert.von) : wert.von;
        const neu = feld === 'betragCent' ? euro(wert.zu) : wert.zu;
        return `${feld.replace('Cent', '')}: ${alt || '–'} → ${neu || '–'}`;
      }).join(', ');
    }
    if (d.betragCent !== undefined) {
      return [ART_TEXT[d.art], euro(d.betragCent), d.beschreibung].filter(Boolean).join(' · ');
    }
    return '';
  }

  return el('section', { klasse: 'karte' },
    el('h2', { text: 'Was wurde wann geändert' }),
    el('p', { klasse: 'gedaempft', text: 'Jede Änderung an der Kasse wird mit Namen und Zeit festgehalten. Das können alle in der Stufe einsehen.' }),
    antwort.eintraege.length === 0
      ? el('p', { klasse: 'leer', text: 'Noch nichts passiert.' })
      : el('table', {}, el('tbody', {},
        antwort.eintraege.map((e) => el('tr', {},
          el('td', {},
            el('div', { text: TEXTE[e.aktion] ?? e.aktion }),
            el('div', { klasse: 'gedaempft', text: beschreibung(e) }),
            el('div', { klasse: 'gedaempft', text: `${e.akteur ?? 'Unbekannt'} · ${zeitpunkt(e.zeit)}` })))))));
}
