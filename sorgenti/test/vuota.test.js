// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// La sezione da cui parte un progetto nuovo: nulla di gia' scritto, e nessun esito finche' mancano dati.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection, changeShape, todo, unfinished, shapeErrors, describeShape, setKind, SHAPES } from '../src/app/model.js';
import { TEMPLATES, EXAMPLES, emptySection, isEmptySection, nextName, newProject, serializeProject, parseProject } from '../src/app/project.js';
import { CASES } from './casi.js';
import { analyze, analyzeService } from '../src/app/analysis.js';
import { designSection } from '../src/app/design.js';
import { noLoads, noStateText, verdictText, blankText } from '../src/app/explain.js';

const ids = (s) => todo(s).map((q) => q.id), copy = (s) => JSON.parse(JSON.stringify(s));
/** Sezione 30x50 con 4 fi 16 inferiori, scritta partendo da quella vuota. */
const written = (over = {}) => { const s = emptySection(); s.shape.b = 300; s.shape.h = 500; Object.assign(s.bars.layers[1], { n: 4, phi: 16 }); s.cover = 30; s.loads[0].Mx = 100; return Object.assign(s, over); };

test('un progetto nuovo non ha misure, barre, copriferro, staffe o sollecitazioni gia\' scritte', () => {
  const p = newProject(), s = p.sections[0], R = analyze(s);
  assert.equal(p.sections.length, 1); assert.ok(isEmptySection(s)); assert.equal(s.kind, 'retta');
  assert.deepEqual([s.shape.b, s.shape.h, s.cover, s.stirrups.phi, s.stirrups.s, s.member.lp], [null, null, null, null, null, null]);
  assert.ok(s.bars.layers.every((l) => l.n === null && l.phi === null)); assert.ok(s.loads.every((l) => !l.N && !l.Mx && !l.My && !l.Vy && !l.Vx && !l.T));
  assert.deepEqual(R.todo.map((q) => q.id), ['shape', 'bars', 'cover']); assert.equal(R.ok, false); assert.equal(R.loads.length, 0); assert.ok(!/\d/.test(describeShape(s)));
});

test('i dati si chiedono uno alla volta e l\'esito arriva solo alla fine', () => {
  const s = emptySection(), step = (f, want) => { f(); const R = analyze(copy(s)); assert.deepEqual(R.todo.map((q) => q.id), want); if (want.length) { assert.equal(R.ok, false); assert.equal(R.loads.length, 0); assert.equal(R.groups.length, 0); } return R; };
  step(() => { s.shape.b = 300; }, ['shape', 'bars', 'cover']);
  assert.equal(step(() => { s.shape.h = 500; }, ['bars', 'cover']).props.A, 150000);
  assert.match(step(() => { s.bars.layers[1].n = 4; }, ['bars', 'cover']).todo[0].text, /inferiore: manca il diametro/);
  assert.equal(step(() => { s.bars.layers[1].phi = 16; }, ['cover']).bars.length, 0);
  assert.equal(step(() => { s.cover = 30; }, []).bars.length, 4);
  assert.match(step(() => { s.bars.layers[0].phi = 14; }, ['bars']).todo[0].text, /superiore: manca il numero di barre/);
  step(() => { s.bars.layers[0].n = 2; }, []);
  step(() => { s.stirrups.phi = 8; }, ['stirrups']); step(() => { s.stirrups.s = 150; }, []);
  step(() => { s.member.cd = 'B'; }, ['stirrups']); step(() => { s.stirrups.sc = 100; }, []);
});

test('riempita a mano da\' gli stessi numeri del modello gia\' compilato', () => {
  const s = written(); Object.assign(s.bars.layers[0], { n: 2, phi: 16 }); Object.assign(s.stirrups, { phi: 8, s: 150 }); s.loads[0].Vy = 80;
  const A = analyze(s), B = analyze(CASES[0].make()), key = (R) => R.all.map((q) => [q.id, q.value, q.limit, q.ratio, q.ok]);
  assert.deepEqual(key(A), key(B)); assert.equal(A.ratio, B.ratio); assert.deepEqual(A.warnings, B.warnings);
});

test('staffe non inserite: la flessione si verifica, e lo si dice; «nessuna» resta una scelta', () => {
  const R = analyze(written()), flex = R.loads[0].items.find((q) => q.id === 'flex');
  assert.ok(R.ok); assert.ok(flex.ratio > 0.7 && flex.ratio < 0.8); assert.ok(!R.all.some((q) => q.id === 'ast')); assert.match(R.warnings.join(), /Staffe non inserite: servono per il taglio/);
  const V = written(); V.loads[0].Vy = 80; const Q = analyze(V);
  assert.ok(Q.loads[0].shear.y.plain); assert.match(Q.warnings.join(), /il taglio è verificato con il solo calcestruzzo/);
  const none = written(); none.stirrups.phi = 0; const N = analyze(none);
  assert.ok(N.unmet.some((q) => q.id === 'ast')); assert.equal(N.ok, true); assert.ok(!/non inserite/.test(N.warnings.join()));
  const col = setKind(written(), 'presso'); col.loads[0].N = 300; assert.ok(!analyze(col).all.some((q) => q.id === 's-max')); col.stirrups.phi = 0; assert.ok(analyze(col).unmet.some((q) => q.id === 's-max'));
});

test('una verifica impossibile non risulta mai soddisfatta: esito e coefficiente dicono la stessa cosa', () => {
  const same = (R, t) => { for (const q of R.all) assert.equal(q.ok, q.ratio <= 1 + 1e-5, `${t}: ${q.label}, coefficiente ${q.ratio}`); };
  for (const type of ['trave', 'pilastro', 'generica']) for (const phi of [0, 8]) for (const T of [0, 15, 400]) for (const N of [0, 900]) {
    const s = makeSection({ kind: 'deviata', shape: { type: 'rect', b: 300, h: 500 }, member: { type }, stirrups: { phi }, loads: [{ type: 'SLU', N, Mx: 60, Vy: 40, T }, { type: 'RARA', N, Mx: 40 }] }), R = analyze(s);
    same(R, `${type} φ${phi} T ${T}`); if (T && !phi) { assert.equal(R.ok, false); assert.ok(R.failed.some((q) => q.id === 'tors-s')); } if (type === 'pilastro' && !phi) assert.ok(R.unmet.some((q) => q.id === 's-max'));
  }
  for (const t of [...TEMPLATES, ...EXAMPLES, ...CASES]) { const R = analyze(t.make()); if (R.all) same(R, t.id); }
});

test('cambiando forma restano le misure scritte e nessuna si inventa', () => {
  for (const a of Object.keys(SHAPES)) for (const b of Object.keys(SHAPES)) {
    const s = emptySection(); changeShape(s, a); changeShape(s, b);
    assert.ok(unfinished(s.shape), `${a} -> ${b}`); assert.equal(todo(s)[0].id, 'shape'); assert.ok(SHAPES[b].params.every(([k]) => !s.shape[k]), `${a} -> ${b}`);
    assert.ok(!JSON.stringify(s.bars).match(/"(n|phi|nb|nh|phiC|phiB|phiH|step)":[1-9]/), `${a} -> ${b}`); assert.equal(analyze(s).ok, false);
  }
  const s = emptySection(); s.shape.b = 300; changeShape(s, 'tee'); assert.deepEqual([s.shape.bw, s.shape.bf, s.shape.h], [300, null, null]);
  assert.deepEqual(shapeErrors(s), ['Scrivi le misure: larghezza ala, spessore ala e altezza.']); changeShape(s, 'rect'); assert.deepEqual(s.shape, { type: 'rect', b: 300, h: null });
});

test('ogni disposizione delle barre chiede i propri dati', () => {
  const s = emptySection(); Object.assign(s, { shape: { type: 'rect', b: 400, h: 400 }, cover: 30 }); s.bars.mode = 'perimeter';
  const p = s.bars.perimeter; assert.match(todo(s)[0].text, /quante barre su ogni lato/); assert.equal(analyze(s).bars.length, 0);
  Object.assign(p, { nb: 3, nh: 2, phiC: 18 }); assert.equal(todo(s)[0].text, 'Armature: scrivi il diametro delle barre interne sopra e sotto.'); p.phiB = 16; assert.deepEqual(ids(s), []); assert.equal(analyze(s).bars.length, 6);
  s.bars.mode = 'layers'; s.bars.layers = [{ pos: 'y', n: 2, phi: 16, y: null }]; assert.match(todo(s)[0].text, /manca la quota d/); assert.equal(analyze(s).bars.length, 0); s.bars.layers[0].y = 200; assert.deepEqual(ids(s), []);
  s.bars.mode = 'free'; s.cover = null; assert.deepEqual(ids(s), []); s.stirrups.phi = 8; assert.deepEqual(ids(s), ['cover', 'stirrups']); assert.equal(analyze(s).reb.paths.length, 0);
  const c = emptySection(); changeShape(c, 'circ'); c.shape.D = 500; c.cover = 30; assert.deepEqual(ids(c), ['bars']); Object.assign(c.bars.ring, { n: 8, phi: 20 }); assert.deepEqual(ids(c), []); assert.equal(analyze(c).bars.length, 8);
  const t = emptySection(); changeShape(t, 'trap'); t.shape.rows = [[300, null, 200]]; assert.deepEqual(shapeErrors(t), ['Completa le misure dei trapezi.']); t.shape.rows = [[300, 300, 200]]; assert.ok(!ids(t).includes('shape'));
  t.cover = 20; Object.assign(t.bars.contour, { phi: 14 }); assert.match(todo(t)[0].text, /passo massimo/); t.bars.contour.step = 150; assert.ok(analyze(t).bars.length > 3);
});

test('modelli, esempi e sezioni gia\' scritte non hanno nulla da completare', () => {
  for (const t of [...TEMPLATES, ...EXAMPLES, ...CASES]) { const s = t.make(); assert.deepEqual(todo(s), [], t.id); assert.ok(!isEmptySection(s), t.id); }
  assert.deepEqual(todo(makeSection({})), []);
});

test('la sezione vuota si salva e si rilegge vuota; i nomi nuovi non si ripetono', () => {
  const p = newProject(), q = parseProject(serializeProject(p)); assert.ok(isEmptySection(q.sections[0])); assert.equal(q.sections[0].shape.b, null);
  const s = written(); assert.ok(!isEmptySection(s)); assert.deepEqual(analyze(parseProject(serializeProject(newProject([s]))).sections[0]).ratio, analyze(s).ratio);
  assert.equal(nextName([{ name: 'Sezione 1' }, { name: 'Trave' }, { name: 'Sezione 3' }]), 'Sezione 2');
});

test('progetto dell\'armatura a partire dalle sole misure', async () => {
  const s = written(); s.bars.layers.forEach((l) => { l.n = null; l.phi = null; });
  const r = await designSection(s, { max: 2 }); assert.ok(r.solutions.length); for (const q of r.solutions) { assert.deepEqual(todo(q.s), []); assert.ok(q.R.ok); }
  s.cover = null; assert.match((await designSection(s)).message, /copriferro/); assert.match((await designSection(emptySection())).message, /misure/);
  const c = setKind(written(), 'deviata'); Object.assign(c.shape, { b: 400, h: 400 }); Object.assign(c.loads[0], { N: 800, Mx: 90, My: 60 }); c.bars.layers.forEach((l) => { l.n = null; l.phi = null; });
  const k = await designSection(c, { max: 1 }); assert.ok(k.solutions.length); assert.deepEqual(todo(k.solutions[0].s), []); assert.equal(k.solutions[0].s.bars.mode, 'perimeter');
});

test('senza sollecitazioni non c\'e\' esito, e con M = 0 lo sforzo normale non e\' oltre la resistenza se non lo e\' davvero', () => {
  const s = written(); s.loads[0].Mx = 0; let R = analyze(copy(s));
  assert.equal(R.todo.length, 0); assert.ok(noLoads(R)); assert.equal(verdictText(R), 'nessuna sollecitazione'); assert.deepEqual(noStateText(R.loads[0].flex), ['nessuna sollecitazione', null]);
  s.loads[0].Mx = 100; R = analyze(copy(s)); assert.ok(!noLoads(R)); assert.match(verdictText(R), /^verificata|^non verificata/); assert.ok(R.loads[0].flex.state);
  // pilastro con solo N: in compressione c'e' l'eccentricita' minima, quindi uno stato di rottura; in trazione nessun avviso finche' N sta nella resistenza
  setKind(s, 'presso'); Object.assign(s.bars.layers[0], { n: 4, phi: 16 });
  const only = (N) => { Object.assign(s.loads[0], { N, Mx: 0, My: 0 }); return analyze(copy(s)); };
  R = only(500); assert.ok(R.ok); assert.ok(!noLoads(R)); assert.ok(R.loads[0].flex.state);
  R = only(-100); assert.ok(R.ok); assert.ok(!noLoads(R)); assert.ok(!R.loads[0].flex.state); assert.deepEqual(noStateText(R.loads[0].flex), ['solo sforzo normale, M = 0', null]);
  for (const N of [9000, -9000]) { R = only(N); assert.equal(R.ok, false); assert.equal(noStateText(R.loads[0].flex)[0], 'N oltre la resistenza'); assert.match(noStateText(R.loads[0].flex)[1], /supera da solo/); }
});

test('le combinazioni preparate ma lasciate vuote si dichiarano: valgono zero e sembrerebbero verificate', () => {
  const s = written(), add = (type, name, Mx = 0) => s.loads.push({ name, type, N: 0, Mx, My: 0, Vy: 0, Vx: 0, T: 0 }), sle = () => analyzeService(copy(s));
  assert.equal(blankText(analyze(copy(s))), '');
  add('RARA', 'Rara 1'); add('FREQ', 'Freq. 1'); add('QP', 'Q.p. 1'); assert.equal(blankText(sle()), '', 'tutte vuote: c\'e\' gia\' «Nessuna sollecitazione»'); assert.ok(noLoads(sle()));
  s.loads[1].Mx = 60; assert.equal(blankText(sle()), '«Freq. 1» e «Q.p. 1» sono ancora da scrivere: per ora contano come zero.');
  s.loads[2].Mx = 50; assert.equal(blankText(sle()), '«Q.p. 1» è ancora da scrivere: per ora conta come zero.');
  s.loads[3].Mx = 40; assert.equal(blankText(sle()), '');
});
