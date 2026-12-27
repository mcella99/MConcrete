// Conti a mano e programma, uno accanto all'altro, sulle sezioni degli «Esempi». Usato dal documento e dalle prove.
import { verify, LOCK } from '../src/app/scope.js';
import { curvatureData } from '../src/app/analysis.js';
import { EXAMPLES } from '../src/app/project.js';
import { M, T, P, Tneg, solve, service, crack, whole, momentAt, curvature, longTerm } from './conti.mjs';

export const beam = () => EXAMPLES[0].make(), column = () => EXAMPLES[1].make();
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
  const G = ['Trave, SLU', 'Pilastro, SLU', 'Trave, SLE', 'Pilastro, SLE'];
  two(G[0], 'Campata', flex(U[0], 0), h.t.u, 120); two(G[0], 'Appoggio', flex(U[0], 1), h.t.neg, 145); mk(G[0], h.t.duct, duct(sB, U[0], 0));
  [300, 900, 1800].forEach((n, i) => two(G[1], `N = ${n} kN`, flex(U[1], i), h.p[n], 130)); mk(G[1], h.pd, duct(sC, U[1], 1));
  const d = h.dev, f = flex(U[2], 0); add(G[1], 'Deviata: inclinazione θ', (d.th * 180) / Math.PI, (Math.atan2(f.state.nx, f.state.ny) * 180) / Math.PI, '°', 2); add(G[1], 'Deviata: asse neutro x', d.x, f.state.x, 'mm', 2); add(G[1], 'Deviata: M_{Rd,x}', d.Mx / kNm, f.MRx / kNm, 'kNm', 2); add(G[1], 'Deviata: M_{Rd,y}', d.My / kNm, f.MRy / kNm, 'kNm', 2); add(G[1], 'Deviata: ρ_{M}', Math.hypot(100, 60) / (Math.hypot(d.Mx, d.My) / kNm), f.ratio, '', 4);
  const serv = (g, pre, R, i, q, c) => {
    const [a, b, e] = [0, 1, 2].map((k) => sle(R, i + k)); add(g, `${pre}σ_{c}, rara`, q.rara.sc, val(a, 'sc'), 'MPa', 3); add(g, `${pre}σ_{s}, rara`, q.rara.ss, val(a, 'ss'), 'MPa', 2); add(g, `${pre}σ_{c}, quasi permanente`, q.qp.sc, val(e, 'sc'), 'MPa', 3);
    add(g, `${pre}w_{k}, frequente`, q.freq.w.wk, val(b, 'w'), 'mm', 4); add(g, `${pre}w_{k}, quasi permanente`, q.qp.w.wk, val(e, 'w'), 'mm', 4); e.curv.forEach((v, k) => add(g, `${pre}χ_{m}, ${k ? 'lungo' : 'breve'} termine`, c[k].k * 1e6, Math.hypot(...v.k) * 1e6, '10⁻³ 1/m', 3));
  };
  serv(G[2], 'Campata: ', E[0], 0, h.sT, h.cT); const n = support(); serv(G[2], 'Appoggio: ', E[0], 3, n, n.c); serv(G[3], '', E[1], 0, h.sP, h.cP); return { rows, limits: [U[0], U[1]].map((R) => R.groups.find((g) => g.id === 'detail').items), U, E };
}
