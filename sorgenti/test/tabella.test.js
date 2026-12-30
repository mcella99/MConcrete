// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Tabelle incollate: intestazioni, separatori, tipi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitTable, loadsFromTable, loadsFromCells, loadType, unknownHeader } from '../src/app/loadtable.js';
import { makeSection, changeShape, shapeErrors, sectionContours } from '../src/app/model.js';
import { analyze } from '../src/app/analysis.js';
import { toFreeBars } from '../src/app/rebar.js';

test('tabella da Excel con intestazioni e unita', () => {
  const t = 'Comb.\tTipo\tNEd [kN]\tMx [kNm]\tMy\tVy\n\t\tkN\tkNm\tkNm\tkN\nSLU 1\tSLU\t1.234,5\t-10,5\t0\t3\nQP 1\tq.p.\t800\t5\t\t';
  const q = loadsFromTable(splitTable(t));
  assert.deepEqual(q, [{ name: 'SLU 1', type: 'SLU', N: 1234.5, Mx: -10.5, My: 0, Vy: 3 }, { name: 'QP 1', type: 'QP', N: 800, Mx: 5 }]);
});
test('celle senza intestazione, CSV italiano e inglese', () => {
  assert.deepEqual(loadsFromCells(splitTable('100\t20\n200\t30'), 2), [{ N: 100, Mx: 20 }, { N: 200, Mx: 30 }]);
  assert.deepEqual(loadsFromCells(splitTable('C1;100,5;20\nC2;-3;4'), 2), [{ name: 'C1', N: 100.5, Mx: 20 }, { name: 'C2', N: -3, Mx: 4 }]);
  assert.deepEqual(loadsFromCells(splitTable('C1\tSLV\t100\t20'), 2), [{ name: 'C1', type: 'SLV', N: 100, Mx: 20 }]);
  assert.deepEqual(splitTable('a,1.5,2.5\nb,3.5,4'), [['a', '1.5', '2.5'], ['b', '3.5', '4']]);
  assert.equal(loadType('SLE frequente'), 'FREQ'); assert.equal(loadType('SLE'), 'RARA'); assert.equal(loadType('SLU-STR'), 'SLU');
});
test('intestazioni sconosciute: non si assegnano colonne a caso', () => {
  assert.equal(unknownHeader(splitTable('Comb\tP\tV2\tM3\nA\t1\t2\t3')), true);
  assert.equal(unknownHeader(splitTable('Comb\tN\tMx\nA\t1\t2')), false);
  assert.equal(unknownHeader(splitTable('A\t1\t2\nB\t3\t4')), false);
  assert.equal(unknownHeader(splitTable('1\t2\n3\t4')), false);
});
test('cambio di forma: ogni passaggio lascia una sezione calcolabile', () => {
  const T = ['rect', 'tee', 'ell', 'dt', 'box', 'circ', 'regpoly', 'trap', 'poly'];
  for (const a of T) for (const b of T) {
    const s = makeSection({ shape: { type: 'rect', b: 300, h: 500 } });
    changeShape(s, a); const free = toFreeBars(s, sectionContours(s)); changeShape(s, b, free);
    assert.deepEqual(shapeErrors(s), [], `${a} -> ${b}`);
    const R = analyze(s); assert.ok(R.bars.length > 0, `${a} -> ${b}: barre`); assert.deepEqual(R.reb.messages, [], `${a} -> ${b}`);
  }
});
