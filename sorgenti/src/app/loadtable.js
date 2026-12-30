// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Tabelle di sollecitazioni incollate o importate: riconosce le intestazioni, le unita' e i tipi di combinazione.
// Le righe restituite sono sempre in kN e kNm. Senza unita' nella tabella valgono quelle in uso nel programma.

import { parseNum } from './format.js';
import { UNIT, readUnit } from './units.js';

export const LOAD_COLS = ['name', 'type', 'N', 'Mx', 'My', 'Vy', 'Vx', 'T'];
const ACTIONS = ['N', 'Mx', 'My', 'Vy', 'Vx', 'T'], CAPS = ['Mxmax', 'Mymax'], isMoment = (k) => k === 'Mx' || k === 'My' || k === 'T' || CAPS.includes(k);
/** Intestazioni per l'esportazione, con le unita' in uso. */
export const loadHead = () => ['Nome', 'Tipo', ...ACTIONS.map((k) => `${k} [${isMoment(k) ? UNIT.m : UNIT.f}]`)];
/** Colonne della parte Elementi: dove si trova il momento scritto e il suo tetto (vedi shiftedMoment in analysis.js). */
export const midHead = () => ['Momento scritto', `Mx max [${UNIT.m}]`, `My max [${UNIT.m}]`];
export const shownMid = (l) => [l.mid ? 'sezione intermedia' : 'massimo dell’elemento', ...CAPS.map((k) => (l.mid && l[k] > 0 ? l[k] / UNIT.kF : ''))];
/** Sollecitazioni di una combinazione nelle unita' in uso. */
export const shownLoads = (l) => ACTIONS.map((k) => l[k] / UNIT.kF);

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

/** Separa il nome della colonna dall'unita', scritta fra parentesi o in coda: «Mx [kgm]», «N (t)», «Vy kN». In «Sforzo normale (N)» N e' il simbolo, non i newton. */
function splitUnit(t) {
  const s = String(t ?? ''), m = /[[(]([^\])]*)[\])]/.exec(s) || /[\s_](k[gn][a-z·*.\-]*|dan[a-z·*.\-]*|t[\s·*.\-]?m)\s*$/i.exec(s), v = m && !/^\s*\([A-Z]\)$/.test(m[0]) ? readUnit(m[1]) : null;
  return v ? { name: s.slice(0, m.index) + s.slice(m.index + m[0].length), unit: v } : { name: s, unit: null };
}
/** Tratto dell'elemento scritto a parole: '' tutti, 'e' estremi, 'c' centro, 'a' e 'b' i due estremi. */
function runKey(t) {
  const k = String(t ?? '').toLowerCase();
  if (/centr|campat|mezzer/.test(k)) return 'c';
  if (/estremi|piede e testa|appogg/.test(k)) return 'e';
  if (/sinist|piede|inizi/.test(k)) return 'a';
  if (/destr|testa|fine/.test(k)) return 'b';
  return '';
}
const norm = (t) => String(t ?? '').toLowerCase().replace(/\[.*?\]|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').replace(/(ed|sd|kn|knm|kn\*m)$/, '');
function headerKey(t) {
  const k = norm(splitUnit(t).name);
  if (/^(n|sforzonormale|azioneassiale|assiale)$/.test(k)) return 'N';
  if (/^(mx|mxx|m)$/.test(k)) return 'Mx';
  if (/^(my|myy)$/.test(k)) return 'My';
  if (/^(vy|v|ty|taglioy)$/.test(k)) return 'Vy';
  if (/^(vx|tx|tagliox)$/.test(k)) return 'Vx';
  if (/^(t|mt|torsione|mtor)$/.test(k)) return 'T';
  if (/^(tipo|type|stato|statolimite)$/.test(k)) return 'type';
  if (/^(tratto|zona|posizione)$/.test(k)) return 'at';
  if (k === 'momentoscritto') return 'mid';
  if (/^m[xy]max$/.test(k)) return k === 'mxmax' ? 'Mxmax' : 'Mymax';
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

const cell = (k, v, o, unit = UNIT.kF) => {
  if (k === 'name') { o.name = String(v ?? '').slice(0, 60); return; }
  if (k === 'type') { const t = loadType(v); if (t) o.type = t; return; }
  if (k === 'at') { const t = runKey(v); if (t) o.at = t; return; }
  if (k === 'mid') { if (/intermed/i.test(String(v ?? ''))) o.mid = true; return; }
  const n = parseNum(v); if (Number.isFinite(n) && (!CAPS.includes(k) || n)) o[k] = CAPS.includes(k) ? Math.abs(n) * unit : n * unit;
};

/**
 * Righe di sollecitazioni da una matrice con intestazione riconosciuta; null se non c'e'.
 * Le unita' si leggono nell'intestazione o nella riga sotto (come nelle tabelle di SAP2000); info.units dice se c'erano.
 */
export function loadsFromTable(m, info = {}) {
  const h = findHeader(m);
  if (!h) return null;
  const out = [], cols = h.map.map((k, i) => (ACTIONS.includes(k) || CAPS.includes(k) ? i : -1)).filter((i) => i >= 0), unit = h.map.map((k, i) => (cols.includes(i) ? splitUnit(m[h.row][i]).unit : null));
  // colonna senza unita' accanto ad altre che ce l'hanno: vale quella delle colonne simili, oppure la stessa forza con i metri
  const factor = h.map.map(() => null), of = (i) => { const like = unit.find((u, j) => u && isMoment(h.map[j]) === isMoment(h.map[i])), any = unit.find(Boolean); return (factor[i] ??= unit[i] ? unit[i].v : like ? like.v : any ? any.f : UNIT.kF); };
  for (const r of m.slice(h.row + 1)) {
    const o = {}; h.map.forEach((k, i) => { if (k) cell(k, r[i], o, Number.isFinite(parseNum(r[i])) ? of(i) : 1); });
    if (!ACTIONS.some((k) => o[k] != null)) {          // righe di unita' o vuote
      const w = cols.filter((i) => String(r[i] ?? '').trim()), us = w.map((i) => readUnit(r[i]));
      if (!out.length && us.every(Boolean)) w.forEach((i, j) => { unit[i] ||= us[j]; });
      continue;
    }
    if (!o.type && o.name) o.type = loadType(o.name) || 'SLU';
    out.push(o);
  }
  info.units = [...new Set(unit.filter(Boolean).map((u) => u.name))];
  return out;
}

/** Intestazioni presenti ma non riconosciute (es. P, V2, M3): meglio fermarsi che assegnare le colonne a caso. */
export function unknownHeader(m) {
  const num = (r) => r.filter((c) => c !== '' && Number.isFinite(parseNum(c))).length, txt = m[0] ? m[0].filter((c) => String(c ?? '').trim() !== '').length : 0;
  return m.length > 1 && txt >= 2 && num(m[0]) === 0 && m.slice(1).some((r) => num(r) >= 1) && !findHeader(m);
}
export const HEADER_HELP = 'Intestazioni non riconosciute. Usa N, Mx, My, Vy, Vx, T, oppure incolla i soli numeri in quest’ordine. L’unità si può aggiungere fra parentesi, per esempio N [kg].';

/** Matrice senza intestazione incollata a partire da una colonna. */
export function loadsFromCells(m, col) {
  // se la prima colonna e' un testo e si incolla su un numero, vale come nome
  const text = m.length && m.every((r) => !Number.isFinite(parseNum(r[0]))) && m[0].length > 1, k0 = text && col >= 2 ? (m.every((r) => loadType(r[1]) && !Number.isFinite(parseNum(r[1]))) ? 0 : -1) : col;
  return m.map((r) => { const o = {}; r.forEach((v, i) => { const k = k0 === -1 ? (i === 0 ? 'name' : LOAD_COLS[i + 1]) : LOAD_COLS[k0 + i]; if (k) cell(k, v, o); }); return o; });
}
