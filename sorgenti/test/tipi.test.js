// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// I tre tipi di verifica: flessione retta (N = 0), pressoflessione retta, pressoflessione deviata.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSection, kindOf, usedLoads, leftOut, fixKind, setKind, widenKind } from '../src/app/model.js';
import { analyze, resistances } from '../src/app/analysis.js';
import { designSection } from '../src/app/design.js';
import { TEMPLATES, EXAMPLES, withId, newProject, serializeProject, parseProject } from '../src/app/project.js';
import { CASES } from './casi.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} invece di ${b}`);
const load = (o) => ({ name: 'C1', type: 'SLU', N: 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0, ...o });
/** Pilastro 40x40 del menu, come sola sezione e senza lunghezza libera: niente secondo ordine ne' eccentricita' minima. */
const column = (o, loads) => { const s = CASES.find((t) => t.id === 'pilastro').make(); return makeSection({ ...s, member: { ...s.member, type: 'generica', L0x: 0, L0y: 0 }, loads: loads.map(load), ...o }); };
/** Tutte le verifiche: quelle della sezione e quelle di ogni combinazione. */
const all = (R) => [...R.checks, ...R.loads.flatMap((l) => l.items)].map((c) => [c.id, c.ratio, c.value]);

test('tipo ricavato dalle combinazioni quando non e\' stato scelto', () => {
  const k = (...l) => { const q = kindOf(column({}, l)); return `${q.id} ${q.axis} ${q.auto}`; };
  assert.equal(k({ Mx: 50 }), 'retta x true');
  assert.equal(k({ My: 50 }), 'retta y true');
  assert.equal(k({ N: 500, Mx: 50 }), 'presso x true');
  assert.equal(k({ N: 500, Mx: 50, My: 20 }), 'deviata x true');
  assert.equal(k({ N: 500, Mx: 50 }, { N: 500, My: 20 }), 'deviata x true');
  assert.equal(kindOf(makeSection({ kind: 'altro' })).auto, true);
});

test('il tipo ricavato non cambia nessun risultato', () => {
  for (const t of [...TEMPLATES, ...EXAMPLES, ...CASES]) {
    const s = t.make(), a = analyze(s), b = analyze(withId(s));
    assert.deepEqual(all(b), all(a), t.id); assert.equal(b.ratio, a.ratio);
    if (!s.opts.onlyBars) assert.ok(all(a).some(([id]) => id === 'flex'), t.id);
    assert.deepEqual(leftOut(s), []);
  }
});

test('flessione retta: N = 0 e un solo momento', () => {
  const s = column({ kind: 'retta' }, [{ N: 900, Mx: 80, My: 40, Vy: 30 }]), R = analyze(s), a = R.loads[0].flex;
  assert.deepEqual([R.loads[0].load.N, R.loads[0].load.Mx, R.loads[0].load.My, R.loads[0].load.Vy], [0, 80, 0, 30]);
  near(a.ratio, 80 / (R.sec.mrd(0, 'x', 1) / 1e6));
  assert.equal(R.loads[0].items.find((c) => c.id === 'flex').label, 'Resistenza a flessione retta');
  assert.match(R.warnings[0], /^Flessione retta: N .*900.* e M_\{y\} .*40.* non sono considerati\.$/);
  assert.equal(s.loads[0].N, 900, 'i valori scritti restano');
});

test('pressoflessione retta: la resistenza dipende da N', () => {
  const M = [0, 900, 2500].map((N) => { const R = analyze(column({ kind: 'presso' }, [{ N, Mx: 80, My: 40 }])); near(R.loads[0].flex.ratio, 80 / (R.sec.mrd(N * 1e3, 'x', 1) / 1e6)); assert.match(R.warnings[0], /non è considerato/); return resistances(R, 0).xp.M; });
  assert.ok(M[1] > 1.3 * M[0] && M[2] < M[1], M.join(' '));
});

test('pressoflessione deviata: i due momenti insieme pesano piu\' di ciascuno da solo', () => {
  const l = [{ N: 900, Mx: 80, My: 40 }], r = (k, axis) => analyze(column({ kind: k, axis }, l)).loads[0].flex.ratio, D = analyze(column({ kind: 'deviata' }, l));
  assert.ok(r('deviata') > r('presso', 'x') && r('deviata') > r('presso', 'y'));
  assert.deepEqual(D.warnings, []);
  const st = D.loads[0].flex.state; assert.ok(st.nx > 0.05 && st.ny > 0.05, 'asse neutro inclinato');
});

test('momento attorno a y', () => {
  const R = analyze(column({ kind: 'presso', axis: 'y' }, [{ N: 600, Mx: 80, My: 40 }]));
  assert.deepEqual([R.loads[0].load.Mx, R.loads[0].load.My], [0, 40]);
  near(R.loads[0].flex.ratio, 40 / (R.sec.mrd(600e3, 'y', 1) / 1e6));
});

test('sezione non simmetrica: con un solo momento l\'asse neutro e\' libero di inclinarsi', () => {
  const s = CASES.find((t) => t.id === 'coordinate').make(), R = analyze(makeSection({ ...s, kind: 'presso' })), q = resistances(R, 0), M = R.loads[0].load.Mx;
  assert.equal(R.skew, true); near(R.loads[0].flex.ratio, M / q.free.p.M, 1e-5);
  assert.ok(Math.abs(q.free.p.M - q.xp.M) > 1);
  assert.equal(analyze(column({ kind: 'presso' }, [{ N: 600, Mx: 80 }])).skew, false);
});

test('cambio di tipo: i valori restano, trave e pilastro seguono, «solo sezione» no', () => {
  const s = fixKind(CASES.find((t) => t.id === 'pilastro').make()), prima = structuredClone(s.loads);
  assert.equal(s.kind, 'deviata');
  setKind(s, 'retta'); assert.equal(s.member.type, 'trave'); assert.equal(usedLoads(s)[0].N, 0);
  setKind(s, 'deviata'); assert.equal(s.member.type, 'pilastro'); assert.deepEqual(s.loads, prima); assert.equal(usedLoads(s), s.loads);
  s.member.type = 'generica'; setKind(s, 'presso'); assert.equal(s.member.type, 'generica');
});

test('combinazioni incollate: il tipo si allarga solo se serve', () => {
  const s = fixKind(column({}, [{ Mx: 50 }])); assert.equal(s.kind, 'retta');
  const add = (o) => { const l = load(o); s.loads.push(l); return widenKind(s, [l]); };
  assert.equal(add({ Mx: 70 }), false); assert.equal(s.kind, 'retta');
  assert.equal(add({ N: 400, Mx: 70 }), true); assert.equal(s.kind, 'presso');
  assert.equal(add({ N: 400, Mx: 70, My: 10 }), true); assert.equal(s.kind, 'deviata');
  assert.deepEqual(analyze(s).warnings, []);
});

test('il tipo si salva e si rilegge; i progetti vecchi lo ricavano', () => {
  const p = newProject([column({ kind: 'retta' }, [{ N: 900, Mx: 80 }]), column({ kind: 'presso', axis: 'y' }, [{ N: 900, My: 30 }])]);
  const q = parseProject(serializeProject(p));
  assert.deepEqual(q.sections.map((s) => [s.kind, s.axis]), [['retta', 'x'], ['presso', 'y']]);
  const old = JSON.parse(serializeProject(p)); for (const s of old.sections) { delete s.kind; delete s.axis; }
  assert.deepEqual(parseProject(JSON.stringify(old)).sections.map((s) => [s.kind, s.axis]), [['presso', 'x'], ['presso', 'y']]);
});

test('progetto dell\'armatura: usa le sole componenti del tipo', async () => {
  const t = CASES.find((q) => q.id === 'trave').make(), sporca = makeSection({ ...t, kind: 'retta', loads: t.loads.map((l) => ({ ...l, N: 300, My: 60 })) }), pulita = makeSection({ ...t, kind: 'retta' });
  const [a, b] = [await designSection(sporca, {}), await designSection(pulita, {})];
  assert.deepEqual(a.solutions?.map((q) => q.As), b.solutions?.map((q) => q.As)); assert.ok(a.solutions?.length > 0);
});
