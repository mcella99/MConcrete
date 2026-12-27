// Tabelle di sollecitazioni incollate o importate: riconosce le intestazioni e i tipi di combinazione.

import { parseNum } from './format.js';

export const LOAD_COLS = ['name', 'type', 'N', 'Mx', 'My', 'Vy', 'Vx', 'T'];
export const LOAD_HEAD = { name: 'Nome', type: 'Tipo', N: 'N [kN]', Mx: 'Mx [kNm]', My: 'My [kNm]', Vy: 'Vy [kN]', Vx: 'Vx [kN]', T: 'T [kNm]' };

/** Testo con tabulazioni, punti e virgola o virgole in matrice di celle. */
export function splitTable(text) {
  const L = String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').filter((l) => l.trim() !== '');
  const count = (re) => L.reduce((t, l) => t + (l.match(re) || []).length, 0);
  const sep = count(/\t/g) ? '\t' : count(/;/g) ? ';' : count(/,(?=\s|\D|-?\d+\.)/g) ? ',' : null;
  if (!sep) return L.map((l) => l.trim().split(/\s{2,}|\s(?=[-+\d])/).map((c) => c.trim()));
  return L.map((l) => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += c; }
    out.push(cur.trim());
    return out;
  });
}

const norm = (t) => String(t ?? '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').replace(/(ed|sd|kn|knm|kn\*m)$/, '');
function headerKey(t) {
  const k = norm(t);
  if (/^(n|sforzonormale|azioneassiale|assiale)$/.test(k)) return 'N';
  if (/^(mx|mxx|m)$/.test(k)) return 'Mx';
  if (/^(my|myy)$/.test(k)) return 'My';
  if (/^(vy|v|ty|taglioy)$/.test(k)) return 'Vy';
  if (/^(vx|tx|tagliox)$/.test(k)) return 'Vx';
  if (/^(t|mt|torsione|mtor)$/.test(k)) return 'T';
  if (/^(tipo|type|stato|statolimite)$/.test(k)) return 'type';
  if (/^(nome|name|comb|combinazione|combo|caso|condizione|descrizione)$/.test(k)) return 'name';
  return null;
}

export function loadType(t) {
  const k = String(t ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!k) return null;
  if (/eccez|accid|^ecc/.test(k)) return 'ECC';
  if (/freq/.test(k)) return 'FREQ';
  if (/qp|quasi/.test(k)) return 'QP';
  if (/slv|sism|^e[xy]?\d*$/.test(k)) return 'SLV';
  if (/rara|caratt|sle|eserc/.test(k)) return 'RARA';
  if (/slu|fondam|ultim/.test(k)) return 'SLU';
  return null;
}

/** Riga di intestazione: almeno due colonne riconosciute, di cui una sollecitazione. */
export function findHeader(m) {
  for (let i = 0; i < Math.min(m.length, 15); i++) {
    const map = m[i].map(headerKey), keys = map.filter(Boolean);
    if (keys.length >= 2 && keys.some((k) => 'N Mx My Vy Vx T'.split(' ').includes(k)) && m[i].every((c) => typeof c !== 'number')) {
      const seen = new Set(); return { row: i, map: map.map((k) => (k && !seen.has(k) ? (seen.add(k), k) : null)) };
    }
  }
  return null;
}

const cell = (k, v, o) => {
  if (k === 'name') { o.name = String(v ?? '').slice(0, 60); return; }
  if (k === 'type') { const t = loadType(v); if (t) o.type = t; return; }
  const n = parseNum(v); if (Number.isFinite(n)) o[k] = n;
};

/** Righe di sollecitazioni da una matrice con intestazione riconosciuta; null se non c'e'. */
export function loadsFromTable(m) {
  const h = findHeader(m);
  if (!h) return null;
  const out = [];
  for (const r of m.slice(h.row + 1)) {
    const o = {}; h.map.forEach((k, i) => { if (k) cell(k, r[i], o); });
    if (!['N', 'Mx', 'My', 'Vy', 'Vx', 'T'].some((k) => o[k] != null)) continue;          // righe di unita' o vuote
    if (!o.type && o.name) o.type = loadType(o.name) || 'SLU';
    out.push(o);
  }
  return out;
}

/** Intestazioni presenti ma non riconosciute (es. P, V2, M3): meglio fermarsi che assegnare le colonne a caso. */
export function unknownHeader(m) {
  const num = (r) => r.filter((c) => c !== '' && Number.isFinite(parseNum(c))).length, txt = m[0] ? m[0].filter((c) => String(c ?? '').trim() !== '').length : 0;
  return m.length > 1 && txt >= 2 && num(m[0]) === 0 && m.slice(1).some((r) => num(r) >= 1) && !findHeader(m);
}
export const HEADER_HELP = 'Intestazioni non riconosciute. Usa N, Mx, My, Vy, Vx, T, oppure incolla i soli numeri in quest’ordine.';

/** Matrice senza intestazione incollata a partire da una colonna. */
export function loadsFromCells(m, col) {
  // se la prima colonna e' un testo e si incolla su un numero, vale come nome
  const text = m.length && m.every((r) => !Number.isFinite(parseNum(r[0]))) && m[0].length > 1, k0 = text && col >= 2 ? (m.every((r) => loadType(r[1]) && !Number.isFinite(parseNum(r[1]))) ? 0 : -1) : col;
  return m.map((r) => { const o = {}; r.forEach((v, i) => { const k = k0 === -1 ? (i === 0 ? 'name' : LOAD_COLS[i + 1]) : LOAD_COLS[k0 + i]; if (k) cell(k, v, o); }); return o; });
}
