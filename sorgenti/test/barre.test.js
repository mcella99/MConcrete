// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Barre sui quattro lati con sopra e sotto diversi, bracci interni delle staffe (staffa chiusa o ganci), elemento a piastra.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection, todo } from '../src/app/model.js';
import { analyze } from '../src/app/analysis.js';
import { verify } from '../src/app/scope.js';
import { emptySection, newProject, parseProject, serializeProject } from '../src/app/project.js';
import { pairUp, sidesText, innerText, toFreeBars } from '../src/app/rebar.js';
import { tieMass } from '../src/app/analysis.js';

const near = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${m} ${a} invece di ${b}`);
const A = (d) => (Math.PI * d * d) / 4;
/** Il caso chiesto: 40×50, 4φ24 sopra e 5φ20 sotto, copriferro 4 cm, staffe φ8. */
const mixed = (o = {}) => makeSection({ kind: 'retta', cover: 40, shape: { type: 'rect', b: 400, h: 500 }, bars: { mode: 'perimeter', perimeter: { nb: 4, nh: 2, phiC: 24, phiB: 24, phiH: null, low: { n: 5, phiC: 20, phiB: 20 } } }, stirrups: { phi: 8, s: 150 }, loads: [{ type: 'SLU', Mx: 150 }], ...o });

test('4φ24 sopra e 5φ20 sotto: ogni barra al suo posto, contro le quote a mano', () => {
  const R = analyze(mixed()), top = R.bars.filter((b) => b.y > 0).sort((a, b) => a.x - b.x), low = R.bars.filter((b) => b.y < 0).sort((a, b) => a.x - b.x);
  // spigoli: 200 − 40 − 8 − 12 = 140 e 250 − 48 − 12 = 190 sopra; 200 − 48 − 10 = 142 e 250 − 48 − 10 = 192 sotto
  assert.deepEqual(top.map((b) => [Math.round(b.x * 100) / 100, b.y, b.d]), [[-140, 190, 24], [-46.67, 190, 24], [46.67, 190, 24], [140, 190, 24]]);
  assert.deepEqual(low.map((b) => [b.x, b.y, b.d]), [-142, -71, 0, 71, 142].map((x) => [x, -192, 20]));
  near(R.reb.As, 4 * A(24) + 5 * A(20)); assert.equal(sidesText(R.section || mixed()), 'sopra 4φ24, sotto 5φ20');
});

test('momento resistente con sopra e sotto diversi: conto a mano, strati e coordinate danno lo stesso numero', () => {
  // equilibrio a mano: legame parabola-rettangolo (0,8095 e 0,4160), acciaio elastico-plastico, area delle barre tolta dal calcestruzzo
  const byHand = (As, d, A2, d2) => {
    const fcd = (0.85 * 25) / 1.5, fyd = 450 / 1.15, at = (x) => { const e2 = 0.0035 * (x - d2) / x, s2 = Math.max(-fyd, Math.min(fyd, 2e5 * e2)), c2 = e2 <= 0 ? 0 : e2 >= 0.002 ? fcd : fcd * (1 - (1 - e2 / 0.002) ** 2), st = Math.min(fyd, 2e5 * 0.0035 * (d - x) / x); return { C: (17 / 21) * 400 * x * fcd, F2: A2 * (s2 - c2), T: As * st }; };
    let a = 10, b = d; for (let i = 0; i < 200; i++) { const x = (a + b) / 2, q = at(x); if (q.C + q.F2 > q.T) b = x; else a = x; }
    const x = (a + b) / 2, q = at(x); return (q.C * (d - (99 / 238) * x) + q.F2 * (d - d2)) / 1e6;
  };
  const M = (s, Mx) => { s.loads[0].Mx = Mx; const L = analyze(s).loads[0]; return Math.abs(Mx) / L.flex.ratio; }, up = byHand(5 * A(20), 442, 4 * A(24), 60), dn = byHand(4 * A(24), 440, 5 * A(20), 58);
  near(M(mixed(), 150), up, 1e-4, 'M positivo'); near(M(mixed(), -150), dn, 1e-4, 'M negativo');
  const lay = () => mixed({ bars: { mode: 'layers', layers: [{ pos: 'top', n: 4, phi: 24 }, { pos: 'bottom', n: 5, phi: 20 }] } }), free = () => { const s = mixed(); s.bars.free = toFreeBars(s, analyze(s).contours); s.bars.mode = 'free'; return s; };
  for (const v of [150, -150]) { near(M(lay(), v), M(mixed(), v), 1e-9, 'strati'); near(M(free(), v), M(mixed(), v), 1e-3, 'coordinate'); }
});

test('sopra e sotto uguali scritti a mano danno gli stessi risultati della spunta', () => {
  const s = (low) => makeSection({ kind: 'deviata', cover: 35, shape: { type: 'rect', b: 400, h: 600 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 20, phiB: 16, phiH: 18, low } }, stirrups: { phi: 8, s: 150, tiesB: 1, tiesH: 2 }, member: { type: 'pilastro', len: 3200, L0x: 3000, L0y: 3000 }, loads: [{ type: 'SLU', N: 900, Mx: 150, My: 60, Vy: 80, Vx: 30 }] });
  const a = verify(s(null), 'ele'), b = verify(s({ n: 3, phiC: 20, phiB: 16 }), 'ele'); near(a.ratio, b.ratio, 1e-12); assert.equal(a.bars.length, b.bars.length);
  assert.deepEqual(a.checks.map((q) => [q.id, q.value, q.limit]), b.checks.map((q) => [q.id, q.value, q.limit]));
});

test('spigoli, interne e fianchi: interasse massimo e dati ancora da scrivere', () => {
  const s = mixed({ member: { type: 'pilastro' }, kind: 'presso' }); s.bars.perimeter.nh = 3; s.bars.perimeter.phiH = 16;
  const R = analyze(s), int = R.checks.find((q) => q.id === 'int'); near(int.value, (190 + 192) / 2, 1e-9, 'fianchi'); assert.equal(sidesText(s), 'sopra 4φ24, sotto 5φ20, fianchi 1φ16 per lato');
  s.bars.perimeter.low.phiB = 16; assert.equal(sidesText(s), 'sopra 4φ24, sotto 2φ20 + 3φ16, fianchi 1φ16 per lato');
  const p = s.bars.perimeter; p.low = { n: 5, phiC: null, phiB: 20 }; assert.equal(todo(s)[0].text, 'Armature: scrivi il diametro degli spigoli sotto.'); assert.equal(analyze(s).bars.length, 0);
  p.low = { n: 2, phiC: 20, phiB: null }; assert.deepEqual(todo(s), []); assert.equal(analyze(s).bars.length, 4 + 2 + 2);
  p.low = { n: 3, phiC: 20, phiB: null }; assert.equal(todo(s)[0].text, 'Armature: scrivi il diametro delle barre interne sotto.');
});

test('progetti: quelli di prima si aprono uguali, quelli con sotto diverso non si aprono male nelle versioni vecchie', () => {
  const plain = makeSection({ shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter' } }), old = JSON.parse(serializeProject(newProject([plain]))); assert.equal(old.format, 1);
  delete old.sections[0].bars.perimeter.low; delete old.sections[0].stirrups.inner;
  const back = parseProject(JSON.stringify(old)).sections[0]; assert.equal(back.bars.perimeter.low, null); assert.equal(back.stirrups.inner, null); near(analyze(back).ratio, analyze(plain).ratio, 1e-12);
  const text = serializeProject(newProject([plain, mixed({ stirrups: { phi: 8, s: 150, inner: 'ganci' } })])); assert.equal(JSON.parse(text).format, 2);
  const q = parseProject(text).sections[1]; assert.deepEqual(q.bars.perimeter.low, { n: 5, phiC: 20, phiB: 20 }); assert.equal(q.stirrups.inner, 'ganci');
  assert.equal(emptySection().bars.perimeter.low, null); assert.throws(() => parseProject(text.replace('"format": 2', '"format": 4')), /più recente/);
});

const beam = (legsY, inner, o = {}) => makeSection({ kind: 'retta', cover: 30, shape: { type: 'rect', b: 800, h: 300 }, bars: { layers: [{ pos: 'top', n: 6, phi: 16 }, { pos: 'bottom', n: 6, phi: 16 }] }, member: { type: 'trave', len: 5000 }, stirrups: { phi: 8, s: 150, legsY, inner }, loads: [{ type: 'SLU', Mx: 70, Vy: 400 }], ...o });

test('doppia staffa o ganci: cambia la forma, non il numero di bracci ne\' la resistenza', () => {
  assert.deepEqual([2, 3, 4, 5, 6].map((k) => pairUp(k)), [{ pairs: [[0, 1]], hook: null }, { pairs: [[0, 2]], hook: 1 }, { pairs: [[0, 1], [2, 3]], hook: null }, { pairs: [[0, 1], [3, 4]], hook: 2 }, { pairs: [[0, 1], [4, 5], [2, 3]], hook: null }]);
  for (const [n, a, b] of [[2, '', ''], [3, '1 gancio', '1 gancio'], [4, '1 staffa interna', '2 ganci'], [5, '1 staffa interna e 1 gancio', '3 ganci'], [6, '2 staffe interne', '4 ganci']]) {
    const S = verify(beam(n, 'staffa'), 'ele'), G = verify(beam(n, 'ganci'), 'ele'), D = verify(beam(n, null), 'ele');
    assert.deepEqual([innerText(S.reb), innerText(G.reb), innerText(D.reb)], [a, b, a], `${n} bracci`); assert.equal(S.reb.legsY, n); assert.equal(G.reb.legsY, n);
    const v = (R) => R.element.runs[0].use.y.h.VRd; near(v(S), v(G), 1e-12);
    // nessun tratto esce dalla staffa esterna, in asse a 30 + 4 mm dai lembi
    for (const R of [S, G]) for (const p of R.reb.paths) for (const [x, y] of p.pts) assert.ok(Math.abs(x) <= 366.001 && Math.abs(y) <= 116.001, `${n}: ${x}, ${y}`);
  }
});

test('un gancio gira attorno alle sue barre; il suo peso contro il conto a mano', () => {
  const R = verify(beam(4, 'ganci'), 'ele'), g = R.reb.paths.filter((p) => p.hook), low = R.bars.filter((b) => b.g === 'bottom').map((b) => b.x); assert.equal(g.length, 2);
  // braccio di fianco alla barra: (16 + 8)/2 = 12 mm; seconda delle tre campate interne: x = ±70,8
  const xs = g.map((p) => p.pts[p.pts.length >> 1][0]).sort((a, b) => a - b); near(xs[1], low.sort((a, b) => a - b)[3] + 12, 1e-6); near(xs[0], -xs[1], 1e-6);
  // sviluppo: braccio 300 − 2·(38 + 8) = 208, due uncini di 135° sul raggio 12 e due code di 50 mm
  const L = 208 + 2 * 0.75 * Math.PI * 12 + 2 * 50, outer = 2 * (732 + 232) - 8 * 20 + 2 * Math.PI * 20 + 2 * 80; near(tieMass(R.runs[0]), ((2 * L + outer) * A(8) * 7850) / 1e9, 0.005);
});

test('legature sui quattro lati con sopra e sotto diversi: prendono barre vere e i bracci si contano', () => {
  const s = mixed({ stirrups: { phi: 8, s: 150, tiesB: 2 } }), R = analyze(s); assert.equal(R.reb.legsY, 4); assert.equal(R.reb.hooks, 2);
  assert.deepEqual(R.reb.tieX.map((t) => [Math.round(t.lo), Math.round(t.hi)]), [[-71, -47], [71, 47]]);
  s.stirrups.inner = 'staffa'; const Q = analyze(s); assert.equal(Q.reb.inside, 1); const p = Q.reb.paths.find((q) => q.inner), x = Math.max(...p.pts.map((v) => v[0])); near(x, 71 + 14, 1e-6);
  s.stirrups.tiesB = 9; assert.equal(analyze(s).reb.legsY, 5); s.bars.perimeter.low.n = 2; assert.equal(analyze(s).reb.legsY, 4);
});

test('per coordinate i bracci oltre il secondo si contano come nella rettangolare', () => {
  const V = (shape, n) => verify(beam(n, null, { shape, bars: { mode: shape.type === 'rect' ? 'layers' : 'contour', layers: [{ pos: 'top', n: 6, phi: 16 }, { pos: 'bottom', n: 6, phi: 16 }], contour: { phi: 16, step: 150 } } }), 'ele'), box = { type: 'poly', contours: [[[0, 0], [800, 0], [800, 300], [0, 300]]] };
  for (const n of [2, 4, 5]) { const R = V(box, n), Q = V({ type: 'rect', b: 800, h: 300 }, n); assert.equal(R.reb.legsY, n); near(R.element.runs[0].use.y.h.VRd, Q.element.runs[0].use.y.h.VRd, 1e-6); assert.equal(R.reb.inside * 2 + R.reb.hooks, n - 2); }
});

test('meta\' dell\'armatura a taglio fatta di staffe: indicazione solo quando i ganci sono piu\' dei bracci chiusi', () => {
  const of = (n, k) => verify(beam(n, k), 'ele').checks.find((q) => q.id === 'half'); assert.equal(of(4, 'ganci'), undefined); assert.equal(of(6, 'staffa'), undefined);
  const q = of(6, 'ganci'), R = verify(beam(6, 'ganci'), 'ele'); assert.ok(q && q.advisory); assert.ok(R.unmet.every((u) => u.id !== 'half'));
  // d = 300 − 30 − 8 − 8 = 254; V = 400 kN, cot θ = 2,5: Asw/s = V/(0,9·d·fyd·cot θ); bielle a cot 2,5 con b = 800 bastano
  const need = 400e3 / (0.9 * 254 * (450 / 1.15) * 2.5), cap = (0.9 * 254 * 800 * 0.5 * ((0.85 * 25) / 1.5) * 2.5) / (1 + 6.25); assert.ok(cap > 400e3); near(q.value, ((2 * A(8)) / 150 / need) * 100, 1e-6);
});

test('sbalzo a soletta: con «Elemento a piastra» basta il calcestruzzo, ma il taglio si verifica lo stesso', () => {
  const slab = (V, plate, type = 'trave') => verify(makeSection({ kind: 'retta', cover: 30, shape: { type: 'rect', b: 1000, h: 200 }, bars: { layers: [{ pos: 'top', n: 7, phi: 14 }, { pos: 'bottom', n: 5, phi: 10 }] }, stirrups: { phi: null, s: null }, member: { type, len: 1500 }, opts: { plate }, loads: [{ type: 'SLU', Mx: -35, Vy: V }] }), 'ele');
  const ast = (R) => R.unmet.some((q) => q.id.startsWith('ast'));
  assert.ok(slab(60, false).ok && ast(slab(60, false))); assert.ok(slab(60, true).ok && !ast(slab(60, true))); assert.equal(slab(160, true).ok, false);
});
