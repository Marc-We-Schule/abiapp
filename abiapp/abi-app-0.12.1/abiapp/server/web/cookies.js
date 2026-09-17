export const COOKIE_NAME = 'abi_sitzung';
// Browser begrenzen Cookies auf 400 Tage; ob die Sitzung noch gilt, entscheidet der Server
const MAX_ALTER_S = 400 * 24 * 3600;

export function cookiesLesen(header) {
  const ergebnis = Object.create(null);
  if (typeof header !== 'string') return ergebnis;
  for (const teil of header.split(';')) {
    const i = teil.indexOf('=');
    if (i < 0) continue;
    const name = teil.slice(0, i).trim();
    if (name in ergebnis) continue;
    ergebnis[name] = teil.slice(i + 1).trim();
  }
  return ergebnis;
}

export function sitzungsCookieSetzen(res, token, sicher) {
  res.append('Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; Max-Age=${MAX_ALTER_S}; HttpOnly; SameSite=Lax${sicher ? '; Secure' : ''}`);
}

export function sitzungsCookieLoeschen(res, sicher) {
  res.append('Set-Cookie',
    `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${sicher ? '; Secure' : ''}`);
}
