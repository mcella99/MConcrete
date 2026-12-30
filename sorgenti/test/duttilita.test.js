// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Section, ductilityCapacity, momentCurvature, momentCurvatureAlong, confinedCurve } from '../src/engine/section.js';
import { makeConcrete, makeSteel, confinedConcrete, barArea, concreteStress, steelStress } from '../src/engine/materials.js';
import { confinementRect } from '../src/engine/checks.js';
import { rectangle } from '../src/engine/geometry.js';
import { makeSection } from '../src/app/model.js';
import { curvatureData } from '../src/app/analysis.js';
import { verify, LOCK } from '../src/app/scope.js';

const c = makeConcrete({ fck: 25 }), st = makeSteel();
const xs = [-157, 0, 157], bars = [];
for (const x of xs) for (const y of xs) if (x || y) bars.push({ x, y, A: barArea(18) });
const sec = new Section({ contours: rectangle(400, 400), bars, concrete: c, steel: st });
const conf = (s) => confinementRect({ b: 400, h: 400, cover: 30, phiSt: 8, s, xs, ys: xs, legsX: 3, legsY: 3, fyk: 450, fyd: st.fyd, c });

test('il confinamento aumenta la duttilita e cresce al diminuire del passo', () => {
  const core = rectangle(332, 332), N = 0.4 * 160000 * c.fcd, mu = [];
  for (const s of [150, 100, 60]) mu.push(ductilityCapacity(sec, N, Math.PI / 2, core, confinedConcrete(c, conf(s).sigma2)).mu);
  const plain = ductilityCapacity(sec, N).mu;
  assert.ok(plain < mu[0] && mu[0] < mu[1] && mu[1] < mu[2]);
});

test('con nucleo uguale al calcestruzzo integro la curva iniziale coincide', () => {
  const core = rectangle(332, 332), N = 300e3;
  const d = ductilityCapacity(sec, N, Math.PI / 2, core, { ...c, ecu: 0.02 });
  const mc = momentCurvature(sec, N, Math.PI / 2, 40);
  for (const p of d.confined.pts.filter((q) => q.k > 0 && q.k < 0.9 * mc.ku)) {
    const i = mc.pts.findIndex((q) => q.k >= p.k), a = mc.pts[i - 1], b = mc.pts[i];
    const M = a.M + ((b.M - a.M) * (p.k - a.k)) / (b.k - a.k);
    assert.ok(Math.abs(M - p.M) < 0.01 * mc.MRd, `k ${p.k}: ${p.M} contro ${M}`);
  }
});

test('coerenza con [7.4.29] per sforzo normale basso e medio', () => {
  for (const [nu, lo, hi] of [[0.2, 0.65, 1.1], [0.35, 0.9, 1.1]]) for (const s of [60, 80, 100]) {
    const q = conf(s), N = nu * 160000 * c.fcd;
    const muF = (q.alpha * q.omega + 0.035) / ((30 * nu * st.eyd * 400) / 332);
    const r = ductilityCapacity(sec, N, Math.PI / 2, rectangle(332, 332), confinedConcrete(c, q.sigma2)).mu / muF;
    assert.ok(r > lo && r < hi, `nu ${nu} passo ${s}: rapporto ${r}`);
  }
});

test('copriferro espulso: stessi equilibri di una integrazione a strisce indipendente', () => {
  const N = 0.5 * 160000 * c.fcd, cc = confinedConcrete(c, conf(80).sigma2);
  const S = new Section({ contours: rectangle(400, 400), bars, concrete: c, steel: st, core: rectangle(332, 332), coreConcrete: cc, spalling: true });
  const strip = (e0, k) => {
    let F = 0, M = 0; const n = 4000;
    for (let i = 0; i < n; i++) {
      const y = -200 + ((i + 0.5) * 400) / n, e = e0 + k * y, dy = 400 / n;
      const un = e > c.ecu ? 0 : concreteStress(e, c), cf = e > cc.ecu ? 0 : concreteStress(e, cc);
      const s = Math.abs(y) < 166 ? un * 68 + cf * 332 : un * 400; F += s * dy; M += s * dy * y;
    }
    for (const b of bars) { const s = steelStress(e0 + k * b.y, st) * b.A; F += s; M += s * b.y; }
    return [F, M];
  };
  const cv = confinedCurve(S, N, Math.PI / 2, 1.5e-5);
  for (const p of cv.pts.filter((q, i) => i > 0 && i % 10 === 0)) {
    const [F, M] = strip(p.eTop - p.k * 200, p.k);
    assert.ok(Math.abs(F - N) < 2e-3 * N && Math.abs(M - p.M) < 2e-3 * 2e8, `k ${p.k}`);
  }
});

const near = (a, b, pct, what) => assert.ok(Math.abs(a - b) <= (pct / 100) * Math.abs(b), `${what}: ${a} invece di ${b}`);

test('momento-curvatura a mano: trave 30x50, 4 fi 16, N = 0', () => {
  // C25/30, d = 450, As = 804,2 mm2. Rottura: x = As fyd / (b fcd beta1), con beta1 = 17/21 e baricentro a 99/238 x
  const As = 4 * barArea(16), S = new Section({ contours: rectangle(300, 500), bars: [-90, -30, 30, 90].map((x) => ({ x, y: -200, A: barArea(16) })), concrete: c, steel: st }), d = momentCurvatureAlong(S, 0, 1, 0);
  const x = (As * st.fyd) / (300 * c.fcd * (17 / 21)), MRd = As * st.fyd * (450 - (99 / 238) * x);
  near(d.ku, 0.0035 / x, 0.01, 'curvatura ultima'); near(d.MRd, MRd, 0.01, 'MRd'); assert.equal(d.end, 'calcestruzzo');
  // prima plasticizzazione: acciaio a fyd, equilibrio risolto a parte con la parabola (lembo sotto lo 0,002)
  let lo = 1, hi = 450; for (let i = 0; i < 60; i++) { const q = (lo + hi) / 2, e = (st.eyd * q) / (450 - q) / 0.002; if (300 * c.fcd * q * (e - (e * e) / 3) < As * st.fyd) lo = q; else hi = q; }
  const e = (st.eyd * lo) / (450 - lo) / 0.002, arm = 450 - lo * (1 - (e * (2 / 3 - e / 4)) / (e - (e * e) / 3)) ;
  assert.ok(e < 1); near(d.duct.k1, st.eyd / (450 - lo), 0.01, "φ'yd"); near(d.duct.M1, As * st.fyd * arm, 0.01, "M'yd"); assert.equal(d.duct.by, 'acciaio');
  near(d.duct.mu, d.ku / ((d.MRd / d.duct.M1) * d.duct.k1), 1e-6, 'duttilità');
});

test('momento-curvatura: uguale alla funzione retta nelle sezioni simmetriche, e il momento ultimo è quello della verifica', () => {
  for (const N of [-300e3, 0, 600e3, 1500e3]) for (const sg of [1, -1]) {
    const a = momentCurvatureAlong(sec, N, sg, 0), b = momentCurvature(sec, N, (sg * Math.PI) / 2, 40);
    near(a.MRd, b.MRd, 1e-3, 'MRd'); near(a.ku, b.ku, 1e-3, 'φu'); near(a.duct.k1, b.duct.k1, 1e-3, "φ'yd"); near(a.duct.mu, b.duct.mu, 1e-3, 'μ');
  }
  // deviata e sezione a L: il momento resta nella direzione assegnata, cresce sempre e finisce su MRd
  for (const [shape, kind, N, Mx, My] of [[{ type: 'rect', b: 400, h: 500 }, 'deviata', 900, 120, 70], [{ type: 'rect', b: 400, h: 500 }, 'deviata', -200, -60, 45], [{ type: 'ell', bf: 700, hf: 200, bw: 200, h: 600, mirror: false }, 'retta', 0, 90, 0], [{ type: 'ell', bf: 700, hf: 200, bw: 200, h: 600, mirror: true }, 'deviata', 700, -90, 60]]) {
    const s = makeSection({ kind, shape, cover: 30, bars: { mode: 'layers', layers: [{ pos: 'top', n: 3, phi: 20 }, { pos: 'bottom', n: 3, phi: 20 }] }, loads: [{ type: 'SLU', N, Mx, My }] }), R = verify(s), d = curvatureData(s, R, 'd', 0, LOCK), f = R.loads[0].flex;
    near(d.MRd, f.MR, 0.001, 'MRd della verifica'); near(d.pts.at(-1).M, f.MR, 0.02, 'ultimo punto');
    d.pts.forEach((p, i) => { if (i) assert.ok(p.k > d.pts[i - 1].k && p.M >= d.pts[i - 1].M - 1e-5 * f.MR, `punto ${i}`); });
    assert.equal(d.best, undefined); assert.equal(d.cap, undefined);
  }
});

test('momento-curvatura: casi limite, secondo ordine e nucleo confinato restano chiusi', () => {
  const col = (N, extra = {}) => { const s = makeSection({ kind: 'presso', shape: { type: 'rect', b: 400, h: 400 }, cover: 30, stirrups: { phi: 8, s: 100 }, bars: { mode: 'layers', layers: [{ pos: 'top', n: 3, phi: 18 }, { pos: 'bottom', n: 3, phi: 18 }] }, member: { type: 'pilastro', L0x: 6000, L0y: 6000 }, loads: [{ type: 'SLU', N, Mx: 60 }], ...extra }); return curvatureData(s, verify(s), 'x', 0, LOCK); };
  const a = col(900); assert.ok(a.duct.mu > 1 && a.L0 === 0 && !a.best && !a.cap); assert.equal(col(9000).reason, 'N'); assert.equal(col(-9000).reason, 'N');
  // tirante con piu' barre da una parte: a curvatura nulla c'e' gia' momento, la formula convenzionale non vale
  const S = new Section({ contours: rectangle(400, 400), bars: [{ x: -100, y: 150, A: 800 }, { x: 100, y: 150, A: 800 }, { x: 0, y: -150, A: 400 }], concrete: c, steel: st }), t = momentCurvatureAlong(S, -700e3, -1, 0);
  assert.ok(t.duct.k1 > 0 && t.pts[0].M > 0.1 * t.MRd); assert.equal(t.duct.mu, undefined); assert.equal(momentCurvatureAlong(S, -700e3, 1, 0).reason, 'M');
  // senza armatura e senza N non c'e' resistenza
  assert.ok(momentCurvatureAlong(new Section({ contours: rectangle(300, 500), bars: [], concrete: c, steel: st }), 0, 1, 0).reason);
  assert.ok(momentCurvatureAlong(new Section({ contours: rectangle(300, 500), bars: [], concrete: c, steel: st }), 500e3, 1, 0).pts.length > 20);
});
