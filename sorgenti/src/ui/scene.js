// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disegno della sezione con i diagrammi delle deformazioni e delle tensioni allineati, come nei libri.

import { h, rich, richSvg } from './vdom.js';
import { NUM, TXT } from './palette.js';
import { fmt } from '../app/format.js';
import { UNIT, fF, fS, sF, sS } from '../app/units.js';
import { clipContours, sectionProperties } from '../engine/elastic.js';
import { concreteStress } from '../engine/materials.js';
import { barSummary } from '../app/rebar.js';

const P2 = (v) => v.toFixed(1);
const path = (pts, X, Y, close = true) => pts.map((p, i) => (i ? 'L' : 'M') + P2(X(p[0])) + ' ' + P2(Y(p[1]))).join('') + (close ? 'Z' : '');
export const text = (x, y, s, o = {}) => h('text', {
  x: P2(x), y: P2(y), fill: o.fill, 'font-size': o.size || 12, 'font-family': o.font || NUM, 'text-anchor': o.anchor || 'middle',
  'font-weight': o.weight || null, transform: o.rot ? `rotate(${o.rot} ${P2(x)} ${P2(y)})` : null, stroke: o.halo || null, 'stroke-width': o.halo ? 4 : null,
  'stroke-linejoin': o.halo ? 'round' : null, 'paint-order': o.halo ? 'stroke' : null, 'pointer-events': 'none', key: o.key,
}, richSvg(s, o.size || 12));
const line = (x1, y1, x2, y2, c, w = 1, o = {}) => h('line', { x1: P2(x1), y1: P2(y1), x2: P2(x2), y2: P2(y2), stroke: c, 'stroke-width': w, 'stroke-dasharray': o.dash || null, 'stroke-linecap': o.cap || null, 'marker-end': o.end || null, 'pointer-events': 'none' });

/** Quota con tacche oblique; dir 'h' orizzontale, 'v' verticale. */
function dim(a, b, at, label, dir, C, side = 1) {
  const t = 4, hz = dir === 'h', p = (u) => (hz ? [u, at] : [at, u]), [x1, y1] = p(a), [x2, y2] = p(b), short = Math.abs(b - a) < 30;
  const tick = ([x, y]) => line(x - t, y + t, x + t, y - t, C.ink2, 1.2);
  const mid = (a + b) / 2;
  return [
    line(x1, y1, x2, y2, C.ink2, 1), tick([x1, y1]), tick([x2, y2]),
    hz ? text(short ? Math.max(a, b) + 6 : mid, at - 5, label, { fill: C.ink, size: C.dim || 12, anchor: short ? 'start' : 'middle', halo: C.bg })
      : text(at - 6 * side, short ? Math.min(a, b) - 6 : mid, label, { fill: C.ink, size: C.dim || 12, rot: C.dim ? 0 : -90, anchor: short ? 'start' : 'middle', halo: C.bg }),
  ];
}

/** Tratto di una retta dentro il rettangolo che racchiude la sezione (o la sua proiezione, se passa fuori). */
function chord([px, py], [tx, ty], P, pts) {
  let a = -Infinity, b = Infinity;
  for (const [p, t, lo, hi] of [[px, tx, P.xmin, P.xmax], [py, ty, P.ymin, P.ymax]]) {
    if (Math.abs(t) < 1e-9) { if (p < lo || p > hi) { a = 1; b = 0; } continue; }
    const u = (lo - p) / t, v = (hi - p) / t; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v));
  }
  if (b - a > 1e-6) return [a, b];
  const e = pts.map((q) => (q[0] - px) * tx + (q[1] - py) * ty); return [Math.min(...e), Math.max(...e)];
}

const arrow = (x1, y, x2, c, w = 2) => {
  const s = Math.sign(x2 - x1) || 1, L = Math.min(7, Math.abs(x2 - x1));
  return [line(x1, y, x2 - s * L * 0.7, y, c, w), h('path', { d: `M${P2(x2)} ${P2(y)}l${P2(-s * L)} -3.6v7.2z`, fill: c, 'pointer-events': 'none' })];
};

/** Risultanti interne (N, positive a compressione) e loro posizione lungo la normale all'asse neutro. */
export function resultants(st, bars, tendons, ref) {
  const { nx, ny } = st, MS = st.Mx * ny + st.My * nx + st.N * (ref[0] * nx + ref[1] * ny);
  let ms = MS, C = st.Nc, Cs = 0, T = 0, Ts = 0;
  const add = (f, s) => { ms -= f * s; if (f >= 0) { C += f; Cs += f * s; } else { T -= f; Ts -= f * s; } };
  bars.forEach((b, i) => add(st.barStress[i] * b.A, b.x * nx + b.y * ny));
  (tendons || []).forEach((t, i) => add(-st.tendonStress[i] * t.A, t.x * nx + t.y * ny));
  return { C, sC: C > 0 ? (Cs + ms) / C : null, T, sT: T > 0 ? Ts / T : null };
}

/** Stato della sezione in forma comune per rottura (SLU) e per l'analisi elastica. */
export function sceneState(L, R, elastic) {
  if (!L || !R.contours.length) return null;
  const nxy = (q) => { let smax = -Infinity, smin = Infinity; for (const c of R.contours) for (const p of c) { const s = p[0] * q.nx + p[1] * q.ny; if (s > smax) smax = s; if (s < smin) smin = s; } return { smax, smin }; };
  if (elastic) {
    const e = elastic;
    if (!e.ok) return null;
    const g = Math.hypot(e.plane[1], e.plane[2]), n = { nx: e.nx, ny: e.ny }, { smax, smin } = nxy(n), at = (s) => e.plane[0] + g * s;       // MPa, > 0 compressione
    return { kind: 'el', ...n, smax, smin, at, x: Number.isFinite(e.x) ? e.x : null, sNA: g > 0 ? -e.plane[0] / g : null, bar: e.barStress.map((v) => -v), tendon: e.tendonStress, top: at(smax), bot: at(smin), el: e };
  }
  const st = L.flex && L.flex.state;
  if (!st) return null;
  const { smax, smin } = nxy(st), at = (s) => st.e0 + st.k * s;
  return { kind: 'slu', nx: st.nx, ny: st.ny, smax, smin, at, x: st.k > 1e-12 ? st.x : null, sNA: st.k > 1e-12 ? -st.e0 / st.k : null, bar: st.barStress, strain: st.barStrain, tendon: st.tendonStress, tstrain: st.tendonStrain, top: at(smax), bot: at(smin), st };
}

/**
 * Scena completa. o = { w, h, C, L, elastic, show: {dims, labels, axes, diagrams}, edit, picked, onBar, onVertex }
 * ghost(k) = testo della quota k: disegna solo il contorno tratteggiato, per indicare le misure da scrivere.
 */
export function sectionScene(s, R, o) {
  const { w, h: H0, C } = o, show = { dims: true, labels: true, axes: false, diagrams: true, ...o.show }, P = R.props, g = s.shape;
  const u = o.unit || { k: 10, d: 1 }, len = (v) => fmt(v / u.k, Math.abs(v / u.k - Math.round(v / u.k)) < 0.005 ? 0 : u.k === 10 ? (Math.abs(v - Math.round(v)) < 0.05 ? 1 : 2) : 1);
  const val = (k, v) => (o.ghost ? o.ghost(k) : len(v)), all = { circ: ['D', 'D'], regpoly: ['2R', '2R'] }[g.type] || ['b', 'h'];
  const id = o.id || 'sc', only = !R.contours.length, st = only || !show.stress ? null : sceneState(o.L, R, o.elastic);
  const pad = only ? Math.max(50, ...R.bars.map((b) => b.d / 2)) : 0, xmin = P.xmin - pad, xmax = P.xmax + pad, ymin = P.ymin - pad, ymax = P.ymax + pad, B = xmax - xmin, H = ymax - ymin;
  const flat = !st || Math.abs(st.nx) < 0.009, diag = st && show.diagrams && w > 560;
  const Hs = st ? st.smax - st.smin : H, dw = diag ? Math.max(270, Math.min(430, w * 0.4)) : 0, sw = w - dw;
  const lab = show.labels && !only && (s.bars.mode === 'layers' || s.bars.mode === 'perimeter');
  const twoH = show.dims && (g.type === 'tee' || g.type === 'ell' || g.type === 'dt' || g.type === 'box');
  const ml = show.dims ? (twoH ? 66 : 44) : 16, mr = lab ? 74 : 34, mt = show.dims && twoH ? (diag ? 52 : 40) : diag ? 46 : 24, mb = show.dims ? 40 : 18;
  const k = Math.max(1e-6, Math.min((sw - ml - mr) / B, (H0 - mt - mb) / (diag ? Math.max(H, Hs) : H)));
  const ox = ml + (sw - ml - mr - B * k) / 2, oy = mt + (H0 - mt - mb - H * k) / 2;
  const X = (x) => ox + (x - xmin) * k, Y = (y) => oy + (ymax - y) * k, out = [], over = [];

  // ---- calcestruzzo e zona compressa ----
  const dC = R.contours.map((c) => path(c, X, Y)).join('');
  out.push(h('defs', null, h('pattern', { id: id + 'h', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, h('line', { x1: 0, y1: 0, x2: 0, y2: 7, stroke: C.comp, 'stroke-width': 1.3, 'stroke-opacity': 0.55 }))));
  if (dC && !o.ghost) out.push(h('path', { d: dC, fill: C.conc, 'fill-rule': 'evenodd' }));
  if (st && st.sNA != null) {
    // zona compressa: tratteggio rosso, con un fondo piu' intenso dove il calcestruzzo e' al massimo
    const z = clipContours(R.contours, -st.sNA, st.nx, st.ny);
    if (z.length) { const d = z.map((c) => path(c, X, Y)).join(''); out.push(h('path', { d, fill: C.comp, 'fill-opacity': 0.13, 'fill-rule': 'evenodd' }), h('path', { d, fill: `url(#${id}h)`, 'fill-rule': 'evenodd' })); }
  } else if (st && st.top > 0) out.push(h('path', { d: dC, fill: `url(#${id}h)`, 'fill-rule': 'evenodd' }));
  // esercizio: area di calcestruzzo teso attorno alle barre, quella che limita le fessure (Circolare, figura C4.1.10)
  const sg = st && st.kind === 'el' && o.L && o.L.stages && o.L.stages.find((q) => q.el === o.elastic), cw = sg && sg.crack;
  if (cw && cw.cracked && cw.strip) {
    const z = clipContours(R.contours, ...cw.strip).map((c) => path(c, X, Y)).join('');
    if (z) out.push(h('path', { d: z, fill: C.tens, 'fill-opacity': 0.09, stroke: C.tens, 'stroke-width': 1, 'stroke-dasharray': '4 3', 'stroke-opacity': 0.8, 'fill-rule': 'evenodd' }));
  }
  if (dC) out.push(h('path', { d: dC, fill: 'none', stroke: o.ghost ? C.ink3 : C.concLine, 'stroke-width': 1.6, 'stroke-linejoin': 'round', ...(o.ghost ? { 'stroke-dasharray': '7 5' } : {}) }));

  // ---- staffe ----
  const fs = s.stirrups.phi || 0;
  for (const p of R.reb.paths) out.push(h('path', { d: path(p.pts, X, Y, p.closed), fill: 'none', stroke: C.steel, 'stroke-width': P2(Math.max(1.2, fs * k)), 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-opacity': p.flange ? 0.4 : 0.62 }));

  // ---- barre ----
  const fyd = R.mat.steel.fyd, tone = (v) => (v == null ? [C.ink2, 1] : [v >= 0 ? C.comp : C.tens, 0.3 + 0.7 * Math.min(1, Math.abs(v) / (st.kind === 'el' ? Math.max(1, ...st.bar.map(Math.abs)) : fyd))]);
  const stress = only && o.elastic && o.elastic.ok ? o.elastic.barStress.map((v) => -v) : st ? st.bar : null;
  R.bars.forEach((b, i) => {
    const r = Math.max(only ? 5 : 3.2, (b.d / 2) * k), v = stress ? stress[i] : null, cx = P2(X(b.x)), cy = P2(Y(b.y));
    const [c, op] = v == null ? [C.ink2, 1] : only ? [v >= 0 ? C.comp : C.tens, 0.3 + 0.7 * Math.min(1, Math.abs(v) / Math.max(1e-9, ...stress.map(Math.abs)))] : tone(v);
    if (o.picked === i) out.push(h('circle', { cx, cy, r: P2(r + 5), fill: C.acc, stroke: C.ink, 'stroke-width': 1 }));
    out.push(h('circle', { cx, cy, r: P2(r), fill: C.bg }), h('circle', { cx, cy, r: P2(r), fill: c, 'fill-opacity': P2(op * 10 / 10), stroke: v == null ? C.ink : c, 'stroke-width': 1.2 }));
    if (o.onBar) over.push(h('circle', { key: 'b' + i, cx, cy, r: P2(Math.max(r + 4, 10)), fill: 'transparent', style: o.edit ? 'cursor:move' : 'cursor:default', ...o.onBar(i, b) }));
  });
  R.tendons.forEach((t, i) => {
    const r = Math.max(4.5, Math.sqrt(t.A / Math.PI) * k), cx = X(t.x), cy = Y(t.y);
    out.push(h('path', { d: `M${P2(cx)} ${P2(cy - r)}L${P2(cx + r)} ${P2(cy)}L${P2(cx)} ${P2(cy + r)}L${P2(cx - r)} ${P2(cy)}Z`, fill: C.cable, stroke: C.bg, 'stroke-width': 1 }));
    if (o.onTendon) over.push(h('circle', { key: 't' + i, cx: P2(cx), cy: P2(cy), r: 10, fill: 'transparent', ...o.onTendon(i, t) }));
  });

  // ---- assi, ellisse d'inerzia, punto di applicazione di N ----
  if (show.axes && !only) {
    const q = sectionProperties(R.def, s.opts.nHom, s.opts.nP).concrete, a = q.angle, cx = X(q.xg), cy = Y(q.yg), L1 = Math.hypot(B, H) * k * 0.62;
    const e1 = [Math.cos(a), Math.sin(a)], e2 = [-Math.sin(a), Math.cos(a)];
    for (const [e, n] of [[e1, '1'], [e2, '2']]) {
      out.push(line(cx - e[0] * L1, cy + e[1] * L1, cx + e[0] * L1, cy - e[1] * L1, C.ink3, 1, { dash: '10 3 2 3' }), text(cx + e[0] * (L1 + 9), cy - e[1] * (L1 + 9) + 4, n, { fill: C.ink2, size: 11 }));
    }
    // semiassi pari ai raggi d'inerzia: lungo l'asse 1 il raggio relativo all'asse 2 e viceversa
    out.push(h('ellipse', { cx: P2(cx), cy: P2(cy), rx: P2(Math.sqrt(q.I2 / q.A) * k), ry: P2(Math.sqrt(q.I1 / q.A) * k), transform: `rotate(${P2((-a * 180) / Math.PI)} ${P2(cx)} ${P2(cy)})`, fill: 'none', stroke: C.ink2, 'stroke-width': 1.2 }), text(cx + 9, cy - 7, 'G', { fill: C.ink2, size: 12, halo: C.conc }));
  }
  if (!o.ghost) {
    const cx = X(R.ref[0]), cy = Y(R.ref[1]);
    out.push(line(cx - 5, cy, cx + 5, cy, C.ink, 1.2), line(cx, cy - 5, cx, cy + 5, C.ink, 1.2));
    if (show.axes) out.push(text(cx - 9, cy + 15, 'N', { fill: C.ink, size: 11, halo: C.conc }));
  }

  // ---- asse neutro ----
  if (st && st.sNA != null && st.sNA > st.smin - 0.35 * Hs && st.sNA < st.smax + 0.35 * Hs) {
    const cx = (P.xmin + P.xmax) / 2, cy = (P.ymin + P.ymax) / 2, d = st.sNA - (cx * st.nx + cy * st.ny), px = cx + d * st.nx, py = cy + d * st.ny;
    const tx = st.ny, ty = -st.nx, [a, b] = chord([px, py], [tx, ty], P, R.contours.flat()).map((v, i) => v + ((i ? 1 : -1) * 14) / k);
    out.push(line(X(px + tx * a), Y(py + ty * a), X(px + tx * b), Y(py + ty * b), C.ink, 1.5, { dash: '14 4 3 4' }));
    if (!diag || !flat) out.push(text(X(px + tx * b) + 4, Y(py + ty * b) + 4, 'a.n.', { fill: C.ink, size: 11, anchor: 'start', halo: C.bg }));
  }

  // ---- quote ----
  if (show.dims && B > 0 && H > 0) {
    const yb = Y(ymin) + 26, xl = X(xmin) - 16;
    const across = (k, a, b, at) => dim(X(a), X(b), at, val(k, b - a), 'h', C), yt = Y(ymax) - 12;
    out.push(dim(Y(ymax), Y(ymin), twoH ? xl - 22 : xl, val(all[1], only ? P.ymax - P.ymin : H), 'v', C));
    if (g.type === 'tee' || g.type === 'ell') {
      const x0 = g.type === 'tee' ? -g.bw / 2 : g.mirror ? g.bf / 2 - g.bw : -g.bf / 2, low = !!g.flangeBottom;
      out.push(across('bf', xmin, xmax, low ? yb : yt), across('bw', x0, x0 + g.bw, low ? yt : yb), dim(low ? Y(ymin + g.hf) : Y(ymax), low ? Y(ymin) : Y(ymax - g.hf), xl, val('hf', g.hf), 'v', C));
    } else if (g.type === 'dt') out.push(across('bs', -g.bs / 2, g.bs / 2, yt), across('bi', -g.bi / 2, g.bi / 2, yb), dim(X(-g.bw / 2), X(g.bw / 2), Y(ymin + g.hi + (g.h - g.hs - g.hi) * 0.24), val('bw', g.bw), 'h', o.ghost ? C : { ...C, bg: C.conc }), dim(Y(ymax), Y(ymax - g.hs), xl, val('hs', g.hs), 'v', C), dim(Y(ymin + g.hi), Y(ymin), xl, val('hi', g.hi), 'v', C));
    else out.push(dim(X(xmin), X(xmax), yb, val(all[0], only ? P.xmax - P.xmin : B), 'h', C));
    if (g.type === 'box') out.push(dim(X(xmin), X(xmin + g.tb), Y(ymax) - 12, val('tb', g.tb), 'h', C), dim(Y(ymax), Y(ymax - g.th), xl, val('th', g.th), 'v', C));
  }

  // ---- diagrammi ----
  if (diag) out.push(diagrams(st, s, R, { C, x0: sw, w: dw, k, Y, flat, yc: (Y(ymax) + Y(ymin)) / 2, Hs, h: H0, len, id, X, xr: X(xmax) }));

  // ---- etichette delle barre ----
  if (only && show.labels && stress) {
    R.bars.forEach((b, i) => { const r = (b.d / 2) * k, F = (stress[i] * b.A) / 1e3, big = r > 26; out.push(text(X(b.x), big ? Y(b.y) + 1 : Y(b.y) - Math.max(r, 5) - 7, `${big ? '' : i + 1 + ': '}${sF(F)}${big ? '' : ` ${UNIT.f}`}`, { fill: C.ink, size: big ? 15 : 12.5, weight: 600, halo: big ? null : C.bg })); if (big) out.push(text(X(b.x), Y(b.y) + 17, UNIT.f, { fill: C.ink, size: 12 }), text(X(b.x), Y(b.y) - r - 7, String(i + 1), { fill: C.ink2, size: 12 })); });
  }
  if (lab) {
    const rows = [];
    if (s.bars.mode === 'layers') {
      const by = new Map();
      R.bars.forEach((b) => { const key = b.g === 'side' ? 'side' + b.layer : b.layer; (by.get(key) || by.set(key, []).get(key)).push(b); });
      for (const v of by.values()) rows.push({ y: v.reduce((t, b) => t + b.y, 0) / v.length, x: Math.max(...v.map((b) => b.x)), t: s.bars.layers[v[0].layer].As > 0 ? `${fmt(v.reduce((t, b) => t + b.A, 0) / 100, 1)} cm^{2}` : barSummary(v) });
    } else {
      // sopra e sotto diversi: un'etichetta per lato; uguali: bastano il lato superiore e un fianco, o il totale se il diametro e' uno solo
      const c = R.bars.filter((b) => b.g === 'corner'), hs = R.bars.filter((b) => b.g === 'h'), low = s.bars.perimeter.low, all = !low && new Set(R.bars.map((b) => b.d)).size === 1;
      const on = (sg) => { const a = c.filter((b) => sg * b.y > 0); if (a.length) rows.push({ y: a[0].y, x: Math.max(...a.map((b) => b.x)), t: barSummary(all ? R.bars : R.bars.filter((b) => b.g !== 'h' && sg * b.y > 0)).replace(/ \+ /g, '+') }); };
      on(1); if (low) on(-1);
      if (!all && hs.length) { const f = hs.filter((b) => b.x > 0); rows.push({ y: f[f.length >> 1].y, x: f[0].x, t: barSummary(f) }); }
    }
    rows.sort((a, b) => b.y - a.y);
    let last = -Infinity;
    for (const q of rows) {
      const y0 = Y(q.y), y = Math.max(y0, last + 16), xr = X(xmax) + 10; last = y;
      out.push(h('path', { d: `M${P2(X(q.x) + 5)} ${P2(y0)}L${P2(xr - 4)} ${P2(y0)}L${P2(xr + 2)} ${P2(y)}`, fill: 'none', stroke: C.ink3, 'stroke-width': 1 }), text(xr + 5, y + 4, q.t, { fill: C.ink, size: 12.5, anchor: 'start', weight: 600, halo: C.bg }));
    }
  }

  // ---- vertici modificabili ----
  if (o.onVertex && g.type === 'poly') g.contours.forEach((c, i) => c.forEach((p, j) => over.push(h('rect', { key: `v${i}-${j}`, x: P2(X(p[0]) - 5), y: P2(Y(p[1]) - 5), width: 10, height: 10, fill: C.bg, stroke: C.ink, 'stroke-width': 1.5, style: 'cursor:move', ...o.onVertex(i, j) }))));

  return {
    node: h('svg', { width: w, height: H0, viewBox: `0 0 ${w} ${H0}`, 'font-family': NUM, role: 'img', 'aria-label': 'Disegno della sezione', ...(o.svg || {}) }, out, over),
    toWorld: (px, py) => [xmin + (px - ox) / k, ymax - (py - oy) / k], k,
  };
}

function diagrams(st, s, R, o) {
  const { C, x0, w, k, Y, flat, len } = o, out = [], el = st.kind === 'el', dirUp = st.ny >= 0;
  // posizione verticale di una fibra: allineata alla sezione se l'asse neutro e' orizzontale
  const yT = o.yc - (o.Hs * k) / 2, D = flat ? (v) => Y(dirUp ? v : -v) : (v) => yT + (st.smax - v) * k;
  const top = Math.min(D(st.smax), D(st.smin)), bot = Math.max(D(st.smax), D(st.smin)), col = [x0 + w * 0.23, x0 + w * 0.585];
  const head = (x, t) => out.push(text(x, Math.max(14, top - 23), t, { fill: C.ink2, size: 12, font: TXT }));
  if (flat) for (const v of [st.smax, st.smin, ...(st.sNA != null && st.sNA > st.smin && st.sNA < st.smax ? [st.sNA] : [])]) out.push(line(o.xr + 4, D(v), x0 + w - 12, D(v), v === st.sNA ? C.ink : C.line, v === st.sNA ? 1.1 : 1, { dash: v === st.sNA ? '14 4 3 4' : '2 3' }));
  else out.push(text(x0 + w / 2, Math.min(o.h - 6, bot + 30), "lungo la normale all'asse neutro", { fill: C.ink2, size: 11.5, font: TXT }));

  // strati di barre con la stessa quota
  const lay = new Map(), P = (b) => b.x * st.nx + b.y * st.ny;
  R.bars.forEach((b, i) => { const key = Math.round(P(b)); const q = lay.get(key) || { s: P(b), F: 0, A: 0, v: st.bar[i], e: el ? null : st.strain[i] }; q.F += st.bar[i] * b.A; q.A += b.A; lay.set(key, q); });
  const layers = [...lay.values()].sort((a, b) => a.s - b.s), low = layers[0];

  // ---- primo diagramma: deformazioni (SLU) o tensioni lineari (esercizio) ----
  const c0 = col[0], half = w * 0.19;
  if (!el) {
    head(c0, 'Deformazioni [‰]');
    const eT = st.top, eB = st.bot, eMin = low ? Math.min(eB, st.at(low.s)) : eB, sc = (2 * half - 34) / Math.max(1e-6, Math.max(eT, 0) - Math.min(eMin, 0)), z = c0 - half + 12 - Math.min(eMin, 0) * sc + 5, xe = (v) => z + v * sc;
    const na = st.sNA != null && st.sNA > st.smin && st.sNA < st.smax;
    const poly = (a, b, c) => out.push(h('path', { d: `M${P2(z)} ${P2(D(a))}L${P2(xe(st.at(a)))} ${P2(D(a))}L${P2(xe(st.at(b)))} ${P2(D(b))}L${P2(z)} ${P2(D(b))}Z`, fill: c, 'fill-opacity': 0.13, stroke: c, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }));
    if (na) { poly(st.smax, st.sNA, C.comp); poly(st.sNA, st.smin, C.tens); } else poly(st.smax, st.smin, eT > 0 ? C.comp : C.tens);
    out.push(line(z, top - 4, z, bot + 4, C.ink, 1.2));
    if (eT > 1e-7) out.push(text(xe(eT) + 5, D(st.smax) + (D(st.smax) < o.yc ? 13 : -5), `ε_{c} ${fmt(eT * 1e3, 2)}`, { fill: C.comp, size: 12.5, anchor: 'start', halo: C.bg, weight: 600 }));
    if (low) {
      const v = st.at(low.s), y = D(low.s);
      out.push(line(z, y, xe(v), y, v >= 0 ? C.comp : C.tens, 2.2));
      if (v < 0) out.push(text(Math.max(xe(v) + Math.min(10, (z - xe(v)) * 0.2), x0 + 4), y + (y > o.yc ? -6 : 14), `ε_{s} ${fmt(-v * 1e3, 2)}`, { fill: C.tens, size: 12.5, anchor: 'start', halo: C.bg, weight: 600 }));
    }
  } else {
    head(c0, `Tensioni [${UNIT.s}]`);
    const n = st.el.n, na = st.sNA != null && st.sNA > st.smin && st.sNA < st.smax, sB = low ? Math.min(0, st.at(low.s)) : Math.min(0, st.bot), sc = (2 * half - 34) / Math.max(1e-9, Math.max(st.top, 0) - sB), z = c0 - half + 12 - sB * sc + 5, xe = (v) => z + v * sc;
    const a = na ? st.sNA : st.top > 0 ? st.smin : st.smax;
    if (st.top > 0) out.push(h('path', { d: `M${P2(z)} ${P2(D(st.smax))}L${P2(xe(st.top))} ${P2(D(st.smax))}L${P2(xe(Math.max(0, st.at(a))))} ${P2(D(a))}L${P2(z)} ${P2(D(a))}Z`, fill: C.comp, 'fill-opacity': 0.15, stroke: C.comp, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }), text(xe(st.top) + 5, D(st.smax) + (D(st.smax) < o.yc ? 13 : -5), `σ_{c} ${sS(st.top)}`, { fill: C.comp, size: 12.5, anchor: 'start', halo: C.bg, weight: 600 }));
    if (low && st.at(low.s) < 0) out.push(line(z, D(a), xe(st.at(low.s)), D(low.s), C.tens, 1.3, { dash: '5 3' }), line(z, D(low.s), xe(st.at(low.s)), D(low.s), C.tens, 2.2), text(x0 + 4, D(low.s) + (D(low.s) > o.yc ? 16 : -6), `σ_{s}/n ${sS(-st.at(low.s))}  (σ_{s} ${sS(-low.v)}, n ${fmt(n, n % 1 ? 1 : 0)})`, { fill: C.tens, size: 12, anchor: 'start', halo: C.bg, weight: 600 }));
    out.push(line(z, top - 4, z, bot + 4, C.ink, 1.2));
  }

  // ---- secondo diagramma: tensioni nel calcestruzzo e risultanti ----
  const z = col[1], ws = w * 0.11;
  head(col[1] + w * 0.07, el || w < 340 ? `Risultanti [${UNIT.f}]` : `Tensioni e risultanti [${UNIT.f}]`);
  out.push(line(z, top - 4, z, bot + 4, C.ink, 1.2));
  const c = R.mat.concrete, sa = st.sNA != null ? Math.max(st.sNA, st.smin) : st.smin;
  if (!el && st.top > 0) {
    const pts = []; for (let i = 0; i <= 24; i++) { const v = st.smax + ((sa - st.smax) * i) / 24; pts.push(`L${P2(z + (concreteStress(st.at(v), (o.cc || c)) / c.fcd) * ws)} ${P2(D(v))}`); }
    out.push(h('path', { d: `M${P2(z)} ${P2(D(st.smax))}${pts.join('')}L${P2(z)} ${P2(D(sa))}Z`, fill: C.comp, 'fill-opacity': 0.15, stroke: C.comp, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }));
    out.push(text(z + ws / 2, D(st.smax) + (D(st.smax) < o.yc ? -5 : 14), `f_{cd} ${fS(c.fcd, 1)}`, { fill: C.comp, size: 11.5, halo: C.bg }));
  }
  const q = el ? elasticResultants(st, R) : resultants(st.st, R.bars, R.tendons, R.ref), fmax = Math.max(q.C, q.T, 1), La = w * 0.15;
  const kn = (v) => (v >= 1e5 ? fF(v / 1e3, 0) : sF(v / 1e3));
  const xL = z + ws + 8;
  if (q.C > fmax * 1e-3) out.push(arrow(z + ws + La * (0.35 + 0.65 * (q.C / fmax)) + 6, D(q.sC), z + ws + 6, C.comp, 2.6), text(xL + 2, D(q.sC) - 7, `C ${kn(q.C)}`, { fill: C.comp, size: 12.5, anchor: 'start', weight: 600, halo: C.bg }));
  if (q.T > fmax * 1e-3) {
    out.push(arrow(z, D(q.sT), z - La * (0.35 + 0.65 * (q.T / fmax)), C.tens, 2.6), text(z + 6, D(q.sT) + 4, `T ${kn(q.T)}`, { fill: C.tens, size: 12.5, anchor: 'start', weight: 600, halo: C.bg }));
    if (q.C > fmax * 0.02 && Math.abs(D(q.sT) - D(q.sC)) > 40) { const xz = x0 + w - 14; out.push(dim(Math.min(D(q.sC), D(q.sT)), Math.max(D(q.sC), D(q.sT)), xz, `z ${len(Math.abs(q.sC - q.sT))}`, 'v', C)); }
  }
  // x e d
  if (flat && st.sNA != null && st.x > 0 && st.sNA > st.smin) {
    const xd = x0 + 2, a = D(st.smax), b = D(st.sNA);
    if (Math.abs(a - b) > 8) out.push(dim(Math.min(a, b), Math.max(a, b), xd + 4, `x ${len(st.x)}`, 'v', C));
  }
  return out;
}

function elasticResultants(st, R) {
  const e = st.el; let T = 0, Ts = 0, C = 0, Cs = 0;
  const add = (f, v) => { if (f >= 0) { C += f; Cs += f * v; } else { T -= f; Ts -= f * v; } };
  R.bars.forEach((b, i) => add(-e.barStress[i] * b.A, b.x * st.nx + b.y * st.ny));
  R.tendons.forEach((t, i) => add(-e.tendonStress[i] * t.A, t.x * st.nx + t.y * st.ny));
  if (R.def.net) for (const b of [...R.bars, ...R.tendons]) { const v = b.x * st.nx + b.y * st.ny, f = Math.max(0, st.at(v)) * b.A; C -= f; Cs -= f * v; }
  // calcestruzzo compresso: integrazione a strisce lungo la normale
  const lo = st.sNA != null ? Math.max(st.smin, st.sNA) : st.smin, n = 60;
  if (st.smax > lo) for (let i = 0; i < n; i++) {
    const a = lo + ((st.smax - lo) * i) / n, b = a + (st.smax - lo) / n, m = (a + b) / 2;
    const z = clipContours(clipContours(R.contours, -a, st.nx, st.ny), b, -st.nx, -st.ny), A = z.reduce((t, p) => t + p.reduce((q, v, j) => { const r = p[(j + 1) % p.length]; return q + (v[0] * r[1] - r[0] * v[1]) / 2; }, 0), 0);
    add(Math.max(0, st.at(m)) * A, m);
  }
  return { C, sC: C ? Cs / C : null, T, sT: T ? Ts / T : null };
}

export { rich };
