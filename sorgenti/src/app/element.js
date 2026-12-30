// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Trave o pilastro con le sue staffe: che cosa succede in ogni tratto. Resistenza a taglio e limiti normativi restano
// separati anche qui: del passo piu' largo si danno i due valori, quello che basta alla resistenza e quello della norma.

import { requiredStirrups } from '../engine/checks.js';
import { barArea } from '../engine/materials.js';
import { tieMass } from './analysis.js';
import { spans, onRun } from './runs.js';

const DIRS = ['y', 'x'];
/** Passi che si usano in cantiere [mm]. */
export const PITCHES = [50, 75, 100, 125, 150, 200, 250, 300];

/**
 * Passo piu' largo di un tratto che porta il taglio delle sue combinazioni: { sV, stuck }. sV = Infinity se le staffe non
 * servono, 0 se le bielle di calcestruzzo non bastano con nessuna staffa (stuck).
 */
function stepForShear(s, R, run) {
  let sV = Infinity, stuck = false;
  for (const L of R.loads) for (const d of DIRS) {
    const h = L.shear && L.shear[d]; if (!h || h.V === 0 || !h.needs || !onRun(L.load, run.key)) continue;
    const legs = h.G.round ? 2 : run.reb[d === 'y' ? 'legsY' : 'legsX'];
    const q = requiredStirrups({ c: L.mat.concrete, bw: h.bw, d: h.d, V: Math.abs(h.V), fyd: L.mat.steel.fyd, sigCp: Math.max(0, h.sigCp), cotMin: s.opts.cotMin, cotMax: s.opts.cotMax, eff: h.G.eff });
    if (!q) stuck = true;
    sV = Math.min(sV, q ? (legs * barArea(run.phi || 0)) / q.aw : 0);
  }
  return { sV, stuck };
}

/** Passo piu' largo che rispetta i limiti normativi del tratto; Infinity se non si controllano. */
function stepForRules(R, run) {
  let out = Infinity;
  for (const q of R.checks) if (q.group === 'detail' && q.run === run.key) {
    if (/^(s-max|s-comp)/.test(q.id)) out = Math.min(out, q.limit);
    else if (/^ast/.test(q.id)) out = Math.min(out, (q.legs * barArea(run.phi) * 1000) / q.limit);
  }
  return out;
}

/**
 * Riepilogo dell'elemento: { L, column, spans, runs, count, mass }. Per ogni tratto run: combinazione piu' gravosa per
 * direzione (use[d] = { h, load }), la piu' gravosa per il solo calcestruzzo (bare[d] = { V, VRd, ratio, h, load }), se le
 * staffe servono (needs) e se servono ma non ci sono (missing), se la sezione e' troppo piccola per qualunque staffa (stuck), coefficiente, limiti non rispettati, passo massimo per resistenza e per norma.
 */
export function elementOf(s, R) {
  const L = s.member.len, list = spans(s);
  const runs = R.runs.map((run) => {
    const use = {}, bare = {}, own = list.filter((q) => q.key === run.key), n = own.reduce((t, q) => t + q.n, 0);
    for (const l of R.loads) for (const d of DIRS) {
      const h = l.shear && l.shear[d] && l.shear[d].all.find((q) => q.run === run.key);
      if (h && (!use[d] || h.ratio > use[d].h.ratio || (h.ratio === use[d].h.ratio && h.VRd < use[d].h.VRd))) use[d] = { h, load: l.index };
      if (h) { const V = Math.abs(h.V), q = V === 0 ? 0 : h.bare.VRd > 0 ? V / h.bare.VRd : Infinity; if (!bare[d] || q > bare[d].ratio || (q === bare[d].ratio && h.bare.VRd < bare[d].VRd)) bare[d] = { V, VRd: h.bare.VRd, ratio: q, h, load: l.index }; }
    }
    const act = DIRS.filter((d) => use[d] && use[d].h.V !== 0), ratio = Math.max(0, ...act.map((d) => use[d].h.ratio)), needs = act.some((d) => bare[d].ratio > 1 + 1e-6), on = run.phi > 0 && run.s > 0;
    const unmet = R.checks.filter((q) => q.group === 'detail' && q.run === run.key && !q.ok && !q.advisory);
    const { sV, stuck } = stepForShear(s, R, run), sN = stepForRules(R, run), top = Math.min(sV, sN), best = on && Number.isFinite(top) ? PITCHES.filter((v) => v <= top + 1e-6).pop() || null : null;
    return { ...run, use, bare, needs, missing: needs && !on, stuck, on, act, ratio, ok: ratio <= 1 + 1e-6, unmet, n, step: own.length ? own[0].step : null, mass: n * tieMass(run), sV, sN, best };
  });
  return { L, column: s.member.type === 'pilastro', spans: list.map((g) => ({ ...g, run: runs.find((r) => r.key === g.key) })), runs, count: runs.reduce((t, r) => t + r.n, 0), mass: runs.reduce((t, r) => t + r.mass, 0), noShear: runs.every((r) => !r.act.length) };
}
