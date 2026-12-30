// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Curvatura della sezione in esercizio: Circolare 7/2019, C4.1.2.2.2. Si calcola la sezione interamente reagente
// (stato 1), quella fessurata (stato 2) e il valore intermedio, che tiene conto del calcestruzzo teso fra le fessure.
// Viscosita' con il modulo efficace Ecm / (1 + fi); ritiro come deformazione impressa al calcestruzzo reagente.

import { elasticAnalysis, solve3 } from './elastic.js';

/**
 * Per quale quota delle sollecitazioni la sezione interamente reagente arriva alla trazione fct nel punto piu' teso.
 * Con N di compressione (o nullo) N resta costante e crescono i momenti: Mf = k M. Con N di trazione crescono insieme:
 * nella trazione semplice k e' Nf / N. fct = 0 da' la decompressione. Infinity se la trazione non si raggiunge mai.
 * Restituisce anche st, la trazione massima nel calcestruzzo con le sollecitazioni assegnate.
 */
export function tensionShare(sec, act, { n, fct = 0, net = false }) {
  const run = (a) => elasticAnalysis(sec, a, { n, tension: true, net }).vertices || [];
  const a = run({ N: act.N, Mx: 0, My: 0 }), b = run({ N: 0, Mx: act.Mx, My: act.My }), st = Math.max(...a.map((v, i) => v.s + b[i].s)), all = [].concat(fct);
  const share = (f) => {
    if (act.N < 0) return st > 0 ? f / st : Infinity;
    let k = Infinity;
    a.forEach((v, i) => { if (b[i].s > 1e-9) k = Math.min(k, Math.max(0, (f - v.s) / b[i].s)); });
    return k;
  };
  const k = all.map(share);
  return { st, k: Array.isArray(fct) ? k : k[0] };
}

/**
 * Curvatura [1/mm] come coppia [attorno a x, attorno a y], positiva quando comprime il lembo superiore (o destro).
 * o = { Es, Ecm, phi: viscosita', esh: ritiro (accorciamento positivo), c: 1 carico breve, 0,5 permanente o ripetuto,
 *       beta: Mf / M, cracked: la sezione e' fessurata, net }
 * k* = z k2 + (1 - z) k1 [C4.1.2], z = 1 - c beta^2 [C4.1.3], z = 0 se non e' fessurata.
 */
export function serviceCurvature(sec, act, o) {
  const { Es = 210000, Ecm, phi = 0, esh = 0, c = 0.5, cracked = true, net = false } = o, Ec = Ecm / (1 + phi), n = Es / Ec, beta = Math.min(1, o.beta ?? 1);
  const state = (tension) => {
    const el = elasticAnalysis(sec, act, { n, tension, net }), load = el.ok ? [el.plane[2] / Ec, el.plane[1] / Ec] : null, sh = [0, 0];
    if (!load) return { ok: false, reason: el.reason };
    if (esh) {
      // il calcestruzzo reagente si accorcia, le barre lo trattengono: K v = eps_sh (K e0 - n [As, As x, As y])
      const S = [0, 0, 0]; for (const b of sec.bars) { S[0] += b.A; S[1] += b.A * b.x; S[2] += b.A * b.y; }
      const v = solve3(el.kernel, S); if (v) { sh[0] = -n * esh * v[2]; sh[1] = -n * esh * v[1]; }
    }
    return { ok: true, el, load, sh, k: [load[0] + sh[0], load[1] + sh[1]] };
  };
  const one = state(true), two = state(false), zeta = cracked ? 1 - c * beta * beta : 0, base = { n, Ec, phi, esh, c, beta, zeta, cracked, one, two };
  if (!one.ok || (zeta > 0 && !two.ok)) return { ...base, ok: false, reason: (one.ok ? two : one).reason };
  return { ...base, ok: true, k: zeta > 0 ? [0, 1].map((i) => zeta * two.k[i] + (1 - zeta) * one.k[i]) : one.k };
}

/** Componente della curvatura nel piano del momento (attorno a x se il momento e' nullo). */
export function alongMoment(k, { Mx, My }) { const M = Math.hypot(Mx, My); return M > 0 ? (k[0] * Mx + k[1] * My) / M : k[0]; }
