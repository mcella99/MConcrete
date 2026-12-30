// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Staffe proposte dal programma, rifacendo ogni volta tutta la verifica: il passo cambia le bielle, quindi a1, e nelle
// sezioni intermedie anche il momento. Nei tratti senza staffe si provano, su richiesta, i diametri che si usano di solito;
// in quelli che ne hanno troppe si cerca un passo piu' largo.

import { verify } from './scope.js';
import { PITCHES } from './element.js';

/** Diametri provati, dal piu' piccolo [mm]. */
export const TIE_SIZES = [8, 10, 12];
/** Dati delle staffe di un tratto dentro la sezione: il centro, o il tratto unico, sta in s.stirrups. */
export const tiesOf = (s, key) => (key === 'u' || key === 'c' ? s.stirrups : s.stirrups.runs[key === 'b' ? 'b' : 'a']);

const runOf = (R, key) => R.element.runs.find((r) => r.key === key);
/** Verifiche di resistenza e lembi opposti con il coefficiente oltre 1, per combinazione; i limiti normativi stanno a parte. */
const over = (R) => R.all.filter((q) => !q.ok && !q.advisory && q.group !== 'detail');
const backs = (R) => over(R).filter((q) => q.look).length;

/**
 * Staffe per i tratti keys: { phi, s: { tratto: passo } }, oppure null se nessun diametro basta al taglio. Per ogni diametro
 * si parte dal passo piu' largo che porta il taglio e rispetta i limiti normativi; se cosi' resta qualcosa di non verificato
 * che un passo piu' stretto sistema, si stringe quanto serve. Fra i diametri vince quello con meno verifiche non
 * soddisfatte, poi con i limiti rispettati, poi senza lembi opposti da controllare, poi con un passo di almeno 10 cm.
 * sizes = diametri da provare.
 */
export function suggestTies(s, keys, sizes = TIE_SIZES) {
  let best = null;
  for (const phi of sizes) {
    const q = structuredClone(s), done = new Map(), all = (f) => Object.fromEntries(keys.map((k) => [k, f(k)]));
    const at = (step) => { const id = JSON.stringify(step); if (!done.has(id)) { for (const k of keys) Object.assign(tiesOf(q, k), { phi, s: step[k] }); done.set(id, verify(q, 'ele')); } return done.get(id); };
    const first = at(all(() => 150)); if (!first.element) return null;
    const top = all((k) => runOf(first, k).best); if (keys.some((k) => !top[k])) continue;
    const list = [top];
    if (over(at(top)).length) {
      const tight = all(() => PITCHES[0]), few = at(tight), bad = few.failed.length, look = backs(few);
      for (const fine of [(R) => R.failed.length <= bad, (R) => R.failed.length <= bad && backs(R) <= look]) list.push(keys.reduce((step, k) => ({ ...step, [k]: PITCHES.filter((v) => v <= top[k]).reverse().find((v) => fine(at({ ...step, [k]: v }))) }), tight));
    }
    for (const step of list) {
      const R = at(step); if (keys.some((k) => !runOf(R, k).ok)) continue;
      const cost = 10 * R.failed.length + (keys.some((k) => runOf(R, k).unmet.length) ? 2 : 0) + (backs(R) ? 1 : 0) + Math.max(0, 1 - Math.min(...Object.values(step)) / 100);
      if (!best || cost < best.cost) best = { phi, s: step, cost };
    }
    if (best && !best.cost) break;
  }
  return best && { phi: best.phi, s: best.s };
}

const found = new WeakMap();
/**
 * Passo con cui allargare le staffe del tratto key: il piu' largo fra quelli di cantiere che porta il taglio, rispetta i
 * limiti normativi e non peggiora la verifica; null se non c'e'. Peggiora se un coefficiente passa 1 o, se era gia' oltre
 * 1, sale: vale per ogni combinazione, lembo opposto compreso. R e' un risultato della parte Elementi.
 */
export function widerStep(R, key) {
  const r = runOf(R, key); if (!r || !r.best || !(r.best > r.s)) return null;
  let old = found.get(R); if (!old) found.set(R, (old = new Map()));
  if (!old.has(key)) {
    const id = (q) => `${q.load} ${q.id}`, was = new Map(over(R).map((q) => [id(q), q.ratio]));
    const fine = (v) => { const q = structuredClone(R.section); tiesOf(q, key).s = v; return over(verify(q, 'ele')).every((w) => was.get(id(w)) >= w.ratio * (1 - 1e-9)); };
    old.set(key, PITCHES.filter((v) => v > r.s && v <= r.best).reverse().find(fine) || null);
  }
  return old.get(key);
}

/**
 * Passo con cui stringere le staffe del tratto key, quando quello scritto e' troppo largo per il taglio o per i limiti
 * normativi: stesso diametro e stesse regole di suggestTies, quindi stringe anche quanto serve alla flessione. null se non
 * c'e' niente da stringere. R e' un risultato della parte Elementi.
 */
export function tighterStep(R, key) {
  const r = runOf(R, key); if (!r || !r.best || !(r.best < r.s)) return null;
  let old = found.get(R); if (!old) found.set(R, (old = new Map()));
  if (!old.has(key)) { const q = suggestTies(R.section, [key], [r.phi]); old.set(key, q ? q.s[key] : r.best); }
  return old.get(key);
}

/**
 * Passo del pulsante nel riquadro del tratto key, null se il pulsante non serve. «Passa a» vale anche senza taglio, per i
 * limiti normativi; «Allarga» solo se il tratto ha un taglio: senza, il passo piu' largo guarderebbe soltanto quei limiti.
 */
export function buttonStep(R, key) {
  const r = runOf(R, key); if (!r) return null;
  return !(r.best > r.s) ? tighterStep(R, key) : r.act.length ? widerStep(R, key) : null;
}
