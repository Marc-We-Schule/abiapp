// Einfacher Zähler pro Schlüssel (z. B. IP oder Benutzername) in festen Zeitfenstern.
// Liegt im Arbeitsspeicher – nach einem Neustart ist er leer, das ist hier in Ordnung.
export function erstelleLimiter({ max, fensterMs, jetzt = Date.now }) {
  const eintraege = new Map();

  function aktuell(schluessel) {
    const e = eintraege.get(schluessel);
    if (e && jetzt() - e.start >= fensterMs) {
      eintraege.delete(schluessel);
      return undefined;
    }
    return e;
  }

  return {
    // Sekunden bis zum nächsten erlaubten Versuch, 0 = erlaubt
    wartezeit(schluessel) {
      const e = aktuell(schluessel);
      if (!e || e.anzahl < max) return 0;
      return Math.max(1, Math.ceil((e.start + fensterMs - jetzt()) / 1000));
    },
    zaehlen(schluessel) {
      if (eintraege.size > 10_000) for (const k of eintraege.keys()) aktuell(k);
      const e = aktuell(schluessel);
      if (e) e.anzahl++;
      else eintraege.set(schluessel, { anzahl: 1, start: jetzt() });
    },
    zuruecksetzen(schluessel) {
      eintraege.delete(schluessel);
    },
  };
}
