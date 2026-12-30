// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Progetto automatico: ogni soluzione deve superare la stessa analisi usata per le verifiche e
// l'ottimo deve reggere il confronto con una ricerca esaustiva.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { analyze, buildModel, flexRatio } from '../src/app/analysis.js';
import { designSection } from '../src/app/design.js';
import { barArea } from '../src/engine/materials.js';
import { minClearance } from '../src/app/rebar.js';

const CASES = {
  'trave con momenti di segno opposto': { loads: [{ type: 'SLU', Mx: 160, Vy: 150 }, { type: 'SLU', Mx: -190, Vy: 190 }, { type: 'RARA', Mx: -130 }, { type: 'FREQ', Mx: 95 }, { type: 'QP', Mx: 85 }] },
  'trave governata dalle fessure': { opts: { env: 'aggressive' }, cover: 45, loads: [{ type: 'SLU', Mx: 120, Vy: 90 }, { type: 'QP', Mx: 80 }] },
  'trave in CD"B"': { member: { cd: 'B', lp: 4500, Vg: 90 }, loads: [{ type: 'SLV', Mx: -190, Vy: 140 }, { type: 'SLV', Mx: 110, Vy: 60 }] },
  'pilastro presso-inflesso': { shape: { type: 'rect', b: 400, h: 400 }, member: { type: 'pilastro', L0x: 3000, L0y: 3000 }, loads: [{ N: 1500, Mx: 120, My: 80, Vy: 60 }, { N: 600, Mx: 150, My: 90 }] },
  'pilastro in CD"A" alla base': { shape: { type: 'rect', b: 500, h: 500 }, concrete: { cls: 'C30/37', fck: 30 }, member: { type: 'pilastro', cd: 'A', base: true, lp: 3200, q0: 3.9 }, loads: [{ type: 'SLV', N: 900, Mx: 350, My: 100, Vy: 180 }] },
  'pilastro circolare': { shape: { type: 'circ', D: 600 }, member: { type: 'pilastro', cd: 'B', lp: 3000 }, loads: [{ type: 'SLV', N: 1500, Mx: 300, My: 150, Vy: 90 }] },
  'trave a T con torsione': { shape: { type: 'tee', bf: 900, hf: 200, bw: 300, h: 600 }, loads: [{ Mx: 250, Vy: 200, T: 20 }, { Mx: -180, Vy: 250, T: 20 }] },
  'tirante': { shape: { type: 'rect', b: 300, h: 300 }, member: { type: 'generica' }, loads: [{ N: -400 }] },
  'pilastro a L': { shape: { type: 'poly', contours: [[[0, 0], [300, 0], [300, 300], [700, 300], [700, 600], [0, 600]]] }, member: { type: 'pilastro' }, loads: [{ N: 1500, Mx: 400, My: 300 }] },
};

for (const [name, over] of Object.entries(CASES)) test(`soluzioni verificate: ${name}`, async () => {
  const r = await designSection(makeSection(over));
  assert.ok(r.solutions.length >= 3, `${r.solutions.length} soluzioni: ${r.message}`);
  for (const q of r.solutions) { const R = analyze(q.s); assert.equal(R.ok, true, `${q.label}: ${R.failed.map((f) => f.label)}`); assert.ok(R.ratio <= 1.0001); }
});

test('pilastro: l\'armatura a diametro unico piu\' leggera coincide con la ricerca esaustiva', async () => {
  const s = makeSection({ shape: { type: 'rect', b: 400, h: 400 }, member: { type: 'pilastro' }, loads: [{ N: 1500, Mx: 120, My: 80 }, { N: 600, Mx: 150, My: 90 }] });
  let best = Infinity;
  for (let nb = 2; nb <= 5; nb++) for (let nh = 2; nh <= 5; nh++) for (const d of [12, 14, 16, 18, 20, 22, 24, 26]) {
    const t = makeSection({ ...s, bars: { mode: 'perimeter', perimeter: { nb, nh, phiC: d, phiB: d, phiH: d } } }), m = buildModel(t), n = 2 * (nb + nh) - 4;
    if (nb < 3 || nh < 3 || minClearance(m.bars).gap < 25) continue;
    if (flexRatio(t, m) <= 1) best = Math.min(best, n * barArea(d));
  }
  const r = await designSection(s, { mix: false, max: 40 });
  assert.ok(Math.abs(Math.min(...r.solutions.map((q) => q.As)) - best) < 1, `ricerca esaustiva ${best}`);
});

test('dimensionamento dell\'altezza e casi impossibili', async () => {
  const r = await designSection(makeSection({ loads: [{ Mx: 220, Vy: 150 }] }), { sizing: 'h' });
  assert.ok(r.sized.v >= 400 && r.sized.v <= 600);
  const no = await designSection(makeSection({ shape: { type: 'rect', b: 250, h: 250 }, member: { type: 'pilastro' }, loads: [{ N: 2500, Mx: 220 }] }));
  assert.equal(no.solutions.length, 0); assert.match(no.message, /aumenta la sezione/);
});
