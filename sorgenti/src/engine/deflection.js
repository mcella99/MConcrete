// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Freccia di una trave di sezione costante con carico uniforme (Circolare 7/2019, C4.1.2.2.2): dai vincoli e dal carico
// i momenti, dal legame della sezione le curvature, dalla loro doppia integrazione la deformata.
// Dove ci sono incastri il momento non si legge su una tabella: e' quello che lascia nulla la rotazione con le curvature
// vere, fessurate, di ogni punto. Cosi' momenti, curvature e vincoli stanno insieme. Unita' N e mm; freccia positiva in giu'.

const GAUSS = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];

/**
 * Momento M(x) = c0 + c1 x + c2 x^2 con carico p, positivo se tende il lembo inferiore. ends: 'aa' due appoggi, 'ia'
 * incastro a sinistra e appoggio a destra, 'ii' due incastri, 'me' sbalzo incastrato a sinistra. X = momento d'incastro.
 */
export function momentLine(ends, L, p, X = 0) {
  if (ends === 'me') return [(-p * L * L) / 2, p * L, -p / 2];
  return ends === 'ia' ? [X, (p * L) / 2 - X / L, -p / 2] : ends === 'ii' ? [X, (p * L) / 2, -p / 2] : [0, (p * L) / 2, -p / 2];
}
export const momentAt = (c, x) => c[0] + x * (c[1] + x * c[2]);

/** Ascisse fra 0 e L in cui il momento vale m. */
function crossings(c, m, L) {
  const [c0, b, a] = [c[0] - m, c[1], c[2]], out = [];
  if (Math.abs(a) * L * L < 1e-12 * (Math.abs(b) * L + Math.abs(c0) + 1)) { if (b) out.push(-c0 / b); } else { const d = b * b - 4 * a * c0; if (d >= 0) { const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(d)); out.push(q / a); if (q) out.push(c0 / q); } }
  return out.filter((x) => x > 0 && x < L);
}

/**
 * Curvatura della sezione con N = 0. law = { c, a1, s1, pos, neg }: stato integro k1 = a1 M + s1; per ogni verso del momento
 * stato fessurato k2 = a2 M + s2 e soglia Mf. s1, s2 = curvature da ritiro. c = 1 carico breve, 0,5 permanente [C4.1.3].
 * held = sezione gia' fessurata da un carico precedente dello stesso verso.
 */
export function curvatureAt(law, M, held = false) {
  const q = M >= 0 ? law.pos : law.neg, m = Math.abs(M), k1 = law.a1 * M + law.s1, k2 = q.a2 == null ? NaN : q.a2 * M + q.s2, cracked = held || m > q.Mf;
  if (!cracked) return { k: k1, k1, k2, zeta: 0, cracked };
  const b = m > q.Mf ? q.Mf / m : 1, zeta = 1 - law.c * b * b;
  return { k: zeta > 0 ? zeta * k2 + (1 - zeta) * k1 : k1, k1, k2, zeta, cracked };
}
const heldBy = (before, x, M) => { if (!before) return false; const B = momentAt(before.line, x); return B * M > 0 && Math.abs(B) > (B >= 0 ? before.law.pos : before.law.neg).Mf; };

/**
 * Trave risolta: { ok, line, X, pts: [{ x, M, k, k1, k2, zeta, cracked, v }], max: { x, v }, zones }. before = trave risolta con il carico che puo'
 * avere gia' aperto le fessure. pts sono n intervalli uguali e i punti in cui la sezione cambia stato: fra l'uno e
 * l'altro la curvatura e' regolare, quindi tre punti di Gauss per tratto bastano.
 */
export function solveBeam({ L, ends, p, law, before = null, n = 120 }) {
  const levels = (l) => [0, l.pos.Mf, -l.neg.Mf].filter(Number.isFinite), fixed = before ? levels(before.law).flatMap((m) => crossings(before.line, m, L)) : [];
  const nodes = (line, k) => [...new Set([...Array.from({ length: k + 1 }, (_, i) => (i === k ? L : (L * i) / k)), ...fixed, ...levels(law).flatMap((m) => crossings(line, m, L))])].sort((a, b) => a - b);
  const kAt = (line, x) => { const M = momentAt(line, x); return curvatureAt(law, M, heldBy(before, x, M)); };
  /** Integrali di k e di k (b - x) fra a e b. loose: dove la sezione si fessura senza barre tese non c'e' resistenza, quindi una curvatura enorme. */
  const cell = (line, a, b, loose) => { const h = b - a; let i0 = 0, i1 = 0; for (const [t, w] of GAUSS) { const x = (a + b) / 2 + (t * h) / 2, q = kAt(line, x).k, k = (loose && !Number.isFinite(q) ? Math.sign(momentAt(line, x)) : q) * w * (h / 2); i0 += k; i1 += k * (b - x); } return [i0, i1]; };
  const over = (line, k, loose) => { let t = 0, s = 0; const q = nodes(line, k); for (let i = 1; i < q.length; i++) { const [i0, i1] = cell(line, q[i - 1], q[i], loose); s += i1 + i0 * (L - q[i]); t += i0; } return { turn: t, lever: s }; };

  // momento d'incastro: la condizione cresce con X, quindi basta dimezzare l'intervallo
  let X = 0;
  if (ends === 'ia' || ends === 'ii') {
    const g = (v) => over(momentLine(ends, L, p, v), 12, true)[ends === 'ia' ? 'lever' : 'turn'];
    let top = Math.max(p * L * L, ...[law.pos.Mf, law.neg.Mf].filter(Number.isFinite), 1), a = -top, b = top;
    for (let i = 0; i < 30 && !(g(a) < 0 && g(b) > 0); i++) { top *= 2; a = -top; b = top; }
    if (!(g(a) < 0 && g(b) > 0)) return { ok: false };
    for (let i = 0; i < 60 && b - a > 1e-10 * top; i++) { const h = (a + b) / 2; if (g(h) < 0) a = h; else b = h; }
    X = (a + b) / 2;
  }
  const line = momentLine(ends, L, p, X), at = nodes(line, n), pts = [], zones = [];
  let v = 0, turn = ends === 'aa' ? over(line, n).lever / L : 0, max = { x: 0, v: 0 };
  at.forEach((x, i) => {
    if (i) {
      const a = at[i - 1], [i0, i1] = cell(line, a, x); v += turn * (x - a) - i1; turn -= i0;
      if (kAt(line, (a + x) / 2).cracked) { const z = zones[zones.length - 1]; if (z && Math.abs(z[1] - a) < 1e-9) z[1] = x; else zones.push([a, x]); }
    }
    const M = momentAt(line, x); pts.push({ x, M: Math.abs(M) < 1e-9 * p * L * L ? 0 : M, ...kAt(line, x), v });
    if (Math.abs(v) > Math.abs(max.v)) max = { x, v };
  });
  return { ok: pts.every((q) => Number.isFinite(q.v)), line, X, law, pts, max, zones, p };
}

/** Freccia in un punto qualsiasi, fra due punti calcolati. */
export function deflectionAt(b, x) {
  const i = Math.max(1, b.pts.findIndex((q) => q.x >= x - 1e-9)), p = b.pts[i - 1], q = b.pts[i] || p, h = q.x - p.x;
  return h > 0 ? p.v + ((q.v - p.v) * (x - p.x)) / h : p.v;
}
