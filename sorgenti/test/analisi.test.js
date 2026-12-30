// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Analisi completa della sezione: confronto con gli esempi della guida di VcaSlu e con calcoli a mano.
// VcaSlu lavora con l'area lorda del calcestruzzo: per i suoi esempi serve net: false.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection } from '../src/app/model.js';
import { analyze, curvatureData, resistances, redistribution, tensionWidth, buildModel } from '../src/app/analysis.js';
import { explain } from '../src/app/explain.js';
import { richPlain, parseNum, fmt } from '../src/app/format.js';

const near = (v, ref, pct, msg) => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100, `${msg}: ${v} invece di ${ref} (tolleranza ${pct}%)`);
const item = (R, id) => R.all.filter((q) => q.id === id).sort((a, b) => b.ratio - a.ratio)[0];

test('pilastro sismico 30x55 della guida: taglio da gerarchia e resistenza', () => {
  const s = makeSection({
    shape: { type: 'rect', b: 300, h: 550 }, cover: 23, stirrups: { phi: 8, s: 130, sc: 100, tiesB: 1, tiesH: 2 },
    bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 18, phiB: 18, phiH: 18 } },
    member: { type: 'pilastro', cd: 'A', lp: 4000, base: true, second: 'no' }, opts: { net: false }, loads: [{ type: 'SLV', N: 700, Mx: 290, My: 20 }],
  });
  const R = analyze(s);
  near(R.loads[0].flex.ratio, 0.9878, 0.3, 'rho M');
  near(item(R, 'cap-y').value, 196.7, 0.2, 'VEd gerarchia');
  // tre bracci: le bielle limitano cot θ a (1/w - 1)^0,5 con w = Asw·fyd/(s·bw·αc·0,5fcd)
  const w = ((3 * Math.PI * 16) / 130) * (450 / 1.15) / (300 * 1.25 * 0.5 * (0.85 * 25 / 1.5)), cot = Math.sqrt(1 / w - 1);
  near(item(R, 'cap-y').limit, (0.9 * 510 * ((3 * Math.PI * 16) / 130) * (450 / 1.15) * cot) / 1e3, 0.1, 'VRd con tre bracci');
  s.stirrups.tiesB = 0;
  near(item(analyze(s), 'cap-y').limit, 347.2, 0.3, 'VRd con due bracci');
  assert.equal(item(R, 'rho-min').ok, true);
});

test('colonna modello 40x40 della guida', () => {
  const s = makeSection({
    shape: { type: 'rect', b: 400, h: 400 }, cover: 20, stirrups: { phi: 8 },
    bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 2, phiC: 24, phiB: 24, phiH: 24 } },
    member: { type: 'generica', L0x: 12000, second: 'colonna' }, opts: { net: false }, loads: [{ N: 500, Mx: 137.5 }, { N: 500, Mx: 160 }],
  });
  const R = analyze(s);
  near(resistances(R, 0).xp.M, 247.1, 0.1, 'MRd');
  near(curvatureData(s, R).best.M1 / 1e6, 157.25, 0.2, 'M1Rd');
  assert.equal(R.loads[0].ok, true);
  assert.equal(R.loads[1].ok, false);                       // 160 > 157,25: instabile
  assert.equal(R.loads[1].flex.unstable, true);
});

test('sezione rettangolare a mano: MRd, minimi, staffe, ridistribuzione', () => {
  const s = makeSection({ cover: 30, stirrups: { phi: 8, s: 150 }, bars: { layers: [{ pos: 'bottom', n: 4, phi: 16 }] }, loads: [{ Mx: 100, Vy: 100 }] });
  const R = analyze(s), d = 500 - 30 - 8 - 8, As = (4 * Math.PI * 256) / 4, fyd = 450 / 1.15, fcd = (0.85 * 25) / 1.5;
  const x = (As * fyd) / (0.8095238 * 300 * fcd);
  near(R.loads[0].flex.MRx / 1e6, (As * fyd * (d - 0.4159664 * x)) / 1e6, 0.01, 'MRd');
  const vy = item(R, 'Vy');
  near(vy.limit, (0.9 * d * ((2 * Math.PI * 64) / 4 / 150) * fyd * 2.5) / 1e3, 0.01, 'VRsd');
  near(item(R, 'as-min-1').limit, ((0.26 * 2.565) / 450) * 300 * d / 100, 0.1, 'As,min');
  near(redistribution(0.1301, R.mat.concrete), 0.7, 0.01, 'delta minimo');
  near(redistribution(0.2634, R.mat.concrete), 0.7693, 0.1, 'delta');
  near(redistribution(0.4486, R.mat.concrete), 1, 0.2, 'delta massimo');
});

test('armatura minima di una trave a T: anima o zona tesa', () => {
  const s = makeSection({ shape: { type: 'tee', bf: 900, hf: 200, bw: 300, h: 600 } }), m = buildModel(s);
  assert.equal(tensionWidth(s, m, 1), 300);
  // baricentro a 220 mm dall'estradosso: (900·200 + 300·20)/220
  near(tensionWidth(s, m, -1), 186000 / 220, 0.01, 'bt con ala tesa');
});

test('solo sforzo normale con armatura asimmetrica', () => {
  const S = (top, bot, N) => analyze(makeSection({ shape: { type: 'rect', b: 300, h: 300 }, member: { type: 'generica' }, bars: { layers: [{ pos: 'top', n: top, phi: 14 }, { pos: 'bottom', n: bot, phi: 14 }] }, loads: [{ N }] })).loads[0];
  const As = (8 * Math.PI * 196) / 4, NRd = (As * 450) / 1.15 / 1e3;
  near(S(4, 4, -400).ratio, 400 / NRd, 0.01, 'simmetrica');
  // con barre asimmetriche il centro delle trazioni non passa per il baricentro: la resistenza cala
  assert.ok(S(2, 6, -400).ratio > 1.2 * S(4, 4, -400).ratio);
});

test('strutture esistenti: i dettagli costruttivi non bloccano', () => {
  const over = { stirrups: { phi: 6, s: 300 }, loads: [{ Mx: 40 }], concrete: { existing: true, fcm: 20, FC: 1.35 }, steel: { existing: true, fyk: 320, FC: 1.35 } };
  const R = analyze(makeSection(over));
  near(R.mat.concrete.fcd, 20 / 1.35 / 1.5, 0.01, 'fcd'); near(R.mat.steel.fyd, 320 / 1.35 / 1.15, 0.01, 'fyd');
  assert.ok(R.checks.some((q) => q.group === 'detail' && !q.ok)); assert.equal(R.ok, true);
});

test('ogni verifica ha una spiegazione leggibile, per tutte le forme', () => {
  const loads = [
    { type: 'SLU', N: 300, Mx: 60, My: 20, Vy: 50, Vx: 20, T: 5 }, { type: 'SLV', N: 200, Mx: -50, Vy: 40 }, { type: 'ECC', N: 200, Mx: 60 },
    { type: 'RARA', N: 200, Mx: 40 }, { type: 'FREQ', N: 200, Mx: 35 }, { type: 'QP', N: 200, Mx: 30 },
  ];
  const shapes = [
    { type: 'rect', b: 400, h: 500 }, { type: 'tee', bf: 800, hf: 200, bw: 300, h: 600 }, { type: 'ell', bf: 600, hf: 200, bw: 300, h: 500, mirror: true },
    { type: 'dt', bs: 500, hs: 150, bw: 180, bi: 500, hi: 200, h: 1000 }, { type: 'box', b: 1000, h: 700, tb: 150, th: 150 }, { type: 'circ', D: 500, Di: 0 },
    { type: 'circ', D: 800, Di: 500 }, { type: 'regpoly', R: 300, Ri: 0, nv: 8 }, { type: 'trap', rows: [[600, 600, 150], [600, 300, 100], [300, 300, 350]] },
    { type: 'poly', contours: [[[0, 0], [300, 0], [300, 250], [600, 250], [600, 500], [0, 500]]] },
  ];
  for (const shape of shapes) for (const member of [{ type: 'trave', cd: 'A', Vg: 40 }, { type: 'pilastro', cd: 'B', base: true, L0x: 6000, L0y: 6000 }, { type: 'pilastro', cd: 'ND', second: 'colonna', L0x: 9000 }, { type: 'generica' }]) {
    const s = makeSection({ shape, member, loads }), R = analyze(s);
    assert.ok(!R.errors.length && R.all.length, shape.type);
    for (const q of R.all) {
      const t = [q.label, ...explain(q, s, R)].map(richPlain).join('\n');
      assert.ok(!/undefined|NaN|null|\[object/.test(t), `${shape.type} ${member.type} ${q.id}: ${t}`);
    }
  }
});

test('numeri scritti all\'italiana ed espressioni', () => {
  assert.equal(parseNum('1.234,5'), 1234.5); assert.equal(parseNum('1,5'), 1.5); assert.equal(parseNum('2*3,5+1'), 8); assert.equal(parseNum('(4-1)/2'), 1.5);
  assert.ok(Number.isNaN(parseNum('abc'))); assert.ok(Number.isNaN(parseNum('1/0'))); assert.equal(fmt(-12345.678, 1), '−12\u202f345,7');
});
