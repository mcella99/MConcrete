// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Descrizione della sezione cosi' come la vede chi usa il programma.
// Lunghezze in mm, sollecitazioni in kN e kNm (convenzioni: N > 0 compressione,
// Mx > 0 comprime il lembo superiore, My > 0 comprime il lembo destro).

import { makeConcrete, makeSteel, concreteClass, STEEL_GRADES } from '../engine/materials.js';
import { newRuns } from './runs.js';
import { shapeContours, stackedTrapezoids, polygonProps, orientContours, shapeLabel, circle } from '../engine/geometry.js';

export const FORMAT = 3;

/** Forme parametriche: [chiave, etichetta, simbolo]. */
export const SHAPES = {
  rect: { label: 'Rettangolare', params: [['b', 'Base', 'b'], ['h', 'Altezza', 'h']] },
  tee: { label: 'A T', params: [['bf', 'Larghezza ala', 'b_f'], ['hf', 'Spessore ala', 'h_f'], ['bw', 'Larghezza anima', 'b_w'], ['h', 'Altezza', 'h']] },
  ell: { label: 'A L', params: [['bf', 'Larghezza ala', 'b_f'], ['hf', 'Spessore ala', 'h_f'], ['bw', 'Larghezza anima', 'b_w'], ['h', 'Altezza', 'h']] },
  dt: { label: 'Doppio T', params: [['bs', 'Ala superiore', 'b_s'], ['hs', 'Spessore sup.', 'h_s'], ['bw', 'Anima', 'b_w'], ['bi', 'Ala inferiore', 'b_i'], ['hi', 'Spessore inf.', 'h_i'], ['h', 'Altezza', 'h']] },
  box: { label: 'Scatolare', params: [['b', 'Base', 'b'], ['h', 'Altezza', 'h'], ['tb', 'Spessore pareti', 't_b'], ['th', 'Spessore solette', 't_h']] },
  circ: { label: 'Circolare', params: [['D', 'Diametro', 'D'], ['Di', 'Diametro interno', 'D_i']] },
  regpoly: { label: 'Poligono regolare', params: [['R', 'Raggio esterno', 'R'], ['Ri', 'Raggio interno', 'R_i'], ['nv', 'Numero di lati', 'n']] },
  trap: { label: 'Trapezi sovrapposti', params: [] },
  poly: { label: 'Per coordinate', params: [] },
};

export const LOAD_TYPES = {
  SLU: { label: 'SLU', long: 'Stato limite ultimo (fondamentale)', uls: true },
  SLV: { label: 'SLV', long: 'Sismica (salvaguardia della vita)', uls: true },
  ECC: { label: 'Ecc.', long: 'Eccezionale (coefficienti dei materiali unitari)', uls: true },
  RARA: { label: 'Rara', long: 'Esercizio, combinazione caratteristica' },
  FREQ: { label: 'Freq.', long: 'Esercizio, combinazione frequente' },
  QP: { label: 'Q.p.', long: 'Esercizio, combinazione quasi permanente' },
};

/** Combinazione di esercizio: sta nella parte «SLE», le altre nella parte «Sezione SLU». */
export const isService = (l) => !(LOAD_TYPES[l.type] || LOAD_TYPES.SLU).uls;
/** Combinazione di una voce chiusa (lock, vedi scope.js): resta nel progetto senza verifica. */
export const skipLoad = (l, lock = {}) => !!((lock.seismic && l.type === 'SLV') || (lock.service && isService(l)));

/**
 * I tre tipi di verifica a flessione. use = componenti scritte da chi usa il programma (M = il solo momento attorno
 * all'asse scelto); le altre valgono zero. elem = elemento a cui il tipo si riferisce di solito.
 */
export const KINDS = {
  retta: { label: 'Flessione retta', elem: 'trave', use: ['M'], check: 'Resistenza a flessione retta' },
  presso: { label: 'Pressoflessione retta', elem: 'pilastro', use: ['N', 'M'], check: 'Resistenza a pressoflessione retta' },
  deviata: { label: 'Pressoflessione deviata', elem: 'pilastro', use: ['N', 'Mx', 'My'], check: 'Resistenza a pressoflessione deviata' },
};

const SHAPE_DEFAULTS = {
  rect: { type: 'rect', b: 300, h: 500 },
  tee: { type: 'tee', bf: 800, hf: 200, bw: 300, h: 500 },
  ell: { type: 'ell', bf: 600, hf: 200, bw: 300, h: 500, mirror: false },
  dt: { type: 'dt', bs: 500, hs: 150, bw: 180, bi: 500, hi: 200, h: 1000 },
  box: { type: 'box', b: 1000, h: 700, tb: 150, th: 150 },
  circ: { type: 'circ', D: 500, Di: 0 },
  regpoly: { type: 'regpoly', R: 300, Ri: 0, nv: 8 },
  trap: { type: 'trap', rows: [[600, 600, 150], [600, 300, 100], [300, 300, 350]] },
  poly: { type: 'poly', contours: [[[0, 0], [300, 0], [300, 250], [600, 250], [600, 500], [0, 500]]] },
};
export const defaultShape = (type) => JSON.parse(JSON.stringify(SHAPE_DEFAULTS[type]));

// ---------------------------------------------------------------- dati ancora da scrivere
// In una sezione nuova le misure le decide chi usa il programma: null = casella vuota, da scrivere. Zero e' invece un
// valore scelto (nessuna barra, nessuna staffa), e un campo assente in un file di versioni precedenti non conta.

/** Forma con le misure da scrivere; di quella precedente, o, restano le misure gia' scritte. */
export function blankShape(type, o = {}) {
  const g = defaultShape(type);
  for (const [k] of SHAPES[type].params) g[k] = o[k] > 0 ? o[k] : k === 'Di' || k === 'Ri' ? 0 : null;
  if (g.bw === null && o.type === 'rect') g.bw = o.b;
  if (type === 'rect' && o.bw > 0) g.b = o.bw;
  if (type === 'trap') g.rows = [];
  if (type === 'poly') g.contours = [[]];
  return g;
}
/** Strati superiore e inferiore da scrivere. */
export const blankLayers = () => ['top', 'bottom'].map((pos) => ({ pos, n: null, phi: null }));

const shapeGaps = (g) => SHAPES[g.type].params.filter(([k]) => g[k] === null).map(([, n]) => n.toLowerCase());
/** Forma con misure mancanti, o contorno ancora senza vertici. */
export const unfinished = (g) => shapeGaps(g).length > 0 || (g.type === 'trap' && (!g.rows.length || g.rows.some((r) => r.includes(null)))) || (g.type === 'poly' && g.contours.every((c) => !c.length));
const listOf = (a) => a.join(', ').replace(/, (?=[^,]*$)/, ' e ');

/** Strato scritto a meta'. */
export const halfLayer = (l) => !(l.As > 0) && ((l.n > 0 && l.phi === null) || (l.n === null && l.phi > 0) || (l.pos === 'y' && l.y === null && l.n > 0));

/** Che cosa manca alle armature, o null. Una riga lasciata del tutto vuota non conta, se ce n'e' almeno un'altra completa. */
function barsLeft(b) {
  const need = (list) => { const l = list.filter(([v]) => v === null).map(([, n]) => n); return l.length ? `Armature: scrivi ${listOf(l)}.` : null; };
  if (b.mode === 'perimeter') {
    const p = b.perimeter, q = p.low, at = q ? 'sopra' : 'sopra e sotto', row = (r, n, t) => [[n, `quante barre ${t}`], [r.phiC, `il diametro degli spigoli${q ? ' ' + t : ''}`], [n === 2 ? 0 : r.phiB, `il diametro delle barre interne ${t}`]];
    const list = [...row(p, p.nb, at), ...(q ? row(q, q.n, 'sotto') : []), [p.nh, 'quante barre sui fianchi'], [p.nh === 2 ? 0 : p.phiH, 'il diametro sui fianchi']];
    return list.every(([v]) => v === null) ? 'Armature: scrivi quante barre su ogni lato e i diametri.' : need(list);
  }
  if (b.mode === 'ring') return need([[b.ring.n, 'il numero di barre'], [b.ring.phi, 'il diametro']]);
  if (b.mode === 'contour') return need([[b.contour.phi, 'il diametro'], [b.contour.step, 'il passo massimo']]);
  if (b.mode !== 'layers') return null;
  const at = { top: 'superiore', bottom: 'inferiore', side: 'di parete', y: 'a quota d' }, rows = b.layers.filter((l) => !(l.As > 0));
  const half = rows.find(halfLayer);
  if (half) return `Armatura ${at[half.pos]}: ${half.phi === null ? 'manca il diametro' : half.n === null ? 'manca il numero di barre' : 'manca la quota d'}.`;
  return rows.some((l) => l.n === null) && !b.layers.some((l) => l.As > 0 || l.n > 0) ? 'Scrivi le armature: numero di barre e diametro.' : null;
}

/** Dati ancora da scrivere, nell'ordine in cui si incontrano: [{ id, text }]. Finche' ce ne sono la verifica non ha un esito. */
export function todo(s) {
  const out = [], g = s.shape, st = s.stirrups, put = (id, text) => { if (text) out.push({ id, text }); };
  if (s.opts.onlyBars) return out;
  if (unfinished(g)) put('shape', shapeErrors(s)[0]);
  put('bars', barsLeft(s.bars));
  if (s.cover === null && (s.bars.mode !== 'free' || st.phi > 0)) put('cover', 'Scrivi il copriferro netto: serve a mettere le barre al loro posto.');
  if (st.phi > 0) put('stirrups', st.s === null ? 'Scrivi il passo delle staffe.' : st.sc === null && (s.member.cd === 'A' || s.member.cd === 'B') ? 'Scrivi il passo delle staffe in zona dissipativa.' : null);
  return out;
}

/**
 * Cambia la forma della sezione conservando le quote che hanno lo stesso significato. Passando alle
 * coordinate (o ai trapezi) si parte dal contorno attuale; free = barre attuali per coordinate.
 */
export function changeShape(s, type, free = []) {
  const o = s.shape, from = o.type;
  if (from === type) return s;
  if (unfinished(o)) {                                              // sezione nuova: le misure restano da scrivere
    const modes = barModes(type); s.shape = blankShape(type, o);
    if (!modes.includes(s.bars.mode)) s.bars.mode = modes[0];
    if (!s.bars.layers.length) s.bars.layers = blankLayers();
    s.bars.layers = flangeLayers(s.bars.layers, type);
    return s;
  }
  const g = defaultShape(type), H = o.h || o.D || (o.R ? 2 * o.R : 0), W = o.b || o.bf || o.bs || o.D || (o.R ? 2 * o.R : 0), web = o.bw || (from === 'rect' ? o.b : 0), r = (v) => Math.round(v * 10) / 10;
  if (type === 'poly' || type === 'trap') {
    const rows = from === 'rect' ? [[o.b, o.b, o.h]] : from === 'tee' ? [[o.bf, o.bf, o.hf], [o.bw, o.bw, o.h - o.hf]] : from === 'dt' ? [[o.bs, o.bs, o.hs], [o.bw, o.bw, o.h - o.hs - o.hi], [o.bi, o.bi, o.hi]] : null;
    let keep = true;
    if (type === 'poly' && !shapeErrors(s).length && !s.opts.onlyBars) g.contours = (from === 'circ' ? circle(o.D, o.Di || 0, 72) : sectionContours(s)).map((c) => c.map(([x, y]) => [r(x), r(y)]));
    else if (type === 'trap' && rows) g.rows = rows; else keep = false;
    s.shape = g;
    if (keep && free.length) { s.bars.free = free; s.bars.mode = 'free'; } else s.bars.mode = 'contour';
    return s;
  }
  if (type === 'rect') { if (web) g.b = web; else if (W) g.b = W; if (H) g.h = H; }
  if (type === 'tee' || type === 'ell') { if (web) g.bw = web; if (H) g.h = H; g.bf = Math.max(from === 'tee' || from === 'ell' ? o.bf : 0, g.bw + (type === 'tee' ? 500 : 300)); if (o.hf) g.hf = o.hf; g.hf = Math.min(g.hf, r(g.h * 0.6)); }
  if (type === 'circ') g.D = from === 'regpoly' ? 2 * o.R : Math.max(250, Math.min(W || g.D, H || g.D));
  if (type === 'regpoly') g.R = from === 'circ' ? o.D / 2 : g.R;
  s.shape = g;
  const modes = barModes(type);
  if (s.bars.mode === 'free' || !modes.includes(s.bars.mode)) s.bars.mode = modes[0];
  if (s.bars.mode === 'layers') {
    s.bars.layers = s.bars.layers.filter((l) => l.pos !== 'y' || l.y < (g.h || 0));
    if (!s.bars.layers.length) s.bars.layers = [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 4, phi: 16 }];
    s.bars.layers = flangeLayers(s.bars.layers, type);
  }
  return s;
}
/** Nel doppio T gli strati si distribuiscono sull'ala, nelle altre forme nell'anima. */
const flangeLayers = (list, type) => (type === 'dt' ? list.map((l) => (l.pos === 'side' ? l : { ...l, zone: 'ala' })) : list.map(({ zone, ...l }) => l));

/** Modi di armatura ammessi per ciascuna forma; il primo e' quello proposto. */
export function barModes(type) {
  if (type === 'rect') return ['layers', 'perimeter', 'free'];
  if (type === 'tee' || type === 'ell' || type === 'dt') return ['layers', 'contour', 'free'];
  if (type === 'circ' || type === 'regpoly') return ['ring', 'free'];
  if (type === 'box') return ['contour', 'layers', 'free'];
  return ['contour', 'free'];
}

export const BAR_MODE_LABEL = {
  layers: 'A strati', perimeter: 'Sui quattro lati', ring: 'In cerchio', contour: 'Lungo il contorno', free: 'Per coordinate',
};

const BASE = {
  name: 'Sezione',
  notes: '',
  kind: null, axis: 'x',
  shape: SHAPE_DEFAULTS.rect,
  concrete: { cls: 'C25/30', fck: 25, gammaC: 1.5, alphaCC: 0.85, existing: false, fcm: 28, FC: 1.2, fcd: null, ec2: null, ecu: null },
  steel: { name: 'B450C', fyk: 450, ftk: 540, euk: 0.075, k: 1.15, Es: 200000, gammaS: 1.15, law: 'epp', existing: false, FC: 1.2, fyd: null, eud: null },
  tendonSteel: { name: 'Trefolo', fyk: 1620, ftk: 1860, Es: 200000, gammaS: 1.15, fyd: null, eud: 0.01 },
  cover: 30,
  bars: {
    mode: 'layers',
    layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 4, phi: 16 }],
    perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18, low: null },
    ring: { n: 8, phi: 20, dc: null },
    contour: { phi: 16, step: 200 },
    free: [],
  },
  tendons: [],
  stirrups: { phi: 8, s: 150, sc: 100, legsY: 2, legsX: 2, tiesB: 0, tiesH: 0, inner: null, spiral: false, runs: null },
  loads: [{ name: 'SLU 1', type: 'SLU', N: 0, Mx: 100, My: 0, Vy: 80, Vx: 0, T: 0 }],
  sel: 0,
  opts: {
    ref: 'baricentro', xN: 0, yN: 0, path: 'N', nMode: 'unico', nHom: 15, nP: 6, EsE: 210000, rh: 75, t0: 30, phiFrom: 'tab', phiC: null, eshC: null, env: 'ordinarie', kt: 0.4, cotMin: 1, cotMax: 2.5,
    gammaQ: 1.5, onlyBars: false, tension: false, dg: 20, details: true, net: true, crackNtc: true, plate: false, life: 50, coverTol: 10,
  },
  member: {
    type: 'trave', len: null, cd: 'statico', base: false, zone: true, lp: 3000, cantilever: false, L0x: 0, L0y: 0, second: 'curvatura', phiEf: 0,
    q0: 3.9, T1: null, TC: null, Vg: 0, sle: true, defl: null,
  },
};

/**
 * Dati della freccia, in s.member.defl (null = non richiesta). ends = vincoli (vedi deflection.js); span = luce di calcolo, null = la
 * lunghezza della trave. Carichi in kN/m: g1 altri permanenti strutturali, g2 permanenti portati, q variabili; psi = psi2.
 * self = si aggiunge il peso proprio; walls = tramezzi o finiture fragili; twice = nello sbalzo la luce del limite e' il doppio.
 */
export const newDeflection = () => ({ ends: 'aa', span: null, self: true, g1: null, g2: null, q: null, psi: 0.3, walls: false, twice: false });

const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);

/** Completa con i valori predefiniti cio' che manca (file di versioni precedenti, importazioni). */
function merge(base, over) {
  const out = clone(base);
  for (const k of Object.keys(over || {})) {
    if (over[k] === undefined) continue;
    out[k] = isObj(out[k]) && isObj(over[k]) && k !== 'shape' ? merge(out[k], over[k]) : clone(over[k]);
  }
  return out;
}

export function makeSection(over = {}) {
  const s = merge(BASE, over);
  const modes = barModes(s.shape.type);
  if (!modes.includes(s.bars.mode)) s.bars.mode = modes[0];
  if (!s.loads.length) s.loads = [{ name: 'SLU 1', type: 'SLU', N: 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0 }];
  s.loads = s.loads.map((l) => ({ name: '', type: 'SLU', N: 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0, ...l }));
  // fino alla 1.15.0 la traslazione del momento era una sola scelta per tutte le combinazioni
  if (s.opts.shift) for (const l of s.loads) if (!isService(l)) l.mid = true;
  delete s.opts.shift;
  s.sel = Math.min(Math.max(0, s.sel | 0), s.loads.length - 1);
  if (!Object.hasOwn(KINDS, s.kind)) s.kind = null;
  if (s.axis !== 'y') s.axis = 'x';
  if (s.member.defl) s.member.defl = { ...newDeflection(), ...s.member.defl };
  // un tratto scritto a meta' in un file prende i dati del centro
  const st = s.stirrups, r = st.runs;
  if (r) { const d = newRuns(st).a; st.runs = { same: r.same !== false, a: { ...d, ...r.a }, b: { ...d, ...(r.b || r.a) } }; } else st.runs = null;
  return s;
}

// ---------------------------------------------------------------- tipo di verifica

/** Tipo piu' semplice che contiene tutte le combinazioni: { id, axis }. */
function smallestKind(loads, axis = 'x') {
  const any = (k) => loads.some((l) => l[k]), x = any('Mx'), y = any('My');
  if (x && y) return { id: 'deviata', axis };
  return { id: any('N') ? 'presso' : 'retta', axis: x ? 'x' : y ? 'y' : axis };
}

/**
 * Tipo di verifica della sezione: { id, axis, label, check, off, auto }. off = componenti che il tipo pone uguali a
 * zero. Se il tipo non e' stato scelto (file di versioni precedenti, .slu) si ricava dalle combinazioni, e allora
 * non esclude nulla.
 */
export function kindOf(s) {
  const auto = !Object.hasOwn(KINDS, s.kind), q = auto ? smallestKind(s.loads, s.axis) : { id: s.kind, axis: s.axis === 'y' ? 'y' : 'x' };
  const off = s.opts.onlyBars || q.id === 'deviata' ? [] : [...(q.id === 'retta' ? ['N'] : []), q.axis === 'x' ? 'My' : 'Mx'];
  return { ...q, auto, off, label: KINDS[q.id].label, check: KINDS[q.id].check };
}

/** Combinazioni con cui si calcola: le componenti escluse dal tipo valgono zero. */
export function usedLoads(s, k = kindOf(s)) {
  return s.loads.some((l) => k.off.some((c) => l[c])) ? s.loads.map((l) => (k.off.some((c) => l[c]) ? { ...l, ...Object.fromEntries(k.off.map((c) => [c, 0])) } : l)) : s.loads;
}

/** Valori scritti ma esclusi dal tipo: [{ c, max }], con max il valore piu' grande in modulo. */
export const leftOut = (s, k = kindOf(s)) => k.off.map((c) => ({ c, max: s.loads.reduce((m, l) => (Math.abs(l[c]) > Math.abs(m) ? l[c] : m), 0) })).filter((q) => q.max);

/** Fissa il tipo di una sezione aperta nel programma, perche' non cambi mentre si scrivono i numeri. */
export function fixKind(s) { const k = kindOf(s); s.kind = k.id; s.axis = k.axis; return s; }

/** Sceglie il tipo. Trave e pilastro seguono il tipo, «Solo sezione» resta; i valori scritti non si perdono. */
export function setKind(s, id) {
  const now = kindOf(s), only = smallestKind(s.loads, now.axis);
  s.kind = id; s.axis = now.id === 'deviata' && only.id !== 'deviata' ? only.axis : now.axis;
  if (s.member.type !== 'generica') s.member.type = KINDS[id].elem;
  return s;
}

/** Allarga il tipo quando arrivano combinazioni che non ci stanno; restituisce true se e' cambiato. */
export function widenKind(s, list) {
  const k = kindOf(s);
  if (!k.off.some((c) => list.some((l) => l[c]))) return false;
  const q = smallestKind(usedLoads(s, k).map((l, i) => (list.includes(s.loads[i]) ? s.loads[i] : l)), k.axis);
  s.kind = q.id === 'retta' ? k.id : q.id; s.axis = q.axis;
  return true;
}

/** Contorni orientati [mm] della sezione. */
export function sectionContours(s) {
  const g = s.shape;
  if (g.type === 'trap') return stackedTrapezoids(g.rows.filter((r) => r[2] > 0));
  if (g.type === 'poly') return orientContours(g.contours.filter((c) => c.length >= 3));
  return shapeContours(g);
}

/** Errori di geometria che impediscono il calcolo. */
export function shapeErrors(s) {
  const g = s.shape, e = [], gaps = shapeGaps(g), pos = (k, n) => { if (!(g[k] > 0) && g[k] !== null) e.push(`${n} deve essere maggiore di zero.`); };
  for (const [k, n] of SHAPES[g.type].params) if (k !== 'Di' && k !== 'Ri') pos(k, n);
  if (gaps.length) return [gaps.length > 1 ? `Scrivi le misure: ${listOf(gaps)}.` : `Manca una misura: ${gaps[0]}.`, ...e];
  if (g.type === 'tee' || g.type === 'ell') {
    if (g.bw > g.bf) e.push("L'anima è più larga dell'ala.");
    if (g.hf >= g.h) e.push("L'ala è più spessa dell'altezza totale.");
  }
  if (g.type === 'dt' && g.hs + g.hi >= g.h) e.push("Le due ali insieme superano l'altezza totale.");
  if (g.type === 'dt' && (g.bw > g.bs || g.bw > g.bi)) e.push("L'anima è più larga di un'ala.");
  if (g.type === 'box' && (2 * g.tb >= g.b || 2 * g.th >= g.h)) e.push('Gli spessori delle pareti riempiono la sezione.');
  if (g.type === 'circ' && g.Di >= g.D) e.push('Il diametro interno deve essere minore di quello esterno.');
  if (g.type === 'regpoly') {
    if (g.nv < 3) e.push('Il poligono deve avere almeno tre lati.');
    if (g.Ri >= g.R) e.push('Il raggio interno deve essere minore di quello esterno.');
  }
  if (g.type === 'trap' && g.rows.some((r) => r.includes(null))) e.push('Completa le misure dei trapezi.');
  else if (g.type === 'trap' && !g.rows.some((r) => r[2] > 0 && Math.max(r[0], r[1]) > 0)) e.push('Inserisci almeno un trapezio.');
  if (g.type === 'poly' && !s.opts.onlyBars) {
    const cs = g.contours.filter((c) => c.length >= 3);
    if (!cs.length) e.push('Inserisci almeno tre vertici.');
    else if (Math.abs(polygonProps(orientContours(cs)).A) < 1) e.push('Il contorno ha area nulla.');
  }
  return e;
}

/** Materiali di progetto; accidental = combinazioni eccezionali con coefficienti unitari. */
export function materialsOf(s, accidental = false) {
  const c = s.concrete, a = s.steel, t = s.tendonSteel;
  const concrete = makeConcrete({
    name: c.existing ? 'Esistente' : c.cls, fck: c.existing ? Math.max(8, c.fcm - 8) : c.fck, fcm: c.fcm, FC: c.FC,
    mode: c.existing ? 'existing' : 'new', gammaC: accidental ? 1 : c.gammaC, alphaCC: c.alphaCC,
    fcd: accidental ? null : c.fcd, ec2: c.ec2 ?? undefined, ecu: c.ecu ?? undefined,
  });
  const steel = makeSteel({
    name: a.name, fyk: a.fyk, ftk: a.ftk, euk: a.euk, k: a.k, Es: a.Es, gammaS: accidental ? 1 : a.gammaS, law: a.law,
    mode: a.existing ? 'existing' : 'new', FC: a.FC, fym: a.fyk, fyd: accidental ? null : a.fyd, eud: a.eud ?? undefined,
  });
  const tendonSteel = makeSteel({ name: t.name, fyk: t.fyk, ftk: t.ftk, Es: t.Es, gammaS: accidental ? 1 : t.gammaS, fyd: accidental ? null : t.fyd, eud: t.eud ?? 0.01, law: 'epp' });
  return { concrete, steel, tendonSteel };
}

export function setConcreteClass(c, cls) {
  const k = concreteClass(cls);
  if (k) Object.assign(c, { cls, fck: k.fck, fcd: null, ec2: null, ecu: null });
  return c;
}

export function setSteelGrade(a, name) {
  const g = STEEL_GRADES.find((r) => r.name === name);
  if (g) Object.assign(a, { name, fyk: g.fyk, ftk: g.ftk, euk: g.euk, k: g.k, fyd: null, eud: null });
  return a;
}

/** Punto rispetto al quale sono dati i momenti. */
export function referencePoint(s, props) {
  if (s.opts.ref === 'coord') return [s.opts.xN, s.opts.yN];
  if (s.opts.ref === 'centro' || !props.A) return [(props.xmin + props.xmax) / 2, (props.ymin + props.ymax) / 2];
  return [props.xg, props.yg];
}

/** Forma e misure in una riga, in cm oppure in mm. */
export function describeShape(s, unit = 'cm') {
  const g = s.shape, k = unit === 'mm' ? 1 : 10, cm = (v) => String(Math.round(v) / k).replace('.', ',');
  if (s.opts.onlyBars) return 'Solo barre';
  if (unfinished(g)) return `${SHAPES[g.type].label}, da completare`;
  if (g.type === 'regpoly') return `Poligono di ${g.nv} lati, R ${cm(g.R)}${g.Ri > 0 ? '/' + cm(g.Ri) : ''} ${unit}`;
  if (g.type === 'trap' || g.type === 'poly') {
    const p = shapeErrors(s).length ? [] : sectionContours(s).flat();
    if (!p.length) return SHAPES[g.type].label;
    const ex = (i) => Math.max(...p.map((q) => q[i])) - Math.min(...p.map((q) => q[i]));
    return `${g.type === 'trap' ? 'A trapezi' : 'Per coordinate'}, ${cm(ex(0))}×${cm(ex(1))} ${unit}`;
  }
  return `${SHAPES[g.type].label} ${shapeLabel(g, k).replace(/^[A-Za-z]+ (?=\d)/, '')} ${unit}`;
}
