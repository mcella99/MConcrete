// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disposizione di barre, staffe e legature a partire dalla descrizione della sezione.

import { barArea } from '../engine/materials.js';
import { polygonProps, pointInPolygon, regularPolygon } from '../engine/geometry.js';
import { outerTie } from './runs.js';

/** Corde interne alla sezione alla quota t: axis 'y' = retta orizzontale y = t, 'x' = verticale x = t. */
export function chords(contours, t, axis = 'y') {
  const k = axis === 'y' ? 1 : 0, o = 1 - k, hits = [];
  for (const c of contours) for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    if ((a[k] > t) !== (b[k] > t)) hits.push(a[o] + ((t - a[k]) / (b[k] - a[k])) * (b[o] - a[o]));
  }
  hits.sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i], hits[i + 1]]);
  return out;
}

export const chordWidth = (contours, t, axis) => chords(contours, t, axis).reduce((s, [a, b]) => s + b - a, 0);

/**
 * Contorno traslato di d verso l'interno del calcestruzzo: i pieni si restringono, i fori si allargano.
 * La normale verso il calcestruzzo sta a sinistra del percorso (pieni antiorari, fori orari).
 */
export function offsetContour(p, d) {
  const n = p.length, out = [];
  const nrm = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    const n1 = nrm(a, b), n2 = nrm(b, c), k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (k < 0.05) { out.push([b[0] + n1[0] * d, b[1] + n1[1] * d]); continue; }
    out.push([b[0] + ((n1[0] + n2[0]) * d) / k, b[1] + ((n1[1] + n2[1]) * d) / k]);
  }
  return out;
}

const bar = (x, y, d, g, A = null) => ({ x, y, d, A: A ?? barArea(d), g });

/** n ascisse equidistanti fra a e b (una sola: in mezzeria). */
const spread = (a, b, n) => (n <= 1 ? [(a + b) / 2] : Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1)));

/** Barre di uno strato di sola area: numero di barre plausibile e diametro equivalente. */
export function layerBars(l) {
  if (l.As > 0) {
    const n = l.n > 0 ? l.n : Math.min(12, Math.max(2, Math.round(l.As / 254)));
    return { n, d: Math.sqrt((4 * l.As) / (Math.PI * n)), n2: 0, d2: 0, A: l.As };
  }
  const n2 = l.n2 > 0 && l.phi2 > 0 ? l.n2 : 0;
  return { n: l.n || 0, d: l.phi || 0, n2, d2: n2 ? l.phi2 : 0, A: (l.n || 0) * barArea(l.phi || 0) + n2 * barArea(l.phi2 || 0) };
}

/** Fascia di sezione occupata dalle staffe (anima) alla quota y. */
function webInterval(s, contours, y) {
  const g = s.shape;
  if (g.type === 'rect' || g.type === 'box') return [-g.b / 2, g.b / 2];
  if (g.type === 'tee' || g.type === 'dt') return [-g.bw / 2, g.bw / 2];
  if (g.type === 'ell') return g.mirror ? [g.bf / 2 - g.bw, g.bf / 2] : [-g.bf / 2, -g.bf / 2 + g.bw];
  const c = chords(contours, y);
  return c.reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m), c[0] || [0, 0]);
}

/** Mescola due diametri nello stesso strato: il primo agli spigoli, il secondo in modo simmetrico. */
function mixedRow(n, d, n2, d2) {
  const tot = n + n2, row = new Array(tot).fill(d);
  if (!n2) return row;
  const inner = []; for (let i = 1; i < tot - 1; i++) inner.push(i);
  if (n < 2) { row.fill(d2); for (let i = 0; i < n; i++) row[i] = d; return row; }
  // posizioni interne scelte a partire dalla mezzeria o alternate, sempre simmetriche
  const m = inner.length, pick = new Set();
  const order = inner.slice().sort((a, b) => Math.abs(a - (tot - 1) / 2) - Math.abs(b - (tot - 1) / 2) || a - b);
  if (n2 * 2 === m + 1 || n2 * 2 === m) for (let i = 0; i < m && pick.size < n2; i += 2) pick.add(inner[i]);
  const sym = [...pick].every((i) => pick.has(tot - 1 - i));
  if (!sym || pick.size !== n2) { pick.clear(); for (const i of order) if (pick.size < n2) pick.add(i); }
  for (const i of pick) row[i] = d2;
  return row;
}

/** Indici (0..m-1) delle barre intermedie da legare: k legature disposte in modo simmetrico. */
export function tiedIndices(m, k) {
  k = Math.max(0, Math.min(k, m));
  if (!k) return [];
  const out = new Set();
  for (let i = 1; i <= k; i++) out.add(Math.round(((m + 1) * i) / (k + 1)) - 1);
  for (let i = 0; out.size < k && i < m; i++) out.add(i);
  return [...out].sort((a, b) => a - b);
}

const roundRect = (x0, y0, x1, y1, r) => {
  const p = [], q = 4;
  const arc = (cx, cy, a0) => { for (let i = 0; i <= q; i++) { const a = a0 + (Math.PI / 2) * (i / q); p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  arc(x1 - r, y1 - r, 0); arc(x0 + r, y1 - r, Math.PI / 2); arc(x0 + r, y0 + r, Math.PI); arc(x1 - r, y0 + r, 1.5 * Math.PI);
  return p;
};

// ---------------------------------------------------------------- bracci interni delle staffe

/**
 * Come sono fatti i bracci oltre ai due della staffa esterna: 'staffa' = staffe chiuse interne, due bracci alla volta,
 * 'ganci' = un ferro dritto con un uncino a ogni estremo per ogni braccio. Senza una scelta vale il disegno di sempre:
 * ganci con le barre sui quattro lati, staffa interna negli altri casi.
 */
export const innerTies = (s) => s.stirrups.inner || (s.bars.mode === 'perimeter' ? 'ganci' : 'staffa');

/** Bracci 0..k-1 presi a coppie vicine, in modo simmetrico; se sono dispari quello di mezzo resta un gancio. */
export function pairUp(k) {
  const pairs = [], h = k >> 1; let i = 0;
  for (; i + 1 < h; i += 2) pairs.push([i, i + 1], [k - 2 - i, k - 1 - i]);
  if (i < h) pairs.push([i, k - 1 - i]);
  return { pairs, hook: k % 2 ? h : null };
}

/** Gancio in asse fra due barre a e b = { u, v, d }: il braccio passa di fianco (sg), gira attorno a ognuna per 135 gradi e rientra. */
function hookPath(a, b, fs, sg, tail) {
  const out = [], q = 5, turn = (0.75 * Math.PI) / q, Ra = (a.d + fs) / 2, Rb = (b.d + fs) / 2, k = Math.SQRT1_2;
  out.push([b.u - sg * k * (Rb + tail), b.v - k * Rb + k * tail]);
  for (let i = q; i >= 0; i--) out.push([b.u + sg * Rb * Math.cos(i * turn), b.v - Rb * Math.sin(i * turn)]);
  for (let i = 0; i <= q; i++) out.push([a.u + sg * Ra * Math.cos(i * turn), a.v + Ra * Math.sin(i * turn)]);
  out.push([a.u - sg * k * (Ra + tail), a.v + k * Ra - k * tail]);
  return out;
}

/**
 * Bracci interni in una direzione: dir 'y' = verticali, 'x' = orizzontali. at = posizioni { lo, hi } dei bracci ai due
 * estremi, ends(u) = [v0, v1] = quote in asse della staffa esterna. Ogni estremo prende la barra che trova li' o, se
 * non c'e', il ramo della staffa. Aggiunge i percorsi a out e conta staffe interne e ganci.
 */
function innerLegs(out, bars, fs, dir, at, ends, how) {
  const [ku, kv] = dir === 'y' ? ['x', 'y'] : ['y', 'x'], xy = (p) => (dir === 'y' ? p : p.map(([u, v]) => [v, u]).reverse());      // il verso di percorrenza non cambia
  const grab = (u, v, sg) => {
    let best = null;
    for (const b of bars) { const g = Math.abs(sg * (v - b[kv]) - (b.d + fs) / 2), e = Math.abs(b[ku] - u); if (g < 12 && e < 6 && (!best || e < best.e)) best = { u: b[ku], v: v - (sg * (b.d + fs)) / 2, d: b.d, e }; }
    return best || { u, v: v - sg * 1.5 * fs, d: 2 * fs };
  };
  const legs = at.map((t) => { const e0 = ends(t.lo), e1 = ends(t.hi); return e0 && e1 ? { a: grab(t.hi, e1[1], 1), b: grab(t.lo, e0[0], -1), u: (t.lo + t.hi) / 2, len: e1[1] - e0[0], v0: e0[0], v1: e1[1] } : null; }).filter(Boolean);
  const mid = legs.reduce((t, l) => t + l.u, 0) / (legs.length || 1);
  const hook = (l) => { out.hooks++; out.single[dir]++; out.paths.push({ pts: xy(hookPath(l.a, l.b, fs, l.u >= mid - 1e-6 ? 1 : -1, Math.min(Math.max(5 * fs, 50), 0.25 * l.len))), closed: false, tie: true, hook: true }); };
  if (how === 'ganci') { legs.forEach(hook); return; }
  const { pairs, hook: one } = pairUp(legs.length);
  for (const [i, j] of pairs) {
    const p = [legs[i], legs[j]].flatMap((l) => [l.a, l.b]), u0 = Math.min(...p.map((q) => q.u - (q.d + fs) / 2)), u1 = Math.max(...p.map((q) => q.u + (q.d + fs) / 2));
    const v0 = Math.max(legs[i].v0, legs[j].v0), v1 = Math.min(legs[i].v1, legs[j].v1);
    out.inside++; out.paths.push({ pts: xy(roundRect(u0, v0, u1, v1, Math.min(2.5 * fs, 25, (u1 - u0) / 3))), closed: true, inner: true });
  }
  if (one !== null) hook(legs[one]);
}

/** Posizioni di k bracci su una fila di ascisse interne: barre scelte in modo simmetrico o, se sono meno, parti uguali fra u0 e u1. */
const legSpots = (row, k, u0, u1) => (row.length >= k ? tiedIndices(row.length, k).map((i) => row[i]) : Array.from({ length: k }, (_, i) => u0 + ((u1 - u0) * (i + 1)) / (k + 1)));

/** Ferri di un lato con gli spigoli: «4φ24», oppure «2φ20 + 3φ16» se quelli interni hanno un altro diametro. */
const rowText = (n, c, i) => (n === 2 || c === i ? `${n}φ${c}` : `2φ${c} + ${n - 2}φ${i}`);
/** Lato inferiore delle barre sui quattro lati: { n, phiC, phiB }; se non e' diverso vale quello superiore. */
export const lowSide = (p) => p.low || { n: p.nb, phiC: p.phiC, phiB: p.phiB };
/** Barre sui quattro lati con sopra e sotto diversi, in parole; null se sono uguali. */
export function sidesText(s) {
  const p = s.bars.perimeter, q = p.low; if (s.bars.mode !== 'perimeter' || !q) return null;
  return `sopra ${rowText(p.nb, p.phiC, p.phiB)}, sotto ${rowText(q.n, q.phiC, q.phiB)}${p.nh > 2 ? `, fianchi ${p.nh - 2}φ${p.phiH} per lato` : ''}`;
}
/** Bracci interni in parole: «1 staffa interna», «2 ganci»; vuoto se non ce ne sono. */
export const innerText = (reb) => [reb.inside && `${reb.inside} ${reb.inside === 1 ? 'staffa interna' : 'staffe interne'}`, reb.hooks && `${reb.hooks} ${reb.hooks === 1 ? 'gancio' : 'ganci'}`].filter(Boolean).join(' e ');

/**
 * Armatura completa della sezione.
 * Restituisce barre {x,y,d,A,g}, percorsi delle staffe in asse, nucleo confinato, bracci resistenti
 * nelle due direzioni, staffe interne e ganci, barre vincolate sui lati (per il coefficiente alfa).
 */
export function buildRebar(s, contours) {
  const P = polygonProps(contours), st = s.stirrups, B = s.bars, cv = s.cover, fs = st.phi || 0, tie = outerTie(s), off = cv + tie;
  const bars = [], paths = [], out = { bars, paths, legsX: 2, legsY: 2, inside: 0, hooks: 0, single: { y: 0, x: 0 }, xs: null, ys: null, core: null, messages: [] };
  const mode = B.mode, g = s.shape, unset = cv === null;

  if (unset && mode !== 'free') {
    // copriferro ancora da scrivere: le barre non hanno un posto
  } else if (mode === 'layers') {
    let ly = { top: P.ymax - off, bottom: P.ymin + off };
    const first = {};
    B.layers.forEach((l, i) => {
      if (l.pos === 'side') return;
      const q = layerBars(l), dm = Math.max(q.d, q.d2);
      if (!(q.n + q.n2 > 0) || !(dm > 0) || (l.pos === 'y' && l.y === null)) return;
      let y;
      if (l.pos === 'y') y = P.ymax - (l.y || 0);
      else {
        const sg = l.pos === 'top' ? -1 : 1;
        y = ly[l.pos] + (sg * dm) / 2;
        ly = { ...ly, [l.pos]: y + sg * (dm / 2 + Math.max(dm, 25)) };
        if (first[l.pos] == null) first[l.pos] = { y, dm };
      }
      const [a, b] = l.zone === 'ala' ? (chords(contours, y).reduce((m, c) => (!m || c[1] - c[0] > m[1] - m[0] ? c : m), null) || [0, 0]) : webInterval(s, contours, y);
      const row = mixedRow(q.n, q.d, q.n2, q.d2), xs = spread(a + off + q.d / 2, b - off - q.d / 2, row.length);
      row.forEach((d, j) => bars.push({ ...bar(xs[j], y, d, l.pos === 'y' ? 'layer' + i : l.pos, l.As > 0 ? q.A / row.length : null), layer: i }));
    });
    // armatura di parete: n barre per lato, equidistanti fra il primo strato superiore e quello inferiore
    B.layers.forEach((l, i) => {
      if (l.pos !== 'side' || !(l.n > 0) || !(l.phi > 0)) return;
      const yt = first.top ? first.top.y : P.ymax - off - l.phi / 2, yb = first.bottom ? first.bottom.y : P.ymin + off + l.phi / 2;
      for (let j = 1; j <= l.n; j++) {
        const y = yb + ((yt - yb) * j) / (l.n + 1), [a, b] = webInterval(s, contours, y);
        for (const x of [a + off + l.phi / 2, b - off - l.phi / 2]) bars.push({ ...bar(x, y, l.phi, 'side'), layer: i });
      }
    });
  } else if (mode === 'perimeter' && [B.perimeter.nb, B.perimeter.nh, B.perimeter.phiC, lowSide(B.perimeter).n, lowSide(B.perimeter).phiC].every((v) => v !== null)) {
    // sopra e sotto possono avere numero e diametri diversi, spigoli compresi; i due fianchi sono uguali
    const p = B.perimeter, rows = [[1, { n: p.nb, phiC: p.phiC, phiB: p.phiB }], [-1, lowSide(p)]].map(([sg, q]) => { const xc = P.xmax - off - q.phiC / 2; return { sg, q, xc, yc: sg * (P.ymax - off - q.phiC / 2), xs: spread(-xc, xc, Math.max(2, q.n)).slice(1, -1) }; });
    const [T, L] = rows;
    for (const [x, r] of [[-L.xc, L], [L.xc, L], [T.xc, T], [-T.xc, T]]) bars.push(bar(x, r.yc, r.q.phiC, 'corner'));
    const yh = spread(L.yc, T.yc, Math.max(2, p.nh)).slice(1, -1), xh = P.xmax - off - p.phiH / 2;
    for (let i = 0; i < Math.max(T.xs.length, L.xs.length); i++) for (const r of rows) if (i < r.xs.length && r.q.phiB !== null) bars.push(bar(r.xs[i], r.sg * (P.ymax - off - r.q.phiB / 2), r.q.phiB, 'b'));
    if (p.phiH !== null) for (const y of yh) bars.push(bar(xh, y, p.phiH, 'h'), bar(-xh, y, p.phiH, 'h'));
    // legature: si scelgono sul lato con piu' barre; dall'altra parte prendono la barra piu' vicina o, se non c'e', la staffa
    const big = L.xs.length >= T.xs.length ? L : T, few = big === L ? T : L, free = new Set(few.xs), reach = Math.min(100, 0.2 * (P.ymax - P.ymin));
    const tb = tiedIndices(big.xs.length, st.tiesB).map((i) => {
      const x = big.xs[i], o = [...free].reduce((m, v) => (Math.abs(v - x) <= reach && (m === null || Math.abs(v - x) < Math.abs(m - x) - 1e-6) ? v : m), null);
      if (o !== null) free.delete(o);
      return { x, o };
    }), th = tiedIndices(yh.length, st.tiesH).map((i) => yh[i]);
    out.legsY = 2 + tb.length; out.legsX = 2 + th.length;
    // barre trattenute sui due lati; per il confinamento vale quello messo peggio
    const held = [[big, tb.map((t) => t.x)], [few, tb.map((t) => t.o).filter((v) => v !== null).sort((a, b) => a - b)]].map(([r, v]) => [-r.xc, ...v, r.xc]), sq = (v) => v.reduce((t, x, i) => (i ? t + (x - v[i - 1]) ** 2 : 0), 0);
    out.rows = held; out.xs = sq(held[1]) > sq(held[0]) + 1e-6 ? held[1] : held[0]; out.ys = [L.yc, ...th, T.yc];
    out.tieX = tb.map(({ x, o }) => (big === L ? { lo: x, hi: o ?? x } : { lo: o ?? x, hi: x })); out.tieY = th.map((y) => ({ lo: y, hi: y }));
  } else if (mode === 'ring' && B.ring.n !== null && B.ring.phi !== null) {
    const R = g.type === 'circ' ? g.D / 2 : g.type === 'regpoly' ? g.R : Math.min(P.xmax - P.xmin, P.ymax - P.ymin) / 2;
    // nei poligoni il copriferro si misura dai lati, quindi dall'apotema
    const r = B.ring.dc > 0 ? R - B.ring.dc : R * (g.type === 'regpoly' ? Math.cos(Math.PI / g.nv) : 1) - off - B.ring.phi / 2;
    for (let i = 0; i < B.ring.n; i++) {
      const a = Math.PI / 2 + (2 * Math.PI * i) / B.ring.n;
      bars.push(bar(r * Math.cos(a), r * Math.sin(a), B.ring.phi, 'ring'));
    }
    out.rs = r;
  } else if (mode === 'contour' && B.contour.phi !== null && B.contour.step !== null) {
    const q = B.contour, d = off + q.phi / 2;
    for (const c of contours) {
      const p = offsetContour(c, d);
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(L / Math.max(q.step, 2 * q.phi) - 1e-6));
        for (let j = 0; j < n; j++) bars.push(bar(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, q.phi, 'contour'));
      }
    }
    // i vertici rientranti possono generare barre sovrapposte
    for (let i = bars.length - 1; i > 0; i--) for (let j = 0; j < i; j++) if (Math.hypot(bars[i].x - bars[j].x, bars[i].y - bars[j].y) < q.phi) { bars.splice(i, 1); break; }
  } else if (mode === 'free') {
    for (const b of B.free) {
      const A = b.A > 0 ? b.A : barArea(b.phi || 0);
      if (A > 0) bars.push(bar(b.x, b.y, b.phi > 0 ? b.phi : Math.sqrt((4 * A) / Math.PI), 'free', A));
    }
  }

  // ---- staffe: tracciato in asse e nucleo confinato ----
  if (fs > 0 && contours.length && !unset) {
    const a = off - fs / 2, rr = Math.min(2.5 * fs, 25);
    if (g.type === 'circ' || g.type === 'regpoly') {
      const cs = g.type === 'circ' ? 1 : Math.cos(Math.PI / g.nv), R = (g.type === 'circ' ? g.D / 2 : g.R) - a / cs;
      const p = g.type === 'circ' ? regularPolygon(R, 180, true) : regularPolygon(R, g.nv);
      paths.push({ pts: p, closed: true }); out.core = [p];
      out.D0 = 2 * R * cs;
    } else if (g.type === 'poly' || g.type === 'trap') {
      const p = offsetContour(contours[0], a), how = innerTies(s);
      paths.push({ pts: p, closed: true }); out.core = [p, ...contours.slice(1).map((c) => offsetContour(c, a))];
      out.legsY = Math.max(2, st.legsY || 2); out.legsX = Math.max(2, st.legsX || 2);
      // bracci interni a distanze uguali, lunghi quanto il calcestruzzo che attraversano
      for (const [dir, axis, k, kv, n] of [['y', 'x', 0, 1, out.legsY], ['x', 'y', 1, 0, out.legsX]]) {
        if (n < 3) continue;
        const u = p.map((q) => q[k]), edge = (t, lo) => bars.reduce((m, b) => { const v = b[k ? 'y' : 'x'], e = [Math.min(...p.map((q) => q[kv])), Math.max(...p.map((q) => q[kv]))][lo ? 0 : 1]; return Math.abs(v - t) < Math.abs(m - t) && Math.abs(v - t) < 60 && Math.abs(b[k ? 'x' : 'y'] - e) < b.d / 2 + fs + 8 ? v : m; }, Infinity);
        const spots = legSpots([], n - 2, Math.min(...u), Math.max(...u)).map((t) => { const lo = edge(t, true), hi = edge(t, false); return { lo: lo === Infinity ? t : lo, hi: hi === Infinity ? t : hi }; });
        innerLegs(out, bars, fs, dir, spots, (t) => chords([p], t, axis).reduce((m, c) => (!m || c[1] - c[0] > m[1] - m[0] ? c : m), null), how);
      }
    } else {
      const ym = (P.ymin + P.ymax) / 2;
      const [x0, x1] = webInterval(s, contours, ym);
      const xa = x0 + a, xb = x1 - a, ya = P.ymin + a, yb = P.ymax - a;
      if (xb > xa && yb > ya) {
        paths.push({ pts: roundRect(xa, ya, xb, yb, Math.min(rr, (xb - xa) / 2, (yb - ya) / 2)), closed: true });
        if (g.type === 'rect') out.core = [[[xa, ya], [xb, ya], [xb, yb], [xa, yb]]];
        if (g.type === 'box') paths.push({ pts: roundRect(x0 + g.tb - a, P.ymin + g.th - a, x1 - g.tb + a, P.ymax - g.th + a, Math.min(rr, 10)), closed: true });
        const how = innerTies(s), add = (dir, at) => innerLegs(out, bars, fs, dir, at, () => (dir === 'y' ? [ya, yb] : [xa, xb]), how);
        if (out.tieX) { add('y', out.tieX); add('x', out.tieY); }
        else {
          out.legsY = Math.max(2, st.legsY || 2); out.legsX = Math.max(2, st.legsX || 2);
          // bracci verticali sulle barre della prima fila inferiore, orizzontali su quelle di parete; nel cassone sono gia' le due staffe
          const line = (pos, sg) => { const l = bars.filter((b) => b.g === pos), e = Math.max(...l.map((b) => sg * b.y)); return l.filter((b) => sg * b.y > e - 15 && b.x > xa && b.x < xb).map((b) => b.x).sort((p, q) => p - q).slice(1, -1); };
          const low = line('bottom', -1), top = line('top', 1), side = [...new Set(bars.filter((b) => b.g === 'side').map((b) => Math.round(b.y * 10) / 10))].sort((p, q) => p - q);
          const over = (x) => top.reduce((m, v) => (Math.abs(v - x) <= 40 && Math.abs(v - x) < Math.abs(m - x) ? v : m), Infinity);
          if (g.type !== 'box') {
            add('y', legSpots(low, out.legsY - 2, xa, xb).map((x) => { const t = over(x); return { lo: x, hi: t === Infinity ? x : t }; }));
            add('x', legSpots(side, out.legsX - 2, ya, yb).map((y) => ({ lo: y, hi: y })));
          }
        }
        if (g.type === 'tee' || g.type === 'ell') paths.push({ pts: roundRect(-g.bf / 2 + a, P.ymax - g.hf + a, g.bf / 2 - a, yb, Math.min(rr, 12)), closed: true, flange: true });
        if (g.type === 'dt') {
          paths.push({ pts: roundRect(-g.bs / 2 + a, P.ymax - g.hs + a, g.bs / 2 - a, yb, Math.min(rr, 12)), closed: true, flange: true });
          paths.push({ pts: roundRect(-g.bi / 2 + a, ya, g.bi / 2 - a, P.ymin + g.hi - a, Math.min(rr, 12)), closed: true, flange: true });
        }
      }
    }
  }
  if (contours.length) {
    const outN = bars.filter((b) => contours.reduce((c, p) => c + (pointInPolygon(b.x, b.y, p) ? 1 : 0), 0) % 2 === 0).length;
    if (outN) out.messages.push(outN === 1 ? 'Una barra cade fuori dal calcestruzzo.' : `${outN} barre cadono fuori dal calcestruzzo.`);
  }
  out.As = bars.reduce((t, b) => t + b.A, 0);
  return out;
}

/** Distanza minima fra le superfici delle barre e coppia che la determina. */
export function minClearance(bars) {
  let best = Infinity, pair = null;
  for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
    const c = Math.hypot(bars[i].x - bars[j].x, bars[i].y - bars[j].y) - (bars[i].d + bars[j].d) / 2;
    if (c < best) { best = c; pair = [i, j]; }
  }
  return { gap: best, pair };
}

/** Riepilogo delle barre, es. "4φ20 + 6φ16"; quelle date come area restano aree, es. "4×16,43 cm²". */
export function barSummary(bars) {
  const m = new Map();
  for (const b of bars) { const k = Math.round(b.d * 10) / 10; m.set(k, { n: (m.get(k)?.n || 0) + 1, A: b.A }); }
  const it = (v) => String(v).replace('.', ',');
  return [...m.entries()].sort((a, b) => b[0] - a[0]).map(([d, q]) => (Number.isInteger(d) ? `${q.n}φ${it(d)}` : `${q.n}×${it(Math.round(q.A) / 100)} cm²`)).join(' + ');
}

/** Trasforma qualunque disposizione in barre per coordinate, modificabili una a una. */
export const toFreeBars = (s, contours) => buildRebar(s, contours).bars.map((b) => {
  const std = Math.abs(b.A - barArea(b.d)) < 0.5;
  return { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, ...(std ? { phi: Math.round(b.d * 10) / 10 } : { A: b.A }) };
});
