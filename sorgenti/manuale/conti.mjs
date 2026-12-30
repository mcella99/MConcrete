// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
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
// pilastri in cui comanda l'eccentricita' minima: 25x60 con 6φ16 (Q lungo il lato di 60, Qy lungo quello di 25) e 30x30 con 4φ16
const a16 = bar(16), d6 = 35 + 8 + 8;
export const Q = { b: 250, h: 600, As: 6 * a16, rows: [[d6, 2 * a16, '2φ16'], [300, 2 * a16, '2φ16'], [600 - d6, 2 * a16, '2φ16']] };
export const Qy = { b: 600, h: 250, As: 6 * a16, rows: [[d6, 3 * a16, '3φ16'], [250 - d6, 3 * a16, '3φ16']] };
export const Q3 = { b: 300, h: 300, As: 4 * a16, rows: [[d6, 2 * a16, '2φ16'], [300 - d6, 2 * a16, '2φ16']] };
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
/** Viscosita' con la classe del calcestruzzo (NTC 11.2.10.7, valutazione piu' precisa): umidita' 75%, carico a 30 giorni. */
export function creepByClass(fck, h0) {
  const fcm = fck + 8, dry = 0.25 / (0.1 * h0 ** (1 / 3)), high = fcm > 35, a1 = (35 / fcm) ** 0.7, a2 = (35 / fcm) ** 0.2, rh = high ? (1 + dry * a1) * a2 : 1 + dry, bf = 16.8 / Math.sqrt(fcm), bt = 1 / (0.1 + 30 ** 0.2);
  return { fcm, dry, a1, a2, rh, bf, bt, phi: rh * bf * bt };
}
/** Curvatura in esercizio (C4.1.2.2.2): stati 1 e 2, coefficiente zeta e valore intermedio. Mf = momento di fessurazione con fctm; open = sezione gia' fessurata da una combinazione. */
export function curvature(S, N, Mo, Mf, { phi, esh, c }, open = Mo > Mf) {
  const Ec = M.Ecm / (1 + phi), n = M.EsE / Ec, w = whole(S, n), q = service(S, n, N, Mo), part = (z, y) => { const load = (Mo + N * (y - S.h / 2)) / (Ec * z.J), St = S.rows.reduce((v, [u, a]) => v + a * (u - y), 0), sh = (esh * n * St) / z.J; return { load, St, sh, k: load + sh }; };
  const one = part(w, w.y), two = part(q, q.y), beta = Math.min(1, Mf / Mo), zeta = open ? 1 - c * beta * beta : 0; return { beta, Ec, n, w, q, one, two, zeta, k: zeta * two.k + (1 - zeta) * one.k };
}

// ---- tutto l'esempio
const kN = 1e3, kNm = 1e6;
// ---- taglio, NTC 4.1.2.3.5
/** Traliccio [4.1.25]-[4.1.29]: cot θ e' quella che rende uguali staffe e bielle, fra 1 e 2,5. asw = area dei bracci/passo, sigma = N/Ac. */
export function truss(b, d, asw, sigma = 0) {
  const ac = sigma <= 0 ? 1 : sigma < 0.25 * M.fcd ? 1 + sigma / M.fcd : sigma <= 0.5 * M.fcd ? 1.25 : 2.5 * (1 - sigma / M.fcd);
  const raw = Math.sqrt((b * ac * 0.5 * M.fcd) / (asw * M.fyd) - 1), cot = Math.min(2.5, Math.max(1, raw)), Vs = 0.9 * d * asw * M.fyd * cot, Vc = (0.9 * d * b * ac * 0.5 * M.fcd * cot) / (1 + cot * cot);
  return { ac, raw, cot, Vs, Vc, V: Math.min(Vs, Vc), sigma };
}
/** Passo piu' largo che porta V con bracci di area Asw: prima l'inclinazione piu' bassa che le bielle sopportano, poi le staffe. */
export function pitch(b, d, Asw, V) { const v = V / (0.9 * d * b * 0.5 * M.fcd), cot = Math.min(2.5, (1 + Math.sqrt(1 - 4 * v * v)) / (2 * v)); return { cot, s: (Asw * 0.9 * d * M.fyd * cot) / V }; }
/** Solo calcestruzzo [4.1.23]; sigma = N/Ac, che conta fino a 0,2 fcd. */
export function plainShear(b, d, As, sigma = 0) { const k = Math.min(2, 1 + Math.sqrt(200 / d)), rho = Math.min(0.02, As / (b * d)), v1 = (0.18 * k * Math.cbrt(100 * rho * M.fck)) / M.gc, v2 = 0.035 * k ** 1.5 * Math.sqrt(M.fck), vs = 0.15 * Math.min(sigma, 0.2 * M.fcd); return { k, rho, v1, v2, vs, V: (Math.max(v1, v2) + vs) * b * d }; }
/** Trave 6,00 m con estremi φ8/15 e centro φ8/20, pilastro 3,20 m con φ8/10 e φ8/20: gli esempi della parte Elementi. */
export function element() {
  const a8 = bar(8), t = { d: 448, A: 2 * a8, e: { s: 150, VEd: 170 * kN, len: 1200 }, c: { s: 200, VEd: 105 * kN, len: 3600 } }, p = { d: 348, A: 3 * a8, e: { s: 100, len: 600 }, c: { s: 200, len: 2000 }, N: [{ N: 500, Vy: 50, Vx: 25 }, { N: 1200, Vy: 40, Vx: 20 }] };
  for (const k of ['e', 'c']) { const q = t[k]; Object.assign(q, truss(300, t.d, t.A / q.s)); q.ratio = q.VEd / q.V; q.max = pitch(300, t.d, t.A, q.VEd); q.ast = (t.A / q.s) * 1000; q.n = Math.ceil(q.len / q.s); }
  for (const l of p.N) for (const k of ['e', 'c']) { l[k] = truss(400, p.d, p.A / p[k].s, (l.N * kN) / 160000); l[k].ratio = (l.Vy * kN) / l[k].V; }
  for (const l of p.N) l.bare = plainShear(400, p.d, 3 * a18, (l.N * kN) / 160000);
  // sezioni intermedie del tratto centrale: [M, V, momento massimo dell'elemento]
  const a1c = (0.9 * t.d * t.c.cot) / 2, MRd = ultimate(T4, 0).M, mid = [[25, 105, null], [100, 50, 120]].map(([m, v, cap]) => { const full = m * kNm + v * kN * a1c, MEd = cap ? Math.min(full, cap * kNm) : full; return { m, v, cap, full, MEd, ratio: MEd / MRd, back: Math.max(0, v * kN * a1c - m * kNm) }; });
  return { a1c, MRd, mid, t, p, end: (t.e.VEd * t.e.cot) / 2, bare: plainShear(300, t.d, 4 * a18), none: plainShear(300, 500 - 35 - 9, 4 * a18) };
}

// ---- freccia della trave, Circolare C4.1.2.2.2
/** La trave degli esempi con la lunghezza: 4φ18 sopra e sotto. */
export const T4 = { ...T, A2: 4 * a18, rows: [[dp, 4 * a18, '4φ18'], [500 - dp, 4 * a18, '4φ18']] };
/**
 * Trave di 6 m con carico uniforme [N/mm]: prima la combinazione rara, che apre le fessure, poi la quasi permanente a breve e a lungo termine.
 * fixed = due incastri: X e' il momento d'incastro che annulla la rotazione. Per simmetria basta mezza trave, divisa in strisce di 0,1 mm.
 */
export function sagging({ g0 = 3.75, g1, g2, q, psi = 0.3 }, fixed = false) {
  const L = 6000, n = 30000, dx = L / 2 / n, lt = longTerm(T4), w = whole(T4, M.ne), Mf = momentAt(T4, w, 0, M.fctm), p = { rare: g0 + g1 + g2 + q, qp: g0 + g1 + g2 + psi * q, first: g0 + g1 };
  // le curvature crescono in proporzione al momento: bastano quelle di 100 kNm, piu' la parte del ritiro
  const time = (o) => { const v = curvature(T4, 0, 100 * kNm, Mf, o, true); return { ...o, v, a1: v.one.load / (100 * kNm), a2: v.two.load / (100 * kNm), s2: v.two.sh }; }, short = time({ phi: 0, esh: 0, c: 1 }), long = time({ phi: lt.phi, esh: lt.tot, c: 0.5 });
  const chi = (t, m, open) => { const u = Math.abs(m), k1 = m * t.a1, k2 = m === 0 ? 0 : Math.sign(m) * (u * t.a2 + t.s2), z = open ? 1 - t.c * Math.min(1, Mf / u) ** 2 : 0; return { m, open, z, k1, k2, k: z * k2 + (1 - z) * k1 }; };
  const stage = (load, t, before) => {
    const at = (x, X) => { const m = X + (load * x * (L - x)) / 2, r = before ? before.at(x).m : m; return chi(t, m, r * m > 0 && Math.abs(r) > Mf); }, sum = (g) => { let v = 0; for (let i = 0; i < n; i++) v += g((i + 0.5) * dx); return v * dx; };
    const X = fixed ? root((v) => sum((x) => at(x, v).k), (-load * L * L) / 8, 0) : 0;
    return { load, t, X, mid: X + (load * L * L) / 8, at: (x) => at(x, X), v: fixed ? -sum((x) => at(x, X).k * (L / 2 - x)) : sum((x) => at(x, X).k * x) };
  };
  const rare = stage(p.rare, short), now = stage(p.qp, short, rare), end = stage(p.qp, long, rare), first = stage(p.first, short), top = Math.max(Math.abs(rare.X), rare.mid);
  return { L, p, lt, w, Mf, short, long, rare, now, end, first, after: end.v - first.v, top, ss: service(T4, 15, 0, top).ss, s15: service(T4, 15, 0, top) };
}
/** Trave appoggiata con carichi moderati e la stessa trave con due incastri, come nell'esempio del programma. */
export const LOADS = { free: { g1: 6, g2: 8, q: 8 }, fixed: { g1: 12, g2: 9, q: 17 } };

/** Eccentricita' minima (4.1.2.3.4.2) nel 25x60: N = 1700 kN, Mx = 80 kNm, l0 = 6 m. Tre casi, vale il peggiore. */
export function smallest() {
  const e = Math.max(6000 / 200, 20), N = 1700 * kN, sx = ultimate(Q, N), sy = ultimate(Qy, N), squash = (S) => M.fcd * (S.b * S.h - S.As) + M.fyd * S.As, Me = N * e;
  const N3 = squash(Q3), N3Ed = 900 * kN; return { e, N, Me, sx, sy, NRd: squash(Q), cases: [80 * kNm / sx.M, Me / sx.M, Me / sy.M], M3: ultimate(Q3, N3Ed).M, N3, r3: N3Ed / N3 };
}

export function solve() {
  const t = { Med: 120 * kNm, u: ultimate(T, 0), neg: ultimate(Tneg, 0), duct: ductility(T, 0) }, lt = longTerm(T), wT = whole(T, M.ne);
  const mfT = momentAt(T, wT, 0, M.fctm / 1.2), mfT2 = momentAt(T, wT, 0, M.fctm), sT = Object.fromEntries([['rara', 86], ['freq', 70], ['qp', 63]].map(([k, m]) => { const q = service(T, 15, 0, m * kNm); return [k, { ...q, m, w: crack(T, q, T.As) }]; }));
  const cT = [{ phi: 0, esh: 0, c: 1 }, { phi: lt.phi, esh: lt.tot, c: 0.5 }].map((o) => curvature(T, 0, 63 * kNm, mfT2, o));
  const p = Object.fromEntries([300, 900, 1800].map((n) => [n, ultimate(P, n * kN)])), lp = longTerm(P), wP = whole(P, M.ne), S = [['rara', 640, 92], ['freq', 570, 74], ['qp', 540, 66]];
  const sP = Object.fromEntries(S.map(([k, n, m]) => { const q = service(P, 15, n * kN, m * kNm); return [k, { ...q, n: 15, N: n, m, w: crack(P, q, 3 * a18), mdec: momentAt(P, wP, n * kN, 0), mf: momentAt(P, wP, n * kN, M.fctm / 1.2), mf2: momentAt(P, wP, n * kN, M.fctm) }]; }));
  const cP = [{ phi: 0, esh: 0, c: 1 }, { phi: lp.phi, esh: lp.tot, c: 0.5 }].map((o) => curvature(P, 540 * kN, 66 * kNm, sP.qp.mf2, o, sP.rara.m * kNm > sP.rara.mf2));
  return { el: element(), min: smallest(), f1: sagging(LOADS.free), f2: sagging(LOADS.fixed, true), t, lt, wT, mfT, mfT2, sT, cT, p, pd: ductility(P, 900 * kN), dev: skewUltimate(900 * kN, 100, 60), lp, wP, sP, cP };
}
