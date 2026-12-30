// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Le voci chiuse non cambiano la resistenza a flessione e pressoflessione, non entrano nell'esito e non perdono i dati.

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/app/analysis.js';
import { SLU_LOCK, LOCKED, PARTS, ELEMENTS, NOT_CHECKED, isShut, partOf, scoped, verify } from '../src/app/scope.js';
import { designSection } from '../src/app/design.js';
import { makeSection } from '../src/app/model.js';
import { TEMPLATES, EXAMPLES } from '../src/app/project.js';
import { CASES } from './casi.js';

const make = (id) => CASES.find((t) => t.id === id).make(), noOutcome = ['esistente', 'precompressa', 'pali'];
const noShear = (s) => { for (const l of s.loads) l.Vy = l.Vx = l.T = 0; return s; };
// come se le regole sismiche non ci fossero: lp e' la luce per la zona dissipativa, le SLV non si verificano
const noQuake = (s) => { s.member.cd = 'statico'; s.member.lp = 0; const L = s.loads.filter((l) => l.type !== 'SLV'); if (L.length) s.loads = L; else for (const l of s.loads) l.type = 'SLU'; return s; };
const onlyQuake = (s) => s.loads.every((l) => l.type === 'SLV');
const flex = (R) => R.loads.filter((l) => l.flex).map((l) => [l.flex.MRx, l.flex.MRy, l.flex.ratio]);
const pick = (R) => (R.all || []).filter((q) => q.group === 'flex' || q.group === 'detail').map((q) => [q.id, q.value, q.limit]);

test('con le voci chiuse la resistenza e i limiti normativi sono gli stessi del motore', () => {
  for (const t of [...TEMPLATES, ...EXAMPLES, ...CASES].filter((q) => !noOutcome.includes(q.id))) {
    const s = t.make(); if (onlyQuake(s)) noQuake(s);
    const A = verify(s), B = analyze(noQuake(noShear(t.make())));
    assert.ok(flex(A).length, t.id);
    assert.deepEqual(flex(A), flex(B), t.id); assert.deepEqual(pick(A), pick(B), t.id);
  }
});

test('l’esito riguarda solo la resistenza, e i valori scritti non si perdono', () => {
  for (const id of ['torsione', 'sismico', 'edificio']) {
    const s = make(id); if (onlyQuake(s)) for (const l of s.loads) l.type = 'SLU';
    const prima = structuredClone(s), R = verify(s);
    assert.deepEqual([...new Set(R.all.map((q) => q.group))].filter((g) => g !== 'flex' && g !== 'detail'), [], id);
    assert.deepEqual(s, prima, id); assert.equal(R.loads.length, s.loads.length, id);
    // il taglio ha la sua parte e non serve un avviso; la torsione resta chiusa in tutte
    for (const p of ['slu', 'ele']) assert.equal(verify(s, p).warnings.some((t) => t.startsWith('La torsione')), id === 'torsione', id + p);
  }
  const molto = make('trave'); molto.loads[0].Vy = 1e5;
  assert.equal(verify(molto).ratio, verify(noShear(make('trave'))).ratio);
  assert.ok(NOT_CHECKED.slu.includes('Non sono verificati')); assert.equal(LOCKED.length, 7); assert.ok(LOCKED.some(([k]) => k === 'confinement'));
  // tre parti aperte; quella degli elementi dice che cosa manca ancora
  assert.deepEqual(PARTS.map(([k, , , shut]) => [k, !!shut]), [['slu', false], ['sle', false], ['ele', false]]); assert.equal(ELEMENTS.length, 2); assert.ok(NOT_CHECKED.ele.includes('torsione') && NOT_CHECKED.ele.includes('zone sismiche')); assert.ok(NOT_CHECKED.sle.includes('freccia'));
});

test('nella parte SLU le combinazioni di esercizio non hanno esito, nella parte SLE sì', () => {
  const s = make('edificio'), R = verify(s);
  R.loads.forEach((l, i) => { assert.equal(l.load.name, s.loads[i].name); assert.equal(l.items.length > 0, partOf(s.loads[i]) === 'slu'); });
  verify(s, 'sle').loads.forEach((l, i) => assert.equal(l.items.length > 0, partOf(s.loads[i]) === 'sle'));
  for (const l of s.loads) l.type = 'RARA';
  const solo = verify(s); assert.equal(solo.todo[0].id, 'loads'); assert.equal(solo.ok, false);
});

test('le regole sismiche sono chiuse: stesso risultato di una sezione non sismica, dati conservati', () => {
  for (const type of ['trave', 'pilastro', 'generica']) for (const cd of ['ND', 'A', 'B']) {
    const mk = (c, lp) => { const s = make(type === 'trave' ? 'trave' : 'pilastro'); Object.assign(s.member, { type, cd: c, lp }); if (c === 'B') s.stirrups.sc = null; return s; };
    const s = mk(cd, 9000), prima = structuredClone(s), R = verify(s), B = verify(mk('statico', 3000));
    assert.deepEqual(flex(R), flex(B)); assert.deepEqual(pick(R), pick(B)); assert.equal(R.ratio, B.ratio); assert.deepEqual(R.todo, []);
    assert.ok(R.all.every((q) => !/^\[?7\./.test(q.ref || '')), type + cd);
    assert.ok(R.warnings.some((t) => t.startsWith('Il comportamento sismico'))); assert.deepEqual(R.warnings.filter((t) => !t.startsWith('Il comportamento sismico')), B.warnings); assert.deepEqual(s, prima);
  }
  const s = make('trave'), solo = verify(s).ratio; s.loads.push({ ...s.loads[0], name: 'sisma', type: 'SLV', Mx: 9999 });
  const R = verify(s); assert.equal(R.ratio, solo); assert.equal(R.loads.at(-1).items.length, 0); assert.ok(isShut(s.loads.at(-1)));
  assert.ok(R.warnings.some((t) => t.startsWith('Le combinazioni sismiche')));
  for (const l of s.loads) l.type = 'SLV';
  assert.equal(verify(s).todo[0].id, 'loads'); assert.ok(NOT_CHECKED.slu.includes('zone sismiche'));
});

test('snellezza e secondo ordine non entrano, l’eccentricità minima sì', () => {
  const snello = (N, Mx) => { const s = make('pilastro'); Object.assign(s.member, { L0x: 9000, L0y: 9000 }); s.kind = 'presso'; s.loads = [{ ...s.loads[0], N, Mx, My: 0, Vy: 0 }]; return s; };
  const R = verify(snello(900, 80)), B = analyze(snello(900, 80));
  assert.equal(R.loads[0].flex.act.Mx, 80e6); assert.ok(B.loads[0].flex.act.Mx > 80e6);
  // l0/200 = 45 mm > 20 mm (par. 4.1.2.3.4.2)
  assert.ok(Math.abs(verify(snello(900, 0)).loads[0].flex.act.Mx - 900e3 * 45) < 1);
});

test('materiali esistenti, cavi e sole barre non hanno un esito finché sono chiusi', () => {
  for (const [id, first] of [['esistente', 'mat'], ['precompressa', 'tendons'], ['pali', 'only']]) {
    const R = verify(make(id));
    assert.equal(R.todo[0].id, first, id); assert.equal(R.ok, false, id); assert.deepEqual(R.loads, [], id); assert.ok(R.bars.length, id);
  }
});

test('modelli ed esempi usano solo ciò che la versione verifica', () => {
  assert.deepEqual(EXAMPLES.map((t) => verify(t.make()).kind.id), ['retta', 'presso', 'deviata', 'retta', 'retta', 'deviata']);
  for (const t of [...TEMPLATES, ...EXAMPLES]) {
    const s = t.make(), R = verify(s);
    assert.ok(R.ok, t.id); assert.deepEqual(R.warnings, [], t.id); assert.deepEqual(R.todo, [], t.id);
    assert.ok(s.loads.every((l) => (t.part || (!l.Vy && !l.Vx)) && !l.T && !isShut(l)), t.id);
    assert.ok(!s.tendons.length && !s.opts.onlyBars && !s.concrete.existing && !s.steel.existing, t.id);
  }
  for (const t of EXAMPLES) assert.deepEqual(verify(t.make()).unmet, [], t.id);
  // gli esempi della parte Elementi sono completi: lunghezza, tratti e taglio
  const ele = EXAMPLES.filter((t) => t.part === 'ele'); assert.equal(ele.length, 2);
  for (const t of ele) { const R = verify(t.make(), 'ele'); assert.ok(R.ok && R.element && R.element.runs.length === 2 && !R.element.noShear, t.id); assert.deepEqual(R.unmet, [], t.id); assert.deepEqual(R.warnings, [], t.id); }
});

test('il progetto dell’armatura cambia le barre e lascia le staffe scritte', async () => {
  for (const s0 of [make('trave'), make('pilastro'), make('circolare'), make('edificio'), ...EXAMPLES.map((t) => t.make())]) {
    const s = scoped(makeSection(s0)), r = await designSection(s, { lock: SLU_LOCK });
    assert.ok(r.solutions.length, s.name + ' ' + r.message);
    for (const q of r.solutions) { assert.deepEqual(q.s.stirrups, s.stirrups, s.name); assert.ok(q.R.ok, s.name); }
  }
  const senza = scoped(make('trave')); Object.assign(senza.stirrups, { phi: null, s: null, sc: null });
  const r = await designSection(senza, { lock: SLU_LOCK });
  assert.ok(r.solutions.length); assert.equal(r.solutions[0].s.stirrups.phi, null);
});
