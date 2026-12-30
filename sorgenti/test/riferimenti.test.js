// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Confronto con altri programmi e con valori pubblicati, a parita' di ipotesi (scritte caso per caso).
//   code_aster: casi di prova SSLS142 e SSLL13 del manuale di validazione (codeaster.gitlab.io)
//   DORO: esempio P40x40 di A. Ferrari (ferrarialberto.it)
//   section_design_checks: valori delle prove automatiche del progetto (github.com/jsb2505/section_design_checks, licenza MIT)
//   Verifica Sezioni Armate v1.0.3 di S. Caffe' (simonecaffe.it): valori stampati dallo strumento
import test from 'node:test';
import assert from 'node:assert/strict';
import { Section, momentCurvature } from '../src/engine/section.js';
import { makeConcrete, makeSteel, barArea } from '../src/engine/materials.js';
import { elasticAnalysis, sectionProperties } from '../src/engine/elastic.js';
import { shapeContours } from '../src/engine/geometry.js';

const near = (v, ref, pct, msg) => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-12, `${msg}: ${v} invece di ${ref} (tolleranza ${pct}%)`);
const rect = (b, h) => [[[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]]];
/** Coefficiente u = M / MRd con N ed M che crescono insieme (verifica radiale). */
function radial(S, N, Mx, My) {
  const f = (k) => S.check(k * N, k * Mx, k * My).ratio;
  let a = 0, b = 1; while (f(b) < 1 && b < 1e4) b *= 1.5;
  for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (f(c) < 1) a = c; else b = c; }
  return 2 / (a + b);
}

test('code_aster SSLS142: domini N-M di una piastra, stato limite ultimo', () => {
  // striscia di 1 m x 0,5 m; alfa_cc = 1, gc = 1,5, gs = 1,15, Es = 200000, fyk = 500; area lorda; N [MN], M [MNm]
  const epp = { law: 'epp', eud: 1 }, sym = [15.7, 15.7, 80, 80];
  const cases = [
    [sym, 35, epp, [-1.365, 12.923], [[1.666, 0.587], [4.894, 0.928], [10.303, 0.483], [10.303, -0.483], [4.894, -0.928], [1.666, -0.587]]],
    [[15.7, 40.21, 80, 89], 35, epp, [-2.431, 13.903], [[-1.871, 0.299], [3.723, 1.09], [10.628, 0.432], [11.369, -0.648], [5.959, -1.094]]],
    [sym, 60, epp, [-1.365, 21.365], [[-0.658, 0.17], [6.598, 1.283], [14.728, 0.944]]],
    [sym, 35, { law: 'bil', euk: 0.05, k: 1.08 }, [-1.463, 12.923], [[-0.846, 0.144], [4.894, 0.928], [10.303, 0.483]]],
    [sym, 35, { law: 'epp', eud: 0.0225 }, null, [[-0.0701, 0.28]]],
    [sym, 35, { law: 'epp', eud: 0.0675 }, null, [[-0.974, 0.0944]]],
  ];
  cases.forEach(([[As, Ai, cs, ci], fck, law, lim, pts], i) => {
    const S = new Section({ contours: rect(1000, 500), bars: [{ x: 0, y: 250 - cs, A: As * 100 }, { x: 0, y: -250 + ci, A: Ai * 100 }], concrete: makeConcrete({ fck, alphaCC: 1, gammaC: 1.5 }), steel: makeSteel({ fyk: 500, ftk: 540, gammaS: 1.15, Es: 2e5, ...law }) }), L = S.axialLimits();
    if (lim) { near(L.Nmin / 1e6, lim[0], 0.1, `caso ${i + 1}: trazione`); near(L.Nmax / 1e6, lim[1], 0.1, `caso ${i + 1}: compressione`); }
    if (i === 1) { near(L.eMin / 1e9, 0.165, 0.4, 'momento con sola trazione'); near(L.eMax / 1e9, 0.152, 0.4, 'momento con sola compressione'); }
    for (const [N, M] of pts) near(S.mrd(N * 1e6, 'x', Math.sign(M)) / 1e9, M, 0.45, `caso ${i + 1}, N ${N}`);
  });
});

test('code_aster SSLS142: stato limite di esercizio con n = 14', () => {
  // a ogni punto del dominio corrispondono 18 MPa (24 nel terzo caso) nel calcestruzzo oppure 400 MPa nell'acciaio
  for (const [As, Ai, cs, ci, sc, pts] of [[15.7, 15.7, 80, 80, 18, [[1.034, 0.427, 1], [4.896, 0.421], [9.791, 0]]], [15.7, 40.21, 80, 89, 18, [[0.0177, 0.574, 1], [5.013, 0.402], [10.409, -0.0959], [5.396, -0.498], [1.291, -0.467, 1]]], [15.7, 15.7, 80, 80, 24, [[1.98, 0.587, 1], [6.527, 0.561], [11.423, 0.1402]]]]) {
    const def = { contours: rect(1000, 500), bars: [{ x: 0, y: 250 - cs, A: As * 100 }, { x: 0, y: -250 + ci, A: Ai * 100 }] };
    for (const [N, M, both] of pts) { const e = elasticAnalysis(def, { N: N * 1e6, Mx: M * 1e9, My: 0 }, { n: 14 }); near(-e.sigC, sc, 0.13, `calcestruzzo, N ${N}`); if (both) near(e.sigS, 400, 0.13, `acciaio, N ${N}`); }
  }
});

test('code_aster SSLL13: armatura strettamente necessaria', () => {
  const c = makeConcrete({ fck: 35, alphaCC: 1 }), st = makeSteel({ fyk: 500, gammaS: 1.15, Es: 210000, law: 'epp', eud: 1 });
  const need = (b, h, N, M, top) => { let lo = 1, hi = 20000; for (let i = 0; i < 50; i++) { const A = (lo + hi) / 2, S = new Section({ contours: rect(b, h), bars: [{ x: 0, y: (top ? 1 : -1) * (h / 2 - 40), A }], concrete: c, steel: st }); if (S.check(N * 1e3, M * 1e6, 0).ratio <= 1) hi = A; else lo = A; } return hi / 100; };
  for (const [b, h, N, M, As, top] of [[300, 500, 0, 100, 5.181], [500, 300, 0, 100, 9.492], [300, 500, -100, 100, 6.361], [500, 300, -100, 100, 10.676], [300, 500, 0, 150, 7.923], [300, 500, 0, 260, 14.4], [300, 500, 0, 380, 22.382], [300, 500, 4500, 380, 33.06, true]]) near(need(b, h, N, M, top), As, 0.65, `${b}x${h}, N ${N}, M ${M}`);
});

test('DORO P40x40: dominio, momento-curvatura e tensioni con n = 15', () => {
  // 40x40, 12 fi 16, Rck 35, B450C, area lorda; DORO stampa tre cifre, troncate
  const bars = []; for (const x of [-150, -50, 50, 150]) for (const y of [-150, -50, 50, 150]) if (Math.abs(x) === 150 || Math.abs(y) === 150) bars.push({ x, y, A: Math.PI * 64 });
  const def = { contours: rect(400, 400), bars, concrete: makeConcrete({ fck: 0.83 * 35, alphaCC: 0.85 }), steel: makeSteel({ fyk: 450, law: 'epp', eud: 0.0675, Es: 210000 }) }, S = new Section(def), L = S.axialLimits();
  near(L.Nmin / 1e3, -944, 0.1, 'trazione'); near(L.Nmax / 1e3, 3577, 0.1, 'compressione');
  for (const [N, M] of [[0, 148], [980, 224], [1290, 228], [2788, 110], [-852, 17.7]]) near(S.mrd(N * 1e3) / 1e6, M, 0.7, `MRd con N ${N}`);
  const mc = momentCurvature(S, 0); near(mc.kY * 1e3, 8.12e-3, 0.15, 'curvatura di snervamento'); near(mc.ku * 1e3, 4.47e-2, 0.25, 'curvatura ultima');
  const e = elasticAnalysis(def, { N: 505e3, Mx: 49e6, My: 0 }, { n: 15 }); near(e.sigC, -6.35, 0.2, 'calcestruzzo');
  const at = (y) => e.barStress[bars.findIndex((b) => b.y === y)]; for (const [y, v] of [[-150, 6.76], [-50, -22.4], [50, -51.6], [150, -80.7]]) near(at(y), v, 0.2, `barre a ${y}`);
});

test('section_design_checks: trave 30x50 e 30x30 con una barra centrale', () => {
  // C45, B500 con incrudimento, area netta; i momenti sono riferiti al baricentro della sezione omogeneizzata
  const c = makeConcrete({ fck: 45, alphaCC: 0.85, gammaC: 1.5 }), bars = [[-112.5, -187.5, 25], [-37.5, -187.5, 25], [37.5, -187.5, 25], [112.5, -187.5, 25], [100, 190, 20], [0, 190, 20], [-100, 190, 20]].map(([x, y, d]) => ({ x, y, A: barArea(d) }));
  const yg = sectionProperties({ contours: rect(300, 500), bars }, 200000 / c.Ecm, 0, true).transformed.yg; near(yg, -5.23, 0.1, 'baricentro omogeneizzato');
  const S = new Section({ contours: rect(300, 500), bars, concrete: c, steel: makeSteel({ fyk: 500, ftk: 540, euk: 0.05, k: 1.08, gammaS: 1.15, Es: 200000, law: 'bil' }), net: true, ref: [0, yg] });
  for (const [M, N] of [[202.94897, 3578.5049], [248.36013, 3280.2962], [324.71, 2683.9], [387.78, 2087.5], [443.79, 1491], [454.56, 894.6], [428.2, 596.4], [388.39, 298.2]]) near(S.mrd(N * 1e3) / 1e6, M, 0.25, `trave, N ${N}`);
  const Q = new Section({ contours: rect(300, 300), bars: [{ x: 0, y: 0, A: barArea(20) }], concrete: c, steel: makeSteel({ fyk: 500, gammaS: 1.15, Es: 200000, law: 'epp', eud: 1 }), net: true });
  for (const [M, N] of [[55.63, 1858.1], [68.5, 1675.3], [77.35, 1492.6], [83.68, 1127], [76.92, 761.5], [60.94, 396], [44.25, 213.2]]) near(Q.mrd(N * 1e3) / 1e6, M, 0.3, `barra centrale, N ${N}`);
});

const caffe = { concrete: makeConcrete({ fck: 30, fcd: 20, ec2: 0.002, ecu: 0.0035 }), steel: makeSteel({ fyk: 450, ftk: 540, gammaS: 1.15, Es: 200000, law: 'epp', eud: 0.02 }) };

test('Verifica Sezioni Armate: pressoflessione deviata, area netta', () => {
  const B = (l) => l.map(([x, y, d]) => ({ x, y, d, A: barArea(d) })), R = [];
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) R.push([-475 + (950 * i) / 7, 650 * s, 32]);
  for (let i = 1; i <= 5; i++) for (const s of [-1, 1]) R.push([475 * s, -650 + (1300 * i) / 6, 25]);
  const T = []; for (const [y, d] of [[537, 16], [437, 12]]) for (const x of [-475, -339.3, -203.6, -67.9, 67.9, 203.6, 339.3, 475]) T.push([x, y, d]);
  T.push(...[-150, -50, 50, 150].map((x) => [x, -763, 25]), ...[-396.4, -29.7].flatMap((y) => [[-150, y, 14], [150, y, 14]]));
  const O = Array.from({ length: 12 }, (_, i) => [465 * Math.cos((i * Math.PI) / 6), 465 * Math.sin((i * Math.PI) / 6), 20]);
  // N, M2, M3 di progetto [kN, kNm] e momento resistente sulla retta per l'origine
  const shapes = {
    rettangolare: [rect(1050, 1400), R, [-6956, 36001], [[15000, 3000, -6000, 6627], [28000, 1300, 1700, 2376], [-4000, 1000, 1000, 1596], [12000, 900, 6500, 7991.8], [0, 2500, 0, 3202.9], [8000, -4000, -900, 5610.5], [-1000, -900, -2500, 3634], [5000, 1000, 4000, 7358.1]]],
    'a T': [[[[-200, -813.043], [200, -813.043], [200, 386.957], [525, 386.957], [525, 586.957], [-525, 586.957], [-525, 386.957], [-200, 386.957]]], T, [-1993, 15691], [[8000, -4000, -900, 896], [10000, 3500, 2000, 1193.1], [15000, 3000, -6000, 1995.7], [-4000, 1000, 1000, 433.8], [-1000, -900, -2500, 827.6]]],
    circolare: [shapeContours({ type: 'circ', D: 1050, Di: 0 }), O, [-1475, 18718], [[-4000, 1000, 1000, 297.6], [0, 0, 3000, 659.8], [-2000, 500, 2000, 470.2], [12000, 900, 6500, 1605.7], [2000, 1500, 3000, 865.2]]],
  };
  for (const [name, [contours, bars, lim, pts]] of Object.entries(shapes)) {
    const S = new Section({ contours, bars: B(bars), ...caffe, net: true }), L = S.axialLimits();
    near(L.Nmin / 1e3, lim[0], 0.04, `${name}: trazione`); near(L.Nmax / 1e3, lim[1], 0.02, `${name}: compressione`);
    for (const [N, M2, M3, MR] of pts) near(Math.hypot(M2, M3) / radial(S, N * 1e3, M3 * 1e6, M2 * 1e6), MR, 0.3, `${name}: N ${N}, M2 ${M2}, M3 ${M3}`);
  }
});

test('Verifica Sezioni Armate: tensioni di esercizio con n = 15, area netta', () => {
  const bars = [], add = (x, y) => bars.push({ x, y, A: barArea(20) });
  for (let i = 0; i < 5; i++) { add(-475 + 237.5 * i, -650); add(-475 + 237.5 * i, 650); } for (const y of [-325, 0, 325]) { add(-475, y); add(475, y); }
  // N, M2, M3 [kN, kNm]; calcestruzzo, acciaio teso, acciaio compresso [MPa]
  for (const [N, M2, M3, sc, ss, sp] of [[0, 0, 3000, 17.92, 1158.5, 215.9], [0, 1200, 2000, 28.04, 1118.2, 355.2], [-2000, 400, 1000, 11.27, 1009, 120.4], [4000, -1200, -2500, 22.76, 427, 309.2], [5000, 2000, 1500, 21.43, 325.5, 292.2], [10000, 800, 3500, 20.42, 114.5, 289.4]]) {
    const e = elasticAnalysis({ contours: rect(1050, 1400), bars }, { N: N * 1e3, Mx: M3 * 1e6, My: M2 * 1e6 }, { n: 15, net: true }), what = `N ${N}, M2 ${M2}, M3 ${M3}`;
    near(-e.sigC, sc, 0.06, `${what}: calcestruzzo`); near(e.sigS, ss, 0.06, `${what}: acciaio teso`); near(-e.sigSc, sp, 0.06, `${what}: acciaio compresso`);
  }
});
