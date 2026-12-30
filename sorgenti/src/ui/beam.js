// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disegni della trave o del pilastro: vista in tre dimensioni con le staffe al loro posto, e prospetto con il taglio.
// Tutto in SVG, cosi' lo stesso disegno va sullo schermo, nelle immagini e nella relazione.

import { h } from './vdom.js';
import { NUM, TXT } from './palette.js';
import { text } from './scene.js';
import { niceTicks } from './charts.js';
import { fmt, plain } from '../app/format.js';
import { UNIT, decF } from '../app/units.js';

const P1 = (v) => v.toFixed(1), kN = 1e3;
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const cm = (v) => plain(v / 10, 1), metres = (v) => `${fmt(v / 1000, 2)} m`;

/** Perche' un tratto non passa: le staffe mancano, oppure quelle che ci sono non bastano. */
const whyNot = (r) => (r.missing && !r.stuck ? 'servono le staffe' : 'non basta');
/** Colore di un tratto: arancio agli estremi, blu al centro, rosso se il taglio non e' verificato. */
export const runColor = (C, run) => (run.ok === false ? C.bad : run.key === 'c' ? C.tens : C.acc);
export const tiesText = (r) => (r.phi > 0 ? (r.s > 0 ? `φ${r.phi}/${cm(r.s)}` : `φ${r.phi}`) : 'senza staffe');
const countText = (n) => (n === 1 ? '1 staffa' : `${n} staffe`);

const thin = (p, max) => { const m = Math.ceil(p.length / max); return m > 1 ? p.filter((_, i) => i % m === 0) : p; };
export const VIEW = { trave: { yaw: -0.52, pitch: 0.36 }, pilastro: { yaw: -0.62, pitch: 0.26 } };

/**
 * Elemento in prospettiva. o = { w, h, C, s, R, view: { yaw, pitch, zoom, px, py, focus }, show: { dims, conc }, onRun, svg, sag }.
 * sag = deformata: { dir: 'y' o 'x', at: z -> spostamento gia' ingrandito [mm], label }; senza, la trave e' dritta.
 * L'ordine di disegno e': facce lontane, bracci lontani, barre, bracci vicini, facce vicine; le staffe girano attorno
 * alle barre, quindi quest'ordine e' sempre giusto.
 */
export function elementScene(o) {
  const { w, h: H, C, R } = o, E = R.element, L = E.L, col = E.column, P = R.props, v = { zoom: 1, px: 0, py: 0, ...o.view }, show = { dims: true, conc: true, ...o.show }, dark = rgb(C.bg)[0] < 100;
  const xc = (P.xmin + P.xmax) / 2, yc = (P.ymin + P.ymax) / 2, spans = E.spans, at = spans.find((q) => q.side === v.focus), z0 = at ? at.z0 : 0, z1 = at ? at.z1 : L, zc = (z0 + z1) / 2;
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const sag = !col && o.sag ? o.sag : null, down = (z) => (sag ? sag.at(Math.max(0, Math.min(L, z))) : 0), sy2 = sag && sag.dir === 'y' ? 1 : 0, sx2 = sag && sag.dir === 'x' ? 1 : 0;
  const still = col ? (x, y, z) => [x - xc, z - zc, yc - y] : (x, y, z) => [z - zc, y - yc, x - xc], place = sag ? (x, y, z) => { const t = down(z); return still(x - sx2 * t, y - sy2 * t, z); } : still, aim = col ? (x, y, z) => [x, z, -y] : (x, y, z) => [z, y, x];
  const D = 5 * Math.hypot(L, P.xmax - P.xmin, P.ymax - P.ymin) / 2, cam = [-D * cp * sy, D * sp, D * cp * cy];
  const flat = ([X, Y, Z]) => { const b = Z * cy - X * sy, d = Y * sp + b * cp, f = D / (D - d); return [(X * cy + Z * sy) * f, (b * sp - Y * cp) * f, d, f]; };
  // scala: la parte inquadrata riempie il disegno, con il posto per le quote
  const m = !show.dims ? { l: 24, r: 24, t: 20, b: 20 } : col ? { l: 40, r: 170, t: 26, b: 26 } : { l: 40, r: 40, t: 26, b: 84 };
  let bx = [Infinity, -Infinity], by = [Infinity, -Infinity];
  for (const x of [P.xmin, P.xmax]) for (const y of [P.ymin, P.ymax]) for (const z of sag ? cutsOf(z0, z1) : [z0, z1]) for (const q of sag ? [flat(place(x, y, z)), flat(still(x, y, z))] : [flat(place(x, y, z))]) { bx = [Math.min(bx[0], q[0]), Math.max(bx[1], q[0])]; by = [Math.min(by[0], q[1]), Math.max(by[1], q[1])]; }
  const k = Math.min((w - m.l - m.r) / (bx[1] - bx[0]), (H - m.t - m.b) / (by[1] - by[0])) * v.zoom;
  const ox = m.l + (w - m.l - m.r) / 2 - (k * (bx[0] + bx[1])) / 2 + v.px, oy = m.t + (H - m.t - m.b) / 2 - (k * (by[0] + by[1])) / 2 + v.py;
  const seen = (q) => [ox + k * q[0], oy + k * q[1], q[2], q[3]], pr = (x, y, z) => seen(flat(place(x, y, z))), pr0 = (x, y, z) => seen(flat(still(x, y, z))), pt = (q) => P1(q[0]) + ' ' + P1(q[1]);
  const poly = (list) => 'M' + list.map(pt).join('L') + 'Z';
  /** Una linea lungo l'elemento: due punti se e' dritto, molti se e' inflesso. */
  const along = (x, y, za, zb) => (sag ? cutsOf(za, zb) : [za, zb]).map((z) => pr(x, y, z));
  const faces = (n, p) => { const a = aim(...n), b = place(...p); return a[0] * (cam[0] - b[0]) + a[1] * (cam[1] - b[1]) + a[2] * (cam[2] - b[2]) > 0; };
  // luce da sinistra, dall'alto e dal lato di chi guarda
  const lit = (n) => { const [X, Y, Z] = aim(...n), a = X * cy + Z * sy, b = Z * cy - X * sy, y2 = Y * cp - b * sp, z2 = Y * sp + b * cp; return Math.max(0, -0.35 * a + 0.72 * y2 + 0.6 * z2); };
  const base = dark ? '#6a7076' : '#d9cfc4', shade = (n) => mix(dark ? '#16181a' : '#a89a8c', dark ? base : '#fffdfa', Math.min(1, 0.2 + 0.8 * lit(n)));

  const back = [], front = [], cs = R.contours.map((c) => thin(c, 40)), edge = (list, hide) => (hide ? back : front).push(h('path', { d: 'M' + list.map(pt).join('L'), fill: 'none', stroke: hide ? C.ink3 : C.concLine, 'stroke-width': hide ? 0.8 : 1.3, 'stroke-dasharray': hide ? '4 4' : null, 'stroke-opacity': hide ? 0.55 : 0.9, 'stroke-linecap': 'round' }));
  const capFront = [faces([0, 0, -1], [0, 0, 0]), faces([0, 0, 1], [0, 0, L])], tint = spans.map(() => []);
  const cap = (z, n, near) => { const d = cs.map((c) => poly(c.map(([x, y]) => pr(x, y, z)))).join(''); (near ? front : back).push(h('path', { d, fill: shade(n), 'fill-opacity': near ? 0.2 : 0.5, 'fill-rule': 'evenodd' })); };
  if (show.conc) {
    cap(0, [0, 0, -1], capFront[0]); cap(L, [0, 0, 1], capFront[1]);
    for (const c of cs) {
      const n = c.length, side = c.map((a, i) => { const b = c[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nn = [dy / l, -dx / l, 0]; return { a, b, n: nn, near: faces(nn, [a[0], a[1], 0]) }; });
      for (const q of side) {
        (q.near ? front : back).push(h('path', { d: poly([...along(...q.a, 0, L), ...along(...q.b, L, 0)]), fill: shade(q.n), 'fill-opacity': q.near ? 0.17 : 0.5 }));
        if (q.near) spans.forEach((g, i) => tint[i].push(poly([...along(...q.a, g.z0, g.z1), ...along(...q.b, g.z1, g.z0)])));
      }
      side.forEach((q, i) => {
        const p = side[(i + n - 1) % n], crease = q.n[0] * p.n[0] + q.n[1] * p.n[1] < 0.9;
        if (crease || q.near !== p.near) edge(along(...q.a, 0, L), !q.near && !p.near);
        for (const [z, j] of [[0, 0], [L, 1]]) edge([pr(...q.a, z), pr(...q.b, z)], !q.near && !capFront[j]);
        for (const g of spans.slice(1)) if (q.near) front.push(h('path', { d: `M${pt(pr(...q.a, g.z0))}L${pt(pr(...q.b, g.z0))}`, stroke: C.ink, 'stroke-width': 1, 'stroke-dasharray': '3 3', 'stroke-opacity': 0.8 }));
      });
    }
    spans.forEach((g, i) => { if (tint[i].length) front.unshift(h('path', { d: tint[i].join(''), fill: runColor(C, g.run), 'fill-opacity': g.run.ok === false ? 0.24 : 0.07 })); });
  }

  // ---- acciaio ----
  /** Tondo: bordo scuro, corpo, riflesso. Sotto due pixel basta il corpo. */
  const rod = (d, c, wd, op = 1) => (wd < 2.4 ? [h('path', { d, fill: 'none', stroke: c, 'stroke-width': P1(Math.max(1.3, wd)), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': op })]
    : [[mix(c, '#000000', 0.5), 1], [c, 0.74], [mix(c, '#ffffff', 0.5), 0.24]].map(([q, f]) => h('path', { d, fill: 'none', stroke: q, 'stroke-width': P1(wd * f), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': op })));
  const far = [], near = [], inner = [], total = spans.reduce((t, g) => t + g.n, 0), lot = Math.max(1, Math.ceil(total / 36));
  for (const g of spans) {
    const c = runColor(C, g.run), paths = g.n ? g.run.reb.paths.map((p) => ({ ...p, pts: thin(p.pts, 48) })) : [];
    for (let i = 0; i < g.z.length; i += lot) {
      const zs = g.z.slice(i, i + lot), dF = [], dB = [], mid = pr(xc, yc, zs[0]), wd = Math.max(1.5, g.run.phi * k * mid[3]), ties = [];
      for (const z of zs) for (const p of paths) {
        const q = p.pts.map(([x, y]) => pr(x, y, z)), n = q.length, deepOf = (l) => { const a = l.reduce((t, c) => [t[0] + c[0] / l.length, t[1] + c[1] / l.length], [0, 0]); return pr(a[0], a[1], L / 2)[2]; };
        if (!p.closed) { ties.push(['M' + q.map(pt).join('L'), deepOf(p.pts)]); continue; }
        // le staffe interne stanno fra le barre: le loro due meta' si ordinano con quelle, come i ganci
        const F = p.inner ? [] : dF, K = p.inner ? [] : dB, side = [[], []]; let was = null;
        for (let j = 0; j < n; j++) {
          const a = p.pts[j], b = p.pts[(j + 1) % n], f = faces([b[1] - a[1], a[0] - b[0], 0], [a[0], a[1], z]), out = f ? F : K;
          out.push(was === f ? `L${pt(q[(j + 1) % n])}` : `M${pt(q[j])}L${pt(q[(j + 1) % n])}`); was = f; side[f ? 1 : 0].push(a);
        }
        if (p.inner) [[K, side[0]], [F, side[1]]].forEach(([d, l]) => { if (d.length) ties.push([d.join(''), deepOf(l)]); });
      }
      if (dB.length) far.push({ d: mid[2], n: rod(dB.join(''), mix(c, C.bg, 0.3), wd) });
      if (dF.length) near.push({ d: mid[2], n: rod(dF.join(''), c, wd) });
      for (const [d, e] of ties) inner.push({ d: e, n: rod(d, c, wd) });
    }
  }
  const zl = Math.min(L * 0.02, 30), long = R.bars.map((b) => { const a = pr(b.x, b.y, zl), e = pr(b.x, b.y, L - zl); return { d: pr(b.x, b.y, L / 2)[2], n: rod('M' + along(b.x, b.y, zl, L - zl).map(pt).join('L'), C.steel, Math.max(2.2, (b.d * k * (a[3] + e[3])) / 2)) }; });
  // le barre e i bracci interni si coprono fra loro secondo la distanza dentro la sezione, non lungo l'asse
  const deep = (list) => list.sort((p, q) => p.d - q.d).map((q) => q.n);

  // posizione prima del carico, tratteggiata dietro alla trave inflessa
  if (sag) for (const c of cs) if (c.length <= 12) for (const [x, y] of c) back.unshift(h('path', { d: `M${pt(pr0(x, y, 0))}L${pt(pr0(x, y, L))}`, stroke: C.ink3, 'stroke-width': 1, 'stroke-dasharray': '6 5', 'stroke-opacity': 0.7, fill: 'none' }));

  // ---- quote dei tratti ----
  const dims = [];
  if (sag && show.dims) dims.push(text(w / 2, 18, sag.label, { fill: C.ink, size: 13.5, weight: 600, halo: C.bg }));
  if (show.dims) {
    const e = cs.flat().map((c) => ({ c, v: [0, L].reduce((t, z) => t + pr(...c, z)[col ? 0 : 1], 0) })).sort((p, q) => q.v - p.v)[0].c;
    const fall = sag ? Math.max(0, ...cutsOf(0, L).map((z) => pr(...e, z)[1] - pr0(...e, z)[1])) : 0, off = (q, d) => (col ? [q[0] + d, q[1]] : [q[0], q[1] + d + fall]), ln = (a, b, c = C.ink2, wd = 1) => h('path', { d: `M${pt(a)}L${pt(b)}`, stroke: c, 'stroke-width': wd, fill: 'none' });
    const cut = [...spans.map((g) => g.z0), L], pts = cut.map((z) => pr0(...e, z));
    pts.forEach((q) => dims.push(ln(off(q, 5), off(q, 22), C.ink3, 0.8)));
    spans.forEach((g, i) => {
      const a = off(pts[i], 17), b = off(pts[i + 1], 17), c = runColor(C, g.run), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, room = col ? Math.abs(b[1] - a[1]) : Math.abs(b[0] - a[0]);
      const t1 = tiesText(g.run), t2 = `${metres(g.z1 - g.z0)}${g.n ? ` · ${countText(g.n)}` : ''}`, bad = g.run.ok === false;
      dims.push(ln(a, b, c, 3));
      if (col) { if (room > 16) dims.push(text(mx + 12, my + (room > 34 ? -2 : 4), t1, { fill: bad ? C.bad : C.ink, size: 14, weight: 600, anchor: 'start', halo: C.bg })); if (room > 34) dims.push(text(mx + 12, my + 14, bad ? `${t2}, ${whyNot(g.run)}` : t2, { fill: bad ? C.bad : C.ink2, size: 12, anchor: 'start', halo: C.bg })); return; }
      if (room > 44) dims.push(text(mx, my + 20, t1, { fill: bad ? C.bad : C.ink, size: 14, weight: 600, halo: C.bg }));
      if (room > 100) dims.push(text(mx, my + 36, t2, { fill: C.ink2, size: 12, halo: C.bg }));
      if (bad && room > 100) dims.push(text(mx, my + 52, whyNot(g.run), { fill: C.bad, size: 12.5, weight: 600, halo: C.bg }));
    });
  }
  // zone sensibili: il profilo di ogni tratto, dal contorno dei suoi vertici
  const over = o.onRun ? spans.map((g) => h('path', { key: 'z' + g.side, d: poly(hull(cs.flatMap((c) => c.flatMap(([x, y]) => along(x, y, g.z0, g.z1))))), fill: 'transparent', ...o.onRun(g) })) : [];
  return { node: h('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}`, 'font-family': NUM, role: 'img', 'aria-label': `${col ? 'Pilastro' : 'Trave'} in tre dimensioni con le staffe`, ...o.svg }, back, deep(far), deep([...long, ...inner]), deep(near), front, dims, over), k };
}

/** Ascisse con cui si spezza una linea inflessa: tratti di lunghezza circa uguale, estremi compresi. */
const cutsOf = (a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Inviluppo convesso di punti sullo schermo. */
function hull(p) {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const q = []; for (const v of list) { while (q.length > 1 && turn(q[q.length - 2], q[q.length - 1], v) <= 0) q.pop(); q.push(v); } q.pop(); return q; };
  return [...half(s), ...half(s.reverse())];
}

/** Direzioni del taglio presenti; senza taglio vale quella del momento. */
export const shearDirs = (R) => { const d = ['y', 'x'].filter((k) => R.element.runs.some((r) => r.act.includes(k))); return d.length ? d : [R.kind && R.kind.id !== 'deviata' && R.kind.axis === 'y' ? 'x' : 'y']; };

/**
 * Prospetto con le staffe alla loro distanza e, allineato, il confronto tratto per tratto fra V_Ed e V_Rd; la linea
 * tratteggiata e' la resistenza del solo calcestruzzo.
 * o = { w, h, C, R, dir }. Il pilastro sta in piedi, con il grafico a destra.
 */
export function elementSide(o) {
  const { w, h: H, C, R } = o, E = R.element, L = E.L, col = E.column, P = R.props, dir = o.dir || shearDirs(R)[0], lo = P[dir + 'min'], hi = P[dir + 'max'], T = hi - lo, out = [];
  // A = lungo l'asse, B = di traverso; at() mette le due coordinate sullo schermo
  const long = col ? H - 62 : w - 96, k = Math.min(long / L, (col ? w * 0.2 : H * 0.3) / T), len = L * k, thick = T * k;
  const a0 = col ? H - 34 - (long - len) / 2 : 70 + (long - len) / 2, b0 = col ? Math.max(150, w * 0.2) : 62;
  const A = (z) => (col ? a0 - z * k : a0 + z * k), B = (t) => (col ? b0 + (t - lo) * k : b0 + (hi - t) * k), at = (a, b) => (col ? [b, a] : [a, b]);
  const line = (p, q, c, wd = 1, x = {}) => h('path', { d: `M${P1(p[0])} ${P1(p[1])}L${P1(q[0])} ${P1(q[1])}`, stroke: c, 'stroke-width': wd, fill: 'none', ...x }), rect = (za, zb, ba, bb, x) => { const [p, q] = [at(za, ba), at(zb, bb)]; return h('rect', { x: P1(Math.min(p[0], q[0])), y: P1(Math.min(p[1], q[1])), width: P1(Math.abs(p[0] - q[0])), height: P1(Math.abs(p[1] - q[1])), ...x }); };
  // qui il rosso riguarda solo la direzione disegnata: l'altra ha il suo prospetto
  const fails = (g) => { const q = g.run.use[dir]; return q ? q.h.ratio > 1 + 1e-6 : false; }, tone = (g) => runColor(C, { ...g.run, ok: !fails(g) });
  // ---- elemento ----
  out.push(rect(A(0), A(L), B(lo), B(hi), { fill: C.conc }));
  for (const g of E.spans) out.push(rect(A(g.z0), A(g.z1), B(lo), B(hi), { fill: tone(g), 'fill-opacity': fails(g) ? 0.2 : 0.07 }));
  const levels = [...new Set(R.contours.flatMap((c) => (c.length > 24 ? [] : c.map((p) => Math.round(p[dir === 'y' ? 1 : 0])))))].filter((t) => t > lo + 1 && t < hi - 1);
  for (const t of levels) out.push(line(at(A(0), B(t)), at(A(L), B(t)), C.ink3, 1));
  for (const t of new Set(R.bars.map((b) => Math.round(b[dir])))) out.push(line(at(A(0) + (col ? -2 : 2), B(t)), at(A(L) + (col ? 2 : -2), B(t)), C.steel, Math.max(1.6, R.phiL ? R.phiL.max * k : 2)));
  for (const g of E.spans) if (g.n) {
    const v = g.run.reb.paths.filter((p) => !p.flange).flatMap((p) => p.pts.map((q) => q[dir === 'y' ? 1 : 0])), t0 = Math.min(...v), t1 = Math.max(...v);
    out.push(h('path', { d: g.z.map((z) => { const [p, q] = [at(A(z), B(t0)), at(A(z), B(t1))]; return `M${P1(p[0])} ${P1(p[1])}L${P1(q[0])} ${P1(q[1])}`; }).join(''), stroke: tone(g), 'stroke-width': P1(Math.max(1.4, Math.min(3, g.run.phi * k))), fill: 'none', 'stroke-linecap': 'round' }));
  }
  out.push(rect(A(0), A(L), B(lo), B(hi), { fill: 'none', stroke: C.concLine, 'stroke-width': 1.5 }));
  // ---- quote: diametro e passo, lunghezza, numero ----
  const q0 = col ? b0 - 16 : b0 - 14, tick = (z) => { const [x, y] = at(A(z), q0); return h('path', { d: `M${P1(x - 4)} ${P1(y + 4)}l8 -8`, stroke: C.ink2, 'stroke-width': 1.2 }); };
  out.push(line(at(A(0), q0), at(A(L), q0), C.ink2), [...E.spans.map((g) => g.z0), L].map(tick));
  for (const g of E.spans) {
    const [x, y] = at((A(g.z0) + A(g.z1)) / 2, q0), room = Math.abs(A(g.z1) - A(g.z0)), t2 = `${metres(g.z1 - g.z0)}${g.n ? ` · ${countText(g.n)}` : ''}`;
    if (col) { if (room > 16) out.push(text(x - 10, y + (room > 34 ? -2 : 4), tiesText(g.run), { fill: C.ink, size: 13.5, weight: 600, anchor: 'end', halo: C.bg })); if (room > 34) out.push(text(x - 10, y + 14, t2, { fill: C.ink2, size: 12, anchor: 'end', halo: C.bg })); } else { out.push(text(x, y - 25, tiesText(g.run), { fill: C.ink, size: 13.5, weight: 600, halo: C.bg })); if (room > 104) out.push(text(x, y - 9, t2, { fill: C.ink2, size: 12, halo: C.bg })); }
  }
  // ---- taglio, allineato all'elemento ----
  const use = E.spans.map((g) => ({ g, q: g.run.use[dir] })), top = Math.max(1e-9, ...use.flatMap(({ g, q }) => (q ? [Math.abs(q.h.V), Number.isFinite(q.h.VRd) ? q.h.VRd : 0, g.run.bare[dir].VRd] : []))) / UNIT.F;
  const v0 = col ? b0 + thick + 60 : H - 30, v1 = col ? w - 30 : b0 + thick + 52, Y = (v) => v0 + ((v1 - v0) * v) / (top * 1.12), tk = niceTicks(0, top * 1.12, Math.max(2, Math.round(Math.abs(v1 - v0) / (col ? 90 : 45))));
  if (Math.abs(v1 - v0) > 50 && use.some(({ q }) => q)) {
    for (const v of tk.ticks) { out.push(line(at(A(0), Y(v)), at(A(L), Y(v)), v === 0 ? C.axis : C.grid)); const [x, y] = at(col ? A(0) + 16 : A(0) - 8, Y(v)); out.push(text(x, y + (col ? 0 : 4), fmt(v, Math.max(0, tk.dec)), { fill: C.ink2, size: 11.5, anchor: col ? 'middle' : 'end' })); }
    out.push(text(col ? (v0 + v1) / 2 : a0 - 52, col ? A(L) - 14 : v1 - 16, `Taglio V_{${dir}} [${UNIT.f}]`, { fill: C.ink, size: 12.5, anchor: col ? 'middle' : 'start', font: TXT }));
    for (const { g, q } of use) if (q) {
      const V = Math.abs(q.h.V) / UNIT.F, VR = q.h.VRd / UNIT.F, c = tone(g), over = V > VR * (1 + 1e-6), za = A(g.z0) + (col ? -1 : 1), zb = A(g.z1) + (col ? 1 : -1), room = Math.abs(zb - za), num = (v) => fmt(v, decF(v >= 100 ? 0 : 1));
      if (V > 0) out.push(rect(za, zb, Y(0), Y(Math.min(V, VR)), { fill: C.ink2, 'fill-opacity': 0.16 }), over ? rect(za, zb, Y(VR), Y(V), { fill: C.bad, 'fill-opacity': 0.3 }) : null, line(at(za, Y(V)), at(zb, Y(V)), over ? C.bad : C.ink, 1.8));
      const VC = g.run.bare[dir].VRd / UNIT.F, own = !q.h.plain && VC > 0;
      if (own) out.push(line(at(za, Y(VC)), at(zb, Y(VC)), C.ink2, 1.6, { 'stroke-dasharray': '6 4' }));
      if (own && room > (col ? 64 : 190)) { const [x, y] = col ? [Y(VC) + 5, za - 10] : [za + 6, Y(VC) + (V > VC && Y(VC) - Y(V) < 28 ? 14 : -5)]; out.push(text(x, y, `solo cls ${num(VC)}`, { fill: C.ink2, size: 11.5, anchor: 'start', halo: C.bg })); }
      out.push(line(at(za, Y(VR)), at(zb, Y(VR)), c, 3));
      const m2 = (za + zb) / 2, close = Math.abs(Y(V) - Y(VR)) < (col ? 92 : 20);
      if (col) { if (room > 16) { out.push(text(Y(VR) + (over ? -6 : -6), m2 + (close && V > 0 ? -6 : 4), `V_{Rd} ${num(VR)}`, { fill: C.ink, size: 12, weight: 600, anchor: 'end', halo: C.bg })); if (V > 0 && room > 30) { const tight = Y(V) - Y(0) < 66; out.push(text(Y(V) + (tight ? 6 : -6), m2 + (close ? 12 : 4), `V_{Ed} ${num(V)}`, { fill: over ? C.bad : C.ink2, size: 12, anchor: tight ? 'start' : 'end', halo: C.bg })); } } } else if (room > 56) {
        out.push(text(m2, Y(VR) + (over ? 15 : -7), `V_{Rd} ${num(VR)}`, { fill: C.ink, size: 12, weight: 600, halo: C.bg }));
        if (V > 0) out.push(text(m2, Y(V) + (over ? -6 : close && Math.abs(Y(V) - Y(0)) > 20 ? 15 : Math.abs(Y(V) - Y(0)) > 20 ? 15 : -5), `V_{Ed} ${num(V)}`, { fill: over ? C.bad : C.ink2, size: 12, halo: C.bg }));
      }
    }
  }
  return { node: h('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}`, 'font-family': NUM, role: 'img', 'aria-label': 'Prospetto con le staffe e confronto dei tagli', ...o.svg }, out) };
}
