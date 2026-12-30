// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Progetto automatico dell'armatura della sezione per l'elenco di combinazioni assegnate.
// Le soluzioni proposte vengono sempre ricontrollate con la stessa analisi usata per le verifiche.

import { barArea, steelMass } from '../engine/materials.js';
import { makeSection, usedLoads, skipLoad } from './model.js';
import { buildModel, analyze, flexRatio, stirrupRatio, confinementOf, shearGeometry, minTensionSteel, serviceRatio } from './analysis.js';
import { barSummary, minClearance, buildRebar, lowSide } from './rebar.js';
import { curvatureDuctilityDemand, requiredConfinement } from '../engine/checks.js';

export const DESIGN_DEFAULTS = {
  phis: [12, 14, 16, 18, 20, 22, 24, 26], phiSt: [8, 10, 12], sStep: 10, sMin: 60, mix: true, rows: 2, comp: 0, legMax: 350,
  max: 8, sizing: 'no', step: 50, xd: 0.35, rho: 2, target: 1,
};

const clone = (o) => JSON.parse(JSON.stringify(o));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let last = 0;
/** Lascia respirare l'interfaccia durante la ricerca. */
async function tick() { if (now() - last > 30) { await new Promise((r) => setTimeout(r, 0)); last = now(); } }

/**
 * Limiti normativi che le barre non possono cambiare (materiali, dimensioni, copriferro): si segnalano, ma non fanno
 * scartare una proposta. Quello di aderenza dipende dal diametro: a parita' di resto vengono prima le proposte che lo rispettano.
 */
export const DATA_LIMITS = new Set(['cls-min', 'steel-c', 'cover', 'b-min', 'b-h']);

const seismic = (s) => s.member.cd === 'A' || s.member.cd === 'B';
const gapFor = (s, phi) => Math.max(phi, 20, s.opts.dg + 5);

/** Flessione entro il coefficiente voluto ed esercizio soddisfatto. */
const passes = (s, m, opt) => flexRatio(s, m, opt.target) <= opt.target && serviceRatio(s, m) <= 1;

/** Tipo di disposizione progettata per la forma e il tipo di elemento. */
export function designKind(s) {
  const t = s.shape.type;
  if (t === 'circ' || t === 'regpoly') return 'ring';
  if (t === 'rect') return s.member.type === 'pilastro' || (s.member.type === 'generica' && (s.bars.mode === 'perimeter' || usedLoads(s).some((l) => l.N || l.My))) ? 'perimeter' : 'layers';
  if (t === 'tee' || t === 'ell' || t === 'dt') return s.member.type === 'pilastro' ? 'contour' : 'layers';
  return 'contour';
}

// ---------------------------------------------------------------- staffe

/** Numero di legature per rispettare la distanza fra barre vincolate. */
function tiesFor(pos, cd) {
  const n = pos.length - 2;                                       // barre intermedie
  if (n <= 0) return 0;
  const s = pos[1] - pos[0];
  if (cd === 'A' || cd === 'B') {
    const lim = cd === 'A' ? 150 : 200, every = Math.max(1, Math.floor(lim / s + 1e-6));
    return Math.min(n, Math.ceil((n + 1) / every) - 1);
  }
  // fuori zona sismica: ogni barra entro 150 mm da una barra trattenuta (EN 1992-1-1, 9.5.3)
  const reach = Math.max(1, 2 * Math.floor(150 / s + 1e-6) + (s > 150 ? 1 : 0));
  return Math.min(n, Math.max(0, Math.ceil((n + 1) / Math.max(1, reach)) - 1));
}

function spacingList(max, opt) {
  const out = [], top = Math.floor((max + 1e-6) / opt.sStep) * opt.sStep;
  for (let v = top; v >= opt.sMin - 1e-9; v -= opt.sStep) out.push(v);
  if (!out.length && max >= 40) out.push(Math.floor(max / 5) * 5);
  return out;
}

/** Diametro minimo delle barre dei due lembi (le compresse vanno trattenute ogni 15 fi). */
function compressedPhi(m) {
  const P = m.props, H = P.ymax - P.ymin;
  return Math.min(...m.bars.filter((b) => P.ymax - b.y < 0.25 * H || b.y - P.ymin < 0.25 * H).map((b) => b.d), 40);
}

/** Staffe minime per taglio, torsione, gerarchia e regole di dettaglio. */
function designStirrups(s, opt) {
  const col = s.member.type === 'pilastro', A = s.member.cd === 'A', seis = seismic(s);
  const m0 = buildModel(s), phis = m0.bars.map((b) => b.d), pMax = Math.max(...phis), pMin = Math.min(...phis), P = m0.props;
  const phiReq = Math.max(6, col ? pMax / 4 : 0, col && A ? 0.4 * pMax : 0);
  const perim = s.bars.mode === 'perimeter';
  if (perim) {
    const free = { ...s, stirrups: { ...s.stirrups, tiesB: 99, tiesH: 99 } }, r = buildRebar(free, m0.contours);
    s.stirrups.tiesB = tiesFor(r.xs, s.member.cd); s.stirrups.tiesH = tiesFor(r.ys, s.member.cd);
  } else if (!col && s.shape.type !== 'circ' && s.shape.type !== 'regpoly') {
    const G = shearGeometry(s, m0, 'y', 1), w = G.bw - 2 * s.cover - s.stirrups.phi;
    let n = Math.max(2, Math.ceil(w / opt.legMax - 1e-6) + 1);
    if (n % 2) n++;
    s.stirrups.legsY = s.shape.type === 'box' ? 4 : n; s.stirrups.legsX = s.shape.type === 'box' ? 4 : 2;
  }
  const maxTies = perim ? [Math.max(s.bars.perimeter.nb, lowSide(s.bars.perimeter).n) - 2, s.bars.perimeter.nh - 2] : [0, 0];
  // direzioni in cui valgono le regole sulle staffe: quella principale, e l'altra se porta taglio
  const Mx = s.loads.some((l) => l.Mx), My = s.loads.some((l) => l.My), main = My && !Mx ? 'x' : 'y', dirs = ['y', 'x'].filter((k) => k === main || (My && Mx && s.loads.some((l) => l[k === 'y' ? 'Vy' : 'Vx'])));
  const d = shearGeometry(s, m0, main, 1).d;
  let best = null;
  for (let extra = 0; extra < (perim ? 3 : 1); extra++) {
    if (extra && (s.stirrups.tiesB + extra - 1 >= maxTies[0]) && (s.stirrups.tiesH + extra - 1 >= maxTies[1])) break;
    for (const phi of opt.phiSt) {
      if (phi < phiReq - 1e-6) continue;
      const t = clone(s);
      t.stirrups.phi = phi;
      t.stirrups.tiesB = Math.min(maxTies[0], s.stirrups.tiesB + extra); t.stirrups.tiesH = Math.min(maxTies[1], s.stirrups.tiesH + extra);
      const m = buildModel(t), rule = (k) => { const G = shearGeometry(t, m, k, 1); return Math.min(0.8 * G.d, ((k === 'y' ? m.reb.legsY : m.reb.legsX) * barArea(phi) * 1000) / (1.5 * G.bw)); };
      const sMax = col ? Math.min(12 * pMin, 250) : Math.min(1000 / 3, 15 * compressedPhi(m0), ...dirs.map(rule));
      let found = null;
      t.stirrups.sc = opt.sMin;                      // prima il passo corrente, poi quello della zona dissipativa
      for (const v of spacingList(sMax, opt)) { t.stirrups.s = v; if (stirrupRatio(t, m) <= opt.target) { found = v; break; } }
      if (found == null) continue;
      t.stirrups.s = found;
      if (seis) {
        const bmin = Math.min(P.xmax - P.xmin, P.ymax - P.ymin);
        const lim = col ? Math.min(bmin / (A ? 3 : 2), A ? 125 : 175, (A ? 6 : 8) * pMin) : Math.min(d / 4, A ? 175 : 225, (A ? 6 : 8) * pMin, 24 * phi);
        let sc = null;
        for (const v of spacingList(Math.min(lim, found), opt)) { t.stirrups.sc = v; if (stirrupRatio(t, m) <= opt.target && (!col || confined(t, m))) { sc = v; break; } }
        if (sc == null) continue;
        t.stirrups.sc = sc;
      } else t.stirrups.sc = Math.min(found, s.stirrups.sc || found);
      const vol = (barArea(phi) * (m.reb.legsX * (P.xmax - P.xmin) + m.reb.legsY * (P.ymax - P.ymin))) / (seis ? (t.stirrups.s + t.stirrups.sc) / 2 : t.stirrups.s);
      const cost = vol * (t.stirrups.s < 100 ? 1.15 : 1);
      if (!best || cost < best.cost * 0.98) best = { cost, st: t.stirrups };
    }
    if (best) break;
  }
  if (!best) return false;
  Object.assign(s.stirrups, best.st);
  return true;
}

/** Confinamento richiesto nelle zone dissipative dei pilastri. */
function confined(s, m) {
  const cf = confinementOf(s, m, s.stirrups.sc), mem = s.member;
  if (!cf) return true;
  if (cf.omega < (mem.base && mem.cd === 'A' ? 0.12 : 0.08)) return false;
  if (!mem.base) return true;
  const N = Math.max(0, ...s.loads.filter((l) => l.type === 'SLV').map((l) => l.N * 1e3)), P = m.props;
  const nu = N / (P.A * m.mat.concrete.fcd), bc = Math.min(P.xmax - P.xmin, P.ymax - P.ymin);
  return cf.alpha * cf.omega >= requiredConfinement(curvatureDuctilityDemand(mem.q0, mem.T1, mem.TC), nu, m.mat.steel.eyd, bc, Math.min(cf.b0, cf.h0));
}

// ---------------------------------------------------------------- pilastri

function* columnPatterns(s, opt) {
  const g = s.shape, off = s.cover + 8 + 8, seis = seismic(s), lim = seis ? 250 : 300;
  const lo = (L) => Math.max(2, Math.ceil((L - 2 * off) / lim - 1e-6) + 1), hi = (L) => Math.max(2, Math.floor((L - 2 * off) / 70) + 1);
  for (let nb = lo(g.b); nb <= Math.min(10, hi(g.b)); nb++) for (let nh = lo(g.h); nh <= Math.min(12, hi(g.h)); nh++) {
    // si scartano le disposizioni molto squilibrate fra i due lati
    const r = (g.b / (nb - 1)) / (g.h / (nh - 1));
    if (r > 3.2 || r < 1 / 3.2) continue;
    yield { nb, nh };
  }
}

async function designColumn(s0, opt, onProgress) {
  const P = s0.shape, Ac = P.b * P.h, seis = seismic(s0), pats = [...columnPatterns(s0, opt)], cand = [];
  const NEd = Math.max(0, ...s0.loads.map((l) => l.N * 1e3)), fyd = buildModel(s0).mat.steel.fyd;
  const AsMin = Math.max((0.1 * NEd) / fyd, (seis ? 0.01 : 0.003) * Ac), AsMax = 0.04 * Ac, phis = opt.phis.filter((d) => d >= 12);
  for (let i = 0; i < pats.length; i++) {
    const { nb, nh } = pats[i], n = 2 * nb + 2 * nh - 4;
    const make = (c, b, h) => { const t = clone(s0); t.bars.mode = 'perimeter'; t.bars.perimeter = { nb, nh, phiC: c, phiB: b, phiH: h, low: null }; return t; };
    const okFlex = (t) => { const m = buildModel(t); return minClearance(m.bars).gap >= gapFor(t, Math.max(...m.bars.map((b) => b.d))) - 0.5 && passes(t, m, opt); };
    let lo = phis.findIndex((d) => n * barArea(d) >= AsMin), hit = -1;
    if (lo < 0) continue;
    // il dominio cresce col diametro: ricerca dicotomica del minimo che verifica
    let a = lo, b = phis.length - 1;
    while (a <= b) {
      const k = (a + b) >> 1;
      if (n * barArea(phis[k]) > AsMax) { b = k - 1; continue; }
      if (okFlex(make(phis[k], phis[k], phis[k]))) { hit = k; b = k - 1; } else a = k + 1;
      await tick();
    }
    if (hit >= 0) {
      const d = phis[hit]; cand.push(make(d, d, d));
      if (opt.mix && n > 4) for (const [q, r] of [[1, 1], [1, 2], [0, 1], [0, 2]]) {        // spigoli piu' grossi dei lati
        const c = phis[hit + q], e = phis[hit + q - r];
        if (!c || !e || c === e || 4 * barArea(c) + (n - 4) * barArea(e) < AsMin) continue;
        const t = make(c, e, e);
        if (4 * barArea(c) + (n - 4) * barArea(e) < n * barArea(d) && okFlex(t)) cand.push(t);
        await tick();
      }
    }
    if (onProgress) onProgress((0.8 * (i + 1)) / pats.length);
  }
  return cand;
}

async function designRing(s0, opt) {
  const g = s0.shape, cs = g.type === 'circ' ? 1 : Math.cos(Math.PI / g.nv), R = g.type === 'circ' ? g.D / 2 : g.R, cand = [];
  const m0 = buildModel(s0), Ac = m0.props.A, seis = seismic(s0), NEd = Math.max(0, ...s0.loads.map((l) => l.N * 1e3));
  const AsMin = Math.max((0.1 * NEd) / m0.mat.steel.fyd, (seis ? 0.01 : 0.003) * Ac), phis = opt.phis.filter((d) => d >= 12);
  const r0 = R * cs - s0.cover - 18, lim = seis ? Math.min(250, s0.member.cd === 'A' ? 150 : 200) : 300, nMin = Math.max(6, Math.ceil(Math.PI / Math.asin(Math.min(1, lim / (2 * r0)))));
  const step = g.type === 'regpoly' ? g.nv : 1, start = Math.ceil(nMin / step) * step;
  for (let n = start; n <= Math.max(start, Math.floor((2 * Math.PI * r0) / 75)); n += step) {
    for (const d of phis) {
      if (n * barArea(d) < AsMin || n * barArea(d) > 0.04 * Ac) continue;
      const t = clone(s0); t.bars.mode = 'ring'; t.bars.ring = { ...t.bars.ring, n, phi: d, dc: null };
      const m = buildModel(t);
      if (minClearance(m.bars).gap < gapFor(t, d)) break;
      if (passes(t, m, opt)) { cand.push(t); break; }
      await tick();
    }
  }
  return cand;
}

async function designContour(s0, opt) {
  const m0 = buildModel(s0), Ac = m0.props.A, seis = seismic(s0), col = s0.member.type === 'pilastro', cand = [];
  const NEd = Math.max(0, ...s0.loads.map((l) => l.N * 1e3)), AsMin = col ? Math.max((0.1 * NEd) / m0.mat.steel.fyd, (seis ? 0.01 : 0.003) * Ac) : 0;
  for (const step of [250, 200, 175, 150, 125, 100, 80]) {
    if (seis && step > 250) continue;
    for (const d of opt.phis.filter((q) => q >= 12)) {
      const t = clone(s0); t.bars.mode = 'contour'; t.bars.contour = { phi: d, step };
      const m = buildModel(t), As = m.reb.As;
      if (As < AsMin || As > 0.04 * Ac) continue;
      if (minClearance(m.bars).gap < gapFor(t, d)) break;
      if (passes(t, m, opt)) { cand.push(t); break; }
      await tick();
    }
  }
  return cand;
}

// ---------------------------------------------------------------- travi

/** Tutte le combinazioni di barre di un lembo che stanno in larghezza, in ordine di costo. */
function rowOptions(s, m, top, opt) {
  const g = s.shape, seis = seismic(s), min = seis ? 14 : 12, out = [];
  const zone = top && (g.type === 'dt') ? 'ala' : !top && g.type === 'dt' ? 'ala' : undefined;
  const w0 = g.type === 'rect' || g.type === 'box' ? g.b : zone === 'ala' ? (top ? g.bs : g.bi) : g.bw;
  const w = w0 - 2 * (s.cover + s.stirrups.phi);
  const fits = (n1, d1, n2, d2) => n1 * d1 + n2 * d2 + (n1 + n2 - 1) * gapFor(s, Math.max(d1, d2)) <= w + 0.5;
  const phis = opt.phis.filter((d) => d >= min), nLow = Math.max(2, Math.ceil(w / 300) + 1);       // interasse in larghezza <= 30 cm
  const add = (layers, A, n) => out.push({ layers: layers.map((l) => ({ pos: top ? 'top' : 'bottom', ...(zone ? { zone } : {}), ...l })), A, n, cost: A * (1 + 0.006 * n) + (layers.length > 1 ? 40 : 0) + (layers.some((l) => l.n2) ? 15 : 0) });
  for (const d of phis) {
    let nMax = 0;
    for (let n = nLow; n <= 24 && fits(n, d, 0, 0); n++) { nMax = n; add([{ n, phi: d }], n * barArea(d), n); }
    if (opt.rows > 1 && nMax >= 2) for (let k = 2; k <= nMax; k++) add([{ n: nMax, phi: d }, { n: k, phi: d }], (nMax + k) * barArea(d), nMax + k);
    if (opt.mix) for (const e of phis) {
      if (e >= d || d - e > 6) continue;
      for (let n1 = 2; n1 <= 8; n1++) for (let n2 = 1; n2 <= 8; n2++) if (n1 + n2 >= nLow && (n1 % 2 === 0 || n2 % 2 === 0) && fits(n1, d, n2, e)) add([{ n: n1, phi: d, n2, phi2: e }], n1 * barArea(d) + n2 * barArea(e), n1 + n2);
    }
  }
  return out.sort((a, b) => a.cost - b.cost);
}

async function designBeam(s0, opt, onProgress) {
  const seis = seismic(s0), base = clone(s0), cand = [];
  base.bars.mode = 'layers';
  const m0 = buildModel(base), H = m0.props.ymax - m0.props.ymin, uls = s0.loads.filter((l) => l.type === 'SLU' || l.type === 'SLV' || l.type === 'ECC');
  const hasT = uls.some((l) => l.T), sides = hasT || H > 700 ? Math.max(1, Math.ceil((H - 100) / 300) - 1) : 0;
  const side = sides && H > 350 ? [{ pos: 'side', n: sides, phi: 12 }] : [];
  // con trazione o flessione laterale entrambi i lembi sono determinanti per tutte le combinazioni
  const both = s0.loads.some((l) => l.N < 0 || l.My);
  const neg = both || s0.loads.some((l) => l.Mx < 0), pos = both || !neg || s0.loads.some((l) => l.Mx > 0);
  const tops = rowOptions(base, m0, true, opt), bots = rowOptions(base, m0, false, opt);
  if (!tops.length || !bots.length) return cand;
  const G = shearGeometry(base, m0, 'y', 1), a = m0.mat.steel, bh = G.bw * H;
  const codeOf = (sg) => Math.max(s0.member.type === 'trave' ? minTensionSteel(base, m0, sg).As : 0, seis ? (1.4 / a.fyk) * bh : 0);
  const codeB = pos ? codeOf(1) : 0, codeT = neg ? codeOf(-1) : 0;
  const comp = Math.max(opt.comp || 0, seis ? (s0.member.zone ? 0.5 : 0.25) : 0);
  const set = (t, b) => { const q = clone(base); q.bars.layers = [...t.layers, ...side, ...b.layers]; return q; };
  const only = (sg) => { const q = clone(base); q.loads = base.loads.filter((l) => (sg > 0 ? l.Mx >= 0 : l.Mx <= 0)); if (!q.loads.length) q.loads = [{ ...base.loads[0], Mx: 0, My: 0, N: 0 }]; return q.loads; };
  const lp = both ? base.loads : only(1), ln = both ? base.loads : only(-1);
  const test = (t, b, loads) => { const q = set(t, b); q.loads = loads; return passes(q, buildModel(q), opt); };
  /** Prima soluzione (in ordine di costo) che verifica; l'area cresce quasi sempre con la resistenza. */
  const cheapest = async (list, minA, ok, skip = 0) => {
    for (const o of list) {
      if (o.A < minA) continue;
      if (ok(o)) { if (skip-- <= 0) return o; }
      await tick();
    }
    return null;
  };
  const seen = new Set();
  let t = both ? tops[Math.floor(tops.length * 0.7)] : tops.find((o) => o.A >= codeT) || tops[0], b = null;
  for (let round = 0; round < 3; round++) {
    b = await cheapest(bots, Math.max(codeB, comp * t.A), (o) => !pos || test(t, o, lp));
    if (!b) b = bots[bots.length - 1];
    const t2 = await cheapest(tops, Math.max(codeT, comp * b.A), (o) => !neg || test(o, b, ln));
    if (!t2) return cand;
    if (t2 === t) break;
    t = t2;
  }
  if (onProgress) onProgress(0.4);
  // variazioni attorno all'ottimo: diametri diversi per il lembo teso e per quello compresso
  const near = async (list, ok, minA, k) => {
    const out = [], sig = new Set();
    for (const o of list) {
      if (o.A < minA) continue;
      const key = o.layers.map((l) => l.phi).join();
      if (sig.has(key) && out.length > 2) continue;
      if (ok(o)) { out.push(o); sig.add(key); if (out.length >= k) break; }
      await tick();
    }
    return out;
  };
  for (const d of opt.phis.filter((q) => q >= (seis ? 14 : 12))) {
    const mono = (list) => list.filter((o) => o.layers.every((l) => l.phi === d && !l.n2)).sort((p, q) => p.A - q.A || p.layers.length - q.layers.length);
    const bm = mono(bots), tm = mono(tops);
    let tt = both ? tm[tm.length - 1] : tm.find((o) => o.A >= codeT), bb = null;
    for (let round = 0; round < 2 && tt; round++) {
      bb = await cheapest(bm, Math.max(codeB, comp * tt.A), (o) => !pos || test(tt, o, lp));
      if (!bb) break;
      tt = await cheapest(tm, Math.max(codeT, comp * bb.A), (o) => !neg || test(o, bb, ln));
    }
    if (tt && bb && !(seis && (bb.A > tt.A + (3.5 / a.fyk) * bh || tt.A > bb.A + (3.5 / a.fyk) * bh))) {
      const key = JSON.stringify([tt.layers, bb.layers]);
      if (!seen.has(key)) { seen.add(key); cand.push(set(tt, bb)); }
    }
  }
  if (onProgress) onProgress(0.55);
  const B = await near(bots, (o) => !pos || test(t, o, lp), Math.max(codeB, comp * t.A), 9);
  if (onProgress) onProgress(0.65);
  for (const q of B) {
    const T = await near(tops, (o) => !neg || test(o, q, ln), Math.max(codeT, comp * q.A), 2);
    for (const o of T) {
      if (seis && (q.A > o.A + (3.5 / a.fyk) * bh || o.A > q.A + (3.5 / a.fyk) * bh)) continue;
      const key = JSON.stringify([o.layers, q.layers]);
      if (!seen.has(key)) { seen.add(key); cand.push(set(o, q)); }
    }
  }
  return cand;
}

// ---------------------------------------------------------------- ricerca completa

/** Quantita' di acciaio per metro di elemento, longitudinale e staffe. */
const weight = (R) => R.steel.long + R.steel.st;
/** Peso corretto per la semplicita' di posa: pochi diametri diversi, poche barre, numero pari in cerchio. */
function score(q) {
  const nd = new Set(q.R.bars.filter((b) => b.g !== 'side').map((b) => b.d)).size, odd = q.s.bars.mode === 'ring' && q.s.bars.ring.n % 2 ? 0.02 : 0;
  return q.kg * (1 + 0.035 * (nd - 1) + 0.004 * q.R.bars.length + odd);
}

async function solve(s0, opt, onProgress) {
  const kind = designKind(s0);
  const base = clone(s0);
  // con il taglio chiuso (opt.lock) le staffe restano quelle scritte: nessuno le ha verificate
  const keep = !!(opt.lock && opt.lock.shear);
  if (!keep && !(base.stirrups.phi > 0)) base.stirrups.phi = 8;
  if (!keep && !(base.stirrups.s > 0)) base.stirrups.s = 150;
  const cand = kind === 'perimeter' ? await designColumn(base, opt, onProgress) : kind === 'ring' ? await designRing(base, opt) : kind === 'contour' ? await designContour(base, opt) : await designBeam(base, opt, onProgress);
  cand.sort((a, b) => buildRebar(a, buildModel(a).contours).As - buildRebar(b, buildModel(b).contours).As);
  const sols = [], reasons = new Map(); let near = [];
  for (const t of cand) {
    if (sols.length >= 3 * opt.max) break;
    if (!keep && !designStirrups(t, opt)) { reasons.set('Staffe non sufficienti per taglio, torsione o confinamento', 1); await tick(); continue; }
    const R = analyze(t, opt.lock);
    await tick();
    // unmet: limiti normativi che questa armatura non rispetta
    const unmet = R.unmet.filter((q) => !DATA_LIMITS.has(q.id)), block = unmet.filter((q) => q.id !== 'cover-b');
    if (R.ok && R.ratio <= opt.target + 1e-6) (block.length ? near : sols).push({ s: t, R, As: R.reb.As, kg: weight(R), label: barSummary(R.bars), ratio: R.ratio, unmet });
    for (const q of [...R.failed, ...block]) reasons.set(q.label, (reasons.get(q.label) || 0) + 1);
  }
  // se nessuna armatura rispetta tutti i limiti si propongono quelle che resistono, dicendo che cosa manca
  if (!sols.length && opt.sizing === 'no') { near.sort((a, b) => a.unmet.length - b.unmet.length); near = near.filter((q) => q.unmet.length === near[0].unmet.length); sols.push(...near); }
  if (onProgress) onProgress(1);
  for (const q of sols) q.score = score(q);
  sols.sort((a, b) => a.unmet.length - b.unmet.length || a.score - b.score);
  return { kind, solutions: sols.slice(0, opt.max), tried: cand.length, reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]).map((r) => r[0]) };
}

/**
 * Progetta l'armatura; se richiesto cerca anche la dimensione minima ('b' o 'h') con
 * x/d e percentuale di armatura entro i limiti scelti.
 */
export async function designSection(section, options = {}, onProgress = null) {
  const opt = { ...DESIGN_DEFAULTS, ...options };
  last = now();
  const s0 = makeSection(section);
  s0.loads = usedLoads(s0);                                         // solo le componenti previste dal tipo di verifica
  if (opt.lock && (opt.lock.service || opt.lock.seismic)) { s0.loads = s0.loads.filter((l) => !skipLoad(l, opt.lock)); s0.sel = 0; if (!s0.loads.length) return { solutions: [], message: 'Scrivi almeno una combinazione SLU.' }; }
  const m = buildModel(s0);
  if (m.errors.length) return { solutions: [], message: m.errors[0] };
  if (s0.cover === null) return { solutions: [], message: 'Scrivi prima il copriferro netto.' };
  if (!s0.loads.some((l) => l.N || l.Mx || l.My || l.Vy || l.Vx || l.T)) return { solutions: [], message: 'Inserisci almeno una combinazione di carico con sollecitazioni diverse da zero.' };
  if (opt.sizing === 'no' || !['rect', 'tee', 'ell', 'circ'].includes(s0.shape.type)) {
    const r = await solve(s0, opt, onProgress);
    return { ...r, message: r.solutions.length ? '' : explainFailure(s0, r) };
  }
  // dimensione cercata a passi, dal valore minimo plausibile in su
  const key = s0.shape.type === 'circ' ? 'D' : opt.sizing === 'b' && s0.shape.type === 'rect' ? 'b' : 'h';
  const min = s0.member.type === 'pilastro' ? 250 : 200, max = key === 'b' ? 3000 : 2500;
  for (let v = min; v <= max; v += opt.step) {
    const t = clone(s0); t.shape[key] = v;
    if (t.shape.hf && key === 'h' && v <= t.shape.hf + 100) continue;
    if (buildModel(t).errors.length) continue;
    const r = await solve(t, { ...opt, max: 4 }, null);
    if (onProgress) onProgress(Math.min(0.9, (v - min) / 800));
    const good = r.solutions.filter((q) => {
      const rho = (q.As / q.R.props.A) * 100, xd = Math.max(0, ...q.R.loads.filter((l) => l.flex && l.flex.state).map((l) => l.flex.state.xd || 0));
      return rho <= opt.rho && (s0.member.type === 'pilastro' || xd <= opt.xd);
    });
    if (good.length) return { ...r, solutions: good, sized: { key, v }, message: '' };
    await tick();
  }
  return { solutions: [], message: 'Nessuna dimensione entro i limiti soddisfa tutte le combinazioni.' };
}

function explainFailure(s, r) {
  if (!r.tried) return 'Con queste dimensioni e questi diametri nessuna armatura porta le sollecitazioni: aumenta la sezione, la classe del calcestruzzo o i diametri ammessi.';
  return `Nessuna delle ${r.tried} disposizioni provate soddisfa tutte le verifiche. Da rivedere: ${r.reasons.slice(0, 3).join('; ') || 'dettagli costruttivi'}.`;
}

export { steelMass };
