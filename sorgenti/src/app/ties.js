// Staffe da inserire nei tratti che non ne hanno. Si chiama su richiesta: prova i diametri che si usano di solito e per
// ognuno il passo piu' largo che porta il taglio e rispetta i limiti normativi, rifacendo ogni volta tutta la verifica.

import { verify } from './scope.js';

/** Diametri provati, dal piu' piccolo [mm]. */
export const TIE_SIZES = [8, 10, 12];
/** Dati delle staffe di un tratto dentro la sezione: il centro, o il tratto unico, sta in s.stirrups. */
export const tiesOf = (s, key) => (key === 'u' || key === 'c' ? s.stirrups : s.stirrups.runs[key === 'b' ? 'b' : 'a']);

/**
 * Staffe per i tratti keys: { phi, s: { tratto: passo } }, oppure null se nessun diametro basta. Fra quelle che vanno bene
 * vince la prima che rispetta i limiti con un passo di almeno 10 cm; se non c'e', quella che ci va piu' vicino.
 */
export function suggestTies(s, keys) {
  let best = null;
  for (const phi of TIE_SIZES) {
    const q = structuredClone(s), put = (f) => { for (const k of keys) Object.assign(tiesOf(q, k), { phi }, f(k)); return verify(q, 'ele').element; };
    const first = put(() => ({ s: 150 })); if (!first) return null;
    const run = (E, k) => E.runs.find((r) => r.key === k), step = Object.fromEntries(keys.map((k) => [k, run(first, k).best]));
    if (keys.some((k) => !step[k])) continue;
    const E = put((k) => ({ s: step[k] })); if (keys.some((k) => !run(E, k).ok)) continue;
    const cost = (keys.some((k) => run(E, k).unmet.length) ? 2 : 0) + Math.max(0, 1 - Math.min(...Object.values(step)) / 100);
    if (!best || cost < best.cost) best = { phi, s: step, cost };
    if (!cost) break;
  }
  return best && { phi: best.phi, s: best.s };
}
