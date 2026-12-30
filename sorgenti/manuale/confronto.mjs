// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Conti a mano e programma, uno accanto all'altro, sulle sezioni degli «Esempi». Usato dal documento e dalle prove.
import { verify, LOCK } from '../src/app/scope.js';
import { curvatureData } from '../src/app/analysis.js';
import { makeSection } from '../src/app/model.js';
import { EXAMPLES } from '../src/app/project.js';
import { M, T, P, Tneg, LOADS, solve, service, crack, whole, momentAt, curvature, longTerm, creepByClass } from './conti.mjs';

export const beam = () => EXAMPLES[0].make(), column = () => EXAMPLES[1].make();
/** Gli esempi della parte Elementi: trave e pilastro con le staffe a tratti. */
export const beamRuns = () => EXAMPLES.find((t) => t.id === 'es-trave-ele').make(), columnRuns = () => EXAMPLES.find((t) => t.id === 'es-pilastro-ele').make();
/** L'esempio della freccia, nella parte SLE: la stessa trave con due incastri. */
export const beamSag = () => EXAMPLES.find((t) => t.id === 'es-trave-freccia').make();
/** I due pilastri in cui comanda l'eccentricita' minima, con l0 = 6 m: 25x60 e 30x30. */
export const slender = () => [[250, 600, { mode: 'perimeter', perimeter: { nb: 2, nh: 3, phiC: 16, phiB: 16, phiH: 16 } }, 1700, 80], [300, 300, { layers: [{ pos: 'top', n: 2, phi: 16 }, { pos: 'bottom', n: 2, phi: 16 }] }, 900, 26.9]]
  .map(([b, h, bars, N, Mx]) => makeSection({ kind: 'presso', cover: 35, shape: { type: 'rect', b, h }, bars, stirrups: { phi: 8, s: 150 }, member: { type: 'pilastro', L0x: 6000, L0y: 6000 }, loads: [{ name: 'SLU', type: 'SLU', N, Mx }] }));
/** La trave degli Elementi con due combinazioni in sezioni intermedie, nel tratto centrale. */
export const between = (list) => { const s = beamRuns(); s.loads = list.map((q, i) => ({ name: `Intermedia ${i + 1}`, type: 'SLU', N: 0, Mx: q.m, My: 0, Vy: q.v, Vx: 0, T: 0, at: 'c', mid: true, ...(q.cap ? { Mxmax: q.cap } : {}) })); return s; };
/** La stessa trave su due appoggi, con i carichi del conto a mano. */
export const simply = () => { const s = beamSag(); Object.assign(s.member.defl, { ends: 'aa', ...LOADS.free }); return s; };
/** Lo stesso pilastro in pressoflessione deviata: N = 900 kN, Mx = 100 e My = 60 kNm. */
export const skewed = () => { const s = column(); s.kind = 'deviata'; s.loads = [{ name: 'SLU', type: 'SLU', N: 900, Mx: 100, My: 60, Vy: 0, Vx: 0, T: 0 }]; return s; };
const kNm = 1e6;
/** Appoggio della trave in esercizio: momenti negativi, quindi sezione capovolta. */
export function support() {
  const w = whole(Tneg, M.ne), mf2 = momentAt(Tneg, w, 0, M.fctm), lt = longTerm(Tneg), q = Object.fromEntries([['rara', 104], ['freq', 84], ['qp', 76]].map(([k, m]) => { const v = service(Tneg, 15, 0, m * kNm); return [k, { ...v, m, w: crack(Tneg, v, Tneg.As) }]; }));
  return { ...q, mf: momentAt(Tneg, w, 0, M.fctm / 1.2), mf2, c: [{ phi: 0, esh: 0, c: 1 }, { phi: lt.phi, esh: lt.tot, c: 0.5 }].map((o) => curvature(Tneg, 0, 76 * kNm, mf2, o)) };
}
/** Righe [gruppo, grandezza, a mano, programma, unita', decimali]. */
export function compare(h = solve()) {
  const rows = [], add = (...r) => rows.push(r), sB = beam(), sC = column(), sD = skewed(), U = [sB, sC, sD].map((s) => verify(s, 'slu')), E = [sB, sC].map((s) => verify(s, 'sle'));
  const flex = (R, i) => R.loads.filter((l) => l.flex)[i].flex, duct = (s, R, i) => curvatureData(R.section || s, R, 'd', i, LOCK), sle = (R, i) => R.loads.filter((l) => l.stages)[i], val = (l, id) => l.items.find((q) => q.id.startsWith(id)).value;
  const two = (g, name, f, st, M0) => { add(g, `${name}: asse neutro x`, st.x, f.state.x, 'mm', 2); add(g, `${name}: M_{Rd}`, st.M / kNm, Math.abs(f.MRx) / kNm, 'kNm', 2); add(g, `${name}: M_{Ed}/M_{Rd}`, M0 / (st.M / kNm), f.ratio, '', 4); };
  const mk = (g, d, q) => { add(g, 'Prima plasticizzazione φ′_{yd}', d.y.phi * 1e6, q.duct.k1 * 1e6, '10⁻³ 1/m', 3); add(g, 'Momento M′_{yd}', d.y.M / kNm, q.duct.M1 / kNm, 'kNm', 2); add(g, 'Curvatura ultima φ_{u}', d.u.phi * 1e6, q.ku * 1e6, '10⁻³ 1/m', 3); add(g, 'Duttilità μ_{φ}', d.mu, q.duct.mu, '', 3); };
  const G = ['Trave, SLU', 'Pilastro, SLU', 'Trave, SLE', 'Pilastro, SLE', 'Elemento trave, taglio', 'Elemento pilastro, taglio', 'Trave, freccia'];
  two(G[0], 'Campata', flex(U[0], 0), h.t.u, 120); two(G[0], 'Appoggio', flex(U[0], 1), h.t.neg, 145); mk(G[0], h.t.duct, duct(sB, U[0], 0));
  [300, 900, 1800].forEach((n, i) => two(G[1], `N = ${n} kN`, flex(U[1], i), h.p[n], 130)); mk(G[1], h.pd, duct(sC, U[1], 1));
  const d = h.dev, f = flex(U[2], 0); add(G[1], 'Deviata: inclinazione θ', (d.th * 180) / Math.PI, (Math.atan2(f.state.nx, f.state.ny) * 180) / Math.PI, '°', 2); add(G[1], 'Deviata: asse neutro x', d.x, f.state.x, 'mm', 2); add(G[1], 'Deviata: M_{Rd,x}', d.Mx / kNm, f.MRx / kNm, 'kNm', 2); add(G[1], 'Deviata: M_{Rd,y}', d.My / kNm, f.MRy / kNm, 'kNm', 2); add(G[1], 'Deviata: ρ_{M}', Math.hypot(100, 60) / (Math.hypot(d.Mx, d.My) / kNm), f.ratio, '', 4);
  // eccentricita' minima: nel 25x60 comanda il lato corto, nel 30x30 la sola compressione
  const [e1, e2] = slender().map((s) => verify(s, 'slu').loads[0]); add(G[1], '25×60, ecc. minima: M_{Rd,y}', h.min.sy.M / kNm, Math.abs(e1.flex.MRy) / kNm, 'kNm', 2); add(G[1], '25×60, ecc. minima: M_{Ed,y}/M_{Rd,y}', h.min.cases[2], e1.flex.ratio, '', 4);
  add(G[1], '30×30: N_{Rd}, sola compressione', h.min.N3 / 1e3, e2.sec.axialLimits().Nmax / 1e3, 'kN', 1); add(G[1], '30×30: N_{Ed}/N_{Rd}', h.min.r3, e2.flex.ratio, '', 4);
  const serv = (g, pre, R, i, q, c) => {
    const [a, b, e] = [0, 1, 2].map((k) => sle(R, i + k)); add(g, `${pre}σ_{c}, rara`, q.rara.sc, val(a, 'sc'), 'MPa', 3); add(g, `${pre}σ_{s}, rara`, q.rara.ss, val(a, 'ss'), 'MPa', 2); add(g, `${pre}σ_{c}, quasi permanente`, q.qp.sc, val(e, 'sc'), 'MPa', 3);
    add(g, `${pre}w_{k}, frequente`, q.freq.w.wk, val(b, 'w'), 'mm', 4); add(g, `${pre}w_{k}, quasi permanente`, q.qp.w.wk, val(e, 'w'), 'mm', 4); e.curv.forEach((v, k) => add(g, `${pre}χ_{m}, ${k ? 'lungo' : 'breve'} termine`, c[k].k * 1e6, Math.hypot(...v.k) * 1e6, '10⁻³ 1/m', 3));
  };
  serv(G[2], 'Campata: ', E[0], 0, h.sT, h.cT);
  // la campata con la viscosita' secondo la classe: C25/30 dell'esempio e, per il solo coefficiente, C45/55
  const cls = (over = {}) => { const s = beam(); s.opts.phiFrom = 'cls'; Object.assign(s.concrete, over); return verify(s, 'sle'); }, k25 = creepByClass(25, h.lt.h0), R25 = cls();
  add(G[2], 'Classe del cls: φ con C25/30', k25.phi, R25.long.phi, '', 4); add(G[2], 'Classe del cls: φ con C45/55', creepByClass(45, h.lt.h0).phi, cls({ cls: 'C45/55', fck: 45 }).long.phi, '', 4);
  add(G[2], 'Classe del cls: χ_{m}, lungo termine', curvature(T, 0, 63 * kNm, h.mfT2, { phi: k25.phi, esh: h.lt.tot, c: 0.5 }).k * 1e6, Math.hypot(...sle(R25, 2).curv[1].k) * 1e6, '10⁻³ 1/m', 3);
  const n = support(); serv(G[2], 'Appoggio: ', E[0], 3, n, n.c); serv(G[3], '', E[1], 0, h.sP, h.cP);
  // parte Elementi: la trave e il pilastro con le staffe a tratti
  const X = [beamRuns(), columnRuns()].map((s) => verify(s, 'ele')), run = (R, k) => R.element.runs.find((q) => q.key === k), bare = beamRuns(); bare.stirrups = { ...bare.stirrups, phi: 0, runs: null };
  const B = run(X[0], 'e').bare.y; add(G[4], 'Solo calcestruzzo: V_{Rd,cls}', h.el.bare.V / 1e3, B.VRd / 1e3, 'kN', 2); add(G[4], 'Estremi: V_{Ed}/V_{Rd,cls}', h.el.t.e.VEd / h.el.bare.V, B.ratio, '', 4);
  for (const [k, name] of [['e', 'Estremi'], ['c', 'Centro']]) { const q = h.el.t[k], w = run(X[0], k), u = w.use.y.h; add(G[4], `${name}: cot θ`, q.cot, u.cot, '', 3); add(G[4], `${name}: V_{Rsd}`, q.Vs / 1e3, u.VRsd / 1e3, 'kN', 2); add(G[4], `${name}: V_{Rcd}`, q.Vc / 1e3, u.VRcd / 1e3, 'kN', 2); add(G[4], `${name}: V_{Ed}/V_{Rd}`, q.ratio, w.ratio, '', 4); add(G[4], `${name}: passo massimo per il taglio`, q.max.s, w.sV, 'mm', 1); }
  add(G[4], 'Appoggio di estremità: A_{s} minima', h.el.end / M.fyd, X[0].all.find((q) => q.id === 'as-end').limit * 100, 'mm²', 1); add(G[4], 'Senza staffe, d = 456: V_{Rd,cls}', h.el.none.V / 1e3, run(verify(bare, 'ele'), 'u').use.y.h.VRd / 1e3, 'kN', 2);
  verify(between(h.el.mid), 'ele').loads.forEach((l, i) => { const q = h.el.mid[i], t = `M = ${q.m}, V = ${q.v}`; if (!i) add(G[4], 'Centro: a_{1}', h.el.a1c, l.moved.Mx.a1, 'mm', 1); add(G[4], `${t}: M_{Ed}`, q.MEd / kNm, l.moved.Mx.MEd / kNm, 'kNm', 2); add(G[4], `${t}: M_{Ed}/M_{Rd}`, q.ratio, l.flex.ratio, '', 4); if (q.back) { add(G[4], `${t}: M opposto`, q.back / kNm, Math.abs(l.back.act.Mx) / kNm, 'kNm', 2); add(G[4], `${t}: M opposto/M_{Rd}`, q.back / h.el.MRd, l.back.ratio, '', 4); } });
  h.el.p.N.forEach((l, i) => { add(G[5], `N = ${l.N}, solo calcestruzzo: V_{Rd,cls}`, l.bare.V / 1e3, X[1].loads.filter((q) => q.shear)[i].shear.y.bare.VRd / 1e3, 'kN', 2); for (const [k, name] of [['e', 'piede e testa'], ['c', 'centro']]) { const u = X[1].loads.filter((q) => q.shear)[i].shear.y.all.find((q) => q.run === k); add(G[5], `N = ${l.N}, ${name}: cot θ`, l[k].cot, u.cot, '', 3); add(G[5], `N = ${l.N}, ${name}: V_{Rcd}`, l[k].Vc / 1e3, u.VRcd / 1e3, 'kN', 2); add(G[5], `N = ${l.N}, ${name}: V_{Rd}`, l[k].V / 1e3, u.VRd / 1e3, 'kN', 2); } });
  // la freccia: due appoggi e due incastri
  const Y = [simply(), beamSag()].map((s) => verify(s, 'sle'));
  for (const [j, name] of [[0, 'Appoggi'], [1, 'Incastri']]) {
    const a = [h.f1, h.f2][j], D = Y[j].defl, put = (t, u, v, unit = 'mm', dec = 2) => add(G[6], `${name}: ${t}`, u, v, unit, dec); if (!j) add(G[6], 'Momento di fessurazione M_{f}', a.Mf / kNm, D.laws.short.pos.Mf / kNm, 'kNm', 2);
    if (j) { put('momento X, rara', a.rare.X / kNm, D.rare.X / kNm, 'kNm'); put('momento X, subito', a.now.X / kNm, D.now.X / kNm, 'kNm'); put('momento X, lungo termine', a.end.X / kNm, D.end.X / kNm, 'kNm'); }
    put('freccia subito', a.now.v, D.now.max.v); put('freccia a lungo termine', a.end.v, D.f); put('freccia prima dei tramezzi', a.first.v, D.first.max.v); put('freccia dopo i tramezzi', a.after, D.fw); put('σ_{s}, rara', a.ss, Y[j].all.find((q) => q.id === 'fss').value, 'MPa', 1);
  }
  return { X, Y, rows, limits: [U[0], U[1]].map((R) => R.groups.find((g) => g.id === 'detail').items), U, E };
}
