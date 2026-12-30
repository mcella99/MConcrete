// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Analisi completa di una sezione: raccoglie in un unico risultato presso-flessione, taglio,
// torsione, esercizio, snellezza, duttilita' e dettagli costruttivi secondo NTC 2018.

import { barArea, steelMass, confinedConcrete } from '../engine/materials.js';
import { polygonProps, edgeDistance, signedArea } from '../engine/geometry.js';
import { Section, DomainGrid, ductilityCapacity, modelColumn, momentCurvatureAlong } from '../engine/section.js';
import { elasticAnalysis, sectionProperties, clipContours } from '../engine/elastic.js';
import {
  GAMMA_RD, makeCheck, shearPlain, shearTruss, circularShearSection, torsionSection, shearTorsion,
  confinementRect, confinementCirc, curvatureDuctilityDemand, requiredConfinement, slenderness, nominalCurvatureE2,
  anchorageLength, bondStrength, diagonalLimit, minimumCover, requiredStirrups,
} from '../engine/checks.js';
import { sectionContours, shapeErrors, materialsOf, referencePoint, LOAD_TYPES, kindOf, usedLoads, leftOut, todo, skipLoad, isService } from './model.js';
import { serviceStages, serviceItems, serviceRatio, crackLimit, crackHistory, curvatures, longTerm, hiddenGap } from './service.js';
import { deflectionOf, deflectionReady } from './deflection.js';
import { buildRebar, chordWidth, lowSide } from './rebar.js';
import { hasRuns, runsOf, onRun, atRun, outerTie, todoElement } from './runs.js';
import { fmt, ratioPair, sig } from './format.js';
import { sM, tM } from './units.js';

const kN = 1e3, kNm = 1e6;
/** Comportamento dissipativo: valgono i par. 7.4.4 e 7.4.6. */
export const dissipative = (mem) => mem.cd === 'A' || mem.cd === 'B';
/** Gruppi di verifiche; il primo prende il nome dal tipo scelto (flessione retta, pressoflessione retta o deviata). */
export const GROUPS = {
  flex: 'Flessione', shear: 'Taglio e torsione', capacity: 'Gerarchia delle resistenze', stress: 'Tensioni in esercizio', crack: 'Fessurazione',
  defl: 'Freccia', stab: 'Snellezza', duct: 'Duttilità e confinamento', detail: 'Limiti normativi',
};

/** Sezione del motore di calcolo e grandezze geometriche di base. */
export function buildModel(s) {
  const errors = shapeErrors(s);
  if (errors.length) return { errors };
  const onlyBars = s.opts.onlyBars;
  const contours = onlyBars ? [] : sectionContours(s);
  const reb = buildRebar(s, contours);
  // ogni tratto dell'elemento ha le sue staffe; senza tratti ce n'e' uno solo, con quelle della sezione
  const runs = onlyBars ? [] : hasRuns(s) ? runsOf(s).map((r) => ({ ...r, reb: buildRebar(atRun(s, r), contours) })) : runsOf(s).map((r) => ({ ...r, reb }));
  const props = onlyBars ? barProps(reb.bars) : polygonProps(contours);
  const ref = referencePoint(s, props);
  const tendons = (s.tendons || []).filter((t) => t.A > 0);
  const mat = materialsOf(s);
  const def = { contours, bars: reb.bars, tendons, ref, net: !!s.opts.net, ...mat };
  const sec = onlyBars ? null : new Section(def);
  return { errors, contours, reb, runs, bars: reb.bars, tendons, props, ref, mat, sec, def, onlyBars };
}

function barProps(bars) {
  const xs = bars.map((b) => b.x), ys = bars.map((b) => b.y), A = bars.reduce((t, b) => t + b.A, 0) || 1;
  return {
    A: 0, xg: bars.reduce((t, b) => t + b.A * b.x, 0) / A, yg: bars.reduce((t, b) => t + b.A * b.y, 0) / A,
    xmin: Math.min(0, ...xs), xmax: Math.max(0, ...xs), ymin: Math.min(0, ...ys), ymax: Math.max(0, ...ys), Ixx: 0, Iyy: 0, Ixy: 0, perimeter: 0,
  };
}

// ---------------------------------------------------------------- taglio

/** Larghezza resistente e altezza utile per il taglio in direzione dir; sign = lembo compresso. */
export function shearGeometry(s, m, dir, sign) {
  const g = s.shape, P = m.props, bars = m.bars, round = g.type === 'circ' || (g.type === 'regpoly' && g.nv >= 6);
  if (round) {
    const cs = g.type === 'circ' ? 1 : Math.cos(Math.PI / g.nv), D = g.type === 'circ' ? g.D : 2 * g.R * cs, Di = g.type === 'circ' ? g.Di || 0 : 2 * (g.Ri || 0);
    const rs = m.reb.rs || (bars.length ? bars.reduce((t, b) => t + Math.hypot(b.x - P.xg, b.y - P.yg), 0) / bars.length : 0.4 * D);
    const q = circularShearSection(D, rs);
    return { ...q, bw: Di > 0 ? Math.min(q.bw, D - Di) : q.bw, round: true, Asl: m.reb.As / 2, sides: D };
  }
  const k = dir, o = dir === 'y' ? 'x' : 'y';
  let lo = P[k + 'min'], hi = P[k + 'max'], web = null;
  if (dir === 'x' && (g.type === 'tee' || g.type === 'ell' || g.type === 'dt')) {      // si conta la sola anima
    const c = g.type === 'ell' ? (g.mirror ? 1 : -1) * (g.bf / 2 - g.bw / 2) : 0;
    lo = c - g.bw / 2; hi = c + g.bw / 2; web = g.h;
  }
  const H = hi - lo, near = (side) => bars.filter((b) => b[k] >= lo - 1 && b[k] <= hi + 1 && (side > 0 ? hi - b[k] : b[k] - lo) <= 0.25 * H);
  const cg = (list, def) => { const A = list.reduce((t, b) => t + b.A, 0); return A ? list.reduce((t, b) => t + b.A * b[k], 0) / A : def; };
  const ten = near(-sign), com = near(sign);
  const yt = cg(ten, sign > 0 ? lo + 0.1 * H : hi - 0.1 * H), yc = cg(com, sign > 0 ? hi - 0.1 * H : lo + 0.1 * H);
  let bw = web ?? Infinity;
  if (web == null) for (let i = 0; i <= 24; i++) bw = Math.min(bw, chordWidth(m.contours, yt + ((yc - yt) * i) / 24, k === 'y' ? 'y' : 'x'));
  return { bw, d: sign > 0 ? hi - yt : yt - lo, Asl: ten.reduce((t, b) => t + b.A, 0), eff: 1, H, sides: P[o + 'max'] - P[o + 'min'] };
}

/**
 * Altezza utile per la curvatura nominale: con barre distribuite anche lungo l'altezza vale d = h/2 + is, con
 * is raggio d'inerzia dell'armatura (EN 1992-1-1, 5.8.8.3).
 */
function curvatureDepth(s, m, dir) {
  const G = shearGeometry(s, m, dir, 1), P = m.props, lo = P[dir + 'min'], hi = P[dir + 'max'], H = hi - lo, As = m.reb.As;
  if (!As) return Math.min(G.d, H);
  const c = m.bars.reduce((t, b) => t + b.A * b[dir], 0) / As, is = Math.sqrt(m.bars.reduce((t, b) => t + b.A * (b[dir] - c) ** 2, 0) / As);
  if (G.round) return H / 2 + is;
  return m.bars.some((b) => Math.min(hi - b[dir], b[dir] - lo) > 0.25 * H) ? Math.min(G.d, H / 2 + is) : Math.min(G.d, H);
}

/** Ricoprimento di ogni barra, dalla sua superficie al lembo piu' vicino. */
function barCovers(s, m) {
  const g = s.shape, r = (b) => Math.hypot(b.x, b.y), dist = g.type === 'circ' ? (b) => Math.min(g.D / 2 - r(b), g.Di > 0 ? r(b) - g.Di / 2 : Infinity) : (b) => edgeDistance(b.x, b.y, m.contours);
  return m.bars.map((b) => dist(b) - b.d / 2);
}

/** Copriferro vero delle staffe (o delle barre, se non ci sono staffe), ricavato dalla posizione delle barre. */
const realCover = (s, m) => Math.max(0, Math.min(...barCovers(s, m)) - outerTie(s));

const flanged = (g) => g.type === 'tee' || g.type === 'ell' || g.type === 'dt';
/**
 * Barre di un lembo della trave: dir 'y' = lembi inferiore (side -1) e superiore (1), dir 'x' = sinistro e destro.
 * Sono quelle entro un quarto della dimensione; nelle sezioni con ali, di lato, tutte quelle oltre il baricentro.
 */
function faceBars(s, m, dir, side) {
  const P = m.props, lo = P[dir + 'min'], hi = P[dir + 'max'], half = dir === 'x' && flanged(s.shape);
  return m.bars.filter((b) => (half ? side * (b.x - P.xg) > 0 : (side > 0 ? hi - b[dir] : b[dir] - lo) <= 0.25 * (hi - lo)));
}

/**
 * Larghezza media bt della zona tesa (par. 4.1.6.1.1): con la piattabanda compressa conta la sola
 * anima, altrimenti si divide l'area sotto (o sopra) il baricentro per la sua altezza.
 */
export function tensionWidth(s, m, sign, dir = 'y') {
  const g = s.shape, P = m.props;
  if (dir === 'x') {
    if (g.type === 'rect') return g.h;
    const w = sign > 0 ? P.xg - P.xmin : P.xmax - P.xg;
    return w > 0 ? polygonProps(sign > 0 ? clipContours(m.contours, P.xg, -1, 0) : clipContours(m.contours, -P.xg, 1, 0)).A / w : P.ymax - P.ymin;
  }
  if (g.type === 'rect') return g.b;
  if ((g.type === 'tee' || g.type === 'ell') && sign > 0) return g.bw;
  const h = sign > 0 ? P.yg - P.ymin : P.ymax - P.yg;
  const A = polygonProps(sign > 0 ? clipContours(m.contours, P.yg, 0, -1) : clipContours(m.contours, -P.yg, 0, 1)).A;
  return h > 0 ? A / h : P.xmax - P.xmin;
}

/** Armatura tesa minima di una trave [4.1.45], con le grandezze usate; dir 'x' = momento attorno a y. */
export function minTensionSteel(s, m, sign, dir = 'y') {
  const { concrete: c, steel: a } = m.mat, bt = tensionWidth(s, m, sign, dir), k = Math.max((0.26 * c.fctm) / a.fyk, 0.0013), P = m.props;
  let { d } = shearGeometry(s, m, dir, sign);
  if (dir === 'x' && flanged(s.shape)) {                          // per il taglio conta la sola anima, per la flessione tutta la larghezza
    const t = faceBars(s, m, dir, -sign), As = t.reduce((q, b) => q + b.A, 0), x = As ? t.reduce((q, b) => q + b.A * b.x, 0) / As : null;
    d = x === null ? 0.9 * (P.xmax - P.xmin) : sign > 0 ? P.xmax - x : x - P.xmin;
  }
  return { As: k * bt * d, bt, d, k };
}

function torsionOf(s, m) {
  const g = s.shape, st = s.stirrups, free = m.bars.length && s.bars.mode === 'free', phi = m.bars.length ? Math.max(...m.bars.map((b) => b.d)) : 16;
  const a = (free ? realCover(s, m) : s.cover) + (st.phi || 0) + phi / 2;
  if (g.type === 'box') {
    const t = Math.min(g.tb, g.th), A = (g.b - g.tb) * (g.h - g.th);
    return { t, A, um: 2 * (g.b - g.tb + g.h - g.th) };
  }
  if (g.type === 'circ' && g.Di > 0) { const t = (g.D - g.Di) / 2, d = g.D - t; return { t, A: (Math.PI * d * d) / 4, um: Math.PI * d }; }
  const q = torsionSection(g, a);
  if (q) return q;
  // contorno generico: fascia periferica di spessore t = Ac/u
  const c = m.contours[0], P = polygonProps([c]), n = c.length, t = Math.max(P.A / P.perimeter, 2 * a);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const p = c[(i + n - 1) % n], q0 = c[i], r = c[(i + 1) % n];
    const a1 = Math.atan2(q0[1] - p[1], q0[0] - p[0]), a2 = Math.atan2(r[1] - q0[1], r[0] - q0[0]);
    let w = a2 - a1; while (w <= -Math.PI) w += 2 * Math.PI; while (w > Math.PI) w -= 2 * Math.PI;
    k += Math.tan(w / 2);
  }
  const h = t / 2, A = P.A - P.perimeter * h + k * h * h, um = P.perimeter - 2 * k * h;
  return A > 0 && um > 0 ? { t, A, um } : null;
}

/**
 * Passi delle staffe da controllare a taglio e torsione. Negli elementi dissipativi il passo cambia fra la
 * zona dissipativa e il resto: nel pilastro il taglio e' costante e contano entrambi; per la trave verificata
 * in zona dissipativa conta anche il tratto adiacente e, in CD"A" con il sisma, le bielle della zona sono a
 * 45 gradi (par. 7.4.4.1.1). here = tratto in cui si verifica la presso-flessione. Con le staffe a tratti (runs.js)
 * i casi sono i tratti a cui la combinazione si riferisce.
 */
function stirrupCases(s, m, quake, load) {
  const st = s.stirrups, mem = s.member, { cotMin, cotMax } = s.opts, col = mem.type === 'pilastro';
  if (hasRuns(s)) return m.runs.filter((r) => onRun(load, r.key)).map((r) => ({ run: r.key, phi: r.phi, s: r.s, legsY: r.reb.legsY, legsX: r.reb.legsX, cotMin, cotMax, zone: null, here: true }));
  const run = { run: 'u', phi: st.phi, s: st.s, legsY: m.reb.legsY, legsX: m.reb.legsX, cotMin, cotMax, zone: null, here: true };
  if (!dissipative(mem) || !(st.sc > 0) || !(col || (mem.type === 'trave' && mem.zone))) return [run];
  const c45 = !col && mem.cd === 'A' && quake;
  return [{ ...run, zone: false, here: col }, { ...run, s: st.sc, cotMin: c45 ? 1 : cotMin, cotMax: c45 ? 1 : cotMax, zone: true, here: true, c45 }];
}

/**
 * Taglio in direzione dir; sign = lembo compresso, quake = domanda sismica. Con due passi delle staffe si
 * restituisce il tratto meno resistente (s, zone), con l'altro in other; con le staffe a tratti all li contiene tutti.
 * Ogni caso porta con se' anche la verifica del solo calcestruzzo (bare) e se le staffe servono (needs), par. 4.1.2.3.5.1.
 * cotHere serve alla traslazione dei momenti.
 */
function shearCheck(s, m, mat, load, dir, V, sign, quake = false) {
  const G = shearGeometry(s, m, dir, sign), Ac = m.props.A, sigCp = (load.N * kN) / Ac, fyd = mat.steel.fyd;
  const bare = shearPlain({ c: mat.concrete, bw: G.bw, d: G.d, Asl: G.Asl, sigCp }), needs = Math.abs(V) > bare.VRd * (1 + 1e-6);
  const all = stirrupCases(s, m, quake, load).map((k) => {
    const legs = G.round ? 2 : dir === 'y' ? k.legsY : k.legsX, rate = (q) => ({ dir, V, d: G.d, bw: G.bw, legs, sigCp, G, run: k.run, phi: k.phi, bare, needs, ...q, ratio: V === 0 ? 0 : q.VRd > 0 ? Math.abs(V) / q.VRd : Infinity });
    if (!(k.phi > 0) || !(k.s > 0)) return rate({ plain: true, here: k.here, ...bare });
    const aw = (legs * barArea(k.phi)) / k.s, t = shearTruss({ c: mat.concrete, bw: G.bw, d: G.d, aw, fyd, sigCp: Math.max(0, sigCp), cotMin: k.cotMin, cotMax: k.cotMax, eff: G.eff });
    // poche staffe non tolgono la resistenza che il calcestruzzo ha da solo; le bielle restano comunque un limite. Con il sisma vale solo il traliccio
    return rate({ aw, s: k.s, zone: k.zone, here: k.here, c45: k.c45, ...t, weak: !quake && t.VRsd < bare.VRd, VRd: quake ? t.VRd : Math.min(t.VRcd, Math.max(t.VRsd, bare.VRd)) });
  });
  // tratto con l'inclinazione minore delle bielle, che da' la traslazione piu' grande; senza staffe a1 = 0,9·d, cioe' cot = 2
  const worst = all.reduce((b, q) => (q.VRd < b.VRd ? q : b)), cotOf = (q) => (q.plain ? 2 : q.cot), wide = all.filter((q) => q.here).reduce((b, q) => (!b || cotOf(q) > cotOf(b) ? q : b), null);
  return { ...worst, all, other: hasRuns(s) ? null : all.find((q) => q !== worst) || null, cotHere: wide ? cotOf(wide) : 0, plainHere: !!(wide && wide.plain) };
}

/**
 * Momento di verifica in una sezione intermedia: MEd = |M| + V·a1 [4.1.30], con a1 = 0,9·d·cot/2; nella deviata si prova
 * anche |M| - V·a1 (vedi cutKeys). Il momento massimo
 * dell'elemento, se e' scritto, fa da tetto; se e' piu' piccolo di |M| non puo' essere il massimo e non conta (low).
 * Senza staffe le NTC non danno a1: si ricava dal par. 4.1.2.3.5.1 (fessure a 45 gradi, sforzo nelle barre pari a V)
 * e vale il braccio 0,9·d, cioe' cot = 2 nella stessa formula.
 */
function shiftedMoment(load, key, V, h) {
  const M = Math.abs(load[key]) * kNm, a1 = (0.9 * h.d * h.cotHere) / 2, add = Math.abs(V) * a1, cap = load[key + 'max'] > 0 ? load[key + 'max'] * kNm : null, low = cap !== null && cap < M * (1 - 1e-9), full = M + add;
  const MEd = cap === null || low ? full : Math.min(full, cap);
  return { key, M, V: Math.abs(V), d: h.d, cot: h.cotHere, plain: h.plainHere, a1, add, cap, low, capped: MEd < full * (1 - 1e-9), MEd };
}

/**
 * Taglio e torsione di una combinazione ultima. Va calcolato prima della presso-flessione perche'
 * l'inclinazione delle bielle fissa la trazione longitudinale aggiuntiva (eff): eff.Mx ed eff.My sono i momenti aumentati
 * delle combinazioni in una sezione intermedia, eff.F la trazione dovuta alla torsione.
 */
export function ulsShear(s, m, mat, load) {
  const st = s.stirrups, quake = load.type === 'SLV', sy = load.Mx < 0 ? -1 : 1, sx = load.My < 0 ? -1 : 1;
  const round = s.shape.type === 'circ' || (s.shape.type === 'regpoly' && s.shape.nv >= 6);
  const VV = round ? [['y', Math.hypot(load.Vy, load.Vx), 1]] : [['y', load.Vy, sy], ['x', load.Vx, sx]];
  const later = [], eff = {}, shear = {}, off = kindOf(s).off;
  let torsion = null, ratio = 0;
  for (const [dir, V, sg] of VV) {
    const h = shear[dir] = shearCheck(s, m, mat, load, dir, V * kN, sg, quake);
    ratio = Math.max(ratio, h.ratio);
  }
  // Mx va con Vy e My con Vx; nelle sezioni rotonde il taglio e' uno solo e a1 vale per entrambi
  if (load.mid) for (const [M, V, dir] of [['Mx', 'Vy', 'y'], ['My', 'Vx', 'x']]) if (load[V] && !off.includes(M)) eff[M] = shiftedMoment(load, M, load[V] * kN, shear[round ? 'y' : dir]);
  const T = Math.abs(load.T || 0) * kNm;
  if (T > 0) {
    const tors = torsionOf(s, m);
    if (tors && st.phi > 0 && st.s > 0) {
      const h = Object.values(shear).reduce((b, q) => (q.ratio > b.ratio ? q : b));
      const all = stirrupCases(s, m, quake, load).map((k) => ({
        ...shearTorsion({
          c: mat.concrete, bw: h.bw, d: h.d, V: Math.abs(h.V), T, nLegs: h.legs, Aleg: barArea(st.phi), s: k.s, fyd: mat.steel.fyd, tors,
          sigCp: Math.max(0, h.sigCp), cotMin: k.cotMin, cotMax: k.cotMax,
        }), s: k.s, zone: k.zone, here: k.here,
      }));
      const t = all.reduce((b, q) => (Math.max(q.concrete, q.stirrups) > Math.max(b.concrete, b.stirrups) ? q : b));
      t.Al = Math.max(...all.filter((q) => q.here).map((q) => q.Al));
      torsion = { ...t, tors, T, h };
      eff.F = t.Al * mat.steel.fyd;
      ratio = Math.max(ratio, t.concrete, t.stirrups);
      later.push(['shear', 'tors-c', 'Taglio e torsione, bielle compresse', '[4.1.40]', t.concrete, 1, '<=', '']);
      later.push(['shear', 'tors-s', 'Taglio e torsione, staffe', '[4.1.36]', t.stirrups, 1, '<=', '', { note: `cot θ = ${fmt(t.cot, 2)}; armatura longitudinale per torsione ${fmt(t.Al / 100, 2)} cm², già considerata nella presso-flessione.` }]);
    } else { ratio = Infinity; later.push(['shear', 'tors-s', 'Torsione senza staffe', '4.1.2.3.6', Infinity, 1, '<=', '']); }
  }
  return { shear, torsion, eff, ratio, round, later };
}

// ---------------------------------------------------------------- presso-flessione

/** Coefficiente a eccentricita' costante: N e M crescono insieme fino al dominio. */
function proportional(sec, N, Mx, My) {
  const at = (k) => sec.check(k * N, k * Mx, k * My).ratio;
  let lo = 0, hi = 1;
  if (at(1) <= 1) { while (at(hi) <= 1 && hi < 1e4) { lo = hi; hi *= 2; } } else lo = 0;
  for (let i = 0; i < 26; i++) { const c = (lo + hi) / 2; if (at(c) <= 1) lo = c; else hi = c; }
  const q = sec.check(lo * N, lo * Mx, lo * My);
  return { ...q, ratio: 1 / lo, ok: lo >= 1 - 1e-6, NR: lo * N };
}

/** Eccentricita' minima dei pilastri compressi, par. 4.1.2.3.4.2: e = max(l0/200; 20 mm). */
export const minEccentricity = (mem, axis) => Math.max(20, (mem['L0' + axis] || mem.lp || 0) / 200);

/** Vero se cambiando segno al momento attorno a x (o a y) la resistenza non cambia: sezione simmetrica rispetto al punto dei momenti. */
function evenSection(m, axis) {
  const [x0, y0] = m.ref, tol = 0.05, flip = axis === 'x' ? (p) => [p[0], 2 * y0 - p[1], p[2], p[3]] : (p) => [2 * x0 - p[0], p[1], p[2], p[3]], turn = (p) => [2 * x0 - p[0], 2 * y0 - p[1], p[2], p[3]];
  const sets = [m.contours.flat().map(([x, y]) => [x, y, 0, 0]), m.bars.map((b) => [b.x, b.y, b.A, 0]), m.tendons.map((t) => [t.x, t.y, t.A, t.sp])];
  const same = (f) => sets.every((l) => l.every((p) => { const q = f(p); return l.some((r) => r.every((v, i) => Math.abs(v - q[i]) <= tol)); }));
  return same(flip) || same(turn);
}

/**
 * Pilastro compresso: i casi con l'eccentricita' minima, (N·ex; 0) e (0; N·ey), da confrontare con i momenti scritti
 * senza mai sommarli. Il primo asse e' quello del momento scritto; nelle sezioni non simmetriche si provano i due segni.
 */
function minEccentricityCases(s, m, N, Mx, My) {
  const k = kindOf(s), first = k.id !== 'deviata' ? k.axis : Math.abs(My) > Math.abs(Mx) ? 'y' : 'x', even = (m.even ||= { x: evenSection(m, 'x'), y: evenSection(m, 'y') });
  return [first, first === 'x' ? 'y' : 'x'].flatMap((axis) => {
    const e = minEccentricity(s.member, axis), sg = (axis === 'x' ? Mx : My) < 0 ? -1 : 1;
    return (even[axis] ? [sg] : [sg, -sg]).map((q) => ({ N, Mx: axis === 'x' ? q * N * e : 0, My: axis === 'y' ? q * N * e : 0, note: 'e min', axis, e }));
  });
}

/**
 * Momenti di una sezione intermedia che nella deviata si provano anche con il valore basso, |M| - V·a1: il diagramma si
 * trasla nel verso meno favorevole [4.1.30], e il momento piu' piccolo puo' essere il piu' gravoso quando comanda l'altro.
 */
const cutKeys = (s, eff) => (kindOf(s).id !== 'deviata' ? [] : ['Mx', 'My'].filter((k) => eff[k] && eff[k].add > 0));
/** Valore basso con il segno di M: non scende sotto zero (oltre c'e' il lembo opposto) e «M massimo» non lo tocca. */
const cutMoment = (load, q) => (load[q.key] < 0 ? -1 : 1) * Math.max(q.M - q.add, 0) || 0;
/** Tutti i sottoinsiemi di un elenco; il primo e' vuoto. */
const subsets = (keys) => keys.reduce((out, k) => [...out, ...out.map((q) => [...q, k])], [[]]);

/**
 * Terne di calcolo: momento in una sezione intermedia [4.1.30], eccentricita' minima, momenti del secondo ordine e
 * trazione longitudinale dovuta alla torsione (come sforzo normale di trazione, par. 4.1.2.3.6). La prima ha i valori
 * alti, |M| + V·a1; quelle con cut hanno il valore basso nei momenti indicati. Le resistenze a N costante formano un
 * dominio convesso, quindi bastano i valori estremi.
 */
function designActions(s, m, mat, load, eff) {
  const P = m.props, up = (k) => (eff[k] ? (load[k] < 0 ? -1 : 1) * eff[k].MEd : load[k] * kNm);
  const N = load.N * kN - (eff.F || 0), info = {}, first = secondOrder(s, m, mat, N, up('Mx'), up('My'), info), at = (k, cut) => (cut.includes(k) ? cutMoment(load, eff[k]) : up(k));
  const out = [first, ...subsets(cutKeys(s, eff)).slice(1).map((cut) => ({ ...secondOrder(s, m, mat, N, at('Mx', cut), at('My', cut), {}), cut }))];
  if (N > 0 && P.A > 0 && s.member.type === 'pilastro') out.push(...minEccentricityCases(s, m, N, first.Mx, first.My));
  return { list: out, info };
}

/** Terna con i momenti del secondo ordine, dove servono; in info i dati della snellezza. */
function secondOrder(s, m, mat, N, Mx, My, info) {
  const mem = s.member, P = m.props;
  if (N > 0 && P.A > 0) {
    let ax = Mx, ay = My;
    for (const [ax1, L0, I] of [['x', mem.L0x, P.Ixx], ['y', mem.L0y, P.Iyy]]) {
      if (!(L0 > 0)) continue;
      const i = Math.sqrt(I / P.A), q = slenderness(L0, i, N, P.A, mat.concrete.fcd);
      info[ax1] = { ...q, L0, i };
      if (!q.ok && mem.second !== 'no') {
        const d = curvatureDepth(s, m, ax1 === 'x' ? 'y' : 'x');
        const e = nominalCurvatureE2({ N, L0, d, c: mat.concrete, st: mat.steel, Ac: P.A, As: m.reb.As, i, phiEf: mem.phiEf || 0 });
        if (mem.second === 'colonna') {
          const c = modelColumn(m.sec, N, L0, ax1 === 'x' ? Math.PI / 2 : 0, 30);
          info[ax1].model = c;
          const M1 = Math.abs(ax1 === 'x' ? Mx : My);
          info[ax1].M1Rd = c && c.best ? c.best.M1 : 0;
          // eccentricita' del secondo ordine sul ramo stabile, per M1 assegnato
          let e2 = null;
          if (c) for (let j = 1; j < c.pts.length && c.pts[j - 1].k <= c.best.k; j++) {
            const a = c.pts[j - 1], b = c.pts[j];
            if (a.M1 <= M1 && b.M1 >= M1) { e2 = a.e2 + ((b.e2 - a.e2) * (M1 - a.M1)) / (b.M1 - a.M1 || 1); break; }
          }
          info[ax1].e2 = e2; info[ax1].unstable = e2 == null;
        } else info[ax1].e2 = e.e2;
        info[ax1].K = e;
        const e2 = info[ax1].e2;
        if (e2 == null) { if (ax1 === 'x') ax = Infinity; else ay = Infinity; }
        else if (ax1 === 'x') ax = (ax < 0 ? -1 : 1) * (Math.abs(ax) + N * e2);
        else ay = (ay < 0 ? -1 : 1) * (Math.abs(ay) + N * e2);
      }
    }
    if (ax !== Mx || ay !== My) return { N, Mx: ax, My: ay, note: '2° ordine' };
  }
  return { N, Mx, My, note: '' };
}

/** Verifica di una terna con il percorso di carico scelto: N costante oppure eccentricita' costante. */
const resist = (s, sec, q) => (s.opts.path === 'e' && (q.N || q.Mx || q.My) ? proportional(sec, q.N, q.Mx, q.My) : sec.check(q.N, q.Mx, q.My));

/**
 * Lembo opposto in una sezione intermedia. Il diagramma dei momenti si trasla nel verso meno favorevole [4.1.30]: se V·a1
 * supera |M|, da una parte il momento cambia segno e vale V·a1 - |M|. Si prova con lo stesso N; nella deviata l'altro
 * momento puo' essere alto (first), basso (cut) oppure anche lui di segno opposto, e si provano tutte le combinazioni.
 * Restituisce il caso peggiore, con i momenti che hanno cambiato segno in keys e quante prove ha fatto, oppure null.
 */
function oppositeSide(s, sec, load, eff, first) {
  const flip = ['Mx', 'My'].filter((k) => eff[k] && eff[k].add > eff[k].M * (1 + 1e-9));
  if (!flip.length || !Number.isFinite(first.Mx) || !Number.isFinite(first.My)) return null;
  let best = null, tried = 0;
  for (const keys of subsets(flip).slice(1)) for (const cut of subsets(cutKeys(s, eff).filter((k) => !keys.includes(k)))) {
    const act = { N: first.N, Mx: first.Mx, My: first.My, cut };
    for (const k of keys) act[k] = (load[k] < 0 ? 1 : -1) * (eff[k].add - eff[k].M);
    for (const k of cut) act[k] = cutMoment(load, eff[k]);
    const r = resist(s, sec, act); tried++;
    if (!best || r.ratio > best.ratio * (1 + 1e-9)) best = { ...r, act, keys };
  }
  return { ...best, tried };
}

function flexCheck(s, m, sec, mat, load, eff = {}) {
  const { list, info } = designActions(s, m, mat, load, eff);
  let best = null;
  for (const q of list) {
    if (!Number.isFinite(q.Mx) || !Number.isFinite(q.My)) { best = { ratio: Infinity, ok: false, unstable: true, act: q }; break; }
    const r = resist(s, sec, q);
    // vale il caso peggiore; a parita' con i momenti scritti si mostra l'eccentricita' minima
    if (!best || r.ratio > best.ratio * (1 + 1e-9) || (q.note === 'e min' && best.act.note !== 'e min' && r.ratio >= best.ratio * (1 - 1e-9))) best = { ...r, act: q };
  }
  return { ...best, stab: info, first: list[0] };
}

/** Che cosa mostrare di una verifica a flessione. Il coefficiente e' il piu' alto fra M/MRd e N/NRd: byN = comanda la compressione, e allora si mostra N. */
function flexShown(s, sec, f, load) {
  const M = f.act ? Math.hypot(f.act.Mx, f.act.My) : 0;
  f.byN = s.opts.path !== 'e' && !f.outOfAxial && !f.pureAxial && f.MR > 0 && f.ratio === f.axial && M / f.MR < f.axial;
  return f.outOfAxial || f.pureAxial || f.byN ? ['N', load.N, (f.NR ?? (load.N >= 0 ? sec.axialLimits().Nmax : sec.axialLimits().Nmin)) / kN] : ['M', M / kNm, (f.MR || 0) / kNm];
}

/** Descrizione del tipo di rottura. */
export function failureText(state, sec) {
  if (!state) return '';
  const c = sec.lim;
  if (state.eBot >= -1e-9 && state.eTop <= c.ec2 + 1e-6 && state.k < 1e-9) return 'Compressione semplice';
  const conc = Math.abs(state.eTop - c.ecu) < 1e-6 || state.fam === 2;
  const st = state.eps == null ? '' : state.eps >= sec.steel.eyd ? 'acciaio snervato' : state.eps > 0 ? 'acciaio elastico' : 'acciaio compresso';
  const ten = state.tendonStrain && state.tendonStrain.length ? (Math.max(...state.tendonStrain) >= sec.tendonSteel.eyd ? 'cavo snervato' : 'cavo elastico') : '';
  return [conc ? 'Rottura lato calcestruzzo' : 'Rottura lato acciaio', st, ten].filter(Boolean).join(', ');
}

/** Coefficiente di ridistribuzione d (par. 4.1.1.1): d >= 0,44 + 1,25 (0,6 + 0,0014/ecu) x/d e >= 0,70. */
export function redistribution(xd, c) {
  if (xd == null || !Number.isFinite(xd) || xd < 0) return null;
  const k = 1.25 * (0.6 + 0.0014 / c.ecu), v = (c.fck <= 50 ? 0.44 : 0.54) + k * xd;
  return Math.min(1, Math.max(0.7, v));
}

// ---------------------------------------------------------------- analisi

const SYM = { N: ['N', 'kN'], Mx: ['M_{x}', 'kNm'], My: ['M_{y}', 'kNm'] };
/** Avvertenza per i valori scritti nella tabella ma esclusi dal tipo di verifica; stringa vuota se non ce ne sono. */
export function leftOutText(s, k = kindOf(s)) {
  const q = leftOut(s, k);
  if (!q.length) return '';
  return `${k.label}: ${q.map(({ c, max }) => `${SYM[c][0]} (fino a ${sig(max)} ${SYM[c][1]})`).join(' e ')} ${q.length > 1 ? 'non sono considerati' : 'non è considerato'}.`;
}

/**
 * Vero se il momento attorno all'asse scelto non sta in un piano di simmetria: con il solo momento assegnato
 * l'asse neutro si inclina, e la verifica lo cerca cosi'.
 */
function skewSection(sec, { id, axis }) {
  const { Nmin, Nmax } = sec.axialLimits(), at = id === 'retta' ? [0] : [0, 0.4 * Nmax];
  for (const N of at) for (const sg of [1, -1]) {
    const M = sec.mrd(Math.max(Nmin, Math.min(Nmax, N)), axis, sg);
    if (M != null && Math.abs(axis === 'x' ? sec.My : sec.Mx) > 2e-3 * Math.abs(M) + 1e-6 * sec.scaleN * (sec.smax - sec.smin)) return true;
  }
  return false;
}

/** Dati comuni alle due parti: combinazioni ridotte al tipo di verifica, sezione, che cosa resta da scrivere. */
function prepare(given, lock) {
  // il tipo di verifica decide quali componenti contano: da qui in poi le altre valgono zero
  const kind = kindOf(given), s = { ...given, loads: usedLoads(given, kind) }, m = buildModel(s), left = leftOutText(given, kind), miss = todo(given);
  if (lock.element) { const has = new Set(miss.map((q) => q.id)); miss.push(...todoElement(given).filter((q) => !has.has(q.id))); }
  if (lock.existing && (given.concrete.existing || given.steel.existing)) miss.unshift({ id: 'mat', text: 'I materiali sono di una struttura esistente: questa verifica è in via di sviluppo.' });
  if (lock.prestress && given.tendons.length) miss.unshift({ id: 'tendons', text: 'La sezione contiene cavi da precompressione: questa verifica è in via di sviluppo.' });
  if (lock.onlyBars && given.opts.onlyBars) miss.unshift({ id: 'only', text: 'La sezione ha solo barre, senza calcestruzzo: questo calcolo è in via di sviluppo.' });
  return { kind, s, m, miss, left };
}

/**
 * Resistenza (parte «Sezione SLU») e, senza lock, tutto cio' che il motore sa calcolare. lock = voci chiuse di questa
 * versione (scope.js). Materiali esistenti, cavi e sole barre non hanno un esito; snellezza, duttilita' e gerarchia non
 * si calcolano; con lock.service le combinazioni di esercizio restano fuori, perche' le verifica analyzeService.
 */
export function analyze(given, lock = {}) {
  const { kind, s, m, miss, left } = prepare(given, lock);
  if (lock.service && given.loads.every((l) => skipLoad(l, lock))) miss.push({ id: 'loads', text: given.loads.some((l) => l.type === 'SLV') ? 'Ci sono solo combinazioni sismiche, che sono in via di sviluppo: scrivi almeno una combinazione SLU.' : 'Scrivi almeno una combinazione allo stato limite ultimo.' });
  if (m.errors.length) return { ...m, kind, todo: miss, ok: false, loads: [], checks: [], groups: [], unmet: [] };
  const R = { ...m, kind, todo: miss, loads: [], checks: [], warnings: [left, ...m.reb.messages].filter(Boolean) };
  // con dati ancora da scrivere si mostra la sezione disegnata fin li', senza esito
  if (miss.length) return { ...R, ok: false, groups: [], failed: [], unmet: [], ratio: 0 };
  const mem = s.member, st = s.stirrups, { concrete: c, steel: a } = m.mat;
  if (m.onlyBars) return onlyBarsResult(s, R);
  const secEl = mem.cd === 'ND' ? m.sec.elasticLimit() : null;
  let acc = null;
  const accidental = () => (acc ||= (() => { const mt = materialsOf(s, true); return { mat: mt, sec: new Section({ ...m.def, ...mt }) }; })());
  R.secEl = secEl; R.stages = serviceStages(s, m);
  R.limits = m.sec.axialLimits();
  R.skew = kind.id !== 'deviata' && skewSection(m.sec, kind);
  const noBars = !m.bars.length && !m.tendons.length;
  const phiL = m.bars.length ? { min: Math.min(...m.bars.map((b) => b.d)), max: Math.max(...m.bars.map((b) => b.d)) } : { min: 0, max: 0 };
  R.phiL = phiL;
  R.steel = { long: steelMass(m.reb.As), st: stirrupMass(s, m) };
  R.steel.perM3 = ((R.steel.long + R.steel.st) / m.props.A) * 1e6;

  // ---- combinazioni ----
  const cracks = lock.service ? null : crackHistory(s, m);
  s.loads.forEach((load, index) => {
    const L = { load, index, items: [], ratio: 0 };
    const add = (group, id, label, ref, value, limit, op, unit, extra) => { const q = makeCheck(id, label, ref, value, limit, op, unit, { group, load: index, ...extra }); L.items.push(q); return q; };
    const shut = skipLoad(load, lock);
    if (!shut && (LOAD_TYPES[load.type] || LOAD_TYPES.SLU).uls) {
      const ex = load.type === 'ECC', mat = ex ? accidental().mat : m.mat;
      const sec = ex ? accidental().sec : load.type === 'SLV' && secEl ? secEl : m.sec;
      L.sec = sec; L.mat = mat;
      const sh = ulsShear(s, m, mat, load), { round, later } = sh;
      L.shear = sh.shear; L.torsion = sh.torsion; L.moved = { Mx: sh.eff.Mx || null, My: sh.eff.My || null };
      const f = flexCheck(s, m, sec, mat, load, sh.eff);
      L.flex = f;
      const flexItem = (id, label, ref, r, extra) => { const q = add('flex', id, label, ref, r.ratio, 1, '<=', '', { shown: flexShown(s, sec, r, load), ...extra }); q.ratio = r.ratio; q.ok = r.ratio <= 1 + 1e-9; };
      flexItem('flex', kind.check, '4.1.2.3.4', f);
      L.back = oppositeSide(s, sec, load, sh.eff, f.first);
      if (L.back) flexItem('back', `${kind.check}, lembo opposto`, '[4.1.30]', L.back, { look: true });
      if (mem.type === 'pilastro' && load.type === 'SLV' && (mem.cd === 'A' || mem.cd === 'B') && load.N > 0) {
        add('flex', 'nu', 'Compressione normalizzata ν_{d}', '7.4.4.2.1', (load.N * kN) / (m.props.A * c.fcd), mem.cd === 'A' ? 0.55 : 0.65, '<=', '');
      }
      const many = hasRuns(s), runName = (k) => m.runs.find((r) => r.key === k).name.toLowerCase();
      for (const w of Object.values(L.shear)) if (w.V !== 0) for (const h of many ? w.all : [w]) {
        add('shear', 'V' + h.dir + (many ? '~' + h.run : ''), (round ? 'Taglio risultante' : `Taglio V_{${h.dir}}`) + (many ? `, ${runName(h.run)}` : ''), h.plain || h.weak ? '[4.1.23]' : '[4.1.29]', Math.abs(h.V) / kN, h.VRd / kN, '<=', 'kN', { h, run: h.run });
      }
      for (const a of later) add(...a);
    } else if (!shut) {
      const sv = serviceItems(s, m, load, cracks && cracks[index]);
      L.el = sv.el; L.crack = sv.crack; L.stages = sv.stages; L.state = cracks && cracks[index];
      for (const q of sv.items) add(...q);
    }
    // il lembo opposto (look) non entra nel coefficiente: se non basta e il resto torna, la combinazione e' «da controllare»
    const own = L.items.filter((q) => !q.look);
    L.ratio = own.reduce((v, q) => Math.max(v, q.ratio), 0);
    L.ok = own.every((q) => q.ok);
    L.look = (L.ok && L.items.find((q) => q.look && !q.ok)) || null;
    if (L.moved) R.warnings.push(...middleWarnings(s, L));
    R.loads.push(L);
  });

  if (mem.type === 'pilastro' && R.loads.some((l) => l.flex && l.load.N > 0)) {
    const no = ['x', 'y'].filter((a) => !(mem['L0' + a] > 0 || mem.lp > 0));
    if (no.length) R.warnings.push(`l_{0${no.length === 2 ? '' : no[0]}} non è scritta: eccentricità minima${no.length === 2 ? '' : ` attorno a ${no[0]}`} calcolata con 20 mm.`);
  }
  if (noBars) R.warnings.push('Nessuna armatura inserita: la sezione resiste solo per compressione eccentrica.');
  if (st.phi === null) {
    const rules = s.opts.details && mem.type !== 'generica', shear = R.loads.some((l) => l.shear && (l.load.Vy || l.load.Vx || l.load.T));
    if (shear) R.warnings.push(`Staffe non inserite: il taglio è verificato con il solo calcestruzzo${rules ? ' e le regole sulle staffe non sono controllate' : ''}.`);
    else if (rules) R.warnings.push('Staffe non inserite: servono per il taglio e per le regole di dettaglio, non per la resistenza a flessione.');
  }
  if (!lock.service && m.tendons.length && !m.bars.length && s.loads.some((l) => typeof crackLimit(s, m, l) === 'number')) R.warnings.push("L'apertura delle fessure non è calcolata: serve armatura lenta vicino al lembo teso.");
  const extra = (group, id, label, ref, value, limit, op, unit, e) => { const q = makeCheck(id, label, ref, value, limit, op, unit, { group, load: null, ...e }); R.checks.push(q); return q; };
  if (!lock.slender) stability(s, R, extra);
  if (!lock.ductility) ductility(s, R, extra);
  if (!lock.capacity) capacityDesign(s, R, extra);
  if (!lock.capacity && dissipative(mem) && mem.type !== 'generica') {
    if (!R.capacity) R.warnings.push(`Il taglio da gerarchia non è calcolato: ${noBars ? 'mancano le barre' : !(st.phi > 0) || !(st.s > 0) ? 'mancano le staffe' : !(mem.lp > 0) ? 'manca la luce libera l_{p}' : 'serve almeno una combinazione SLV'}.`);
    else if (mem.type === 'trave' && !(Math.abs(mem.Vg) > 0)) R.warnings.push('Il taglio da gerarchia non comprende i carichi verticali: inserisci V_{G} nei dati dell’elemento.');
    if (R.capacity && mem.type === 'trave' && beamDirs(R).includes('x')) R.warnings.push('Nella trave il taglio da gerarchia è calcolato per il solo momento attorno a x.');
  }
  if (s.opts.details) {
    const old = s.concrete.existing || s.steel.existing;
    details(s, R, old ? (g, id, l, ref, v, lm, op, u, e) => extra(g, id, l, ref, v, lm, op, u, { ...e, advisory: true, note: 'Regola per le nuove costruzioni: nelle strutture esistenti è solo indicativa.' }) : extra);
  }
  finish(R);
  return R;
}

/** Avvertenze delle combinazioni in una sezione intermedia: dati che non tornano e lembo opposto piu' sollecitato. */
function middleWarnings(s, L) {
  const { load, index, moved, back } = L, out = [], who = `Combinazione «${load.name || `${LOAD_TYPES[load.type].label} ${index + 1}`}», sezione intermedia`, off = kindOf(s).off;
  if (!load.mid) return out;
  for (const [M, V] of [['Mx', 'Vy'], ['My', 'Vx']]) {
    const q = moved[M], sym = `M_{${M[1]}}`;
    if (load[V] && off.includes(M)) out.push(`${who}: V_{${V[1]}} non aumenta nessun momento, perché ${sym} è escluso dal tipo di verifica. Se serve scegli «Pressoflessione deviata».`);
    if (q && q.low) out.push(`${who}: «M massimo» è minore di ${sym}, quindi non è il massimo dell’elemento e non è considerato.`);
  }
  if (back && back.ratio > L.ratio * (1 + 1e-6)) {
    const [high, low] = ratioPair(back.ratio, L.ratio), syms = back.keys.map((k) => `M_{${k[1]}}`), sums = ['Mx', 'My'].filter((k) => back.act[k]).map((k) => `M_{${k[1]}} = ${tM(back.act[k] / kNm)}`).join(' e ');
    out.push(`${who}: V·a_{1} supera |${syms.join('| e |')}|, quindi il diagramma dei momenti traslato può tendere anche il lembo opposto, con ${sums}. Coefficiente ${high}, più alto di quello della combinazione (${low})${back.ratio > 1 + 1e-9 ? ': controlla le barre di quel lembo. A un appoggio di estremità, dove l’elemento finisce, questo conto può essere troppo severo.' : ', ma verificato.'}`);
  }
  return out;
}

/**
 * Sola resistenza a presso-flessione, per il progetto automatico: restituisce il coefficiente massimo.
 * Con molte combinazioni usa il dominio campionato, sempre a favore di sicurezza.
 */
export function flexRatio(s, m, stopAt = Infinity) {
  const uls = s.loads.filter((l) => (LOAD_TYPES[l.type] || LOAD_TYPES.SLU).uls);
  const el = s.member.cd === 'ND' ? m.sec.elasticLimit() : null, byType = new Map();
  let worst = 0;
  for (const load of uls) {
    const key = load.type === 'ECC' ? 'e' : load.type === 'SLV' && el ? 'n' : 'u';
    if (!byType.has(key)) {
      const mat = key === 'e' ? materialsOf(s, true) : m.mat, sec = key === 'e' ? new Section({ ...m.def, ...mat }) : key === 'n' ? el : m.sec;
      byType.set(key, { mat, sec, grid: uls.length > 5 ? new DomainGrid(sec, uls.map((l) => l.N * kN)) : null });
    }
    const { mat, sec, grid } = byType.get(key);
    const { list } = designActions(s, m, mat, load, ulsShear(s, m, mat, load).eff);
    for (const q of list) {
      if (!Number.isFinite(q.Mx) || !Number.isFinite(q.My)) return Infinity;
      let r = grid ? grid.ratio(q.N, q.Mx, q.My) : sec.check(q.N, q.Mx, q.My).ratio;
      // il dominio campionato e' prudente: vicino al limite decide il calcolo esatto
      if (grid && r > 1 && r < 1.06) r = sec.check(q.N, q.Mx, q.My).ratio;
      worst = Math.max(worst, r);
      if (worst > stopAt) return worst;
    }
  }
  return worst;
}

/** Coefficienti di taglio, gerarchia e confinamento con le staffe correnti (progetto delle staffe). */
export function stirrupRatio(s, m) {
  let r = 0;
  for (const load of s.loads) {
    if (!(LOAD_TYPES[load.type] || LOAD_TYPES.SLU).uls) continue;
    r = Math.max(r, ulsShear(s, m, load.type === 'ECC' ? materialsOf(s, true) : m.mat, load).ratio);
  }
  capacityDesign(s, { ...m, loads: s.loads.map((load) => ({ load })) }, (g, id, l, ref, v, lim) => { r = Math.max(r, v / lim); });
  return r;
}

function onlyBarsResult(s, R) {
  s.loads.forEach((load, index) => {
    const el = elasticAnalysis({ contours: [], bars: R.bars, tendons: [], ref: R.ref }, { N: load.N * kN, Mx: load.Mx * kNm, My: load.My * kNm }, { onlyBars: true });
    R.loads.push({ load, index, items: [], el, ratio: 0, ok: el.ok });
  });
  R.groups = []; R.unmet = []; R.ratio = 0; R.ok = R.loads.every((l) => l.ok);
  return R;
}

/**
 * Parte «SLE»: tensioni e fessure con il loro esito, curvatura della sezione e, se richiesta, freccia della trave. La
 * curvatura non ha un limite di norma: quelli della Circolare riguardano la freccia. Le combinazioni ultime restano fuori.
 * La freccia ha i suoi carichi: con quelli si puo' verificare anche da sola, senza combinazioni di esercizio.
 */
export function analyzeService(given, lock = {}) {
  const { kind, s, m, miss: all, left } = prepare(given, lock), miss = all.filter((q) => q.id !== 'stirrups');
  if (!given.loads.some(isService) && !deflectionReady(given)) miss.push({ id: 'loads', text: 'Scrivi le sollecitazioni di esercizio: combinazioni rara, frequente e quasi permanente.' });
  if (m.errors.length) return { ...m, kind, todo: miss, ok: false, loads: [], checks: [], groups: [], unmet: [] };
  const R = { ...m, kind, todo: miss, loads: [], checks: [], warnings: [left, ...m.reb.messages].filter(Boolean) };
  if (miss.length) return { ...R, ok: false, groups: [], failed: [], unmet: [], ratio: 0 };
  if (m.onlyBars) return onlyBarsResult(s, R);
  R.stages = serviceStages(s, m); R.long = longTerm(s, m); R.cracks = crackHistory(s, m);
  R.skew = kind.id !== 'deviata' && skewSection(m.sec, kind);
  R.steel = { long: steelMass(m.reb.As), st: stirrupMass(s, m) }; R.steel.perM3 = ((R.steel.long + R.steel.st) / m.props.A) * 1e6;
  s.loads.forEach((load, index) => {
    const L = { load, index, items: [], ratio: 0, ok: true };
    R.loads.push(L);
    if (!isService(load)) return;
    const st = R.cracks && R.cracks[index], sv = serviceItems(s, m, load, st);
    Object.assign(L, { el: sv.el, crack: sv.crack, stages: sv.stages, state: st, curv: curvatures(s, m, load, st) });
    L.items = sv.items.map(([group, id, label, ref, value, limit, op, unit, extra]) => makeCheck(id, label, ref, value, limit, op, unit, { group, load: index, ...extra }));
    L.ratio = L.items.reduce((v, q) => Math.max(v, q.ratio), 0); L.ok = L.items.every((q) => q.ok);
  });
  if (!m.bars.length) R.warnings.push('Nessuna armatura inserita: senza barre le fessure non si possono limitare.');
  if (s.opts.tension) R.warnings.push('Le tensioni sono calcolate con il calcestruzzo reagente a trazione. La Circolare (C4.1.2.2.5) lo trascura: togli l’opzione nei «Criteri di esercizio» per la verifica usuale.');
  const gap = Math.max(0, ...R.loads.flatMap((L) => (L.stages || []).map((k) => hiddenGap(m, k))));
  if (gap) R.warnings.push(`Fessure: in questa sezione sottile una barra della faccia opposta divide in due una distanza di ${fmt(gap / 10, 1)} cm fra barre tese. L’apertura può essere più piccola del giusto: controllala a mano con Δ_{sm} = 0,75·(h − x) [C4.1.10].`);
  deflectionChecks(s, m, R);
  finish(R);
  return R;
}

/** Freccia della trave: ha i suoi carichi e i suoi vincoli, non dipende dalle combinazioni scritte nella tabella. */
function deflectionChecks(s, m, R) {
  const D = deflectionOf(s, m); if (!D) return;
  R.defl = D;
  if (!D.todo) {
    const ref = 'C4.1.2.2.2', most = (v) => (D.failed ? Infinity : v), add = (id, label, r, v, limit, unit) => R.checks.push(makeCheck(id, label, r, v, limit, '<=', unit, { group: 'defl', load: null }));
    add('f250', 'Freccia a lungo termine', ref, most(D.f), D.limit, 'mm');
    if (s.member.defl.walls) add('f500', 'Freccia dopo i tramezzi', ref, most(D.fw), D.limitW, 'mm');
    if (!D.failed && D.sigS > 0) add('fss', 'Acciaio, combinazione rara della freccia', '[4.1.17]', D.sigS, 0.8 * m.mat.steel.fyk, 'MPa');
    if (!s.loads.some((l) => isService(l) && ['N', 'Mx', 'My'].some((k) => l[k]))) R.warnings.push('È verificata la sola freccia: per tensioni e fessure mancano le sollecitazioni di esercizio.');
  }
  if (R.kind.id !== 'retta' && s.loads.some((l) => l.N && isService(l))) R.warnings.push('La freccia è calcolata con N = 0: lo sforzo normale delle combinazioni non è considerato.');
}

/**
 * Raccoglie le verifiche. L'esito (ok, failed, ratio) dipende solo dal calcolo; i limiti normativi, cioe' il gruppo
 * detail, non lo cambiano: quelli non rispettati stanno a parte in unmet, dal piu' lontano.
 */
function finish(R) {
  const all = [...R.loads.flatMap((l) => l.items), ...R.checks];
  R.all = all;
  R.groups = Object.entries(GROUPS).map(([id, name]) => {
    const items = all.filter((q) => q.group === id);
    const title = id === 'flex' ? R.kind.label : id === 'shear' && !items.some((q) => q.id.startsWith('tors')) ? 'Taglio' : name;
    // una sola voce per tipo di verifica: quella della combinazione piu' gravosa
    const best = new Map();
    for (const q of items) { const o = best.get(q.id); if (!o || q.ratio > o.ratio) best.set(q.id, q); }
    const list = [...best.values()];
    const firm = list.filter((q) => !q.advisory && !q.look), ok = list.every((q) => q.ok || q.advisory || q.look), look = (ok && list.find((q) => q.look && !q.ok)) || null;
    return { id, title, items: list, count: items.length, ratio: look ? look.ratio : (firm.length ? firm : list).reduce((v, q) => Math.max(v, q.ratio), 0), ok, look, soft: !firm.length };
  }).filter((g) => g.items.length);
  const hard = all.filter((q) => !q.advisory && !q.look && q.group !== 'detail');
  R.unmet = all.filter((q) => q.group === 'detail' && !q.advisory && !q.ok).sort((p, q) => q.ratio - p.ratio);
  R.governing = hard.reduce((b, q) => (!b || q.ratio > b.ratio ? q : b), null);
  R.ok = hard.every((q) => q.ok);
  R.failed = hard.filter((q) => !q.ok);
  // tutto verificato tranne il lembo opposto di una sezione intermedia: l'esito e' «Da controllare»
  R.look = (R.ok && all.filter((q) => q.look && !q.ok).reduce((b, q) => (!b || q.ratio > b.ratio ? q : b), null)) || null;
  // il coefficiente mostrato in grande riguarda la resistenza, la duttilita' ha il suo esito
  const res = hard.filter((q) => q.group !== 'duct');
  R.lead = res.reduce((b, q) => (!b || q.ratio > b.ratio ? q : b), null);
  R.ratio = R.lead ? Math.max(0, R.lead.ratio) : 0;
}

/** Peso di un giro di staffe del tratto, bracci interni e ganci compresi [kg]. */
export function tieMass(run) {
  if (!(run.phi > 0)) return 0;
  const L = run.reb.paths.reduce((t, p) => {
    let l = 0; const n = p.pts.length;
    for (let i = 0; i < n - (p.closed ? 0 : 1); i++) l += Math.hypot(p.pts[(i + 1) % n][0] - p.pts[i][0], p.pts[(i + 1) % n][1] - p.pts[i][1]);
    return t + l + (p.hook ? 0 : 2 * Math.max(10 * run.phi, 70));      // i ganci hanno gia' gli uncini nel percorso
  }, 0);
  return (steelMass(barArea(run.phi)) * L) / 1000;
}
/** Staffe in kg per metro di elemento; con piu' tratti e' la media sulle lunghezze o, se mancano, il valore del centro. */
function stirrupMass(s, m) {
  const per = (r) => (r.phi > 0 && r.s > 0 ? (tieMass(r) * 1000) / r.s : 0), L = s.member.len;
  if (!hasRuns(s)) return m.runs.length ? per(m.runs[0]) : 0;
  if (!(L > 0) || m.runs.some((r) => !(r.len >= 0))) return per(m.runs.find((r) => r.key === 'c'));
  return m.runs.reduce((t, r) => t + per(r) * r.len * (r.key === 'e' ? 2 : 1), 0) / L;
}

// ---------------------------------------------------------------- snellezza

function stability(s, R, extra) {
  for (const ax of ['x', 'y']) {
    let w = null;
    for (const L of R.loads) { const q = L.flex && L.flex.stab && L.flex.stab[ax]; if (q && (!w || q.lambda / q.limit > w.q.lambda / w.q.limit)) w = { q, L }; }
    if (!w) continue;
    const { q, L } = w, second = s.member.second !== 'no';
    extra('stab', 'lam-' + ax, `Snellezza, inflessione attorno a ${ax}`, '[4.1.41]', q.lambda, q.limit, '<=', '', {
      advisory: second, load: L.index,
      note: q.ok ? "Effetti del secondo ordine trascurabili." : second ? `Momento del secondo ordine incluso (e_{2} = ${fmt((q.e2 || 0) / 10, 1)} cm).` : 'Servono gli effetti del secondo ordine: attivali nei dati.',
    });
    if (q.model) extra('stab', 'col-' + ax, `Colonna modello, inflessione attorno a ${ax}`, '4.1.2.3.9.3', Math.abs(ax === 'x' ? L.load.Mx : L.load.My), q.M1Rd / kNm, '<=', 'kNm', { load: L.index });
  }
}

// ---------------------------------------------------------------- confinamento e duttilita'

/** Confinamento offerto dalle staffe col passo assegnato. */
export function confinementOf(s, m, spacing) {
  const st = s.stirrups, g = s.shape, { concrete: c, steel: a } = m.mat;
  if (!(st.phi > 0) || !(spacing > 0)) return null;
  const k = { cover: s.cover, phiSt: st.phi, s: spacing, fyk: a.fyk, fyd: a.fyd, c };
  if (g.type === 'rect' && m.reb.xs) return confinementRect({ b: g.b, h: g.h, xs: m.reb.xs, ys: m.reb.ys, legsX: m.reb.legsX, legsY: m.reb.legsY, ...k });
  if (g.type === 'rect') {
    const x = g.b / 2 - s.cover - st.phi - 8, y = g.h / 2 - s.cover - st.phi - 8;
    return confinementRect({ b: g.b, h: g.h, xs: [-x, x], ys: [-y, y], legsX: m.reb.legsX, legsY: m.reb.legsY, ...k });
  }
  if (g.type === 'circ' && !(g.Di > 0)) return confinementCirc({ D: g.D, spiral: st.spiral, ...k });
  return null;
}

function ductility(s, R, extra) {
  const mem = s.member, st = s.stirrups, c = R.mat.concrete;
  if (!dissipative(mem) || mem.type !== 'pilastro') return;
  const conf = confinementOf(s, R, st.sc);
  R.conf = conf;
  if (!conf) {
    if (st.phi > 0 && st.sc > 0) R.warnings.push(`Per questa forma non sono controllati il confinamento ω_{wd}${mem.base ? ' e la duttilità alla base' : ''}: vanno verificati a parte (par. 7.4.6.2.2).`);
    return;
  }
  const base = mem.base;
  extra('duct', 'wwd', 'Armatura di confinamento ω_{wd}', '7.4.6.2.2', conf.omega, base && mem.cd === 'A' ? 0.12 : 0.08, '>=', '');
  if (!base) return;
  const mu = curvatureDuctilityDemand(mem.q0, mem.T1, mem.TC);
  const L = R.loads.filter((l) => l.load.type === 'SLV' && l.load.N > 0).sort((p, q) => q.load.N - p.load.N)[0]
    || R.loads.filter((l) => l.flex && l.load.N > 0).sort((p, q) => q.load.N - p.load.N)[0];
  R.muDemand = mu;
  if (!L) return;
  const N = L.load.N * kN, nu = N / (R.props.A * c.fcd), P = R.props, bc = Math.min(P.xmax - P.xmin, P.ymax - P.ymin), b0 = Math.min(conf.b0, conf.h0);
  const need = requiredConfinement(mu, nu, R.mat.steel.eyd, bc, b0);
  const form = makeCheck('awwd', 'Confinamento alla base α ω_{wd}', '[7.4.29]', conf.alpha * conf.omega, need, '>=', '');
  // verifica esplicita: capacita' in curvatura con nucleo confinato
  const cc = confinedConcrete(c, conf.sigma2);
  const cap = [];
  for (const [ax, ang] of [['x', Math.PI / 2], ['y', 0]]) {
    if (s.shape.type === 'circ' && ax === 'y') continue;
    const d = ductilityCapacity(R.sec, N, ang, R.reb.core, cc);
    if (d) cap.push({ ax, ...d });
  }
  R.ductility = { mu, N, nu, need, conf, cap, load: L.index, cc };
  const worst = cap.reduce((b, q) => (!b || q.mu < b.mu ? q : b), null);
  // le due strade sono alternative: basta che una sia soddisfatta
  const either = form.ok || (worst && worst.mu >= mu);
  extra('duct', 'awwd', form.label, form.ref, form.value, form.limit, '>=', '', { load: L.index, advisory: either && !form.ok, note: 'In alternativa alla verifica esplicita di duttilità.' });
  if (worst) extra('duct', 'mu', 'Duttilità in curvatura μ_{φ}', '7.4.4.2.2', worst.mu, mu, '>=', '', { load: L.index, advisory: either && worst.mu < mu, note: 'Da momento-curvatura con nucleo confinato e copriferro espulso.' });
}

// ---------------------------------------------------------------- gerarchia delle resistenze

function capacityDesign(s, R, extra) {
  const mem = s.member, st = s.stirrups;
  if (!dissipative(mem) || !(mem.lp > 0) || !(st.phi > 0) || !(st.s > 0) || !R.bars.length) return;
  const g = GAMMA_RD[mem.cd], sec = R.sec;
  const Ns = R.loads.filter((l) => l.load.type === 'SLV').map((l) => l.load.N * kN);
  if (!Ns.length) return;
  if (mem.type === 'pilastro') {
    const round = s.shape.type === 'circ';
    for (const [ax, dir] of round ? [['x', 'y']] : [['x', 'y'], ['y', 'x']]) {
      let w = null;
      for (const N of Ns) {
        const p = Math.abs(sec.mrd(N, ax, 1) || 0), q = Math.abs(sec.mrd(N, ax, -1) || 0);
        const V = (g.colShear * (mem.cantilever ? Math.max(p, q) : p + q)) / mem.lp;
        for (const sg of round ? [1] : [1, -1]) {                       // il lembo teso cambia col verso del sisma
          const h = shearCheck(s, R, R.mat, { N: N / kN }, dir, V, sg, true);
          if (!w || h.ratio > w.h.ratio) w = { h, N, M: Math.max(p, q), V };
        }
      }
      R.capacity = { ...(R.capacity || {}), [dir]: w };
      extra('capacity', 'cap-' + dir, round ? 'Taglio da gerarchia' : `Taglio V_{${dir}} da gerarchia`, '[7.4.5]', w.V / kN, w.h.VRd / kN, '<=', 'kN', { note: `M_{c,Rd} = ${tM(w.M / kNm)}, γ_{Rd} = ${fmt(g.colShear, 2)}, l_{p} = ${fmt(mem.lp / 1000, 2)} m` });
    }
  } else if (mem.type === 'trave') {
    const N = 0, p = Math.abs(sec.mrd(N, 'x', 1) || 0), n = Math.abs(sec.mrd(N, 'x', -1) || 0);
    const Vs = (g.beamShear * (p + n)) / mem.lp, Vg = Math.abs(mem.Vg || 0) * kN, Vmax = Vg + Vs, Vmin = Vg - Vs;
    // carichi verticali e sisma si sommano dove il momento e' negativo e si sottraggono all'altro estremo
    const end = (V, sg) => shearCheck(s, R, R.mat, { N }, 'y', V, sg, true), hog = end(Vmax, -1), sag = end(Math.abs(Vmin), 1), low = sag.ratio > hog.ratio, h = low ? sag : hog;
    R.capacity = { y: { h, V: h.V, Vmin, low, M: p, Mn: n } };
    extra('capacity', 'cap-y', 'Taglio da gerarchia', '7.4.4.1.1', h.V / kN, h.VRd / kN, '<=', 'kN', { note: `M_{Rd}^{+} = ${sM(p / kNm)}, M_{Rd}^{−} = ${tM(n / kNm)}, γ_{Rd} = ${fmt(g.beamShear, 2)}` });
    if (mem.cd === 'A' && mem.zone) {
      const q = diagonalLimit({ c: R.mat.concrete, bw: hog.bw, d: hog.d, Vmin, Vmax });
      if (q.r < -0.5) extra('capacity', 'diag', 'Taglio oltre il quale servono barre diagonali', '[7.4.1]', Vmax / kN, q.VR1 / kN, '<=', 'kN', { note: 'Rapporto fra taglio minimo e massimo inferiore a −0,5.' });
    }
  }
}

// ---------------------------------------------------------------- limiti normativi e dettagli costruttivi

/** Direzioni in cui la trave e' inflessa, la principale per prima: 'y' = momento attorno a x, 'x' = attorno a y. */
function beamDirs(R) {
  if (R.kind.id !== 'deviata') return [R.kind.axis === 'y' ? 'x' : 'y'];
  const has = (c) => R.loads.some((l) => l.load[c]);
  return !has('My') ? ['y'] : has('Mx') ? ['y', 'x'] : ['x'];
}

/** Le due barre piu' vicine rispetto al loro interferro minimo: max(fi, 20 mm, dg + 5 mm), UNI EN 1992-1-1, 8.2. */
function tightestPair(bars, dg) {
  let w = null;
  for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
    const p = bars[i], q = bars[j], gap = Math.hypot(p.x - q.x, p.y - q.y) - (p.d + q.d) / 2, phi = Math.max(p.d, q.d), need = Math.max(phi, 20, dg + 5);
    if (!w || gap - need < w.gap - w.need) w = { gap, need, phi, pair: [i, j] };
  }
  return w;
}

/**
 * Regole delle NTC e della Circolare su armature, copriferro, interferro e dimensioni. Non entrano nel calcolo della
 * resistenza: dicono solo se la sezione, cosi' com'e', rispetta la norma.
 */
function details(s, R, extra) {
  const mem = s.member, st = s.stirrups, o = s.opts, P = R.props, { concrete: c, steel: a } = R.mat, bars = R.bars;
  if (mem.type === 'generica' || !bars.length) return;
  const runs = R.runs.map((r) => ({ ...r, on: r.phi > 0 && r.s > 0, id: r.key === 'u' ? '' : '~' + r.key, at: r.key === 'u' ? '' : `, ${r.name.toLowerCase()}` }));
  const seis = dissipative(mem), A = mem.cd === 'A', Ac = P.A, phi = R.phiL, hasSt = st.phi > 0 && st.s > 0, W = { x: P.xmax - P.xmin, y: P.ymax - P.ymin };
  if (seis) {
    extra('detail', 'cls-min', 'Classe minima del calcestruzzo', '7.4.2.1', c.fck, 20, '>=', 'MPa');
    const isC = Math.abs(a.fyk - 450) < 1 && a.euk > 0.0749;
    const q = extra('detail', 'steel-c', 'Tipo di acciaio', '7.4.2.2', isC ? 1 : 0, 1, '>=', '', { shown: isC ? 'B450C' : `${a.name}, serve B450C` });
    if (!isC) q.ratio = Math.max(0.075 / a.euk, a.fyk / 450, 450 / a.fyk);
  }
  // le NTC non danno numeri per l'interferro e per il copriferro di aderenza: valgono quelli della UNI EN 1992-1-1
  const near = tightestPair(bars, o.dg), tol = o.coverTol, cMin = minimumCover(c.fck, o.env, o.plate, o.life);
  if (near) extra('detail', 'gap', 'Interferro minimo', '4.1.6.1.3; UNI EN 1992-1-1, 8.2', near.gap, near.need, '>=', 'mm', { pair: near.pair, phi: near.phi, fine: true });
  extra('detail', 'cover', 'Copriferro per la durabilità', 'C4.1.6.1.3, Tab. C4.1.IV', realCover(s, R), cMin + tol, '>=', 'mm', { cMin, fine: true });
  const add = o.dg > 32 ? 5 : 0, bond = barCovers(s, R).map((v, i) => ({ v, d: bars[i].d, need: bars[i].d + add + tol })).reduce((w, q) => (!w || q.v - q.need < w.v - w.need ? q : w), null);
  extra('detail', 'cover-b', 'Copriferro delle barre per l’aderenza', '4.1.6.1.3; UNI EN 1992-1-1, 4.4.1.2', Math.max(0, bond.v), bond.need, '>=', 'mm', { phi: bond.d, add, fine: true });
  // diametri ammessi per l'acciaio; le barre date come area non hanno un diametro commerciale
  const allowed = { B450A: [5, 10], B450C: [6, 40] }[a.name], real = bars.map((b) => b.d).filter((d) => Math.abs(d - Math.round(d)) < 0.05);
  if (allowed && real.length) {
    const lo = Math.min(...real), hi = Math.max(...real), low = lo < allowed[0];
    if (low || hi > allowed[1] || a.name === 'B450A') extra('detail', 'phi-a', `Diametri ammessi per il ${a.name}`, '11.3.2.4', low ? lo : hi, low ? allowed[0] : allowed[1], low ? '>=' : '<=', 'mm', { allowed });
  }
  const thin = Math.min(W.x, W.y);
  if (thin < 50 && (o.plate || Math.max(W.x, W.y) >= 4 * thin)) R.warnings.push('Spessore minore di 50 mm: per solette e pareti gettate in opera le NTC riducono f_{cd} a 0,80·f_{cd} (par. 4.1.2.1.1.1). Il calcolo usa la f_{cd} dei dati: se serve, scrivi quella ridotta.');
  if (mem.type === 'trave') {
    const dirs = beamDirs(R), sum = (l) => l.reduce((t, b) => t + b.A, 0), cmp = [];
    const D = dirs.map((dir) => {
      const y = dir === 'y', M = y ? 'Mx' : 'My', up = faceBars(s, R, dir, 1), dn = faceBars(s, R, dir, -1), neg = R.loads.some((l) => l.flex && l.load[M] < 0), pos = !neg || R.loads.some((l) => l.flex && l.load[M] > 0);
      if (pos) cmp.push(...up); if (neg) cmp.push(...dn);
      return { dir, k: y ? '' : 'x', up, dn, pos, neg, names: y ? ['superiore', 'inferiore'] : ['destro', 'sinistro'], legs: y ? R.reb.legsY : R.reb.legsX, G: shearGeometry(s, R, dir, pos ? 1 : -1) };
    });
    for (const { dir, k, up, dn, pos, neg, names } of D) {
      for (const [on, nm, As, sg] of [[pos, names[1], sum(dn), 1], [neg, names[0], sum(up), -1]]) {
        if (!on) continue;
        const mn = minTensionSteel(s, R, sg, dir);
        extra('detail', `as-min-${k}${sg}`, `Armatura tesa minima, lembo ${nm}`, '4.1.6.1.1, [4.1.45]', As / 100, mn.As / 100, '>=', 'cm²', { mn });
      }
      // il limite del 4% vale per l'armatura tesa e per quella compressa, ognuna da sola
      const top = sum(up) > sum(dn);
      extra('detail', 'as-max' + (k && '-x'), `Armatura massima, lembo ${names[top ? 0 : 1]}`, '4.1.6.1.1', Math.max(sum(up), sum(dn)) / 100, (0.04 * Ac) / 100, '<=', 'cm²');
    }
    // staffe: direzione principale, e l'altra solo se porta taglio; solette e pareti non hanno questa regola
    const st2 = o.plate ? [] : D.filter((q, i) => !i || R.loads.some((l) => l.load[q.dir === 'y' ? 'Vy' : 'Vx']));
    for (const r of runs) {
      for (const { dir, k, G } of st2) {
        const id = (k && '-x') + r.id, nm = (st2.length > 1 ? `, direzione ${dir}` : '') + r.at, legs = r.reb[dir === 'y' ? 'legsY' : 'legsX'], e = { run: r.key, G, legs };
        if (r.on) {
          extra('detail', 'ast' + id, 'Staffe minime' + nm, '4.1.6.1.1', ((legs * barArea(r.phi)) / r.s) * 1000, 1.5 * G.bw, '>=', 'mm²/m', e);
          extra('detail', 's-max' + id, 'Passo massimo delle staffe' + nm, '4.1.6.1.1', r.s, Math.min(0.8 * G.d, 1000 / 3), '<=', 'mm', e);
        } else if (r.phi !== null) extra('detail', 'ast' + id, 'Staffe minime' + nm, '4.1.6.1.1', 0, 1.5 * G.bw, '>=', 'mm²/m', e);
        if (r.on) halfStirrups(s, R, r, dir, 'half' + id, nm, extra);
      }
      if (r.on && cmp.length) extra('detail', 's-comp' + r.id, 'Passo staffe per le barre compresse (15φ)' + r.at, '4.1.6.1.1', r.s, 15 * Math.min(...cmp.map((b) => b.d)), '<=', 'mm', { run: r.key });
    }
    endSupport(R, D[0], extra);
    if (seis) {
      const { dir, up, dn, pos, neg, names, G } = D[0], b = G.bw, h = W[dir], bh = b * h, two = (l) => l.filter((q) => q.d >= 13.9).length;
      extra('detail', 'b-min', 'Larghezza della trave', '7.4.6.1.1', b, 200, '>=', 'mm');
      extra('detail', 'b-h', 'Rapporto b/h', '7.4.6.1.1', b / h, 0.25, '>=', '');
      extra('detail', 'n14', 'Barre φ ≥ 14 su ciascun lembo', '7.4.6.2.1', Math.min(two(up), two(dn)), 2, '>=', '');
      for (const [on, nm, As, Ao, sg] of [[pos, names[1], sum(dn), sum(up), 1], [neg, names[0], sum(up), sum(dn), -1]]) {
        if (!on) continue;
        extra('detail', 'rho-min-' + sg, `ρ minimo, lembo ${nm}`, '7.4.6.2.1, [7.4.26]', (As / bh) * 100, (1.4 / a.fyk) * 100, '>=', '%');
        extra('detail', 'rho-max-' + sg, `ρ massimo, lembo ${nm}`, '7.4.6.2.1, [7.4.26]', (As / bh) * 100, (Ao / bh + 3.5 / a.fyk) * 100, '<=', '%');
        extra('detail', 'comp-' + sg, `Armatura compressa, lembo ${nm} teso`, '7.4.6.2.1', As > 0 ? Ao / As : 1, mem.zone ? 0.5 : 0.25, '>=', '');
      }
      R.critical = (A ? 1.5 : 1) * h;
      if (mem.zone && hasSt) extra('detail', 'phi-st', 'Diametro delle staffe', '7.4.6.2.1', st.phi, 6, '>=', 'mm');
      if (mem.zone && hasSt) extra('detail', 's-crit', 'Passo staffe in zona dissipativa', '7.4.6.2.1', st.sc, Math.min(G.d / 4, A ? 175 : 225, (A ? 6 : 8) * phi.min, 24 * st.phi), '<=', 'mm');
      if (dirs.length > 1) R.warnings.push('Le regole sismiche della trave su barre e dimensioni sono controllate per il momento attorno a x, non per quello attorno a y.');
    }
  } else {
    const bmin = Math.min(P.xmax - P.xmin, P.ymax - P.ymin), As = R.reb.As;
    const NEd = Math.max(0, ...R.loads.filter((l) => l.flex).map((l) => l.load.N * kN));
    extra('detail', 'phi-min', 'Diametro minimo delle barre', '4.1.6.1.2', phi.min, 12, '>=', 'mm');
    extra('detail', 'as-min', 'Armatura minima', '4.1.6.1.2, [4.1.46]', As / 100, Math.max((0.1 * NEd) / a.fyd, 0.003 * Ac) / 100, '>=', 'cm²');
    extra('detail', 'as-max', 'Armatura massima', '4.1.6.1.2', (As / Ac) * 100, 4, '<=', '%');
    const sp = maxSpacing(s, R);
    if (sp) extra('detail', 'int', 'Interasse massimo fra le barre', seis ? '7.4.6.2.2' : '4.1.6.1.2', sp, seis ? 250 : 300, '<=', 'mm', { fine: true });
    for (const r of runs) if (r.on) {
      const std = Math.max(6, phi.max / 4), cap = A ? 0.4 * phi.max : 0;
      extra('detail', 'phi-st' + r.id, 'Diametro delle staffe' + r.at, cap > std ? '7.4.6.2.2' : '4.1.6.1.2', r.phi, Math.max(std, cap), '>=', 'mm', { run: r.key });
      extra('detail', 's-max' + r.id, 'Passo massimo delle staffe' + r.at, '4.1.6.1.2', r.s, Math.min(12 * phi.min, 250), '<=', 'mm', { run: r.key });
    } else if (r.phi !== null) extra('detail', 's-max' + r.id, 'Staffe assenti' + r.at, '4.1.6.1.2', Infinity, Math.min(12 * phi.min, 250), '<=', 'mm', { run: r.key });
    if (seis) {
      extra('detail', 'b-min', 'Lato minimo del pilastro', '7.4.6.1.2', bmin, 250, '>=', 'mm');
      extra('detail', 'rho-min', 'ρ minimo', '7.4.6.2.2, [7.4.28]', (As / Ac) * 100, 1, '>=', '%');
      if (hasSt) extra('detail', 's-crit', 'Passo staffe in zona dissipativa', '7.4.6.2.2', st.sc, Math.min(bmin / (A ? 3 : 2), A ? 125 : 175, (A ? 6 : 8) * phi.min), '<=', 'mm');
      const mx = (v) => v.reduce((t, x, i) => (i ? Math.max(t, x - v[i - 1]) : 0), 0);
      const tied = R.reb.xs ? Math.max(...R.reb.rows.map(mx), mx(R.reb.ys)) : s.bars.mode === 'ring' ? sp : null;   // in cerchio la staffa tocca tutte le barre
      if (tied) extra('detail', 'tied', 'Distanza fra barre vincolate', '7.4.6.2.2', tied, A ? 150 : 200, '<=', 'mm');
      const miss = [!sp && 'l’interasse fra le barre', !tied && 'la distanza fra le barre trattenute dalle staffe'].filter(Boolean);
      if (miss.length) R.warnings.push(`Con questa disposizione delle barre non ${miss.length > 1 ? 'sono controllati' : 'è controllata'} ${miss.join(' e ')} (par. 7.4.6.2.2)${s.shape.type === 'rect' ? ': usa «Sui quattro lati»' : ': vanno verificati sul disegno'}.`);
      const hs = Math.max(P.ymax - P.ymin, P.xmax - P.xmin), hl = mem.lp || 0;
      R.critical = Math.max(hs, hl / 6, 450, hl > 0 && hl < 3 * hs ? hl : 0);
    }
  }
  // ancoraggi: informazione, non verifica. Pilastro teso dal sisma: +50% (par. 7.4.6.2.2); barre di trave che si
  // fermano nel nodo: 1,25 fyk a partire da 6 diametri dentro il pilastro (par. 7.4.6.2.1)
  const pull = seis && mem.type === 'pilastro' && s.loads.some((l) => l.type === 'SLV' && l.N < 0) ? 1.5 : 1, node = seis && mem.type === 'trave';
  const inNode = (d, ok) => 6 * d + anchorageLength(c, d, 1.25 * a.fyk, ok);
  R.anchorPull = pull > 1;
  R.anchorage = [...new Set(bars.map((b) => Math.round(b.d)))].filter((d) => d >= 5 && d <= 40).sort((x, y) => x - y).map((d) => ({
    d, good: pull * anchorageLength(c, d, a.fyd, true), poor: pull * anchorageLength(c, d, a.fyd, false), fbd: bondStrength(c, d, true),
    ...(node ? { nodeGood: inNode(d, true), nodePoor: inNode(d, false) } : {}),
  }));
}

/**
 * Almeno meta' dell'armatura necessaria per il taglio deve essere fatta di staffe (par. 4.1.6.1.1). Le NTC non dicono se un
 * gancio conta come staffa: qui, per prudenza, si contano solo i bracci chiusi, quindi e' un'indicazione. Con i ganci in
 * minoranza la condizione segue gia' dalla verifica a taglio e non si riporta.
 */
function halfStirrups(s, R, r, dir, id, nm, extra) {
  const legs = r.reb[dir === 'y' ? 'legsY' : 'legsX'], shut = legs - r.reb.single[dir]; let need = 0, load = null;
  if (shut >= r.reb.single[dir]) return;
  for (const L of R.loads) for (const h of (L.shear && L.shear[dir] && L.shear[dir].all) || []) if (h.run === r.key && h.needs) {
    const q = requiredStirrups({ c: L.mat.concrete, bw: h.bw, d: h.d, V: Math.abs(h.V), fyd: L.mat.steel.fyd, sigCp: Math.max(0, h.sigCp), cotMin: s.opts.cotMin, cotMax: s.opts.cotMax, eff: h.G.eff });
    if (q && q.aw > need) { need = q.aw; load = L.index; }
  }
  if (need > 0) extra('detail', id, 'Staffe chiuse, senza contare i ganci' + nm, '4.1.6.1.1', ((shut * barArea(r.phi)) / r.s / need) * 100, 50, '>=', '%', { run: r.key, load, shut, need, have: (shut * barArea(r.phi)) / r.s, advisory: true });
}

/**
 * Armatura inferiore negli appoggi di estremita' (par. 4.1.6.1.1): tiene la trazione che il traliccio lascia
 * alle barre, V·a1/z = V·cot(θ)/2, con lo stesso angolo della verifica a taglio; senza staffe uno sforzo pari al taglio
 * (par. 4.1.2.3.5.1). Dove le staffe servono ma mancano non si dice nulla: prima vanno inserite. Il programma non sa se l'estremo e' un
 * appoggio di estremita', quindi e' un'indicazione.
 */
function endSupport(R, D, extra) {
  let w = null;
  if (D.dir !== 'y') return;
  for (const L of R.loads) for (const h of (L.shear && L.shear.y && L.shear.y.all) || []) if (h.V !== 0 && h.run !== 'c' && !(h.plain && h.needs)) { const F = h.plain ? Math.abs(h.V) : (Math.abs(h.V) * h.cot) / 2; if (!w || F > w.F) w = { F, h, load: L.index, fyd: L.mat.steel.fyd }; }
  if (w) extra('detail', 'as-end', 'Armatura inferiore negli appoggi di estremità', '4.1.6.1.1', D.dn.reduce((t, b) => t + b.A, 0) / 100, w.F / w.fyd / 100, '>=', 'cm²', { end: w, advisory: true });
}

/**
 * Interasse massimo fra barre vicine della prima fila, seguendo il contorno esterno: serve alle disposizioni a strati
 * e per coordinate. Una barra e' in prima fila se il suo ricoprimento supera il minimo di non piu' di 30 mm.
 */
function rowSpacing(R) {
  const out = R.contours.filter((c) => signedArea(c) > 0);
  if (out.length !== 1 || R.bars.length < 2) return null;
  const c = out[0], q = R.bars.map((b) => {
    let v = Infinity, s = 0, at = 0;
    c.forEach(([ax, ay], i) => {
      const [bx, by] = c[(i + 1) % c.length], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (!L) return;
      const t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.y - ay) * dy) / (L * L))), w = Math.hypot(b.x - ax - t * dx, b.y - ay - t * dy);
      if (w < v - 1e-9) { v = w; s = at + t * L; }
      at += L;
    });
    return { b, s, e: v - b.d / 2 };
  }), e0 = Math.min(...q.map((p) => p.e)), row = q.filter((p) => p.e <= e0 + 30).sort((p, r) => p.s - r.s);
  return row.length < 2 ? null : Math.max(...row.map((p, i) => { const n = row[(i + 1) % row.length].b; return Math.hypot(n.x - p.b.x, n.y - p.b.y); }));
}

function maxSpacing(s, R) {
  if (s.bars.mode === 'perimeter') {
    const p = s.bars.perimeter, q = lowSide(p), P = R.props, off = s.cover + outerTie(s), wide = (n, d) => (P.xmax - P.xmin - 2 * off - d) / (Math.max(2, n) - 1);
    return Math.max(wide(p.nb, p.phiC), wide(q.n, q.phiC), (P.ymax - P.ymin - 2 * off - (p.phiC + q.phiC) / 2) / (Math.max(2, p.nh) - 1));
  }
  if (s.bars.mode === 'ring') return 2 * R.reb.rs * Math.sin(Math.PI / s.bars.ring.n);
  if (s.bars.mode === 'contour') {
    // barre consecutive lungo il contorno
    let mx = 0; const b = R.bars;
    for (let i = 1; i < b.length; i++) mx = Math.max(mx, Math.hypot(b[i].x - b[i - 1].x, b[i].y - b[i - 1].y));
    return Math.min(mx, s.bars.contour.step);
  }
  return rowSpacing(R);
}

// ---------------------------------------------------------------- resistenze e curve per i grafici

/**
 * Momenti resistenti retti con lo sforzo normale della combinazione scelta, con l'asse neutro parallelo all'asse del
 * momento. Se la sezione non e' simmetrica (R.skew) free contiene quelli della verifica retta: { p, n }, con l'asse
 * neutro libero di inclinarsi.
 */
export function resistances(R, index) {
  const L = R.loads[index], sec = (L && L.sec) || R.sec;
  if (!sec) return null;
  const N = L ? L.load.N * kN : 0, out = { N: N / kN };
  for (const [k, ax, sg] of [['xp', 'x', 1], ['xn', 'x', -1], ['yp', 'y', 1], ['yn', 'y', -1]]) {
    const M = sec.mrd(N, ax, sg);
    out[k] = M == null ? null : { M: M / kNm, state: sec.snapshot() };
  }
  if (R.skew) out.free = Object.fromEntries([['p', 1], ['n', -1]].map(([k, sg]) => { const q = uniaxial(sec, N, R.kind.axis, sg); return [k, q && q.MR ? { M: (sg * q.MR) / kNm, state: q.state } : null]; }));
  return out;
}

/** Resistenza con il solo momento attorno all'asse dato, di verso sg: l'altro momento e' nullo. */
export const uniaxial = (sec, N, axis, sg) => { const M = sg * 1e-3 * sec.scaleN * (sec.props.xmax - sec.props.xmin + sec.props.ymax - sec.props.ymin); return sec.check(N, axis === 'x' ? M : 0, axis === 'x' ? 0 : M); };

/**
 * Momento-curvatura allo stato limite ultimo per la combinazione scelta: asse 'x', 'y' oppure 'd' (direzione del suo
 * momento). Con lock restano fuori il secondo ordine (slender) e il nucleo confinato (ductility).
 */
export function curvatureData(s, R, axis = 'x', index = s.sel, lock = {}) {
  const L = R.loads[index], act = L && L.flex && L.flex.act, a = act && Number.isFinite(act.Mx) && Number.isFinite(act.My) ? act : L ? { N: L.load.N * kN, Mx: L.load.Mx * kNm, My: L.load.My * kNm } : { N: 0, Mx: 0, My: 0 };
  const sec = (L && L.sec) || R.sec, N = a.N;
  if (!sec) return null;
  const along = axis === 'd' && Math.hypot(a.Mx, a.My) > 1 ? [a.Mx, a.My] : axis === 'y' ? [0, a.My < 0 ? -1 : 1] : [a.Mx < 0 ? -1 : 1, 0], M = axis === 'd' ? Math.hypot(a.Mx, a.My) : axis === 'y' ? a.My : a.Mx;
  const L0 = lock.slender ? 0 : axis === 'y' ? s.member.L0y : s.member.L0x, ang = Math.atan2(along[0], along[1]), column = L0 > 0 && N > 0 && axis !== 'd';
  const mc = column ? modelColumn(sec, N, L0, ang, 60) : momentCurvatureAlong(sec, N, ...along, 60), base = { N, M: Math.abs(M), L0, axis, load: L ? L.load : null };
  if (!mc) return { reason: 'N', ...base };
  if (mc.reason || lock.confinement) return { ...mc, ...base };
  const conf = confinementOf(s, R, s.member.cd === 'A' || s.member.cd === 'B' ? s.stirrups.sc : s.stirrups.s);
  let cap = null;
  if (conf && R.reb.core && sec === R.sec) cap = ductilityCapacity(sec, N, ang, R.reb.core, confinedConcrete(R.mat.concrete, conf.sigma2));
  return { ...mc, ...base, conf, cap };
}

export { sectionProperties };
export { serviceStages, serviceRatio };
