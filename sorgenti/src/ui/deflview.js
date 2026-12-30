// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disegno della freccia: trave con vincoli, carico e fessure, deformata ingrandita e, allineati sotto, i momenti.

import { h } from './vdom.js';
import { NUM, TXT } from './palette.js';
import { text } from './scene.js';
import { niceTicks } from './charts.js';
import { deflectionAt } from '../engine/deflection.js';
import { perMetre } from '../app/explain.js';
import { fmt } from '../app/format.js';
import { UNIT, decF, tM } from '../app/units.js';

const P1 = (v) => v.toFixed(1), mm = (v) => `${fmt(v, 1)} mm`;
/** Ingrandimento tondo (una cifra e degli zeri) che non supera v. */
export function roundScale(v) { const e = 10 ** Math.floor(Math.log10(Math.max(v, 1))), q = v / e; return Math.max(1, Math.floor(q + 1e-9) * e); }

/** Deformata a lungo termine per il disegno in tre dimensioni: vedi elementScene. null se non c'e'. */
export function sagOf(R) {
  const D = R.defl; if (!D || !D.end || !(D.f > 0)) return null;
  const n = roundScale((D.L * (D.ends === 'me' ? 0.1 : 0.06)) / D.f), k = D.L / R.element.L;
  return { dir: D.axis === 'y' ? 'x' : 'y', scale: n, at: (z) => (n / k) * deflectionAt(D.end, z * k), label: `Freccia a lungo termine ${mm(D.f)}, disegnata ${n > 1 ? `${n} volte più grande` : 'in scala'}` };
}

/** Incastro: linea spessa con le tacche. dir = -1 a sinistra, 1 a destra. */
const clamp = (x, y, dir, C) => h('path', { d: `M${P1(x)} ${P1(y - 24)}V${P1(y + 24)}` + [-18, -8, 2, 12, 22].map((t) => `M${P1(x)} ${P1(y + t)}l${dir * 9} -8`).join(''), stroke: C.ink, 'stroke-width': 1.8, fill: 'none' });
/** Appoggio: triangolo sulla sua base; con roll il carrello. */
const rest = (x, y, roll, C) => h('path', { d: `M${P1(x)} ${P1(y)}l-9 15h18z` + (roll ? `M${P1(x - 13)} ${P1(y + 20)}h26` : `M${P1(x - 13)} ${P1(y + 15)}h26`), stroke: C.ink, 'stroke-width': 1.6, fill: C.bg, 'stroke-linejoin': 'round' });

/**
 * o = { w, h, C, R, hover, svg }. Restituisce { node, near } con near = punto della trave sotto il puntatore.
 * Momenti disegnati dalla parte delle fibre tese, come d'uso: positivi in basso.
 */
export function chartDefl(o) {
  const { w, h: H, C, R } = o, D = R.defl, out = [], svg = (kids) => h('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}`, 'font-family': NUM, role: 'img', 'aria-label': 'Deformata della trave e momenti', ...o.svg }, kids);
  const l = 70, r = 44, X = (x) => l + (x / D.L) * (w - l - r), line = (x1, y1, x2, y2, c, wd = 1, x = {}) => h('path', { d: `M${P1(x1)} ${P1(y1)}L${P1(x2)} ${P1(y2)}`, stroke: c, 'stroke-width': wd, fill: 'none', ...x });
  const path = (pts) => 'M' + pts.map(([x, y]) => `${P1(x)} ${P1(y)}`).join('L');
  // ---- carico ----
  const top = 34, yb = 82, half = Math.round(Math.max(H * 0.58, Math.min(H * 0.64, 225)));
  out.push(h('rect', { x: X(0), y: top, width: P1(X(D.L) - X(0)), height: 24, fill: C.ink2, 'fill-opacity': 0.08 }), line(X(0), top, X(D.L), top, C.ink2, 1.2));
  const nA = Math.max(6, Math.round((w - l - r) / 46)); out.push(h('path', { d: Array.from({ length: nA + 1 }, (_, i) => { const x = P1(X((D.L * i) / nA)); return `M${x} ${top}V${top + 23}m-3 -6l3 6l3 -6`; }).join(''), stroke: C.ink2, 'stroke-width': 1, fill: 'none' }));
  out.push(text(l, 20, `p = ${perMetre(D.p.qp)}`, { fill: C.ink, size: 14, weight: 600, anchor: 'start' }), text(w - r, 20, `rara ${perMetre(D.p.rare)}`, { fill: C.ink2, size: 12.5, anchor: 'end' }), w > 560 ? text(l + 118, 20, 'combinazione quasi permanente', { fill: C.ink2, size: 12.5, anchor: 'start', font: TXT }) : null);
  // ---- trave, fessure, vincoli ----
  const t = 9; out.push(h('rect', { x: X(0), y: yb - t, width: P1(X(D.L) - X(0)), height: 2 * t, fill: C.conc, stroke: C.concLine, 'stroke-width': 1.3 }));
  if (D.end) {
    const marks = []; for (const [a, b] of D.end.zones) { const n = Math.max(1, Math.round((X(b) - X(a)) / 13)); for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n, M = D.end.pts.reduce((q, p) => (Math.abs(p.x - x) < Math.abs(q.x - x) ? p : q)).M, s = M >= 0 ? 1 : -1; marks.push(`M${P1(X(x))} ${P1(yb + s * t)}v${P1(-s * (t + 2))}`); } }
    if (marks.length) out.push(h('path', { d: marks.join(''), stroke: C.bad, 'stroke-width': 1.3, fill: 'none' }));
  }
  if (D.ends === 'aa') out.push(rest(X(0), yb + t, false, C)); else out.push(clamp(X(0), yb, -1, C));
  if (D.ends === 'ii') out.push(clamp(X(D.L), yb, 1, C)); else if (D.ends !== 'me') out.push(rest(X(D.L), yb + t, true, C));
  if (!D.end) return { node: svg([out, text(w / 2, half, D.todo ? 'Scrivi almeno un carico nel riquadro «Freccia» a sinistra.' : 'La freccia non si può calcolare: la sezione si fessura dove non ci sono barre tese.', { fill: C.ink2, size: 13.5, font: TXT })]), near: null };

  // ---- deformata ----
  const y0 = yb + t + 46, y1 = half - 26, room = Math.max(20, y1 - y0 - 18), px = (w - l - r) / D.L, n = roundScale(room / (D.f * px)), Y = (v) => y0 + v * n * px;
  const shape = (b) => path(b.pts.map((q) => [X(q.x), Y(q.v)])), at = D.end.max, xm = X(at.x), side = D.ends === 'me';
  out.push(line(X(0), y0, X(D.L), y0, C.ink3, 1, { 'stroke-dasharray': '6 5' }));
  if (D.first) out.push(h('path', { d: shape(D.first), stroke: C.ink3, 'stroke-width': 1.6, fill: 'none', 'stroke-dasharray': '2 4', 'stroke-linecap': 'round' }));
  out.push(h('path', { d: shape(D.now), stroke: C.ink2, 'stroke-width': 1.8, fill: 'none', 'stroke-dasharray': '8 4' }), h('path', { d: shape(D.end), stroke: C.acc, 'stroke-width': 3, fill: 'none', 'stroke-linejoin': 'round' }));
  out.push(line(xm, y0, xm, Y(at.v), C.ink, 1.2), h('path', { d: `M${P1(xm - 4)} ${P1(y0 + 4)}l8 -8M${P1(xm - 4)} ${P1(Y(at.v) + 4)}l8 -8`, stroke: C.ink, 'stroke-width': 1.2 }));
  out.push(text(side ? xm - 10 : xm, Y(at.v) + 19, mm(D.f), { fill: C.ink, size: 15, weight: 600, anchor: side ? 'end' : 'middle', halo: C.bg }));
  out.push(text(l - 8, y0 - 11, 'Deformata', { fill: C.ink, size: 12.5, anchor: 'start', font: TXT, halo: C.bg }), text(w - r, y0 - 11, n > 1 ? `ingrandita ${n} volte` : 'in scala', { fill: C.ink2, size: 12, anchor: 'end', font: TXT, halo: C.bg }));

  // ---- momenti: il positivo sta in basso, dalla parte tesa ----
  const m0 = half + 24, m1 = H - 32, Ms = D.end.pts.map((q) => q.M / UNIT.M), law = D.laws.long, up = -law.neg.Mf / UNIT.M, dn = law.pos.Mf / UNIT.M, lo = Math.min(0, ...Ms), hi = Math.max(0, ...Ms), pad = (hi - lo) * 0.08, k = 18 / Math.max(50, m1 - m0), a = lo < 0 ? lo - Math.max((hi - lo) * 0.17, ((hi - lo + (hi > 0 ? pad : 0)) * k) / (1 - k)) : 0, b = hi > 0 ? hi + pad : 0, Z = (v) => m0 + ((v - a) / (b - a)) * (m1 - m0);
  if (m1 - m0 > 50) {
    const tk = niceTicks(a, b, Math.max(2, Math.round((m1 - m0) / 42)));
    for (const [p, q] of D.end.zones) out.push(h('rect', { x: P1(X(p)), y: m0, width: P1(X(q) - X(p)), height: P1(m1 - m0), fill: C.bad, 'fill-opacity': 0.06 }));
    for (const v of tk.ticks) out.push(line(l, Z(v), w - r, Z(v), v === 0 ? C.axis : C.grid, v === 0 ? 1.4 : 1), text(l - 8, Z(v) + 4, fmt(v, tk.dec), { fill: C.ink2, size: 11.5, anchor: 'end' }));
    const tx = niceTicks(0, D.L / 1000, Math.max(3, Math.round((w - l - r) / 110))); for (const v of tx.ticks) out.push(text(X(v * 1000), H - 12, fmt(v, tx.dec) + (v === 0 ? ' m' : ''), { fill: C.ink2, size: 11.5 }));
    out.push(h('path', { d: path([[X(0), Z(0)], ...D.end.pts.map((q) => [X(q.x), Z(q.M / UNIT.M)]), [X(D.L), Z(0)]]) + 'Z', fill: C.ink2, 'fill-opacity': 0.12 }), h('path', { d: path(D.end.pts.map((q) => [X(q.x), Z(q.M / UNIT.M)])), stroke: C.ink, 'stroke-width': 2, fill: 'none', 'stroke-linejoin': 'round' }));
    for (const v of [up, dn]) if (Number.isFinite(v) && v > a && v < b) out.push(line(l, Z(v), w - r, Z(v), C.bad, 1.2, { 'stroke-dasharray': '5 4', 'stroke-opacity': 0.85 }), text(w - r - 4, Z(v) + (v > 0 ? 14 : -5), `M_{f} = ${fmt(v, decF(1))}`, { fill: C.ink2, size: 12, anchor: 'end', halo: C.bg }));
    const mid = D.end.pts.reduce((q, p) => (p.M > q.M ? p : q)), ends = D.ends === 'aa' ? [] : D.ends === 'ii' ? [D.end.pts[0], D.end.pts[D.end.pts.length - 1]] : [D.end.pts[0]];
    if (mid.M > 1) out.push(text(X(mid.x), Z(mid.M / UNIT.M) - 8, tM(mid.M / 1e6), { fill: C.ink, size: 13, weight: 600, halo: C.bg }));
    ends.forEach((q, i) => out.push(text(X(q.x) + (i ? -2 : 2), Z(q.M / UNIT.M) - 6, tM(q.M / 1e6), { fill: C.ink, size: 13, weight: 600, anchor: i ? 'end' : 'start', halo: C.bg })));
    out.push(text(l - 8, m0 - 10, `Momento [${UNIT.m}], dalla parte delle fibre tese`, { fill: C.ink, size: 12.5, anchor: 'start', font: TXT, halo: C.bg }));
  }
  let near = null;
  if (o.hover && o.hover[0] > l - 12 && o.hover[0] < w - r + 12) {
    const x = Math.max(0, Math.min(D.L, ((o.hover[0] - l) / (w - l - r)) * D.L)); near = D.end.pts.reduce((q, p) => (Math.abs(p.x - x) < Math.abs(q.x - x) ? p : q));
    near = { ...near, now: deflectionAt(D.now, near.x), first: D.first ? deflectionAt(D.first, near.x) : null };
    out.push(line(X(near.x), y0, X(near.x), m1, C.ink3), ...[[Y(near.v), C.acc], [Y(near.now), C.ink2], ...(m1 - m0 > 50 ? [[Z(near.M / UNIT.M), C.ink]] : [])].map(([y, c]) => h('circle', { cx: P1(X(near.x)), cy: P1(y), r: 4, fill: c, stroke: C.bg, 'stroke-width': 1.5 })));
  }
  return { node: svg(out), near };
}
