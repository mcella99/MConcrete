// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Analisi elastica della sezione ("metodo n") per gli stati limite di esercizio.
// Calcestruzzo non reagente a trazione (o reagente, su richiesta), acciaio lineare.
// La ricerca dell'asse neutro e' un Newton con ricerca di linea sull'energia
// potenziale, che e' convessa: converge anche in presso-flessione deviata.

import { polygonProps, principalAxes, pointInPolygon, edgeDistance, signedArea } from './geometry.js';

/** Taglio di un contorno col semipiano a + b x + c y > 0 (Sutherland-Hodgman). */
export function clipContour(p, a, b, c) {
  const out = [], n = p.length;
  for (let i = 0; i < n; i++) {
    const P = p[i], Q = p[(i + 1) % n];
    const fp = a + b * P[0] + c * P[1], fq = a + b * Q[0] + c * Q[1];
    if (fp >= 0) out.push(P);
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) {
      const t = fp / (fp - fq);
      out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
    }
  }
  return out;
}

export const clipContours = (cs, a, b, c) => cs.map((p) => clipContour(p, a, b, c)).filter((p) => p.length >= 3);

/** Momenti di area rispetto all'origine: [A, Sx, Sy, Ixx, Iyy, Ixy]. */
function rawProps(contours) {
  const q = polygonProps(contours);
  if (!q.A) return [0, 0, 0, 0, 0, 0];
  return [q.A, q.A * q.yg, q.A * q.xg, q.Ixx + q.A * q.yg * q.yg, q.Iyy + q.A * q.xg * q.xg, q.Ixy + q.A * q.xg * q.yg];
}

export function solve3(M, f) {
  const m = M.map((r, i) => [...r, f[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let j = i + 1; j < 3; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
    if (Math.abs(m[p][i]) < 1e-30) return null;
    [m[i], m[p]] = [m[p], m[i]];
    for (let j = 0; j < 3; j++) {
      if (j === i) continue;
      const k = m[j][i] / m[i][i];
      for (let c = i; c < 4; c++) m[j][c] -= k * m[i][c];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

/**
 * @param sec  { contours, bars:[{x,y,A}], tendons:[{x,y,A,sp}], ref:[x,y] }
 * @param act  { N, Mx, My } in N e Nmm, convenzioni di Section
 * @param opt  { n: 15, np: 6, tension: false, onlyBars: false, net: false }
 *             net = si toglie il calcestruzzo reagente occupato da barre e cavi (n - 1 invece di n)
 * Restituisce tensioni in MPa, positive in trazione.
 */
export function elasticAnalysis(sec, act, opt = {}) {
  const { n = 15, np = 6, tension = false, onlyBars = false, net = false } = opt;
  const bars = sec.bars || [], tendons = sec.tendons || [], ref = sec.ref || [0, 0];
  const contours = onlyBars ? [] : sec.contours;
  // azioni ridotte all'origine; la precompressione entra come azione esterna
  let N = act.N, Mx = act.Mx + act.N * ref[1], My = act.My + act.N * ref[0];
  for (const t of tendons) { const P = t.A * t.sp; N += P; Mx += P * t.y; My += P * t.x; }
  const F = [N, My, Mx];
  const S = [0, 0, 0, 0, 0, 0];
  const addPt = (A, x, y) => { S[0] += A; S[1] += A * y; S[2] += A * x; S[3] += A * y * y; S[4] += A * x * x; S[5] += A * x * y; };
  for (const b of bars) addPt((onlyBars ? 1 : n) * b.A, b.x, b.y);
  for (const t of tendons) addPt(np * t.A, t.x, t.y);

  const full = rawProps(contours);
  const holes = net && !onlyBars ? [...bars, ...tendons] : [];
  /** Fori lasciati da barre e cavi dove il calcestruzzo reagisce; u = null: sezione tutta reagente. */
  const voids = (u) => {
    const q = [0, 0, 0, 0, 0, 0];
    for (const { x, y, A } of holes) {
      if (u && u[0] + u[1] * x + u[2] * y <= 0) continue;
      q[0] += A; q[1] += A * y; q[2] += A * x; q[3] += A * y * y; q[4] += A * x * x; q[5] += A * x * y;
    }
    return q;
  };
  const Kof = (q, u = null) => {
    const o = voids(u), [A, Sx, Sy, Ix, Iy, Ixy] = q.map((v, i) => v + S[i] - o[i]);
    return [[A, Sy, Sx], [Sy, Iy, Ixy], [Sx, Ixy, Ix]];
  };
  const compressed = (u) => rawProps(clipContours(contours, u[0], u[1], u[2]));
  const energy = (u, K) => {
    let e = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) e += 0.5 * u[i] * K[i][j] * u[j];
    return e - (F[0] * u[0] + F[1] * u[1] + F[2] * u[2]);
  };

  let K = Kof(full), u = solve3(K, F), it = 0, converged = !!u;
  if (!u) return { ok: false, reason: 'Sezione labile: servono calcestruzzo compresso o almeno tre barre non allineate.' };
  if (!tension && !onlyBars) {
    converged = false;
    let Ku = Kof(compressed(u), u), E = energy(u, Ku);
    for (it = 1; it <= 200; it++) {
      const un = solve3(Ku, F);
      if (!un) break;
      const d = [un[0] - u[0], un[1] - u[1], un[2] - u[2]];
      let slope = 0;
      for (let i = 0; i < 3; i++) {
        let g = -F[i];
        for (let j = 0; j < 3; j++) g += Ku[i][j] * u[j];
        slope += g * d[i];
      }
      let t = 1, v, Kv, Ev;
      for (let h = 0; h < 40; h++) {
        v = [u[0] + t * d[0], u[1] + t * d[1], u[2] + t * d[2]];
        Kv = Kof(compressed(v), v); Ev = energy(v, Kv);
        if (Ev <= E + 1e-4 * t * slope || Math.abs(slope) < 1e-12 * (Math.abs(E) + 1e-9)) break;
        t /= 2;
      }
      u = v; Ku = Kv; E = Ev;
      if (Math.abs(slope) < 1e-14 * (Math.abs(E) + 1e-12)) { converged = true; break; }
    }
    K = Ku;
    // equilibrio effettivo: se la risultante esce dal nocciolo e non ci sono barre non si chiude
    const r = [0, 1, 2].map((i) => K[i][0] * u[0] + K[i][1] * u[1] + K[i][2] * u[2] - F[i]);
    const scale = Math.abs(F[0]) + (Math.abs(F[1]) + Math.abs(F[2])) / 100 + 1;
    if (Math.abs(r[0]) > 1e-3 * scale || !u.every(Number.isFinite)) converged = false;
  }
  if (!converged) return { ok: false, iterations: it, reason: 'Equilibrio non possibile con calcestruzzo non reagente a trazione.' };

  const at = (x, y) => u[0] + u[1] * x + u[2] * y;          // compressione positiva
  let sMax = -Infinity, sMin = Infinity, pTop = null;
  const vertices = [];
  for (const c of contours) for (const [x, y] of c) {
    const s = at(x, y);
    if (s > sMax) { sMax = s; pTop = [x, y]; }
    if (s < sMin) sMin = s;
    vertices.push({ x, y, s: tension ? -s : -Math.max(s, 0) });
  }
  const barStress = bars.map((b) => -(onlyBars ? 1 : n) * at(b.x, b.y));
  const tendonStress = tendons.map((t) => t.sp - np * at(t.x, t.y));
  const grad = Math.hypot(u[1], u[2]);
  const uniform = grad * 1000 < 1e-9 * (Math.abs(u[0]) + 1e-12);
  const x = uniform || !contours.length ? Infinity : sMax / grad;
  const nx = uniform ? 0 : u[1] / grad, ny = uniform ? 1 : u[2] / grad;
  let d = null, iT = -1, sT = -Infinity;
  if (pTop) {
    const s0 = pTop[0] * nx + pTop[1] * ny;
    bars.forEach((b, i) => {
      const di = s0 - (b.x * nx + b.y * ny);
      if (d === null || di > d) d = di;
      if (barStress[i] > sT) { sT = barStress[i]; iT = i; }
    });
  }
  return {
    ok: true, iterations: it, n: onlyBars ? 1 : n, np, plane: u, nx, ny, x, d, xd: d ? x / d : null,
    sigC: contours.length ? -Math.max(sMax, 0) : 0,           // compressione negativa
    sigCt: tension && contours.length ? Math.max(-sMin, 0) : 0,
    sigCmin: contours.length ? -sMin : 0,
    sigS: bars.length ? Math.max(...barStress) : null,         // trazione massima (o minima compressione)
    sigSc: bars.length ? Math.min(...barStress) : null,
    iT, vertices, barStress, tendonStress,
    sigP: tendons.length ? Math.max(...tendonStress) : null,
    kernel: K,
  };
}

/**
 * Caratteristiche della sezione di solo calcestruzzo e omogeneizzata. net = area netta (n - 1 invece di n);
 * puo' essere una funzione (x, y) che dice dove il calcestruzzo reagisce, per la sezione parzializzata.
 */
export function sectionProperties(sec, n = 15, np = 6, net = false) {
  const c = polygonProps(sec.contours);
  let [A, Sx, Sy, Ix, Iy, Ixy] = rawProps(sec.contours);
  const add = (a, x, y) => { A += a; Sx += a * y; Sy += a * x; Ix += a * y * y; Iy += a * x * x; Ixy += a * x * y; };
  const h = (q) => (!net || !sec.contours.length || (typeof net === 'function' && !net(q.x, q.y)) ? 0 : 1);
  for (const b of sec.bars || []) add((n - h(b)) * b.A, b.x, b.y);
  for (const t of sec.tendons || []) add((np - h(t)) * t.A, t.x, t.y);
  const xg = Sy / A, yg = Sx / A;
  const o = { A, xg, yg, Ixx: Ix - A * yg * yg, Iyy: Iy - A * xg * xg, Ixy: Ixy - A * xg * yg };
  return {
    concrete: { ...c, ...principalAxes(c.Ixx, c.Iyy, c.Ixy) },
    transformed: { ...o, ...principalAxes(o.Ixx, o.Iyy, o.Ixy) },
  };
}

/** Distanza massima fra barre tese vicine lungo il lembo teso, dove fra le due c'e' calcestruzzo. */
function tensionSpacing(bars, nx, ny, contours) {
  const q = bars.map((b) => ({ x: b.x, y: b.y, t: b.x * ny - b.y * nx })).sort((a, b) => a.t - b.t);
  let max = 0;
  for (let i = 1; i < q.length; i++) {
    const a = q[i - 1], b = q[i], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    if (b.t - a.t > max && contours.reduce((k, p) => k + (pointInPolygon(x, y, p) ? 1 : 0), 0) % 2) max = b.t - a.t;
  }
  return max;
}

/**
 * Come sopra, ma lungo la superficie di calcestruzzo teso (figura C4.1.11). Con l'asse neutro inclinato la barra vicina a
 * quella di spigolo resta spesso fuori dall'area efficace, eppure la zona larga fra le due e' tesa. Si percorrono i lati
 * rivolti al lembo teso (entro 60 gradi, come per il ricoprimento). Di ogni lato contano le barre entro 2,5 volte la distanza
 * dal bordo, come hc,ef, e agli spigoli rientranti anche quelle appena oltre. Quelle che lungo il lato si coprono, una
 * dietro l'altra, formano un gruppo: la distanza fra due gruppi vicini vale se almeno una delle loro barre e' nell'area
 * efficace e la superficie a meta' e' tesa. depth = distanza dal bordo dell'asse della barra piu' vicina.
 */
function faceSpacing(bars, eff, depth, plane, nx, ny, contours) {
  const lim = 2.5 * depth + 1e-6;
  let max = 0;
  const gap = (p, q, d, x, y) => { if (d > max && [...p, ...q].some((b) => eff.includes(b)) && plane[0] + plane[1] * x + plane[2] * y < 0) max = d; };
  for (const c of contours) {
    const side = c.map(([x, y], i) => { const [u, v] = c[(i + 1) % c.length], L = Math.hypot(u - x, v - y); return { x, y, L, tx: (u - x) / L, ty: (v - y) / L }; }).filter((e) => e.L > 0), m = side.length;
    const tense = (e) => e.tx * ny - e.ty * nx > 0.5, inward = (e, f) => e.tx * f.ty - e.ty * f.tx < -1e-9, start = side.findIndex((e) => !tense(e));
    let last = null;
    for (let i = 1; i <= m; i++) {
      const e = side[(start + i) % m];
      if (!tense(e)) { last = null; continue; }
      const lo = inward(side[(start + i - 1) % m], e) ? -lim : 0, hi = e.L + (inward(e, side[(start + i + 1) % m]) ? lim : 0);
      const row = bars.map((b) => ({ b, t: (b.x - e.x) * e.tx + (b.y - e.y) * e.ty, d: (b.y - e.y) * e.tx - (b.x - e.x) * e.ty })).filter((q) => q.t >= lo && q.t <= hi && q.d > 0 && q.d <= lim).sort((p, q) => p.t - q.t);
      if (!row.length) continue;
      const groups = [];
      for (const { b, t } of row) {
        const g = groups[groups.length - 1], r = diameter(b) / 2;
        if (g && t - r < g.end) { g.bars.push(b); g.to = t; g.end = Math.max(g.end, t + r); } else groups.push({ bars: [b], from: t, to: t, end: t + r });
      }
      const first = groups[0].bars;
      if (last && !first.some((b) => last.includes(b))) gap(last, first, Math.min(...last.flatMap((p) => first.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))), e.x, e.y);
      for (let k = 1; k < groups.length; k++) { const p = groups[k - 1], q = groups[k], t = Math.max(0, Math.min(e.L, (p.to + q.from) / 2)); gap(p.bars, q.bars, q.from - p.to, e.x + t * e.tx, e.y + t * e.ty); }
      last = groups[groups.length - 1].bars;
    }
  }
  return max;
}

/** Zona tesa verso il lembo indicato da (nx, ny) cambiato di segno: altezza h, asse neutro x, k2 e sezione tutta tesa. */
function tensionZone(sec, el, side) {
  const nx = side * el.nx, ny = side * el.ny;
  let smax = -Infinity, smin = Infinity;
  for (const c of sec.contours) for (const [x, y] of c) {
    const s = x * nx + y * ny;
    if (s > smax) smax = s;
    if (s < smin) smin = s;
  }
  const h = smax - smin, x = side < 0 ? 0 : Math.max(0, Math.min(el.x === Infinity ? (el.sigC < 0 ? h : 0) : el.x, h));
  // k2: 0,5 flessione, 1 trazione pura, intermedio in tenso-flessione
  const e1 = -(el.plane[0] + el.plane[1] * smin * nx + el.plane[2] * smin * ny);
  const e2 = -(el.plane[0] + el.plane[1] * smax * nx + el.plane[2] * smax * ny);
  const through = e2 > 0 && e1 > 0, k2 = through ? Math.min(1, (Math.max(e1, e2) + Math.min(e1, e2)) / (2 * Math.max(e1, e2))) : 0.5;
  return { nx, ny, smin, h, x, k2, through, third: Math.min(x > 0 ? (h - x) / 3 : h / 2, h / 2) };
}

/** wk [4.1.14] per un gruppo di barre As, di tensione sig, con la sua area efficace Aeff alta hcef. */
function widthOf(z, opt, { sig, As, Aeff, hcef, phi, cover, spacing }) {
  const { concrete, Es = 200000, kt = 0.4, k1 = 0.8 } = opt, { h, x, k2, through } = z, rho = As / Aeff, ae = opt.ae ?? Es / concrete.Ecm;
  const esm = Math.max((sig - (kt * concrete.fctm * (1 + ae * rho)) / rho) / Es, (0.6 * sig) / Es);
  const near = 3.4 * cover + (k1 * k2 * 0.425 * phi) / rho, reach = 5 * (cover + phi / 2);
  const far = spacing > reach ? 1.7 * 0.75 * (h - x) : 0, srmax = Math.max(near, far);
  return { wk: Math.max(0, esm * srmax), sigS: sig, esm, srmax, sm: srmax / 1.7, rho, phi, hcef, Aeff, As, k2, spacing, reach, wide: far > near, tail: h - x, cover, through, cracked: sig > 0 };
}

const diameter = (b) => b.d || Math.sqrt((4 * b.A) / Math.PI);

/**
 * Ampiezza delle fessure: wk = 1,7 esm Dsm [4.1.14] con esm e Dsm secondo
 * C4.1.2.2.4.5 (Circolare 7/2019) / EN 1992-1-1 par. 7.3.4. Se le barre tese distano piu' di
 * 5 (c + fi/2), fra l'una e l'altra vale Dsm = 0,75 (h - x) [C4.1.10]; la distanza si misura sulla
 * superficie tesa, anche con l'asse neutro inclinato. Con la sezione tutta tesa si
 * controllano separatamente i due lembi (figura C4.1.10 c) e si restituisce il peggiore. Il ricoprimento c
 * e' quello vero delle barre verso il lembo teso, salvo che sia dato in opt.cover.
 */
export function crackWidth(sec, el, opt) {
  if (!el.ok || el.sigS == null || el.sigS <= 0) return { wk: 0, sigS: 0, cracked: false };
  const ring = ringLayout(sec);
  if (ring) return crackRing(sec, el, opt, ring);
  const a = crackSide(sec, el, opt, 1), b = a.through ? crackSide(sec, el, opt, -1) : null;
  return b && b.wk > a.wk ? b : a;
}

function crackSide(sec, el, opt, side) {
  const z = tensionZone(sec, el, side), { nx, ny, smin } = z;
  const list = sec.bars.map((b, i) => ({ ...b, s: b.x * nx + b.y * ny, sig: el.barStress[i] }));
  const sT = Math.min(...list.map((b) => b.s)), area = (l) => l.reduce((s, b) => s + b.A, 0);
  // l'altezza utile arriva al baricentro delle barre comprese nell'area efficace (figura C4.1.10 a)
  let eff = list.filter((b) => b.s <= sT + 1e-6), hcef = 0;
  for (;;) {
    const g = eff.reduce((s, b) => s + b.A * b.s, 0) / area(eff) - smin;                     // h - d
    hcef = Math.max(1, Math.min(2.5 * g, z.third));
    const more = list.filter((b) => b.s <= Math.max(smin + hcef, sT) + 1e-6);
    if (more.length <= eff.length) break;
    eff = more;
  }
  const Aeff = polygonProps(clipContours(sec.contours, smin + hcef, -nx, -ny)).A;
  // diametro equivalente: somma(n f^2) / somma(n f)
  const phi = eff.reduce((s, b) => s + diameter(b) ** 2, 0) / eff.reduce((s, b) => s + diameter(b), 0);
  const edge = eff.map((b) => edgeDistance(b.x, b.y, sec.contours, [-nx, -ny])), cover = opt.cover ?? Math.max(0, Math.min(...eff.map((b, i) => edge[i] - diameter(b) / 2)));
  const spacing = Math.max(tensionSpacing(eff, nx, ny, sec.contours), faceSpacing(list, eff, Math.min(...edge), el.plane, nx, ny, sec.contours));
  return { ...widthOf(z, opt, { sig: Math.max(...eff.map((b) => b.sig)), As: area(eff), Aeff, hcef, phi, cover, spacing }), strip: [smin + hcef, -nx, -ny] };
}

/**
 * Sezione rotonda (cerchio o poligono regolare da sei lati in su, pieni o cavi) con le barre lungo il bordo, a
 * distanza costante dal bordo o dal centro. Restituisce per ogni barra la quota di giro fino a meta' della
 * distanza dalle vicine; null negli altri casi.
 */
function ringLayout(sec) {
  const area = sec.contours.map((c) => Math.abs(signedArea(c))), A = Math.max(...area), out = sec.contours[area.indexOf(A)], holes = sec.contours.filter((c) => c !== out);
  const regular = (p, c) => { const d = p.map(([x, y]) => Math.hypot(x - c[0], y - c[1])), l = p.map(([x, y], i) => Math.hypot(p[(i + 1) % p.length][0] - x, p[(i + 1) % p.length][1] - y)), flat = (v) => Math.max(...v) - Math.min(...v) <= 1e-3 * d[0]; return p.length >= 6 && flat(d) && flat(l); };
  if (!out || sec.bars.length < 3 || holes.length > 1) return null;
  const c = [0, 1].map((k) => out.reduce((s, q) => s + q[k], 0) / out.length);
  if (!regular(out, c) || holes.some((q) => !regular(q, c))) return null;
  const R = Math.hypot(out[0][0] - c[0], out[0][1] - c[1]), apothem = R * Math.cos(Math.PI / out.length), close = (v) => Math.max(...v) - Math.min(...v) <= 0.03 * R;
  const bars = sec.bars.map((b, i) => ({ b, i, t: Math.atan2(b.y - c[1], b.x - c[0]), r: Math.hypot(b.x - c[0], b.y - c[1]), a: edgeDistance(b.x, b.y, [out]) })).sort((p, q) => p.t - q.t);
  if (!close(bars.map((q) => q.r)) && !close(bars.map((q) => q.a))) return null;
  const n = bars.length, gap = bars.map((q, k) => (k + 1 < n ? bars[k + 1].t - q.t : bars[0].t + 2 * Math.PI - q.t));
  if (Math.max(...gap) > Math.PI) return null;
  bars.forEach((q, k) => { q.next = bars[(k + 1) % n]; q.prev = bars[(k + n - 1) % n]; q.share = (gap[k] + gap[(k + n - 1) % n]) / (4 * Math.PI); });
  return { bars, apothem, A, wall: A - holes.reduce((s, q) => s + Math.abs(signedArea(q)), 0) };
}

/**
 * Fessure delle sezioni rotonde. Le figure della Circolare mostrano solo sezioni a lati dritti: qui l'area efficace
 * «attorno all'armatura» e' l'anello lungo il bordo, spesso hc,ef, diviso fra le barre. Con una striscia parallela
 * all'asse neutro il risultato cambierebbe anche del 50% secondo come le barre sono girate rispetto al momento;
 * l'anello da' circa la media di quei valori.
 */
function crackRing(sec, el, opt, ring) {
  const z = tensionZone(sec, el, 1), stress = (q) => el.barStress[q.i];
  let worst = { wk: 0, sigS: 0, cracked: false };
  for (const q of ring.bars) {
    const sig = stress(q), phi = diameter(q.b);
    if (!(sig > 0)) continue;
    const hcef = Math.max(1, Math.min(2.5 * q.a, z.third)), k = Math.max(0, 1 - hcef / ring.apothem), Aeff = q.share * Math.min(ring.A * (1 - k * k), ring.wall);
    // conta la distanza dalle barre vicine quando il punto di mezzo e' teso
    const spacing = Math.max(0, ...[q.prev, q.next].filter((o) => stress(o) + sig > 0).map((o) => Math.hypot(o.b.x - q.b.x, o.b.y - q.b.y)));
    const w = widthOf(z, opt, { sig, As: q.b.A, Aeff, hcef, phi, cover: opt.cover ?? Math.max(0, q.a - phi / 2), spacing });
    if (w.wk > worst.wk) worst = { ...w, ring: true };
  }
  return worst;
}
