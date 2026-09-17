import { api, frage } from '../api.js';
import { el, zeitpunkt, fehlerFeld, beiKlick, melden } from '../dom.js';
import { BEREICH_NAME, rolleName } from './rollen.js';

function codeKarte(titel, code, hinweis, aktion) {
  const anzeige = el('div', { klasse: 'code', text: code });
  const kopieren = el('button', {
    text: 'Kopieren',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(code);
        melden('Code kopiert.');
      } catch {
        // Ohne HTTPS oder bei fehlender Berechtigung: Code markieren, damit man ihn selbst kopieren kann
        getSelection()?.selectAllChildren(anzeige);
        melden('Bitte von Hand kopieren.');
      }
    },
  });
  return el('section', { klasse: 'karte' },
    el('h2', { text: titel }),
    anzeige,
    hinweis ? el('p', { klasse: 'gedaempft', text: hinweis }) : null,
    el('div', { klasse: 'knopfreihe' }, kopieren, aktion));
}

export async function verwaltungSeite(zustand, { neuZeichnen, neuLaden }) {
  const stufeId = zustand.stufe.id;
  const fehler = fehlerFeld();

  if (!zustand.stufe.istAdmin) {
    return el('div', {},
      el('section', { klasse: 'karte' },
        el('h2', { text: 'Verwaltung' }),
        el('p', { klasse: 'gedaempft', text: 'Diesen Bereich sehen nur Admins deiner Stufe.' })),
      austrittsKarte(zustand, neuLaden));
  }

  const [details, mitgliederAntwort, protokoll, finanzLeitung, abiLeitung] = await Promise.all([
    api.get(`/stufen/${stufeId}`),
    api.get(`/stufen/${stufeId}/mitglieder`),
    api.get(`/stufen/${stufeId}/protokoll${frage({ modul: 'stufe', limit: 50 })}`),
    api.get(`/stufen/${stufeId}/leitungen/finanzen`),
    api.get(`/stufen/${stufeId}/leitungen/abizeitung`),
  ]);

  // Bereiche ohne Leitung – nur dort darf der Admin einspringen
  const ohneLeitung = [
    finanzLeitung.leitungen.length === 0 ? 'finanzen' : null,
    abiLeitung.leitungen.length === 0 ? 'abizeitung' : null,
  ].filter(Boolean);

  const erneuern = el('button', {
    klasse: 'gefahr', text: 'Code erneuern',
    onclick: () => beiKlick(erneuern, fehler, async () => {
      if (!confirm('Neuen Beitrittscode erzeugen?\n\nDer alte Code funktioniert danach nicht mehr. Bereits beigetretene Mitglieder bleiben drin.')) return;
      await api.post(`/stufen/${stufeId}/beitrittscode`);
      melden('Neuer Code erzeugt.');
      await neuZeichnen();
    }),
  });

  const mitgliedZeile = (m) => {
    const eigenes = m.benutzerId === zustand.benutzer.id;
    const knoepfe = el('div', { klasse: 'knopfreihe' });

    const handeln = (text, klasse, bestaetigung, aktion) => {
      const knopf = el('button', {
        klasse: `klein ${klasse}`, text,
        onclick: () => beiKlick(knopf, fehler, async () => {
          if (bestaetigung && !confirm(bestaetigung)) return;
          await aktion();
          await neuZeichnen();
        }),
      });
      return knopf;
    };

    if (m.gesperrt) {
      knoepfe.append(handeln('Entsperren', '', `${m.benutzername} wieder zulassen?\n\nSie oder er muss danach mit dem Beitrittscode neu beitreten.`,
        () => api.post(`/stufen/${stufeId}/mitglieder/${m.benutzerId}/entsperren`)));
    } else {
      // Rollen der Bereiche vergibt nur die jeweilige Leitung – nicht der Admin.
      // Ausnahme: Ist ein Bereich ohne Leitung, darf der Admin eine bestimmen.
      for (const modul of ['finanzen', 'abizeitung']) {
        if (ohneLeitung.includes(modul) && !m.istAdmin && !m.gesperrt) {
          knoepfe.append(handeln(`${BEREICH_NAME[modul]}: Leitung bestimmen`, '',
            `${m.benutzername} zur ${rolleName(modul, 'leitung')} machen?\n\nDas geht nur, weil dieser Bereich gerade keine Leitung hat. Danach vergibt sie die Rollen dort selbst.`,
            () => api.post(`/stufen/${stufeId}/mitglieder/${m.benutzerId}/notleitung/${modul}`)));
        }
      }

      if (!m.istAdmin) {
        knoepfe.append(handeln('Als Admin vorschlagen', '',
          `${m.benutzername} als Stufen-Admin vorschlagen?\n\nSie oder er muss den Vorschlag annehmen und gibt dabei eine bestehende Leitung ab.`,
          () => api.post(`/stufen/${stufeId}/mitglieder/${m.benutzerId}/admin-vorschlag`)));
      } else if (eigenes) {
        knoepfe.append(handeln('Admin abgeben', 'gefahr',
          'Deine Admin-Rolle abgeben?\n\nDanach kannst du die Stufe nicht mehr verwalten.',
          () => api.post(`/stufen/${stufeId}/admin-zurueckgeben`)));
      }

      // Andere Admins lassen sich nicht hinauswerfen
      if (!eigenes && !m.istAdmin) {
        knoepfe.append(handeln('Entfernen', 'gefahr', `${m.benutzername} entfernen?\n\nMit dem Beitrittscode kann sie oder er wieder beitreten.`,
          () => api.delete(`/stufen/${stufeId}/mitglieder/${m.benutzerId}`)));
        knoepfe.append(handeln('Sperren', 'gefahr', `${m.benutzername} sperren?\n\nDanach ist auch ein Wiederbeitritt mit dem Code nicht mehr möglich.`,
          () => api.post(`/stufen/${stufeId}/mitglieder/${m.benutzerId}/sperren`)));

        if (m.hatPasswort) {
          knoepfe.append(handeln('Reset-Code', '', `Reset-Code für ${m.benutzername} erzeugen?`, async () => {
            const { code } = await api.post(`/stufen/${stufeId}/mitglieder/${m.benutzerId}/reset-code`);
            prompt(`Reset-Code für ${m.benutzername} (24 Stunden gültig, nur einmal nutzbar):`, code);
          }));
        }
      }
    }

    const rollenText = (modul) => (m.rollen[modul]
      ? rolleName(modul, m.rollen[modul]) + (m.vorlaeufig?.[modul] ? ' (vorläufig)' : '')
      : null);
    const merkmale = [
      m.istAdmin ? 'Stufen-Admin' : null,
      rollenText('finanzen'),
      rollenText('abizeitung'),
      m.hatPasswort ? null : 'kein Passwort',
      m.gesperrt ? 'gesperrt' : null,
    ].filter(Boolean).join(' · ') || 'Mitglied';

    return el('tr', { klasse: m.gesperrt ? 'geloescht' : '' },
      el('td', {},
        el('div', { text: m.benutzername + (eigenes ? ' (du)' : '') }),
        el('div', { klasse: 'gedaempft', text: merkmale })),
      el('td', {}, knoepfe));
  };

  const mitglieder = mitgliederAntwort.mitglieder;
  const anzahlAktiv = mitglieder.filter((m) => !m.gesperrt).length;

  return el('div', {},
    codeKarte('Beitrittscode', details.beitrittscode,
      'Gib diesen Code an deine Stufe weiter. Wer ihn eingibt, kann die Kasse ansehen.', erneuern),
    fehler,
    el('section', { klasse: 'karte' },
      el('h2', { text: `Mitglieder (${anzahlAktiv})` }),
      el('p', { klasse: 'gedaempft', text: 'Als Stufen-Admin verwaltest du die Stufe, nicht die Inhalte. Wer in der Kasse oder der Abizeitung mitarbeiten darf, entscheidet die jeweilige Leitung dort selbst. Entfernte Mitglieder können mit dem Code zurückkommen, gesperrte nicht.' }),
      ohneLeitung.length > 0
        ? el('p', { klasse: 'fehler', text: `Ohne Leitung: ${ohneLeitung.map((x) => BEREICH_NAME[x]).join(' und ')}. Du kannst hier ausnahmsweise eine bestimmen.` })
        : null,
      el('table', {}, el('tbody', {}, mitglieder.map(mitgliedZeile)))),
    stufeLoeschenKarte(zustand, details.name ?? zustand.stufe.name, mitglieder, neuLaden),
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Protokoll der Verwaltung' }),
      protokoll.eintraege.length === 0
        ? el('p', { klasse: 'leer', text: 'Noch nichts passiert.' })
        : el('table', {}, el('tbody', {},
          protokoll.eintraege.map((e) => el('tr', {},
            el('td', {},
              el('div', { text: e.aktion.replace(/_/g, ' ') }),
              el('div', { klasse: 'gedaempft', text: [e.akteur, e.ziel && `→ ${e.ziel}`, zeitpunkt(e.zeit)].filter(Boolean).join(' · ') })))))))
  );
}

// Nur für Admins: die ganze Stufe mit allem darin löschen
function stufeLoeschenKarte(zustand, stufenname, mitglieder, neuLaden) {
  // Löschen geht nur als einziger Admin – das schützt vor einem Kurzschluss im Streit
  const andereAdmins = mitglieder
    .filter((m) => m.istAdmin && !m.gesperrt && m.benutzerId !== zustand.benutzer.id)
    .map((m) => m.benutzername);

  if (andereAdmins.length > 0) {
    return el('section', { klasse: 'karte' },
      el('h2', { text: 'Stufe löschen' }),
      el('p', { klasse: 'gedaempft', text: `Das geht nur, wenn du der einzige Stufen-Admin bist. Außer dir sind das gerade: ${andereAdmins.join(', ')}. Sie müssen ihre Admin-Rolle zuerst selbst abgeben.` }),
      el('p', { klasse: 'gedaempft', text: 'So kann niemand im Streit im Alleingang die Arbeit der ganzen Stufe löschen.' }));
  }

  const fehler = fehlerFeld();
  const eingabe = el('input', { placeholder: stufenname, maxLength: 60 });
  const loeschen = el('button', {
    klasse: 'gefahr', text: 'Stufe endgültig löschen',
    onclick: () => beiKlick(loeschen, fehler, async () => {
      if (!confirm(`„${stufenname}“ wirklich löschen?\n\nAlle Buchungen, Steckbriefe, Kommentare, Zitate, Umfragen und Fotos dieser Stufe werden dabei entfernt. Das lässt sich nicht rückgängig machen. Ladet vorher alles herunter, was ihr behalten wollt.`)) return;
      const ergebnis = await api.delete(`/stufen/${zustand.stufe.id}`, { name: eingabe.value });
      melden(`„${ergebnis.name}“ gelöscht.`);
      await neuLaden();
    }),
  });

  return el('section', { klasse: 'karte' },
    el('h2', { text: 'Stufe löschen' }),
    el('p', { klasse: 'gedaempft', text: 'Nach dem Abitur, wenn die Zeitung gedruckt ist. Ladet vorher unter „Abizeitung → Redaktion“ alles herunter, was ihr behalten wollt.' }),
    el('label', {}, `Tipp zur Bestätigung „${stufenname}“ ein`, eingabe),
    fehler,
    loeschen);
}

function austrittsKarte(zustand, neuLaden) {
  const fehler = fehlerFeld();
  const austreten = el('button', {
    klasse: 'gefahr', text: 'Stufe verlassen',
    onclick: () => beiKlick(austreten, fehler, async () => {
      if (!confirm(`"${zustand.stufe.name}" wirklich verlassen?\n\nMit dem Beitrittscode kannst du zurückkommen.`)) return;
      await api.delete(`/stufen/${zustand.stufe.id}/mitglieder/${zustand.benutzer.id}`);
      melden('Stufe verlassen.');
      await neuLaden();
    }),
  });
  return el('section', { klasse: 'karte' }, el('h2', { text: 'Stufe verlassen' }), fehler, austreten);
}

export async function kontoSeite(zustand, { neuLaden }) {
  const hatPasswort = zustand.benutzer.hatPasswort;
  const fehler = fehlerFeld();

  const altes = el('input', { type: 'password', autocomplete: 'current-password' });
  const neues = el('input', { type: 'password', autocomplete: 'new-password' });

  const speichern = el('button', { klasse: 'haupt', type: 'submit', text: hatPasswort ? 'Passwort ändern' : 'Passwort setzen' });

  const passwortForm = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(speichern, fehler, async () => {
        await api.post('/konto/passwort', {
          altesPasswort: hatPasswort ? altes.value : undefined,
          neuesPasswort: neues.value,
        });
        melden('Passwort gespeichert.');
        await neuLaden();
      });
    },
  },
    hatPasswort ? el('label', {}, 'Bisheriges Passwort', altes) : null,
    el('label', {}, 'Neues Passwort (mind. 8 Zeichen)', neues),
    fehler, speichern);

  const abmelden = el('button', {
    text: 'Auf diesem Gerät abmelden',
    onclick: () => beiKlick(abmelden, null, async () => {
      await api.post('/abmelden');
      await neuLaden();
    }),
  });

  const andere = el('button', {
    text: 'Alle anderen Geräte abmelden',
    onclick: () => beiKlick(andere, null, async () => {
      await api.post('/konto/andere-geraete-abmelden');
      melden('Andere Geräte abgemeldet.');
    }),
  });

  // Konto endgültig löschen
  const loeschFehler = fehlerFeld();
  const bestaetigung = el('input', {
    type: hatPasswort ? 'password' : 'text',
    placeholder: hatPasswort ? 'Dein Passwort' : 'Dein Benutzername',
  });
  const loeschen = el('button', {
    klasse: 'gefahr', text: 'Konto endgültig löschen',
    onclick: () => beiKlick(loeschen, loeschFehler, async () => {
      if (!confirm('Konto wirklich löschen?\n\nDeine Steckbrief-Antworten, deine Stimmen und alles, was über dich geschrieben wurde, verschwinden dabei. Das lässt sich nicht rückgängig machen.')) return;
      await api.post('/konto/loeschen', hatPasswort
        ? { passwort: bestaetigung.value }
        : { benutzername: bestaetigung.value });
      melden('Konto gelöscht.');
      await neuLaden();
    }),
  });

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('h2', { text: `Konto: ${zustand.benutzer.benutzername}` }),
      el('p', { klasse: 'gedaempft', text: hatPasswort
        ? 'Mit deinem Passwort kannst du dich auf weiteren Geräten anmelden.'
        : 'Ohne Passwort bist du nur auf diesem Gerät angemeldet. Setz eins, wenn du die Kasse auch am Handy oder Laptop sehen willst.' }),
      passwortForm),
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Geräte' }),
      el('div', { klasse: 'knopfreihe' }, abmelden, hatPasswort ? andere : null)),
    zustand.stufe ? austrittsKarte(zustand, neuLaden) : null,
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Konto löschen' }),
      el('p', { klasse: 'gedaempft', text: 'Damit verschwinden dein Zugang, deine Steckbrief-Antworten, deine Stimmen und alle Beiträge und Fotos, die dich zeigen. Was du selbst über andere geschrieben hast, bleibt anonym in der Zeitung stehen – zieh es vorher zurück, wenn du das nicht möchtest.' }),
      el('label', {}, hatPasswort ? 'Zur Bestätigung dein Passwort' : 'Zur Bestätigung dein Benutzername', bestaetigung),
      loeschFehler,
      loeschen));
}
