// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Grafici: domini di resistenza, momento-curvatura e dominio tridimensionale.
// Un solo asse per grafico, griglia leggera, curve da 2 px, marcatori con anello di stacco.

import { h } from './vdom.js';
import { NUM, TXT } from './palette.js';
import { text } from './scene.js';
import { fmt, ratioText, sig } from '../app/format.js';
import { UNIT } from '../app/units.js';
import { curvatureData, resistances } from '../app/analysis.js';
import { LOCK } from '../app/scope.js';
import { curvatureLine } from '../app/service.js';
import { alongMoment } from '../engine/curvature.js';

const P2 = (v) => v.toFixed(1), kN = 1e3, kNm = 1e6;          // i dati delle combinazioni sono in kN e kNm, i grafici nelle unita' in uso (UNIT)

export function niceTicks(a, b, n = 6) {
  const span = Math.max(1e-12, b - a), raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw * 0.999) || 10 * p;
  const out = []; for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9 * span; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return { ticks: out, step, dec: Math.max(0, Math.min(4, -Math.floor(Math.log10(step) + 1e-9) + (step / p === 2.5 && p < 10 ? 1 : 0))) };
}

/** Riquadro con assi e griglia. Restituisce scale e nodi di base. */
export function frame(o) {
  const { w, h: H, C } = o, m = { l: 64, r: 22, t: 30, b: 40, ...o.margin };
  const [x0, x1] = o.x, [y0, y1] = o.y, X = (v) => m.l + ((v - x0) / (x1 - x0)) * (w - m.l - m.r), Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
  const tx = niceTicks(x0, x1, Math.max(3, Math.round((w - m.l - m.r) / 95))), ty = niceTicks(y0, y1, Math.max(3, Math.round((H - m.t - m.b) / 55))), out = [];
  for (const v of tx.ticks) out.push(h('line', { x1: P2(X(v)), x2: P2(X(v)), y1: m.t, y2: H - m.b, stroke: v === 0 ? C.axis : C.grid, 'stroke-width': 1 }), text(X(v), H - m.b + 16, fmt(v, tx.dec), { fill: C.ink2, size: 11.5 }));
  for (const v of ty.ticks) out.push(h('line', { x1: m.l, x2: w - m.r, y1: P2(Y(v)), y2: P2(Y(v)), stroke: v === 0 ? C.axis : C.grid, 'stroke-width': 1 }), text(m.l - 8, Y(v) + 4, fmt(v, ty.dec), { fill: C.ink2, size: 11.5, anchor: 'end' }));
  out.push(text(w - m.r, H - 6, o.xlabel, { fill: C.ink, size: 12.5, anchor: 'end' }), text(m.l - 8, m.t - 13, o.ylabel, { fill: C.ink, size: 12.5, anchor: 'start' }));
  return { X, Y, m, nodes: out, inv: (px, py) => [x0 + ((px - m.l) / (w - m.l - m.r)) * (x1 - x0), y0 + ((H - m.b - py) / (H - m.t - m.b)) * (y1 - y0)] };
}

const curve = (pts, X, Y, close) => pts.map((p, i) => (i ? 'L' : 'M') + P2(X(p[0])) + ' ' + P2(Y(p[1]))).join('') + (close ? 'Z' : '');
const pad = (a, b, f = 0.07) => { const d = (b - a) * f || 1; return [a - d, b + d]; };

/** Marcatore di una combinazione: cerchio se verificata (giallo se e' da controllare il lembo opposto), croce se no; vuoto se il punto non sta nel piano del grafico. */
export function mark(x, y, ok, C, o = {}) {
  const c = !ok ? C.bad : o.look ? C.warn : C.ok, r = o.sel ? 6 : 4.5, out = [];
  if (o.sel) out.push(h('circle', { cx: P2(x), cy: P2(y), r: r + 5, fill: C.acc, stroke: C.ink, 'stroke-width': 1 }));
  if (ok) out.push(h('circle', { cx: P2(x), cy: P2(y), r, fill: o.hollow ? C.bg : c, stroke: o.hollow ? c : C.bg, 'stroke-width': 2 }));
  else out.push(h('path', { d: `M${P2(x - r)} ${P2(y - r)}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`, stroke: C.bg, 'stroke-width': 6, fill: 'none' }), h('path', { d: `M${P2(x - r)} ${P2(y - r)}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`, stroke: c, 'stroke-width': o.hollow ? 1.6 : 2.6, fill: 'none' }));
  return out;
}

const svg = (o, kids, extra) => h('svg', { width: o.w, height: o.h, viewBox: `0 0 ${o.w} ${o.h}`, 'font-family': NUM, role: 'img', ...extra }, kids);
const memo = (R, key, f) => { const m = (R.memo ||= new Map()); if (!m.has(key)) m.set(key, f()); return m.get(key); };
export const loadName = (l, i) => l.name || `${l.type} ${i + 1}`;

// ---------------------------------------------------------------- dominio N-M

const uls = (R) => R.loads.filter((l) => l.flex);

/** Momenti resistenti a N della combinazione, calcolati una volta sola. */
export const momentsOf = (R, i) => memo(R, 'res' + i, () => resistances(R, i));

/**
 * Curva N-M: asse 'x', 'y' oppure 'd' (direzione del momento della combinazione scelta). Nelle verifiche rette di una
 * sezione non simmetrica l'asse neutro e' libero di inclinarsi, come nella verifica.
 */
export function curveNM(R, axis, L) {
  return memo(R, `nm|${axis}|${axis === 'd' && L ? L.index : ''}|${L && L.sec !== R.sec ? L.load.type : ''}`, () => {
    const one = (sec) => {
      const free = R.skew && axis === R.kind.axis;
      if (axis !== 'd' && !free) return sec.interaction(axis, 44).map((p) => ({ N: p.N / UNIT.F, M: p.M / UNIT.M, eT: p.eTop, eB: p.eBot }));
      const a = free ? { Mx: axis === 'x' ? 1 : 0, My: axis === 'x' ? 0 : 1 } : L.flex.act, M = Math.hypot(a.Mx, a.My) || 1, ux = a.Mx / M, uy = a.My / M, { Nmin, Nmax } = sec.axialLimits(), up = [], dn = [];
      for (let i = 0; i <= 36; i++) {
        const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / 36), N = Nmin + (Nmax - Nmin) * (0.0005 + 0.999 * t), B = sec.scaleN;
        const p = sec.check(N, ux * B, uy * B), q = sec.check(N, -ux * B, -uy * B);
        if (p.MR) up.push({ N: N / UNIT.F, M: p.MR / UNIT.M, eT: p.state.eTop, eB: p.state.eBot });
        if (q.MR) dn.push({ N: N / UNIT.F, M: -q.MR / UNIT.M, eT: q.state.eTop, eB: q.state.eBot });
      }
      return [...up, ...dn.reverse()];
    };
    const out = { main: one(R.sec), extra: null };
    if (R.secEl) out.extra = { pts: one(R.secEl), label: 'Limite sostanzialmente elastico (SLV non dissipativo)' };
    else if (L && L.sec && L.sec !== R.sec) out.extra = { pts: one(L.sec), label: 'Dominio per la combinazione eccezionale' };
    return out;
  });
}

/** Momenti positivo e negativo della curva a N assegnato, per il puntatore e la tabella. */
export function momentsAt(pts, N) {
  let hi = -Infinity, lo = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a.N <= N && b.N > N) || (b.N <= N && a.N > N)) { const M = a.M + ((N - a.N) / (b.N - a.N)) * (b.M - a.M); hi = Math.max(hi, M); lo = Math.min(lo, M); }
  }
  return hi === -Infinity ? null : { hi, lo };
}

export function chartNM(o) {
  const { R, L, C, axis } = o, { main, extra } = curveNM(R, axis, L);
  const comp = (l) => { const a = l.flex.act || { N: l.load.N * kN, Mx: l.load.Mx * kNm, My: l.load.My * kNm }; return axis === 'y' ? a.My : axis === 'x' ? a.Mx : Math.hypot(a.Mx, a.My); };
  const off = (l) => { const a = l.flex.act; if (!a) return false; const M = Math.hypot(a.Mx, a.My); return axis === 'x' ? Math.abs(a.My) > 0.02 * M : axis === 'y' ? Math.abs(a.Mx) > 0.02 * M : false; };
  const list = uls(R).filter((l) => axis !== 'd' || l === L).filter((l) => Number.isFinite(comp(l))), pts = list.map((l) => ({ l, N: (l.flex.act ? l.flex.act.N : l.load.N * kN) / UNIT.F, M: comp(l) / UNIT.M, off: off(l) }));
  const Ns = [...main.map((p) => p.N), ...pts.map((p) => p.N)], Ms = [...main.map((p) => p.M), ...pts.map((p) => p.M), 0];
  const f = frame({ ...o, x: pad(Math.min(...Ns), Math.max(...Ns)), y: pad(Math.min(...Ms), Math.max(...Ms)), xlabel: `N [${UNIT.f}]  (compressione positiva)`, ylabel: axis === 'd' ? `M nella direzione della combinazione [${UNIT.m}]` : `M_{${axis}} [${UNIT.m}]` });
  const { X, Y } = f, kids = [...f.nodes];
  kids.push(h('path', { d: curve(main.map((p) => [p.N, p.M]), X, Y, true), fill: C.ink, 'fill-opacity': 0.05, stroke: C.ink, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  if (extra) kids.push(h('path', { d: curve(extra.pts.map((p) => [p.N, p.M]), X, Y, true), fill: 'none', stroke: C.ink2, 'stroke-width': 1.6, 'stroke-dasharray': '6 4', 'stroke-linejoin': 'round' }));
  const sel = pts.find((p) => p.l === L), cut = cutNM(R, L, axis);
  if (cut) {
    // tratto resistente allo sforzo normale della combinazione, fra M_Rd negativo e positivo
    const x = P2(X(cut.N)), seg = (c, w) => h('line', { x1: x, x2: x, y1: P2(Y(cut.hi)), y2: P2(Y(cut.lo)), stroke: c, 'stroke-width': w });
    kids.push(seg(C.acc, 7), seg(C.ink, 1.4), text(X(cut.N) + 9, o.h - f.m.b - 9, cut.N === 0 ? 'N = 0' : `N = ${sig(cut.N, 4)} ${UNIT.f}`, { fill: C.ink, size: 12.5, weight: 600, anchor: 'start', halo: C.bg }));
    for (const [M, t, dy] of [[cut.hi, '+', -9], [cut.lo, '−', 18]]) {
      const near = momentsAt(main, cut.N + 0.02 * (f.inv(o.w, 0)[0] - f.inv(0, 0)[0])), k = near ? (M > 0 ? near.hi > M : near.lo < M) : false, left = k && X(cut.N) > f.m.l + 120;
      kids.push(h('circle', { cx: x, cy: P2(Y(M)), r: 4.5, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }), text(X(cut.N) + (left ? -8 : 8), Y(M) + dy, `M_{Rd}^{${t}} = ${sig(M, 4)} ${UNIT.m}`, { fill: C.ink, size: 12.5, weight: 600, anchor: left ? 'end' : 'start', halo: C.bg }));
    }
  }
  for (const p of pts) if (p !== sel) kids.push(mark(X(p.N), Y(p.M), p.l.flex.ok, C, { hollow: p.off, look: !!p.l.look }));
  if (sel) {
    kids.push(mark(X(sel.N), Y(sel.M), sel.l.flex.ok, C, { sel: true, hollow: sel.off, look: !!sel.l.look }));
    const right = X(sel.N) < o.w - 190;
    kids.push(text(X(sel.N) + (right ? 15 : -15), Y(sel.M) - 10, `${loadName(sel.l.load, sel.l.index)}  ${ratioText(sel.l.flex.ratio)}`, { fill: C.ink, size: 12.5, weight: 600, anchor: right ? 'start' : 'end', halo: C.bg }));
  }
  if (o.hover) {
    const N = f.inv(o.hover[0], 0)[0], q = momentsAt(main, N);
    if (q) kids.push(h('line', { x1: P2(o.hover[0]), x2: P2(o.hover[0]), y1: f.m.t, y2: o.h - f.m.b, stroke: C.ink3, 'stroke-width': 1 }), [q.hi, q.lo].map((M) => h('circle', { cx: P2(o.hover[0]), cy: P2(Y(M)), r: 4, fill: C.ink, stroke: C.bg, 'stroke-width': 2 })));
  }
  return { node: svg(o, kids, { ...o.svg, 'aria-label': 'Dominio di resistenza N-M' }), f, pts: pts.map((p) => ({ x: X(p.N), y: Y(p.M), l: p.l })), main, extra, cut };
}

/** Nelle verifiche rette: M_Rd positivo e negativo a N della combinazione scelta (N = 0 nella flessione retta). */
export function cutNM(R, L, axis) {
  if (!L || !R.kind || R.kind.id === 'deviata' || axis !== R.kind.axis) return null;
  const q = momentsOf(R, L.index), p = q && (q.free ? q.free.p : q[axis + 'p']), n = q && (q.free ? q.free.n : q[axis + 'n']);
  return p && n ? { N: q.N / UNIT.kF, hi: p.M / UNIT.kM, lo: n.M / UNIT.kM } : null;
}

// ---------------------------------------------------------------- dominio Mx-My

export function sliceMM(R, L) {
  const N = L ? (L.flex && L.flex.act ? L.flex.act.N : L.load.N * kN) : 0, sec = (L && L.sec) || R.sec;
  return memo(R, `mm|${L ? L.index : ''}`, () => { const q = sec.slice(N, 96); return q ? { N, pts: q.ang.map((a, i) => ({ a, Mx: q.Mx[i] / UNIT.M, My: q.My[i] / UNIT.M })) } : { N, pts: [] }; });
}

export function chartMM(o) {
  const { R, L, C } = o, { N, pts } = sliceMM(R, L);
  const same = uls(R).filter((l) => { const a = l.flex.act; return a && Number.isFinite(a.Mx) && Number.isFinite(a.My) && Math.abs(a.N - N) <= Math.max(1e3, 0.01 * Math.abs(N)); });
  const dem = same.map((l) => ({ l, Mx: l.flex.act.Mx / UNIT.M, My: l.flex.act.My / UNIT.M }));
  const xs = [0, ...pts.map((p) => p.My), ...dem.map((p) => p.My)], ys = [0, ...pts.map((p) => p.Mx), ...dem.map((p) => p.Mx)];
  let [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  // stessa scala sui due assi: gli angoli si leggono come sono
  const m = { l: 64, r: 22, t: 30, b: 40 }, kx = (x1 - x0) / (o.w - m.l - m.r), ky = (y1 - y0) / (o.h - m.t - m.b), kk = Math.max(kx, ky);
  const gx = (kk * (o.w - m.l - m.r) - (x1 - x0)) / 2, gy = (kk * (o.h - m.t - m.b) - (y1 - y0)) / 2;
  const f = frame({ ...o, x: [x0 - gx, x1 + gx], y: [y0 - gy, y1 + gy], xlabel: `M_{y} [${UNIT.m}]`, ylabel: `M_{x} [${UNIT.m}]  a  N = ${sig(N / UNIT.F, 4)} ${UNIT.f}` }), { X, Y } = f, kids = [...f.nodes];
  if (pts.length) kids.push(h('path', { d: curve(pts.map((p) => [p.My, p.Mx]), X, Y, true), fill: C.ink, 'fill-opacity': 0.05, stroke: C.ink, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  const sel = dem.find((p) => p.l === L);
  if (sel && L.flex.MR) {
    const q = L.flex;
    kids.push(h('line', { x1: P2(X(0)), y1: P2(Y(0)), x2: P2(X(q.MRy / UNIT.M)), y2: P2(Y(q.MRx / UNIT.M)), stroke: C.ink2, 'stroke-width': 1.3, 'stroke-dasharray': '6 4' }), h('circle', { cx: P2(X(q.MRy / UNIT.M)), cy: P2(Y(q.MRx / UNIT.M)), r: 4, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }));
  }
  for (const p of dem) if (p !== sel) kids.push(mark(X(p.My), Y(p.Mx), p.l.flex.ok, C));
  if (sel) {
    kids.push(mark(X(sel.My), Y(sel.Mx), sel.l.flex.ok, C, { sel: true }));
    const right = X(sel.My) < o.w - 190;
    kids.push(text(X(sel.My) + (right ? 15 : -15), Y(sel.Mx) - 10, `${loadName(sel.l.load, sel.l.index)}  ρ_{M} = ${fmt(sel.l.flex.ratio, 3)}`, { fill: C.ink, size: 12.5, weight: 600, anchor: right ? 'start' : 'end', halo: C.bg }));
  }
  let near = null;
  if (o.hover && pts.length) {
    const [my, mx] = f.inv(...o.hover), a = Math.atan2(mx, my); let best = Infinity;
    for (const p of pts) { let d = Math.abs(Math.atan2(p.Mx, p.My) - a); if (d > Math.PI) d = 2 * Math.PI - d; if (d < best) { best = d; near = p; } }
    kids.push(h('line', { x1: P2(X(0)), y1: P2(Y(0)), x2: P2(X(near.My)), y2: P2(Y(near.Mx)), stroke: C.ink3, 'stroke-width': 1 }), h('circle', { cx: P2(X(near.My)), cy: P2(Y(near.Mx)), r: 4.5, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }));
  }
  if (!pts.length) kids.push(text(o.w / 2, o.h / 2, 'Lo sforzo normale supera la resistenza della sezione.', { fill: C.ink2, size: 13, font: TXT }));
  return { node: svg(o, kids, { ...o.svg, 'aria-label': 'Dominio Mx-My' }), f, near, pts: dem.map((p) => ({ x: X(p.My), y: Y(p.Mx), l: p.l })) };
}

// ---------------------------------------------------------------- momento-curvatura

/** Diagramma allo stato limite ultimo per la combinazione i, asse 'x', 'y' oppure 'd' (direzione del suo momento). */
export const dataMK = (s, R, axis, i) => memo(R, `mk|${axis}|${i}`, () => curvatureData(s, R, axis, i, LOCK));
const NO_MK = { N: 'Diagramma non disponibile: lo sforzo normale supera la resistenza.', M: 'Diagramma non disponibile: con questo sforzo normale la sezione non ha riserva a flessione in questa direzione.' };

export function chartMK(o) {
  const { C, data: d } = o;
  if (!d || d.reason) return { node: svg(o, text(o.w / 2, o.h / 2, NO_MK[(d && d.reason) || 'N'], { fill: C.ink2, size: 13, font: TXT }), {}) };
  const K = 1e6, conf = d.cap && d.cap.confined, col = !!d.best, kMax = Math.max(d.ku, conf ? conf.ku : 0) * K, Mmax = Math.max(...d.pts.map((p) => p.M), conf ? conf.Mmax : 0, d.M) / UNIT.M;
  const f = frame({ ...o, x: [0, kMax * 1.06], y: [Math.min(0, (d.pts[0].M / UNIT.M) * 1.1), Mmax * 1.12], xlabel: 'Curvatura φ [10^{−3} 1/m]', ylabel: `${d.axis === 'd' ? 'M' : `M_{${d.axis}}`} [${UNIT.m}]  a  N = ${sig(d.N / UNIT.F, 4)} ${UNIT.f}` }), { X, Y } = f, kids = [...f.nodes];
  const at = (k, M) => [P2(X(k * K)), P2(Y(M / UNIT.M))];
  if (conf) kids.push(h('path', { d: curve(conf.pts.map((p) => [p.k * K, p.M / UNIT.M]), X, Y), fill: 'none', stroke: C.ink2, 'stroke-width': 1.8, 'stroke-dasharray': '7 4', 'stroke-linejoin': 'round' }));
  kids.push(h('path', { d: curve(d.pts.map((p) => [p.k * K, p.M / UNIT.M]), X, Y), fill: 'none', stroke: C.ink, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));
  if (d.duct) {
    const [xa, ya] = at(d.duct.kyd || 0, d.MRd), [xu] = at(d.ku, d.MRd), [x1, y1] = at(d.duct.k1, d.duct.M1), q = !!d.duct.mu;
    kids.push(!q ? null : h('path', { d: `M${P2(X(0))} ${P2(Y(0))}L${xa} ${ya}L${xu} ${ya}`, fill: 'none', stroke: C.ink3, 'stroke-width': 1.3 }), h('circle', { cx: x1, cy: y1, r: 4, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }));
    kids.push(text(+x1 + 8, +y1 + 14, "φ'_{yd}", { fill: C.ink2, size: 12, anchor: 'start', halo: C.bg }), !q ? null : text(Math.max(+xa, X(0) + 12), +ya - 8, 'φ_{yd}', { fill: C.ink2, size: 12, halo: C.bg }));
  }
  const end = (k, M, t, dy) => { const [x, y] = at(k, M), left = +x > o.w - 200; kids.push(h('circle', { cx: x, cy: y, r: 4.5, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }), text(+x + (left ? -8 : 8), +y + dy, t, { fill: C.ink, size: 12.5, anchor: left ? 'end' : 'start', weight: 600, halo: C.bg })); };
  const last = d.pts[d.pts.length - 1], up = (x) => (col ? Y((d.best.M1 + (d.N * (f.inv(x, 0)[0] / K) * d.L0 * d.L0) / 10) / UNIT.M) : 1e9), pe = at(d.ku, last.M);
  end(d.ku, last.M, `${conf ? 'non confinata, ' : ''}φ_{u} = ${fmt(d.ku * K, 1)}${d.duct && d.duct.mu ? `, μ_{φ} = ${fmt(d.duct.mu, 1)}` : ''}`, Math.min(-10, up(Math.min(+pe[0] + 150, o.w - f.m.r)) - pe[1] - 6));
  if (conf && d.cap.mu > d.duct.mu) end(conf.ku, conf.pts[conf.pts.length - 1].M, `nucleo confinato, μ_{φ} = ${fmt(d.cap.mu, 1)}`, 20);
  if (col) {
    const [x0, y0] = at(0, d.best.M1), e = kMax * 1.06 / K, [x2, y2] = at(e, d.best.M1 + (d.N * e * d.L0 * d.L0) / 10), [xb, yb] = at(d.best.k, d.best.M);
    kids.push(h('line', { x1: x0, y1: y0, x2, y2, stroke: C.ink2, 'stroke-width': 1.4, 'stroke-dasharray': '3 3' }), h('circle', { cx: xb, cy: yb, r: 5, fill: C.acc, stroke: C.ink, 'stroke-width': 1.5 }), text(o.w - f.m.r - 4, up(o.w - f.m.r - 100) + 17, `M_{1,Rd} = ${sig(d.best.M1 / UNIT.M)} ${UNIT.m}`, { fill: C.ink, size: 12.5, anchor: 'end', weight: 600, halo: C.bg }));
  }
  if (d.M > 0) kids.push(h('line', { x1: P2(X(0)), x2: o.w - f.m.r, y1: P2(Y(d.M / UNIT.M)), y2: P2(Y(d.M / UNIT.M)), stroke: C.ink3, 'stroke-width': 1, 'stroke-dasharray': '2 3' }), text(o.w - f.m.r - 4, Y(d.M / UNIT.M) - 5, `M_{Ed} = ${sig(d.M / UNIT.M)}`, { fill: C.ink2, size: 12, anchor: 'end', halo: C.bg }));
  let near = null;
  if (o.hover) {
    const k = f.inv(...o.hover)[0] / K, src = conf && k > d.ku ? conf.pts : d.pts;
    near = src.reduce((b, p) => (!b || Math.abs(p.k - k) < Math.abs(b.k - k) ? p : b), null);
    const [x, y] = at(near.k, near.M);
    kids.push(h('line', { x1: x, x2: x, y1: f.m.t, y2: o.h - f.m.b, stroke: C.ink3, 'stroke-width': 1 }), h('circle', { cx: x, cy: y, r: 4.5, fill: C.ink, stroke: C.bg, 'stroke-width': 2 }));
  }
  return { node: svg(o, kids, { ...o.svg, 'aria-label': 'Diagramma momento-curvatura' }), f, near };
}

// ---------------------------------------------------------------- curvatura in esercizio

/**
 * Dati del diagramma per una combinazione di esercizio, lungo la direzione del suo momento. at = i tre valori della
 * combinazione; held = la sezione era gia' fessurata da un'altra combinazione, quindi il punto sta fuori dalla curva.
 */
export const dataCurv = (s, R, L, time) => memo(R, `cu|${L.index}|${time}`, () => {
  const M = Math.hypot(L.load.Mx, L.load.My) * kNm, q = L.curv && L.curv.find((v) => v.id === time); if (!q) return null;
  if (!q.ok) return { reason: q.reason || 'La sezione fessurata non è in equilibrio con queste sollecitazioni.' };
  if (!(M > 0)) return { reason: 'Questa combinazione non ha momento: il diagramma non serve.' };
  const along = (k) => alongMoment(k, L.load), kf = L.state.k[2], Mf0 = L.load.N < 0 ? 0 : kf * M, top = Math.max(1.3 * M, Number.isFinite(Mf0) && Mf0 < 4 * M ? 1.25 * Mf0 : 0);
  const line = curvatureLine(s, R, L.load, L.load.N * kN, top, time), pts = line.pts.map((p) => ({ M: p.M, k: along(p.k), k1: along(p.one.k), k2: p.two.ok ? along(p.two.k) : null, zeta: p.zeta }));
  return { pts, Mf: line.Mf, M, N: L.load.N * kN, time, at: { k: along(q.k), k1: along(q.one.k), k2: q.two.ok ? along(q.two.k) : null }, zeta: q.zeta, held: q.cracked && kf > 1 - 1e-9, name: loadName(L.load, L.index) };
});

export function chartCurv(o) {
  const { C, data: d } = o;
  if (!d || !d.pts) return { node: svg(o, text(o.w / 2, o.h / 2, d ? d.reason : 'Diagramma non disponibile per questa combinazione.', { fill: C.ink2, size: 13, font: TXT }), {}) };
  const K = 1e6, last = d.pts[d.pts.length - 1], all = d.pts.flatMap((p) => [p.k1, p.k, ...(p.k2 == null ? [] : [p.k2])]), lo = Math.min(0, ...all) * K, hi = Math.max(...all, d.at.k, d.at.k2 ?? 0) * K;
  const f = frame({ ...o, margin: { r: 34 }, x: [lo * 1.05, lo + (hi - lo) * 1.08], y: [0, last.M / UNIT.M], xlabel: 'Curvatura χ [10^{−3} 1/m]', ylabel: `M [${UNIT.m}]${Math.abs(d.N) > 1 ? `  a  N = ${sig(d.N / UNIT.F, 4)} ${UNIT.f}` : ''}` }), { X, Y } = f, kids = [...f.nodes];
  const at = (k, M) => [P2(X(k * K)), P2(Y(M / UNIT.M))], put = (key, extra) => kids.push(h('path', { d: curve(d.pts.filter((p) => p[key] != null).map((p) => [p[key] * K, p.M / UNIT.M]), X, Y), fill: 'none', 'stroke-linejoin': 'round', ...extra }));
  put('k1', { stroke: C.ink2, 'stroke-width': 1.6, 'stroke-dasharray': '8 4' }); put('k2', { stroke: C.ink2, 'stroke-width': 1.6, 'stroke-dasharray': '8 4' });
  put('k', { stroke: C.ink, 'stroke-width': 2.4 });
  // i due stati si riconoscono dal numero in cima alla retta
  const num = (k, t) => { if (k == null) return; const [x, y] = at(k, last.M); kids.push(text(+x - 9, +y + 15, t, { fill: C.ink2, size: 12.5, weight: 600, anchor: 'end', halo: C.bg })); };
  num(last.k1, '1'); if (last.k2 == null || (last.k2 - last.k1) * K > (hi - lo) * 0.03) num(last.k2, '2');
  const xr = o.w - f.m.r - 4;
  if (Number.isFinite(d.Mf) && d.Mf > 0 && d.Mf < last.M) { const y = Y(d.Mf / UNIT.M); kids.push(h('line', { x1: P2(X(0)), x2: o.w - f.m.r, y1: P2(y), y2: P2(y), stroke: C.ink3, 'stroke-width': 1, 'stroke-dasharray': '2 3' }), text(xr, Math.abs(d.M - d.Mf) / UNIT.M * ((o.h - f.m.t - f.m.b) / (last.M / UNIT.M)) < 18 && d.M > d.Mf ? y + 14 : y - 5, `M_{f} = ${sig(d.Mf / UNIT.M)}`, { fill: C.ink2, size: 12, anchor: 'end', halo: C.bg })); }
  // combinazione scelta: i tre valori sulla stessa orizzontale, con la proiezione sull'asse delle curvature
  const yM = Y(d.M / UNIT.M), yb = Y(0), low = Number.isFinite(d.Mf) && d.Mf > d.M && ((d.Mf - d.M) / last.M) * (yb - f.m.t) < 18;
  kids.push(h('line', { x1: P2(X(0)), x2: o.w - f.m.r, y1: P2(yM), y2: P2(yM), stroke: C.ink3, 'stroke-width': 1 }), text(xr, low ? yM + 14 : yM - 5, `M = ${sig(d.M / UNIT.M)}`, { fill: C.ink, size: 12, weight: 600, anchor: 'end', halo: C.bg }));
  const marks = [[d.at.k1, 'χ_{1}', 0], [d.at.k2, 'χ_{2}', 0], [d.at.k, 'χ_{m}', 1]].filter(([k]) => k != null), xs = [];
  for (const [k, t, main] of [...marks].sort((a, b) => b[2] - a[2])) {
    const x = X(k * K), alone = xs.every((v) => Math.abs(v - x) > 22); xs.push(x);
    if (!main && !alone && Math.abs(xs[0] - x) < 3) continue;
    kids.push(h('line', { x1: P2(x), x2: P2(x), y1: P2(yM), y2: P2(yb), stroke: C.ink3, 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
    kids.push(h('circle', { cx: P2(x), cy: P2(yM), r: main ? 6 : 4, fill: main ? C.acc : C.bg, stroke: C.ink, 'stroke-width': 1.5 }));
    if (alone) kids.push(text(x + 5, yb - 7, t, { fill: main ? C.ink : C.ink2, size: 12.5, weight: main ? 600 : null, anchor: 'start', halo: C.bg }));
  }
  let near = null;
  if (o.hover) {
    const M = Math.max(0, Math.min(last.M, f.inv(...o.hover)[1] * UNIT.M)); near = d.pts.reduce((b, p) => (!b || Math.abs(p.M - M) <= Math.abs(b.M - M) ? p : b), null);
    const y = P2(Y(near.M / UNIT.M)); kids.push(h('line', { x1: P2(X(0)), x2: o.w - f.m.r, y1: y, y2: y, stroke: C.ink3, 'stroke-width': 1 }), ...[near.k1, near.k2, near.k].filter((k) => k != null).map((k) => h('circle', { cx: P2(X(k * K)), cy: y, r: 3.5, fill: C.ink, stroke: C.bg, 'stroke-width': 1.5 })));
  }
  return { node: svg(o, kids, { ...o.svg, 'aria-label': 'Diagramma momento-curvatura in esercizio' }), f, near };
}

// ---------------------------------------------------------------- dominio N-Mx-My in tre dimensioni

export function mesh(R) {
  return memo(R, 'mesh', () => {
    const { Nmin, Nmax } = R.sec.axialLimits(), nN = 22, nT = 40, rows = [];
    for (let i = 0; i <= nN; i++) {
      const N = Nmin + (Nmax - Nmin) * (0.5 - 0.5 * Math.cos((Math.PI * i) / nN)), q = i === 0 || i === nN ? null : R.sec.slice(N, nT);
      rows.push(q && q.ang.length === nT ? q.ang.map((_, j) => [q.My[j], q.Mx[j], N]) : new Array(nT).fill([0, 0, N]));
    }
    // ai vertici il momento non e' nullo se l'armatura e' asimmetrica
    for (const [i, k] of [[0, 1], [nN, nN - 1]]) { const c = rows[k].reduce((t, p) => [t[0] + p[0] / nT, t[1] + p[1] / nT], [0, 0]); rows[i] = rows[i].map((p) => [c[0], c[1], p[2]]); }
    let Mm = 1; for (const r of rows) for (const p of r) Mm = Math.max(Mm, Math.abs(p[0]), Math.abs(p[1]));
    return { rows, Nmin, Nmax, Mm, nT };
  });
}

/** Disegna su canvas; view = { yaw, pitch, zoom }. Restituisce le posizioni dei punti di carico. */
export function draw3D(cv, o) {
  const { R, L, C, view } = o, q = mesh(R), g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, { w, h: H } = o;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, H);
  const S = Math.min(w, H) * 0.34 * view.zoom, Nm = (q.Nmin + q.Nmax) / 2, Nr = (q.Nmax - q.Nmin) / 2 || 1;
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const pr = (p) => { const x = p[0] / q.Mm, y = p[1] / q.Mm, z = (p[2] - Nm) / Nr, a = x * cy - y * sy, b = x * sy + y * cy; return [w / 2 + S * a, H / 2 - S * (z * cp * 1.05 + b * sp), b * cp - z * sp]; };
  const pts = q.rows.map((r) => r.map(pr)), faces = [];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < q.nT; j++) { const k = (j + 1) % q.nT, f = [pts[i][j], pts[i][k], pts[i + 1][k], pts[i + 1][j]]; faces.push({ f, d: f.reduce((s, p) => s + p[2], 0) / 4 }); }
  faces.sort((a, b) => b.d - a.d);
  const seg = (a, b, c, lw, dash) => { const p = pr(a), r = pr(b); g.beginPath(); g.setLineDash(dash || []); g.moveTo(p[0], p[1]); g.lineTo(r[0], r[1]); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); g.setLineDash([]); return r; };
  g.lineJoin = 'round';
  const ax = 1.22 * q.Mm;
  const face = ({ f }) => { g.beginPath(); f.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.globalAlpha = 0.07; g.fillStyle = C.ink; g.fill(); g.globalAlpha = 0.32; g.strokeStyle = C.ink2; g.lineWidth = 0.7; g.stroke(); g.globalAlpha = 1; };
  const half = Math.floor(faces.length / 2);
  faces.slice(0, half).forEach(face);
  const lab = (p, t) => { g.fillStyle = C.ink; g.font = `13px ${NUM}`; g.fillText(t, p[0] + 5, p[1] - 5); };
  lab(seg([-ax * 0.9, 0, 0], [ax, 0, 0], C.axis, 1.2), 'My'); lab(seg([0, -ax * 0.9, 0], [0, ax, 0], C.axis, 1.2), 'Mx'); lab(seg([0, 0, q.Nmin - 0.1 * Nr], [0, 0, q.Nmax + 0.16 * Nr], C.axis, 1.2), 'N');
  // sezione del dominio allo sforzo normale scelto
  const a0 = L && L.flex && L.flex.act;
  if (a0) { const m = sliceMM(R, L); if (m.pts.length) { g.beginPath(); m.pts.forEach((p, i) => { const r = pr([p.My * UNIT.M, p.Mx * UNIT.M, m.N]); if (i) g.lineTo(r[0], r[1]); else g.moveTo(r[0], r[1]); }); g.closePath(); g.globalAlpha = 0.35; g.fillStyle = C.acc; g.fill(); g.globalAlpha = 1; g.strokeStyle = C.ink; g.lineWidth = 1.8; g.stroke(); } }
  faces.slice(half).forEach(face);
  const out = [];
  for (const l of uls(R)) {
    const a = l.flex.act; if (!a || !Number.isFinite(a.Mx) || !Number.isFinite(a.My)) continue;
    const p = pr([a.My, a.Mx, a.N]), sel = l === L, r = sel ? 6 : 4;
    if (sel) { seg([0, 0, a.N], [a.My, a.Mx, a.N], C.ink2, 1.2, [5, 4]); g.beginPath(); g.arc(p[0], p[1], r + 4, 0, 7); g.fillStyle = C.acc; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 1; g.stroke(); }
    g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = l.flex.ok ? C.ok : C.bad; g.fill(); g.strokeStyle = C.bg; g.lineWidth = 2; g.stroke();
    out.push({ x: p[0], y: p[1], l });
  }
  return out;
}
