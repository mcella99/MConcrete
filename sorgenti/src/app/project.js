// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Progetto: insieme di sezioni, lettura e scrittura dei file, importazione dei .slu originali,
// modelli per le nuove sezioni ed esempi.

import { makeSection, setConcreteClass, setSteelGrade, fixKind, blankShape, blankLayers, FORMAT } from './model.js';
import { CONCRETE_CLASSES, STEEL_GRADES, BAR_DIAMETERS, barArea } from '../engine/materials.js';
import { newRuns } from './runs.js';
import { parseSlu } from '../io/slu.js';
import { UNIT } from './units.js';

let seq = 0;
export const newId = () => 's' + Date.now().toString(36) + (seq++).toString(36);
/** Sezione che entra in un progetto: riceve un identificativo e un tipo di verifica fissato. */
export const withId = (s) => fixKind({ ...s, id: newId() });

/**
 * Sezione da cui parte un progetto nuovo: misure, armature, copriferro, staffe e sollecitazioni sono da scrivere.
 * Materiali e criteri di calcolo hanno invece una scelta di partenza, che si vede e si cambia.
 */
export const emptySection = (name = 'Sezione 1') => makeSection({
  name, shape: blankShape('rect'), cover: null, stirrups: { phi: null, s: null, sc: null }, member: { lp: null }, loads: [{ name: 'SLU 1', type: 'SLU' }],
  bars: { layers: blankLayers(), perimeter: { nb: null, nh: null, phiC: null, phiB: null, phiH: null, low: null }, ring: { n: null, phi: null }, contour: { phi: null, step: null } },
});
/** Primo nome libero: Sezione 1, Sezione 2, … */
export const nextName = (sections) => { const used = new Set(sections.map((s) => s.name)); let n = 1; while (used.has(`Sezione ${n}`)) n++; return `Sezione ${n}`; };
const bare = ({ id, name, ...s }) => JSON.stringify(fixKind(makeSection(s)));
/** Vero se nella sezione non e' ancora stato scritto nulla. */
export const isEmptySection = (s) => bare(s) === bare(emptySection());

export function newProject(sections) {
  return { app: 'MConcrete', format: FORMAT, info: { title: '', author: '', notes: '' }, units: 'cm', active: 0, sections: (sections || [emptySection()]).map(withId) };
}

export function serializeProject(p) {
  const { app, info, units, active, sections } = p;
  // formato piu' alto solo se serve, perche' le versioni vecchie si fermino invece di sbagliare senza dirlo: prima della 1.15.0
  // metterebbero sotto le stesse barre di sopra (2), prima della 1.15.1 non aumenterebbero il momento di una sezione intermedia (3)
  const format = sections.some((s) => s.loads.some((l) => l.mid)) ? 3 : sections.some((s) => s.bars.mode === 'perimeter' && s.bars.perimeter.low) ? 2 : 1;
  return JSON.stringify({ app, format, info, units, active, sections: sections.map(({ id, ...s }) => s) }, null, 1);
}

/** Legge un progetto salvato; segnala con un messaggio chiaro i file che non lo sono. */
export function parseProject(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('Il file non è un progetto MConcrete leggibile.'); }
  if (!d || !['MConcrete', 'ArmaSLU'].includes(d.app) || !Array.isArray(d.sections) || !d.sections.length) throw new Error('Il file non è un progetto MConcrete.');
  if (d.format > FORMAT) throw new Error('Il file è stato creato con una versione più recente di MConcrete.');
  // i progetti salvati prima della 1.1 usavano l'area lorda: riaprendoli i risultati non devono cambiare
  const p = newProject(d.sections.map((s) => makeSection({ ...s, opts: { net: false, ...s.opts } })));
  // fino alla 1.15.0 c'era il committente: il campo non c'e' piu', quindi va nelle note, dove si vede e si puo' togliere
  const { client, ...info } = d.info || {}, who = typeof client === 'string' ? client.trim() : '';
  p.info = { ...p.info, ...info }; if (who) p.info.notes = [p.info.notes, `Committente: ${who}`].filter(Boolean).join('\n');
  p.units = d.units === 'mm' ? 'mm' : 'cm'; p.active = Math.min(Math.max(0, d.active | 0), p.sections.length - 1);
  return p;
}

// ---------------------------------------------------------------- file .slu di VcaSlu

/** Converte un file .slu di VcaSlu in una sezione modificabile. Restituisce { section, notes }. */
export function sectionFromSlu(text, fileName = '') {
  const q = parseSlu(text), notes = [], over = { name: (q.title || fileName.replace(/\.slu$/i, '') || 'Sezione').slice(0, 60), member: { type: 'generica', second: 'no' }, stirrups: { phi: 0, s: 0 }, opts: { net: false } };
  // geometria
  if (q.geom && q.geom.type !== 'regpoly') over.shape = q.geom;
  else if (q.geom) over.shape = q.geom;
  else if (q.kind === 'poly') over.shape = q.rows.length >= 3 ? { type: 'poly', contours: [q.rows] } : { type: 'poly', contours: [] };
  else over.shape = { type: 'trap', rows: q.kind === 'trap' ? q.rows : q.rows.map(([b, h]) => [b, b, h]) };
  // armature
  // il file contiene aree arrotondate: si riconoscono i diametri commerciali e i pali, il resto conserva l'area esatta
  const free = (list) => list.map((b) => { const r = Math.round(Math.sqrt((4 * b.A) / Math.PI)), tol = BAR_DIAMETERS.includes(r) ? 0.005 : r >= 100 && r % 10 === 0 ? 0.002 : 0; return { x: b.x, y: b.y, ...(Math.abs(barArea(r) - b.A) < tol * b.A ? { phi: r } : { A: b.A }) }; });
  const rectLike = ['rect', 'tee'].includes(over.shape.type);
  if (q.kind === 'circ') {
    over.bars = q.extra.length ? { mode: 'free', free: free(q.bars) } : { mode: 'ring', ring: { n: q.circ.nb, phi: q.circ.d, dc: q.circ.c } };
    over.cover = Math.max(0, q.circ.c - q.circ.d / 2);
  } else if (q.kind === 'poly') over.bars = { mode: 'free', free: free(q.bars) };
  else if (rectLike) over.bars = { mode: 'layers', layers: q.layers.map(({ As, d }) => ({ pos: 'y', y: d, As })) };
  else over.bars = { mode: 'free', free: free(q.bars) };
  if (!over.cover) over.cover = 20;
  over.tendons = q.tendons;
  // materiali
  const c = {}, a = {}, near = (v, w) => Math.abs(v - w) < 0.006 * Math.max(1, Math.abs(w)), ex = q.norm === 2, FCs = ex ? q.FCs || 1 : 1, FCc = ex ? q.FCc || 1 : 1;
  if (CONCRETE_CLASSES.some((r) => r[0] === q.concreteName)) setConcreteClass(c, q.concreteName);
  else Object.assign(c, { cls: q.concreteName, fck: 25 });
  Object.assign(c, { gammaC: q.gammaC || 1.5, alphaCC: ex ? 0.85 : q.acc || 0.85 });
  // strutture esistenti: fcd = fcm / (FC gc), senza il coefficiente acc
  if (ex) Object.assign(c, { existing: true, FC: FCc, fcm: Math.round(q.fcd * c.gammaC * FCc * 10) / 10 });
  else if (!near((c.alphaCC * c.fck) / c.gammaC, q.fcd)) c.fcd = q.fcd;
  if (Math.abs(q.ecu - 0.0035) > 1e-6 || Math.abs(q.ec2 - 0.002) > 1e-6) Object.assign(c, { ecu: q.ecu, ec2: q.ec2 });
  if (STEEL_GRADES.some((r) => r.name === q.steelName)) setSteelGrade(a, q.steelName);
  else Object.assign(a, { name: q.steelName || 'Acciaio', fyk: Math.round(q.fyd * (q.gammaS || 1.15) * FCs), ftk: Math.round(q.fyd * (q.gammaS || 1.15) * FCs * 1.1) });
  Object.assign(a, { gammaS: q.gammaS || 1.15, Es: q.Es || 200000 });
  if (ex) Object.assign(a, { existing: true, FC: FCs });
  if (!near(a.fyk / (a.gammaS * FCs), q.fyd)) a.fyd = q.fyd;
  const eudMax = 0.9 * (a.euk || 0.075);                                                  // par. 4.1.2.1.2.2
  if (q.esu && q.esu < eudMax - 1e-5) a.eud = q.esu;
  over.concrete = c; over.steel = a;
  // cavi: deformazione ultima del file, entro 0,9 Agt = 31,5 per mille (Tab. 11.3.VIII) compresa la pretensione
  const pre = Math.max(0, ...q.tendons.map((t) => t.sp)) / (q.Es || 200000);
  over.tendonSteel = { fyd: q.fpd || null, eud: Math.max(0.002, Math.floor(Math.min(q.esu || 0.01, 0.0315 - pre) * 1e4) / 1e4) };
  // sollecitazioni
  const L = [];
  if (q.N || q.Mx || q.My || !(q.Nser || q.Mxser || q.Myser)) L.push({ name: 'SLU', type: 'SLU', N: q.N || 0, Mx: q.Mx || 0, My: q.My || 0 });
  q.points.filter((p) => p.N || p.M).forEach((p, i) => L.push({ name: 'Punto ' + (i + 1), type: 'SLU', N: p.N, Mx: p.M }));
  if (q.Nser || q.Mxser || q.Myser) L.push({ name: 'Esercizio', type: 'RARA', N: q.Nser || 0, Mx: q.Mxser || 0, My: q.Myser || 0 });
  over.loads = L;
  if (q.elastic) over.sel = Math.max(0, L.findIndex((l) => l.type === 'RARA'));
  Object.assign(over.opts, { ref: { center: 'centro', centroid: 'baricentro', coords: 'coord' }[q.refMode], nHom: q.n, nP: q.np, onlyBars: !!q.onlyBars, tension: !!q.tension, gammaQ: q.gammaQ || 1.5 });
  if (q.refMode === 'coords') Object.assign(over.opts, { xN: q.ref[0], yN: q.ref[1] });
  // valori che VcaSlu 7.8 cambia da solo quando riapre il file: vanno detti, altrimenti i due programmi sembrano in disaccordo
  const R = q.reopened, it = (v) => String(Math.round(v * 100) / 100).replace('.', ','), diff = [['fcd', q.fcd / UNIT.kS, R.fcd / UNIT.kS, ' ' + UNIT.s], ['fyd', q.fyd / UNIT.kS, R.fyd / UNIT.kS, ' ' + UNIT.s], ['εsu', (a.eud || eudMax) * 1000, R.esu * 1000, '‰'], ...(q.tendons.length ? [['np', q.np, R.np, '']] : [])].filter(([, v, w]) => !near(w, v));
  if (diff.length) notes.push(`Quando riapre questo file, VcaSlu 7.8 cambia ${diff.map(([k, v, w, u]) => `${k} da ${it(v)} a ${it(w)}${u}`).join(', ')}. MConcrete usa i valori del file.`);
  if (q.L0 > 0) notes.push(`Nel file c'è una lunghezza libera di ${String(q.L0 / 1000).replace('.', ',')} m: gli effetti del secondo ordine sono in via di sviluppo.`);
  over.notes = notes.join(' ');
  return { section: makeSection(over), notes };
}

// ---------------------------------------------------------------- modelli ed esempi

/** Combinazioni di esercizio rara, frequente e quasi permanente: ogni voce [N, Mx, My]. */
/** Staffe diverse agli estremi, uguali fra loro. */
const ends = (s, a) => { const r = newRuns(s.stirrups); s.stirrups.runs = { same: true, a: { ...r.a, ...a }, b: { ...r.a, ...a } }; return s; };
const sle = (r, f, q, of = '') => [['Rara', 'RARA', r], ['Freq.', 'FREQ', f], ['Q.p.', 'QP', q]].map(([name, type, [N, Mx, My = 0]]) => ({ name: of ? `${name}, ${of}` : name, type, N, Mx, My }));

/** Trave 30×50 di 6 m con staffe a tratti, per due esempi: taglio nella parte Elementi, freccia nella parte SLE. */
const longBeam = (name, defl, service) => ends(makeSection({ name, kind: 'retta', cover: 35, bars: { layers: [{ pos: 'top', n: 4, phi: 18 }, { pos: 'bottom', n: 4, phi: 18 }] }, stirrups: { phi: 8, s: 200 }, member: { type: 'trave', len: 6000, defl }, loads: [{ name: 'Estremi', type: 'SLU', Mx: -145, Vy: 170, at: 'e' }, { name: 'Centro', type: 'SLU', Mx: 120, Vy: 105, at: 'c' }, ...service] }), { len: 1200, s: 150 });

export const TEMPLATES = [
  { id: 'trave', label: 'Trave rettangolare', hint: 'Flessione retta, 30×50 cm', shape: 'rect', make: () => makeSection({ name: 'Trave 30×50', loads: [{ name: 'SLU 1', type: 'SLU', Mx: 100 }, ...sle([0, 72], [0, 58], [0, 52])] }) },
  { id: 'spessore', label: 'Trave a spessore', hint: 'Flessione retta, 80×24 cm', shape: 'flat', make: () => makeSection({ name: 'Trave a spessore', shape: { type: 'rect', b: 800, h: 240 }, cover: 25, bars: { layers: [{ pos: 'top', n: 6, phi: 16 }, { pos: 'bottom', n: 6, phi: 16 }] }, stirrups: { phi: 8, s: 150, sc: 50, legsY: 4 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 70 }, ...sle([0, 50], [0, 40], [0, 36])] }) },
  { id: 'tee', label: 'Trave a T', hint: 'Flessione retta, ala 80×20 e anima 30×50 cm', shape: 'tee', make: () => makeSection({ name: 'Trave a T', shape: { type: 'tee', bf: 800, hf: 200, bw: 300, h: 500 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 120 }, ...sle([0, 86], [0, 70], [0, 63])] }) },
  { id: 'pilastro', label: 'Pilastro rettangolare', hint: 'Pressoflessione deviata, 40×40 cm', shape: 'perimeter', make: () => makeSection({ name: 'Pilastro 40×40', shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 200, sc: 100, tiesB: 1, tiesH: 1 }, member: { type: 'pilastro', lp: 3000, L0x: 3000, L0y: 3000 }, loads: [{ name: 'SLU 1', type: 'SLU', N: 900, Mx: 80, My: 40 }, ...sle([640, 56, 28], [570, 44, 22], [540, 39, 19])] }) },
  { id: 'circolare', label: 'Pilastro circolare', hint: 'Pressoflessione retta, Ø50 cm', shape: 'circ', make: () => makeSection({ name: 'Pilastro Ø50', shape: { type: 'circ', D: 500, Di: 0 }, bars: { mode: 'ring', ring: { n: 8, phi: 20, dc: null } }, stirrups: { phi: 8, s: 200, sc: 100 }, member: { type: 'pilastro', lp: 3000, L0x: 3000, L0y: 3000 }, loads: [{ name: 'SLU 1', type: 'SLU', N: 1000, Mx: 110 }, ...sle([710, 76], [640, 62], [610, 56])] }) },
  { id: 'coordinate', label: 'Forma qualsiasi', hint: 'Pressoflessione deviata, per coordinate', shape: 'poly', make: () => makeSection({ name: 'Sezione a L', shape: { type: 'poly', contours: [[[0, 0], [300, 0], [300, 300], [700, 300], [700, 600], [0, 600]]] }, bars: { mode: 'contour' }, member: { type: 'generica' }, loads: [{ name: 'SLU 1', type: 'SLU', N: 800, Mx: 150, My: 80 }, ...sle([570, 105, 56], [510, 84, 45], [480, 75, 40])] }) },
];

/** Esempi del programma: uno per ogni tipo di verifica. */
export const EXAMPLES = [
  { id: 'es-retta', label: 'Flessione retta: trave 30×50', hint: 'N = 0, campata e appoggio', make: () => makeSection({ name: 'Trave 30×50', kind: 'retta', cover: 35, bars: { layers: [{ pos: 'top', n: 5, phi: 18 }, { pos: 'bottom', n: 4, phi: 18 }] }, loads: [{ name: 'Campata', type: 'SLU', Mx: 120 }, { name: 'Appoggio', type: 'SLU', Mx: -145 }, ...sle([0, 86], [0, 70], [0, 63], 'campata'), ...sle([0, -104], [0, -84], [0, -76], 'appoggio')] }) },
  { id: 'es-presso', label: 'Pressoflessione retta: pilastro 40×40', hint: 'N e Mx: lo stesso momento con tre N diversi', make: () => makeSection({ name: 'Pilastro 40×40', kind: 'presso', shape: { type: 'rect', b: 400, h: 400 }, cover: 35, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 200, sc: 100, tiesB: 1, tiesH: 1 }, member: { type: 'pilastro', L0x: 3000, L0y: 3000 }, loads: [{ name: 'N minimo', type: 'SLU', N: 300, Mx: 130 }, { name: 'N medio', type: 'SLU', N: 900, Mx: 130 }, { name: 'N massimo', type: 'SLU', N: 1800, Mx: 130 }, ...sle([640, 92], [570, 74], [540, 66])] }) },
  { id: 'es-deviata', label: 'Pressoflessione deviata: pilastro 40×60', hint: 'N, Mx e My insieme', make: () => makeSection({ name: 'Pilastro 40×60', kind: 'deviata', shape: { type: 'rect', b: 400, h: 600 }, concrete: { cls: 'C28/35', fck: 28 }, cover: 35, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 20, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 180, sc: 80, tiesB: 1, tiesH: 2 }, member: { type: 'pilastro', L0x: 3000, L0y: 3000 }, loads: [{ name: 'Mx prevalente', type: 'SLU', N: 1200, Mx: 280, My: 80 }, { name: 'My prevalente', type: 'SLU', N: 650, Mx: -150, My: 140 }, { name: 'Gravitazionale', type: 'SLU', N: 1900, Mx: 60, My: 40 }, ...sle([850, 195, 55], [780, 158, 45], [750, 142, 40])] }) },
  // parte SLE con la freccia: i momenti di esercizio sono quelli degli stessi carichi, pL²/24 in campata e pL²/12 agli incastri
  { id: 'es-trave-freccia', part: 'sle', label: 'Freccia: trave 30×50 di 6 m', hint: 'Tensioni, fessure e freccia dai carichi, 3D', make: () => longBeam('Trave con freccia', { ends: 'ii', g1: 12, g2: 9, q: 17, psi: 0.3, walls: true }, [...sle([0, 63], [0, 50], [0, 45], 'campata'), ...sle([0, -125], [0, -100], [0, -90], 'incastro')]) },
  // parte Elementi: lunghezza, staffe a tratti e taglio
  { id: 'es-trave-ele', part: 'ele', label: 'Elemento: trave 30×50 con staffe a tratti', hint: 'M e V agli estremi e al centro, 3D', make: () => longBeam('Trave con staffe a tratti', null, [...sle([0, 86], [0, 70], [0, 63], 'campata'), ...sle([0, -104], [0, -84], [0, -76], 'appoggio')]) },
  { id: 'es-pilastro-ele', part: 'ele', label: 'Elemento: pilastro 40×40 con staffe a tratti', hint: 'N, M e V insieme, 3D', make: () => ends(makeSection({ name: 'Pilastro con staffe a tratti', kind: 'deviata', shape: { type: 'rect', b: 400, h: 400 }, cover: 35, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 200, tiesB: 1, tiesH: 1 }, member: { type: 'pilastro', len: 3200, L0x: 3200, L0y: 3200 }, loads: [{ name: 'N minimo', type: 'SLU', N: 500, Mx: 80, My: 40, Vy: 50, Vx: 25 }, { name: 'N massimo', type: 'SLU', N: 1200, Mx: 60, My: 30, Vy: 40, Vx: 20 }, ...sle([850, 43, 21], [700, 35, 17], [640, 32, 16])] }), { len: 600, s: 100 }) },
];
