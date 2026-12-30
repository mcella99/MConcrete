// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Controllo indipendente: le risultanti del motore (integrali di contorno) contro una
// integrazione a fibre molto fitta, su sezioni generiche in presso-flessione deviata.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Section } from '../src/engine/section.js';
import { elasticAnalysis } from '../src/engine/elastic.js';
import { makeConcrete, makeSteel, concreteStress, steelStress, confinedConcrete } from '../src/engine/materials.js';
import { tee, ell, circle, hollowRect, pointInPolygon, orientContours } from '../src/engine/geometry.js';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const inside = (cs, x, y) => cs.reduce((c, p) => c + (pointInPolygon(x, y, p) ? 1 : 0), 0) % 2 === 1;

// Le celle devono cadere sui fili dell'anima e delle ali: con una griglia sfalsata l'errore
// (fino allo 0,7%) sarebbe della griglia, non del motore.
const GRID = { T: 600, L: 700, cava: 800 };

function fibre(sec, e0, k, nx, ny, core, cc, m = 500) {
  const pr = sec.props, dx = (pr.xmax - pr.xmin) / m, dy = (pr.ymax - pr.ymin) / m;
  let N = 0, Mx = 0, My = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    const x = pr.xmin + (i + 0.5) * dx, y = pr.ymin + (j + 0.5) * dy;
    if (!inside(sec.contours, x, y)) continue;
    const e = e0 + k * (x * nx + y * ny);
    let s;
    if (core && inside(core, x, y)) s = e > cc.ecu ? 0 : concreteStress(e, cc);
    else s = core && e > sec.concrete.ecu ? 0 : concreteStress(e, sec.concrete);
    N += s * dx * dy; Mx += s * dx * dy * y; My += s * dx * dy * x;
  }
  for (const b of sec.bars) { const s = steelStress(e0 + k * (b.x * nx + b.y * ny), sec.steel) * b.A; N += s; Mx += s * b.y; My += s * b.x; }
  return [N, Mx - N * sec.ref[1], My - N * sec.ref[0]];
}

const shapes = {
  T: tee(900, 150, 300, 600), L: ell(700, 120, 250, 500), cerchio: circle(600), cava: hollowRect(800, 500, 120, 100),
  poligono: orientContours([[[0, 0], [500, -50], [620, 300], [200, 420], [-80, 200]], [[150, 80], [350, 60], [300, 220]]]),
};

for (const [name, cs] of Object.entries(shapes)) {
  test(`integrazione esatta: ${name}`, () => {
    for (const fck of [25, 70]) {
      const bars = Array.from({ length: 8 }, () => ({ x: -150 + 300 * rnd(), y: -150 + 300 * rnd(), A: 314 }));
      const sec = new Section({ contours: cs, bars, concrete: makeConcrete({ fck }), steel: makeSteel({ law: fck > 50 ? 'bil' : 'epp' }), ref: [30, -20] });
      const a = rnd() * 6.283, r = sec.resist(sec.props.A * sec.concrete.fcd * (0.1 + 0.5 * rnd()), a);
      const F = fibre(sec, r.e0, r.k, r.nx, r.ny, null, null, GRID[name]), M = Math.hypot(r.Mx, r.My);
      assert.ok(Math.abs(F[0] - r.N) / r.N < 5e-4); assert.ok(Math.hypot(F[1] - r.Mx, F[2] - r.My) / M < 5e-4);
    }
  });
}

test('nucleo confinato con distacco del copriferro', () => {
  const c = makeConcrete({ fck: 25 }), cc = confinedConcrete(c, 1.5), core = [[[-160, -160], [160, -160], [160, 160], [-160, 160]]];
  const sec = new Section({ contours: [[[-200, -200], [200, -200], [200, 200], [-200, 200]]], bars: [{ x: 150, y: 150, A: 314 }, { x: -150, y: -150, A: 314 }], concrete: c, steel: makeSteel(), core, coreConcrete: cc, spalling: true });
  sec.setDir(0.6, 0.8); sec.integrate(0.001, 4e-5);
  const F = fibre(sec, 0.001, 4e-5, 0.6, 0.8, core, cc);
  [sec.N, sec.Mx, sec.My].forEach((v, i) => assert.ok(Math.abs(v - F[i]) / Math.abs(F[i]) < 2e-3));
});

test('la verifica di un punto del dominio da coefficiente 1', () => {
  const sec = new Section({ contours: shapes.T, bars: [-100, 0, 100].flatMap((x) => [{ x, y: -250, A: 380 }, { x, y: 250, A: 201 }]), concrete: makeConcrete({ fck: 30 }), steel: makeSteel(), ref: [0, 100] });
  for (let i = 0; i < 200; i++) {
    const N = -300e3 + rnd() * 4e6, r = sec.resist(N, rnd() * 6.283);
    if (!r) continue;
    const c = sec.check(N, r.Mx, r.My);
    if (Number.isFinite(c.ratio)) assert.ok(Math.abs(c.ratio - 1) < 1e-5);
  }
});

test('metodo n: equilibrio in presso-flessione deviata su sezione a L', () => {
  const cs = shapes.L, bars = [{ x: -320, y: -210, A: 600 }, { x: -140, y: -210, A: 600 }, { x: 300, y: 210, A: 300 }, { x: -320, y: 210, A: 300 }];
  const el = elasticAnalysis({ contours: cs, bars, ref: [0, 0] }, { N: 100e3, Mx: 80e6, My: 25e6 }, { n: 15 });
  const m = 700; let N = 0, Mx = 0, My = 0; const [a, b, c] = el.plane;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    const x = -350 + ((i + 0.5) * 700) / m, y = -250 + ((j + 0.5) * 500) / m;
    if (!inside(cs, x, y)) continue;
    const s = Math.max(0, a + b * x + c * y) * (700 / m) * (500 / m); N += s; Mx += s * y; My += s * x;
  }
  bars.forEach((q) => { const s = 15 * (a + b * q.x + c * q.y) * q.A; N += s; Mx += s * q.y; My += s * q.x; });
  assert.ok(Math.abs(N - 100e3) < 200); assert.ok(Math.abs(Mx - 80e6) < 5e4); assert.ok(Math.abs(My - 25e6) < 5e4);
});
