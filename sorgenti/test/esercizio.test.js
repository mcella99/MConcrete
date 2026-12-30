// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Parte «Sezione SLE»: tensioni, fessurazione nei tre passi e curvatura della sezione. I valori di confronto vengono da
// tre fogli di calcolo di un corso universitario di Tecnica delle costruzioni e da conti a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { analyze, analyzeService, buildModel } from '../src/app/analysis.js';
import { curvatureLine, crackHistory } from '../src/app/service.js';
import { verify, partOf } from '../src/app/scope.js';
import { TEMPLATES, EXAMPLES } from '../src/app/project.js';
import { phiSource } from '../src/app/explain.js';
import { elasticAnalysis, crackWidth, sectionProperties } from '../src/engine/elastic.js';
import { tensionShare, serviceCurvature, alongMoment } from '../src/engine/curvature.js';
import { makeConcrete, shrinkageStrain, creepCoefficient, barArea } from '../src/engine/materials.js';

const near = (v, ref, pct, msg = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-12, `${msg}: ${v} invece di ${ref} (tolleranza ${pct}%)`);
const rect = (b, h) => [[[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]]], c25 = makeConcrete({ fck: 25 }), ref = [0, 0];

// ---------------------------------------------------------------- foglio sulla fessurazione, trave 30×50

test('fessurazione: decompressione, formazione e tensione nell’acciaio come nel foglio del corso', () => {
  const gross = { contours: rect(300, 500), bars: [], ref }, sec = { ...gross, bars: [{ x: 0, y: -220, A: 1005, d: 16 }] };
  // il foglio calcola le prime due soglie con il solo calcestruzzo
  for (const [N, dec, fess] of [[0, 0, 26.7184], [50, 4.16667, 30.885]]) { const { k } = tensionShare(gross, { N: N * 1e3, Mx: 76.5625e6, My: 0 }, { n: 1, fct: [0, c25.fctm / 1.2] }); near(k[0] * 76.5625, dec, 0.001, 'Mdec'); near(k[1] * 76.5625, fess, 0.001, 'Mfess'); }
  for (const [N, M, x, sig, esm, wk] of [[0, 76.5625, 172.82, 184.73, 0.000697004, 0.0945803], [0, 85.9375, 172.82, 207.35, 0.000804718, 0.109197], [50, 76.5625, 191.057, 164.681, 0, 0.081625], [50, 85.9375, 189.045, 187.248, 0, 0.0962073]]) {
    const el = elasticAnalysis(sec, { N: N * 1e3, Mx: M * 1e6, My: 0 }, { n: 15 }); near(el.x, x, 0.01, 'x'); near(el.sigS, sig, 0.01, 'σs');
    // il foglio usa αe = 15; la Circolare definisce αe = Es/Ecm: qui si forza 15 con un Ecm fittizio
    const w = crackWidth(sec, el, { concrete: { fctm: c25.fctm, Ecm: 14000 }, Es: 210000, kt: 0.4 });
    near(w.wk, wk, 0.02, 'wk'); near(w.hcef, 75, 0.01, 'hc,ef'); near(w.rho, 0.0446667, 0.01, 'ρ'); if (esm) { near(w.esm, esm, 0.02, 'εsm'); near(w.sm, 79.8209, 0.01, 'Δsm'); }
  }
});

test('fessurazione: esempio con N e kt = 0,6', () => {
  const sec = { contours: rect(400, 500), bars: [{ x: 0, y: -220, A: 804, d: 16 }, { x: 0, y: 220, A: 804, d: 16 }], ref }, el = elasticAnalysis(sec, { N: 483.92e3, Mx: 152.667e6, My: 0 }, { n: 7.5 });
  near(el.x, 182.442, 0.01, 'x'); near(el.sigS, 178.639, 0.01, 'σs');
});

// ---------------------------------------------------------------- foglio sulla deformazione, soletta 100×24

const slab = { contours: rect(1000, 240), bars: [{ x: 0, y: -90, A: 2010 }, { x: 0, y: 90, A: 804 }], ref }, m = { N: 0, Mx: 62.8125e6, My: 0 };
test('curvatura: stati 1 e 2, viscosità, ritiro e valore intermedio come nel foglio del corso', () => {
  const { k } = tensionShare({ ...slab, bars: [] }, m, { n: 1, fct: c25.fctm }); near(k * 62.8125, 24.6237, 0.001, 'Mf');
  const q = serviceCurvature(slab, m, { Es: 210000, Ecm: c25.Ecm, phi: 2, esh: 3e-4, c: 0.5, beta: k });
  near(q.n, 20.0154, 0.001, 'n'); near(q.two.el.x, 88.7106, 0.001, 'x'); near(q.zeta, 0.923161, 0.001, 'ζ');
  near(q.one.k[0], 4.09134e-6, 0.001, 'χ1'); near(q.two.k[0], 8.14438e-6, 0.001, 'χ2'); near(q.k[0], 7.83294e-6, 0.001, 'χm');
  near(m.Mx / q.Ec / q.one.load[0], 1.59229e9, 0.001, 'I1'); near(m.Mx / q.Ec / q.two.load[0], 8.80016e8, 0.001, 'I2');
});

test('curvatura: verso del momento, asse verticale e somma con il ritiro', () => {
  const o = { Es: 210000, Ecm: c25.Ecm, phi: 2, esh: 3e-4, beta: 0.4 }, a = serviceCurvature(slab, m, o), b = serviceCurvature(slab, { ...m, Mx: -m.Mx }, { ...o, esh: 0 });
  assert.ok(b.k[0] < 0); near(alongMoment(b.k, { Mx: -1, My: 0 }), -b.k[0], 1e-9, 'nel piano del momento');
  // le barre inferiori, piu' numerose, trattengono il ritiro: la soletta si incurva come sotto un momento positivo
  assert.ok(a.one.sh[0] > 0 && a.two.sh[0] > a.one.sh[0]); assert.ok(serviceCurvature(slab, { ...m, Mx: -m.Mx }, o).one.sh[0] > 0);
  const turn = { contours: rect(240, 1000), bars: slab.bars.map((q) => ({ x: q.y, y: 0, A: q.A })), ref }, t = serviceCurvature(turn, { N: 0, Mx: 0, My: m.Mx }, o);
  near(t.k[1], a.k[0], 1e-6, 'ruotata'); near(1 + t.k[0], 1, 1e-9, 'attorno a x');
  // tutta compressa: i due stati coincidono; tutta tesa: il calcestruzzo non trattiene piu' nulla
  const z = serviceCurvature(slab, { N: 2e6, Mx: 10e6, My: 0 }, { ...o, cracked: false }); near(z.two.k[0], z.one.k[0], 1e-6, 'compressa'); assert.equal(z.zeta, 0);
  const four = { ...slab, bars: [[-400, -90, 1005], [400, -90, 1005], [-400, 90, 402], [400, 90, 402]].map(([x, y, A]) => ({ x, y, A })) }, w = serviceCurvature(four, { N: -400e3, Mx: 5e6, My: 0 }, o); near(1 + 1e6 * w.two.sh[0], 1, 1e-6, 'tutta tesa');
});

// ---------------------------------------------------------------- ritiro

test('ritiro: Tab. 11.2.Va e 11.2.Vb, valori di tabella e interpolazione', () => {
  for (const [fck, h0, rh, cd] of [[20, 100, 60, 0.49], [40, 200, 80, 0.24 * 0.85], [80, 500, 40, 0.28 * 0.7], [30, 100, 60, 0.435], [20, 100, 70, 0.395], [20, 400, 60, 0.49 * 0.725], [20, 50, 60, 0.49], [90, 900, 60, 0.24 * 0.7]]) near(shrinkageStrain(fck, h0, rh).cd * 1e3, cd, 0.001, `${fck} ${h0} ${rh}`);
  near(shrinkageStrain(50, 200, 60).ca, 1e-4, 0.001, 'autogeno'); near(shrinkageStrain(25, 200, 75).total, 0.85 * (0.4625 - 0.75 * 0.1775) * 1e-3 + 37.5e-6, 0.001, 'totale');
});

// ---------------------------------------------------------------- la parte SLE del programma

const beam = (loads, over = {}) => makeSection({ kind: 'retta', bars: { layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 4, phi: 16 }] }, loads, ...over });
test('soglie di fessurazione con la sezione omogeneizzata, conto a mano', () => {
  const s = beam([{ type: 'QP', Mx: 70 }]), R = analyzeService(s), n = 210000 / c25.Ecm, As = 4 * barArea(16), Ac = 150000, A1 = 2 * barArea(16);
  // area netta: ogni barra conta n - 1; posizione delle barre a 46 mm dai lembi
  const A = Ac + (n - 1) * (As + A1), S = (n - 1) * (As - A1) * -204, yg = S / A, I = (300 * 500 ** 3) / 12 + Ac * yg * yg + (n - 1) * (As * (-204 - yg) ** 2 + A1 * (204 - yg) ** 2), W = I / (250 + yg);
  const st = R.loads[0].state; near(st.k[1] * 70, (W * c25.fctm) / 1.2e6, 0.001, 'Mfess'); near(st.k[2] * 70, (W * c25.fctm) / 1e6, 0.001, 'Mf'); near(st.st, 70e6 / W, 0.001, 'σct'); near(1 + st.k[0], 1, 1e-9, 'Mdec');
  const L = R.loads[0].curv[1], h0 = 300000 / 1600; near(L.phi, creepCoefficient(h0, 30, 75), 0.001, 'φ'); near(L.esh, shrinkageStrain(25, h0, 75).total, 0.001, 'εcs'); near(L.zeta, 1 - 0.5 * st.k[2] ** 2, 0.001, 'ζ'); assert.equal(R.loads[0].curv[0].phi, 0); assert.equal(R.loads[0].curv[0].esh, 0);
});

test('viscosita\': tabelle di partenza, classe del calcestruzzo a scelta, valore scritto sopra tutto', () => {
  const at = (cls, fck, opts) => { const s = beam([{ type: 'QP', Mx: 90 }], { concrete: { cls, fck }, opts }); return { s, R: analyzeService(s) }; }, h0 = 300000 / 1600, old = 2.1 - ((h0 - 150) / 150) * 0.2;
  // senza la scelta (progetti salvati prima) valgono le tabelle, per tutte le classi
  const a = at('C45/55', 45), b = at('C45/55', 45, { phiFrom: 'cls' }), c = at('C45/55', 45, { phiFrom: 'cls', phiC: 2.4 }); near(a.R.long.phi, old, 1e-9); assert.equal(a.R.long.creep, null);
  const hand = (1 + (0.25 / (0.1 * h0 ** (1 / 3))) * (35 / 53) ** 0.7) * (35 / 53) ** 0.2 * (16.8 / 53 ** 0.5) * (1 / (0.1 + 30 ** 0.2)); near(b.R.long.phi, hand, 1e-9); near(b.R.loads[0].curv[1].phi, hand, 1e-9); assert.ok(b.R.loads[0].curv[1].k < a.R.loads[0].curv[1].k);
  assert.equal(c.R.long.phi, 2.4); assert.equal(c.R.long.creep, null);
  // cambia solo il lungo termine: tensioni con n unico, fessure, breve termine e ritiro restano uguali
  assert.deepEqual(b.R.all.map((q) => q.value), a.R.all.map((q) => q.value)); assert.deepEqual(b.R.loads[0].curv[0], a.R.loads[0].curv[0]); assert.equal(b.R.long.esh, a.R.long.esh);
  // con due calcoli entra anche in n = Es (1 + fi)/Ecm
  const two = at('C45/55', 45, { phiFrom: 'cls', nMode: 'durata' }).R; near(two.stages[1].n, (210000 / two.mat.concrete.Ecm) * (1 + hand), 1e-9);
  // la relazione dice da dove viene
  assert.match(phiSource(a.R.long, a.s.opts), /tabelle 11\.2\.VI/); assert.ok(phiSource(b.R.long, b.s.opts).endsWith(` = ${hand.toFixed(2).replace('.', ',')}, con f_{cm} = 53 MPa e h_{0} = 188 mm`)); assert.equal(phiSource(c.R.long, c.s.opts), 'valore assegnato');
});

test('una sezione che non si fessura non ha fessure; quella aperta dalla rara lo resta', () => {
  const only = analyzeService(beam([{ type: 'QP', Mx: 25 }])), w = only.all.find((q) => q.id === 'w'); assert.equal(w.value, 0); assert.ok(only.loads[0].crack.whole && w.ok); assert.equal(only.loads[0].curv[1].zeta, 0);
  const R = analyzeService(beam([{ type: 'RARA', Mx: 60 }, { type: 'QP', Mx: 25 }, { type: 'QP', Mx: -25 }])), [, q, up] = R.loads;
  assert.ok(q.crack.wk > 0 && !q.crack.whole); assert.equal(q.state.w, 0); near(q.curv[1].zeta, 0.5, 1e-6, 'ζ con β = 1');
  // il momento di verso opposto non riguarda quelle fessure
  assert.ok(up.crack.whole); assert.equal(up.state.w, null); assert.equal(up.curv[1].zeta, 0);
});

test('la parte SLE verifica solo l’esercizio e non tocca la parte SLU', () => {
  const s = beam([{ name: 'u', type: 'SLU', Mx: 100 }, { name: 'r', type: 'RARA', Mx: 70 }, { name: 'f', type: 'FREQ', Mx: 60 }, { name: 'q', type: 'QP', Mx: 50 }]), was = structuredClone(s), E = verify(s, 'sle'), U = verify(s), alone = verify(beam([{ name: 'u', type: 'SLU', Mx: 100 }]));
  assert.deepEqual(s, was); assert.deepEqual(E.loads.map((l) => l.items.length > 0), [false, true, true, true]); assert.deepEqual(U.loads.map((l) => l.items.length > 0), [true, false, false, false]);
  assert.deepEqual([...new Set(E.all.map((q) => q.group))].sort(), ['crack', 'stress']); assert.ok(U.all.every((q) => q.group === 'flex' || q.group === 'detail')); assert.equal(U.ratio, alone.ratio); assert.deepEqual(U.warnings, alone.warnings); assert.deepEqual(E.unmet, []);
  assert.deepEqual(E.all.map((q) => [q.id, q.ref]), [['sc-rara', '[4.1.15]'], ['ss-rara', '[4.1.17]'], ['w', 'Tab. 4.1.IV'], ['sc-qp', '[4.1.16]'], ['w', 'Tab. 4.1.IV']]);
  assert.deepEqual(E.all.filter((q) => q.id === 'w').map((q) => q.limit), [0.4, 0.3]); assert.deepEqual(s.loads.map(partOf), ['slu', 'sle', 'sle', 'sle']);
  // gli stessi numeri del motore completo
  const full = analyze(s).all.filter((q) => q.group === 'stress' || q.group === 'crack').map((q) => [q.id, q.value, q.limit]); assert.deepEqual(E.all.map((q) => [q.id, q.value, q.limit]), full);
  assert.equal(verify(beam([{ type: 'SLU', Mx: 100 }]), 'sle').todo[0].id, 'loads'); assert.equal(verify(beam([{ type: 'QP', Mx: 10 }])).todo[0].id, 'loads');
});

test('breve e lungo termine: l’apertura mostrata è quella della verifica', () => {
  const s = makeSection({ kind: 'deviata', shape: { type: 'rect', b: 400, h: 600 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 20, phiB: 18, phiH: 18 } }, opts: { nMode: 'durata' }, loads: [{ type: 'QP', N: 750, Mx: 142, My: 40 }] }), L = analyzeService(s).loads[0], w = L.items.find((q) => q.id === 'w');
  assert.equal(L.crack.wk, w.value); assert.equal(w.stage.id, 'lungo'); assert.ok(L.stages[0].crack.wk < w.value); assert.equal(L.el, L.stages[0].el);
});

test('spunta «Fessure secondo NTC e Circolare»: accesa di partenza, spenta dà i valori dei fogli del corso', () => {
  const bars = (l) => ({ mode: 'free', free: l.flatMap(([n, y, w]) => Array.from({ length: n }, (_, i) => ({ x: -w / 2 + (w * i) / (n - 1), y, phi: 16 }))) }), opts = { net: false }, off = { ...opts, crackNtc: false };
  const beam30 = (o) => makeSection({ kind: 'presso', shape: { type: 'rect', b: 300, h: 500 }, bars: bars([[5, -220, 200]]), opts: o, loads: [[0, 76.5625], [0, 85.9375], [50, 76.5625], [50, 85.9375]].map(([N, Mx]) => ({ type: 'QP', N, Mx })) });
  assert.equal(makeSection({}).opts.crackNtc, true); assert.equal(verify(beam30(opts), 'sle').loads[0].crack.wk, verify(beam30({ ...opts, crackNtc: true }), 'sle').loads[0].crack.wk);
  const A = verify(beam30(off), 'sle').loads, B = verify(beam30(opts), 'sle').loads;
  // il foglio arrotonda l'area di 5 fi 16 a 1005 mm2: da qui la tolleranza dello 0,1%
  [[0, 26.7184, 0.0945803], [0, 26.7184, 0.109197], [4.16667, 30.885, 0.081625], [4.16667, 30.885, 0.0962073]].forEach(([dec, fess, wk], i) => { const M = A[i].load.Mx; near(A[i].state.k[0] * M, dec, 0.01, 'Mdec'); near(A[i].state.k[1] * M, fess, 0.01, 'Mfess'); near(A[i].crack.wk, wk, 0.1, 'wk'); });
  // le tensioni non cambiano; la norma da' una soglia piu' alta e fessure piu' larghe
  A.forEach((l, i) => { assert.equal(l.el.sigS, B[i].el.sigS); assert.ok(B[i].state.k[1] > l.state.k[1] && B[i].crack.wk > l.crack.wk); });
  const plate = (o) => verify(makeSection({ kind: 'retta', shape: { type: 'rect', b: 1000, h: 240 }, bars: bars([[10, -90, 900], [4, 90, 900]]), opts: { ...o, phiC: 2, eshC: 3e-4 }, loads: [{ type: 'QP', Mx: 62.8125 }] }), 'sle').loads[0], a = plate(off), t = a.curv[1];
  near(a.state.k[2] * 62.8125, 24.6237, 0.01, 'Mf'); near(t.zeta, 0.923161, 0.01, 'ζ'); near(t.one.k[0], 4.09134e-6, 0.05, 'χ1'); near(t.two.k[0], 8.14438e-6, 0.05, 'χ2'); near(t.k[0], 7.83294e-6, 0.05, 'χm');
  // il ginocchio del grafico usa la stessa soglia
  const s = makeSection({ kind: 'retta', bars: bars([[5, -220, 200]]), opts: off, loads: [{ type: 'QP', Mx: 60 }] }), m = buildModel(s), L = curvatureLine(s, m, { Mx: 1, My: 0 }, 0, 90e6, 'lungo');
  near(L.Mf / 1e6, crackHistory(s, m)[0].k[2] * 60, 0.01, 'Mf del grafico');
});

test('solette più sottili di 5 cm: limiti del calcestruzzo ridotti del 20%', () => {
  const thin = (h, plate) => analyzeService(makeSection({ kind: 'retta', shape: { type: 'rect', b: 1000, h }, cover: 15, stirrups: { phi: 0 }, bars: { layers: [{ pos: 'bottom', n: 5, phi: 6 }] }, opts: { plate }, loads: [{ type: 'RARA', Mx: 0.5 }, { type: 'QP', Mx: 0.4 }] })).all.filter((q) => q.id.startsWith('sc-')).map((q) => +q.limit.toFixed(6));
  assert.deepEqual(thin(45, true), [12, 9]); assert.deepEqual(thin(45, false), [15, 11.25]); assert.deepEqual(thin(60, true), [15, 11.25]);
});

test('diagramma momento–curvatura: passa per i valori della combinazione e sale con il momento', () => {
  for (const [kind, load, time] of [['retta', { Mx: 70 }, 'lungo'], ['retta', { Mx: -60 }, 'breve'], ['presso', { N: 300, Mx: 90 }, 'lungo'], ['presso', { N: -150, Mx: 40 }, 'lungo'], ['deviata', { N: 200, Mx: 60, My: 25 }, 'breve']]) {
    const s = beam([{ type: 'QP', ...load }], { kind }), R = analyzeService(s), L = R.loads[0], md = buildModel(s), M = Math.hypot(L.load.Mx, L.load.My) * 1e6, line = curvatureLine(s, md, L.load, (L.load.N || 0) * 1e3, M * 1.5, time, 30), at = line.pts.find((p) => Math.abs(p.M - M) < 1), q = L.curv.find((v) => v.id === time);
    for (const i of [0, 1]) near(1 + 1e6 * at.k[i], 1 + 1e6 * q.k[i], 1e-4, `${kind} ${time}`);
    const along = line.pts.map((p) => alongMoment(p.k, L.load)); for (let i = 1; i < along.length; i++) assert.ok(along[i] >= along[i - 1] - 1e-12, `${kind} ${time} ${i}`);
    if (!(load.N < 0)) near(line.Mf, L.state.k[2] * M, 0.001, 'Mf');
  }
});

test('esercizio: modelli ed esempi hanno un esito pulito anche nella parte SLE', () => {
  for (const t of [...TEMPLATES, ...EXAMPLES]) {
    const R = verify(t.make(), 'sle'); assert.deepEqual(R.todo, [], t.id); assert.deepEqual(R.warnings, [], t.id); assert.ok(R.ok, `${t.id} ${R.ratio}`);
    assert.deepEqual([...new Set(R.loads.filter((l) => l.items.length).map((l) => l.load.type))].sort(), ['FREQ', 'QP', 'RARA'], t.id); assert.ok(R.loads.filter((l) => l.curv).every((l) => l.curv.every((q) => q.ok)), t.id);
  }
});
