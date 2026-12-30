// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Che cosa fa questa versione. Tre parti con la stessa sezione: «Sezione SLU» (resistenza a flessione retta,
// pressoflessione retta e deviata, con il diagramma momento-curvatura), «SLE» (tensioni, fessurazione, curvatura e freccia
// della trave) ed «Elementi»: una trave o un pilastro con la sua lunghezza, le staffe a tratti e la verifica con N, M e V.
// Il resto e' scritto nel motore ma chiuso con un lucchetto: i dati gia' inseriti restano nel progetto, non entrano nel
// calcolo. Per aprire una voce si mette false.
// Prima di aprire existing va corretto il nucleo confinato, che oggi parte da fcm - 8 (vedi materials.js).

import { analyze, analyzeService } from './analysis.js';
import { skipLoad, isService } from './model.js';
import { elementOf } from './element.js';
import { onlySag } from './explain.js';

export const SOON = 'in via di sviluppo';
export const LOCK = { torsion: true, slender: true, ductility: true, confinement: true, capacity: true, seismic: true, existing: true, prestress: true, onlyBars: true };
/** Lucchetti della parte SLU: il taglio sta nella parte Elementi, le combinazioni di esercizio nella parte SLE. */
export const SLU_LOCK = { ...LOCK, shear: true, service: true };
/** Parte Elementi: le stesse combinazioni ultime, con il taglio e i dati dell'elemento. */
export const ELE_LOCK = { ...LOCK, shear: false, service: true, element: true };

/** Le parti del programma: [chiave, nome, che cosa contiene, chiusa]. */
export const PARTS = [
  ['slu', 'Sezione SLU', 'Resistenza a flessione e pressoflessione'], ['sle', 'SLE', 'Tensioni, fessure e freccia'],
  ['ele', 'Elementi', 'Trave o pilastro in 3D: taglio e staffe'],
];
/** Parte in cui stanno le combinazioni che si vedono in quella data: gli elementi usano quelle ultime. */
export const loadsOf = (part) => (part === 'sle' ? 'sle' : 'slu');
export const partOf = (l) => (isService(l) ? 'sle' : 'slu');

/** Voci chiuse della sezione: [chiave, nome]. */
export const LOCKED = [
  ['torsion', 'Torsione'], ['ductility', 'Verifiche di duttilità'], ['confinement', 'Confinamento con le staffe'], ['seismic', 'Zone sismiche: CD"A", CD"B", SLV'],
  ['existing', 'Strutture esistenti'], ['prestress', 'Precompressione'], ['onlyBars', 'Pali'],
].filter(([k]) => LOCK[k]);
/** Che cosa manca ancora nella parte Elementi. */
export const ELEMENTS = [['slender', 'Snellezza e secondo ordine'], ['capacity', 'Gerarchia trave–nodo–pilastro']].filter(([k]) => LOCK[k]).map(([, t]) => t);
export const SHEAR = ['Vy', 'Vx'];

const MISSING = [['torsion', 'torsione'], ['slender', 'snellezza e secondo ordine'], ['ductility', 'duttilità'], ['seismic', 'regole per le zone sismiche'], ['capacity', 'gerarchia delle resistenze']].filter(([k]) => LOCK[k]).map(([, t]) => t);
/** Che cosa manca all'esito di ogni parte, da scrivere accanto ai risultati e nella relazione. */
export const NOT_CHECKED = {
  slu: `L’esito riguarda la resistenza a flessione e pressoflessione. Il taglio si verifica nella parte «Elementi».${MISSING.length ? ` Non sono verificati, perché ${SOON}: ${MISSING.join(', ')}.` : ''}`,
  ele: `L’esito riguarda flessione e taglio, con le stesse barre longitudinali su tutta la lunghezza. La freccia si verifica nella parte «SLE».${MISSING.length ? ` Non sono verificati, perché ${SOON}: ${MISSING.join(', ')}.` : ''}`,
  sle: 'L’esito riguarda tensioni, fessure e, nelle travi in cui è richiesta, freccia. Le vibrazioni non sono verificate.',
};

/** Lo stesso per un risultato: nella parte SLE dipende da che cosa e' stato chiesto. */
export const notChecked = (R) => (R.part !== 'sle' ? NOT_CHECKED[R.part] : `L’esito riguarda ${onlySag(R) ? 'la sola freccia. Tensioni, fessure e vibrazioni non sono verificate.' : R.defl && !R.defl.todo ? 'tensioni, fessure e freccia. Le vibrazioni non sono verificate.' : 'tensioni e fessure. Freccia e vibrazioni non sono verificate.'}`);

/** La parte Elementi riguarda questa sezione: la sola lunghezza non basta, perche' serve anche alla freccia. */
export const usesElement = (s) => s.member.len > 0 && (!s.member.defl || !!s.stirrups.runs || s.loads.some((l) => l.Vy || l.Vx));

export const isExisting = (s) => !!(s.concrete.existing || s.steel.existing);
/** Sezione con le regole delle classi di duttilita' (due passi delle staffe, barre piu' vicine). */
export const isSeismic = (s) => !LOCK.seismic && (s.member.cd === 'A' || s.member.cd === 'B');
/** Combinazione che questa versione non verifica in nessuna parte (sismica). */
export const isShut = (l) => skipLoad(l, LOCK);

/** Sezione senza i dati delle voci chiuse; l'originale non cambia. Le combinazioni restano tutte, nello stesso ordine. Il taglio conta solo nella parte Elementi. */
export function scoped(s, part = 'slu') {
  const q = { ...s }, out = [...(part === 'ele' ? [] : SHEAR), ...(LOCK.torsion ? ['T'] : [])];
  if (s.loads.some((l) => out.some((k) => l[k]))) q.loads = s.loads.map((l) => (out.some((k) => l[k]) ? { ...l, ...Object.fromEntries(out.map((k) => [k, 0])) } : l));
  // negli elementi le staffe non scritte sono staffe che non ci sono: prima si prova con il solo calcestruzzo
  if (part === 'ele' && s.stirrups.phi === null) q.stirrups = { ...s.stirrups, phi: 0 };
  if (LOCK.slender || LOCK.ductility) q.member = { ...s.member, ...(LOCK.slender ? { second: 'no' } : {}), ...(LOCK.ductility ? { base: false } : {}) };
  // lp e' la luce per le regole sismiche: la casella e' chiusa, quindi non deve entrare nell'eccentricita' minima
  if (LOCK.seismic) q.member = { ...q.member, cd: 'statico', lp: 0 };
  return q;
}

/** Verifica di una sezione cosi' come la fa questa versione, in una delle tre parti. */
export function verify(s, part = 'slu') {
  const sle = part === 'sle', q = scoped(s, part), R = sle ? analyzeService(q, LOCK) : analyze(q, part === 'ele' ? ELE_LOCK : SLU_LOCK), add = (t) => R.warnings.unshift(t);
  R.part = part; R.section = q;
  if (!R.warnings) return R;
  // con la freccia anche la parte SLE ha la sua trave, per il disegno in tre dimensioni
  if (sle) { if (R.defl && q.member.len > 0) R.element = elementOf(q, R); return R; }
  if (LOCK.seismic && s.member.cd !== 'statico') add(`Il comportamento sismico scritto nella sezione resta nel progetto, ma non è considerato: le regole per le zone sismiche sono ${SOON}.`);
  if (LOCK.seismic && s.loads.some((l) => l.type === 'SLV')) add('Le combinazioni sismiche (SLV) restano nel progetto, ma non sono verificate.');
  if (LOCK.torsion && s.loads.some((l) => l.T)) add(`La torsione scritta nelle combinazioni resta nel progetto, ma non è verificata: è ${SOON}.`);
  // il disegno segue i dati mentre si scrivono: basta la lunghezza, la verifica arriva quando non manca nulla
  if (part === 'ele' && !R.errors.length && !R.onlyBars && q.member.len > 0) R.element = elementOf(q, R);
  return R;
}
