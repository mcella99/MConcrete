// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeConcrete, makeSteel, barArea } from '../src/engine/materials.js';
import { shearTruss, shearPlain, requiredStirrups, shearTorsion, torsionSection, confinementRect, confinementCirc, anchorageLength, bondStrength, curvatureDuctilityDemand, slenderness, circularShearSection, alphaC } from '../src/engine/checks.js';
import { elasticAnalysis, crackWidth } from '../src/engine/elastic.js';
const near = (v, ref, pct, msg = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100, `${msg}: ${v} invece di ${ref}`);
const c25 = makeConcrete({ fck: 25 }), st = makeSteel();

test('taglio: esempio sismico della guida VcaSlu (2 bracci fi 8 / 13, d = 51 cm)', () => {
  const r = shearTruss({ c: c25, bw: 300, d: 510, aw: 100.5 / 130, fyd: st.fyd, sigCp: 700e3 / (300 * 550) });
  near(r.VRd / 1e3, 347.2, 0.1, 'VRd'); assert.equal(r.cot, 2.5);
});

test('taglio: la staffa minima richiesta riproduce la domanda', () => {
  for (const V of [50e3, 200e3, 400e3, 560e3]) {
    const q = requiredStirrups({ c: c25, bw: 300, d: 450, V, fyd: st.fyd });
    if (!q) { assert.ok(shearTruss({ c: c25, bw: 300, d: 450, aw: 99, fyd: st.fyd, cot: 1 }).VRcd < V); continue; }
    near(shearTruss({ c: c25, bw: 300, d: 450, aw: q.aw, fyd: st.fyd }).VRd, V, 0.01, 'VRd');
  }
});

test('taglio senza staffe [4.1.23], calcolo a mano', () => {
  // b 1000, d 200, As 1000: k = 2, rho = 0,005; 0,18/1,5*2*(12,5)^(1/3) = 0,557; vmin = 0,035*2^1,5*5 = 0,495
  near(shearPlain({ c: c25, bw: 1000, d: 200, Asl: 1000 }).VRd / 1e3, 0.12 * 2 * Math.cbrt(12.5) * 200, 0.01);
  assert.equal(shearPlain({ c: c25, bw: 1000, d: 200, Asl: 1000, sigCp: -1 }).VRd, 0);
  assert.equal(alphaC(0.25 * 14.1666, 14.1666), 1.25);
});

test('taglio e torsione: ritrova i casi limite', () => {
  const tors = torsionSection({ type: 'rect', b: 300, h: 500 }, 50);
  near(tors.t, 100, 0.01); near(tors.A, 200 * 400, 0.01); near(tors.um, 1200, 0.01);
  const p = { c: c25, bw: 300, d: 450, nLegs: 2, Aleg: barArea(8), s: 150, fyd: st.fyd, tors };
  const v = shearTorsion({ ...p, V: 100e3, T: 0 }), t = shearTorsion({ ...p, V: 0, T: 10e6 });
  near(v.stirrups, 100e3 / shearTruss({ c: c25, bw: 300, d: 450, aw: (2 * barArea(8)) / 150, fyd: st.fyd }).VRsd, 0.01);
  near(t.stirrups, 10e6 / t.TRsd, 0.01); assert.ok(t.concrete < 1 && t.Al > 0);
});

test('confinamento rettangolare e circolare, calcolo a mano', () => {
  // 40x40, copriferro 30, staffe fi 8/10: b0 = 332; barre vincolate agli spigoli e in mezzeria
  const x = [-157, 0, 157];
  const r = confinementRect({ b: 400, h: 400, cover: 30, phiSt: 8, s: 100, xs: x, ys: x, legsX: 3, legsY: 3, fyk: 450, fyd: st.fyd, c: c25 });
  near(r.b0, 332, 0.01); near(r.an, 1 - (8 * 157 ** 2) / (6 * 332 ** 2), 0.01); near(r.as, (1 - 100 / 664) ** 2, 0.01);
  near(r.omega, ((6 * 332 * barArea(8)) / (332 * 332 * 100)) * (st.fyd / c25.fcd), 0.01);
  const k = confinementCirc({ D: 500, cover: 30, phiSt: 10, s: 100, fyk: 450, fyd: st.fyd, c: c25 });
  near(k.D0, 430, 0.01); near(k.as, (1 - 100 / 860) ** 2, 0.01); near(k.omega, ((4 * barArea(10)) / 43000) * (st.fyd / c25.fcd), 0.01);
});

test('ancoraggio, snellezza, duttilita', () => {
  near(bondStrength(c25, 16), 2.25 * 0.7 * 0.3 * 25 ** (2 / 3) / 1.5, 0.01);
  near(anchorageLength(c25, 16, st.fyd), (16 * st.fyd) / (4 * bondStrength(c25, 16)), 0.01);
  assert.equal(anchorageLength(c25, 10, 1), 200);
  near(curvatureDuctilityDemand(3.9), 1.2 * 6.8, 0.01);
  near(slenderness(3000, 86.6, 500e3, 90000, 14.1667).limit, 25 / Math.sqrt(500e3 / (90000 * 14.1667)), 0.01);
  const q = circularShearSection(600, 250); near(q.d, 300 + 500 / Math.PI, 0.01); assert.ok(q.bw > 500 && q.bw < 600);
});

test('fessurazione: trave 30x50, 5 fi 20, confronto con le formule chiuse di EN 1992-1-1 7.3.4', () => {
  const c = makeConcrete({ fck: 30 }), As = 5 * barArea(20), b = 300, h = 500, d = 450, M = 150e6, n = 15;
  const bars = [-100, -50, 0, 50, 100].map((x) => ({ x, y: h / 2 - d, A: barArea(20), d: 20 }));
  const sec = { contours: [[[-150, -250], [150, -250], [150, 250], [-150, 250]]], bars, ref: [0, 0] };
  const el = elasticAnalysis(sec, { N: 0, Mx: M, My: 0 }, { n });
  const x = (n * As / b) * (Math.sqrt(1 + (2 * b * d) / (n * As)) - 1), s = M / (As * (d - x / 3));
  near(el.x, x, 0.01, 'x'); near(el.sigS, s, 0.01, 'sigma s');
  const r = crackWidth(sec, el, { concrete: c, cover: 40, kt: 0.4 });
  const hc = Math.min(2.5 * 50, (h - x) / 3, h / 2), rho = As / (b * hc), ae = 200000 / c.Ecm;
  const esm = Math.max((s - (0.4 * c.fctm * (1 + ae * rho)) / rho) / 200000, (0.6 * s) / 200000);
  near(r.srmax, 3.4 * 40 + (0.8 * 0.5 * 0.425 * 20) / rho, 0.01, 'sr,max'); near(r.wk, esm * r.srmax, 0.01, 'wk');
});
