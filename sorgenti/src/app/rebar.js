// Disposizione di barre, staffe e legature a partire dalla descrizione della sezione.

import { barArea } from '../engine/materials.js';
import { polygonProps, pointInPolygon, regularPolygon } from '../engine/geometry.js';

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

/**
 * Armatura completa della sezione.
 * Restituisce barre {x,y,d,A,g}, percorsi delle staffe in asse, nucleo confinato, bracci resistenti
 * nelle due direzioni e barre vincolate sui lati (per il coefficiente alfa).
 */
export function buildRebar(s, contours) {
  const P = polygonProps(contours), st = s.stirrups, B = s.bars, cv = s.cover, fs = st.phi || 0, off = cv + fs;
  const bars = [], paths = [], out = { bars, paths, legsX: 2, legsY: 2, xs: null, ys: null, core: null, messages: [] };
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
  } else if (mode === 'perimeter' && B.perimeter.nb !== null && B.perimeter.nh !== null && B.perimeter.phiC !== null) {
    const p = B.perimeter, dc = p.phiC, xc = P.xmax - off - dc / 2, yc = P.ymax - off - dc / 2;
    for (const [x, y] of [[-xc, -yc], [xc, -yc], [xc, yc], [-xc, yc]]) bars.push(bar(x, y, dc, 'corner'));
    const xb = spread(-xc, xc, Math.max(2, p.nb)).slice(1, -1), yh = spread(-yc, yc, Math.max(2, p.nh)).slice(1, -1);
    const yb = P.ymax - off - p.phiB / 2, xh = P.xmax - off - p.phiH / 2;
    if (p.phiB !== null) for (const x of xb) bars.push(bar(x, yb, p.phiB, 'b'), bar(x, -yb, p.phiB, 'b'));
    if (p.phiH !== null) for (const y of yh) bars.push(bar(xh, y, p.phiH, 'h'), bar(-xh, y, p.phiH, 'h'));
    const tb = tiedIndices(xb.length, st.tiesB).map((i) => xb[i]), th = tiedIndices(yh.length, st.tiesH).map((i) => yh[i]);
    out.legsY = 2 + tb.length; out.legsX = 2 + th.length;
    out.xs = [-xc, ...tb, xc]; out.ys = [-yc, ...th, yc];
    out.tieX = tb; out.tieY = th;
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
    const a = cv + fs / 2, rr = Math.min(2.5 * fs, 25);
    if (g.type === 'circ' || g.type === 'regpoly') {
      const cs = g.type === 'circ' ? 1 : Math.cos(Math.PI / g.nv), R = (g.type === 'circ' ? g.D / 2 : g.R) - a / cs;
      const p = g.type === 'circ' ? regularPolygon(R, 180, true) : regularPolygon(R, g.nv);
      paths.push({ pts: p, closed: true }); out.core = [p];
      out.D0 = 2 * R * cs;
    } else if (g.type === 'poly' || g.type === 'trap') {
      const p = offsetContour(contours[0], a);
      paths.push({ pts: p, closed: true }); out.core = [p, ...contours.slice(1).map((c) => offsetContour(c, a))];
    } else {
      const ym = (P.ymin + P.ymax) / 2;
      const [x0, x1] = webInterval(s, contours, ym);
      const xa = x0 + a, xb = x1 - a, ya = P.ymin + a, yb = P.ymax - a;
      if (xb > xa && yb > ya) {
        paths.push({ pts: roundRect(xa, ya, xb, yb, Math.min(rr, (xb - xa) / 2, (yb - ya) / 2)), closed: true });
        if (g.type === 'rect') out.core = [[[xa, ya], [xb, ya], [xb, yb], [xa, yb]]];
        if (g.type === 'box') paths.push({ pts: roundRect(x0 + g.tb - a, P.ymin + g.th - a, x1 - g.tb + a, P.ymax - g.th + a, Math.min(rr, 10)), closed: true });
        if (out.tieX) {
          for (const x of out.tieX) paths.push({ pts: [[x, ya], [x, yb]], closed: false, tie: true });
          for (const y of out.tieY) paths.push({ pts: [[xa, y], [xb, y]], closed: false, tie: true });
        } else {
          out.legsY = Math.max(2, st.legsY || 2); out.legsX = Math.max(2, st.legsX || 2);
          // bracci interni in corrispondenza delle barre inferiori piu' vicine
          const low = bars.filter((b) => b.g === 'bottom').map((b) => b.x).sort((p, q) => p - q);
          const at = (t) => { const x = xa + (xb - xa) * t; return low.length > 2 ? low.slice(1, -1).reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m)) : x; };
          const inner = []; for (let i = 1; i < out.legsY - 1; i++) inner.push(at(i / (out.legsY - 1)));
          for (let i = 0, j = inner.length - 1; i <= j; i++, j--) {
            if (i === j || inner[j] - inner[i] < 3 * fs) paths.push({ pts: [[inner[i], ya], [inner[i], yb]], closed: false, tie: true });
            else { const dl = 9; paths.push({ pts: roundRect(inner[i] - dl, ya, inner[j] + dl, yb, Math.min(rr, (inner[j] - inner[i]) / 3)), closed: true, inner: true }); }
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
