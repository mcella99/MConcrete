// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Verifiche NTC 2018 a livello di sezione: taglio, torsione, confinamento, ancoraggi,
// snellezza, stati limite di esercizio. Unita' N, mm, MPa.

import { barArea } from './materials.js';

/** Fattori di sovraresistenza gRd, Tab. 7.2.I. */
export const GAMMA_RD = {
  A: { beamShear: 1.20, colFlex: 1.30, colShear: 1.30, joint: 1.20 },
  B: { beamShear: 1.10, colFlex: 1.30, colShear: 1.10, joint: 1.10 },
};

/** Voce di verifica uniforme per interfaccia e relazione. op: '<=' oppure '>='. */
export function makeCheck(id, label, ref, value, limit, op = '<=', unit = '', extra = {}) {
  // con un valore infinito (verifica impossibile) la tolleranza sarebbe infinita e l'esito sempre favorevole
  const big = Math.max(Math.abs(limit), Math.abs(value), 1e-9), tol = Number.isFinite(big) ? 1e-6 * big : 0;
  const ok = op === '<=' ? value <= limit + tol : value >= limit - tol;
  let ratio;
  if (op === '<=') ratio = limit > 0 ? value / limit : (value > 0 ? Infinity : 0);
  else ratio = value > 0 ? Math.max(0, limit) / value : (limit > 0 ? Infinity : 0);
  return { id, label, ref, value, limit, op, unit, ok, ratio, ...extra };
}

// ---------------------------------------------------------------- taglio

/** Coefficiente maggiorativo per membrature compresse, par. 4.1.2.3.5.2. */
export function alphaC(sigCp, fcd) {
  const r = sigCp / fcd;
  if (r <= 0) return 1;
  if (r < 0.25) return 1 + r;
  if (r <= 0.5) return 1.25;
  if (r < 1) return 2.5 * (1 - r);
  return 0;
}

/** Elementi senza armature trasversali [4.1.23]. */
export function shearPlain({ c, bw, d, Asl = 0, sigCp = 0 }) {
  const k = Math.min(2, 1 + Math.sqrt(200 / d));
  const rho = Math.min(0.02, Asl / (bw * d));
  const vmin = 0.035 * Math.pow(k, 1.5) * Math.sqrt(c.fck);
  if (sigCp < -0.05 * c.fctm) return { VRd: 0, k, rho, vmin, tension: true };
  const s = Math.max(0, Math.min(sigCp, 0.2 * c.fcd));
  const v = Math.max((0.18 / c.gammaC) * k * Math.cbrt(100 * rho * c.fck), vmin) + 0.15 * s;
  return { VRd: v * bw * d, k, rho, vmin };
}

/**
 * Traliccio a inclinazione variabile [4.1.27]-[4.1.29] con staffe verticali.
 * aw = Asw/s [mm2/mm]; eff = efficienza delle staffe (0,85 per staffe circolari).
 * Se cot non e' assegnata si adotta quella che massimizza la resistenza in [cotMin, cotMax].
 */
export function shearTruss({ c, bw, d, aw, fyd, sigCp = 0, cot = null, cotMin = 1, cotMax = 2.5, eff = 1 }) {
  const z = 0.9 * d, ac = alphaC(sigCp, c.fcd), fc = 0.5 * c.fcd;
  let ct = cot;
  if (ct == null) {
    const w = ac > 0 ? (aw * eff * fyd) / (bw * ac * fc) : 1;
    ct = w > 0 ? Math.sqrt(Math.max(1 / w - 1, 0)) : cotMax;
    ct = Math.min(cotMax, Math.max(cotMin, ct));
  }
  const VRsd = z * aw * eff * fyd * ct;
  const VRcd = (z * bw * ac * fc * ct) / (1 + ct * ct);
  return { VRsd, VRcd, VRd: Math.min(VRsd, VRcd), cot: ct, ac, z };
}

/** Asw/s minima per portare V; null se le bielle non bastano neppure con cot = cotMin. */
export function requiredStirrups({ c, bw, d, V, fyd, sigCp = 0, cotMin = 1, cotMax = 2.5, eff = 1 }) {
  const z = 0.9 * d, k = z * bw * alphaC(sigCp, c.fcd) * 0.5 * c.fcd;     // VRcd = k cot/(1+cot^2)
  if (V <= 0) return { aw: 0, cot: cotMax };
  const at = (ct) => (k * ct) / (1 + ct * ct);
  if (at(cotMin) < V) return null;
  let ct = cotMax;
  if (at(cotMax) < V) { const r = k / V; ct = (r + Math.sqrt(Math.max(r * r - 4, 0))) / 2; }
  ct = Math.min(cotMax, Math.max(cotMin, ct));
  return { aw: V / (z * eff * fyd * ct), cot: ct };
}

/**
 * Sezione circolare: larghezza e altezza utile equivalenti (Clarke e Birjandi, 1993;
 * criterio di letteratura, le NTC non forniscono una regola specifica).
 */
export function circularShearSection(D, rs) {
  const r = D / 2, sa = Math.min(1, (2 * rs) / (Math.PI * r)), a = Math.asin(sa);
  const d = r + (2 * rs) / Math.PI;
  const Av = r * r * (Math.PI / 2 + a + sa * Math.cos(a));
  return { d, bw: Av / d, Av, eff: 0.85 };
}

/** Valore VR1 oltre il quale servono armature diagonali nelle travi in CD"A" [7.4.1]. */
export function diagonalLimit({ c, bw, d, Vmin, Vmax }) {
  const r = Vmax !== 0 ? Vmin / Vmax : 0;
  return { r, VR1: (2 - Math.abs(r)) * c.fctd * bw * d };
}

// ---------------------------------------------------------------- torsione

/** Sezione resistente periferica; a = distanza bordo - centro delle barre longitudinali. */
export function torsionSection(g, a) {
  let b, h;
  if (g.type === 'circ') {
    const t = Math.max(g.D / 4, 2 * a), dm = g.D - t;
    return { t, A: (Math.PI * dm * dm) / 4, um: Math.PI * dm };
  }
  if (g.type === 'rect') { b = g.b; h = g.h; }
  else if (g.type === 'tee' || g.type === 'ell' || g.type === 'dt') { b = g.bw; h = g.h; }   // sola anima
  else return null;
  let t = Math.max((b * h) / (2 * (b + h)), 2 * a);
  t = Math.min(t, Math.min(b, h) / 2);
  return { t, A: (b - t) * (h - t), um: 2 * (b + h - 2 * t) };
}

/**
 * Taglio e torsione con un unico angolo delle bielle, [4.1.35]-[4.1.40].
 * nLegs = bracci resistenti a taglio, Aleg = area di un braccio. Si usa la massima cot compatibile
 * con le bielle, cosi' le staffe sono minime; Al e' l'armatura longitudinale per torsione.
 */
export function shearTorsion({ c, bw, d, V, T, nLegs, Aleg, s, fyd, tors, sigCp = 0, cotMin = 1, cotMax = 2.5 }) {
  const ac = alphaC(sigCp, c.fcd), fc = 0.5 * c.fcd, z = 0.9 * d;
  const kV = z * bw * ac * fc, kT = 2 * tors.A * tors.t * fc;
  const crush = (ct) => ((V / kV + T / kT) * (1 + ct * ct)) / ct;
  let cot = cotMax;
  if (crush(cotMax) > 1) {
    const q = 1 / (V / kV + T / kT);
    cot = q * q > 4 ? (q + Math.sqrt(q * q - 4)) / 2 : 1;
    cot = Math.min(cotMax, Math.max(cotMin, cot));
  }
  const need = (V / (z * nLegs) + T / (2 * tors.A)) / (fyd * cot);          // area/s per braccio esterno
  return {
    cot, concrete: crush(cot), stirrups: need / (Aleg / s), needPerLeg: need,
    Al: (T * tors.um * cot) / (2 * tors.A * fyd),
    TRcd: (kT * cot) / (1 + cot * cot), TRsd: (2 * tors.A * Aleg * fyd * cot) / s,
    VRcd: (kV * cot) / (1 + cot * cot), VRsd: (z * nLegs * Aleg * fyd * cot) / s,
  };
}

// ---------------------------------------------------------------- confinamento

const sumSquares = (v) => { let s = 0; for (let i = 1; i < v.length; i++) s += (v[i] - v[i - 1]) ** 2; return s; };

/**
 * Efficacia del confinamento di staffe e legature in sezione rettangolare.
 * xs, ys = ascisse (ordinate) delle barre vincolate sui lati paralleli a b (h), spigoli compresi.
 * Restituisce alfa e w_wd [7.4.30]-[7.4.31] e la pressione laterale [4.1.9]-[4.1.12].
 */
export function confinementRect({ b, h, cover, phiSt, s, xs, ys, legsX, legsY, fyk, fyd, c }) {
  const b0 = b - 2 * cover - phiSt, h0 = h - 2 * cover - phiSt, A = barArea(phiSt);
  const an = Math.max(0, 1 - (2 * sumSquares(xs) + 2 * sumSquares(ys)) / (6 * b0 * h0));
  const as = Math.max(0, 1 - s / (2 * b0)) * Math.max(0, 1 - s / (2 * h0));
  const vol = A * (legsX * b0 + legsY * h0);                        // staffa esterna + legature, per passo
  const omega = ((vol / (b0 * h0 * s)) * fyd) / c.fcd;
  const slx = (legsX * A * fyk) / (h0 * s), sly = (legsY * A * fyk) / (b0 * s);
  const sl = Math.sqrt(slx * sly);
  return { b0, h0, an, as, alpha: an * as, omega, sl, sigma2: an * as * sl, volPerM: (vol / s) * 1000 };
}

export function confinementCirc({ D, cover, phiSt, s, spiral = false, fyk, fyd, c }) {
  const D0 = D - 2 * cover - phiSt, A = barArea(phiSt);
  const as = Math.pow(Math.max(0, 1 - s / (2 * D0)), spiral ? 1 : 2);
  const omega = (((4 * A) / (D0 * s)) * fyd) / c.fcd;
  const sl = (2 * A * fyk) / (D0 * s);
  return { D0, b0: D0, h0: D0, an: 1, as, alpha: as, omega, sl, sigma2: as * sl, volPerM: (A * Math.PI * D0 * 1000) / s };
}

/** Domanda di duttilita' in curvatura allo SLC [7.4.3]. */
export function curvatureDuctilityDemand(q0, T1 = null, TC = null) {
  if (T1 && TC && T1 < TC) return 1.2 * (1 + (2 * (q0 - 1) * TC) / T1);
  return 1.2 * (2 * q0 - 1);
}

/** alfa w_wd minimo nelle zone dissipative allo spiccato [7.4.29]. */
export const requiredConfinement = (mu, nu, eyd, bc, b0) => (30 * mu * nu * eyd * bc) / b0 - 0.035;

// ---------------------------------------------------------------- ancoraggio

/** Tensione di aderenza di progetto, [4.1.6]-[4.1.7]. */
export function bondStrength(c, phi, good = true) {
  const e1 = good ? 1 : 0.7, e2 = phi <= 32 ? 1 : (132 - phi) / 100;
  return (2.25 * e1 * e2 * c.fctk) / c.gammaC;
}

/** Lunghezza di ancoraggio di base per la tensione sig, con i minimi del par. 4.1.2.3.10. */
export function anchorageLength(c, phi, sig, good = true) {
  return Math.max((phi * sig) / (4 * bondStrength(c, phi, good)), 20 * phi, 150);
}

// ---------------------------------------------------------------- snellezza ed effetti del 2 ordine

/** Snellezza e limite [4.1.41]: lambda <= 25 / sqrt(nu). */
export function slenderness(L0, i, N, Ac, fcd) {
  const lambda = L0 / i, nu = Math.max(N, 0) / (Ac * fcd);
  const limit = nu > 0 ? 25 / Math.sqrt(nu) : Infinity;
  return { lambda, nu, limit, ok: lambda <= limit };
}

/**
 * Eccentricita' del secondo ordine col metodo della curvatura nominale (EN 1992-1-1, 5.8.8),
 * documento di comprovata validita' richiamato dalle NTC.
 */
export function nominalCurvatureE2({ N, L0, d, c, st, Ac, As, i, phiEf = 0 }) {
  const n = Math.max(N, 0) / (Ac * c.fcd), w = (As * st.fyd) / (Ac * c.fcd), nu = 1 + w;
  const Kr = Math.max(0, Math.min(1, (nu - n) / (nu - 0.4)));
  const lam = L0 / i, beta = 0.35 + c.fck / 200 - lam / 150;
  const Kphi = Math.max(1, 1 + beta * phiEf);
  const k = (Kr * Kphi * st.eyd) / (0.45 * d);
  return { e2: (k * L0 * L0) / 10, k, Kr, Kphi };
}

// ---------------------------------------------------------------- esercizio

/** Limiti di apertura delle fessure [mm], Tab. 4.1.IV, armature poco sensibili (acciai ordinari). */
export const CRACK_LIMITS = {
  ordinarie: { FREQ: 0.4, QP: 0.3 },
  aggressive: { FREQ: 0.3, QP: 0.2 },
  'molto aggressive': { FREQ: 0.2, QP: 0.2 },
};
/** Come sopra per le armature sensibili (cavi): 'dec' = decompressione, 'for' = formazione delle fessure. */
export const CRACK_LIMITS_SENSITIVE = {
  ordinarie: { FREQ: 0.3, QP: 0.2 },
  aggressive: { FREQ: 0.2, QP: 'dec' },
  'molto aggressive': { FREQ: 'for', QP: 'dec' },
};

/**
 * Copriferro minimo delle barre in travi e pilastri [mm], Tab. C4.1.IV della Circolare 7/2019, per vita
 * nominale di 50 anni e senza tolleranza di posa: [Cmin, C0, valore per C >= C0, valore per Cmin <= C < C0].
 * Negli elementi a piastra (solette, pareti) la tabella chiede 5 mm in meno; con vita nominale di 100 anni 10 in piu'.
 */
const COVER_TABLE = { ordinarie: [25, 35, 20, 25], aggressive: [30, 40, 30, 35], 'molto aggressive': [35, 45, 40, 45] };
export function minimumCover(fck, env, plate = false, life = 50) {
  const [cMin, c0, lo, hi] = COVER_TABLE[env] || COVER_TABLE.ordinarie;
  return (fck >= c0 ? lo : fck >= cMin ? hi : hi + 5) - (plate ? 5 : 0) + (life >= 100 ? 10 : 0);
}

