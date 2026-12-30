// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Momento di verifica: aumento per il taglio nelle sezioni intermedie (NTC 2018, 4.1.2.3.5.2 [4.1.30]) ed eccentricita'
// minima dei pilastri (4.1.2.3.4.2). Le resistenze attese vengono da un conto a strisce scritto qui, senza il motore.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { minEccentricity } from '../src/app/analysis.js';
import { scoped, verify } from '../src/app/scope.js';
import { newProject, serializeProject, parseProject } from '../src/app/project.js';
import { buttonStep, suggestTies, tighterStep, widerStep } from '../src/app/ties.js';
import { newRuns } from '../src/app/runs.js';
import { explain, backLines, cutLines, outcome, shiftLines, shiftRows, shownRatio, unshiftedText, minLines, valueText, verdictText, MOMENT_AT } from '../src/app/explain.js';
import { loadsFromTable, loadHead, shownLoads, midHead, shownMid } from '../src/app/loadtable.js';
import { setForces } from '../src/app/units.js';
import { fmt, ratioPair, ratioText } from '../src/app/format.js';

const near = (v, ref, pct = 0.05, what = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-9, `${what} ${v} invece di ${ref}`);
const FCD = (0.85 * 25) / 1.5, FYD = 450 / 1.15, ES = 200000, A16 = Math.PI * 64;

// ---------------------------------------------------------------- conto a strisce, C25/30 e B450C

const sigC = (e) => (e <= 0 ? 0 : e >= 0.002 ? FCD : FCD * (1 - (1 - e / 0.002) ** 2));
const sigS = (e) => Math.max(-FYD, Math.min(FYD, e * ES));
/** N ed M rispetto al baricentro con l'asse neutro a x dal lembo compresso; bars = [[distanza da quel lembo, area]], area netta. */
function strips(b, h, bars, x, n = 4000) {
  const ec = 0.0035, e2 = 0.002, c = (1 - e2 / ec) * h, at = (y) => (x <= h ? (ec * (x - y)) / x : (e2 * (x - y)) / (x - c)), t = h / n;
  let N = 0, M = 0;
  for (let i = 0; i < n; i++) { const y = (i + 0.5) * t, F = sigC(at(y)) * b * t; N += F; M += F * (h / 2 - y); }
  for (const [y, A] of bars) { const F = (sigS(at(y)) - sigC(at(y))) * A; N += F; M += F * (h / 2 - y); }
  return [N, M];
}
/** Momento resistente a N dato, per bisezione su x. */
function resisting(b, h, bars, N) { let lo = 1e-3 * h, hi = 50 * h; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (strips(b, h, bars, m)[0] < N) lo = m; else hi = m; } return strips(b, h, bars, (lo + hi) / 2)[1]; }
const squash = (b, h, As) => FCD * (b * h - As) + FYD * As;

// ---------------------------------------------------------------- casi

const beam = (l = {}, o = {}) => makeSection({ kind: 'retta', cover: 30, shape: { type: 'rect', b: 300, h: 500 }, bars: { layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 4, phi: 16 }] }, stirrups: { phi: 8, s: 100 }, member: { type: 'trave', len: 5000 }, loads: [{ name: 'C', type: 'SLU', Mx: 130, Vy: 250, ...l }], ...o });
const column = (b, h, bars, l, o = {}) => makeSection({ kind: 'presso', cover: 35, shape: { type: 'rect', b, h }, bars, stirrups: { phi: 8, s: 150 }, member: { type: 'pilastro', len: 6000, L0x: 6000, L0y: 6000 }, loads: [{ name: 'C', type: 'SLU', ...l }], ...o });
const FOUR = { mode: 'layers', layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 2, phi: 16 }] }, SIX = { mode: 'perimeter', perimeter: { nb: 2, nh: 3, phiC: 16, phiB: 16, phiH: 16 } };
const ele = (s) => verify(s, 'ele').loads[0], act = (L) => [L.flex.act.N / 1e3, L.flex.act.Mx / 1e6, L.flex.act.My / 1e6];

test('trave 30x50: momento massimo 0,98, sezione intermedia 1,79, con M massimo 150 1,13', () => {
  const MRd = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6;
  // traliccio a mano: 2 bracci phi 8 ogni 10 cm, bielle e staffe cedono insieme
  const asw = (2 * Math.PI * 16) / 100, cot = Math.sqrt((300 * 0.5 * FCD) / (asw * FYD) - 1), a1 = (0.9 * 454 * cot) / 2, MEd = 130 + 0.25 * a1;
  for (const [l, M, want] of [[{}, 130, 0.98], [{ mid: true }, MEd, 1.79], [{ mid: true, Mxmax: 150 }, 150, 1.13]]) {
    const L = ele(beam(l)); near(L.flex.ratio, M / MRd, 0.05); assert.equal(L.flex.ratio.toFixed(2), want.toFixed(2)); near(act(L)[1], M, 0.01);
  }
  const q = ele(beam({ mid: true, Mxmax: 150 })).moved.Mx; near(q.a1, a1); near(q.add, 250e3 * a1); assert.ok(q.capped && !q.low);
  // il taglio non dipende dalla scelta
  near(ele(beam({ mid: true })).shear.y.ratio, ele(beam()).shear.y.ratio, 1e-9);
});

test('pilastri 30x30 e 25x60: eccentricita\' minima, il peggiore dei tre casi', () => {
  const As = 4 * A16, NRd = squash(300, 300, As), one = resisting(300, 300, [[51, 2 * A16], [249, 2 * A16]], 900e3) / 1e6;
  for (const Mx of [26.9, 27.1]) { const L = ele(column(300, 300, FOUR, { N: 900, Mx })); near(L.flex.ratio, Math.max(900e3 / NRd, Math.max(Mx, 27) / one)); assert.equal(L.flex.ratio.toFixed(2), '0.57'); }
  // 25x60 con N = 1700 e M = 80: comanda (0; N·ey) sul lato corto
  const strong = resisting(250, 600, [[51, 2 * A16], [300, 2 * A16], [549, 2 * A16]], 1700e3) / 1e6, weak = resisting(600, 250, [[51, 3 * A16], [199, 3 * A16]], 1700e3) / 1e6;
  const L = ele(column(250, 600, SIX, { N: 1700, Mx: 80 })), want = Math.max(80 / strong, (1.7 * 30) / weak, 1700e3 / squash(250, 600, 6 * A16));
  near(L.flex.ratio, want); assert.equal(L.flex.ratio.toFixed(2), '0.74'); assert.deepEqual([L.flex.act.note, L.flex.act.axis, L.flex.act.e], ['e min', 'y', 30]); near(act(L)[2], 51); assert.equal(act(L)[1], 0);
  // la stessa regola nella parte SLU
  near(verify(column(250, 600, SIX, { N: 1700, Mx: 80 }), 'slu').ratio, want);
});

test('eccentricita\' minima: valore, momento nullo, trazione e travi', () => {
  assert.deepEqual([minEccentricity({ L0x: 6000 }, 'x'), minEccentricity({ L0x: 3000 }, 'x'), minEccentricity({}, 'y')], [30, 20, 20]);
  const zero = ele(column(300, 300, FOUR, { N: 900 })); assert.equal(zero.flex.act.note, 'e min'); near(act(zero)[1], 27);
  // momento scritto uguale a N·e: a parita' si mostra il caso con l'eccentricita' minima
  assert.equal(ele(column(300, 300, FOUR, { N: 900, Mx: 27 })).flex.act.note, 'e min'); assert.equal(ele(column(300, 300, FOUR, { N: 900, Mx: 90 })).flex.act.note, '');
  assert.equal(ele(column(300, 300, FOUR, { N: -50, Mx: 5 })).flex.act.note, '');
  assert.equal(ele(column(300, 300, FOUR, { N: 900 }, { member: { type: 'trave', len: 6000 } })).flex.act.note, '');
  // momento negativo: l'eccentricita' minima ne segue il verso
  near(act(ele(column(300, 300, FOUR, { N: 900, Mx: -10 })))[1], -27);
});

test('sezione non simmetrica: l\'eccentricita\' minima si prova nei due versi', () => {
  // piu' ferro sopra che sotto: il verso debole e' quello che tende il lembo inferiore
  const uneven = { mode: 'layers', layers: [{ pos: 'top', n: 4, phi: 24 }, { pos: 'bottom', n: 2, phi: 12 }] }, s = (Mx) => column(300, 400, uneven, { N: 1000, Mx }), R = verify(s(1), 'ele'), sec = R.loads[0].sec;
  const both = [30, -30].map((M) => sec.check(1000e3, M * 1e6, 0).ratio), side = [30, -30].map((M) => sec.check(1000e3, 0, M * 1e6).ratio);
  for (const Mx of [1, -1]) near(ele(s(Mx)).flex.ratio, Math.max(...both, ...side), 1e-6);
});

test('pilastri simmetrici: il coefficiente non scende quando M cresce', () => {
  let n = 0;
  for (const [b, h] of [[300, 300], [250, 600], [400, 400], [300, 700], [350, 500]]) for (const [nb, nh, phi] of [[2, 2, 16], [3, 3, 20], [2, 4, 18]]) for (const nu of [0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9]) for (const L0 of [0, 3000, 5000, 8000]) {
    const N = Math.round((nu * b * h * FCD) / 1e3), bars = { mode: 'perimeter', perimeter: { nb, nh, phiC: phi, phiB: phi, phiH: phi } }; let last = 0; n++;
    for (const e of [0, 5, 14, 19.9, 20.1, 25, 39.9, 40.1, 60, 120]) { const r = verify(column(b, h, bars, { N, Mx: (N * e) / 1e3 }, { member: { type: 'pilastro', len: L0, L0x: L0, L0y: L0 } }), 'slu').ratio; assert.ok(r >= last * (1 - 1e-6), `${b}x${h} N ${N} e ${e}: ${r} dopo ${last}`); last = r; }
  }
  assert.equal(n, 420);
});

test('deviata: Mx va con Vy e My con Vx, ognuno con il suo a1 e il suo tetto', () => {
  const dev = (l) => column(300, 500, SIX, { N: 400, Mx: 60, My: -30, Vy: 90, Vx: 40, ...l }, { kind: 'deviata' }), L = ele(dev({ mid: true })), { Mx, My } = L.moved;
  near(Mx.a1, (0.9 * L.shear.y.d * L.shear.y.cot) / 2); near(My.a1, (0.9 * L.shear.x.d * L.shear.x.cot) / 2); assert.ok(Math.abs(Mx.a1 - My.a1) > 10);
  near(act(L)[1], 60 + (90 * Mx.a1) / 1e3); near(act(L)[2], -(30 + (40 * My.a1) / 1e3));
  const C = ele(dev({ mid: true, Mymax: 35 })); near(act(C)[1], act(L)[1]); near(act(C)[2], -35);
  // un solo taglio: l'altro momento resta com'e'
  const one = ele(dev({ mid: true, Vx: 0 })); near(act(one)[2], -30); assert.equal(one.moved.My, null);
  // flessione attorno a y: conta Vx
  const y = ele(beam({ Mx: 0, Vy: 0, My: 40, Vx: 60, mid: true }, { axis: 'y' })); near(act(y)[2], 40 + (60 * y.moved.My.a1) / 1e3); assert.equal(y.moved.Mx, null);
});

test('sezione rotonda: il taglio e\' uno solo, a1 vale per i due momenti', () => {
  const s = makeSection({ kind: 'deviata', cover: 35, shape: { type: 'circ', D: 500, Di: 0 }, bars: { mode: 'ring', ring: { n: 8, phi: 20, dc: null } }, stirrups: { phi: 8, s: 150 }, member: { type: 'pilastro', len: 3000 }, loads: [{ name: 'C', type: 'SLU', N: 500, Mx: 60, My: 45, Vy: 80, Vx: 60, mid: true }] }), L = ele(s), { Mx, My } = L.moved;
  assert.equal(Mx.a1, My.a1); near(act(L)[1], 60 + (80 * Mx.a1) / 1e3); near(act(L)[2], 45 + (60 * My.a1) / 1e3);
});

test('M massimo piu\' piccolo del momento scritto: non conta, e un avviso lo dice', () => {
  const s = beam({ mid: true, Mxmax: 100 }), R = verify(s, 'ele'), L = R.loads[0]; near(L.flex.ratio, ele(beam({ mid: true })).flex.ratio, 1e-9); assert.ok(L.moved.Mx.low);
  assert.ok(R.warnings.some((t) => t.includes('non è considerato') && t.includes('M massimo'))); assert.ok(shiftLines(L, R).some((t) => t.includes('non può essere il massimo')));
  // senza la scelta «Sezione intermedia» il tetto non fa nulla
  near(ele(beam({ Mxmax: 140 })).flex.ratio, ele(beam()).flex.ratio, 1e-9);
});

const middle = (R) => R.warnings.filter((t) => t.includes('sezione intermedia'));
test('avvisi: taglio che non aumenta nessun momento', () => {
  const w = (s) => middle(verify(s, 'ele'));
  assert.deepEqual(w(beam({ mid: true })), []); assert.equal(w(beam({ mid: true, Vx: 20 })).length, 1); assert.equal(w(beam({ Vx: 20 })).length, 0);
});

test('lembo opposto, flessione retta: da controllare, verificata con avviso, non verificata', () => {
  const asw = (2 * Math.PI * 16) / 100, cot = Math.sqrt((300 * 0.5 * FCD) / (asw * FYD) - 1), Va = (0.2 * 0.9 * 454 * cot) / 2;
  const low = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6, top = resisting(300, 500, [[46, 4 * A16], [454, 2 * A16]], 0) / 1e6;
  for (const [Mx, st, ratio, back] of [[0, 'look', Va / low, Va / top], [20, 'ok', (20 + Va) / low, (Va - 20) / top], [-20, 'bad', (20 + Va) / top, (Va - 20) / low]]) {
    const R = verify(beam({ Mx, Vy: 200, mid: true }), 'ele'), L = R.loads[0], q = L.items.find((k) => k.id === 'back'); near(L.flex.ratio, ratio); near(L.back.ratio, back); near(q.ratio, back);
    assert.deepEqual([outcome(R), outcome(L)], [st, st]); near(R.ratio, ratio); near(shownRatio(R), st === 'look' ? back : ratio); near(shownRatio(L), shownRatio(R), 1e-9);
    assert.equal(middle(R).length, st === 'bad' ? 0 : 1); assert.equal(verdictText(R).split(',')[0], { look: 'da controllare', ok: 'verificata', bad: 'non verificata' }[st]);
    const g = R.groups.find((k) => k.id === 'flex'); assert.equal(!!g.look, st === 'look'); assert.ok(!R.failed.includes(q) && R.governing !== q && R.lead !== q && R.lead.ratio === R.ratio); assert.equal(backLines(L).length, 2); assert.ok(explain(q, beam(), R).length > 1);
  }
  assert.deepEqual([0, 20, -20].map((Mx) => ele(beam({ Mx, Vy: 200, mid: true })).back.ratio.toFixed(2)), ['1.25', '0.96', '0.50']);
});

test('lembo opposto: solo dove V·a1 supera |M|, e solo nelle sezioni intermedie', () => {
  assert.equal(ele(beam({ mid: true })).back, null); assert.equal(ele(beam({ Mx: 0, Vy: 200 })).back, null); assert.equal(verify(beam({ Mx: 5, Vy: 200, mid: true }), 'slu').loads[0].back, null);
  // il taglio non basta: resta «non verificata», anche con il lembo opposto oltre 1
  const R = verify(beam({ Mx: 0, Vy: 400, mid: true }), 'ele'); assert.ok(R.loads[0].shear.y.ratio > 1 && R.loads[0].back.ratio > 1); assert.equal(outcome(R), 'bad'); assert.equal(R.look, null);
  // due combinazioni: l'esito prende il lembo opposto peggiore, ognuna tiene il suo
  const two = verify(beam({}, { loads: [{ name: 'A', type: 'SLU', Mx: 20, Vy: 200, mid: true }, { name: 'B', type: 'SLU', Mx: 0, Vy: 200, mid: true }] }), 'ele'); assert.deepEqual(two.loads.map(outcome), ['ok', 'look']); assert.equal(two.look.load, 1);
});

test('lembo opposto, deviata: l\'altro momento alto, basso o invertito, e si provano tutte le combinazioni', () => {
  const dev = (l) => ele(beam({ Mx: 0, Vy: 0, mid: true, ...l }, { kind: 'deviata' }));
  // attesi da un conto a fibre separato: 0,8252 con Mx = 0 (il valore alto darebbe 0,8158) e 1,0146; 0,7237 con il solo Mx invertito
  const a = dev({ My: 45, Vy: 120 }); near(a.flex.ratio, 0.8252); assert.deepEqual(a.flex.act.cut, ['Mx']); assert.equal(a.flex.act.Mx, 0); near(a.back.ratio, 1.0146); assert.equal(outcome(a), 'look'); near(a.back.act.My, 45e6); assert.ok(a.back.act.Mx < 0);
  const b = dev({ Mx: 5, My: 5, Vy: 120, Vx: 60 }), { Mx, My } = b.moved; near(b.back.ratio, 0.7237); assert.deepEqual(b.back.keys, ['Mx']);
  const all = [[Mx.M - Mx.add, My.MEd], [Mx.M - Mx.add, 0], [Mx.MEd, My.M - My.add], [0, My.M - My.add], [Mx.M - Mx.add, My.M - My.add]].map(([x, y]) => b.sec.check(b.flex.act.N, x, y).ratio); near(b.back.ratio, Math.max(...all), 1e-6); assert.equal(b.back.tried, all.length);
  // il momento negativo cambia segno verso il positivo
  const c = dev({ N: 300, Mx: 15, My: -10, Vy: 150, Vx: 70 }); near(c.back.ratio, 0.5846); assert.ok(c.back.act.Mx < 0 && c.back.act.My < 0 && c.moved.My.add > c.moved.My.M);
});

test('lembo opposto, sezione a L in deviata con My = 0 e Vx: il verso del taglio non conta', () => {
  const L = (l) => verify(beam({ My: 0, Vy: 0, Vx: 150, mid: true, ...l }, { kind: 'deviata', shape: { type: 'ell', bf: 600, hf: 200, bw: 300, h: 600 }, bars: { layers: [{ pos: 'top', n: 4, phi: 16 }, { pos: 'bottom', n: 3, phi: 20 }] } }), 'ele');
  // attesi dal conto a fibre: comanda My = 0 e non My = +V·a1, che darebbe 0,616 e 0,8966; con My = -V·a1 il coefficiente e' piu' alto, perche' la sezione non e' simmetrica
  for (const [Mx, flex, back, st] of [[120, 0.6251, 0.7736, 'ok'], [175, 0.9117, 1.0055, 'look']]) for (const Vx of [150, -150]) {
    const R = L({ Mx, Vx }), q = R.loads[0]; near(q.flex.ratio, flex); near(q.back.ratio, back); assert.equal(outcome(R), st); assert.deepEqual(q.back.keys, ['My']); near(q.back.act.Mx, Mx * 1e6); near(q.back.act.My, -q.moved.My.MEd); assert.equal(q.flex.act.My, 0); assert.equal(middle(R).length, 1);
  }
});

// ---------------------------------------------------------------- deviata: momento ridotto

const RECT = { type: 'rect', b: 300, h: 500 }, ELL = { type: 'ell', bf: 600, hf: 200, bw: 300, h: 600 };
const skewBeam = (shape, top, bottom, l) => makeSection({ kind: 'deviata', cover: 30, shape, bars: { layers: [{ pos: 'top', n: top[0], phi: top[1] }, { pos: 'bottom', n: bottom[0], phi: bottom[1] }] }, stirrups: { phi: 8, s: 100 }, member: { type: 'trave', len: 5000 }, loads: [{ name: 'C', type: 'SLU', mid: true, ...l }] });
// attesi da un conto a fibre separato: [sezione, barre sopra, sotto, carichi, coefficiente, terna Mx My, lembo opposto, stato]
const CUT = [
  [RECT, [2, 16], [5, 20], { Mx: 38, My: -84, Vy: 74 }, 1.11, [6.42, -84], null, 'bad'],
  [RECT, [2, 16], [5, 20], { Mx: 38, My: -84, Vy: 100 }, 1.13, [0, -84], 1.146, 'bad'],
  [ELL, [2, 16], [3, 20], { Mx: 17, My: 88, Vy: 30, Vx: 119 }, 1.133, [1.37, 121.8], null, 'bad'],
  [ELL, [2, 16], [3, 20], { Mx: 20, My: 95, Vy: 38 }, 0.889, [0.2, 95], null, 'ok'],
  [ELL, [2, 16], [3, 20], { Mx: 20, My: 95, Vy: 39 }, 0.89, [0, 95], 0.892, 'ok'],
  [ELL, [4, 16], [3, 20], { Mx: 150, Vx: 190 }, 0.781, [150, 0], 0.974, 'ok'],
  [ELL, [4, 16], [3, 20], { Mx: 175, Vx: 150 }, 0.912, [175, 0], 1.006, 'look'],
  [ELL, [4, 16], [3, 20], { Mx: 120, Vx: 150 }, 0.625, [120, 0], 0.774, 'ok'],
  [RECT, [2, 16], [4, 16], { My: 45, Vy: 120 }, 0.825, [0, 45], 1.015, 'look'],
];
test('deviata, sezione intermedia: si prova anche |M| - V·a1, e l\'esito prende il caso peggiore', () => {
  for (const [shape, top, bottom, l, flex, M, back, st] of CUT) {
    const R = verify(skewBeam(shape, top, bottom, l), 'ele'), L = R.loads[0], what = JSON.stringify(l); near(L.flex.ratio, flex, 0.1, what); [1, 2].forEach((i) => assert.ok(Math.abs(act(L)[i] - M[i - 1]) < 0.06, `${what}: ${act(L)}`));
    if (back) near(L.back.ratio, back, 0.1, what); else assert.equal(L.back, null); assert.equal(outcome(R), st, what); assert.equal(middle(R).length, back ? 1 : 0, what);
  }
  // due casi in cui comanda ancora il valore alto
  for (const [l, flex, back] of [[{ Mx: 8, My: 6, Vy: 150, Vx: 60 }, 0.607, 0.862], [{ Mx: 5, My: -40, Vy: 130 }, 0.751, 0.943]]) { const L = ele(skewBeam(RECT, [2, 16], [4, 16], l)); near(L.flex.ratio, flex, 0.1); near(L.back.ratio, back, 0.1); assert.equal(L.flex.act.cut, undefined); assert.deepEqual(cutLines(L), []); }
  // «M massimo» abbassa il valore alto e non tocca quello basso
  const free = ele(skewBeam(RECT, [2, 16], [5, 20], CUT[0][3])), capped = ele(skewBeam(RECT, [2, 16], [5, 20], { ...CUT[0][3], Mxmax: 40 })); assert.ok(capped.moved.Mx.capped); near(capped.flex.ratio, free.flex.ratio, 1e-9);
});

/** Numeri a caso fra 0 e 1, sempre gli stessi a parita' di seme (generatore mulberry32: con interi a 32 bit non entra in cicli corti). */
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Sezione qualsiasi in deviata: rettangolare, a T o a L, armature diverse sopra e sotto, con e senza N. */
function anyBeam(rnd) {
  const pick = (l) => l[Math.floor(rnd() * l.length)], bw = pick([250, 300, 400]), h = pick([400, 500, 600, 700]), form = pick(['rect', 'tee', 'ell']), sg = () => (rnd() < 0.5 ? -1 : 1);
  const shape = form === 'rect' ? { type: 'rect', b: bw, h } : { type: form, bf: bw + pick([200, 300, 500]), hf: pick([120, 200]), bw, h }, area = bw * h, V = (d) => (rnd() < 0.25 ? 0 : sg() * Math.round(rnd() * d));
  return makeSection({ kind: 'deviata', cover: 30, shape, bars: { layers: [{ pos: 'top', n: pick([2, 3, 4]), phi: pick([14, 16, 20]) }, { pos: 'bottom', n: pick([2, 3, 4, 5]), phi: pick([14, 16, 20]) }] }, stirrups: { phi: 8, s: pick([100, 150, 200]) }, member: { type: 'trave', len: 5000 },
    loads: [{ name: 'C', type: 'SLU', N: rnd() < 0.5 ? 0 : Math.round((rnd() * 0.5 * area * FCD) / 1e3), Mx: sg() * Math.round(rnd() * (area * h) / 5e5), My: sg() * Math.round(rnd() * (area * bw) / 5e5), Vy: V(200), Vx: V(120) }] });
}
test('deviata: con «Sezione intermedia» il coefficiente non e\' mai minore di quello dei momenti scritti', () => {
  const rnd = dice(1151), seen = new Set(), forms = {}; let n = 0, cut = 0, two = 0;
  while (n < 2400) {
    const s = anyBeam(rnd), l = s.loads[0]; if (!l.Vy && !l.Vx) continue; n++; forms[s.shape.type] = (forms[s.shape.type] || 0) + 1; seen.add(JSON.stringify([s.shape, s.bars.layers, l]));
    const a = ele(s), b = ele({ ...s, loads: [{ ...l, mid: true }] }); assert.ok(b.flex.ratio >= a.flex.ratio * (1 - 1e-6), `${JSON.stringify([s.shape, s.bars.layers, l])}: ${a.flex.ratio} con i momenti scritti, ${b.flex.ratio} in una sezione intermedia`);
    if (b.flex.act.cut) { cut++; near(b.flex.ratio, b.sec.check(b.flex.act.N, b.flex.act.Mx, b.flex.act.My).ratio, 1e-9); } if (l.Vy && l.Vx) two++;
  }
  assert.equal(seen.size, n); assert.ok(Object.keys(forms).length === 3 && cut > 100 && two > 500, JSON.stringify([forms, cut, two]));
});

test('deviata: nessun salto del coefficiente quando V·a1 supera |M|', () => {
  let n = 0;
  for (const [shape, top, bottom, l] of CUT) for (const [M, V] of [['Mx', 'Vy'], ['My', 'Vx']]) {
    if (!l[V] || !l[M]) continue; n++;
    const at = (v) => ele(skewBeam(shape, top, bottom, { ...l, [V]: v })); let lo = 1, hi = 900;
    // per bisezione il taglio con cui V·a1 = |M|: a1 dipende poco da V
    for (let i = 0; i < 50; i++) { const c = (lo + hi) / 2, q = at(c).moved[M]; if (q.add < q.M) lo = c; else hi = c; }
    const a = at(lo * (1 - 1e-7)), b = at(hi * (1 + 1e-7)); assert.ok(a.moved[M].add < a.moved[M].M && b.moved[M].add > b.moved[M].M); near(b.flex.ratio, a.flex.ratio, 1e-3, JSON.stringify(l)); assert.ok(b.back && b.back.keys.includes(M));
  }
  assert.ok(n >= 5);
});

test('flessione retta e pressoflessione retta: solo il valore alto, come prima', () => {
  const rnd = dice(77); let n = 0;
  for (const kind of ['retta', 'presso']) for (const axis of ['x', 'y']) for (let i = 0; i < 60; i++) {
    const s = { ...anyBeam(rnd), kind, axis }, M = 'M' + axis, l = { ...s.loads[0], mid: true }; if (!l[axis === 'x' ? 'Vy' : 'Vx']) continue; n++;
    const L = ele({ ...s, loads: [l] }), q = L.moved[M], N = kind === 'retta' ? 0 : l.N * 1e3, sg = l[M] < 0 ? -1 : 1, check = (m) => L.sec.check(N, axis === 'x' ? m : 0, axis === 'y' ? m : 0).ratio;
    assert.equal(L.flex.act.cut, undefined); near(L.flex.ratio, check(sg * (q.M + q.add)), 1e-9); assert.equal(!!L.back, q.add > q.M * (1 + 1e-9)); if (L.back) near(L.back.ratio, check(sg * (q.M - q.add)), 1e-9);
  }
  assert.ok(n > 150);
});

test('deviata: il conto del momento ridotto e\' scritto nella verifica, nella tabella e nel lembo opposto', () => {
  const of = (i) => { const [shape, top, bottom, l] = CUT[i], s = skewBeam(shape, top, bottom, l), R = verify(s, 'ele'); return [R, R.loads[0], explain(R.loads[0].items.find((q) => q.id === 'flex'), s, R)]; };
  const [R, L, t] = of(0), want = 'Comanda il momento ridotto: M_{x} = 38,0 − 31,6 = 6,42 kNm, perché con M_{y} il momento più piccolo è più gravoso [4.1.30]';
  assert.deepEqual(cutLines(L), [want]); assert.ok(t.includes(want) && !t.some((x) => x.startsWith('M_{Ed,x} = |M'))); assert.deepEqual(shiftRows(R).map((r) => [r.key, r.cut, +r.MEd.toFixed(2)]), [['Mx', true, 6.42]]);
  const [, Z, z] = of(1); assert.ok(cutLines(Z)[0].startsWith('Comanda il momento ridotto: M_{x} = 0, perché V_{y}·a_{1} = 42,7 supera |M_{x}| = 38,0')); assert.ok(z.includes(cutLines(Z)[0]));
  // momento negativo: il segno resta quello scritto
  const s = skewBeam(RECT, [5, 20], [2, 16], { Mx: -38, My: 84, Vy: 74 }), N = verify(s, 'ele').loads[0]; near(N.flex.ratio, L.flex.ratio, 0.1); assert.ok(cutLines(N)[0].includes('M_{x} = −(38,0 − 31,6) = −6,42 kNm'));
});

test('coefficienti vicini a 1: tre decimali quando con due si leggerebbe 1,00', () => {
  assert.deepEqual([0.994, 0.998, 1, 1 + 1e-9, 1.004, 1.0051, 120, Infinity].map(ratioText), ['0,99', '0,998', '1,00', '1,00', '1,004', '1,01', '> 99', fmt(Infinity)]);
  assert.deepEqual(ratioPair(0.892, 0.8899), ['0,892', '0,890']); assert.deepEqual(ratioPair(1.15, 0.91), ['1,15', '0,91']);
  // trave con M di poco sotto e di poco sopra la resistenza
  const MRd = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6;
  for (const [k, st] of [[0.998, 'verificata, coefficiente 0,998'], [1.004, 'non verificata, coefficiente 1,004']]) assert.ok(verdictText(verify(beam({ Mx: MRd * k, Vy: 100 }), 'ele')).startsWith(st));
});

// ---------------------------------------------------------------- «Allarga a … cm»

const PITCH = [50, 75, 100, 125, 150, 200, 250, 300], GRADE = { ok: 0, look: 1, bad: 2 };
/** Coefficienti oltre 1 di ogni combinazione, lembo opposto compreso e limiti normativi esclusi. */
const beyond = (R) => new Map(R.loads.flatMap((l, i) => l.items.filter((q) => q.group !== 'detail' && !q.advisory && q.ratio > 1 + 1e-9).map((q) => [i + q.id, q.ratio])));
/** Trave 30x50 dei casi, a mano: flessione, lembo opposto ed esito con le staffe phi 8 a passo s. */
function byHand(M, V, s, down, up) {
  const cot = Math.min(2.5, Math.sqrt((300 * 0.5 * FCD) / (((2 * Math.PI * 16) / s) * FYD) - 1)), add = (V * 0.9 * 454 * cot) / 2 / 1e3, flex = (M + add) / down, back = Math.max(0, add - M) / up;
  return { flex, back, grade: flex > 1 ? 2 : back > 1 ? 1 : 0 };
}

test('«Allarga»: trave 30x50 con M = 26 e V = 220, nessun passo piu\' largo lascia l\'esito com\'e\'', () => {
  const down = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6, up = resisting(300, 500, [[46, 4 * A16], [454, 2 * A16]], 0) / 1e6, at = (s) => verify(beam({ Mx: 26, Vy: 220, mid: true }, { stirrups: { phi: 8, s } }), 'ele');
  const R = at(100); assert.equal(outcome(R), 'ok'); near(R.loads[0].flex.ratio, byHand(26, 220, 100, down, up).flex); assert.equal(R.loads[0].flex.ratio.toFixed(3), '0.907');
  // il taglio da solo lascerebbe passare 15 cm, ma la flessione no
  assert.equal(R.element.runs[0].best, 150); assert.equal(at(150).loads[0].flex.ratio.toFixed(3), '1.044'); assert.equal(outcome(at(150)), 'bad');
  for (const s of [110, 120, 125, 130, 140, 150]) { const Q = at(s), q = byHand(26, 220, s, down, up); near(Q.loads[0].flex.ratio, q.flex); near(Q.loads[0].back.ratio, q.back); assert.equal(GRADE[outcome(Q)], q.grade); assert.ok(q.grade > 0, `${s}`); }
  assert.equal(widerStep(R, 'u'), null);
  // al momento massimo V·a1 non si aggiunge: resta il passo di prima
  assert.equal(widerStep(verify(beam({ Mx: 26, Vy: 220 }), 'ele'), 'u'), 150);
});

test('«Allarga»: il piu\' largo con cui nessun coefficiente passa 1 o sale oltre 1, contro il conto a mano', () => {
  const down = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6, up = resisting(300, 500, [[46, 4 * A16], [454, 2 * A16]], 0) / 1e6, seen = { same: 0, less: 0, none: 0 };
  for (let M = 0; M <= 120; M += 6) for (const V of [60, 100, 140, 180, 220]) for (const s of [50, 80, 100]) {
    const R = verify(beam({ Mx: M, Vy: V, mid: true }, { stirrups: { phi: 8, s } }), 'ele'), top = R.element.runs[0].best; if (!(top > s)) continue;
    const list = PITCH.filter((v) => v > s && v <= top), all = [s, ...list].map((v) => byHand(M, V, v, down, up)); if (all.some((q) => Math.abs(q.flex - 1) < 1e-3 || Math.abs(q.back - 1) < 1e-3)) continue;
    const fine = (q) => ['flex', 'back'].every((k) => q[k] <= 1 || q[k] <= all[0][k] * (1 + 1e-9)), want = list.filter((v) => fine(byHand(M, V, v, down, up))).pop() || null, got = widerStep(R, 'u'); assert.equal(got, want, `M ${M} V ${V} s ${s}`); seen[got === top ? 'same' : got ? 'less' : 'none']++;
  }
  assert.ok(seen.same > 50 && seen.less > 10 && seen.none > 5, JSON.stringify(seen));
});

test('«Allarga»: deviata, pilastri e staffe a tratti, il passo proposto non peggiora mai la verifica', () => {
  let a = 77; const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, pick = (l) => l[Math.floor(rnd() * l.length)];
  const seen = { tried: 0, less: 0, none: 0, ends: 0 };
  for (let i = 0; i < 500; i++) {
    const kind = pick(['retta', 'presso', 'deviata']), col = kind !== 'retta' && rnd() < 0.4, runs = rnd() < 0.5, two = kind === 'deviata', s = beam({}, { kind, bars: { layers: [{ pos: 'top', n: pick([2, 3, 4]), phi: 16 }, { pos: 'bottom', n: pick([3, 4, 5]), phi: 20 }] }, stirrups: { phi: 8, s: pick([50, 75, 100]) }, member: { type: col ? 'pilastro' : 'trave', len: 5000, ...(col ? { L0x: 3000, L0y: 3000 } : {}) },
      loads: [1, 2].map((k) => ({ name: 'C' + k, type: 'SLU', N: kind === 'retta' ? 0 : Math.round(rnd() * 400), Mx: Math.round(rnd() * 160 - 50), My: two ? Math.round(rnd() * 80 - 40) : 0, Vy: Math.round(rnd() * 200), Vx: two ? Math.round(rnd() * 80) : 0, mid: rnd() < 0.8, ...(runs ? { at: pick(['', 'e', 'c']) } : {}) })) });
    if (runs) { const r = newRuns(s.stirrups); s.stirrups.runs = { same: true, a: { ...r.a, len: 1000, s: pick([50, 75, 100]) }, b: { ...r.b, len: 1000 } }; }
    const R = verify(s, 'ele'), was = beyond(R), data = JSON.stringify(R.section); assert.deepEqual([R.errors, R.todo], [[], []]);
    const with_ = (key, v) => { const q = structuredClone(s); (key === 'e' ? q.stirrups.runs.a : q.stirrups).s = v; return [...beyond(verify(q, 'ele'))].every(([k, x]) => was.get(k) >= x * (1 - 1e-9)); };
    for (const r of R.element.runs) {
      const got = widerStep(R, r.key); if (!(r.best > r.s)) { assert.equal(got, null); continue; }
      seen.tried++; if (r.key === 'e') seen.ends++; if (!got) seen.none++; else if (got < r.best) seen.less++;
      if (got) assert.ok(with_(r.key, got)); for (const v of PITCH) if (v > (got || r.s) && v <= r.best) assert.ok(!with_(r.key, v), `${r.key} ${v}`);
    }
    assert.equal(JSON.stringify(R.section), data);
  }
  assert.ok(seen.tried > 300 && seen.less > 5 && seen.none > 5 && seen.ends > 50, JSON.stringify(seen));
});

test('«Allarga» con la verifica gia\' oltre 1: solo se il coefficiente non sale', () => {
  const at = (l, s = 100, o = {}) => verify(beam({ Vy: 220, ...l }, { stirrups: { phi: 8, s }, ...o }), 'ele'), first = { kind: 'deviata', bars: { layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 5, phi: 20 }] } };
  // flessione oltre 1: con staffe piu' rade salirebbe
  for (const [l, o] of [[{ Mx: 50, mid: true }, {}], [{ Mx: 38, My: -84, Vy: 74, mid: true }, first]]) { const R = at(l, 100, o); assert.equal(outcome(R), 'bad'); assert.ok(at(l, R.element.runs[0].best, o).ratio > R.ratio * 1.01); assert.equal(widerStep(R, 'u'), null); }
  // lembo opposto oltre 1: lo stesso
  const Y = at({ Mx: 24, mid: true }); assert.equal(outcome(Y), 'look'); assert.equal(widerStep(Y, 'u'), null);
  // momento massimo: la flessione non dipende dalle staffe, quindi si puo' allargare
  const M = at({ Mx: 140 }); assert.equal(outcome(M), 'bad'); assert.equal(widerStep(M, 'u'), 150); near(at({ Mx: 140 }, 150).ratio, M.ratio, 1e-9);
});

test('«Passa a»: stringe quanto serve anche alla flessione, contro il conto a mano', () => {
  // prima conta la flessione, poi il lembo opposto; fra i passi alla pari vince il piu' largo
  const down = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6, up = resisting(300, 500, [[46, 4 * A16], [454, 2 * A16]], 0) / 1e6, at = (l, s) => verify(beam({ Vy: 220, mid: true, ...l }, { stirrups: { phi: 8, s } }), 'ele');
  // 15 cm basta al taglio e alle NTC ma non alla flessione, 5 si'
  const A = { Mx: 8, Vy: 260 }, R = at(A, 200); assert.equal(outcome(R), 'bad'); assert.equal(R.element.runs[0].best, 150); assert.ok(byHand(8, 260, 150, down, up).flex > 1 && byHand(8, 260, 75, down, up).back > 1 && byHand(8, 260, 50, down, up).grade === 0);
  assert.equal(tighterStep(R, 'u'), 50); assert.equal(outcome(at(A, 150)), 'bad'); assert.equal(outcome(at(A, 50)), 'ok');
  // al momento massimo le staffe non cambiano la flessione: resta il passo del taglio. Se non c'e' niente da stringere, null
  assert.equal(tighterStep(at({ Mx: 100, mid: false }, 300), 'u'), 150); assert.equal(tighterStep(at({ Mx: 100, mid: false }, 100), 'u'), null); assert.equal(tighterStep(at({ Mx: 100, mid: false }, 150), 'u'), null);
  let less = 0, same = 0;
  for (let M = 0; M <= 120; M += 8) for (const V of [100, 140, 180, 220, 260]) for (const s of [200, 250, 300]) {
    const Q = at({ Mx: M, Vy: V }, s), top = Q.element.runs[0].best, got = tighterStep(Q, 'u'); if (!(top < s)) { assert.equal(got, null); continue; }
    const list = PITCH.filter((v) => v <= top), left = (v) => { const q = byHand(M, V, v, down, up); return 2 * (q.flex > 1) + (q.back > 1); }; if (list.some((v) => { const q = byHand(M, V, v, down, up); return Math.abs(q.flex - 1) < 1e-3 || Math.abs(q.back - 1) < 1e-3; })) continue;
    const min = Math.min(...list.map(left)); assert.equal(got, list.filter((v) => left(v) === min).pop(), `M ${M} V ${V} s ${s}`); assert.equal(GRADE[outcome(at({ Mx: M, Vy: V }, got))], byHand(M, V, got, down, up).grade); if (got < top) less++; else same++;
  }
  assert.ok(less > 20 && same > 20, `${less} ${same}`);
});

test('pulsante del passo: «Allarga» solo nei tratti con un taglio, «Passa a» anche senza', () => {
  const at = (Vy, s, more = {}) => verify(beam({ Mx: 26, Vy }, { stirrups: { phi: 8, s }, ...more }), 'ele'), run = (R, k = 'u') => R.element.runs.find((r) => r.key === k);
  // senza taglio: i limiti delle NTC ammettono 20 cm, ma da 10 cm non si propone di allargare; da 30 si propone di stringere
  const no = at(0, 100); assert.deepEqual([run(no).act.length, run(no).best, widerStep(no, 'u'), buttonStep(no, 'u')], [0, 200, 200, null]);
  const wide = at(0, 300); assert.ok(run(wide).unmet.length); assert.equal(buttonStep(wide, 'u'), 200); assert.equal(run(at(0, 200)).unmet.length, 0); assert.equal(buttonStep(at(0, 200), 'u'), null);
  // con il taglio, anche molto piccolo o negativo, il pulsante resta quello di prima
  for (const V of [1, -1, 100, -220]) { const R = at(V, 100); assert.ok(run(R).best > 100); assert.equal(buttonStep(R, 'u'), widerStep(R, 'u')); assert.ok(buttonStep(R, 'u') > 100); }
  // un tratto senza staffe non ha un passo da cambiare
  const bare = verify(beam({ Mx: 26, Vy: 0 }, { stirrups: { phi: 0, s: 150 } }), 'ele'); assert.equal(buttonStep(bare, 'u'), null);
  // staffe a tratti: il taglio c'e' solo agli estremi, quindi al centro non si allarga; se il centro e' troppo rado si stringe
  const parts = (c) => { const s = beam({ Mx: 26, Vy: 100, at: 'e' }, { stirrups: { phi: 8, s: c } }), r = newRuns(s.stirrups); s.stirrups.runs = { same: true, a: { ...r.a, len: 1000, s: 100 }, b: { ...r.b, len: 1000 } }; return verify(s, 'ele'); };
  const P = parts(100); assert.deepEqual([run(P, 'e').act.length, run(P, 'c').act.length], [1, 0]); assert.ok(buttonStep(P, 'e') > 100); assert.ok(run(P, 'c').best > 100); assert.equal(buttonStep(P, 'c'), null); assert.equal(buttonStep(parts(300), 'c'), run(P, 'c').best);
});

test('«Inserisci le staffe» e staffe minime: il passo piu\' largo con cui torna anche la flessione', () => {
  const down = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6, up = resisting(300, 500, [[46, 4 * A16], [454, 2 * A16]], 0) / 1e6, ask = (l) => suggestTies(beam(l, { stirrups: { phi: null, s: null } }), ['u']);
  const put = (l, q) => verify(beam(l, { stirrups: { phi: q.phi, s: q.s.u } }), 'ele');
  // servono le staffe: phi 8 ogni 20 porta il taglio ma non la flessione, ogni 10 si'
  const A = { Mx: 66, Vy: 140, mid: true }; assert.ok(byHand(66, 140, 125, down, up).flex > 1 && byHand(66, 140, 100, down, up).flex < 1); assert.deepEqual(ask(A), { phi: 8, s: { u: 100 } }); assert.equal(outcome(put(A, ask(A))), 'ok');
  // staffe minime: la sezione era verificata e lo resta
  const B = { Mx: 104, Vy: 60, mid: true }; assert.equal(outcome(verify(beam(B, { stirrups: { phi: 0 } }), 'ele')), 'ok'); assert.ok(byHand(104, 60, 125, down, up).flex > 1 && byHand(104, 60, 100, down, up).flex < 1); assert.deepEqual(ask(B), { phi: 8, s: { u: 100 } }); assert.equal(outcome(put(B, ask(B))), 'ok');
  // il lembo opposto resterebbe da controllare con phi 8: si passa a phi 10
  const C = { Mx: 0, Vy: 200, mid: true }; assert.ok(byHand(0, 200, 100, down, up).back > 1); assert.deepEqual(ask(C), { phi: 10, s: { u: 100 } }); assert.equal(outcome(put(C, ask(C))), 'ok');
  // al momento massimo le staffe non cambiano la flessione: resta il passo che basta al taglio
  assert.deepEqual(ask({ Mx: 140, Vy: 140 }), { phi: 8, s: { u: 200 } });
});

test('passo scritto a mano: vale qualunque misura, non solo quelle proposte', () => {
  const down = resisting(300, 500, [[46, 2 * A16], [454, 4 * A16]], 0) / 1e6;
  for (const s of [83, 110, 135, 162.5]) { const R = verify(beam({ Mx: 40, Vy: 150, mid: true }, { stirrups: { phi: 8, s } }), 'ele'), r = R.element.runs[0], asw = (2 * Math.PI * 16) / s, cot = Math.min(2.5, Math.sqrt((300 * 0.5 * FCD) / (asw * FYD) - 1)); near(R.loads[0].flex.ratio, byHand(40, 150, s, down, 1).flex); near(r.ratio, 150e3 / (0.9 * 454 * asw * FYD * cot)); assert.equal(r.n, Math.ceil(5000 / s)); }
});

test('l0 non scritta: la formula non usa la luce delle regole sismiche', () => {
  const s = column(300, 300, FOUR, { N: 1200, Mx: 10 }, { member: { type: 'pilastro', len: 8000, lp: 5000 } });
  for (const part of ['slu', 'ele']) { const R = verify(s, part), q = R.loads[0].items.find((k) => k.id === 'flex'), t = explain(q, s, R).join(' '); assert.ok(t.includes('20 mm, perché l’altezza libera l_{0x} non è scritta') && !t.includes('5000')); assert.deepEqual(explain(q, s, R), explain(q, scoped(s, part), R)); assert.equal(R.loads[0].flex.act.e, 20); }
});

test('pilastro compresso senza l0: un avviso dice che l\'eccentricita\' minima e\' 20 mm', () => {
  const s = (member, N = 1200) => column(300, 300, FOUR, { N, Mx: 10 }, { member: { type: 'pilastro', len: 8000, ...member } }), w = (q, part = 'slu') => verify(q, part).warnings.filter((t) => t.includes('non è scritta'));
  for (const part of ['slu', 'ele']) assert.deepEqual(w(s({}), part), ['l_{0} non è scritta: eccentricità minima calcolata con 20 mm.']);
  assert.deepEqual(w(s({ L0x: 8000 })), ['l_{0y} non è scritta: eccentricità minima attorno a y calcolata con 20 mm.']); assert.deepEqual(w(s({ L0x: 8000, L0y: 8000 })), []);
  assert.deepEqual(w(s({}, -50)), []); assert.deepEqual(w(s({ type: 'trave' })), []);
  assert.deepEqual([s({}), s({ L0x: 8000, L0y: 8000 })].map((q) => verify(q).ratio.toFixed(2)), ['0.76', '1.22']);
});

test('progetti con il committente: il nome passa nelle note', () => {
  const d = JSON.parse(serializeProject(newProject([beam()]))), open = (info) => parseProject(JSON.stringify({ ...d, info })).info;
  assert.deepEqual(open({ title: 'Casa', author: 'A', client: ' Rossi ', notes: 'nota' }), { title: 'Casa', author: 'A', notes: 'nota\nCommittente: Rossi' });
  assert.deepEqual(open({ client: 'Rossi' }), { title: '', author: '', notes: 'Committente: Rossi' }); assert.deepEqual(open({ client: '', notes: 'nota' }), { title: '', author: '', notes: 'nota' });
  // salvato e riaperto il nome non si ripete
  const p = parseProject(JSON.stringify({ ...d, info: { client: 'Rossi' } })); assert.equal(parseProject(serializeProject(p)).info.notes, 'Committente: Rossi');
});

test('senza staffe: a1 = 0,9·d dal par. 4.1.2.3.5.1, senza citare la [4.1.30]', () => {
  const s = beam({ Mx: 20, Vy: 60, mid: true }, { stirrups: { phi: 0 } }), R = verify(s, 'ele'), L = R.loads[0], q = L.moved.Mx, text = shiftLines(L, R).join(' ');
  assert.ok(q.plain); near(q.a1, 0.9 * 462); near(act(L)[1], 20 + 0.06 * 0.9 * 462); assert.ok(text.includes('4.1.2.3.5.1') && !text.includes('4.1.30'));
  const S = verify(beam({ mid: true }), 'ele'); assert.ok(shiftLines(S.loads[0], S).join(' ').includes('[4.1.30]'));
});

test('testi: scelta e conto per ogni combinazione, N quando comanda la compressione', () => {
  const s = beam({}, { loads: [{ name: 'A', type: 'SLU', Mx: 130, Vy: 250 }, { name: 'B', type: 'SLU', Mx: 130, Vy: 250, mid: true, Mxmax: 150 }, { name: 'C', type: 'SLU', Mx: 130 }] }), R = verify(s, 'ele');
  assert.deepEqual(MOMENT_AT, ['Momento massimo dell’elemento', 'Sezione intermedia']); assert.deepEqual(shiftRows(R).map((r) => [r.L.index, r.key, +r.MEd.toFixed(1)]), [[0, 'Mx', 130], [1, 'Mx', 150]]);
  assert.ok(shiftLines(R.loads[0], R)[0].startsWith(MOMENT_AT[0])); assert.ok(shiftLines(R.loads[1], R)[0].startsWith(MOMENT_AT[1])); assert.deepEqual(shiftLines(R.loads[2], R), []); assert.deepEqual(shiftRows(verify(s, 'slu')), []);
  const p = column(300, 300, FOUR, { N: 900, Mx: 26.9 }), P = verify(p, 'ele'), q = P.groups.flatMap((g) => g.items).find((k) => k.id.startsWith('flex')), t = explain(q, p, P).join('\n');
  assert.equal(valueText(q), 'N 900 / 1578 kN'); assert.ok(t.includes('N_{Ed}/N_{Rd} = 0,570') && t.includes('M_{Ed}/M_{Rd} = 0,440')); assert.ok(minLines(P.loads[0], p)[0].includes('30 mm'));
  assert.ok(explain(R.groups.flatMap((g) => g.items).find((k) => k.id.startsWith('flex')), s, R).some((x) => x.includes('Non oltre')));
});

test('avviso accanto all\'esito: V diverso da zero e momento non aumentato', () => {
  const T = (loads, part = 'ele') => unshiftedText(verify(beam({}, { loads }), part)), one = { name: 'A', type: 'SLU', Mx: 100, Vy: 80 };
  assert.ok(T([one]).startsWith('Momento non aumentato per il taglio in «A»: M_{Ed} = |M|') && T([one]).includes('«Sezione intermedia»'));
  assert.equal(T([{ ...one, mid: true }]), null); assert.equal(T([{ ...one, Vy: 0 }]), null); assert.equal(T([one], 'slu'), null);
  assert.ok(T([{ ...one, Vy: -80 }]), 'il verso del taglio non conta'); assert.ok(T([{ ...one, Mx: 0 }, { ...one, name: 'B' }]).includes('in «A» e «B»'), 'anche con M = 0');
  assert.ok(T([one, { ...one, name: 'B', mid: true }, { ...one, name: '' }]).includes('in «A» e «SLU 3»')); assert.ok(T(['A', 'B', 'C'].map((name) => ({ ...one, name }))).includes('in «A», «B» e «C»'));
  assert.ok(T(['A', 'B', 'C', 'D'].map((name) => ({ ...one, name }))).includes('in 4 combinazioni')); assert.ok(!T([one, { name: 'Q', type: 'QP', Mx: 50, Vy: 80 }]).includes('Q'), 'solo combinazioni ultime');
});

test('progetti di prima: la traslazione accesa diventa «Sezione intermedia» nelle combinazioni ultime', () => {
  const now = beam({}, { loads: [{ name: 'U', type: 'SLU', Mx: 130, Vy: 250 }, { name: 'R', type: 'RARA', Mx: 80 }] }), d = JSON.parse(serializeProject(newProject([now]))); assert.equal(d.format, 1); assert.ok(!('shift' in d.sections[0].opts));
  const open = (shift) => { const q = structuredClone(d); q.sections[0].opts.shift = shift; return parseProject(JSON.stringify(q)).sections[0]; };
  const on = open(true), no = open(false); assert.deepEqual(on.loads.map((l) => !!l.mid), [true, false]); assert.deepEqual(no.loads.map((l) => !!l.mid), [false, false]); assert.ok(!('shift' in on.opts) && !('shift' in no.opts));
  assert.equal(verify(on, 'ele').loads[0].flex.ratio.toFixed(2), '1.79'); assert.equal(verify(no, 'ele').loads[0].flex.ratio.toFixed(2), '0.98');
  // salvato e riaperto; il formato nuovo solo se serve, cosi' le versioni vecchie non lo leggono male
  on.loads[0].Mxmax = 150; const text = serializeProject(newProject([on])); assert.equal(JSON.parse(text).format, 3); const back = parseProject(text).sections[0].loads[0]; assert.deepEqual([back.mid, back.Mxmax], [true, 150]);
});

test('tabella: scelta e M massimo si esportano e si rileggono, in kN e in kg', () => {
  const list = [{ name: 'A', type: 'SLU', N: 0, Mx: 130, My: 0, Vy: 250, Vx: 0, T: 0 }, { name: 'B', type: 'SLU', N: 0, Mx: 130, My: 0, Vy: 250, Vx: 0, T: 0, mid: true, Mxmax: 150 }];
  for (const u of ['kN', 'kg']) {
    setForces(u);
    try {
      const rows = [[...loadHead(), ...midHead()], ...list.map((l) => [l.name, l.type, ...shownLoads(l), ...shownMid(l)])].map((r) => r.map((v) => String(v))), back = loadsFromTable(rows.map((r) => r.map((v) => v.replace('.', ',')))); assert.equal(back.length, 2);
      assert.ok(!back[0].mid && back[0].Mxmax === undefined); assert.equal(back[1].mid, true); near(back[1].Mxmax, 150, 0.01, u); assert.equal(back[1].Mymax, undefined); near(back[1].Mx, 130, 0.01, u);
    } finally { setForces('kN'); }
  }
});
