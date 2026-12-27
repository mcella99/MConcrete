// Che cosa fa questa versione. Due parti aperte, con la stessa sezione: «Sezione SLU» (resistenza a flessione retta,
// pressoflessione retta e deviata, con il diagramma momento-curvatura) e «Sezione SLE» (tensioni, fessurazione, curvatura). La terza, «Elementi», e' chiusa.
// Il resto e' scritto nel motore ma chiuso con un lucchetto: i dati gia' inseriti restano nel progetto, non entrano nel
// calcolo. Per aprire una voce si mette false.
// Prima di aprire existing va corretto il nucleo confinato, che oggi parte da fcm - 8 (vedi materials.js).

import { analyze, analyzeService } from './analysis.js';
import { skipLoad, isService } from './model.js';

export const SOON = 'in via di sviluppo';
export const LOCK = { shear: true, slender: true, ductility: true, confinement: true, capacity: true, seismic: true, existing: true, prestress: true, onlyBars: true, elements: true };
/** Lucchetti della parte SLU: le combinazioni di esercizio stanno nell'altra parte. */
export const SLU_LOCK = { ...LOCK, service: true };

/** Le parti del programma: [chiave, nome, che cosa contiene, chiusa]. */
export const PARTS = [
  ['slu', 'Sezione SLU', 'Resistenza a flessione e pressoflessione'], ['sle', 'Sezione SLE', 'Tensioni, fessurazione, deformazione'],
  ['ele', 'Elementi', 'Freccia, snellezza, gerarchia', LOCK.elements],
];
export const partOf = (l) => (isService(l) ? 'sle' : 'slu');

/** Voci chiuse della sezione: [chiave, nome]. */
export const LOCKED = [
  ['shear', 'Taglio e torsione'], ['ductility', 'Verifiche di duttilità'], ['confinement', 'Confinamento con le staffe'], ['seismic', 'Zone sismiche: CD"A", CD"B", SLV'],
  ['existing', 'Strutture esistenti'], ['prestress', 'Precompressione'], ['onlyBars', 'Pali e gruppi di barre'],
].filter(([k]) => LOCK[k]);
/** Che cosa andra' nella parte Elementi. */
export const ELEMENTS = LOCK.elements ? ['Freccia di travi e solai', 'Snellezza e secondo ordine', 'Gerarchia trave–nodo–pilastro'] : [];
export const SHEAR = ['Vy', 'Vx', 'T'];

const MISSING = [['shear', 'taglio e torsione'], ['slender', 'snellezza e secondo ordine'], ['ductility', 'duttilità'], ['seismic', 'regole per le zone sismiche'], ['capacity', 'gerarchia delle resistenze']].filter(([k]) => LOCK[k]).map(([, t]) => t);
/** Che cosa manca all'esito di ogni parte, da scrivere accanto ai risultati e nella relazione. */
export const NOT_CHECKED = {
  slu: MISSING.length ? `L’esito riguarda la resistenza a flessione e pressoflessione. Non sono verificati, perché ${SOON}: ${MISSING.join(', ')}.` : '',
  sle: LOCK.elements ? `L’esito riguarda tensioni e fessurazione della sezione. Freccia e vibrazioni dipendono da tutto l’elemento e sono ${SOON}: qui c’è la curvatura della sezione, da cui la freccia si calcola.` : '',
};

export const isExisting = (s) => !!(s.concrete.existing || s.steel.existing);
/** Sezione con le regole delle classi di duttilita' (due passi delle staffe, barre piu' vicine). */
export const isSeismic = (s) => !LOCK.seismic && (s.member.cd === 'A' || s.member.cd === 'B');
/** Combinazione che questa versione non verifica in nessuna parte (sismica). */
export const isShut = (l) => skipLoad(l, LOCK);

/** Sezione senza i dati delle voci chiuse; l'originale non cambia. Le combinazioni restano tutte, nello stesso ordine. */
export function scoped(s) {
  const q = { ...s };
  if (LOCK.shear) { q.loads = s.loads.map((l) => (SHEAR.some((k) => l[k]) ? { ...l, Vy: 0, Vx: 0, T: 0 } : l)); q.opts = { ...s.opts, shift: false }; }
  if (LOCK.slender || LOCK.ductility) q.member = { ...s.member, ...(LOCK.slender ? { second: 'no' } : {}), ...(LOCK.ductility ? { base: false } : {}) };
  // lp e' la luce per le regole sismiche: la casella e' chiusa, quindi non deve entrare nell'eccentricita' minima
  if (LOCK.seismic) q.member = { ...q.member, cd: 'statico', lp: 0 };
  return q;
}

/** Verifica di una sezione cosi' come la fa questa versione, in una delle due parti. */
export function verify(s, part = 'slu') {
  const sle = part === 'sle', R = sle ? analyzeService(scoped(s), LOCK) : analyze(scoped(s), SLU_LOCK), add = (t) => R.warnings.unshift(t);
  R.part = part;
  if (!R.warnings || sle) return R;
  if (LOCK.seismic && s.member.cd !== 'statico') add(`Il comportamento sismico scritto nella sezione resta nel progetto, ma non è considerato: le regole per le zone sismiche sono ${SOON}.`);
  if (LOCK.seismic && s.loads.some((l) => l.type === 'SLV')) add('Le combinazioni sismiche (SLV) restano nel progetto, ma non sono verificate.');
  if (LOCK.shear && s.loads.some((l) => SHEAR.some((k) => l[k]))) add('Taglio e torsione scritti nelle combinazioni restano nel progetto, ma non sono verificati.');
  return R;
}
