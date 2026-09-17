import { api, ApiFehler } from './api.js';
import { el, leeren } from './dom.js';
import { startSeite, keineStufeSeite } from './seiten/start.js';
import { uebersichtSeite, buchungenSeite, einstellungenSeite, protokollSeite } from './seiten/finanzen.js';
import { verwaltungSeite, kontoSeite } from './seiten/verwaltung.js';
import { abiUebersichtSeite, steckbriefSeite, schreibenSeite, ueberMichSeite, fotosSeite, umfragenSeite } from './seiten/abizeitung.js';
import { redaktionSeite } from './seiten/redaktion.js';
import { vorschlagStreifen } from './seiten/rollen.js';

const inhalt = document.getElementById('inhalt');
const kopf = document.getElementById('kopf');
const kopfStufe = document.getElementById('kopf-stufe');
const kopfNav = document.getElementById('kopf-nav');
const kopfUnter = document.getElementById('kopf-unter');

const zustand = { benutzer: null, stufen: [], stufe: null };

// Zwei Bereiche mit je eigenen Seiten, dazu die Stufenverwaltung und das Konto
const BEREICHE = {
  finanzen: {
    titel: 'Kasse',
    seiten: {
      uebersicht: { titel: 'Übersicht', bauen: uebersichtSeite },
      buchungen: { titel: 'Buchungen', bauen: buchungenSeite },
      einstellungen: { titel: 'Ziel', bauen: einstellungenSeite },
      protokoll: { titel: 'Änderungen', bauen: protokollSeite },
    },
  },
  abizeitung: {
    titel: 'Abizeitung',
    seiten: {
      uebersicht: { titel: 'Übersicht', bauen: abiUebersichtSeite },
      steckbrief: { titel: 'Steckbrief', bauen: steckbriefSeite },
      schreiben: { titel: 'Schreiben', bauen: schreibenSeite },
      'ueber-mich': { titel: 'Über mich', bauen: ueberMichSeite },
      fotos: { titel: 'Fotos', bauen: fotosSeite },
      umfragen: { titel: 'Umfragen', bauen: umfragenSeite },
      redaktion: { titel: 'Redaktion', bauen: redaktionSeite },
    },
  },
  stufe: {
    titel: 'Stufe',
    seiten: { verwaltung: { titel: 'Verwaltung', bauen: verwaltungSeite } },
  },
};

const KONTO = { titel: 'Konto', bauen: kontoSeite };

// Adressen: #/stufe/3/finanzen/buchungen  oder  #/konto
function adresseLesen() {
  const teile = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (teile[0] === 'konto') return { seite: 'konto' };
  if (teile[0] === 'stufe' && teile[1]) {
    const bereich = Object.hasOwn(BEREICHE, teile[2]) ? teile[2] : 'finanzen';
    const seiten = BEREICHE[bereich].seiten;
    // Ältere Adressen ohne Bereich (#/stufe/3/buchungen) weiter verstehen
    const gewuenscht = Object.hasOwn(BEREICHE, teile[2]) ? teile[3] : teile[2];
    return {
      stufeId: Number(teile[1]),
      bereich,
      seite: Object.hasOwn(seiten, gewuenscht) ? gewuenscht : Object.keys(seiten)[0],
    };
  }
  return {};
}

export function geheZu(pfad) {
  if (location.hash === '#' + pfad) zeichnen();
  else location.hash = pfad;
}

const pfadZu = (bereich, seite) => `/stufe/${zustand.stufe.id}/${bereich}/${seite}`;

function navBauen(bereich, seite) {
  leeren(kopfNav);
  leeren(kopfUnter);

  if (!zustand.stufe) {
    kopfNav.append(el('button', { klasse: 'aktiv', text: 'Konto', onclick: () => geheZu('/konto') }));
    return;
  }

  for (const [name, daten] of Object.entries(BEREICHE)) {
    kopfNav.append(el('button', {
      klasse: name === bereich ? 'aktiv' : '',
      text: daten.titel,
      onclick: () => geheZu(pfadZu(name, Object.keys(daten.seiten)[0])),
    }));
  }
  kopfNav.append(el('button', {
    klasse: seite === 'konto' ? 'aktiv' : '',
    text: 'Konto',
    onclick: () => geheZu('/konto'),
  }));

  if (seite === 'konto') return;
  const seiten = Object.entries(BEREICHE[bereich].seiten);
  if (seiten.length < 2) return;
  for (const [name, daten] of seiten) {
    kopfUnter.append(el('button', {
      klasse: name === seite ? 'aktiv' : '',
      text: daten.titel,
      onclick: () => geheZu(pfadZu(bereich, name)),
    }));
  }
}

function stufenWechsler() {
  if (zustand.stufen.length < 2) return null;
  return el('select', {
    onchange: (e) => geheZu(`/stufe/${e.target.value}/finanzen/uebersicht`),
  }, zustand.stufen.map((s) => el('option', {
    value: s.id, text: s.name, selected: zustand.stufe?.id === s.id,
  })));
}

export async function neuLaden() {
  const ich = await api.get('/ich');
  zustand.benutzer = ich.benutzer;
  zustand.stufen = ich.stufen;
  await zeichnen();
}

async function zeichnen() {
  const adresse = adresseLesen();

  if (!zustand.benutzer) {
    kopf.hidden = true;
    inhalt.replaceChildren(startSeite(zustand, { neuLaden }));
    return;
  }

  if (zustand.stufen.length === 0) {
    zustand.stufe = null;
    if (adresse.seite === 'konto') {
      kopf.hidden = false;
      leeren(kopfStufe).append(document.createTextNode(zustand.benutzer.benutzername));
      navBauen(null, 'konto');
      inhalt.replaceChildren(await KONTO.bauen(zustand, { neuZeichnen: zeichnen, neuLaden }));
    } else {
      kopf.hidden = true;
      inhalt.replaceChildren(keineStufeSeite(zustand, { neuLaden }));
    }
    return;
  }

  const gewaehlt = adresse.stufeId
    ? zustand.stufen.find((s) => s.id === adresse.stufeId)
    : zustand.stufen[0];

  if (!gewaehlt && adresse.seite !== 'konto') {
    // Die Stufe aus der Adresse gibt es nicht mehr
    geheZu(`/stufe/${zustand.stufen[0].id}/finanzen/uebersicht`);
    return;
  }
  zustand.stufe = gewaehlt ?? zustand.stufen[0];

  if (adresse.seite !== 'konto' && !adresse.stufeId) {
    geheZu(`/stufe/${zustand.stufe.id}/finanzen/uebersicht`);
    return;
  }

  const konto = adresse.seite === 'konto';
  const bereich = konto ? null : adresse.bereich;
  const seite = konto ? 'konto' : adresse.seite;

  kopf.hidden = false;
  leeren(kopfStufe).append(stufenWechsler() ?? document.createTextNode(zustand.stufe.name));
  navBauen(bereich, seite);

  inhalt.replaceChildren(el('p', { klasse: 'laedt', text: 'Lädt…' }));
  try {
    const bauen = konto ? KONTO.bauen : BEREICHE[bereich].seiten[seite].bauen;
    // Offene Vorschläge stehen auf jeder Seite ganz oben – sie sind leicht zu übersehen
    const [streifen, inhaltDerSeite] = await Promise.all([
      vorschlagStreifen(zustand, { neuLaden }).catch(() => null),
      bauen(zustand, { neuZeichnen: zeichnen, neuLaden, geheZu }),
    ]);
    inhalt.replaceChildren(...[streifen, inhaltDerSeite].filter(Boolean));
  } catch (fehler) {
    if (fehler instanceof ApiFehler && fehler.status === 401) return neuLaden();
    inhalt.replaceChildren(el('div', { klasse: 'karte' },
      el('h2', { text: 'Das hat nicht geklappt' }),
      el('p', { klasse: 'fehler', text: fehler.message }),
      el('button', { text: 'Nochmal versuchen', onclick: () => zeichnen() })));
  }
}

addEventListener('hashchange', zeichnen);
neuLaden().catch((fehler) => {
  inhalt.replaceChildren(el('p', { klasse: 'fehler', text: fehler.message }));
});
