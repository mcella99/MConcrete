// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Unita' in kg: cambiano i numeri mostrati, mai il calcolo. Ogni testo deve essere uguale nelle due unita', numeri convertiti a parte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, EXAMPLES } from '../src/app/project.js';
import { verify } from '../src/app/scope.js';
import { explain, valueText } from '../src/app/explain.js';
import { splitTable, loadsFromTable, loadsFromCells, loadHead, shownLoads } from '../src/app/loadtable.js';
import { UNIT, KGF, setForces, readUnit, sF, tF, tM, tS, fS } from '../src/app/units.js';

const inKg = (f) => { setForces('kg'); try { return f(); } finally { setForces('kN'); } };
const near = (a, b, e = 1e-12) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} invece di ${b}`);

test('fattori di conversione e scrittura', () => {
  assert.equal(tF(300), '300 kN'); assert.equal(tM(100), '100 kNm'); assert.equal(tS(391.304), '391 MPa');
  inKg(() => {
    near(UNIT.kF * 1000, KGF); near(UNIT.kS * 1e4 / 1e3, KGF / 10);          // 1 kg = 9,80665 N; 1 kg/cm2 = 0,0980665 MPa
    assert.equal(tF(300), '30\u202f591 kg'); assert.equal(tM(100), '10\u202f197 kgm'); assert.equal(tS(391.304), '3990 kg/cm²'); assert.equal(fS(25, 2), '254,9'); assert.equal(sF(0.00980665), '1,00');
  });
  assert.equal(UNIT.id, 'kN'); assert.equal(tF(1), '1,00 kN');
  setForces('altro'); assert.equal(UNIT.id, 'kN');
});

const list = () => [...TEMPLATES.map((t) => t.make()), ...EXAMPLES.flatMap((e) => (e.make ? [e.make()].flat() : []))].map((s) => s.sections || s).flat();
/** Tutti i testi di una sezione nelle due parti, con i valori delle verifiche. */
function texts(s) {
  const out = [];
  for (const p of ['slu', 'sle']) { const R = verify(JSON.parse(JSON.stringify(s)), p); for (const q of R.all || []) { out.push({ id: q.id, ratio: q.ratio, ok: q.ok, t: [valueText(q), ...explain(q, s, R)] }); } }
  return out;
}
const NUM = /[−-]?\d[\d\u202f]*(?:,\d+)?/g, val = (t) => parseFloat(t.replace(/\u202f/g, '').replace('−', '-').replace(',', '.'));
/** Scarto ammesso: mezza unita' dell'ultima cifra scritta. */
const half = (t) => 0.5 * 10 ** -((t.split(',')[1] || '').length);

test('stessi esiti e stessi testi nelle due unità, con i soli numeri convertiti', () => {
  const all = list(); assert.ok(all.length >= 4);
  let moved = 0;
  for (const s of all) {
    const a = texts(s), b = inKg(() => texts(s));
    assert.equal(a.length, b.length);
    a.forEach((q, i) => {
      const w = b[i];
      assert.equal(w.id, q.id); assert.equal(w.ratio, q.ratio); assert.equal(w.ok, q.ok); assert.equal(w.t.length, q.t.length);
      q.t.forEach((t, j) => {
        const u = w.t[j], x = t.match(NUM) || [], y = u.match(NUM) || [], bare = (z) => z.replace(NUM, '#').replace(/kg\/cm(²|\^\{#\})/g, 'MPa').replace(/kgm/g, 'kNm').replace(/\bkg\b/g, 'kN');
        assert.equal(bare(u), bare(t).replace(/kg\/cm(²|\^\{#\})/g, 'MPa'), `${t}\n${u}`);
        // l'apice di cm^{2} aggiunge un numero: si toglie prima del confronto
        const yy = (u.replace(/kg\/cm(²|\^\{2\})/g, 'MPa').match(NUM) || []);
        assert.equal(yy.length, x.length, `${t}\n${u}`);
        const units = [...t.matchAll(/[−-]?\d[\d\u202f]*(?:,\d+)?(?= ?(kNm|kN|MPa)?)/g)].map((m) => m[1]);
        x.forEach((n, k) => {
          const v = val(n), z = val(yy[k]);
          if (n === yy[k]) { assert.ok(!units[k] || v === 0, `${n} non convertito in\n${t}\n${u}`); return; }
          const ok = [1000 / KGF, 100 / KGF].some((f) => Math.abs(z - v * f) <= half(n) * f + half(yy[k]) + 1e-9);
          assert.ok(ok, `${n} e ${yy[k]} in\n${t}\n${u}`); moved++;
        });
      });
    });
  }
  assert.ok(moved > 60, `numeri convertiti: ${moved}`);
});

test('tabelle incollate: le unità scritte valgono più di quelle scelte in alto', () => {
  const read = (t, info = {}) => loadsFromTable(splitTable(t), info), plain = 'Nome\tN\tMx\nA\t1000\t500', both = (t, N, Mx) => { for (const f of [(g) => g(), inKg]) { const [q] = f(() => read(t)); near(q.N, N); near(q.Mx, Mx); } };
  let [q] = read(plain); assert.equal(q.N, 1000); assert.equal(q.Mx, 500);
  [q] = inKg(() => read(plain)); near(q.N, KGF); near(q.Mx, KGF / 2);
  both('Nome\tN [kN]\tMx [kNm]\nA\t100\t50', 100, 50);
  both('Nome\tN [kg]\tMx [kgm]\nA\t1000\t500', KGF, KGF / 2);
  both('Nome\tN (t)\tMx (t·m)\nA\t10\t5', 10 * KGF, 5 * KGF);
  both('Nome\tN [kg]\tMx [kg cm]\nA\t1000\t50000', KGF, KGF / 2);
  both('Nome\tN [kg]\tMx\nA\t1000\t500', KGF, KGF / 2);                  // colonna senza unita': la stessa forza con i metri
  both('Combo\tN\tMx\n\tKgf\tKgf-m\nA\t1000\t500', KGF, KGF / 2);       // unita' nella riga sotto, come in SAP2000
  both('Nome\tN [N]\tMx [N·mm]\nA\t300000\t1e8', 300, 100);
  // «(N)» e la riga dei simboli non sono unita'
  [q] = read('Sforzo normale (N)\tMx\n100\t50'); assert.equal(q.N, 100);
  [q] = read('Combo\tN\tMx\n\tN\tMx\nA\t100\t50'); assert.equal(q.N, 100);
  const info = {}; read('Nome\tN [t]\tMx [tm]\nA\t1\t1', info); assert.deepEqual(info.units, ['t', 'tm']);
  assert.equal(readUnit('kip'), null); assert.equal(readUnit(''), null);
  assert.deepEqual(loadsFromCells(splitTable('100\t20\n200\t30'), 2), [{ N: 100, Mx: 20 }, { N: 200, Mx: 30 }]);
  inKg(() => { const [c] = loadsFromCells(splitTable('1000\t500\n1\t1'), 2); near(c.N, KGF); near(c.Mx, KGF / 2); });
});

test('esportare e rileggere non cambia le sollecitazioni, nemmeno cambiando unità in mezzo', () => {
  const l = { N: 812.37, Mx: -45.6, My: 12.25, Vy: 0, Vx: 0, T: 0 };
  const table = () => [loadHead(), ['A', 'SLU', ...shownLoads(l)]];
  assert.deepEqual(loadHead(), ['Nome', 'Tipo', 'N [kN]', 'Mx [kNm]', 'My [kNm]', 'Vy [kN]', 'Vx [kN]', 'T [kNm]']); assert.deepEqual(shownLoads(l), [812.37, -45.6, 12.25, 0, 0, 0]);
  const kg = inKg(table), [a] = loadsFromTable(kg), [b] = inKg(() => loadsFromTable(table()));
  assert.equal(kg[0][2], 'N [kg]');
  for (const q of [a, b]) for (const k of ['N', 'Mx', 'My']) near(q[k], l[k]);
});
