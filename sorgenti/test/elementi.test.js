// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Parte Elementi: taglio e staffe tratto per tratto. I valori attesi vengono dalle formule delle NTC 2018 scritte qui di
// nuovo, par. 4.1.2.3.5.1 e 4.1.2.3.5.2, senza usare le funzioni del programma. Forze in N, lunghezze in mm.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { verify } from '../src/app/scope.js';
import { newRuns, runsOf, spans, onRun, runChoices } from '../src/app/runs.js';
import { newProject, serializeProject, parseProject, EXAMPLES } from '../src/app/project.js';
import { noShear, lackTies, explain } from '../src/app/explain.js';
import { suggestTies } from '../src/app/ties.js';
import { splitTable, loadsFromTable } from '../src/app/loadtable.js';
import { elementScene, elementSide, runColor, VIEW } from '../src/ui/beam.js';
import { LIGHT, DARK } from '../src/ui/palette.js';
import { CASES } from './casi.js';

const near = (v, ref, pct = 0.05, what = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-9, `${what} ${v} invece di ${ref}`);
const FYD = 450 / 1.15, area = (phi) => (Math.PI * phi * phi) / 4, fcd = (fck) => (0.85 * fck) / 1.5;

/** Traliccio a inclinazione variabile, a mano: bielle e staffe con lo stesso cot fra 1 e 2,5. */
function truss({ b, d, fck, asw, sigma = 0 }) {
  const f = fcd(fck), ac = sigma <= 0 ? 1 : sigma < 0.25 * f ? 1 + sigma / f : sigma <= 0.5 * f ? 1.25 : 2.5 * (1 - sigma / f);
  const cot = Math.min(2.5, Math.max(1, Math.sqrt((b * ac * 0.5 * f) / (asw * FYD) - 1)));
  const steel = 0.9 * d * asw * FYD * cot, conc = (0.9 * d * b * ac * 0.5 * f * cot) / (1 + cot * cot);
  return { cot, steel, conc, V: Math.min(steel, conc) };
}
/** Resistenza del solo calcestruzzo [4.1.23], a mano; As = barre tese [mm2]. */
function plain({ b, d, fck, As, sigma = 0 }) {
  const k = Math.min(2, 1 + Math.sqrt(200 / d)), rho = Math.min(0.02, As / (b * d)), s = 0.15 * Math.min(sigma, 0.2 * fcd(fck));
  return Math.max((0.18 * k * Math.cbrt(100 * rho * fck)) / 1.5 + s, 0.035 * k ** 1.5 * Math.sqrt(fck) + s) * b * d;
}
const ends = (s, a, b = null) => { const r = newRuns(s.stirrups); s.stirrups.runs = { same: !b, a: { ...r.a, ...a }, b: { ...r.b, ...(b || {}) } }; return s; };
const beam = (over = {}) => makeSection({ kind: 'retta', cover: 35, member: { type: 'trave', len: 6000 }, stirrups: { phi: 8, s: 250 }, bars: { layers: [{ pos: 'top', n: 4, phi: 18 }, { pos: 'bottom', n: 4, phi: 18 }] }, loads: [{ name: 'Appoggi', type: 'SLU', Mx: -145, Vy: 210, at: 'e' }, { name: 'Campata', type: 'SLU', Mx: 120, Vy: 70, at: 'c' }], ...over });
const column = () => ends(makeSection({ kind: 'deviata', cover: 35, shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, member: { type: 'pilastro', len: 3200, L0x: 3200, L0y: 3200 }, stirrups: { phi: 8, s: 200, tiesB: 1, tiesH: 1 }, loads: [{ name: 'SLU 1', type: 'SLU', N: 900, Mx: 80, My: 40, Vy: 90, Vx: 40 }] }), { len: 600, s: 100 });
const runOf = (R, key) => R.element.runs.find((r) => r.key === key), item = (R, id) => R.all.find((q) => q.id === id);

test('trave a tratti: resistenza a taglio di ogni tratto come il conto a mano', () => {
  const R = verify(ends(beam(), { len: 1200, s: 200 }), 'ele'), d = 500 - 35 - 8 - 9;
  for (const [key, s, V] of [['e', 200, 210e3], ['c', 250, 70e3]]) {
    const h = runOf(R, key).use.y.h, t = truss({ b: 300, d, fck: 25, asw: (2 * area(8)) / s });
    near(h.d, d); near(h.cot, t.cot); near(h.VRsd, t.steel); near(h.VRcd, t.conc); near(h.VRd, t.V); near(runOf(R, key).ratio, V / t.V);
  }
  near(runOf(R, 'e').use.y.h.VRd, 198.3e3, 0.1); near(runOf(R, 'c').use.y.h.VRd, 158.6e3, 0.1);
  // agli estremi 210 kN non passano: la sezione da sola e' verificata, l'elemento no
  assert.equal(R.ok, false); assert.equal(R.governing.id, 'Vy~e'); assert.equal(verify(ends(beam(), { len: 1200, s: 200 })).ok, true);
});

test('pilastro: effetto della compressione, bracci in piu’ e cot θ minore di 2,5', () => {
  const R = verify(column(), 'ele'), d = 400 - 35 - 8 - 9, sigma = 900e3 / 160e3;
  assert.ok(sigma > 0.25 * fcd(25) && sigma <= 0.5 * fcd(25));
  for (const [key, s] of [['e', 100], ['c', 200]]) {
    const t = truss({ b: 400, d, fck: 25, asw: (3 * area(8)) / s, sigma });
    for (const dir of ['y', 'x']) { const h = runOf(R, key).use[dir].h; near(h.cot, t.cot); near(h.VRd, t.V, 0.05, key + dir); near(h.VRcd, t.conc); }
  }
  assert.ok(runOf(R, 'e').use.y.h.cot < 2.5 && runOf(R, 'c').use.y.h.cot === 2.5); assert.ok(R.ok);
  near(runOf(R, 'c').ratio, 90e3 / runOf(R, 'c').use.y.h.VRd);
});

test('passo massimo: con quel passo il taglio e’ esattamente pari alla resistenza', () => {
  const full = ends(beam(), { len: 1200, s: 200 }); full.loads[1].Vy = 130; const tall = column(); tall.loads[0].Vy = 190;
  for (const [s, key] of [[full, 'e'], [full, 'c'], [tall, 'c'], [tall, 'e']]) {
    const r = runOf(verify(s, 'ele'), key), q = structuredClone(s);
    if (key === 'c') q.stirrups.s = r.sV; else q.stirrups.runs.a.s = r.sV;
    near(runOf(verify(q, 'ele'), key).ratio, 1, 0.01, key);
  }
  // a mano, con cot = 2,5: s = Asw·0,9·d·fyd·2,5/V
  const r = runOf(verify(ends(beam(), { len: 1200, s: 200 }), 'ele'), 'e');
  near(r.sV, (2 * area(8) * 0.9 * 448 * FYD * 2.5) / 210e3); assert.equal(r.best, 150);
});

test('bielle insufficienti: nessun passo basta e non se ne propone uno', () => {
  const s = ends(beam(), { len: 1200, s: 100 }); s.loads[0].Vy = 480; // oltre il massimo a cot = 1: 0,9·448·300·0,5·14,17/2 = 428 kN
  const r = runOf(verify(s, 'ele'), 'e');
  assert.ok(0.9 * 448 * 300 * 0.5 * fcd(25) * 0.5 < 480e3); assert.equal(r.sV, 0); assert.equal(r.best, null); assert.equal(r.ok, false);
});

test('limiti normativi della trave, tratto per tratto', () => {
  const R = verify(ends(beam(), { len: 1200, s: 200 }), 'ele'), d = 448;
  // Ast >= 1,5·b mm2/m, almeno tre staffe al metro, passo <= 0,8·d, barre compresse <= 15 φ
  for (const [key, s] of [['e', 200], ['c', 250]]) {
    near(item(R, `ast~${key}`).value, (2 * area(8) * 1000) / s); near(item(R, `ast~${key}`).limit, 450);
    near(item(R, `s-max~${key}`).limit, Math.min(1000 / 3, 0.8 * d)); near(item(R, `s-comp~${key}`).limit, 15 * 18);
    near(runOf(R, key).sN, Math.min(1000 / 3, 0.8 * d, 270, (2 * area(8) * 1000) / 450));
  }
  assert.deepEqual(R.unmet.map((q) => q.id), ['ast~c']); assert.deepEqual(runOf(R, 'c').unmet.map((q) => q.id), ['ast~c']);
  // armatura inferiore all'appoggio: V·cot/(2·fyd), indicativa, in cm2
  const e = item(R, 'as-end'); near(e.limit, (210e3 * 2.5) / (2 * FYD) / 100); assert.equal(e.advisory, true);
  // un limite superato non cambia la resistenza
  assert.equal(runOf(R, 'c').ok, true);
});

test('limiti normativi del pilastro e della sola sezione', () => {
  const R = verify(column(), 'ele'); assert.deepEqual(R.unmet, []);
  for (const key of ['e', 'c']) { near(runOf(R, key).sN, Math.min(12 * 18, 250)); assert.equal(runOf(R, key).best, 200); }
  const s = column(); s.stirrups.s = 250; assert.deepEqual(verify(s, 'ele').unmet.map((q) => q.id), ['s-max~c']);
  s.member.type = 'generica'; const G = verify(s, 'ele'); assert.deepEqual(G.unmet, []); assert.equal(runOf(G, 'c').sN, Infinity);
});

test('passo 1: in ogni tratto il taglio si confronta prima con il solo calcestruzzo', () => {
  const R = verify(ends(beam(), { len: 1200, s: 200 }), 'ele'), V = plain({ b: 300, d: 448, fck: 25, As: 4 * area(18) });
  for (const [key, Ed, needs] of [['e', 210e3, true], ['c', 70e3, false]]) { const r = runOf(R, key); near(r.bare.y.VRd, V); near(r.bare.y.V, Ed); near(r.bare.y.ratio, Ed / V); assert.equal(r.needs, needs); assert.equal(r.missing, false); }
  assert.ok(70e3 < V && V < 210e3); assert.equal(runOf(R, 'c').sV, Infinity); assert.ok(Number.isFinite(runOf(R, 'e').sV)); assert.deepEqual(lackTies(R), []);
  // pilastro: la compressione aiuta, e nelle due direzioni conta la barra tesa di ognuna
  const C = verify(column(), 'ele'), P = plain({ b: 400, d: 348, fck: 25, As: runOf(C, 'c').bare.y.h.G.Asl, sigma: 900e3 / 160e3 }); near(runOf(C, 'c').bare.y.VRd, P);
  // le spiegazioni seguono lo stesso ordine
  const L = explain(R.all.find((q) => q.id === 'Vy~e'), ends(beam(), { len: 1200, s: 200 }), R).join(' | '); assert.ok(L.indexOf('Passo 1') < L.indexOf('servono le staffe') && L.indexOf('servono le staffe') < L.indexOf('Passo 2'), L);
});

test('staffe non scritte: si verifica il solo calcestruzzo e si dice dove servono', () => {
  const s = beam({ stirrups: { phi: null, s: null, sc: null } }), R = verify(s, 'ele'), r = runOf(R, 'u'); assert.deepEqual(R.todo, []);
  assert.equal(R.ok, false); assert.equal(r.missing, true); assert.deepEqual(lackTies(R).map((q) => q.key), ['u']); near(r.ratio, 210e3 / plain({ b: 300, d: 456, fck: 25, As: 4 * area(18) }));
  assert.ok(R.failed.every((q) => q.h && q.h.plain && q.h.needs)); assert.equal(s.stirrups.phi, null); assert.equal(verify(s).ok, true);
  // taglio piccolo: la resistenza torna senza staffe, restano le minime fra i limiti normativi
  for (const l of s.loads) l.Vy = 40; const Q = verify(s, 'ele'); assert.equal(Q.ok, true); assert.deepEqual(lackTies(Q), []); assert.deepEqual(runOf(Q, 'u').unmet.map((q) => q.id), ['ast']);
  // solette: la norma permette di farne a meno
  s.opts.plate = true; assert.deepEqual(runOf(verify(s, 'ele'), 'u').unmet, []);
});

test('staffe rade: non tolgono la resistenza che il calcestruzzo ha da solo', () => {
  const s = beam({ stirrups: { phi: 6, s: 600 } }); for (const l of s.loads) l.Vy = 60;
  const h = runOf(verify(s, 'ele'), 'u').use.y.h, V = plain({ b: 300, d: 500 - 35 - 6 - 9, fck: 25, As: 4 * area(18) }), t = truss({ b: 300, d: 450, fck: 25, asw: (2 * area(6)) / 600 });
  assert.ok(t.steel < 60e3 && 60e3 < V); near(h.VRsd, t.steel); near(h.VRd, V); assert.equal(h.weak, true); assert.equal(verify(s, 'ele').ok, true);
  // appena il taglio supera il calcestruzzo quelle staffe non bastano piu'
  for (const l of s.loads) l.Vy = 80; assert.equal(verify(s, 'ele').ok, false);
});

test('«Inserisci le staffe»: diametro piu’ piccolo e passo piu’ largo che tornano, limiti compresi', () => {
  const put = (s, q) => { for (const [k, v] of Object.entries(q.s)) Object.assign(k === 'u' || k === 'c' ? s.stirrups : s.stirrups.runs[k === 'b' ? 'b' : 'a'], { phi: q.phi, s: v }); return s; };
  const s = beam({ stirrups: { phi: null, s: null } }), q = suggestTies(s, ['u']); assert.deepEqual(q, { phi: 8, s: { u: 150 } }); assert.equal(s.stirrups.phi, null);
  const R = verify(put(structuredClone(s), q), 'ele'); assert.ok(R.ok); assert.deepEqual(R.unmet, []);
  const wide = put(structuredClone(s), { phi: 8, s: { u: 200 } }); assert.equal(verify(wide, 'ele').ok, false);
  // taglio alto: phi 8 vorrebbe un passo sotto 10 cm, quindi si passa a phi 10
  for (const l of s.loads) l.Vy = 380; const p = suggestTies(s, ['u']); assert.deepEqual(p, { phi: 10, s: { u: 100 } }); assert.ok(verify(put(structuredClone(s), p), 'ele').ok); assert.equal(verify(put(structuredClone(s), { phi: 8, s: { u: 100 } }), 'ele').ok, false);
  // vicino al limite delle bielle nessuno arriva a 10 cm: vince il passo piu' largo
  for (const l of s.loads) l.Vy = 420; const w = suggestTies(s, ['u']); assert.deepEqual(w, { phi: 12, s: { u: 75 } }); assert.ok(verify(put(structuredClone(s), w), 'ele').ok);
  // solo il tratto che manca, senza toccare gli altri
  const t = ends(beam({ stirrups: { phi: 0, s: 200 } }), { len: 1200, phi: 8, s: 150 }); t.loads[1].Vy = 130; assert.deepEqual(lackTies(verify(t, 'ele')).map((r) => r.key), ['c']); assert.deepEqual(Object.keys(suggestTies(t, ['c']).s), ['c']);
  // bielle insufficienti: nessuna staffa si propone
  for (const l of s.loads) l.Vy = 480; assert.equal(suggestTies(s, ['u']), null); assert.equal(runOf(verify(s, 'ele'), 'u').stuck, true);
});

test('barre longitudinali senza staffe: fessure a 45 gradi, all’appoggio uno sforzo pari al taglio', () => {
  const s = beam({ stirrups: { phi: 0 } }); for (const l of s.loads) l.Vy = 60;
  near(item(verify(s, 'ele'), 'as-end').limit, 60e3 / FYD / 100);
  for (const l of s.loads) l.mid = true; const f = verify(s, 'ele').loads[1].flex; near(Math.abs(f.act.Mx), 120e6 + 60e3 * 0.9 * 456);
  // dove le staffe servono ma mancano l'indicazione non si da'
  for (const l of s.loads) l.Vy = 210; assert.equal(item(verify(s, 'ele'), 'as-end'), undefined);
});

test('disegni: il tratto senza staffe dice che servono, il prospetto ha la linea del solo calcestruzzo', () => {
  const C = LIGHT, draw = (s) => { const R = verify(s, 'ele'); return [JSON.stringify(elementScene({ w: 900, h: 420, C, s, R, view: VIEW.trave, show: { dims: true, conc: true } }).node), JSON.stringify(elementSide({ w: 900, h: 420, C, R, dir: 'y' }).node)]; };
  const [a, b] = draw(beam({ stirrups: { phi: null } })), [c, d] = draw(beam());
  assert.ok(a.includes('servono le staffe') && !b.includes('6 4')); assert.ok(!c.includes('servono le staffe') && d.includes('6 4') && d.includes('solo cls'));
});

test('senza staffe vale la resistenza del solo calcestruzzo [4.1.23]', () => {
  const s = beam({ stirrups: { phi: 0 } }), R = verify(s, 'ele'), r = runOf(R, 'u'), d = 500 - 35 - 9;
  const k = 1 + Math.sqrt(200 / d), rho = (4 * area(18)) / (300 * d), V = Math.max(((0.18 * k * Math.cbrt(100 * rho * 25)) / 1.5) * 300 * d, 0.035 * k ** 1.5 * 5 * 300 * d);
  near(r.use.y.h.VRd, V); assert.equal(r.ok, false); assert.equal(r.n, 0);
});

test('ogni combinazione vale nel suo tratto, senza tratto vale ovunque', () => {
  for (const [at, keys] of [['', 'eabcu'], ['e', 'eabu'], ['c', 'cu'], ['a', 'eau'], ['b', 'ebu']]) for (const k of 'eabcu') assert.equal(onRun({ at }, k), keys.includes(k), at + k);
  const s = ends(beam(), { len: 1200, s: 200 }); delete s.loads[0].at;
  const R = verify(s, 'ele'); near(runOf(R, 'c').use.y.h.V, 210e3); assert.ok(runOf(R, 'c').ratio > runOf(R, 'e').ratio);
  // estremi diversi: ognuno prende solo il suo taglio
  const q = ends(beam(), { len: 1000, s: 100 }, { len: 1500, s: 200 }); q.loads[0].at = 'a'; q.loads.push({ ...q.loads[0], name: 'Destra', Vy: -150, at: 'b' });
  const Q = verify(q, 'ele'); near(Math.abs(runOf(Q, 'a').use.y.h.V), 210e3); near(Math.abs(runOf(Q, 'b').use.y.h.V), 150e3); near(Math.abs(runOf(Q, 'c').use.y.h.V), 70e3); assert.ok(Q.ok);
  assert.deepEqual(runChoices(q).map(([k]) => k), ['', 'a', 'c', 'b']); assert.deepEqual(runsOf(q).map((r) => r.len), [1000, 3500, 1500]);
});

test('tratti uguali fra loro = staffe uniformi, e la parte SLU non cambia', () => {
  const one = beam(), three = ends(beam(), { len: 1000, s: 250 }), A = verify(one, 'ele'), B = verify(three, 'ele');
  near(B.ratio, A.ratio, 1e-6); near(runOf(B, 'e').use.y.h.VRd, runOf(A, 'u').use.y.h.VRd, 1e-6);
  const U = verify(one), W = verify(three); assert.equal(U.ratio, W.ratio); assert.ok(!U.all.some((q) => q.group === 'shear')); assert.ok(!('element' in U) || !U.element);
  // la flessione e' la stessa nelle due parti
  U.loads.forEach((l, i) => assert.equal(l.flex.ratio, A.loads[i].flex.ratio));
});

test('posizione delle staffe: coprono i tratti e il passo non supera quello scritto', () => {
  const s = ends(beam(), { len: 1000, s: 150 }), list = spans(s);
  assert.deepEqual(list.map((g) => [g.z0, g.z1, g.n]), [[0, 1000, 7], [1000, 5000, 16], [5000, 6000, 7]]);
  for (const g of list) { assert.ok(g.step <= g.run.s + 1e-9); near(g.z[0] - g.z0, g.step / 2); near(g.z1 - g.z.at(-1), g.step / 2); assert.equal(g.z.length, g.n); }
  const E = verify(s, 'ele').element; assert.equal(E.count, 30);
  // peso a mano: perimetro medio della staffa 2·(222 + 422) + due ganci di 10 φ, 7850 kg/m3
  assert.ok(E.mass / E.count > 0.45 && E.mass / E.count < 0.65, String(E.mass / E.count));
});

test('dati mancanti: lunghezza, staffe degli estremi, tratti troppo lunghi', () => {
  const id = (s) => verify(s, 'ele').todo.map((q) => q.id);
  const s = beam(); s.member.len = null; assert.deepEqual(id(s), ['len']); assert.equal(verify(s, 'ele').ok, false); assert.equal(verify(s).ok, true);
  assert.deepEqual(id(ends(beam(), {})), ['stirrups']); assert.deepEqual(id(ends(beam(), { len: 3500, s: 100 })), ['stirrups']); assert.deepEqual(id(ends(beam(), { len: 1200, s: 100 })), []);
  // nessun taglio scritto: la flessione torna ma l'elemento non si dice verificato
  const q = beam(); for (const l of q.loads) l.Vy = 0; assert.equal(noShear(verify(q, 'ele')), true); assert.equal(noShear(verify(beam(), 'ele')), false);
});

test('i tratti si salvano nel file, e i file di prima si aprono come staffe uniformi', () => {
  const s = ends(beam(), { len: 1000, s: 100 }, { len: 1500, s: 150, phi: 10 }), text = serializeProject(newProject([s, beam()])), [a, b] = parseProject(text).sections;
  assert.deepEqual(a.stirrups.runs, s.stirrups.runs); assert.equal(a.member.len, 6000); assert.equal(a.loads[0].at, 'e'); assert.equal(b.stirrups.runs, null);
  const old = JSON.parse(text); for (const q of old.sections) { delete q.member.len; delete q.stirrups.runs; }
  const [c] = parseProject(JSON.stringify(old)).sections; assert.equal(c.member.len, null); assert.equal(c.stirrups.runs, null); near(verify(c).ratio, verify(beam()).ratio, 1e-6); // senza il φ10 dell'estremo destro le barre tornano al posto della φ8
});

test('barre dritte: la staffa piu’ grossa decide il loro posto in tutti i tratti', () => {
  const R = verify(ends(beam(), { len: 1000, s: 200, phi: 10 }), 'ele'), d = 500 - 35 - 10 - 9;
  for (const key of ['e', 'c']) near(runOf(R, key).use.y.h.d, d);
});

test('tutti i casi di prova si calcolano anche come elemento', () => {
  for (const t of CASES) {
    const s = t.make(); if (s.opts.onlyBars || s.tendons.length || s.concrete.existing || s.steel.existing) continue;
    if (s.loads.every((l) => l.type === 'SLV')) for (const l of s.loads) l.type = 'SLU';
    s.member.len = 5000; const before = structuredClone(s), R = verify(s, 'ele');
    if (R.todo.length) { assert.ok(R.todo.every((q) => q.text), t.id); continue; }
    assert.equal(R.element.runs.length, 1, t.id); assert.ok(Number.isFinite(R.ratio), t.id); assert.deepEqual(s, before, t.id);
  }
});

test('tabella incollata: taglio e tratto si leggono dalle intestazioni', () => {
  const t = 'Combinazione\tTipo\tN [kN]\tMx [kNm]\tVy [kN]\tTratto\nA\tSLU\t0\t-145\t170\tEstremi\nB\tSLU\t0\t120\t105\tCentro\nC\tSLU\t0\t50\t60\tTutti\nD\tSLU\t0\t50\t60\tEstremo sinistro\nE\tSLU\t0\t50\t60\tTesta';
  assert.deepEqual(loadsFromTable(splitTable(t)).map((l) => [l.name, l.Vy, l.at || '']), [['A', 170, 'e'], ['B', 105, 'c'], ['C', 60, ''], ['D', 60, 'a'], ['E', 60, 'b']]);
});

test('disegno in tre dimensioni: una staffa per ogni posizione, colori dei tratti, prospetto con i tagli', () => {
  const count = (n, f) => (Array.isArray(n) ? n.reduce((t, q) => t + count(q, f), 0) : n && typeof n === 'object' ? (f(n) ? 1 : 0) + count(n.children || n.kids || [], f) : 0);
  for (const s of [ends(beam(), { len: 1200, s: 200 }), column()]) for (const C of [LIGHT, DARK]) {
    const R = verify(s, 'ele'), q = elementScene({ w: 900, h: 420, C, s, R, view: VIEW[R.element.column ? 'pilastro' : 'trave'], show: { dims: true, conc: true } });
    const text = JSON.stringify(q.node); assert.ok(!/NaN|undefined|Infinity/.test(text)); assert.ok(count(q.node, () => true) > 50);
    for (const r of R.element.runs) assert.ok(text.includes(runColor(C, r)), r.key);
    for (const dir of ['y', 'x']) assert.ok(!/NaN|Infinity/.test(JSON.stringify(elementSide({ w: 900, h: 420, C, R, dir }).node)));
  }
});

test('prospetto: il rosso riguarda solo la direzione che non basta', () => {
  const C = LIGHT, s = EXAMPLES.find((t) => t.id === 'es-pilastro-ele').make(); s.loads = [{ ...s.loads[0], Vy: 450, Vx: 30 }];
  const R = verify(s, 'ele'), red = (dir) => JSON.stringify(elementSide({ w: 900, h: 420, C, R, dir }).node).includes(C.bad);
  assert.equal(R.ok, false); assert.equal(red('y'), true); assert.equal(red('x'), false);
});
