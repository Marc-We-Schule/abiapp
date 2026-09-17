// Schreibt ZIP-Dateien ohne fremdes Paket.
// Die Dateien werden unkomprimiert abgelegt ("stored"): Fotos sind bereits
// komprimiert, da bringt Packen fast nichts und kostet nur Rechenzeit.

const CRC_TABELLE = (() => {
  const tabelle = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let wert = i;
    for (let k = 0; k < 8; k++) wert = wert & 1 ? (wert >>> 1) ^ 0xedb88320 : wert >>> 1;
    tabelle[i] = wert;
  }
  return tabelle;
})();

export function crc32(daten) {
  let wert = -1;
  for (let i = 0; i < daten.length; i++) wert = (wert >>> 8) ^ CRC_TABELLE[(wert ^ daten[i]) & 0xff];
  return (wert ^ -1) >>> 0;
}

// Datum und Uhrzeit im MS-DOS-Format, das ZIP seit jeher verwendet
function dosZeit(datum) {
  const jahr = Math.max(1980, datum.getFullYear());
  return {
    zeit: (datum.getHours() << 11) | (datum.getMinutes() << 5) | (datum.getSeconds() >> 1),
    datum: ((jahr - 1980) << 9) | ((datum.getMonth() + 1) << 5) | datum.getDate(),
  };
}

// Namen im Archiv: keine Pfadwechsel, keine Sonderzeichen, die anderswo Ärger machen
export function dateinameSaeubern(name, ersatz = 'datei') {
  const sauber = String(name ?? '')
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return sauber === '' ? ersatz : sauber;
}

/**
 * eintraege: [{ name: 'ordner/datei.jpg', daten: Buffer, zeit?: Date }]
 * Gibt das fertige Archiv als Buffer zurück.
 */
export function zipErstellen(eintraege) {
  const stuecke = [];
  const verzeichnis = [];
  let versatz = 0;
  const vergeben = new Set();

  for (const eintrag of eintraege) {
    // Doppelte Namen würden im Archiv einander überdecken
    let name = eintrag.name;
    if (vergeben.has(name)) {
      const punkt = name.lastIndexOf('.');
      const stamm = punkt > 0 ? name.slice(0, punkt) : name;
      const endung = punkt > 0 ? name.slice(punkt) : '';
      let nummer = 2;
      while (vergeben.has(`${stamm} (${nummer})${endung}`)) nummer++;
      name = `${stamm} (${nummer})${endung}`;
    }
    vergeben.add(name);

    const namensBytes = Buffer.from(name, 'utf8');
    const daten = eintrag.daten;
    const pruefwert = crc32(daten);
    const { zeit, datum } = dosZeit(eintrag.zeit ?? new Date());

    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);   // Kennung
    kopf.writeUInt16LE(20, 4);           // benötigte Version
    kopf.writeUInt16LE(0x0800, 6);       // Namen sind UTF-8
    kopf.writeUInt16LE(0, 8);            // unkomprimiert
    kopf.writeUInt16LE(zeit, 10);
    kopf.writeUInt16LE(datum, 12);
    kopf.writeUInt32LE(pruefwert, 14);
    kopf.writeUInt32LE(daten.length, 18);
    kopf.writeUInt32LE(daten.length, 22);
    kopf.writeUInt16LE(namensBytes.length, 26);
    kopf.writeUInt16LE(0, 28);

    stuecke.push(kopf, namensBytes, daten);

    const eintragKopf = Buffer.alloc(46);
    eintragKopf.writeUInt32LE(0x02014b50, 0);
    eintragKopf.writeUInt16LE(20, 4);
    eintragKopf.writeUInt16LE(20, 6);
    eintragKopf.writeUInt16LE(0x0800, 8);
    eintragKopf.writeUInt16LE(0, 10);
    eintragKopf.writeUInt16LE(zeit, 12);
    eintragKopf.writeUInt16LE(datum, 14);
    eintragKopf.writeUInt32LE(pruefwert, 16);
    eintragKopf.writeUInt32LE(daten.length, 20);
    eintragKopf.writeUInt32LE(daten.length, 24);
    eintragKopf.writeUInt16LE(namensBytes.length, 28);
    eintragKopf.writeUInt32LE(versatz, 42);
    verzeichnis.push(eintragKopf, namensBytes);

    versatz += kopf.length + namensBytes.length + daten.length;
  }

  const verzeichnisBytes = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(eintraege.length, 8);
  ende.writeUInt16LE(eintraege.length, 10);
  ende.writeUInt32LE(verzeichnisBytes.length, 12);
  ende.writeUInt32LE(versatz, 16);

  return Buffer.concat([...stuecke, verzeichnisBytes, ende]);
}
