// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Stato limite ultimo per tensioni normali: sezione generica, presso/tenso-flessione deviata.
//
// Convenzioni: N > 0 compressione; Mx > 0 comprime il lembo +y;
// My > 0 comprime il lembo +x. Internamente le deformazioni sono > 0 in compressione.
//
// Le risultanti del calcestruzzo sono integrali di contorno (Green) con quadratura di
// Gauss fra i punti di discontinuita' del legame: per la parabola-rettangolo il
// risultato e' esatto, senza discretizzare la sezione in fibre.

import { polygonProps } from './geometry.js';
import { steelStress } from './materials.js';

const G3 = [-Math.sqrt(3 / 5), 0, Math.sqrt(3 / 5)];
const W3 = [5 / 9, 8 / 9, 5 / 9];
const G8 = [-0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498,
  0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
const W8 = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.362683783378362,
  0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
const G2 = 1 / Math.sqrt(3);

// Accumulatori di intPoly: [N, momento lungo s, momento lungo u]
const ACC = new Float64Array(3);

/**
 * Integra la parabola-rettangolo su un insieme di contorni gia' proiettati:
 * s = coordinata verso il lembo compresso, u = coordinata ortogonale.
 * eps(s) = e0 + k*s con k > 0; tensione nulla oltre ecut (espulsione del copriferro).
 */
function intPoly(S, U, NXT, nv, e0, k, fcd, ec2, n, ecut, sign) {
  const s0 = -e0 / k, s2 = (ec2 - e0) / k, s3 = ecut === Infinity ? Infinity : (ecut - e0) / k;
  const quad = n === 2, G = quad ? G3 : G8, W = quad ? W3 : W8, ng = G.length;
  let N = 0, MS = 0, MU = 0;
  for (let i = 0; i < nv; i++) {
    const j = NXT[i], sa = S[i], sb = S[j];
    if (sa === sb) continue;
    const up = sb > sa, lo = up ? sa : sb, hi = up ? sb : sa;
    if (hi <= s0 || lo >= s3) continue;
    const ua = U[i], m = (U[j] - ua) / (sb - sa);
    let q0 = 0, q1 = 0, q2 = 0;
    let a = lo > s0 ? lo : s0, b = hi < s2 ? hi : s2;
    if (b > a) {
      const half = (b - a) / 2, mid = (a + b) / 2;
      for (let g = 0; g < ng; g++) {
        const s = mid + half * G[g], u = ua + (s - sa) * m;
        const r = 1 - (e0 + k * s) / ec2;
        const w = W[g] * half * fcd * (1 - (quad ? r * r : Math.pow(r > 0 ? r : 0, n))) * u;
        q0 += w; q1 += w * s; q2 += (w * u) / 2;
      }
    }
    a = lo > s2 ? lo : s2; b = hi < s3 ? hi : s3;
    if (b > a) {
      const half = (b - a) / 2, mid = (a + b) / 2;
      for (let g = -1; g <= 1; g += 2) {
        const s = mid + half * g * G2, u = ua + (s - sa) * m, w = half * fcd * u;
        q0 += w; q1 += w * s; q2 += (w * u) / 2;
      }
    }
    if (up) { N += q0; MS += q1; MU += q2; } else { N -= q0; MS -= q1; MU -= q2; }
  }
  ACC[0] += sign * N; ACC[1] += sign * MS; ACC[2] += sign * MU;
}

/** Vertici, successori e proprieta' di un gruppo di contorni. */
function packContours(contours) {
  const nv = contours.reduce((s, c) => s + c.length, 0);
  const vx = new Float64Array(nv), vy = new Float64Array(nv), next = new Int32Array(nv);
  let q = 0;
  for (const c of contours) {
    const start = q;
    for (let i = 0; i < c.length; i++, q++) {
      vx[q] = c[i][0]; vy[q] = c[i][1];
      next[q] = i === c.length - 1 ? start : q + 1;
    }
  }
  return { nv, vx, vy, next, S: new Float64Array(nv), U: new Float64Array(nv), props: polygonProps(contours) };
}

/**
 * Intersezioni del raggio (dx, dy) uscente dall'origine con la curva Mx-My: indice del lato di uscita
 * e, se l'origine e' esterna al dominio, momento di ingresso.
 */
function crossings(sl, dx, dy) {
  const n = sl.ang.length;
  let exit = -1, entry = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ci = sl.My[i] * dy - sl.Mx[i] * dx, cj = sl.My[j] * dy - sl.Mx[j] * dx;
    const out = (ci >= 0 && cj < 0) || (ci > 0 && cj <= 0), inn = (ci <= 0 && cj > 0) || (ci < 0 && cj >= 0);
    if (!out && !inn) continue;
    const t = ci / (ci - cj);
    const r = (sl.My[i] + t * (sl.My[j] - sl.My[i])) * dx + (sl.Mx[i] + t * (sl.Mx[j] - sl.Mx[i])) * dy;
    if (r <= 0) continue;
    if (out && exit < 0) exit = i;
    if (inn) entry = Math.max(entry, r);
  }
  return { exit, entry };
}

export class Section {
  /**
   * @param def.contours  contorni orientati [[ [x,y], ... ], ...] in mm
   * @param def.bars      [{x, y, A}] armatura lenta
   * @param def.tendons   [{x, y, A, sp}] cavi aderenti, sp = tensione a decompressione
   * @param def.concrete, def.steel, def.tendonSteel  da makeConcrete / makeSteel
   * @param def.ref       punto di applicazione di N (default: origine)
   * @param def.limits    limiti di deformazione diversi da quelli dei materiali
   * @param def.net       true = dalla sezione si toglie il calcestruzzo occupato da barre e cavi compressi
   */
  constructor(def) {
    this.contours = def.contours;
    this.concrete = def.concrete;
    this.steel = def.steel;
    this.tendonSteel = def.tendonSteel || null;
    this.ref = def.ref || [0, 0];
    this.C = packContours(def.contours);
    this.props = this.C.props;
    this.core = def.core ? packContours(def.core) : null;
    this.coreConcrete = def.coreConcrete || null;
    this.spalling = !!def.spalling;
    this.net = !!def.net;
    this.bars = def.bars || [];
    this.tendons = def.tendons || [];
    this.nb = this.bars.length;
    this.nt = this.tendons.length;
    this.SB = new Float64Array(this.nb); this.UB = new Float64Array(this.nb);
    this.ST = new Float64Array(this.nt); this.UT = new Float64Array(this.nt);
    this.As = this.bars.reduce((s, b) => s + b.A, 0);
    this.Ap = this.tendons.reduce((s, b) => s + b.A, 0);
    const c = this.concrete, st = this.steel;
    this.lim = {
      ecu: c.ecu, ec2: c.ec2,
      esu: this.nb ? st.eud : Infinity,
      epu: this.nt ? this.tendonSteel.eud : Infinity,
      ...(def.limits || {}),
    };
    this.scaleN = this.props.A * c.fcd + this.As * (st ? st.fyd : 0) + 1;
    this.N = 0; this.Mx = 0; this.My = 0; this.e0 = 0; this.k = 0;
    this._slices = new Map();
    this.setDir(0, 1);
  }

  /** Copia con limiti in campo sostanzialmente elastico (par. 4.1.2.3.4.2 e 7.4.1). */
  elasticLimit() {
    const c = this.concrete;
    return new Section({
      ...this._def(),
      limits: { ecu: c.ec2, ec2: c.ec2, esu: this.steel.eyd, epu: this.nt ? this.tendonSteel.eyd : Infinity },
    });
  }

  _def() {
    return {
      contours: this.contours, bars: this.bars, tendons: this.tendons, concrete: this.concrete,
      steel: this.steel, tendonSteel: this.tendonSteel, ref: this.ref, net: this.net,
    };
  }

  /** Direzione n = (nx, ny), versore rivolto verso il lembo compresso. */
  setDir(nx, ny) {
    this.nx = nx; this.ny = ny;
    const { nv, vx, vy, S, U } = this.C;
    let smax = -Infinity, smin = Infinity;
    for (let i = 0; i < nv; i++) {
      const s = vx[i] * nx + vy[i] * ny;
      S[i] = s; U[i] = vx[i] * ny - vy[i] * nx;
      if (s > smax) smax = s;
      if (s < smin) smin = s;
    }
    this.smax = smax; this.smin = smin;
    if (this.core) {
      const K = this.core;
      for (let i = 0; i < K.nv; i++) {
        K.S[i] = K.vx[i] * nx + K.vy[i] * ny; K.U[i] = K.vx[i] * ny - K.vy[i] * nx;
      }
    }
    let sb = Infinity;
    for (let i = 0; i < this.nb; i++) {
      const b = this.bars[i], s = b.x * nx + b.y * ny;
      this.SB[i] = s; this.UB[i] = b.x * ny - b.y * nx;
      if (s < sb) sb = s;
    }
    this.sbmin = sb;
    let sp = Infinity;
    for (let i = 0; i < this.nt; i++) {
      const b = this.tendons[i], s = b.x * nx + b.y * ny;
      this.ST[i] = s; this.UT[i] = b.x * ny - b.y * nx;
      if (s < sp) sp = s;
    }
    this.spmin = sp;
  }

  /** Risultanti N, Mx, My (rispetto a ref) per la deformata eps(s) = e0 + k s. */
  integrate(e0, k) {
    const c = this.concrete, st = this.steel, { nx, ny } = this;
    ACC[0] = ACC[1] = ACC[2] = 0;
    const cut = this.spalling ? c.ecu : Infinity;
    if (k < 1e-13) {
      const P = this.props;
      const add = (pr, sig) => {
        ACC[0] += sig * pr.A;
        ACC[1] += sig * pr.A * (pr.xg * nx + pr.yg * ny);
        ACC[2] += sig * pr.A * (pr.xg * ny - pr.yg * nx);
      };
      const f = (cc, ecut) => {
        if (e0 <= 0 || e0 > ecut) return 0;
        return e0 >= cc.ec2 ? cc.fcd : cc.fcd * (1 - Math.pow(1 - e0 / cc.ec2, cc.n));
      };
      add(P, f(c, cut));
      if (this.core) add(this.core.props, f(this.coreConcrete, this.coreConcrete.ecu) - f(c, cut));
    } else {
      const C = this.C;
      intPoly(C.S, C.U, C.next, C.nv, e0, k, c.fcd, c.ec2, c.n, cut, 1);
      if (this.core) {
        const K = this.core, q = this.coreConcrete;
        intPoly(K.S, K.U, K.next, K.nv, e0, k, c.fcd, c.ec2, c.n, cut, -1);
        intPoly(K.S, K.U, K.next, K.nv, e0, k, q.fcd, q.ec2, q.n, q.ecu, 1);
      }
    }
    let N = ACC[0], MS = ACC[1], MU = ACC[2], gone = 0;       // gone = calcestruzzo occupato da barre e cavi
    for (let i = 0; i < this.nb; i++) {
      const s = this.SB[i], e = e0 + k * s, a = e < 0 ? -e : e;
      let f = a <= st.eyd ? a * st.Es : st.fyd + st.Eh * (a - st.eyd);
      if (e < 0) f = -f; else if (this.net) { const q = this._concreteAt(e); f -= q; gone += q * this.bars[i].A; }
      f *= this.bars[i].A;
      N += f; MS += f * s; MU += f * this.UB[i];
    }
    for (let i = 0; i < this.nt; i++) {
      const s = this.ST[i], e = e0 + k * s, q = this.net && e > 0 ? this._concreteAt(e) : 0, f = -(this.tendonStress(i, e) + q) * this.tendons[i].A;
      gone += q * this.tendons[i].A; N += f; MS += f * s; MU += f * this.UT[i];
    }
    this.e0 = e0; this.k = k;
    this.Nc = ACC[0] - gone;
    this.N = N;
    this.Mx = MS * ny - MU * nx - N * this.ref[1];
    this.My = MS * nx + MU * ny - N * this.ref[0];
    return N;
  }

  /** Tensione del calcestruzzo attorno a una barra compressa (quello del nucleo, se confinato). */
  _concreteAt(e) {
    const c = this.core ? this.coreConcrete : this.concrete;
    if (e >= c.ec2) return this.spalling && e > c.ecu ? 0 : c.fcd;
    return c.fcd * (1 - Math.pow(1 - e / c.ec2, c.n));
  }

  /** Tensione nel cavo i (positiva a trazione) comprensiva della predeformazione. */
  tendonStress(i, eps) {
    const t = this.tendonSteel;
    return steelStress(this.tendons[i].sp / t.Es - eps, t);
  }

  // ---- famiglia di deformate limite ----
  // A: perno sull'acciaio (campi 1-2); B: perno sul lembo compresso (3-4-5); C: sezione tutta compressa (6)

  _kA(eTop) {
    let k = Infinity;
    if (this.nb) {
      const d = this.smax - this.sbmin;
      if (d > 1e-9) k = (eTop + this.lim.esu) / d;
    }
    if (this.nt) {
      const d = this.smax - this.spmin;
      if (d > 1e-9) k = Math.min(k, (eTop + this.lim.epu) / d);
    }
    return k;
  }

  _prepare() {
    const { ecu, ec2, esu, epu } = this.lim;
    this.H = this.smax - this.smin;
    this.eA0 = -Math.min(esu, epu);
    const kAB = this._kA(ecu);
    this.hasA = kAB !== Infinity;
    this.xAB = this.hasA ? Math.min(ecu / kAB, this.H) : 1e-6 * this.H;
    this.zC = (1 - ec2 / ecu) * this.H;
  }

  _evalFam(fam, t) {
    const { ecu, ec2 } = this.lim;
    let eTop, k;
    if (fam === 0) { eTop = this.eA0 + t * (ecu - this.eA0); k = this._kA(eTop); }
    else if (fam === 1) { eTop = ecu; k = ecu / (this.xAB + t * (this.H - this.xAB)); }
    else { k = ((1 - t) * ecu) / this.H; eTop = ec2 + k * this.zC; }
    this.eTop = eTop; this.fam = fam;
    return this.integrate(eTop - k * this.smax, k);
  }

  /** Porta la sezione allo stato limite con risultante N lungo la direzione corrente. */
  solveN(N) {
    this._prepare();
    const tol = 1e-8 * this.scaleN;
    let fam, fa, fb;
    const NAB = this._evalFam(1, 0);
    if (N < NAB) {
      if (!this.hasA) return N > -tol;
      fam = 0; fb = NAB - N; fa = this._evalFam(0, 0) - N;
      if (fa > tol) return false;
      if (fa >= 0) return true;
    } else {
      const NBC = this._evalFam(1, 1);
      if (N <= NBC) { fam = 1; fa = NAB - N; fb = NBC - N; }
      else {
        fam = 2; fa = NBC - N; fb = this._evalFam(2, 1) - N;
        if (fb < -tol) return false;
        if (fb <= 0) return true;
      }
    }
    let a = 0, b = 1, side = 0;
    for (let it = 0; it < 80; it++) {
      let c = it % 4 === 3 ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
      if (!(c > a && c < b)) c = (a + b) / 2;
      const fc = this._evalFam(fam, c) - N;
      if (Math.abs(fc) < tol || b - a < 1e-15) break;
      if (fc < 0) { a = c; fa = fc; if (side < 0) fb /= 2; side = -1; }
      else { b = c; fb = fc; if (side > 0) fa /= 2; side = 1; }
    }
    return true;
  }

  /** Limiti di N a sezione uniformemente deformata. */
  axialLimits() {
    if (this._lim) return this._lim;
    this.setDir(0, 1); this._prepare();
    const Nmax = this._evalFam(2, 1), eMax = Math.hypot(this.Mx, this.My);
    const Nmin = this.hasA ? this._evalFam(0, 0) : 0, eMin = this.hasA ? Math.hypot(this.Mx, this.My) : 0;
    // momenti ai due vertici: nulli solo se le risultanti passano per il punto di riferimento
    this._lim = { Nmin, Nmax, eMin, eMax };
    return this._lim;
  }

  /** Baricentro delle barre tese entro un quarto dell'altezza dal lembo teso: e' il livello che definisce d. */
  _tensionLevel(e0, k) {
    const lim = this.smin + 0.25 * (this.smax - this.smin);
    let A = 0, S = 0;
    for (let i = 0; i < this.nb; i++) if (this.SB[i] <= lim && e0 + k * this.SB[i] < 0) { A += this.bars[i].A; S += this.bars[i].A * this.SB[i]; }
    return A ? S / A : this.sbmin;
  }

  /** Fotografia dello stato corrente per risultati e disegno. */
  snapshot() {
    const { e0, k, smax, smin } = this;
    const eTop = e0 + k * smax, eBot = e0 + k * smin;
    let esT = Infinity, sT = 0;
    for (let i = 0; i < this.nb; i++) {
      const e = e0 + k * this.SB[i];
      if (e < esT) { esT = e; sT = this.SB[i]; }
    }
    const x = k > 1e-13 ? eTop / k : Infinity;
    const d = this.nb ? smax - this._tensionLevel(e0, k) : null;
    const yielded = this.nb ? esT <= -this.steel.eyd : false;
    return {
      nx: this.nx, ny: this.ny, e0, k, eTop, eBot, N: this.N, Mx: this.Mx, My: this.My, Nc: this.Nc,
      x, d, xd: d ? x / d : null, fam: this.fam, yielded,
      eps: this.nb ? -esT : null,                       // > 0 trazione
      sigS: this.nb ? -steelStress(esT, this.steel) : null,
      barStrain: Array.from(this.SB, (s) => e0 + k * s),
      barStress: Array.from(this.SB, (s) => steelStress(e0 + k * s, this.steel)),
      tendonStrain: Array.from(this.ST, (s, i) => this.tendons[i].sp / this.tendonSteel.Es - (e0 + k * s)),
      tendonStress: Array.from(this.ST, (s, i) => this.tendonStress(i, e0 + k * s)),
    };
  }

  /** Momento resistente con direzione fissata; ang in radianti, 90 gradi = Mx positivo. */
  resist(N, ang) {
    this.setDir(Math.cos(ang), Math.sin(ang));
    if (!this.solveN(N)) return null;
    return this.snapshot();
  }

  /** Momento resistente di presso-flessione retta: asse 'x' o 'y', verso +1/-1. */
  mrd(N, axis = 'x', sign = 1) {
    if (axis === 'x') this.setDir(0, sign); else this.setDir(sign, 0);
    if (!this.solveN(N)) return null;
    return axis === 'x' ? this.Mx : this.My;
  }

  /** Curva Mx-My a N costante (poligono ordinato per direzione dell'asse neutro). */
  slice(N, nTheta = 48) {
    const key = nTheta + '|' + Math.round(N);
    if (this._slices.has(key)) return this._slices.get(key);
    const { Nmin, Nmax } = this.axialLimits();
    let res = null;
    if (N >= Nmin - 1 && N <= Nmax + 1) {
      const NN = Math.min(Math.max(N, Nmin), Nmax);
      const ang = [], Mx = [], My = [];
      for (let i = 0; i < nTheta; i++) {
        const a = (2 * Math.PI * i) / nTheta;
        this.setDir(Math.cos(a), Math.sin(a));
        if (!this.solveN(NN)) continue;
        ang.push(a); Mx.push(this.Mx); My.push(this.My);
      }
      res = { N: NN, ang, Mx, My };
    }
    if (this._slices.size > 400) this._slices.clear();
    this._slices.set(key, res);
    return res;
  }

  /**
   * Verifica a presso-flessione deviata a N costante.
   * ratio = |MEd| / |MRd| lungo la direzione di MEd.
   */
  check(N, Mx, My) {
    const { Nmin, Nmax } = this.axialLimits();
    const axial = N >= 0 ? N / Nmax : (Nmin < 0 ? N / Nmin : Infinity);
    if (axial > 1) return { ratio: axial, axial, ok: false, outOfAxial: true, MRx: 0, MRy: 0 };
    const M = Math.hypot(Mx, My);
    if (M < 1e-6 * this.scaleN) return this._checkAxial(N, axial);
    const sl = this.slice(N);
    if (!sl || sl.ang.length < 3) return { ratio: Infinity, axial, ok: false, MRx: 0, MRy: 0 };
    const dx = My / M, dy = Mx / M;         // direzione della domanda nel piano (My, Mx)
    const { exit: best, entry } = crossings(sl, dx, dy);
    if (best < 0) return { ratio: Infinity, axial, ok: false, MRx: 0, MRy: 0, originOut: true };
    let a = sl.ang[best], b = sl.ang[(best + 1) % sl.ang.length];
    if (b <= a) b += 2 * Math.PI;
    const g = (ang) => {
      this.setDir(Math.cos(ang), Math.sin(ang));
      this.solveN(sl.N);
      return this.My * dy - this.Mx * dx;
    };
    let fa = g(a), fb = g(b), c = a;
    if (Math.abs(fa) > 1e-7 * M) {
      for (let it = 0; it < 50; it++) {
        c = it % 3 === 2 ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
        if (!(c > a && c < b)) c = (a + b) / 2;
        const fc = g(c);
        if (Math.abs(fc) < 1e-7 * M || b - a < 1e-10) break;
        if (fc > 0) { a = c; fa = fc; } else { b = c; fb = fc; }
      }
    } else { g(a); }
    const MR = this.My * dx + this.Mx * dy;
    const state = this.snapshot();
    // se il dominio non contiene l'origine (armatura o cavi eccentrici) serve anche un momento minimo
    const low = entry > 0 && M < entry * (1 - 1e-9);
    const ratio = Math.max(low ? entry / M : M / MR, axial);
    return { ratio, axial, ok: ratio <= 1 + 1e-9, MRx: MR * dy, MRy: MR * dx, MR, M, angle: c, state, ...(entry > 0 ? { MRmin: entry } : {}) };
  }

  /**
   * Solo sforzo normale. Se le risultanti limite non passano per il punto di applicazione (armatura
   * asimmetrica) il massimo N non e' quello della sezione uniformemente deformata: si cerca il
   * moltiplicatore per cui il punto M = 0 esce dal dominio.
   */
  _checkAxial(N, axial) {
    const { eMin, eMax } = this.axialLimits(), e = N >= 0 ? eMax : eMin;
    const done = (ratio) => ({ ratio, axial, ok: ratio <= 1 + 1e-9, MRx: 0, MRy: 0, pureAxial: true, NR: ratio > 0 ? N / ratio : null });
    if (Math.abs(N) < 1e-9 * this.scaleN || e < 1e-5 * this.scaleN * Math.max(1, this.smax - this.smin) * 1e-2) return done(axial);
    const inside = (k) => { const q = this.slice(k * N); if (!q || q.ang.length < 3) return false; const r = crossings(q, 1, 0); return r.exit >= 0 && !(r.entry > 0); };
    let lo = 0, hi = axial > 0 ? 1 / axial : 1;
    if (!inside(1e-6)) return done(Infinity);
    for (let i = 0; i < 22; i++) { const c = (lo + hi) / 2; if (inside(c)) lo = c; else hi = c; }
    return done(lo > 0 ? 1 / lo : Infinity);
  }

  /** Diagramma di interazione M-N in presso-flessione retta (curva chiusa). */
  interaction(axis = 'x', nPts = 40) {
    const out = [];
    const branch = (sign) => {
      if (axis === 'x') this.setDir(0, sign); else this.setDir(sign, 0);
      this._prepare();
      const pts = [];
      const add = (fam, t) => {
        this._evalFam(fam, t);
        pts.push({ N: this.N, M: axis === 'x' ? this.Mx : this.My, eTop: this.e0 + this.k * this.smax, eBot: this.e0 + this.k * this.smin });
      };
      if (this.hasA) {
        const e1 = (-this.steel?.eyd * 3 - this.eA0) / (this.lim.ecu - this.eA0);
        const t1 = Number.isFinite(e1) && e1 > 0 && e1 < 1 ? e1 : 0;
        if (t1 > 0) add(0, 0);
        for (let i = 0; i < nPts; i++) add(0, t1 + ((1 - t1) * i) / nPts);
      }
      for (let i = 0; i < nPts; i++) add(1, i / nPts);
      for (let i = 0; i <= 12; i++) add(2, i / 12);
      return pts;
    };
    const pos = branch(1), neg = branch(-1);
    out.push(...pos, ...neg.reverse());
    return out;
  }

  /** Equilibrio a N assegnato per curvatura k fissata (diagramma momento-curvatura). */
  solveCurvature(N, k) {
    const H = this.smax - this.smin, tol = 1e-8 * this.scaleN;
    let lo = -0.12, hi = 0.02 + k * H;       // deformazione al lembo compresso
    const f = (eT) => this.integrate(eT - k * this.smax, k) - N;
    let fl = f(lo), fh = f(hi);
    // con il distacco del copriferro N(e) non e' monotona: si cerca il primo cambio di segno
    if (this.spalling || fl > 0 || fh < 0) {
      const n = 240; let pe = lo, pf = fl, found = false;
      for (let i = 1; i <= n; i++) {
        const e = -0.1 + ((0.02 + k * H + 0.1) * i) / n, v = f(e);
        if (pf <= 0 && v > 0) { lo = pe; fl = pf; hi = e; fh = v; found = true; break; }
        pe = e; pf = v;
      }
      if (!found) return null;
    }
    let c = lo, side = 0;
    for (let it = 0; it < 80; it++) {
      c = it % 4 === 3 ? (lo + hi) / 2 : (lo * fh - hi * fl) / (fh - fl);
      if (!(c > lo && c < hi)) c = (lo + hi) / 2;
      const fc = f(c);
      if (Math.abs(fc) < tol || hi - lo < 1e-14) break;
      if (fc < 0) { lo = c; fl = fc; if (side < 0) fh /= 2; side = -1; }
      else { hi = c; fh = fc; if (side > 0) fl /= 2; side = 1; }
    }
    return c;
  }
}

/**
 * Diagramma momento-curvatura a N costante lungo la direzione ang.
 * Duttilita' secondo par. 4.1.2.3.4.2: phi_yd = (MRd / M'yd) * phi'yd, con phi'yd la minore
 * fra curvatura allo snervamento e curvatura a eps_c2.
 */
export function momentCurvature(sec, N, ang = Math.PI / 2, nPts = 40) {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  sec.setDir(cx, cy);
  if (!sec.solveN(N)) return null;
  const ult = sec.snapshot();
  const Mdir = () => sec.Mx * cy + sec.My * cx;
  const MRd = Mdir(), ku = ult.k;
  if (!(ku > 1e-12)) return null;
  const at = (k) => {
    const eTop = sec.solveCurvature(N, k);
    if (eTop == null) return null;
    let eb = Infinity;
    for (let i = 0; i < sec.nb; i++) eb = Math.min(eb, sec.e0 + sec.k * sec.SB[i]);
    return { k, M: Mdir(), eTop, es: -eb, Nc: sec.Nc };
  };
  const findK = (test) => {               // prima curvatura per cui test(p) >= 0
    let a = 0, b = ku;
    const pb = at(b);
    if (!pb || test(pb) < 0) return null;
    for (let i = 0; i < 60; i++) {
      const c = (a + b) / 2, p = at(c);
      if (!p) return null;
      if (test(p) >= 0) b = c; else a = c;
    }
    return b;
  };
  const kY = sec.nb ? findK((p) => p.es - sec.steel.eyd) : null;
  const kC = findK((p) => p.eTop - sec.concrete.ec2);
  const pts = [{ k: 0, M: 0, eTop: 0, es: 0, Nc: 0 }];
  const p0 = at(1e-10); if (p0) pts[0] = { ...p0, k: 0 };
  const ks = [];
  for (let i = 1; i <= nPts; i++) ks.push((ku * i) / nPts);
  if (kY) ks.push(kY);
  if (kC) ks.push(kC);
  ks.sort((a, b) => a - b);
  for (const k of ks) { const p = at(k); if (p) pts.push(p); }
  const k1 = Math.min(kY ?? Infinity, kC ?? Infinity);
  let duct = null;
  if (Number.isFinite(k1)) {
    const M1 = at(k1).M;
    const kyd = (MRd / M1) * k1;
    duct = { k1, M1, kyd, mu: ku / kyd };
  }
  return { pts, ku, MRd, kY, kC, duct, ult, H: sec.smax - sec.smin };
}

/**
 * Diagramma momento-curvatura a N costante con il momento sempre nella direzione (Mx, My) assegnata, anche se la sezione
 * non e' simmetrica o la flessione e' deviata: l'asse neutro si inclina quanto serve. k e' la curvatura nel piano del
 * momento, side quella laterale; l'ultimo punto e' lo stato limite ultimo trovato da check(). I legami sono crescenti,
 * quindi il momento laterale cresce con side e la soluzione e' unica.
 * Curvatura convenzionale di prima plasticizzazione secondo il par. 4.1.2.3.4.2: kyd = MRd / M1 * k1, con k1 la minore
 * fra la curvatura allo snervamento dell'armatura tesa e quella a eps_c2; manca se a curvatura nulla c'e' gia' un momento
 * oltre il 10% di MRd, o se cadrebbe oltre la rottura.
 * Se il diagramma non esiste restituisce { reason }: 'N' = sforzo normale oltre la resistenza, 'M' = nessuna riserva.
 */
export function momentCurvatureAlong(sec, N, Mx, My, nPts = 60) {
  const M = Math.hypot(Mx, My), dx = My / M, dy = Mx / M, big = 1e-3 * sec.scaleN * (sec.props.xmax - sec.props.xmin + sec.props.ymax - sec.props.ymin);
  const f = sec.check(N, big * dy, big * dx), ult = f.state;
  if (!ult) return { reason: f.outOfAxial ? 'N' : 'M' };
  const ku = ult.k * (ult.nx * dx + ult.ny * dy), MRd = f.MR, tol = 1e-7 * big;
  if (!(ku > 1e-10) || !(MRd > 0.1 * big)) return { reason: 'M' };
  /** Equilibrio per la coppia di curvature (k, side): resta scritto in sec; restituisce il momento laterale. */
  const lateral = (k, side) => {
    const kx = k * dx - side * dy, ky = k * dy + side * dx, m = Math.hypot(kx, ky);
    if (m > 1e-13) sec.setDir(kx / m, ky / m); else sec.setDir(dx, dy);
    return sec.solveCurvature(N, m) == null ? null : sec.Mx * dx - sec.My * dy;
  };
  let side = 0;                                              // si riparte dall'ultima inclinazione trovata
  const at = (k) => {
    let a = side, fa = lateral(k, a);
    if (fa == null) return null;
    if (Math.abs(fa) > tol) {
      let step = (fa > 0 ? -1 : 1) * Math.max(0.02 * Math.abs(side), 1e-3 * ku), b, fb;
      for (let i = 0; ; i++) { b = a + step; fb = lateral(k, b); if (fb == null || i > 60) return null; if (fa * fb <= 0) break; a = b; fa = fb; step *= 2; }
      let turn = 0;
      for (let i = 0; i < 80 && Math.abs(fb) > tol && Math.abs(b - a) > 1e-13 * ku; i++) {
        let c = i % 4 === 3 ? (a + b) / 2 : (a * fb - b * fa) / (fb - fa);
        if (!(c > Math.min(a, b) && c < Math.max(a, b))) c = (a + b) / 2;
        const fc = lateral(k, c); if (fc == null) return null;
        if (fa * fc <= 0) { b = c; fb = fc; if (turn > 0) fa /= 2; turn = 1; } else { a = c; fa = fc; if (turn < 0) fb /= 2; turn = -1; }
        if (Math.abs(fc) <= tol) { b = c; break; }
      }
      side = b; lateral(k, side);
    }
    let low = Infinity;
    for (let i = 0; i < sec.nb; i++) low = Math.min(low, sec.e0 + sec.k * sec.SB[i]);
    return { k, side, M: sec.My * dx + sec.Mx * dy, eTop: sec.e0 + sec.k * sec.smax, es: -low, x: sec.k > 1e-13 ? sec.smax + sec.e0 / sec.k : Infinity };
  };
  const first = at(0); if (!first) return { reason: 'N' };
  /** Curvatura a cui un valore crescente arriva al limite; null se non ci arriva, 0 se lo supera gia' senza momento. */
  const reach = (value, lim) => {
    let a = 0, b = ku, fa = value(first) - lim;
    side = ult.k * (ult.ny * dx - ult.nx * dy); const last = at(ku); if (!last) return null;
    let fb = value(last) - lim;
    if (fa >= 0) return 0;
    if (fb < -1e-9) return null;
    for (let i = 0; i < 60 && b - a > 1e-10 * ku; i++) {
      let c = i % 3 === 2 ? (a + b) / 2 : a + ((b - a) * -fa) / (fb - fa || 1);
      if (!(c > a && c < b)) c = (a + b) / 2;
      const p = at(c); if (!p) return null;
      const v = value(p) - lim;
      if (Math.abs(v) < 1e-12) return c;
      if (v < 0) { a = c; fa = v; } else { b = c; fb = v; }
    }
    return b;
  };
  const kY = sec.nb ? reach((p) => p.es, sec.steel.eyd) : null, kC = reach((p) => p.eTop, sec.concrete.ec2);
  const k1 = Math.min(kY ?? Infinity, kC ?? Infinity), knee = Number.isFinite(k1) && k1 > 0 ? k1 : null, ks = [];
  // punti piu' fitti dove la curva piega: tratto elastico e subito dopo la prima plasticizzazione
  const n1 = knee ? Math.round(nPts / 3) : 0, from = knee || 0;
  for (let i = 1; i <= n1; i++) ks.push((knee * i) / n1);
  for (let i = 1; i < nPts - n1; i++) ks.push(from + (ku - from) * Math.pow(i / (nPts - n1), knee ? 1.6 : 1));
  if (kY && kY !== knee) ks.push(kY);
  if (kC && kC !== knee) ks.push(kC);
  side = first.side;
  const pts = [first];
  for (const k of ks.sort((a, b) => a - b)) if (k < ku * (1 - 1e-9)) { const p = at(k); if (p) pts.push(p); }
  side = ult.k * (ult.ny * dx - ult.nx * dy); const end = at(ku);
  pts.push(end || { k: ku, side, M: MRd, eTop: ult.eTop, es: ult.eps ?? 0, x: ult.x });
  let duct = null;
  if (knee) {
    side = 0; const M1 = at(knee).M;
    if (M1 > 0) {
      duct = { k1: knee, M1, by: kY != null && kY <= (kC ?? Infinity) ? 'acciaio' : 'calcestruzzo' };
      // la formula suppone momento nullo a curvatura nulla: con N eccentrico rispetto alle barre non e' cosi'
      const kyd = (MRd / M1) * knee;
      if (Math.abs(first.M) <= 0.1 * MRd && kyd <= ku) { duct.kyd = kyd; duct.mu = ku / kyd; }
    }
  }
  return { pts, ku, MRd, kY, kC, duct, ult, end: ult.fam === 0 ? 'acciaio' : 'calcestruzzo' };
}

/**
 * Colonna modello: massimo momento del primo ordine disponibile.
 * e2 = k * L0^2 / 10 (deformata sinusoidale).
 */
export function modelColumn(sec, N, L0, ang = Math.PI / 2, nPts = 60) {
  const mc = momentCurvature(sec, N, ang, nPts);
  if (!mc) return null;
  let best = null;
  const pts = mc.pts.map((p) => {
    const e2 = (p.k * L0 * L0) / 10, M2 = N * e2, q = { ...p, e2, M2, M1: p.M - M2 };
    if (!best || q.M1 > best.M1) best = q;
    return q;
  });
  return { ...mc, pts, best };
}

/**
 * Dominio N-Mx-My campionato: serve al progetto automatico, dove le terne da verificare
 * sono migliaia. L'interpolazione lineare fra punti di un dominio convesso resta
 * all'interno del dominio, quindi il coefficiente approssimato e' sempre a favore di sicurezza.
 */
export class DomainGrid {
  constructor(sec, Nvals, nTheta = 32) {
    const { Nmin, Nmax } = sec.axialLimits();
    this.Nmin = Nmin; this.Nmax = Nmax; this.sec = sec;
    const list = [...new Set(Nvals)].filter((v) => v > Nmin && v < Nmax).sort((a, b) => a - b);
    const lev = [];
    let lo = list[0] ?? 0, hi = list[list.length - 1] ?? 0;
    if (list.length <= 14) lev.push(...list);
    else for (let i = 0; i <= 13; i++) lev.push(lo + ((hi - lo) * i) / 13);
    this.levels = [Nmin, ...lev, Nmax].filter((v, i, a) => i === 0 || v - a[i - 1] > 1);
    this.rows = this.levels.map((N) => {
      if (N === Nmin || N === Nmax) return null;      // vertici del dominio: raggio nullo
      const sl = sec.slice(N, nTheta);
      if (!sl) return null;
      const n = sl.ang.length, a = new Float64Array(n);
      for (let i = 0; i < n; i++) a[i] = Math.atan2(sl.Mx[i], sl.My[i]);
      return { n, a, x: sl.My, y: sl.Mx };
    });
  }

  _radius(row, dx, dy) {
    if (!row) return 0;
    const { n, x, y } = row;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const ci = x[i] * dy - y[i] * dx, cj = x[j] * dy - y[j] * dx;
      if (ci >= 0 && cj < 0) {
        const t = ci / (ci - cj);
        const r = (x[i] + t * (x[j] - x[i])) * dx + (y[i] + t * (y[j] - y[i])) * dy;
        if (r > 0) return r;
      }
    }
    return 0;
  }

  /** Vero se l'origine Mx = My = 0 e' interna alla curva del livello. */
  _origin(row) {
    if (!row) return true;
    const { n, x, y } = row;
    for (let i = 0; i < n; i++) { const j = i + 1 === n ? 0 : i + 1; if (x[i] * y[j] - x[j] * y[i] < -1) return false; }
    return true;
  }

  ratio(N, Mx, My) {
    const ax = N >= 0 ? N / this.Nmax : (this.Nmin < 0 ? N / this.Nmin : Infinity);
    if (ax >= 1) return ax;
    const M = Math.hypot(Mx, My), L = this.levels;
    let i = 1;
    while (i < L.length - 1 && L[i] < N) i++;
    if (M < 1 || !this._origin(this.rows[i - 1]) || !this._origin(this.rows[i])) return this.sec.check(N, Mx, My).ratio;
    const t = (N - L[i - 1]) / (L[i] - L[i - 1]);
    const dx = My / M, dy = Mx / M;
    const r = (1 - t) * this._radius(this.rows[i - 1], dx, dy) + t * this._radius(this.rows[i], dx, dy);
    return r > 0 ? Math.max(M / r, ax) : Infinity;
  }
}

/**
 * Diagramma momento-curvatura con nucleo confinato e distacco del copriferro (par. 7.4.1).
 * La soluzione e' seguita per continuita' al crescere della curvatura, perche' con il distacco
 * del copriferro N(eps) non e' piu' monotona. Curvatura ultima: calo del 15% dal momento
 * massimo oppure deformazione ultima del nucleo o dell'acciaio (par. 4.1.2.3.4.2).
 */
export function confinedCurve(sec, N, ang, k0) {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  sec.setDir(cx, cy);
  let sc = -Infinity;
  for (let i = 0; i < sec.core.nv; i++) sc = Math.max(sc, sec.core.S[i]);
  const sG = sec.props.xg * cx + sec.props.yg * cy, tol = 1e-7 * sec.scaleN;
  const eud = sec.lim.esu, ecu = sec.coreConcrete.ecu;
  const f = (e, k) => sec.integrate(e - k * sG, k) - N;
  const solve = (e, k) => {
    let a = e, fa = f(a, k), h = 2e-5, b, fb;
    if (Math.abs(fa) < tol) return a;
    const dir = fa < 0 ? 1 : -1;
    for (;;) {
      b = a + dir * h; fb = f(b, k);
      if (fa * fb <= 0) break;
      a = b; fa = fb; h *= 1.4;
      if (Math.abs(b - e) > 0.05) return null;
    }
    for (let i = 0; i < 70 && Math.abs(b - a) > 1e-13; i++) {
      const c = (a + b) / 2, fc = f(c, k);
      if (Math.abs(fc) < tol) { a = b = c; break; }
      if (fa * fc <= 0) { b = c; fb = fc; } else { a = c; fa = fc; }
    }
    const c = (a + b) / 2; f(c, k);
    return c;
  };
  const pts = [{ k: 0, M: 0, eTop: 0, es: 0 }];
  let e = 0, Mmax = 0, k = 0, reason = 'limite';
  for (let i = 0; i < 700; i++) {
    const kn = k + Math.max(k0 / 50, k / 60), en = solve(e, kn);
    if (en == null) { reason = 'equilibrio'; break; }
    const M = sec.Mx * cy + sec.My * cx, e0 = en - kn * sG;
    const p = { k: kn, M, eTop: e0 + kn * sec.smax, eCore: e0 + kn * sc, es: sec.nb ? -(e0 + kn * sec.sbmin) : 0 };
    const q = pts[pts.length - 1];
    const cut = (v0, v1, lim) => (lim - v0) / (v1 - v0);
    let t = null;
    if (p.eCore >= ecu) { t = cut(q.eCore ?? 0, p.eCore, ecu); reason = 'nucleo'; }
    if (p.es >= eud) { const u = cut(q.es, p.es, eud); if (t == null || u < t) { t = u; reason = 'acciaio'; } }
    if (M < 0.85 * Mmax) { const u = cut(q.M, M, 0.85 * Mmax); if (t == null || u < t) { t = u; reason = 'calo 15%'; } }
    if (t != null) {
      t = Math.max(0, Math.min(1, t));
      pts.push({ k: q.k + t * (kn - q.k), M: q.M + t * (M - q.M), eTop: q.eTop + t * (p.eTop - q.eTop), es: q.es + t * (p.es - q.es) });
      break;
    }
    pts.push(p); Mmax = Math.max(Mmax, M); e = en; k = kn;
  }
  return { pts, ku: pts[pts.length - 1].k, Mmax, reason };
}

/**
 * Capacita' di duttilita' in curvatura. La prima plasticizzazione e' quella della sezione non
 * confinata; se il confinamento e' assegnato la curvatura ultima viene dal nucleo confinato.
 */
export function ductilityCapacity(sec, N, ang = Math.PI / 2, core = null, coreConcrete = null) {
  const base = momentCurvature(sec, N, ang, 24);
  if (!base || !base.duct) return null;
  const out = { MRd: base.MRd, kyd: base.duct.kyd, M1: base.duct.M1, k1: base.duct.k1, ku: base.ku, mu: base.duct.mu, plain: base, reason: 'non confinata' };
  if (core && coreConcrete) {
    const sc = new Section({ ...sec._def(), core, coreConcrete, spalling: true });
    const cv = confinedCurve(sc, N, ang, base.ku);
    // con poche staffe il nucleo puo' non dare vantaggi: resta allora la sezione non confinata
    if (cv.ku > out.ku) { out.confined = cv; out.ku = cv.ku; out.mu = cv.ku / out.kyd; out.reason = cv.reason; }
  }
  return out;
}
