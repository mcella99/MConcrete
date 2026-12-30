// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Verifica a deformazione della trave (Circolare 7/2019, C4.1.2.2.2). Chi usa il programma scrive carico e vincoli in
// s.member.defl, nella parte SLE; momenti, curvature e freccia si calcolano qui e in engine/deflection.js.

import { elasticAnalysis } from '../engine/elastic.js';
import { tensionShare, serviceCurvature } from '../engine/curvature.js';
import { solveBeam, deflectionAt } from '../engine/deflection.js';
import { curvatureTimes, longTerm, serviceStages, uncracked } from './service.js';
import { kindOf } from './model.js';

/** Vincoli: [chiave, nome]; l'incastro e' a sinistra, quello di una sola estremita'. */
export const ENDS = [['aa', 'Due appoggi'], ['ia', 'Incastro e appoggio'], ['ii', 'Due incastri'], ['me', 'Sbalzo']];
export const endsName = (k) => (ENDS.find(([q]) => q === k) || ENDS[0])[1];
/** Peso del calcestruzzo armato, NTC Tab. 3.1.I [kN/m3]. */
export const CONCRETE_WEIGHT = 25;
/** La freccia riguarda le travi. */
export const canDeflect = (s) => s.member.type === 'trave' && !s.opts.onlyBars && !s.tendons.length;
const empty = (d) => ['g1', 'g2', 'q'].every((k) => d[k] === null);
/** Che cosa manca alla freccia richiesta: 'len' = la lunghezza, 'load' = nemmeno un carico; null se c'e' tutto o non e' richiesta. */
export function deflectionTodo(s) {
  const d = s.member.defl; if (!d || !canDeflect(s)) return null;
  return !((d.span || s.member.len) > 0) ? 'len' : empty(d) ? 'load' : null;
}
/** Freccia richiesta e con tutti i suoi dati. */
export const deflectionReady = (s) => !!s.member.defl && canDeflect(s) && !deflectionTodo(s);

/** Carichi al metro [kN/m]: before = presenti prima dei tramezzi, qp = quasi permanente, rare = rara. */
export function deflectionLoads(d, area) {
  const self = d.self ? (CONCRETE_WEIGHT * area) / 1e6 : 0, g1 = d.g1 || 0, g2 = d.g2 || 0, q = d.q || 0;
  return { self, g1, g2, q, psi: d.psi, before: self + g1, qp: self + g1 + g2 + d.psi * q, rare: self + g1 + g2 + q };
}

/** Legame della sezione con N = 0, a breve o a lungo termine: vedi curvatureAt. Le curvature sono lineari nel momento, quindi ne basta uno di prova. */
export function curvatureLaw(s, m, time, axis = 'x') {
  const t = curvatureTimes(s, m).find((q) => q.id === time), c = m.mat.concrete, M0 = 1e7, act = (sg) => ({ N: 0, Mx: axis === 'x' ? sg * M0 : 0, My: axis === 'x' ? 0 : sg * M0 }), of = (k) => k[axis === 'x' ? 0 : 1];
  const side = (sg) => {
    const q = serviceCurvature(m.def, act(sg), { ...t, beta: 1, cracked: true }), k = tensionShare(uncracked(s, m), act(sg), { n: t.Es / c.Ecm, fct: c.fctm, net: s.opts.net }).k;
    return { one: q.one, a1: of(q.one.load) / (sg * M0), a2: q.two.ok ? of(q.two.load) / (sg * M0) : null, s2: q.two.ok ? of(q.two.sh) : 0, Mf: k * M0 };
  };
  const pos = side(1), neg = side(-1);
  return { time, c: t.c, phi: t.phi, esh: t.esh, n: (t.Es * (1 + t.phi)) / c.Ecm, a1: pos.a1, s1: of(pos.one.sh), pos, neg };
}

/**
 * Freccia della trave, null se non e' richiesta. Prima la combinazione rara, che decide dove la sezione si fessura; poi la
 * quasi permanente, subito e a lungo termine, con quelle fessure gia' aperte. Con walls anche la parte che nasce dopo
 * la costruzione dei tramezzi: a lungo termine meno quella istantanea dei carichi gia' presenti. Non si toglie la viscosita'
 * maturata prima, a favore di sicurezza.
 */
export function deflectionOf(s, m) {
  const d = s.member.defl; if (!d || !canDeflect(s) || !m.contours.length) return null;
  const L = d.span || s.member.len || 0, wait = deflectionTodo(s), base = { spec: d, ends: d.ends, L, p: deflectionLoads(d, m.props.A), span: d.ends === 'me' && d.twice ? 2 * L : L };
  if (wait) return { ...base, todo: wait };
  const k = kindOf(s), axis = k.id !== 'deviata' && k.axis === 'y' ? 'y' : 'x', short = curvatureLaw(s, m, 'breve', axis), long = curvatureLaw(s, m, 'lungo', axis), beam = (p, law, before = null) => solveBeam({ L, ends: d.ends, p, law, before });
  const rare = beam(base.p.rare, short), now = rare.ok && beam(base.p.qp, short, rare), end = rare.ok && beam(base.p.qp, long, rare), first = d.walls ? beam(base.p.before, short) : null;
  if (!rare.ok || !now.ok || !end.ok || (first && !first.ok)) return { ...base, axis, failed: true };
  const R = { ...base, axis, laws: { short, long }, long: longTerm(s, m), rare, now, end, first, f: Math.abs(end.max.v), limit: base.span / 250 };
  if (first) {
    const pts = end.pts.map((q) => ({ x: q.x, v: q.v - deflectionAt(first, q.x) })), top = pts.reduce((b, q) => (Math.abs(q.v) > Math.abs(b.v) ? q : b));
    R.after = { pts, max: top }; R.fw = Math.abs(top.v); R.limitW = base.span / 500;
  }
  // le curvature sono elastiche: se l'acciaio in combinazione rara supera il suo limite la freccia vera e' maggiore
  const Ms = [Math.max(...rare.pts.map((q) => q.M)), Math.min(...rare.pts.map((q) => q.M))], act = (M) => ({ N: 0, Mx: axis === 'x' ? M : 0, My: axis === 'x' ? 0 : M });
  R.sigS = Math.max(0, ...serviceStages(s, m).flatMap(({ n }) => Ms.filter((M) => Math.abs(M) > 1).map((M) => { const e = elasticAnalysis(m.def, act(M), { n, np: s.opts.nP, net: s.opts.net }); return e.ok ? e.sigS : 0; })));
  return R;
}

/** Lunghezza complessiva dei tratti fessurati [mm]. */
export const crackedLength = (b) => b.zones.reduce((t, [a, c]) => t + c - a, 0);
/** Punto in cui il momento e' piu' grande in modulo: { x, M, k, k1, k2, zeta, cracked, v }. */
export const peakOf = (b) => b.pts.reduce((o, q) => (Math.abs(q.M) > Math.abs(o.M) * (1 + 1e-9) ? q : o));

/** Punti alla stessa distanza fra loro, per tabelle e relazione: [{ x, M, k, zeta, cracked, v, now, first }]. */
export function deflectionRows(D, n = 10) {
  return Array.from({ length: n + 1 }, (_, i) => { const x = (D.L * i) / n, q = D.end.pts.reduce((b, p) => (Math.abs(p.x - x) < Math.abs(b.x - x) ? p : b)); return { ...q, x, now: deflectionAt(D.now, x), first: D.first ? deflectionAt(D.first, x) : null }; });
}
