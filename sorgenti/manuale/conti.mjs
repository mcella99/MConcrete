// I conti «a mano» del documento «Calcoli svolti»: formule chiuse per la sezione rettangolare, scritte apposta e senza
// usare il motore del programma, cosi' il confronto finale ha senso. Unita': N, mm, MPa. Quote y misurate dal lembo superiore.

const sq = (v) => v * v;
/** Zero di f fra a e b, per bisezione. */
export function root(f, a, b) { let fa = f(a); for (let i = 0; i < 70; i++) { const m = (a + b) / 2, v = f(m); if ((v > 0) === (fa > 0)) { a = m; fa = v; } else b = m; } return (a + b) / 2; }

// ---- materiali: C25/30 e B450C
export const M = { fck: 25, gc: 1.5, acc: 0.85, ec2: 0.002, ecu: 0.0035, fyk: 450, gs: 1.15, Es: 200000, euk: 0.075, EsE: 210000 };
M.fcd = (M.acc * M.fck) / M.gc; M.fcm = M.fck + 8; M.fctm = 0.3 * M.fck ** (2 / 3); M.Ecm = 22000 * (M.fcm / 10) ** 0.3;
M.fyd = M.fyk / M.gs; M.eyd = M.fyd / M.Es; M.eud = 0.9 * M.euk; M.fctd = (0.7 * M.fctm) / M.gc; M.ne = M.EsE / M.Ecm;
export const r = M.ec2 / M.ecu, B1 = 1 - r / 3, B2 = 1 - (0.5 - (r * r) / 12) / B1;                       // riempimento e baricentro a rottura
export const bar = (d) => (Math.PI * d * d) / 4;
export const sigS = (e) => Math.max(-M.fyd, Math.min(M.fyd, M.Es * e)), sigC = (e) => (e <= 0 ? 0 : e >= M.ec2 ? M.fcd : M.fcd * (1 - sq(1 - e / M.ec2)));

// ---- sezioni: strati di barre [quota y, area, testo]
const a18 = bar(18), dp = 35 + 8 + 9;
export const T = { b: 300, h: 500, dp, d: 500 - dp, As: 4 * a18, A2: 5 * a18, rows: [[dp, 5 * a18, '5φ18'], [500 - dp, 4 * a18, '4φ18']] };
export const P = { b: 400, h: 400, dp, d: 400 - dp, As: 8 * a18, rows: [[dp, 3 * a18, '3φ18'], [200, 2 * a18, '2φ18'], [400 - dp, 3 * a18, '3φ18']] };
/** La stessa trave capovolta: momento negativo. */
export const Tneg = { ...T, As: 5 * a18, A2: 4 * a18, rows: [[dp, 4 * a18, '4φ18'], [500 - dp, 5 * a18, '5φ18']] };

/** Calcestruzzo compresso di una sezione rettangolare: risultante C e distanza yc dal lembo superiore, per eTop e asse neutro x. */
export function block(S, eTop, x) {
  if (!Number.isFinite(x)) return { C: S.b * S.h * sigC(eTop), yc: S.h / 2 };
  const s2 = (x * M.ec2) / eTop, lo = Math.max(0, x - S.h);                                            // s = distanza dall'asse neutro
  const F = (s) => { const q = Math.min(s, s2); return (q * q) / s2 - q ** 3 / (3 * s2 * s2) + Math.max(0, s - s2); }, G = (s) => { const q = Math.min(s, s2); return (2 * q ** 3) / (3 * s2) - q ** 4 / (4 * s2 * s2) + Math.max(0, s * s - s2 * s2) / 2; };
  const A = F(x) - F(lo), m = G(x) - G(lo); return { C: S.b * M.fcd * A, yc: x - m / A };
}
/** Stato della sezione retta con deformazione eTop al lembo e asse neutro x: forze di ogni strato, N e M rispetto a meta' altezza. */
export function state(S, eTop, x) {
  const k = block(S, eTop, x), rows = S.rows.map(([y, A, t]) => { const e = Number.isFinite(x) ? (eTop * (x - y)) / x : eTop, s = sigS(e), c = sigC(e); return { y, A, t, e, s, c, F: A * (s - c), z: S.h / 2 - y }; });
  const N = k.C + rows.reduce((v, q) => v + q.F, 0), Mm = k.C * (S.h / 2 - k.yc) + rows.reduce((v, q) => v + q.F * q.z, 0);
  return { ...k, eTop, x, rows, N, M: Mm, phi: Number.isFinite(x) ? eTop / x : 0, es: -rows[rows.length - 1].e };
}
/** Rottura con N assegnato, calcestruzzo a 3,5 per mille (asse neutro dentro la sezione). */
export const ultimate = (S, N) => { const x = root((v) => state(S, M.ecu, v).N - N, 1, S.h); return state(S, M.ecu, x); };
/** Rottura per un asse neutro qualsiasi: oltre h il diagramma ruota attorno al punto a 2 per mille, distante 3/7 h dal lembo. */
export const breakAt = (S, x) => (x <= S.h ? state(S, Math.min(M.ecu, (M.eud * x) / (S.rows.at(-1)[0] - x) > 0 ? (M.eud * x) / (S.rows.at(-1)[0] - x) : M.ecu), x) : state(S, (M.ec2 * x) / (x - (1 - r) * S.h), x));

// ---- momento-curvatura
/** Prima plasticizzazione: acciaio teso a eyd oppure calcestruzzo a ec2, quella con la curvatura minore. */
export function firstYield(S, N) {
  const d = S.rows.at(-1)[0], st = (x) => state(S, (M.eyd * x) / (d - x), x), xs = root((v) => st(v).N - N, 1, d * 0.999), a = st(xs), c = state(S, M.ec2, root((v) => state(S, M.ec2, v).N - N, 1, S.h * 3));
  return a.phi <= c.phi ? { ...a, by: 'acciaio' } : { ...c, by: 'calcestruzzo' };
}
export function ductility(S, N) { const y = firstYield(S, N), u = ultimate(S, N), kyd = (y.phi * u.M) / y.M; return { y, u, kyd, mu: u.phi / kyd }; }
/** Punto del diagramma per una curvatura assegnata. */
export const atCurvature = (S, N, phi) => { const f = (x) => state(S, phi * x, x), x = root((v) => f(v).N - N, 0.5, 40 * S.h); return f(x); };

// ---- pressoflessione deviata: quadrato con asse neutro inclinato. Coordinate X a destra, Y in alto, origine nel centro
const L = P.b / 2, square = [[-L, -L], [L, -L], [L, L], [-L, L]];
const clip = (p, a, b, c) => { const o = []; p.forEach((q, i) => { const w = p[(i + 1) % p.length], u = a + b * q[0] + c * q[1], v = a + b * w[0] + c * w[1]; if (u >= 0) o.push(q); if (u * v < 0) { const t = u / (u - v); o.push([q[0] + t * (w[0] - q[0]), q[1] + t * (w[1] - q[1])]); } }); return o; };
const props = (p) => { let A = 0, X = 0, Y = 0; p.forEach((q, i) => { const w = p[(i + 1) % p.length], c = q[0] * w[1] - w[0] * q[1]; A += c / 2; X += ((q[0] + w[0]) * c) / 6; Y += ((q[1] + w[1]) * c) / 6; }); return A > 1e-9 ? { A, X: X / A, Y: Y / A } : { A: 0, X: 0, Y: 0 }; };
export const barsXY = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => [i * (L - dp), -j * (L - dp)])).filter(([a, b]) => a || b);
/** Stato con inclinazione th (radianti) della direzione di compressione rispetto alla verticale e asse neutro a distanza x dallo spigolo. */
export function skew(th, x, n) {
  const nx = Math.sin(th), ny = Math.cos(th), smax = L * (nx + ny), s0 = smax - x, eps = (X, Y) => (M.ecu * (nx * X + ny * Y - s0)) / x, strips = [];
  for (let i = 0; i < n; i++) { const a = s0 + (x * (n - i - 1)) / n, b = a + x / n, p = clip(clip(square, -a, nx, ny), b, -nx, -ny), q = p.length > 2 ? props(p) : { A: 0, X: 0, Y: 0 }, e = q.A ? eps(q.X, q.Y) : 0, s = sigC(e); if (q.A) strips.push({ i, a, b, p, ...q, e, s, F: q.A * s }); }
  const bars = barsXY.map(([X, Y]) => { const e = eps(X, Y), s = sigS(e), c = sigC(e); return { X, Y, e, s, c, F: a18 * (s - c) }; }), all = [...strips, ...bars], sum = (f) => all.reduce((v, q) => v + f(q), 0);
  return { th, x, nx, ny, smax, s0, strips, bars, N: sum((q) => q.F), Mx: sum((q) => q.F * q.Y), My: sum((q) => q.F * q.X), pts: clip(square, -s0, nx, ny) };
}
export function skewUltimate(N, Mx, My, n = 400) {
  const at = (th) => skew(th, root((x) => skew(th, x, n).N - N, 20, 2 * L * (Math.sin(th) + Math.cos(th))), n), th = root((t) => { const q = at(t); return q.Mx * My - q.My * Mx; }, 0.02, Math.PI / 2 - 0.02); return at(th);
}

// ---- esercizio: sezione omogeneizzata, le barre nel calcestruzzo reagente contano n - 1
/** Sezione interamente reagente. */
export function whole(S, n) {
  const A = S.b * S.h + S.rows.reduce((v, [, a]) => v + (n - 1) * a, 0), y = ((S.b * S.h * S.h) / 2 + S.rows.reduce((v, [q, a]) => v + (n - 1) * a * q, 0)) / A;
  const J = (S.b * S.h ** 3) / 12 + S.b * S.h * sq(S.h / 2 - y) + S.rows.reduce((v, [q, a]) => v + (n - 1) * a * sq(q - y), 0); return { n, A, y, J, x: Infinity };
}
/** Sezione parzializzata con asse neutro x: area, baricentro, inerzia baricentrica, momento statico e d'inerzia rispetto all'asse neutro. */
export function cracked(S, n, x) {
  const w = S.rows.map(([y, a, t]) => ({ y, a, t, k: y < x ? n - 1 : n })), A = S.b * x + w.reduce((v, q) => v + q.k * q.a, 0), y = ((S.b * x * x) / 2 + w.reduce((v, q) => v + q.k * q.a * q.y, 0)) / A;
  const Sn = (S.b * x * x) / 2 + w.reduce((v, q) => v + q.k * q.a * (x - q.y), 0), Jn = (S.b * x ** 3) / 3 + w.reduce((v, q) => v + q.k * q.a * sq(x - q.y), 0); return { n, x, w, A, y, Sn, Jn, J: Jn - A * sq(x - y) };
}
/** Tensioni con N ed M (rispetto a meta' altezza): e = distanza del centro di pressione dall'asse neutro. */
export function service(S, n, N, Mo) {
  const f = (x) => { const c = cracked(S, n, x); return N ? N * c.Jn - (Mo + N * (x - S.h / 2)) * c.Sn : c.Sn; }, x = root(f, 1, S.h), c = cracked(S, n, x), Mn = Mo + N * (x - S.h / 2), k = Mn / c.Jn;
  return { ...c, Mn, k, sc: k * x, ss: n * k * (S.rows.at(-1)[0] - x), f };
}
/** Momento che porta il lembo teso della sezione integra alla trazione f, con N costante. */
export const momentAt = (S, w, N, f) => { const W = w.J / (S.h - w.y); return (f + N / w.A) * W - N * (S.h / 2 - w.y); };
/** Apertura delle fessure, Circolare C4.1.2.2.4.5. */
export function crack(S, q, As, c = 43, kt = 0.4) {
  const g = S.h - S.rows.at(-1)[0], hc = Math.min(2.5 * g, (S.h - q.x) / 3, S.h / 2), Ac = S.b * hc, rho = As / Ac, a = (q.ss - (kt * M.fctm * (1 + M.ne * rho)) / rho) / M.EsE, b = (0.6 * q.ss) / M.EsE, esm = Math.max(a, b), sr = 3.4 * c + (0.425 * 0.8 * 0.5 * 18) / rho;
  return { hc, lim: [2.5 * g, (S.h - q.x) / 3, S.h / 2], Ac, rho, a, b, esm, sr, wk: esm * sr };
}
/** Viscosita' e ritiro dalle Tab. 11.2.VI e 11.2.V delle NTC: umidita' 75%, carico a 30 giorni, C25/30. */
export function longTerm(S) {
  const h0 = (2 * S.b * S.h) / (2 * (S.b + S.h)), phi = 2.1 + ((h0 - 150) / 150) * (1.9 - 2.1), kh = 1 + ((h0 - 100) / 100) * (0.85 - 1), kh2 = h0 > 200 ? 0.85 + ((h0 - 200) / 100) * (0.75 - 0.85) : kh;
  const e20 = 0.49 + 0.75 * (0.3 - 0.49), e40 = 0.38 + 0.75 * (0.24 - 0.38), ec0 = (e20 + 0.25 * (e40 - e20)) / 1e3, cd = kh2 * ec0, ca = 2.5e-6 * (M.fck - 10); return { h0, phi, kh: kh2, e20, e40, ec0, cd, ca, tot: cd + ca };
}
/** Curvatura in esercizio (C4.1.2.2.2): stati 1 e 2, coefficiente zeta e valore intermedio. Mf = momento di fessurazione con fctm; open = sezione gia' fessurata da una combinazione. */
export function curvature(S, N, Mo, Mf, { phi, esh, c }, open = Mo > Mf) {
  const Ec = M.Ecm / (1 + phi), n = M.EsE / Ec, w = whole(S, n), q = service(S, n, N, Mo), part = (z, y) => { const load = (Mo + N * (y - S.h / 2)) / (Ec * z.J), St = S.rows.reduce((v, [u, a]) => v + a * (u - y), 0), sh = (esh * n * St) / z.J; return { load, St, sh, k: load + sh }; };
  const one = part(w, w.y), two = part(q, q.y), beta = Math.min(1, Mf / Mo), zeta = open ? 1 - c * beta * beta : 0; return { beta, Ec, n, w, q, one, two, zeta, k: zeta * two.k + (1 - zeta) * one.k };
}

// ---- tutto l'esempio
const kN = 1e3, kNm = 1e6;
export function solve() {
  const t = { Med: 120 * kNm, u: ultimate(T, 0), neg: ultimate(Tneg, 0), duct: ductility(T, 0) }, lt = longTerm(T), wT = whole(T, M.ne);
  const mfT = momentAt(T, wT, 0, M.fctm / 1.2), mfT2 = momentAt(T, wT, 0, M.fctm), sT = Object.fromEntries([['rara', 86], ['freq', 70], ['qp', 63]].map(([k, m]) => { const q = service(T, 15, 0, m * kNm); return [k, { ...q, m, w: crack(T, q, T.As) }]; }));
  const cT = [{ phi: 0, esh: 0, c: 1 }, { phi: lt.phi, esh: lt.tot, c: 0.5 }].map((o) => curvature(T, 0, 63 * kNm, mfT2, o));
  const p = Object.fromEntries([300, 900, 1800].map((n) => [n, ultimate(P, n * kN)])), lp = longTerm(P), wP = whole(P, M.ne), S = [['rara', 640, 92], ['freq', 570, 74], ['qp', 540, 66]];
  const sP = Object.fromEntries(S.map(([k, n, m]) => { const q = service(P, 15, n * kN, m * kNm); return [k, { ...q, n: 15, N: n, m, w: crack(P, q, 3 * a18), mdec: momentAt(P, wP, n * kN, 0), mf: momentAt(P, wP, n * kN, M.fctm / 1.2), mf2: momentAt(P, wP, n * kN, M.fctm) }]; }));
  const cP = [{ phi: 0, esh: 0, c: 1 }, { phi: lp.phi, esh: lp.tot, c: 0.5 }].map((o) => curvature(P, 540 * kN, 66 * kNm, sP.qp.mf2, o, sP.rara.m * kNm > sP.rara.mf2));
  return { t, lt, wT, mfT, mfT2, sT, cT, p, pd: ductility(P, 900 * kN), dev: skewUltimate(900 * kN, 100, 60), lp, wP, sP, cP };
}
