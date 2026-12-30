// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Limiti normativi: non entrano nel calcolo della sezione. Quelli non rispettati si elencano a parte, con valore,
// limite e paragrafo; i valori attesi sono conti a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { analyze, resistances } from '../src/app/analysis.js';
import { designSection } from '../src/app/design.js';
import { explain, refText } from '../src/app/explain.js';
import { minimumCover } from '../src/engine/checks.js';

const near = (v, ref, tol = 1e-6) => assert.ok(Math.abs(v - ref) <= tol * Math.max(1, Math.abs(ref)), `${v} invece di ${ref}`);
const item = (R, id) => R.all.find((q) => q.id === id), bad = (R) => R.unmet.map((q) => q.id).sort();
const beam = (n, over = {}) => makeSection({ kind: 'retta', shape: { type: 'rect', b: 300, h: 500 }, cover: 35, bars: { layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n, phi: 16 }] }, stirrups: { phi: 8, s: 150 }, loads: [{ type: 'SLU', Mx: 120 }], ...over });

test('ferri troppo vicini: stesso calcolo, stesso esito, limite segnalato con il paragrafo', () => {
  const R = analyze(beam(7, { cover: 30 })), g = item(R, 'gap');
  near(g.value, (300 - 2 * 38 - 7 * 16) / 6); assert.equal(g.limit, 25); assert.equal(g.ok, false);
  assert.equal(R.ok, true); assert.deepEqual(R.failed, []); assert.ok(R.unmet.includes(g)); assert.match(refText(g.ref), /^NTC 2018, par\. 4\.1\.6\.1\.3; UNI EN 1992-1-1, 8\.2$/);
  // la resistenza e' quella di tutte e sette le barre, uguale con i controlli spenti
  const off = analyze(beam(7, { cover: 30, opts: { details: false } })), M = (Q) => resistances(Q, 0).xp.M;
  assert.equal(M(R), M(off)); assert.equal(R.ratio, off.ratio); assert.deepEqual(off.unmet, []); assert.ok(M(R) > 1.15 * M(analyze(beam(6, { cover: 30 }))));
  assert.equal(item(analyze(beam(6, { cover: 30 })), 'gap').ok, true); near(item(analyze(beam(6, { cover: 30 })), 'gap').value, 25.6);
});

test('l’esito dipende solo dal calcolo: sezione che non resiste, limiti rispettati e viceversa', () => {
  const weak = analyze(beam(3, { loads: [{ Mx: 300 }] })); assert.equal(weak.ok, false); assert.deepEqual(weak.failed.map((q) => q.id), ['flex']); assert.deepEqual(weak.unmet, []);
  const good = analyze(beam(4)); assert.equal(good.ok, true); assert.deepEqual(good.unmet, []);
  const many = analyze(beam(4, { stirrups: { phi: 0 } })); assert.equal(many.ok, true); assert.deepEqual(bad(many), ['ast']);
  for (const R of [weak, good, many]) assert.ok(!R.failed.some((q) => q.group === 'detail'));
  // senza sollecitazioni i limiti ci sono lo stesso
  assert.ok(bad(analyze(beam(7, { cover: 30, loads: [{ Mx: 0 }] }))).includes('gap'));
});

test('interferro: conta la coppia piu\' stretta con i suoi diametri', () => {
  // 2φ26 + 4φ12 in alto non impongono 26 mm fra le φ12 in basso
  const at = (x, y, phi) => ({ x, y, phi }), R = analyze(beam(4, { bars: { mode: 'free', free: [at(-100, 200, 26), at(100, 200, 26), at(-60, -200, 12), at(-22.5, -200, 12)] } })), g = item(R, 'gap');
  near(g.value, 25.5); assert.equal(g.limit, 25); assert.equal(g.ok, true);
  assert.equal(item(analyze(beam(4, { opts: { dg: 32 } })), 'gap').limit, 37);
});

test('copriferro: Tabella C4.1.IV, tolleranza, vita nominale, piastre, aderenza', () => {
  assert.deepEqual([25, 35, 20].map((f) => minimumCover(f, 'ordinarie')), [25, 20, 30]); assert.deepEqual([25, 35, 20].map((f) => minimumCover(f, 'ordinarie', true)), [20, 15, 25]);
  assert.deepEqual([30, 40].map((f) => minimumCover(f, 'aggressive', true)), [30, 25]); assert.deepEqual([35, 45].map((f) => minimumCover(f, 'molto aggressive', true)), [40, 35]); assert.equal(minimumCover(25, 'ordinarie', false, 100), 35);
  const lim = (opts) => item(analyze(beam(4, { opts })), 'cover').limit;
  assert.deepEqual([lim({}), lim({ life: 100 }), lim({ plate: true }), lim({ coverTol: 5 })], [35, 45, 30, 30]);
  const R = analyze(beam(4, { cover: 30 })); assert.equal(R.ok, true); assert.deepEqual(bad(R), ['cover']);
  // φ30 con 10 + 8 mm di ricoprimento: servono 30 + 10
  const B = analyze(beam(2, { cover: 20, bars: { layers: [{ pos: 'bottom', n: 2, phi: 30 }] } })), q = item(B, 'cover-b'); near(q.value, 28); assert.equal(q.limit, 40); assert.equal(q.ok, false);
  assert.equal(item(analyze(beam(2, { opts: { dg: 40 } })), 'cover-b').limit, 16 + 5 + 10);
});

test('pilastro con barre a strati o per coordinate: interasse massimo lungo il contorno', () => {
  const col = (bars, over = {}) => analyze(makeSection({ kind: 'presso', shape: { type: 'rect', b: 500, h: 500 }, cover: 35, member: { type: 'pilastro' }, bars, stirrups: { phi: 8, s: 150 }, loads: [{ N: 800, Mx: 100 }], ...over }));
  const four = { layers: [{ pos: 'top', n: 2, phi: 24 }, { pos: 'bottom', n: 2, phi: 24 }] }, R = col(four), q = item(R, 'int');
  near(q.value, 500 - 2 * (35 + 8 + 12)); assert.equal(q.limit, 300); assert.equal(q.ok, false); assert.equal(R.ok, true); assert.ok(bad(R).includes('int'));
  const six = { layers: [{ pos: 'top', n: 3, phi: 24 }, { pos: 'bottom', n: 3, phi: 24 }, { pos: 'side', n: 1, phi: 24 }] }; near(item(col(six), 'int').value, 195); assert.equal(item(col(six), 'int').ok, true);
  // le barre interne non contano: una fila in piu' al centro non accorcia l'interasse del bordo
  const f = [-195, 195].flatMap((x) => [-195, 195].map((y) => ({ x, y, phi: 24 }))); near(item(col({ mode: 'free', free: [...f, { x: 0, y: 0, phi: 24 }] }), 'int').value, 390);
  assert.equal(item(col(six, { member: { type: 'pilastro', cd: 'B', lp: 3000 } }), 'int').limit, 250);
  // disposizione sui quattro lati: stesso valore con la formula e seguendo il contorno
  const per = { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 24, phiB: 24, phiH: 24 } }, P = col(per); near(item(P, 'int').value, 195); near(item(col({ mode: 'free', free: P.bars.map((b) => ({ x: b.x, y: b.y, phi: b.d })) }), 'int').value, 195);
});

test('trave con momento attorno a y: armatura minima, massima e staffe guardano i lembi laterali', () => {
  const over = { kind: 'retta', axis: 'y', cover: 35, loads: [{ My: 10 }], bars: { layers: [{ pos: 'top', n: 2, phi: 8 }, { pos: 'bottom', n: 2, phi: 8 }] } };
  const R = analyze(beam(2, over)), q = item(R, 'as-min-x1'), k = (0.26 * R.mat.concrete.fctm) / 450;
  assert.match(q.label, /sinistro/); near(q.value, (2 * Math.PI * 16) / 100); near(q.limit, (k * 500 * (300 - 35 - 8 - 4)) / 100); assert.equal(q.ok, false); assert.equal(R.ok, true); assert.ok(!item(R, 'as-min-1'));
  near(item(R, 'ast-x').limit, 1.5 * 500); near(item(R, 's-max-x').limit, 0.8 * 253);
  assert.match(item(analyze(beam(2, { ...over, loads: [{ My: -10 }] })), 'as-min-x-1').label, /destro/);
  // deviata: si controllano le due direzioni, le staffe di traverso solo se portano taglio
  const D = (Vx) => analyze(beam(4, { kind: 'deviata', loads: [{ Mx: 80, My: 20, Vx }] })); assert.ok(item(D(0), 'as-min-1') && item(D(0), 'as-min-x1')); assert.ok(!item(D(0), 'ast-x')); assert.ok(item(D(20), 'ast-x'));
});

test('armatura massima del 4% per lembo, anche per quella compressa', () => {
  const R = analyze(makeSection({ kind: 'retta', shape: { type: 'rect', b: 300, h: 300 }, cover: 35, bars: { layers: [{ pos: 'top', n: 4, phi: 36 }, { pos: 'bottom', n: 2, phi: 20 }] }, loads: [{ Mx: 40 }] })), q = item(R, 'as-max');
  assert.match(q.label, /superiore/); near(q.value, (4 * Math.PI * 18 * 18) / 100); near(q.limit, 36); assert.equal(q.ok, false); assert.equal(R.ok, true);
});

test('acciaio B450A, solette sottili, piastre senza regola sulle staffe', () => {
  const steel = { name: 'B450A', fyk: 450, ftk: 473, euk: 0.025, k: 1.05 }, R = analyze(beam(4, { steel })), q = item(R, 'phi-a'); assert.deepEqual([q.value, q.limit, q.ok], [16, 10, false]); assert.equal(refText(q.ref), 'NTC 2018, par. 11.3.2.4');
  assert.ok(!item(analyze(beam(4)), 'phi-a'));
  const slab = (h, plate) => analyze(beam(4, { shape: { type: 'rect', b: 1000, h }, cover: 10, bars: { layers: [{ pos: 'bottom', n: 5, phi: 8 }] }, stirrups: { phi: 0 }, opts: { plate }, loads: [{ Mx: 1 }] }));
  assert.match(slab(45, true).warnings.join(), /0,80·f_\{cd\}/); assert.ok(!/0,80/.test(slab(200, true).warnings.join())); assert.ok(item(slab(200, false), 'ast')); assert.ok(!item(slab(200, true), 'ast'));
});

test('ogni limite ha un riferimento leggibile e una spiegazione', () => {
  for (const type of ['trave', 'pilastro']) for (const cd of ['statico', 'A', 'B']) for (const axis of ['x', 'y']) {
    const s = makeSection({ kind: 'deviata', axis, shape: { type: 'rect', b: 300, h: 500 }, member: { type, cd, lp: 3000 }, loads: [{ type: 'SLV', N: 300, Mx: -60, My: 20, Vy: 40, Vx: 10 }] }), R = analyze(s);
    for (const q of R.all.filter((x) => x.group === 'detail')) { assert.match(refText(q.ref), /^(NTC 2018, par\. \d|Circolare 7\/2019, C4)/, q.id); const t = explain(q, s, R); assert.ok(t.length, q.id); assert.ok(!/undefined|NaN|null/.test(t.join()), `${q.id}: ${t}`); }
  }
});

test('il progetto rispetta i limiti che dipendono dalle barre; se non si puo\', dice quale manca', async () => {
  const r = await designSection(beam(4, { loads: [{ Mx: 160, Vy: 120 }] }), { max: 4 }); assert.ok(r.solutions.length); for (const q of r.solutions) { assert.deepEqual(q.unmet, []); assert.deepEqual(q.R.unmet, []); }
  // il calcestruzzo sotto la classe minima e il copriferro non fanno scartare le proposte
  const low = await designSection(beam(4, { cover: 25, concrete: { cls: 'C16/20', fck: 16 }, member: { type: 'trave', cd: 'B', lp: 4500, Vg: 40 }, loads: [{ type: 'SLV', Mx: 90, Vy: 60 }] }), { max: 2 });
  const side = await designSection(beam(2, { axis: 'y', loads: [{ My: 60, Vx: 50 }] }), { max: 2 }); assert.ok(side.solutions.length); for (const q of side.solutions) assert.deepEqual(q.unmet, []);
  assert.ok(low.solutions.length); assert.deepEqual(low.solutions[0].R.unmet.map((q) => q.id).sort(), ['cls-min', 'cover']);
});
