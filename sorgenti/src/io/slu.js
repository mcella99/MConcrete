// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Lettura dei file .slu di VcaSlu, un altro programma (Prof. P. Gelfi): serve a importare sezioni gia' scritte.
// Il formato e' l'output di Write # di VB6: stringhe fra virgolette, booleani #TRUE#/#FALSE#.
// Le lunghezze sono sempre in mm, le forze in kN, i momenti in kNm.

import { regularPolygon, orientContours, polygonProps } from '../engine/geometry.js';
import { barArea } from '../engine/materials.js';

function splitLine(line) {
  const out = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') { q = !q; cur += ch; } else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((t) => {
    t = t.trim();
    if (t.startsWith('"')) return t.slice(1, t.endsWith('"') ? -1 : undefined);
    if (t === '#TRUE#') return true;
    if (t === '#FALSE#') return false;
    if (t.startsWith('#')) return null;
    const v = parseFloat(t);
    return Number.isNaN(v) ? t : v;
  });
}

const KIND = ['rect', 'tee', 'rects', 'trap', 'circ', 'poly'];

export function parseSlu(text) {
  const raw = text.replace(/\r/g, '').split('\n');
  const L = raw.map(splitLine);
  let p = 0;
  const next = () => {
    if (p >= L.length) throw new Error('File .slu incompleto alla riga ' + (p + 1));
    return L[p++];
  };
  const [title, version] = next();
  const type = next()[0];
  if (!(type >= 0 && type <= 5)) throw new Error('Il file non sembra un file .slu di VcaSlu.');
  const kind = KIND[type];
  const out = { title, version: String(version), kind, bars: [], tendons: [] };
  let rows = [], circ = null;
  if (kind === 'circ') {
    const [R, nb, d, c] = next();
    circ = { R, nb, d, c };
  } else {
    const n = next()[0];
    for (let i = 0; i < n; i++) rows.push(next().map(Number));
  }
  out.prestressed = next()[0] === true;
  const nb = next()[0], bars = [];
  for (let i = 0; i < nb; i++) bars.push(next().map(Number));
  const nt = next()[0];
  for (let i = 0; i < nt; i++) { const [A, x, y, sp] = next(); out.tendons.push({ A, x, y, sp }); }
  out.N = next()[0];
  [out.Mx, out.My] = next();
  // dalla 6.5 c'e' l'elenco di punti M-N aggiuntivi, poi la lunghezza libera L0
  const tail = [];
  while (p < L.length && typeof L[p][0] === 'number' && !raw[p].trim().startsWith('"')) tail.push(next());
  out.points = [];
  if (tail.length > 1) {
    const k = tail[0][0];
    out.points = tail.slice(1, 1 + k).map(([N, M]) => ({ N, M }));
    out.L0 = tail[1 + k]?.[0] || 0;
  } else out.L0 = tail[0]?.[0] || 0;
  out.steelName = next()[0];
  const [Es, esu, fyd, fpd] = next();
  Object.assign(out, { Es, esu, fyd, fpd });
  out.concreteName = next()[0];
  // fino alle versioni 6 la resistenza e' salvata senza il coefficiente acc, applicato solo nel calcolo
  const old = parseFloat(version) < 7;
  const [ecu, fcd, acc, fccRatio, ec2] = next();
  Object.assign(out, { ecu, fcd: old ? fcd * acc : fcd, acc, fccRatio, ec2: ec2 || 0.002 });
  // dalla 7.8 una riga con i fattori di confidenza di acciaio e calcestruzzo
  [out.FCs, out.FCc] = typeof L[p]?.[0] === 'number' ? next() : [1, 1];
  out.unit = next()[0];
  const [refMode, xN, yN] = next();
  out.tension = next()[0] === true;
  out.onlyBars = next()[0] === true;
  out.Nser = next()[0];
  [out.Mxser, out.Myser] = next();
  const mat = next();
  out.gammaC = mat[6]; out.gammaS = mat[7];
  next();
  const Ri = next()[0] || 0, nv = next()[0] || 50;
  out.elastic = next()[0] === 1;
  out.gammaQ = next()[0];
  for (let i = 0; i < 3; i++) next();
  const nn = next();
  out.n = nn[0] || 15; out.np = nn[1] ?? 6;
  // normativa: 0 NTC, 1 D.M. 1996, 2 NTC per le strutture esistenti (penultima riga, dalle versioni 7)
  const last = L.filter((r) => r.length > 1 || r[0] !== '');
  out.norm = old ? 1 : last.length > p + 20 ? last[last.length - 2][0] : 0;
  // all'apertura VcaSlu 7.8 non usa le resistenze del file: le ricava da fyk e dal coefficiente acc normale
  const fyk = L[p + 3]?.[1];
  out.reopened = {
    fcd: old ? (fcd * 0.85 * (out.gammaC || 1.6)) / 1.6 : out.norm === 2 ? fcd / (out.FCc || 1) : (fcd * 0.85) / (acc || 0.85),
    fyd: fyk > 0 ? fyk / (out.gammaS || 1.15) : fyd, esu: out.norm === 1 ? 0.01 : 0.0675, np: out.np || 6,
  };

  // dati grezzi, per ricostruire la sezione modificabile
  out.rows = rows; out.circ = circ; out.Ri = Ri; out.nv = nv;
  out.layers = kind === 'poly' || kind === 'circ' ? [] : bars.filter((r) => r[0] > 0).map(([As, d]) => ({ As, d }));
  out.extra = kind === 'circ' ? bars.filter((r) => r[0] > 0).map(([A, x, y]) => ({ A, x, y })) : [];

  // geometria: nel file y e' misurata dal basso per le coordinate, d dall'alto per gli strati
  let contours, yTop = 0, geom = null;
  if (kind === 'poly') {
    contours = rows.length >= 3 ? orientContours([rows]) : [];
  } else if (kind === 'circ') {
    contours = [regularPolygon(circ.R, nv)];
    if (Ri > 0) contours.push(regularPolygon(Ri, nv).reverse());
    for (let i = 0; i < circ.nb; i++) {
      const a = Math.PI / 2 + (2 * Math.PI * i) / circ.nb, r = circ.R - circ.c;
      out.bars.push({ x: r * Math.cos(a), y: r * Math.sin(a), d: circ.d, A: barArea(circ.d) });
    }
    geom = nv >= 32 ? { type: 'circ', D: 2 * circ.R, Di: 2 * Ri } : { type: 'regpoly', R: circ.R, Ri, nv };
  } else {
    const tr = kind === 'trap' ? rows : rows.map(([b, h]) => [b, b, h]);
    const H = tr.reduce((s, r) => s + r[2], 0);
    yTop = H / 2;
    const right = [];
    let y = yTop;
    for (const [bs, bi, h] of tr) { right.push([bs / 2, y]); y -= h; right.push([bi / 2, y]); }
    const loop = right.slice().reverse().concat(right.map(([x, yy]) => [-x, yy]));
    contours = orientContours([loop.filter((q, i) => {
      const o = loop[(i + loop.length - 1) % loop.length];
      return Math.abs(q[0] - o[0]) > 1e-9 || Math.abs(q[1] - o[1]) > 1e-9;
    })]);
    if (kind === 'rect' && rows.length === 1) geom = { type: 'rect', b: rows[0][0], h: rows[0][1] };
    if (kind === 'tee' && rows.length === 2) geom = { type: 'tee', bf: rows[0][0], hf: rows[0][1], bw: rows[1][0], h: rows[0][1] + rows[1][1] };
  }
  const coordBars = kind === 'poly' || kind === 'circ';
  for (const r of bars) {
    if (coordBars) { if (r[0] > 0) out.bars.push({ x: r[1], y: r[2], A: r[0] }); }
    else if (r[0] > 0) {
      // uno strato: area totale all'altezza d, ripartita su due barre alle estremita' della larghezza
      const y = yTop - r[1], half = widthAt(contours[0], y) / 2, x = Math.max(0, half - Math.min(40, half * 0.2));
      out.bars.push({ x: -x, y, A: r[0] / 2 }, { x, y, A: r[0] / 2 });
    }
  }
  out.contours = contours;
  out.geom = geom;
  const pr = contours.length ? polygonProps(contours) : null;
  out.ref = refMode === 2 ? [xN, yN]
    : refMode === 1 && pr ? [pr.xg, pr.yg]
      : pr ? [(pr.xmin + pr.xmax) / 2, (pr.ymin + pr.ymax) / 2]
        : [xN || 0, yN || 0];
  out.refMode = ['center', 'centroid', 'coords'][refMode] || 'center';
  return out;
}

function widthAt(poly, y) {
  const xs = [];
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    if ((y1 > y) !== (y2 > y)) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
  }
  return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
}
