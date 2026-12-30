// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Stato limite ultimo e tensioni di esercizio ricalcolati da zero, senza usare il motore: strisce alte 0,1 mm con la
// larghezza esatta della sezione, legami delle NTC scritti qui, campi di rottura (acciaio, calcestruzzo, sezione compressa).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { analyze } from '../src/app/analysis.js';

let seed = 77;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)], range = (a, b, s = 10) => Math.round((a + (b - a) * rnd()) / s) * s;

/** Integrale di f(y) * larghezza da 0 a H, dal lembo superiore verso il basso. */
function strips(width, H, f) { const n = Math.max(2000, Math.round(H * 10)), d = H / n; let s = 0; for (let i = 0; i < n; i++) { const y = (i + 0.5) * d; s += f(y) * width(y) * d; } return s; }

/** Parabola-rettangolo per ogni classe, par. 4.1.2.1.2.1. */
function concrete(fck) {
  const hi = fck > 50, fcd = (0.85 * fck) / 1.5, e2 = (hi ? 2 + 0.085 * (fck - 50) ** 0.53 : 2) / 1e3, eu = (hi ? 2.6 + 35 * ((90 - fck) / 100) ** 4 : 3.5) / 1e3, n = hi ? 1.4 + 23.4 * ((90 - fck) / 100) ** 4 : 2;
  return { e2, eu, s: (e) => (e <= 0 ? 0 : e >= e2 ? fcd : fcd * (1 - (1 - e / e2) ** n)) };
}

/** Momento ultimo a N costante rispetto alla quota yg. bars: y dal lembo superiore. */
function ultimate(width, h, yg, bars, fck, N, net) {
  const c = concrete(fck), fyd = 450 / 1.15, eud = 0.0675, st = (e) => Math.max(-fyd, Math.min(fyd, e * 200000)), d = Math.max(...bars.map((b) => b.y));
  const plane = (t) => {                                     // da tutta tesa (0) a tutta compressa (3)
    if (t <= 1) { const e = -eud + t * (c.eu + eud); return [e, e + ((-eud - e) * h) / d]; }
    if (t <= 2) { const x = (c.eu * d) / (c.eu + eud); return [c.eu, c.eu * (1 - h / x) * (2 - t)]; }
    const p = (1 - c.e2 / c.eu) * h, e = c.e2 * (t - 2); return [c.e2 + ((c.e2 - e) * p) / (h - p), e];
  };
  const forces = (t) => {
    const [top, bot] = plane(t), eps = (y) => top + ((bot - top) * y) / h, bar = (b) => (st(eps(b.y)) - (net ? c.s(eps(b.y)) : 0)) * b.A;
    return { N: strips(width, h, (y) => c.s(eps(y))) + bars.reduce((s, b) => s + bar(b), 0), M: () => strips(width, h, (y) => c.s(eps(y)) * (yg - y)) + bars.reduce((s, b) => s + bar(b) * (yg - b.y), 0) };
  };
  let a = 0, b = 3;
  if (forces(a).N > N || forces(b).N < N) return null;
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (forces(m).N > N) b = m; else a = m; }
  return forces((a + b) / 2).M();
}

/** Flessione semplice col metodo n, sezione parzializzata, area lorda. */
function elastic(width, h, bars, n, M) {
  let a = 0, b = h;
  for (let i = 0; i < 50; i++) { const x = (a + b) / 2; if (strips(width, x, (y) => x - y) + bars.reduce((s, q) => s + n * q.A * (x - q.y), 0) > 0) b = x; else a = x; }
  const x = (a + b) / 2, I = strips(width, x, (y) => (x - y) ** 2) + bars.reduce((s, q) => s + n * q.A * (x - q.y) ** 2, 0);
  return { sc: (M * x) / I, ss: Math.max(...bars.map((q) => (n * M * (q.y - x)) / I)) };
}

const kinds = {
  rettangolare: () => { const b = range(250, 600), h = range(300, 800); return { shape: { type: 'rect', b, h }, h, width: () => b }; },
  'a T': () => { const bf = range(500, 1200), hf = range(100, 200), bw = range(200, 400), h = range(400, 900); return { shape: { type: 'tee', bf, hf, bw, h }, h, width: (y) => (y < hf ? bf : bw) }; },
  circolare: () => { const D = range(350, 1000); return { shape: { type: 'circ', D, Di: 0 }, h: D, width: (y) => 2 * Math.sqrt(Math.max(0, (D / 2) ** 2 - (y - D / 2) ** 2)) }; },
};

for (const [name, make] of Object.entries(kinds)) {
  test(`calcolo indipendente, sezione ${name}: momento resistente e tensioni di esercizio`, () => {
    let done = 0;
    for (let i = 0; i < 14; i++) {
      const { shape, h, width } = make(), fck = pick([20, 25, 35, 50, 60, 75, 90]), net = i % 2 === 0;
      const bars = name === 'circolare' ? { mode: 'ring', ring: { n: range(6, 16, 1), phi: pick([16, 20, 24]) } } : { mode: 'layers', layers: [{ pos: 'top', n: range(2, 4, 1), phi: pick([12, 16, 20]) }, { pos: 'bottom', n: range(2, 5, 1), phi: pick([16, 20, 24]) }] };
      const run = (type, N, Mx, area) => analyze(makeSection({ shape, cover: 30, bars, concrete: { cls: 'C' + fck, fck }, member: { type: 'generica' }, loads: [{ type, N, Mx }], opts: { net: area } }));
      const first = run('SLU', 0, 10, net), at = (k) => Math.round(first.limits.Nmax * k) / 1e3, N = at(pick([0, 0.1, 0.3, 0.5, 0.8, 0.95, -0.02])), R = run('SLU', N, 10, net), mine = R.loads[0].flex.MR;
      const list = R.bars.map((b) => ({ y: (name === 'circolare' ? h / 2 : R.props.ymax) - b.y, A: b.A })), yg = strips(width, h, (y) => y) / strips(width, h, () => 1), ref = ultimate(width, h, yg, list, fck, N * 1e3, net);
      if (ref == null || mine == null) continue;
      done++;
      const top = run('SLU', at(0.4), 10, net).loads[0].flex.MR;                                  // circa il massimo del dominio
      assert.ok(Math.abs(mine - ref) < 1e-4 * top, `${JSON.stringify(shape)} C${fck} N ${N}: ${mine / 1e6} invece di ${ref / 1e6} kNm`);
      const L = run('RARA', 0, 50, false).loads[0], q = elastic(width, h, list, 15, 50e6);
      assert.ok(Math.abs(-L.el.sigC / q.sc - 1) < 4e-4 && Math.abs(L.el.sigS / q.ss - 1) < 4e-4, `${JSON.stringify(shape)}: ${-L.el.sigC}, ${L.el.sigS} invece di ${q.sc}, ${q.ss} MPa`);
    }
    assert.ok(done >= 12);
  });
}
