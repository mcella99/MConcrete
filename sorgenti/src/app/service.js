// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Parte «SLE»: tensioni, fessurazione e deformazione della sezione nelle combinazioni di esercizio.
// Qui stanno i calcoli; il risultato completo di una sezione lo compone analyzeService (analysis.js).

import { creepCoefficient, creepByStrength, shrinkageStrain } from '../engine/materials.js';
import { elasticAnalysis, crackWidth } from '../engine/elastic.js';
import { edgeDistance } from '../engine/geometry.js';
import { tensionShare, serviceCurvature } from '../engine/curvature.js';
import { CRACK_LIMITS, CRACK_LIMITS_SENSITIVE } from '../engine/checks.js';
import { isService } from './model.js';

const kN = 1e3, kNm = 1e6;
const actions = (l) => ({ N: l.N * kN, Mx: l.Mx * kNm, My: l.My * kNm });

/**
 * Viscosita' e ritiro a tempo infinito: dalle tabelle 11.2.V, VI e VII delle NTC, se non sono scritti nei dati.
 * Con opts.phiFrom = 'cls' la viscosita' dipende anche dalla classe del calcestruzzo: creep ne riporta i fattori.
 */
export function longTerm(s, m) {
  const o = s.opts, h0 = (2 * m.props.A) / m.props.perimeter, sh = shrinkageStrain(m.mat.concrete.fck, h0, o.rh);
  const creep = o.phiC == null && o.phiFrom === 'cls' ? creepByStrength(m.mat.concrete.fcm, h0, o.t0, o.rh) : null;
  return { h0, phi: o.phiC ?? (creep ? creep.phi : creepCoefficient(h0, o.t0, o.rh)), esh: o.eshC ?? sh.total, sh, creep };
}

/**
 * Calcoli elastici delle tensioni (Circolare 7/2019, C4.1.2.2.5). Di norma uno solo, con il coefficiente n dei dati;
 * con opts.nMode = 'durata' due: a breve termine con n = Es/Ecm, a lungo termine con n = Es (1 + fi)/Ecm.
 * Per i cavi resta np, perche' le cadute lente sono gia' nella loro tensione.
 */
export function serviceStages(s, m) {
  const o = s.opts;
  if (o.nMode !== 'durata' || !m.contours.length) return [{ id: 'unico', n: o.nHom, kt: o.kt }];
  const { h0, phi } = longTerm(s, m), n = o.EsE / m.mat.concrete.Ecm;
  return [{ id: 'breve', n, kt: 0.6 }, { id: 'lungo', n: n * (1 + phi), kt: 0.4, phi, h0 }];
}

/** Stato limite di fessurazione, Tab. 4.1.IV: apertura in mm, 'dec', 'for' o undefined se non richiesto. */
export const crackLimit = (s, m, load) => { const t = m.tendons.length ? CRACK_LIMITS_SENSITIVE : CRACK_LIMITS; return (t[s.opts.env] || t.ordinarie)[load.type]; };

/**
 * Sezione con cui si cercano le soglie di fessurazione. Di norma omogeneizzata, come chiede il par. 4.1.2.2.4.5; con
 * opts.crackNtc = false il solo calcestruzzo, e nella formula di esm si usa ae = n del calcolo invece di Es/Ecm: e' il
 * modo semplificato di alcuni testi, che chi usa il programma puo' scegliere per confronto.
 */
export const uncracked = (s, m) => (s.opts.crackNtc ? m.def : { ...m.def, bars: [] });

/**
 * Decompressione e formazione delle fessure, combinazione per combinazione. k = [decompressione, fctm/1,2, fctm]: quote
 * delle sollecitazioni a cui si arriva a quelle tensioni (vedi tensionShare). fctm/1,2 e' il limite della [4.1.13] per
 * la formazione delle fessure; fctm quello della C4.1.2.2.2 per la deformazione. La sezione e' quella di uncracked, con
 * n = Es/Ecm perche' le fessure si formano all'arrivo del carico.
 * w e d dicono quale combinazione ha gia' aperto le fessure: una sezione fessurata dalla rara lo resta nella quasi
 * permanente, se il momento ha lo stesso verso. Indice della combinazione, null se nessuna. Con i cavi non si usa.
 */
export function crackHistory(s, m) {
  const c = m.mat.concrete, n = s.opts.EsE / c.Ecm;
  if (m.tendons.length) return null;
  const def = uncracked(s, m), q = s.loads.map((l) => (isService(l) ? tensionShare(def, actions(l), { n, fct: [0, c.fctm / 1.2, c.fctm], net: s.opts.net }) : null));
  const open = (i) => q.map((v, j) => (v && v.k[i] < 1 - 1e-9 ? j : -1)).filter((j) => j >= 0), side = (a, b) => a.Mx * b.Mx + a.My * b.My > 0;
  const lists = [open(1), open(2)], by = (i, j) => (lists[i].includes(j) ? j : lists[i].find((g) => side(s.loads[g], s.loads[j])) ?? null);
  return q.map((v, j) => (v ? { ...v, n, w: by(0, j), d: by(1, j) } : null));
}

/** Soletta o parete piu' sottile di 50 mm: i limiti di tensione del calcestruzzo scendono del 20% (par. 4.1.2.2.5.1). */
const thin = (s, m) => (s.opts.plate && Math.min(m.props.xmax - m.props.xmin, m.props.ymax - m.props.ymin) < 50 ? 0.8 : 1);

/** Tensioni e fessure di una combinazione. Fra due calcoli vale, voce per voce, il piu' gravoso. st = voce di crackHistory. */
export function serviceItems(s, m, load, st = null) {
  const { concrete: c, steel: a } = m.mat, o = s.opts, act = actions(load), lim = crackLimit(s, m, load), best = new Map(), red = thin(s, m);
  let main = null, top = -1;
  const stages = serviceStages(s, m).map((g) => {
    const q = { n: g.n, np: o.nP, net: o.net }, el = elasticAnalysis(m.def, act, { ...q, tension: o.tension }), k = { ...g, el, crack: null };
    const put = (group, id, label, ref, value, limit, unit, extra) => {
      const r = limit > 0 ? value / limit : value > 0 ? Infinity : 0, was = best.get(id);
      if (!was || r > was.r) best.set(id, { r, item: [group, id, label, ref, value, limit, '<=', unit, { stage: k, ...extra }] });
      if (r > top) { top = r; main = k; }
    };
    if (!el.ok) { put('stress', 'eq', 'Equilibrio della sezione parzializzata', '', Infinity, 1, '', { note: el.reason }); return k; }
    if (load.type === 'RARA') {
      put('stress', 'sc-rara', 'Tensione nel calcestruzzo', '[4.1.15]', Math.max(0, -el.sigC), red * 0.6 * c.fck, 'MPa');
      if (m.bars.length) put('stress', 'ss-rara', "Tensione nell'acciaio", '[4.1.17]', Math.max(0, el.sigS), 0.8 * a.fyk, 'MPa');
      if (m.tendons.length) put('stress', 'sp-rara', 'Tensione nei cavi', '[4.1.17]', Math.max(0, el.sigP), 0.8 * s.tendonSteel.fyk, 'MPa');
    }
    if (load.type === 'QP') put('stress', 'sc-qp', 'Tensione nel calcestruzzo', '[4.1.16]', Math.max(0, -el.sigC), red * 0.45 * c.fck, 'MPa');
    if (lim === 'dec' || lim === 'for') {
      // sezione omogeneizzata non fessurata (par. 4.1.2.2.4.5)
      const t = elasticAnalysis(m.def, act, { ...q, tension: true }).sigCt, v = t < 0.005 ? 0 : t;
      if (lim === 'dec') put('crack', 'dec', 'Decompressione', 'Tab. 4.1.IV', v, 0, 'MPa'); else put('crack', 'for', 'Formazione delle fessure', '[4.1.13]', v, c.fctm / 1.2, 'MPa');
    } else if (lim && m.bars.length) {
      // le fessure si calcolano sempre con la sezione parzializzata, anche se per le tensioni si e' scelta quella reagente
      const cr = o.tension ? elasticAnalysis(m.def, act, q) : el, whole = st && st.w === null;
      k.crack = whole || !cr.ok ? { wk: 0, cracked: false, whole: !!whole, sigS: 0 } : crackWidth(m.def, cr, { concrete: c, Es: o.EsE, kt: g.kt, ...(o.crackNtc ? {} : { ae: g.n }) });
      put('crack', 'w', 'Apertura delle fessure', 'Tab. 4.1.IV', k.crack.wk, lim, 'mm');
    }
    return k;
  });
  main ||= stages[0];
  // il disegno mostra il calcolo piu' gravoso in assoluto; per le fessure conta quello con l'apertura maggiore
  const crack = stages.reduce((b, k) => (k.crack && (!b || k.crack.wk > b.wk) ? k.crack : b), null);
  return { el: main.el, crack, stages, items: [...best.values()].map((q) => q.item) };
}

/**
 * Limite noto delle fessure con l'asse neutro inclinato. Dove lo spessore non supera 3,5 volte la distanza dell'asse delle barre
 * dal bordo, una barra sfalsata della faccia opposta divide in due la distanza fra due barre tese (vedi faceSpacing) e la
 * [C4.1.10] non si applica. Qui si riconosce il caso guardando le sole barre della faccia: restituisce la distanza che manca
 * [mm], 0 se non succede. L'apertura non cambia: serve all'avviso.
 */
export function hiddenGap(m, { crack: w, el }) {
  if (!w || !w.cracked || w.wide || w.ring || !w.strip || 1.7 * 0.75 * w.tail <= w.srmax * (1 + 1e-9)) return 0;
  const [top, mx, my] = w.strip, nx = -mx, ny = -my, { bars, contours } = m.def, [p0, px, py] = el.plane; let max = 0;
  if (Math.min(Math.abs(nx), Math.abs(ny)) < 1e-3) return 0;
  const from = (b) => b.x * nx + b.y * ny, first = Math.min(...bars.map(from)), near = bars.filter((b) => from(b) <= Math.max(top, first) + 1e-6), depth = Math.min(...near.map((b) => edgeDistance(b.x, b.y, contours, [mx, my]))), lim = 2.5 * depth + 1e-6;
  const loops = contours.map((c) => c.map(([x, y], i) => { const [u, v] = c[(i + 1) % c.length], L = Math.hypot(u - x, v - y); return { x, y, L, tx: (u - x) / L, ty: (v - y) / L }; }).filter((e) => e.L > 0)), sides = loops.flat();
  const at = (e, b) => ({ b, t: (b.x - e.x) * e.tx + (b.y - e.y) * e.ty, d: (b.y - e.y) * e.tx - (b.x - e.x) * e.ty }), on = (e, q) => q.t >= -lim && q.t <= e.L + lim && q.d > 0;
  // barre della faccia e, senza quelle piu' vicine alla faccia opposta
  const rowOf = (e) => {
    if (e.tx * ny - e.ty * nx <= 0.5) return [];
    const back = sides.filter((f) => e.tx * f.tx + e.ty * f.ty < -0.5);
    return bars.map((b) => at(e, b)).filter((q) => on(e, q) && q.d <= lim && !back.some((f) => { const o = at(f, q.b); return on(f, o) && o.d < q.d - 1e-6; })).sort((p, q) => p.t - q.t);
  };
  const gap = (p, q, d, x, y) => { if (d > max && (near.includes(p) || near.includes(q)) && p0 + px * x + py * y < 0) max = d; };
  for (const loop of loops) loop.forEach((e, i) => {
    const row = rowOf(e), f = loop[(i + 1) % loop.length], next = e.tx * f.ty - e.ty * f.tx < -1e-9 ? rowOf(f) : [];
    for (let k = 1; k < row.length; k++) { const p = row[k - 1], q = row[k], t = Math.max(0, Math.min(e.L, (p.t + q.t) / 2)); gap(p.b, q.b, q.t - p.t, e.x + t * e.tx, e.y + t * e.ty); }
    // spigolo rientrante: dall'ultima barra di una faccia alla prima dell'altra
    if (row.length && next.length && !next.some((q) => row.some((p) => p.b === q.b))) { const p = row[row.length - 1].b, q = next[0].b; gap(p, q, Math.hypot(q.x - p.x, q.y - p.y), f.x, f.y); }
  });
  return max > w.reach && max > w.spacing ? max : 0;
}

/** Coefficiente massimo delle verifiche di esercizio, per il progetto automatico. */
export function serviceRatio(s, m) {
  const st = crackHistory(s, m); let r = 0;
  s.loads.forEach((load, i) => { if (isService(load)) for (const [, , , , v, lim] of serviceItems(s, m, load, st && st[i]).items) r = Math.max(r, lim > 0 ? v / lim : v > 0 ? Infinity : 0); });
  return r;
}

/** I due tempi della deformazione: all'applicazione del carico e a tempo infinito, con viscosita' e ritiro. */
export function curvatureTimes(s, m) {
  const { phi, esh, h0, sh } = longTerm(s, m), base = { Es: s.opts.EsE, Ecm: m.mat.concrete.Ecm, net: s.opts.net };
  return [{ id: 'breve', ...base, phi: 0, esh: 0, c: 1 }, { id: 'lungo', ...base, phi, esh, c: 0.5, h0, sh }];
}

/** Curvatura della sezione in una combinazione, a breve e a lungo termine (C4.1.2.2.2). */
export function curvatures(s, m, load, st) {
  if (!st || !m.contours.length) return null;
  return curvatureTimes(s, m).map((t) => ({ id: t.id, h0: t.h0, sh: t.sh, ...serviceCurvature(m.def, actions(load), { ...t, beta: st.k[2], cracked: st.d !== null }) }));
}

/**
 * Diagramma momento-curvatura in esercizio lungo la direzione del momento assegnato, a N costante: punti { M, one, two, k }
 * con le curvature vettoriali degli stati 1, 2 e intermedio. Qui la sezione e' alla sua prima fessurazione: z = 0 fino a Mf.
 */
export function curvatureLine(s, m, dir, N, Mmax, time, points = 40) {
  const t = curvatureTimes(s, m).find((q) => q.id === time), c = m.mat.concrete, n = t.Es / c.Ecm, u = Math.hypot(dir.Mx, dir.My) || 1, at = (M) => ({ N, Mx: (dir.Mx / u) * M, My: (dir.My / u) * M });
  const def = uncracked(s, m), share = (M) => tensionShare(def, at(M), { n, fct: c.fctm, net: s.opts.net }).k, calc = (M, cracked) => ({ M, ...serviceCurvature(m.def, at(M), { ...t, beta: share(M), cracked }) });
  // con N di compressione o nullo la soglia e' un momento; con N di trazione si cerca per bisezione
  let Mf = null;
  if (N >= 0) { const k = share(Mmax); Mf = Number.isFinite(k) ? k * Mmax : Infinity; } else if (share(0) <= 1) Mf = 0; else { let a = 0, b = Mmax; if (share(b) >= 1) Mf = Infinity; else { for (let i = 0; i < 40; i++) { const h = (a + b) / 2; if (share(h) > 1) a = h; else b = h; } Mf = b; } }
  // si parte da un momento minimo: con M = 0 e N = 0 la sezione fessurata non e' definita
  const list = Array.from({ length: points + 1 }, (_, i) => (i ? (Mmax * i) / points : Mmax * 1e-6)), pts = [];
  if (Mf > 0 && Mf < Mmax) list.push(Mf);
  for (const M of list.sort((a, b) => a - b)) { if (M === Mf && Mf > 0) { pts.push(calc(M, false), calc(M, true)); continue; } pts.push(calc(M, M > Mf || Mf === 0)); }
  return { Mf, pts: pts.filter((p) => p.one.ok), time: t };
}
