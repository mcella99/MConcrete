// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Freccia della trave. I valori attesi vengono dalle formule della scienza delle costruzioni e dalla Circolare 7/2019
// (C4.1.2.2.2) scritte qui di nuovo, senza usare le funzioni del programma. Lunghezze in mm, momenti in Nmm, carichi in N/mm (= kN/m).

import test from 'node:test';
import assert from 'node:assert/strict';
import { solveBeam, curvatureAt, momentAt } from '../src/engine/deflection.js';
import { deflectionRows, deflectionTodo, crackedLength } from '../src/app/deflection.js';
import { makeSection } from '../src/app/model.js';
import { verify, ELEMENTS, NOT_CHECKED, notChecked, usesElement } from '../src/app/scope.js';
import { blankText, explain, noLoads, onlySag, valueText, verdictText } from '../src/app/explain.js';
import { newProject, serializeProject, parseProject, EXAMPLES } from '../src/app/project.js';
import { chartDefl, sagOf } from '../src/ui/deflview.js';
import { elementScene, VIEW } from '../src/ui/beam.js';
import { LIGHT, DARK } from '../src/ui/palette.js';

const near = (v, ref, pct = 0.05, what = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-9, `${what} ${v} invece di ${ref}`);
const LOADS = { self: false, g1: 0, g2: 0, q: 0, psi: 0.3 };
const beam = (defl, over = {}) => makeSection({ kind: 'retta', cover: 35, shape: { type: 'rect', b: 300, h: 500 }, bars: { layers: [{ pos: 'top', n: 4, phi: 18 }, { pos: 'bottom', n: 4, phi: 18 }] }, stirrups: { phi: 8, s: 200 }, member: { type: 'trave', len: 6000, defl: { ...LOADS, ...defl } }, loads: [{ name: 'SLU', type: 'SLU', Mx: 100, Vy: 80 }], ...over });
const SERVICE = { loads: [{ name: 'SLU', type: 'SLU', Mx: 100, Vy: 80 }, { name: 'Rara', type: 'RARA', Mx: 70 }, { name: 'Q.p.', type: 'QP', Mx: 50 }] };
const run = (defl, over) => verify(beam(defl, over), 'sle'), item = (R, id) => R.all.find((q) => q.id === id);

test('rigidezza costante: le quattro formule note', () => {
  const EI = 4e13, L = 5400, p = 23, k = (p * L ** 4) / EI, solid = { a2: null, s2: 0, Mf: Infinity }, law = { c: 1, a1: 1 / EI, s1: 0, pos: solid, neg: solid };
  for (const [ends, f, x, X] of [['aa', 5 / 384, 0.5, 0], ['ia', 0.00541612, 0.5785, -1 / 8], ['ii', 1 / 384, 0.5, -1 / 12], ['me', 1 / 8, 1, 0]]) {
    const b = solveBeam({ L, ends, p, law }); assert.ok(b.ok);
    near(b.max.v, f * k, 0.02, ends); near(b.max.x, x * L, 1, ends); if (X) near(b.X, X * p * L * L, 1e-4, ends); assert.equal(crackedLength(b), 0);
    if (ends !== 'me') assert.ok(Math.abs(b.pts.at(-1).v) < 1e-6 * k);
  }
  // momento nello sbalzo e taglio nullo in punta
  near(solveBeam({ L, ends: 'me', p, law }).pts[0].M, (-p * L * L) / 2); assert.ok(Math.abs(solveBeam({ L, ends: 'me', p, law }).pts.at(-1).M) < 1);
});

// ---------------------------------------------------------------- sezione rettangolare a mano

/** Rettangolo con due file di barre: rigidezza e curvatura da ritiro degli stati 1 e 2, area netta. d2 = barre compresse. */
function hand({ b, h, d, As, d2, As2, Ecm, phi, esh, Es = 210000 }) {
  const Ec = Ecm / (1 + phi), n = Es / Ec, bars = [[d, As], [d2, As2]];
  const state = (x, cracked) => {
    const w = bars.map(([y, A]) => [y, A, cracked && y > x ? n : n - 1]), hc = cracked ? x : h, A = b * hc + w.reduce((t, [, a, k]) => t + k * a, 0), S = (b * hc * hc) / 2 + w.reduce((t, [y, a, k]) => t + k * a * y, 0), xg = S / A;
    const I = (b * hc ** 3) / 12 + b * hc * (hc / 2 - xg) ** 2 + w.reduce((t, [y, a, k]) => t + k * a * (y - xg) ** 2, 0);
    return { xg, I, a: 1 / (Ec * I), s: (n * esh * bars.reduce((t, [y, a]) => t + a * (y - xg), 0)) / I };
  };
  // fessurata: l'asse neutro e' il baricentro della sezione reagente
  let lo = 1, hi = h; for (let i = 0; i < 100; i++) { const x = (lo + hi) / 2; if (state(x, true).xg > x) lo = x; else hi = x; }
  return { one: state(h, false), two: state(lo, true), n };
}
const area = (phi) => (Math.PI * phi * phi) / 4;
/** Freccia in mezzeria della trave appoggiata, per simmetria: somma di k(z) z / 2 su meta' trave, due volte. */
function simple(L, p, pr, H, Mf, c, sag, N = 40000) {
  let v = 0; const dz = L / 2 / N;
  for (let i = 0; i < N; i++) {
    const z = (i + 0.5) * dz, M = (p * z * (L - z)) / 2, Mr = (pr * z * (L - z)) / 2, beta = Math.min(1, Mf / M), zeta = Mr > Mf ? 1 - c * beta * beta : 0;
    v += (z / 2) * (zeta * (H.two.a * M + H.two.s * sag) + (1 - zeta) * (H.one.a * M + H.one.s * sag)) * dz;
  }
  return 2 * v;
}

test('trave appoggiata fessurata: subito e a lungo termine come il conto a mano', () => {
  const phi = 2.1, esh = 0.32e-3, d = 500 - 35 - 8 - 9, As = 4 * area(18), geo = { b: 300, h: 500, d, As, d2: 500 - d, As2: As };
  for (const [g1, g2, q] of [[6, 8, 8], [2, 1, 3], [12, 9, 17]]) {
    const R = run({ g1, g2, q }, { opts: { phiC: phi, eshC: esh } }), D = R.defl, Ecm = R.mat.concrete.Ecm, fctm = R.mat.concrete.fctm;
    const H0 = hand({ ...geo, Ecm, phi: 0, esh: 0 }), H1 = hand({ ...geo, Ecm, phi, esh }), Mf = (fctm * H0.one.I) / (500 - H0.one.xg), qp = g1 + g2 + 0.3 * q, rare = g1 + g2 + q;
    near(D.laws.long.pos.Mf, Mf); near(D.p.qp, qp); near(D.p.rare, rare);
    near(D.laws.long.pos.a2, H1.two.a); near(D.laws.long.a1, H1.one.a); near(D.laws.long.pos.s2, H1.two.s); near(D.laws.long.s1, H1.one.s, 0.05);
    near(D.now.max.v, simple(6000, qp, rare, H0, Mf, 1, 0), 0.02, 'subito'); near(D.f, simple(6000, qp, rare, H1, Mf, 0.5, 1), 0.02, 'lungo'); near(item(R, 'f250').value, D.f); near(item(R, 'f250').limit, 24);
    near(D.end.pts.find((p) => p.x === 3000).M, (qp * 36e6) / 8);
  }
});

test('peso proprio, combinazioni e freccia dopo i tramezzi', () => {
  const R = run({ self: true, g1: 6, g2: 8, q: 8, walls: true }), D = R.defl;
  near(D.p.self, 25 * 0.3 * 0.5); near(D.p.before, 9.75); near(D.p.qp, 20.15); near(D.p.rare, 25.75);
  // prima dei tramezzi la trave ha solo peso proprio e g1, e le sue fessure sono quelle di quel carico
  const Ecm = R.mat.concrete.Ecm, d = 448, H0 = hand({ b: 300, h: 500, d, As: 4 * area(18), d2: 52, As2: 4 * area(18), Ecm, phi: 0, esh: 0 }), Mf = (R.mat.concrete.fctm * H0.one.I) / (500 - H0.one.xg);
  near(D.first.max.v, simple(6000, 9.75, 9.75, H0, Mf, 1, 0), 0.02); near(D.fw, D.f - D.first.max.v, 0.01); near(item(R, 'f500').limit, 12); assert.equal(item(R, 'f500').ok, D.fw <= 12);
  assert.equal(run({ g1: 6 }).all.some((q) => q.id === 'f500'), false);
});

test('la fessura aperta dalla rara resta, anche se il carico che dura e’ piccolo', () => {
  const a = run({ g1: 8, q: 0 }).defl, b = run({ g1: 8, q: 12, psi: 0 }).defl;
  assert.equal(crackedLength(a.end), 0); assert.ok(crackedLength(b.end) > 3000); near(a.p.qp, b.p.qp); assert.ok(b.f > 1.3 * a.f);
});

test('incastri: la rotazione e’ nulla con le curvature vere e l’equilibrio torna', () => {
  for (const ends of ['ii', 'ia']) for (const load of [{ g1: 5 }, { g1: 6, g2: 8, q: 8 }, { g1: 12, g2: 9, q: 17 }]) {
    const D = run({ ends, ...load }, { bars: { layers: [{ pos: 'top', n: 5, phi: 18 }, { pos: 'bottom', n: 3, phi: 16 }] } }).defl;
    for (const B of [D.now, D.end]) {
      // integrali rifatti a passo fitto con la curvatura di ogni punto; held = fessurata dalla rara dallo stesso lato
      const L = 6000, N = 60000, h = L / N; let turn = 0, lever = 0, size = 0;
      for (let i = 0; i < N; i++) { const x = (i + 0.5) * h, M = momentAt(B.line, x), Mr = momentAt(D.rare.line, x), held = Mr * M > 0 && Math.abs(Mr) > (Mr > 0 ? D.laws.short.pos : D.laws.short.neg).Mf, k = curvatureAt(B.law, M, held).k; turn += k * h; lever += k * (L - x) * h; size += Math.abs(k) * h; }
      if (ends === 'ii') assert.ok(Math.abs(turn) < 2e-4 * size, `${ends} ${turn} ${size}`); assert.ok(Math.abs(lever) < 2e-4 * size * L, `${ends} ${lever}`);
      near(momentAt(B.line, L / 2), B.X * (ends === 'ii' ? 1 : 0.5) + (D.p.qp * L * L) / 8, 1e-6); if (ends === 'ia') assert.ok(Math.abs(momentAt(B.line, L)) < 1);
    }
    assert.ok(D.f > Math.abs(D.now.max.v));
  }
  // senza fessure ne' ritiro il momento e' quello delle tabelle
  const E = run({ ends: 'ii', g1: 2 }).defl; near(E.now.X, (-2 * 36e6) / 12, 1e-4);
});

test('sbalzo: limite con la sua lunghezza o con il doppio, momento tutto in alto', () => {
  const over = { shape: { type: 'rect', b: 1000, h: 200 }, cover: 30, bars: { layers: [{ pos: 'top', n: 7, phi: 14 }, { pos: 'bottom', n: 5, phi: 10 }] }, stirrups: { phi: 0 }, opts: { plate: true } };
  const R = run({ ends: 'me', self: true, g2: 2.5, q: 4, span: 1800 }, over), D = R.defl; near(D.p.self, 5); near(D.end.pts[0].M, (-8.7 * 1800 ** 2) / 2); near(item(R, 'f250').limit, 7.2); assert.equal(D.end.max.x, 1800);
  near(item(run({ ends: 'me', self: true, g2: 2.5, q: 4, span: 1800, twice: true }, over), 'f250').limit, 14.4); near(run({ ends: 'aa', g1: 5, twice: true }).defl.limit, 24);
  assert.ok(D.end.pts.every((p) => p.M <= 1 && p.v >= -1e-9));
});

test('trave 30x60 di 6 m con 20 kN/m: subito e a lungo termine', () => {
  // con n = Es/Ecm e fctm della Circolare
  const s = beam({ g2: 20 }, { shape: { type: 'rect', b: 300, h: 600 }, cover: 22, stirrups: { phi: 0 }, bars: { layers: [{ pos: 'bottom', n: 4, phi: 16 }] } }), D = verify(s, 'sle').defl;
  near(D.now.max.v, 5.7, 1); near(D.f, 11.6, 1);
});

test('acciaio oltre il limite in combinazione rara: la freccia elastica non basta e l’esito lo dice', () => {
  const R = run({ g1: 12, g2: 9, q: 17 }), q = item(R, 'fss'); near(q.limit, 360); assert.equal(q.ok, false); assert.equal(R.ok, false);
  // sezione fessurata con n = 15, a mano: M rara = 38 * 36 / 8 = 171 kNm
  const H = hand({ b: 300, h: 500, d: 448, As: 4 * area(18), d2: 52, As2: 4 * area(18), Ecm: 14000, phi: 0, esh: 0 }); near(H.n, 15); near(q.value, (15 * 171e6 * (448 - H.two.xg)) / H.two.I, 0.05);
});

test('dove mancano barre tese: senza fessure si calcola, con le fessure no', () => {
  const law = { c: 1, a1: 1e-13, s1: 0, pos: { a2: 3e-13, s2: 0, Mf: 3e7 }, neg: { a2: null, s2: 0, Mf: 3e7 } }, at = (p) => solveBeam({ L: 6000, ends: 'ii', p, law });
  assert.ok(at(8).ok); near(at(8).X, -24e6, 1e-3); assert.equal(at(25).ok, false);
});

test('dati: senza spunta non cambia nulla, file vecchi e incompleti si leggono, i pilastri non hanno freccia', () => {
  const s = beam({ g1: 6 }, SERVICE), off = structuredClone(s); off.member.defl = null;
  const A = verify(s, 'sle'), B = verify(off, 'sle'), rest = (R) => R.all.filter((q) => q.group !== 'defl').map((q) => [q.id, q.value, q.limit]);
  assert.deepEqual(rest(A), rest(B)); assert.equal(B.defl, undefined); assert.ok(A.all.some((q) => q.group === 'defl'));
  // la freccia sta solo nella parte SLE: nelle altre due non cambia nulla
  for (const p of ['slu', 'ele']) { const a = verify(s, p), b = verify(off, p); assert.equal(a.defl, undefined); assert.equal(a.ratio, b.ratio); assert.deepEqual(a.all.map((q) => [q.id, q.value, q.limit]), b.all.map((q) => [q.id, q.value, q.limit])); }
  const back = parseProject(serializeProject(newProject([s]))).sections[0]; assert.deepEqual(back.member.defl, s.member.defl); assert.equal(JSON.parse(serializeProject(newProject([s]))).version ?? 1, JSON.parse(serializeProject(newProject([off]))).version ?? 1);
  assert.equal(makeSection({}).member.defl, null); assert.deepEqual(makeSection({ member: { defl: { q: 5 } } }).member.defl, { ends: 'aa', span: null, self: true, g1: null, g2: null, q: 5, psi: 0.3, walls: false, twice: false });
  // caselle vuote: niente esito finche' non c'e' almeno un carico
  const wait = verify(beam({ g1: null, g2: null, q: null }, SERVICE), 'sle'); assert.equal(wait.defl.todo, 'load'); assert.equal(wait.all.some((q) => q.group === 'defl'), false);
  const col = makeSection({ kind: 'deviata', cover: 35, shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter' }, member: { type: 'pilastro', len: 3000, defl: { g1: 5 } } }); assert.equal(verify(col, 'sle').defl, undefined);
  assert.equal(ELEMENTS.some((t) => /Freccia/.test(t)), false); assert.ok(NOT_CHECKED.ele.includes('«SLE»'));
});

test('piano di My: stessa freccia della sezione girata', () => {
  const a = run({ g1: 6, g2: 8, q: 8 }).defl, s = beam({ g1: 6, g2: 8, q: 8 }, { axis: 'y', shape: { type: 'rect', b: 500, h: 300 }, bars: { mode: 'free', free: [] }, loads: [{ type: 'SLU', My: 100, Vx: 80 }] });
  const A = verify(beam({ g1: 6 }), 'sle'); s.bars.free = A.bars.map((q) => ({ x: q.y, y: q.x, phi: q.d })); const b = verify(s, 'sle').defl; assert.equal(b.axis, 'y'); near(b.f, a.f, 0.01); near(b.now.max.v, a.now.max.v, 0.01);
});

test('passaggi, tabella e disegni senza numeri mancanti', () => {
  for (const ends of ['aa', 'ia', 'ii', 'me']) for (const load of [{ g1: 6, g2: 8, q: 8, walls: true }, { g1: 0.2 }, { g1: null, g2: null, q: null }]) {
    const s = beam({ ends, self: true, ...load, span: ends === 'me' ? 2000 : null }, SERVICE), R = verify(s, 'sle'), D = R.defl;
    for (const C of [LIGHT, DARK]) for (const w of [320, 800]) assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(chartDefl({ w, h: 420, C, R, hover: [w / 2, 200] }).node)), ends);
    if (D.todo) { assert.equal(sagOf(R), null); continue; }
    for (const q of R.all.filter((c) => c.group === 'defl')) { const t = explain(q, s, R).join(' ') + valueText(q); assert.ok(t.length > 80 && !/NaN|undefined|∞|null/.test(t), t); }
    const rows = deflectionRows(D, 20); assert.equal(rows.length, 21); assert.ok(rows.every((q) => [q.x, q.M, q.k, q.zeta, q.v, q.now].every(Number.isFinite) && (q.M === 0 || Math.abs(q.M) > 1)));
    const sag = sagOf(R); near(sag.at((D.end.max.x * R.element.L) / D.L), sag.scale * D.f * (D.L === R.element.L ? 1 : R.element.L / D.L), 0.5);
    const o = { w: 900, h: 420, C: LIGHT, s, R, view: VIEW.trave, show: { dims: true, conc: true } }, bent = JSON.stringify(elementScene({ ...o, sag }).node); assert.ok(!/NaN|undefined/.test(bent)); assert.notEqual(bent, JSON.stringify(elementScene(o).node));
  }
  const s = EXAMPLES.find((t) => t.id === 'es-trave-freccia').make(), R = verify(s, 'sle'); assert.ok(R.ok && R.defl.end && item(R, 'f500').ok); assert.equal(R.element.spans.length, 3);
  // nell'esempio i momenti della tabella sono quelli degli stessi carichi, arrotondati
  const p = R.defl.p, M = (q, k) => (q * 36) / k, of = (n) => s.loads.find((l) => l.name === n).Mx; for (const [n, q] of [['Rara', p.rare], ['Q.p.', p.qp]]) { near(of(`${n}, campata`), M(q, 24), 1.5); near(of(`${n}, incastro`), -M(q, 12), 1.5); }
});

test('nella parte SLE la freccia si verifica anche da sola, e l’esito lo dice', () => {
  const s = beam({ g1: 6, g2: 8, q: 8 }), R = verify(s, 'sle');
  assert.deepEqual(R.todo, []); assert.ok(R.ok && onlySag(R) && !noLoads(R) && blankText(R) === ''); assert.ok(verdictText(R).startsWith('sola freccia, verificata')); assert.ok(R.warnings.some((t) => t.includes('sola freccia')));
  // con le sollecitazioni di esercizio l'avviso sparisce e la freccia non cambia; righe vuote = righe non scritte
  const A = verify(beam({ g1: 6, g2: 8, q: 8 }, SERVICE), 'sle'); assert.ok(!onlySag(A)); assert.deepEqual(A.warnings, []); assert.equal(A.defl.f, R.defl.f); assert.ok(verdictText(A).startsWith('verificata'));
  const zero = verify(beam({ g1: 6 }, { loads: [{ type: 'RARA' }, { type: 'QP' }] }), 'sle'); assert.ok(onlySag(zero));
  // senza lunghezza o senza carichi la richiesta resta in sospeso: servono i dati, non un esito
  const n = beam({ g1: 6 }), v = beam({ g1: null, g2: null, q: null }); n.member.len = null; assert.equal(deflectionTodo(n), 'len'); assert.equal(deflectionTodo(v), 'load'); assert.equal(deflectionTodo(s), null);
  for (const q of [n, v]) { const W = verify(q, 'sle'); assert.deepEqual(W.todo.map((t) => t.id), ['loads']); assert.equal(W.ok, false); }
  n.member.defl.span = 5800; assert.equal(deflectionTodo(n), null); near(verify(n, 'sle').defl.L, 5800); assert.equal(verify(n, 'sle').element, undefined);
  // che cosa e' stato verificato, scritto accanto all'esito
  assert.ok(notChecked(A).includes('tensioni, fessure e freccia')); assert.ok(notChecked(R).includes('la sola freccia')); s.member.defl = null; s.loads = SERVICE.loads.map((l) => ({ ...s.loads[0], ...l })); assert.ok(notChecked(verify(s, 'sle')).includes('Freccia e vibrazioni non sono verificate'));
});

test('la lunghezza scritta per la freccia non porta da sola nella parte Elementi', () => {
  const s = beam({ g1: 6 }, { loads: [{ type: 'SLU', Mx: 100 }] }); assert.equal(usesElement(s), false);
  s.loads[0].Vy = 50; assert.equal(usesElement(s), true); s.loads[0].Vy = 0; s.member.defl = null; assert.equal(usesElement(s), true); s.member.len = null; assert.equal(usesElement(s), false);
});
