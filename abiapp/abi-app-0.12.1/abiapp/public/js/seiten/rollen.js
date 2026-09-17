import { api } from '../api.js';
import { el, zeitpunkt, fehlerFeld, beiKlick, melden } from '../dom.js';

export const BEREICH_NAME = { finanzen: 'Kasse', abizeitung: 'Abizeitung', stufe: 'Stufe' };
export const ROLLEN_NAME = {
  leitung: { finanzen: 'Finanzleitung', abizeitung: 'Redaktionsleitung' },
  bearbeiter: { finanzen: 'Bearbeiter' },
  redaktion: { abizeitung: 'Redaktion' },
  admin: { stufe: 'Stufen-Admin' },
};

export const rolleName = (modul, rolle) => ROLLEN_NAME[rolle]?.[modul] ?? rolle;

// Streifen ganz oben: offene Vorschläge, die nur diese Person beantworten kann
export async function vorschlagStreifen(zustand, { neuLaden }) {
  if (!zustand.stufe) return null;
  const { vorschlaege } = await api.get(`/stufen/${zustand.stufe.id}/vorschlaege/meine`);
  if (vorschlaege.length === 0) return null;

  const fehler = fehlerFeld();

  const eintrag = (v) => {
    const antworten = (antwort, text, klasse) => {
      const knopf = el('button', {
        klasse, text,
        onclick: () => beiKlick(knopf, fehler, async () => {
          const ergebnis = await api.post(`/stufen/${zustand.stufe.id}/vorschlaege/${v.id}/antwort`, { antwort });
          melden(ergebnis.angenommen ? 'Angenommen.' : 'Abgelehnt.');
          await neuLaden();
        }),
      });
      return knopf;
    };

    return el('div', { klasse: 'vorschlag' },
      el('div', {},
        el('strong', { text: `${v.vorschlagender ?? 'Jemand'} schlägt dich als ${rolleName(v.modul, v.rolle)} vor.` }),
        v.gibtAb
          ? el('div', { klasse: 'warnung', text: `Wenn du annimmst, gibst du damit deine Rolle als ${v.gibtAb} ab.` })
          : null,
        el('div', { klasse: 'gedaempft', text: `Gültig bis ${zeitpunkt(v.gueltigBis)}` })),
      el('div', { klasse: 'knopfreihe' },
        antworten('annehmen', 'Annehmen', 'haupt'),
        antworten('ablehnen', 'Ablehnen', '')));
  };

  return el('section', { klasse: 'karte streifen' },
    el('h2', { text: vorschlaege.length === 1 ? 'Ein Vorschlag für dich' : 'Vorschläge für dich' }),
    fehler,
    vorschlaege.map(eintrag));
}

/**
 * Abschnitt „Wer führt diesen Bereich" – erscheint in der Kasse und in der Redaktion.
 * istLeitung entscheidet, ob die Knöpfe zum Vorschlagen und Herabsetzen erscheinen.
 */
export async function leitungsKarte(zustand, modul, istLeitung, neuZeichnen) {
  const stufeId = zustand.stufe.id;
  const mitarbeitRolle = modul === 'finanzen' ? 'bearbeiter' : 'redaktion';

  const [{ leitungen }, mitglieder, offene] = await Promise.all([
    api.get(`/stufen/${stufeId}/leitungen/${modul}`),
    istLeitung ? api.get(`/stufen/${stufeId}/mitglieder-namen`) : Promise.resolve({ mitglieder: [] }),
    istLeitung ? api.get(`/stufen/${stufeId}/vorschlaege/${modul}`) : Promise.resolve({ vorschlaege: [] }),
  ]);

  const fehler = fehlerFeld();
  const teile = [el('h2', { text: `Wer führt die ${BEREICH_NAME[modul]}` })];

  teile.push(leitungen.length === 0
    ? el('p', { klasse: 'fehler', text: 'Dieser Bereich hat gerade keine Leitung. Ein Stufen-Admin kann eine bestimmen.' })
    : el('ul', {}, leitungen.map((l) => el('li', {},
      l.benutzername,
      l.vorlaeufig
        ? el('span', { klasse: 'gedaempft', text: ' — vorläufig, bis ihr eine Leitung bestimmt' })
        : null))));

  if (!istLeitung) return el('section', { klasse: 'karte' }, teile);

  // Vorschlagen
  const person = el('select', {},
    el('option', { value: '', text: 'Person auswählen…' }),
    mitglieder.mitglieder
      .filter((m) => m.benutzerId !== zustand.benutzer.id)
      .map((m) => el('option', { value: m.benutzerId, text: m.benutzername })));
  const rolle = el('select', {},
    el('option', { value: mitarbeitRolle, text: rolleName(modul, mitarbeitRolle) }),
    el('option', { value: 'leitung', text: rolleName(modul, 'leitung') }));

  const vorschlagen = el('button', {
    klasse: 'haupt', type: 'submit', text: 'Vorschlagen',
  });
  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(vorschlagen, fehler, async () => {
        if (!person.value) throw new Error('Bitte wähle zuerst eine Person aus.');
        await api.post(`/stufen/${stufeId}/mitglieder/${person.value}/vorschlaege/${modul}`, { rolle: rolle.value });
        melden('Vorschlag verschickt. Er gilt, sobald die Person annimmt.');
        await neuZeichnen();
      });
    },
  },
    el('div', { klasse: 'reihe' }, el('label', {}, 'Wen?', person), el('label', {}, 'Als was?', rolle)),
    el('p', { klasse: 'gedaempft', text: 'Höhere Rollen muss die Person selbst annehmen. Hält sie schon eine andere Leitung, gibt sie diese dabei ab.' }),
    fehler,
    vorschlagen);

  teile.push(el('h2', { text: 'Jemanden vorschlagen' }), form);

  if (offene.vorschlaege.length > 0) {
    teile.push(el('h2', { text: 'Noch nicht beantwortet' }),
      el('table', {}, el('tbody', {}, offene.vorschlaege.map((v) => {
        const zurueck = el('button', {
          klasse: 'klein', text: 'Zurückziehen',
          onclick: () => beiKlick(zurueck, fehler, async () => {
            await api.delete(`/stufen/${stufeId}/vorschlaege/${v.id}`);
            await neuZeichnen();
          }),
        });
        return el('tr', {},
          el('td', {},
            el('div', { text: `${v.ziel} als ${rolleName(modul, v.rolle)}` }),
            el('div', { klasse: 'gedaempft', text: `vorgeschlagen von ${v.vorschlagender ?? '—'}, gültig bis ${zeitpunkt(v.gueltigBis)}` })),
          el('td', {}, zurueck));
      }))));
  }

  // Herabsetzen und eigene Rolle abgeben
  const herabsetzen = (zielId, name, neueRolle, text) => {
    const knopf = el('button', {
      klasse: 'klein gefahr', text,
      onclick: () => beiKlick(knopf, fehler, async () => {
        if (!confirm(`${text}: ${name}?`)) return;
        await api.put(`/stufen/${stufeId}/mitglieder/${zielId}/rollen/${modul}`, { rolle: neueRolle });
        await neuZeichnen();
      }),
    });
    return knopf;
  };

  const eigene = leitungen.find((l) => l.benutzerId === zustand.benutzer.id);
  if (eigene && leitungen.length > 1) {
    teile.push(el('p', {},
      herabsetzen(zustand.benutzer.id, 'du', 'zuschauer', 'Meine Leitung abgeben')));
  }

  return el('section', { klasse: 'karte' }, teile);
}
