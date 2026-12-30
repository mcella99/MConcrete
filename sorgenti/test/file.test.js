// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Lettura e scrittura dei file: progetto, .slu originali, DXF, Excel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newProject, parseProject, serializeProject, sectionFromSlu, TEMPLATES, EXAMPLES } from '../src/app/project.js';
import { CASES } from './casi.js';
import { analyze, resistances } from '../src/app/analysis.js';
import { parseDxf, dxfToSection, writeDxf, guessUnit } from '../src/io/dxf.js';
import { openXlsx, writeXlsx } from '../src/io/xlsx.js';
import { polygonProps, orientContours } from '../src/engine/geometry.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../VCASLU/Support');
const skip = !fs.existsSync(path.join(dir, 'Pilastro40x40.slu'));
const near = (v, ref, pct, msg) => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100, `${msg}: ${v} invece di ${ref} (tolleranza ${pct}%)`);
const slu = (f) => sectionFromSlu(new TextDecoder('windows-1252').decode(fs.readFileSync(path.join(dir, f))), f).section;

test('modelli ed esempi: si calcolano e quelli pronti sono verificati', () => {
  for (const t of [...TEMPLATES, ...EXAMPLES, ...CASES]) { const R = analyze(t.make()); assert.deepEqual(R.errors, [], t.id); assert.ok(R.loads.length, t.id); assert.equal(R.ok, !t.fails, `${t.id}: ${(R.failed || []).map((q) => q.label + ' ' + q.value + ' ' + q.limit)}`); }
});

test('progetto: salva e riapre senza perdite', () => {
  const p = newProject([...TEMPLATES, ...EXAMPLES, ...CASES].map((t) => t.make())), q = parseProject(serializeProject(p)), strip = (s) => { const { id, ...r } = s; return r; };
  assert.deepEqual(q.sections.map(strip), p.sections.map(strip));
  assert.throws(() => parseProject('{"a":1}'), /non è un progetto/); assert.throws(() => parseProject('pippo'), /leggibile/);
});

test('i file .slu originali diventano sezioni modificabili con gli stessi risultati', { skip }, () => {
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.slu'))) { const R = analyze(slu(f)); assert.deepEqual(R.errors, [], f); assert.ok(R.loads.length, f); }
  near(resistances(analyze(slu('Pilastro40x40.slu')), 0).xp.M, 247.1, 0.1, 'pilastro 40x40');      // i 452 mm2 del file diventano φ24 (452,4)
  near(resistances(analyze(slu('OttagonoCavo.slu')), 0).xp.M, 293.7, 0.1, 'ottagono cavo');
  near(resistances(analyze(slu('Sezcava.slu')), 0).xp.M, 3963, 0.1, 'sezione cava');
  // la guida usa materiali diversi da quelli salvati nel file
  const pc = slu('PreComp-Tinfinito.slu'); pc.concrete.fcd = 25.5; pc.steel.fyd = 391.3; pc.steel.eud = 0.0675;
  near(resistances(analyze(pc), 0).xp.M, 2273, 0.2, 'precompressa');
  const p = analyze(slu('Pali.slu')); near(Math.min(...p.loads[0].el.barStress), -6.049, 0.15, 'palificata');      // 70600 mm2 diventano φ300 (70686)
  const k = analyze(slu('Plinto.slu')).loads.find((l) => l.el); near(k.el.sigC, -0.2888, 0.1, 'plinto');
});

test('DXF: scrive e rilegge la sezione con le barre', () => {
  const R = analyze(CASES.find((t) => t.id === 'tee').make());
  const txt = writeDxf({ contours: R.contours, bars: R.bars, tendons: [], paths: R.reb.paths, dims: [{ x1: -400, y1: -250, x2: 400, y2: -250, off: -80, text: '80' }], notes: [{ x: 0, y: 300, t: '6φ16' }] });
  const d = parseDxf(txt); assert.equal(d.unit ?? guessUnit(d), 1); assert.ok(!/INSUNITS/.test(txt), 'solo variabili del formato R12');
  const small = (k) => ({ loops: [{ pts: [[0, 0], [300 / k, 0], [300 / k, 500 / k], [0, 500 / k]] }], circles: [] }); assert.deepEqual([1, 10, 1000].map((k) => guessUnit(small(k))), [1, 10, 1000]);
  const s = dxfToSection(d, { unit: 1, section: 'SEZIONE', bars: 'ARMATURE' });
  near(polygonProps(orientContours(s.contours)).A, R.props.A, 0.001, 'area'); assert.equal(s.bars.length, R.bars.length); assert.equal(s.bars[0].phi, 16);
});

test('DXF: linee sciolte, archi, polilinee con archi e unita in cm', () => {
  const E = (...a) => a.join('\n');
  const t = E('0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '5', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    ...[[0, 0, 40, 0], [40, 30, 40, 0], [40, 30, 0, 30], [0, 0, 0, 30]].flatMap(([a, b, c, d]) => ['0', 'LINE', '8', 'CLS', '10', a, '20', b, '11', c, '21', d]),
    '0', 'LWPOLYLINE', '8', 'FORO', '90', '2', '70', '1', '10', '15', '20', '15', '42', '1', '10', '25', '20', '15', '42', '1',
    '0', 'CIRCLE', '8', 'FERRI', '10', '4', '20', '4', '40', '0.8', '0', 'ENDSEC', '0', 'EOF');
  const d = parseDxf(t); assert.equal(d.unit, 10); assert.equal(d.loops.length, 2);
  const s = dxfToSection(d, { unit: d.unit, section: '*', bars: 'FERRI' });
  near(polygonProps(orientContours(s.contours)).A, 400 * 300 - Math.PI * 50 * 50, 0.2, 'area con foro circolare'); assert.deepEqual(s.bars, [{ x: -160, y: -110, phi: 16 }]);
});

test('Excel: scrive e rilegge un foglio', async () => {
  const b = await writeXlsx([{ name: 'Prova', rows: [['Nome', 'N'], ['à è <b> & "x"', 12.5], ['', -3]] }, { name: 'Altro', rows: [['a']] }]);
  const x = await openXlsx(b), rows = []; assert.deepEqual(x.sheets.map((s) => s.name), ['Prova', 'Altro']);
  await x.readSheet(x.sheets[0], (c) => { rows.push(c); }); assert.equal(rows[1][0], 'à è <b> & "x"'); assert.equal(rows[1][1], 12.5); assert.equal(rows[2][1], -3);
});

test('i progetti salvati quando il programma si chiamava ArmaSLU si aprono ancora', () => {
  const p = newProject([EXAMPLES[0].make()]), text = serializeProject(p); assert.equal(JSON.parse(text).app, 'MConcrete');
  const old = JSON.stringify({ ...JSON.parse(text), app: 'ArmaSLU' });
  const same = (t) => parseProject(t).sections.map((q) => ({ ...q, id: 0 }));            // l'identificativo cambia a ogni lettura
  assert.deepEqual(same(old), same(text));
  assert.throws(() => parseProject(text.replace('"MConcrete"', '"Altro"')), /non è un progetto MConcrete/);
});
