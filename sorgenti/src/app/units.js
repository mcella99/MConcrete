// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Unita' mostrate per forze, momenti e tensioni: kN, kNm e MPa oppure kg, kgm e kg/cm2.
// I dati, i file e il calcolo restano sempre in kN, kNm e MPa: qui si converte soltanto cio' che si legge e cio' che si scrive.

import { fmt, sig } from './format.js';

/** Chilogrammo forza: 9,80665 N per definizione, quindi 1 kN = 101,97 kg e 1 MPa = 10,197 kg/cm2. */
export const KGF = 9.80665;
// kF, kM, kS: kN, kNm e MPa contenuti in un'unita' mostrata; F, M: gli stessi in N e Nmm; dF, dS: decimali in meno, perche' i numeri sono piu' grandi
const SYS = {
  kN: { f: 'kN', m: 'kNm', s: 'MPa', kF: 1, kM: 1, kS: 1, F: 1e3, M: 1e6, dF: 0, dS: 0 },
  kg: { f: 'kg', m: 'kgm', s: 'kg/cm²', kF: KGF / 1e3, kM: KGF / 1e3, kS: KGF / 100, F: KGF, M: KGF * 1e3, dF: 2, dS: 1 },
};
export const FORCES = [['kN', 'kN', 'Forze in kN, momenti in kNm, tensioni in MPa'], ['kg', 'kg', 'Forze in kg, momenti in kgm, tensioni in kg/cm². Il calcolo non cambia: 1 kN = 101,97 kg']];
/** Unita' in uso. */
export const UNIT = { id: 'kN', ...SYS.kN };
export const setForces = (id) => { const k = SYS[id] ? id : 'kN'; Object.assign(UNIT, SYS[k], { id: k }); };

const less = (d, n) => Math.max(0, d - n);
/** Decimali per forze e momenti gia' convertiti, dati quelli adatti a kN e kNm. */
export const decF = (d) => less(d, UNIT.dF);
// numeri senza unita', da kN, kNm e MPa: s… con le cifre significative, f… con i decimali adatti a kN, kNm e MPa
export const sF = (v, n = 3) => sig(v / UNIT.kF, n);
export const sM = (v, n = 3) => sig(v / UNIT.kM, n);
export const sS = (v, n = 3) => sig(v / UNIT.kS, n);
export const fF = (v, d) => fmt(v / UNIT.kF, less(d, UNIT.dF));
export const fS = (v, d) => fmt(v / UNIT.kS, less(d, UNIT.dS));
// numeri con l'unita'
export const tF = (v, n) => `${sF(v, n)} ${UNIT.f}`;
export const tM = (v, n) => `${sM(v, n)} ${UNIT.m}`;
export const tS = (v, n) => `${sS(v, n)} ${UNIT.s}`;
/** Voce di verifica con unita' kN, kNm o MPa: { k: quanto vale l'unita' mostrata, u: il suo nome, less: decimali in meno }. */
export const shownIn = (u) => (u === 'kN' ? { k: UNIT.kF, u: UNIT.f, less: UNIT.dF } : u === 'kNm' ? { k: UNIT.kM, u: UNIT.m, less: UNIT.dF } : u === 'MPa' ? { k: UNIT.kS, u: UNIT.s, less: UNIT.dS } : { k: 1, u, less: 0 });

const FORCE = { n: 1e-3, dan: 1e-2, kn: 1, mn: 1e3, kg: KGF / 1e3, kgf: KGF / 1e3, t: KGF, tf: KGF, ton: KGF, tonf: KGF }, LONG = { mm: 1e-3, cm: 1e-2, m: 1 };
/** Legge un'unita' scritta in una tabella (kN, kNm, kg, kgm, kg·cm, t, tm, KN-m...): { v: kN o kNm che contiene, f: kN della sola forza }, null se non e' un'unita'. */
export function readUnit(text) {
  const m = /^(tonf?|kgf?|dan|kn|mn|tf|t|n)[\s·*.\-]*(mm|cm|m)?$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  const f = FORCE[m[1].toLowerCase()];
  return { v: f * (m[2] ? LONG[m[2].toLowerCase()] : 1), f, name: m[0] };
}
