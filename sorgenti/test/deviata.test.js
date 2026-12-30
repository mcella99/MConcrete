// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Fessure in pressoflessione deviata ricalcolate da zero, senza usare il motore: strisce verticali con l'altezza esatta,
// formule della Circolare 7/2019 (C4.1.2.2.4.5) scritte qui, barre di cui si conosce la distanza dalle facce per costruzione.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { verify } from '../src/app/scope.js';

let seed = 4242;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)], range = (a, b) => Math.round((a + (b - a) * rnd()) / 10) * 10;
const ES = 210000, sum = (l, f) => l.reduce((s, q) => s + f(q), 0);

const shapes = {
  rettangolare: () => { const b = range(300, 700), h = range(300, 900); return [[0, 0], [b, 0], [b, h], [0, h]]; },
  'a T': () => { const bf = range(800, 1300), hf = range(240, 300), bw = range(260, 400), h = range(600, 1000), a = (bf - bw) / 2; return [[a, 0], [a + bw, 0], [a + bw, h - hf], [bf, h - hf], [bf, h], [0, h], [0, h - hf], [a, h - hf]]; },
  'a L': () => { const b = range(600, 1000), h = range(600, 1000), t = range(240, 320); return [[0, 0], [b, 0], [b, t], [t, t], [t, h], [0, h]]; },
  quadrilatera: () => { const b = range(400, 800), h = range(400, 800); return [[range(0, 120), 0], [b - range(0, 120), range(0, 60)], [b, h - range(0, 80)], [range(0, 60), h]]; },
};

/**
 * Barre a distanza a da ogni faccia; step(i) = passo massimo sulla faccia i. Sono in ordine sparso: chi salta una barra
 * nascosta dietro un'altra sbaglia o no secondo l'ordine.
 */
function rebar(p, a, step, phi) {
  const m = p.length, line = p.map(([x, y], i) => { const [u, v] = p[(i + 1) % m], L = Math.hypot(u - x, v - y), nx = -(v - y) / L, ny = (u - x) / L; return [nx, ny, nx * x + ny * y + a]; });
  const corner = line.map((g, i) => { const f = line[(i + m - 1) % m], D = f[0] * g[1] - f[1] * g[0]; return { x: (f[2] * g[1] - f[1] * g[2]) / D, y: (f[0] * g[2] - f[2] * g[0]) / D, phi }; });
  const bars = [...corner];
  corner.forEach((c, i) => {
    const d = corner[(i + 1) % m], n = Math.ceil(Math.hypot(d.x - c.x, d.y - c.y) / step(i)), mid = Array.from({ length: n - 1 }, (_, k) => ({ x: c.x + ((d.x - c.x) * (k + 1)) / n, y: c.y + ((d.y - c.y) * (k + 1)) / n, phi }));
    bars.push(...mid);
  });
  return bars.map((b) => [rnd(), b]).sort((p, q) => p[0] - q[0]).map((q) => q[1]);
}

/** Strisce larghe circa 1 mm, con i lembi inferiore e superiore del calcestruzzo. */
function strips(p) {
  const xs = [...new Set(p.map((v) => v[0]))].sort((a, b) => a - b), out = [];
  for (let k = 1; k < xs.length; k++) {
    const n = Math.ceil(xs[k] - xs[k - 1]), dx = (xs[k] - xs[k - 1]) / n;
    for (let i = 0; i < n; i++) {
      const x = xs[k - 1] + (i + 0.5) * dx, y = p.flatMap(([a, b], j) => { const [c, d] = p[(j + 1) % p.length]; return (a > x) !== (c > x) ? [b + ((d - b) * (x - a)) / (c - a)] : []; }).sort((a, b) => a - b);
      for (let j = 0; j < y.length; j += 2) out.push({ x, dx, lo: y[j], hi: y[j + 1] });
    }
  }
  return out;
}
/** Parte delle strisce dove u0 + u1 x + u2 y > 0, e i suoi momenti: area, x, y, xx, xy, yy. */
function moments(st, u) {
  const k = [0, 0, 0, 0, 0, 0];
  for (const { x, dx, lo, hi } of st) {
    const f = u[0] + u[1] * x, y = -f / u[2], a = u[2] > 0 ? Math.max(lo, Math.min(hi, y)) : u[2] < 0 || f > 0 ? lo : hi, b = u[2] < 0 ? Math.min(hi, Math.max(lo, y)) : hi, h = (b - a) * dx, s = ((b * b - a * a) / 2) * dx;
    [h, h * x, s, h * x * x, s * x, ((b ** 3 - a ** 3) / 3) * dx].forEach((v, i) => { k[i] += v; });
  }
  return k;
}
function solve(k, r) {
  const M = [[k[0], k[1], k[2], r[0]], [k[1], k[3], k[4], r[1]], [k[2], k[4], k[5], r[2]]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const q = M[j][i] / M[i][i]; for (let c = i; c < 4; c++) M[j][c] -= q * M[i][c]; }
  return M.map((q, i) => q[3] / q[i]);
}
/** Metodo n, calcestruzzo teso escluso e area lorda: tensioni del calcestruzzo u0 + u1 x + u2 y, positive di compressione. */
function elastic(st, bars, n, load) {
  let u = [1, 0, 0];
  for (let it = 0; it < 300; it++) {
    const k = moments(st, u);
    for (const b of bars) { const w = (n * Math.PI * b.phi ** 2) / 4; [1, b.x, b.y, b.x * b.x, b.x * b.y, b.y * b.y].forEach((v, i) => { k[i] += w * v; }); }
    const v = solve(k, load), e = Math.max(...v.map((q, i) => Math.abs(q - u[i]) * (i ? 300 : 1)));
    u = u.map((q, i) => q + (v[i] - q) * (it < 30 ? 1 : 0.4)); if (e < 1e-8) return u;
  }
  return null;
}

/** Apertura al lembo teso, con l'area efficace parallela all'asse neutro. */
function width(p, st, bars, u, n, fck, a) {
  const g = Math.hypot(u[1], u[2]), nx = u[1] / g, ny = u[2] / g, pos = (q) => q.x * nx + q.y * ny, ends = p.map(([x, y]) => x * nx + y * ny), low = Math.min(...ends), h = Math.max(...ends) - low, tail = -u[0] / g - low;
  assert.ok(tail > 0 && tail < h, 'caso fuori da questa prova: serve l’asse neutro nella sezione');
  const list = bars.map((b) => ({ b, z: pos(b) - low, A: (Math.PI * b.phi ** 2) / 4 })).sort((q, r) => q.z - r.z);
  // il gruppo piu' piccolo di barre che sta tutto, e da solo, nell'altezza efficace che ne deriva
  let eff, hc;
  for (let k = 1; k <= list.length; k++) { eff = list.slice(0, k); hc = Math.min((2.5 * sum(eff, (q) => q.A * q.z)) / sum(eff, (q) => q.A), tail / 3, h / 2); if (k === list.length || list[k].z > Math.max(hc, list[0].z) + 1e-6) break; }
  const As = sum(eff, (q) => q.A), rho = As / moments(st, [low + hc, -nx, -ny])[0], phi = bars[0].phi, c = a - phi / 2, sig = -n * Math.min(...bars.map((b) => u[0] + u[1] * b.x + u[2] * b.y));
  const Ecm = 22000 * ((fck + 8) / 10) ** 0.3, fctm = 0.3 * fck ** (2 / 3), esm = Math.max((sig - (0.4 * fctm * (1 + (ES / Ecm) * rho)) / rho) / ES, (0.6 * sig) / ES), inside = (b) => eff.some((q) => q.b === b);
  // distanza fra le barre: vera, lungo le facce rivolte al lembo teso, contando tutte quelle entro 2,5 a dalla faccia (e, dove la
  // faccia finisce in uno spigolo rientrante, altrettanto oltre). Quelle che si coprono fanno un tratto solo. Oppure lungo l'asse neutro, fra quelle dell'area efficace
  let gap = 0;
  p.forEach(([x, y], i) => {
    const [v, w] = p[(i + 1) % p.length], L = Math.hypot(v - x, w - y), ox = (w - y) / L, oy = -(v - x) / L;
    if (-(ox * nx + oy * ny) <= 0.5) return;
    const m = p.length, turn = (j) => { const [A, B, C] = [p[(j + m - 1) % m], p[j % m], p[(j + 1) % m]]; return (B[0] - A[0]) * (C[1] - B[1]) - (B[1] - A[1]) * (C[0] - B[0]) < 0; }, over = 2.5 * a + 1e-6;
    const seen = bars.map((b) => ({ b, t: ox * (b.y - y) - oy * (b.x - x), d: -(ox * (b.x - x) + oy * (b.y - y)) })).filter((q) => q.d > 0 && q.d <= over && q.t >= (turn(i) ? -over : 0) && q.t <= L + (turn(i + 1) ? over : 0));
    // un tratto finisce dove nessuna barra copre il punto subito dopo
    for (const q of seen) {
      const end = q.t + q.b.phi / 2, next = seen.filter((r) => r.t - r.b.phi / 2 >= end); if (!next.length || seen.some((r) => r !== q && r.t - r.b.phi / 2 < end && r.t + r.b.phi / 2 > end)) continue;
      const chain = (l) => { for (let k = 0; k < l.length; k++) for (const r of seen) if (!l.includes(r) && Math.abs(r.t - l[k].t) < (r.b.phi + l[k].b.phi) / 2) l.push(r); return l; }, one = chain([q]), two = chain([next.reduce((r, v) => (v.t < r.t ? v : r))]);
      const from = Math.max(...one.map((r) => r.t)), to = Math.min(...two.map((r) => r.t)), t = Math.max(0, Math.min(L, (from + to) / 2));
      if ([...one, ...two].some((r) => inside(r.b)) && u[0] + u[1] * (x - oy * t) + u[2] * (y + ox * t) < 0) gap = Math.max(gap, to - from);
    }
  });
  const near = gap, along = eff.map(({ b }) => ({ b, s: b.x * ny - b.y * nx })).sort((q, r) => q.s - r.s), solid = (x, y) => st.some((q) => Math.abs(q.x - x) <= q.dx / 2 + 1e-9 && y > q.lo && y < q.hi);
  for (let k = 1; k < along.length; k++) { const q = along[k - 1], r = along[k]; if (solid((q.b.x + r.b.x) / 2, (q.b.y + r.b.y) / 2)) gap = Math.max(gap, r.s - q.s); }      // non fra due ali separate
  const srmax = Math.max(3.4 * c + (0.8 * 0.5 * 0.425 * phi) / rho, gap > 5 * (c + phi / 2) ? 1.7 * 0.75 * tail : 0);
  // una barra proprio sul bordo dell'area efficace: con strisce da 1 mm non si puo' dire se e' dentro o fuori
  return { w: esm * srmax, tie: list.some((q) => Math.abs(q.z - hc) < 0.1), near, one: eff.length === 1, wide: gap > 5 * (c + phi / 2) };
}

/** Sezioni a caso di una forma: apertura del programma contro il secondo calcolo. steps(p, a) dice il passo di ogni faccia. */
function compare(make, count, steps, near) {
  let done = 0, far = 0;
  for (let i = 0; i < count; i++) {
    const p = make(), phi = pick([16, 20, 24]), cover = pick([25, 30, 40]), a = cover + 8 + phi / 2, fck = pick([25, 30, 40]), set = rebar(p, a, steps(p, a), phi), st = strips(p), k = moments(st, [1, 0, 0]);
    const W = Math.max(...p.map((v) => v[0])), H = Math.max(...p.map((v) => v[1])), t = near ? pick([0, Math.PI]) + (rnd() - 0.5) * 1.6 : rnd() * 2 * Math.PI, M = ((0.3 * fck ** (2 / 3) * k[0]) / 6e6) * (1.6 + rnd()), N = Math.round((k[0] * fck * pick([0, 0.02, 0.05])) / 1e3), Mx = Math.round(M * H * Math.cos(t)), My = Math.round(M * W * Math.sin(t));
    const u = elastic(st, set, 15, [N * 1e3, My * 1e6 + (N * 1e3 * k[1]) / k[0], Mx * 1e6 + (N * 1e3 * k[2]) / k[0]]), mine = width(p, st, set, u, 15, fck, a);
    const s = makeSection({ kind: 'deviata', shape: { type: 'poly', contours: [p] }, cover, concrete: { cls: 'C' + fck, fck }, bars: { mode: 'free', free: set }, member: { type: 'generica' }, loads: [{ type: 'QP', N, Mx, My }], opts: { net: false } }), w = verify(s, 'sle').loads[0].crack;
    if (w.whole || mine.tie) continue;                                                            // sezione ancora integra, nessuna fessura da confrontare
    done++; if (mine.wide && mine.one) far++;
    assert.ok(Math.abs(w.wk / mine.w - 1) < 2e-3, `${JSON.stringify(p)} N ${N} Mx ${Mx} My ${My}: ${w.wk} invece di ${mine.w} mm (distanza ${w.spacing}, ${mine.near})`);
  }
  assert.ok(done >= 0.7 * count && far >= 1, `${done} casi, ${far} con la sola barra di spigolo e quella vicina lontana`);
}

for (const [name, make] of Object.entries(shapes)) {
  test(`fessure in pressoflessione deviata, sezione ${name}: secondo calcolo a strisce`, () => compare(make, 24, () => { const s = pick([150, 220, 300, 400]); return () => s; }));
}
// Come in una trave: barre fitte (interasse sotto 1,5 volte la distanza dal bordo) sulle facce orizzontali, nessuna intermedia
// sulle altre. Ali corte, perche' cosi' l'asse neutro si inclina quanto basta a mettere in gioco anche i fianchi.
const slim = {
  rettangolare: shapes.rettangolare,
  'a T': () => { const bw = range(220, 360), bf = bw + range(140, 300), hf = range(200, 260), h = range(600, 900), a = (bf - bw) / 2; return [[a, 0], [a + bw, 0], [a + bw, h - hf], [bf, h - hf], [bf, h], [0, h], [0, h - hf], [a, h - hf]]; },
  'a L': () => { const b = range(400, 700), h = range(500, 900), t = range(200, 260); return [[0, 0], [b, 0], [b, t], [t, t], [t, h], [0, h]]; },
};
for (const [name, make] of Object.entries(slim)) {
  test(`fessure in pressoflessione deviata, sezione ${name}: barre vicine sopra e sotto`, () => compare(make, 200, (p, a) => (i) => (p[i][1] === p[(i + 1) % p.length][1] ? 1.45 * a : 1e4), true));
}

/** Apertura del programma con le barre date per forma: C25/30, copriferro 30 mm, staffe da 8 mm, combinazione quasi permanente. */
const crack = (shape, bars, N, Mx, My, kind = 'deviata') => verify(makeSection({ kind, shape, cover: 30, bars, member: { type: 'generica' }, loads: [{ type: 'QP', N, Mx, My }] }), 'sle').loads[0].crack;
const sides = (nb, nh, phi) => ({ mode: 'perimeter', perimeter: { nb, nh, phiC: phi, phiB: phi, phiH: phi, low: null } });

test('fessure: due barre alla stessa quota di un lato non nascondono quella lontana', () => {
  // la distanza e' quella fra gli spigoli lungo il fianco: h - 2 (30 + 8 + fi/2)
  for (const [b, h, nb, phi, N, Mx, My, w] of [[300, 400, 4, 20, 0, 59, 16, 0.308], [250, 500, 3, 24, 156, 94, 22, 0.279], [300, 500, 4, 20, 200, 92, 20, 0.234]]) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const q = crack({ type: 'rect', b, h }, sides(nb, 2, phi), N, i * Mx, j * My);
    assert.ok(Math.abs(q.wk - w) < 5e-4 && Math.abs(q.spacing - (h - 76 - phi)) < 0.01, `${b}x${h} Mx ${i * Mx} My ${j * My}: ${q.wk} mm, distanza ${q.spacing}`);
  }
});

test('fessure: in sezioni e armature simmetriche il segno dei momenti non conta', () => {
  let far = 0;
  const same = (shape, bars, N, Mx, My, signs) => {
    const all = signs.map(([i, j]) => crack(shape, bars, N, i * Mx, j * My)), w = all.map((q) => q.wk); if (all[0].wide) far++;
    assert.ok(Math.max(...w) - Math.min(...w) < 1e-6 * (1 + Math.max(...w)), `${JSON.stringify([shape, bars, N, Mx, My])}: ${w.join(' ')}`);
  };
  for (let i = 0; i < 80; i++) {
    const b = range(250, 700), h = range(250, 900), A = b * h, t = (rnd() * Math.PI) / 2, M = (2.5 * A) / 6e6, N = Math.round((A * pick([0, 0, 1, 2])) / 1e3);
    same({ type: 'rect', b, h }, sides(2 + Math.floor(rnd() * 5), 2 + Math.floor(rnd() * 4), pick([16, 20, 24])), N, M * h * 1.8 * Math.cos(t), M * b * 1.8 * Math.sin(t), [[1, 1], [1, -1], [-1, 1], [-1, -1]]);
    // simmetrica solo rispetto alla verticale: conta il segno di Mx, non quello di My
    same({ type: 'tee', bf: range(600, 1200), hf: range(120, 240), bw: range(200, 400), h: range(400, 900) }, { mode: 'layers', layers: [{ pos: 'top', n: 2 + Math.floor(rnd() * 5), phi: 16 }, { pos: 'bottom', n: 2 + Math.floor(rnd() * 5), phi: 20 }] }, 0, pick([-1, 1]) * range(100, 300), range(20, 200), [[1, 1], [1, -1]]);
  }
  assert.ok(far >= 20, `solo ${far} casi con barre distanti`);
});

test('fessure: girando il momento la regola delle barre distanti non si perde', () => {
  // pilastro 40x40 con quattro barre negli spigoli a 304 mm, oltre 5 (c + fi/2) = 240 mm
  const at = (g, d = 400) => { const e = d / 2 - 48, s = makeSection({ kind: 'deviata', shape: { type: 'rect', b: d, h: d }, cover: 30, bars: { mode: 'free', free: [[-e, -e], [e, -e], [e, e], [-e, e]].map(([x, y]) => ({ x, y, phi: 20 })) }, member: { type: 'generica' }, loads: [{ type: 'QP', Mx: 60 * Math.cos((g * Math.PI) / 180), My: 60 * Math.sin((g * Math.PI) / 180) }] }); return verify(s, 'sle').loads[0].crack; };
  for (const g of [0, 5, 10, 15, 20, 30, 45, 60, 75, 90]) { const w = at(g); assert.ok(Math.abs(w.spacing - 304) < 0.01 && w.srmax >= 1.7 * 0.75 * w.tail - 1e-6, `${g} gradi: distanza ${w.spacing}`); }
  // a 45 gradi: una barra nell'area efficace, che e' un triangolo rettangolo con l'altezza hc,ef sullo spigolo
  const w = at(45); assert.ok(Math.abs(w.Aeff - w.hcef ** 2) < 1e-3 * w.Aeff && w.wide); assert.ok(Math.abs(w.wk - w.esm * 1.275 * w.tail) < 1e-9);
  // con le barre vicine la regola non entra
  const c = at(45, 330); assert.ok(c.spacing < c.reach && !c.wide);
});

test('fessure, sezioni sottili: l’avviso compare solo quando una barra della faccia opposta divide la distanza', () => {
  // barre a 4,5 cm dal bordo: lo spessore limite e' 3,5·4,5 = 15,75 cm. shift = barre delle due facce sfalsate; altrimenti sono una di fronte all'altra
  const wall = (t, shift) => { const y = [45, 345, 645, 945], q = [...y.map((v) => [45, v]), ...(shift ? [45, 195, 495, 795, 945] : y).map((v) => [t - 45, v])]; return verify(makeSection({ kind: 'deviata', cover: 35, member: { type: 'generica' }, shape: { type: 'poly', contours: [[[0, 0], [t, 0], [t, 990], [0, 990]]] }, bars: { mode: 'free', free: q.map(([a, b]) => ({ x: a, y: b, phi: 20 })) }, loads: [{ type: 'QP', N: 0, Mx: 230, My: 6 }] }), 'sle'); };
  const said = (R) => R.warnings.some((w) => w.includes('sezione sottile')), crack = (R) => R.loads[0].crack;
  const thin = wall(157, true), thick = wall(158, true);
  assert.ok(said(thin) && !crack(thin).wide); assert.ok(!said(thick) && crack(thick).wide && crack(thick).wk > crack(thin).wk);
  assert.ok(!said(wall(157, false)) && !said(wall(400, true)));
});
