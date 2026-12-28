// Relazione delle verifiche: pagine A4 con dati, disegni, formule con i numeri e tabelle. Si stampa o si salva in PDF.

import { h, rich } from './vdom.js';
import { S, ensure, setPrefs, redraw, update, notReady } from './store.js';
import { btn, check, icon, cx } from './controls.js';
import { drawing } from './files.js';
import { dataMK, loadName, momentsOf } from './charts.js';
import { crackRows, curvRows, deflectionFacts, mkNotes, mkRows, pitchText, quantityRows } from './results.js';
import { shearDirs, tiesText, VIEW } from './beam.js';
import { hasRuns, runChoices, runsOf } from '../app/runs.js';
import { explain, drawingRules, refText, valueText, unmetText, noLoads, noShear, blankText, onlySag, perMetre, phiSource } from '../app/explain.js';
import { LOAD_TYPES, describeShape, SHAPES } from '../app/model.js';
import { barSummary, innerText, sidesText } from '../app/rebar.js';
import { canDeflect, deflectionRows, endsName } from '../app/deflection.js';
import { fmt, plain } from '../app/format.js';
import { UNIT, fF, fS, sM, tF } from '../app/units.js';
import { NOTICE, NOTICE_SHORT } from '../app/notice.js';
import { LOCK, PARTS as APP, isSeismic, loadsOf, notChecked, partOf, scoped, usesElement } from '../app/scope.js';

const PARTS = [['data', 'Dati e materiali'], ['loads', 'Sollecitazioni'], ['checks', 'Verifiche con formule'], ['charts', 'Disegni e grafici'], ['curv', 'Momento–curvatura'], ['detail', 'Limiti normativi'], ['method', 'Metodo e riferimenti']];
/** Parti del programma da mettere nella relazione. */
const WHICH = [['slu', 'Sezione SLU: resistenza'], ['sle', 'SLE: tensioni, fessure e freccia'], ['ele', 'Elementi: taglio e staffe']];
/** La parte Elementi entra nella relazione solo se riguarda questa sezione. */
const usesPart = (s, k) => k !== 'ele' || usesElement(s);
const DEF = { slu: true, sle: true, ele: true, data: true, loads: true, checks: true, charts: true, curv: false, detail: true, method: true, all: false };
const opts = () => ({ ...DEF, ...S.prefs.report });

export function openReport() { S.report = true; redraw(); setTimeout(() => { const el = document.querySelector('.rep-bar .primary'); if (el) el.focus(); }, 60); }
export function closeReport() { S.report = false; redraw(); }

const cm = (v, d = 1) => fmt(v / 10, d), kv = (rows) => h('table', { class: 'rkv' }, h('tbody', null, rows.filter(Boolean).map(([a, b]) => h('tr', null, h('th', null, rich(a)), h('td', null, rich(b))))));
const ENV = { ordinarie: 'ordinarie', aggressive: 'aggressive', 'molto aggressive': 'molto aggressive' };

/** Il tipo di verifica in una frase. */
const kindText = ({ kind: k }) => `${k.label}: ${{ retta: `N = 0, solo M_{${k.axis}}`, presso: `N e M_{${k.axis}}`, deviata: 'N, M_{x} e M_{y} insieme' }[k.id]}`;

function dataPart(s, R) {
  const c = R.mat.concrete, a = R.mat.steel, st = s.stirrups, m = s.member, P = R.props, seis = isSeismic(s), g = s.shape;
  const quote = SHAPES[g.type].params.length ? SHAPES[g.type].params.filter(([k]) => g[k] > 0).map(([k, , sy]) => `${sy.replace(/_(\w)/, '_{$1}')} = ${k === 'nv' ? g[k] : cm(g[k]) + ' cm'}`).join(', ') : `${fmt((P.xmax - P.xmin) / 10, 1)} × ${fmt((P.ymax - P.ymin) / 10, 1)} cm di ingombro`;
  const layers = s.bars.mode === 'layers' ? s.bars.layers.filter((l) => l.n > 0 || l.As > 0).map((l) => `${{ top: 'superiore', bottom: 'inferiore', side: 'di parete (per lato)', y: `a d = ${cm(l.y || 0)} cm` }[l.pos]} ${l.As > 0 ? `${fmt(l.As / 100, 2)} cm^{2}` : `${l.n}φ${l.phi}${l.n2 > 0 ? ` + ${l.n2}φ${l.phi2}` : ''}`}`).join('; ') : sidesText(s) || barSummary(R.bars);
  return h('section', null, h('h2', null, 'Dati'), h('div', { class: 'r2' }, h('div', null, drawing('section', 330, 300, { s, R, show: { dims: true, labels: true, axes: false, stress: false, diagrams: false }, L: null })),
    kv([['Forma', R.onlyBars ? 'Solo barre, senza calcestruzzo' : describeShape(s)], R.onlyBars ? null : ['Dimensioni', quote], R.onlyBars ? null : ['Area del calcestruzzo', `${fmt(P.A / 100, 1)} cm^{2}`], ['Armatura longitudinale', layers || 'nessuna'], ['A_{s}', `${fmt(R.reb.As / 100, 2)} cm^{2}${P.A ? ` (${fmt((R.reb.As / P.A) * 100, 2)}%)` : ''}`], R.onlyBars ? null : ['Copriferro netto', `${cm(s.cover)} cm`],
      R.onlyBars ? null : ['Staffe', hasRuns(s) ? `a tratti: ${runsText(R)}` : st.phi > 0 ? `φ${st.phi} ogni ${cm(st.s, st.s % 10 ? 1 : 0)} cm${seis ? `, ogni ${cm(st.sc, st.sc % 10 ? 1 : 0)} cm in zona dissipativa` : ''}; bracci: ${R.reb.legsY} verticali, ${R.reb.legsX} orizzontali${innerText(R.reb) ? ` (${innerText(R.reb)})` : ''}` : st.phi === null ? 'non inserite' : 'assenti'], ...tendonRows(R),
      R.onlyBars ? null : ['Tipo di verifica', kindText(R)], R.onlyBars ? null : ['Elemento', `${{ trave: 'trave', pilastro: 'pilastro', generica: 'sola sezione' }[m.type]}${m.type !== 'generica' && m.len > 0 ? `, lunghezza ${fmt(m.len / 1000, 2)} m` : ''}${LOCK.seismic ? '' : `, ${{ statico: 'non sismico', ND: 'non dissipativo', B: 'classe di duttilità B', A: 'classe di duttilità A' }[m.cd]}`}`], R.onlyBars ? null : ['Condizioni ambientali', ENV[s.opts.env] + (s.opts.details && s.member.type !== 'generica' ? `; vita nominale ${s.opts.life} anni, tolleranza di posa ${fmt(s.opts.coverTol, 0)} mm${s.opts.plate ? ', elemento a piastra' : ''}` : '')]])),
  R.onlyBars ? null : h('div', { class: 'r2 mats' }, h('div', null, h('h3', null, `Calcestruzzo ${s.concrete.existing ? 'esistente' : c.name}`), kv([s.concrete.existing ? ['Resistenza media', `f_{cm} = ${fS(s.concrete.fcm, 1)} ${UNIT.s}, FC = ${fmt(s.concrete.FC, 2)}`] : ['Resistenza caratteristica', `f_{ck} = ${fS(c.fck, 1)} ${UNIT.s}`],
    ['Resistenza di calcolo', s.concrete.fcd ? `f_{cd} = ${fS(c.fcd, 2)} ${UNIT.s} (imposta)` : s.concrete.existing ? `f_{cd} = f_{cm}/(FC·γ_{c}) = ${fS(c.fcd, 2)} ${UNIT.s}` : `f_{cd} = α_{cc}·f_{ck}/γ_{c} = ${fmt(c.alphaCC, 2)}·${fS(c.fck, 0)}/${fmt(c.gammaC, 2)} = ${fS(c.fcd, 2)} ${UNIT.s}`], ['Trazione media', `f_{ctm} = ${fS(c.fctm, 2)} ${UNIT.s}`], ['Legame', `parabola-rettangolo, ε_{c2} = ${fmt(c.ec2 * 1e3, 2)}‰, ε_{cu} = ${fmt(c.ecu * 1e3, 2)}‰`]])),
  h('div', null, h('h3', null, `Acciaio ${a.name}`), kv([['Snervamento', `f_{yk} = ${fS(a.fyk, 0)} ${UNIT.s}${s.steel.existing ? `, FC = ${fmt(s.steel.FC, 2)}` : ''}`], ['Resistenza di calcolo', `f_{yd} = ${s.steel.fyd ? `${fS(a.fyd, 1)} ${UNIT.s} (imposta)` : `f_{yk}/${s.steel.existing ? '(FC·γ_{s})' : 'γ_{s}'} = ${fS(a.fyd, 1)} ${UNIT.s}`}`], ['Modulo elastico', `E_{s} = ${fS(a.Es, 0)} ${UNIT.s}`], ['Legame', `${a.law === 'bil' ? 'bilineare con incrudimento' : 'elastico-perfettamente plastico'}, ε_{ud} = ${fmt(a.eud * 100, 2)}%`]]))));
}

/** Staffe a tratti in una riga: «estremi φ8/15 per 1,00 m, centro φ8/20 per 4,00 m». */
const runsText = (R) => R.runs.map((r) => `${r.name.toLowerCase()} ${tiesText(r)}${r.phi > 0 && innerText(r.reb) ? ` con ${innerText(r.reb)}` : ''}${r.len > 0 ? ` per ${fmt(r.len / 1000, 2)} m` : ''}`).join(', ');
/** Cavi: numero, area, tensione iniziale e acciaio. */
function tendonRows(R) {
  const T = R.tendons, t = R.mat.tendonSteel; if (!T.length) return [];
  const sp = [...new Set(T.map((q) => Math.round(q.sp)))].sort((a, b) => a - b);
  return [['Cavi', `${T.length}, area totale ${fmt(T.reduce((v, q) => v + q.A, 0), 0)} mm^{2}, tensione iniziale ${sp.length > 1 ? `da ${fS(sp[0], 0)} a ${fS(sp[sp.length - 1], 0)}` : fS(sp[0], 0)} ${UNIT.s}`], ['Acciaio dei cavi', `f_{p(0,1)k} = ${fS(t.fyk, 0)} ${UNIT.s}, f_{p,yd} = ${fS(t.fyd, 0)} ${UNIT.s}`]];
}

const inKg = (v) => fmt(v, v && Math.abs(v) < 100 ? 2 : 0);
/** all = risultati delle parti incluse: ogni combinazione prende l'esito dalla sua; quelle ultime dalla parte Elementi, se c'e', che comprende il taglio. */
function loadsPart(s, all) {
  if (all.every((q) => !q.onlyBars && !q.loads.some((l) => partOf(l.load) === loadsOf(q.part)))) return null;
  const fams = all.map((q) => loadsOf(q.part)), from = (l) => all.find((q) => q.part === 'ele' && partOf(l) === 'slu') || all.find((q) => q.part === partOf(l)) || all[0], R = { ...all[0], loads: all[0].loads.map((L, i) => from(L.load).loads[i]).filter((L) => all[0].onlyBars || fams.includes(partOf(L.load))) }, runs = all.some((q) => q.part === 'ele') && hasRuns(s) ? runChoices(s) : null, atText = (l) => (partOf(l) === 'sle' ? '–' : (runs.find(([k]) => k === (l.at || '')) || runs.find(([k]) => k === 'e' && l.at) || runs[0])[1].toLowerCase());
  const any = (k) => R.loads.some((L) => L.load[k]), M1 = R.kind && R.kind.id !== 'deviata' && R.kind.axis === 'y' ? 'My' : 'Mx', cols = [['N', `N [${UNIT.f}]`], ['Mx', `M_{x} [${UNIT.m}]`], ['My', `M_{y} [${UNIT.m}]`], ['Vy', `V_{y} [${UNIT.f}]`], ['Vx', `V_{x} [${UNIT.f}]`], ['T', `T [${UNIT.m}]`]].filter(([k]) => k === 'N' || k === M1 || any(k)), MAX = 400;
  return h('section', null, h('h2', null, 'Sollecitazioni'), R.onlyBars ? null : h('p', null, rich(kindText(R) + '.')), h('p', null, 'N positivo di compressione; M', h('sub', null, 'x'), ' positivo se comprime il lembo superiore, M', h('sub', null, 'y'), ` il lembo destro.${R.onlyBars ? '' : ' Il coefficiente è il rapporto fra domanda e capacità.'}${UNIT.id === 'kg' ? ' Forze in chilogrammi forza: 1 kN = 101,97 kg, 1 MPa = 10,197 kg/cm².' : ''}`),
    h('table', { class: 'rt' }, h('thead', null, h('tr', null, h('th', { class: 'tx' }, 'Combinazione'), h('th', { class: 'tx' }, 'Tipo'), runs ? h('th', { class: 'tx' }, 'Tratto') : null, cols.map(([, t]) => h('th', null, rich(t))), R.onlyBars ? null : [h('th', null, 'Coefficiente'), h('th', { class: 'tx' }, 'Esito')])), h('tbody', null, R.loads.slice(0, MAX).map((L) => h('tr', null, h('td', { class: 'tx' }, loadName(L.load, L.index)), h('td', { class: 'tx' }, LOAD_TYPES[L.load.type].label), runs ? h('td', { class: 'tx' }, atText(L.load)) : null, cols.map(([k]) => h('td', null, ['Vy', 'Vx', 'T'].includes(k) && ['RARA', 'FREQ', 'QP'].includes(L.load.type) && !L.load[k] ? '–' : UNIT.dF ? inKg(L.load[k] / UNIT.kF) : (plain(L.load[k], 2) || '0').replace('-', '−'))), R.onlyBars ? null : [h('td', null, L.items.length ? fmt(L.ratio, 2) : '–'), h('td', { class: cx('tx', L.items.length && !L.ok && 'no') }, L.items.length ? (L.ok ? 'verificata' : 'non verificata') : '–')])))),
    R.loads.length > MAX ? h('p', null, `Sono riportate le prime ${MAX} combinazioni su ${R.loads.length}.`) : null);
}

/** skip = gruppi da non ripetere, perche' gia' in un'altra parte della relazione. */
function checksPart(s, R, skip = []) {
  return h('section', null, h('h2', null, R.part === 'sle' ? 'Verifiche di esercizio' : R.part === 'ele' ? 'Verifiche dell’elemento' : 'Verifiche allo stato limite ultimo'), h('p', null, 'Per ogni verifica è riportata la combinazione più gravosa.'), R.warnings.length ? h('div', { key: 'warn' }, h('h3', null, 'Avvertenze'), h('ul', null, R.warnings.map((w) => h('li', null, rich(w))))) : null, R.groups.filter((g) => g.id !== 'detail' && !skip.includes(g.id) && (!onlySag(R) || g.id === 'defl')).map((g) => h('div', { key: g.id }, h('h3', null, g.title), g.items.map((q) => h('div', { class: 'chk', key: q.id },
    h('div', { class: 'ch' }, h('b', null, rich(q.label)), h('span', { class: 'rf' }, [q.ref ? refText(q.ref) : '', q.load != null ? loadName(R.loads[q.load].load, q.load) : ''].filter(Boolean).join(', ')), h('span', { class: cx('es', !q.ok && !q.advisory && 'no') }, rich(valueText(q)), ` → ${fmt(q.ratio, 2)} ${q.ok ? 'verificata' : q.advisory ? '(indicativa)' : 'NON VERIFICATA'}`)), explain(q, s, R).map((t) => h('p', null, rich(t))))))));
}

/** Parte Elementi: disegno in tre dimensioni, prospetto con i tagli e una riga per tratto. */
function elementPart(s, R, charts) {
  const E = R.element; if (!E) return null;
  const dirs = shearDirs(R), what = E.column ? 'Pilastro' : s.member.type === 'trave' ? 'Trave' : 'Elemento', k = E.column ? 1 : 0, noV = noShear(R), cell = (r, d, f) => { const u = r.use[d]; return u ? f(u.h, r.bare[d]) : '–'; };
  return h('section', null, h('h2', null, `${what}: taglio e staffe lungo ${fmt(E.L / 1000, 2)} m`), h('p', null, rich('Passo 1: il taglio si confronta con la resistenza del solo calcestruzzo, V_{Rd,cls} [4.1.23]. Passo 2: dove non basta servono le staffe, e il taglio si confronta con la resistenza del traliccio, V_{Rd} [4.1.29].')),
    charts ? [h('div', { class: 'fig' }, drawing('elem', 690, k ? 420 : 300, { s, R, L: null, view: VIEW[E.column ? 'pilastro' : 'trave'], show: { dims: true, conc: true, sag: false } }), h('p', { class: 'cap' }, 'Staffe e barre nella loro posizione; il calcestruzzo è trasparente.')),
      dirs.map((d) => h('div', { class: 'fig', key: d }, drawing('side', 690, k ? 420 : 330, { s, R, L: null, dir: d }), h('p', { class: 'cap' }, rich(`Prospetto e taglio V_{${d}} in ogni tratto: sollecitazione massima V_{Ed} e resistenza V_{Rd}. La linea tratteggiata è la resistenza del solo calcestruzzo.`))))] : null,
    h('table', { class: 'rt' }, h('thead', null, h('tr', null, h('th', { class: 'tx' }, 'Tratto'), h('th', null, 'Lunghezza [m]'), h('th', { class: 'tx' }, 'Staffe'), h('th', null, 'Numero'), dirs.map((d) => [h('th', null, rich(`V_{Ed,${d}} [${UNIT.f}]`)), h('th', null, rich(`V_{Rd,cls} [${UNIT.f}]`)), h('th', { class: 'tx' }, 'Staffe per il taglio'), h('th', null, rich(`V_{Rd,${d}} [${UNIT.f}]`))]), h('th', null, 'Coefficiente'), h('th', { class: 'tx' }, 'Esito'))), h('tbody', null, E.runs.map((r) => { const n = E.spans.filter((g) => g.key === r.key).length; return h('tr', { key: r.key }, h('td', { class: 'tx' }, r.name), h('td', null, `${n > 1 ? `${n} × ` : ''}${fmt((r.len || 0) / 1000, 2)}`), h('td', { class: 'tx' }, tiesText(r)), h('td', null, String(r.n)), dirs.map((d) => [h('td', null, cell(r, d, (q) => fF(Math.abs(q.V) / 1e3, 1))), h('td', null, cell(r, d, (q, b) => fF(b.VRd / 1e3, 1))), h('td', { class: cx('tx', r.missing && r.bare[d].ratio > 1 + 1e-6 && 'no') }, cell(r, d, (q, b) => (q.V === 0 ? '–' : b.ratio > 1 + 1e-6 ? 'servono' : 'non servono'))), h('td', null, r.on ? cell(r, d, (q) => fF(q.VRd / 1e3, 1)) : '–')]), h('td', null, r.act.length ? fmt(r.ratio, 2) : '–'), h('td', { class: cx('tx', r.act.length && !r.ok && 'no') }, r.act.length ? (r.ok ? 'verificato' : 'non verificato') : '–')); }))),
    noV ? h('p', { class: 'lm' }, 'Nelle combinazioni non c’è nessun taglio: le staffe non sono verificate.') : null,
    h('ul', null, E.runs.map((r) => { const p = pitchText(r); return p.text ? h('li', { key: r.key }, `${r.name}. ${p.text}`) : null; })), kv(quantityRows(R)), h('p', null, 'Quantità senza sovrapposizioni e ancoraggi. Nei disegni le staffe sono distribuite in modo uniforme in ogni tratto, a un passo non più largo di quello scritto; la verifica usa il passo scritto.'));
}

/** Freccia della trave: carichi, deformata, momenti e valori lungo la trave. */
function deflectionPart(s, R, charts) {
  const D = R.defl; if (!D || !canDeflect(s)) return null;
  if (!D.end) return h('section', null, h('h2', null, 'Freccia della trave'), h('p', { class: 'lm' }, D.todo ? `La freccia non è verificata: ${D.todo === 'len' ? 'manca la lunghezza della trave' : 'mancano i carichi'}.` : 'La freccia non si può calcolare: la sezione si fessura in un punto senza barre tese.'));
  const p = D.p;
  return h('section', null, h('h2', null, 'Freccia della trave'), h('p', { style: 'break-inside:avoid;break-after:avoid' }, rich(`${endsName(D.ends)}, luce L = ${fmt(D.L / 1000, 2)} m, carico uniforme. Dal carico si ricavano i momenti, da questi la curvatura di ogni punto tenendo conto di fessure, viscosità e ritiro, e dalla curvatura la deformata (Circolare 7/2019, C4.1.2.2.2).`)),
    charts ? h('div', { class: 'fig' }, drawing('defl', 690, 430, { s, R, L: null }), h('p', { class: 'cap' }, `Deformata: linea piena a lungo termine, tratteggiata appena applicato il carico${D.first ? ', a punti prima dei tramezzi' : ''}. I tratti segnati in rosso sono fessurati dalla combinazione rara.`)) : null,
    kv([['Carichi', `${[p.self ? `peso proprio g_{0} = ${fF(p.self, 2)}` : '', `permanenti g_{1} = ${fF(p.g1, 2)} e g_{2} = ${fF(p.g2, 2)}`, `variabili q = ${fF(p.q, 2)}`].filter(Boolean).join('; ')} ${UNIT.f}/m; ψ_{2} = ${fmt(p.psi, 2)}`], ['Combinazione rara', perMetre(p.rare)], ...deflectionFacts(R)]),
    h('table', { class: 'rt' }, h('thead', null, h('tr', null, ['x [m]', `M [${UNIT.m}]`, 'Fessurata', 'ζ', 'χ [10^{−3} 1/m]', 'Freccia subito [mm]', 'A lungo termine [mm]'].map((t) => h('th', null, rich(t))))), h('tbody', null, deflectionRows(D, 10).map((q, i) => h('tr', { key: i }, [fmt(q.x / 1000, 2), sM(q.M / 1e6), q.cracked ? 'sì' : 'no', fmt(q.zeta, 3), fmt(q.k * 1e6, 3), fmt(q.now, 2), fmt(q.v, 2)].map((t) => h('td', null, t)))))));
}

function detailPart(s, R) {
  const g = R.groups.find((q) => q.id === 'detail'), rules = drawingRules(s, R), node = R.anchorage && R.anchorage.some((q) => q.nodeGood); if (!g) return null;
  return h('section', null, h('h2', null, 'Limiti normativi e dettagli costruttivi'), h('p', null, 'Regole su armature, copriferro, interferro e dimensioni. Non entrano nel calcolo della resistenza, fatto con la sezione così com’è.'), h('table', { class: 'rt' }, h('thead', null, h('tr', null, h('th', { class: 'tx' }, 'Regola'), h('th', { class: 'tx' }, 'Riferimento'), h('th', null, 'Valore e limite'), h('th', { class: 'tx' }, 'Esito'))), h('tbody', null, g.items.map((q) => h('tr', { key: q.id }, h('td', { class: 'tx' }, rich(q.label)), h('td', { class: 'tx' }, refText(q.ref)), h('td', { class: 'nw' }, rich(valueText(q))), h('td', { class: cx('tx nw', !q.ok && !q.advisory && 'lm') }, q.ok ? 'rispettato' : q.advisory ? 'indicativo' : 'NON rispettato'))))),
    rules.length ? [h('h3', null, 'Da rispettare nei disegni, non controllato dal programma'), h('ul', null, rules.map((t) => h('li', null, rich(t))))] : null,
    R.anchorage && R.anchorage.length ? [h('h3', null, 'Lunghezze di ancoraggio, barre ad aderenza migliorata (par. 4.1.2.3.10)'), h('table', { class: 'rt nar' }, h('thead', null, h('tr', null, h('th', null, 'φ'), h('th', null, rich(`f_{bd} [${UNIT.s}]`)), h('th', null, 'Buona aderenza [cm]'), h('th', null, 'Altra posizione [cm]'), node ? [h('th', null, 'Nel nodo, buona [cm]'), h('th', null, 'Nel nodo, altra [cm]')] : null)), h('tbody', null, R.anchorage.map((q) => h('tr', null, h('td', null, String(q.d)), h('td', null, fS(q.fbd, 2)), h('td', null, cm(q.good, 0)), h('td', null, cm(q.poor, 0)), node ? [h('td', null, cm(q.nodeGood, 0)), h('td', null, cm(q.nodePoor, 0))] : null)))),
      node ? h('p', null, rich('Nel nodo: tensione 1,25·f_{yk}, lunghezza dal filo del pilastro compresi i primi 6 diametri (par. 7.4.6.2.1).')) : null, R.anchorPull ? h('p', null, 'Lunghezze aumentate del 50%: il pilastro è teso in una combinazione sismica (par. 7.4.6.2.2).') : null] : null);
}

function chartsPart(s, R) {
  const L = govern(R), uls = R.loads.find((l) => l.flex), k = R.kind, biax = k.id === 'deviata' && R.loads.some((l) => l.flex && Math.abs(l.load.My) > 0);
  if (!R.sec) return null;
  const q = momentsOf(R, L ? L.index : 0), ax = k.id === 'deviata' ? 'x' : k.axis;
  return h('section', null, h('h2', null, k.check),
    L ? h('div', { class: 'fig' }, drawing('section', 690, 330, { s, R, L, show: { dims: true, labels: true, axes: false, stress: true, diagrams: true } }), h('p', { class: 'cap' }, `Stato della sezione per la combinazione ${loadName(L.load, L.index)}.`)) : null,
    q && k.id !== 'deviata' ? h('p', null, rich(`${k.id === 'retta' ? 'Con N = 0' : `Con N = ${tF(q.N, 4)}`}: M_{Rd,${ax}} = ${[q.free ? q.free.p : q[ax + 'p'], q.free ? q.free.n : q[ax + 'n']].map((v) => (v ? sM(v.M, 4) : '–')).join(' / ')} ${UNIT.m} (positivo / negativo).${q.free ? ' Sezione non simmetrica: l’asse neutro è libero di inclinarsi.' : ''}`)) : q ? h('p', null, rich(`Con N = ${tF(q.N, 4)}: M_{Rd,x} = ${q.xp ? sM(q.xp.M, 4) : '–'} / ${q.xn ? sM(q.xn.M, 4) : '–'} ${UNIT.m}, M_{Rd,y} = ${q.yp ? sM(q.yp.M, 4) : '–'} / ${q.yn ? sM(q.yn.M, 4) : '–'} ${UNIT.m} (positivo / negativo).`)) : null,
    h('div', { class: 'fig' }, drawing('nm', 690, 330, { s, R, L: L || uls || R.loads[0], axis: ax }), h('p', { class: 'cap' }, rich(`Dominio di resistenza N–M_{${ax}}.${k.id === 'retta' ? ' Nella flessione retta conta solo la linea N = 0.' : ''}${biax ? ' I cerchi vuoti sono combinazioni con entrambi i momenti: la loro verifica è quella deviata.' : ''}`))), biax ? [h('div', { class: 'fig' }, drawing('nm', 690, 330, { s, R, L: L || uls, axis: 'y' }), h('p', { class: 'cap' }, rich('Dominio di resistenza N–M_{y}.'))), h('div', { class: 'fig' }, drawing('mm', 460, 380, { s, R, L: L || uls }), h('p', { class: 'cap' }, rich('Dominio M_{x}–M_{y} allo sforzo normale della combinazione più gravosa.')))] : null);
}
const govern = (R) => R.loads.filter((l) => l.flex && l.flex.state).reduce((b, l) => (!b || l.flex.ratio > b.flex.ratio ? l : b), null);

function curvPart(s, R) {
  const L = govern(R); if (!R.sec || !L) return null;
  const d = dataMK(R.section, R, 'd', L.index); if (!d || d.reason) return null;
  return h('section', null, h('h2', null, 'Momento–curvatura'), h('div', { class: 'fig' }, drawing('mk', 690, 340, { s, R, L, data: d, axis: 'd' }), h('p', { class: 'cap' }, `Combinazione ${loadName(L.load, L.index)}, nella direzione del suo momento.`)),
    kv(mkRows(d)), h('p', null, rich(['N costante, materiali di progetto, calcestruzzo non confinato. Curvatura convenzionale di prima plasticizzazione secondo il par. 4.1.2.3.4.2 delle NTC. Il diagramma non cambia l’esito.', ...mkNotes(s, d)].join(' '))));
}

/** Parte SLE: tensioni della combinazione piu' gravosa, passi della fessurazione, curvatura. */
function servicePart(s, R, charts) {
  const list = R.loads.filter((l) => l.items.length), MAX = 60, some = list.slice(0, MAX), of = (t) => list.filter((l) => l.load.type === t).reduce((b, l) => (!b || l.ratio > b.ratio ? l : b), null);
  const worst = list.reduce((b, l) => (!b || l.ratio > b.ratio ? l : b), null), qp = of('QP') || worst, last = qp && qp.curv && qp.curv.every((q) => q.ok) ? qp : list.find((l) => curvRows(l)), num = (k, M, N) => (N < 0 ? `${fmt(k * 100, 0)}%` : Number.isFinite(k) && M > 0 ? sM(k * M) : '–');
  const curv = some.filter((l) => curvRows(l));
  return h('section', null, h('h2', null, 'Stati limite di esercizio'),
    charts && worst && worst.el && worst.el.ok ? h('div', { class: 'fig' }, drawing('section', 690, 330, { s, R, L: worst, show: { dims: true, labels: true, axes: false, stress: true, diagrams: true } }), h('p', { class: 'cap' }, `Tensioni di esercizio per la combinazione ${loadName(worst.load, worst.index)}, metodo n con n = ${fmt(worst.el.n, worst.el.n % 1 ? 2 : 0)}.`)) : null,
    R.cracks ? [h('h3', null, 'Fessurazione'), h('p', null, rich(`Decompressione e formazione delle fessure con la sezione ${s.opts.crackNtc ? `omogeneizzata non fessurata, n = E_{s}/E_{cm} = ${fmt(s.opts.EsE / R.mat.concrete.Ecm, 2)}` : 'non fessurata di solo calcestruzzo (metodo semplificato, scelto da chi ha fatto il calcolo)'}. Le fessure si formano quando la trazione supera f_{ctm}/1,2 = ${fS(R.mat.concrete.fctm / 1.2, 2)} ${UNIT.s} [4.1.13].${some.some((l) => l.load.N < 0) ? ' Con N di trazione è indicata la quota del carico.' : ''}`)),
      h('table', { class: 'rt' }, h('thead', null, h('tr', null, h('th', { class: 'tx' }, 'Combinazione'), h('th', null, rich(`M_{dec} [${UNIT.m}]`)), h('th', null, rich(`M_{fess} [${UNIT.m}]`)), h('th', null, `M [${UNIT.m}]`), h('th', { class: 'tx' }, 'Sezione'), h('th', null, rich(`σ_{s} [${UNIT.s}]`)), h('th', null, rich('Δ_{sm} [cm]')), h('th', null, rich('w_{k} [mm]')))), h('tbody', null, some.map((l) => { const q = l.state, M = Math.hypot(l.load.Mx, l.load.My), w = l.crack; return h('tr', { key: l.index }, h('td', { class: 'tx' }, loadName(l.load, l.index)), h('td', null, num(q.k[0], M, l.load.N)), h('td', null, num(q.k[1], M, l.load.N)), h('td', null, sM(M)), h('td', { class: 'tx' }, q.w === null ? 'integra' : q.w === l.index ? 'fessurata' : `fessurata da ${loadName(R.loads[q.w].load, q.w)}`), h('td', null, w && w.cracked ? fS(w.sigS, 0) : l.el && l.el.ok && l.el.sigS > 0 ? fS(l.el.sigS, 0) : '–'), h('td', null, w && w.cracked ? fmt(w.sm / 10, 1) : '–'), h('td', null, w ? fmt(w.wk, 3) : '–')); })))] : null,
    curv.length ? [h('h3', null, 'Curvatura della sezione'), h('p', null, rich(`Circolare 7/2019, C4.1.2.2.2: χ_{m} = ζ·χ_{2} + (1 − ζ)·χ_{1}, con ζ = 1 − c·β^{2} e β = M_{f}/M; M_{f} con σ_{ct} = f_{ctm} = ${fS(R.mat.concrete.fctm, 2)} ${UNIT.s}. Breve termine: c = 1, senza viscosità. Lungo termine: c = 0,5, φ = ${fmt(R.long.phi, 2)} (${phiSource(R.long, s.opts)}), ritiro ε_{cs} = ${fmt(R.long.esh * 1e3, 2)}‰. Curvature in 10^{−3} 1/m.`)),
      h('table', { class: 'rt' }, h('thead', null, h('tr', null, h('th', { class: 'tx' }, 'Combinazione'), h('th', { class: 'tx' }, 'Termine'), h('th', null, rich(`M_{f} [${UNIT.m}]`)), ...['χ_{1}', 'χ_{2}', 'ζ', 'χ_{m}', `M/χ_{m} [${UNIT.m}^{2}]`].map((x) => h('th', null, rich(x))))), h('tbody', null, curv.flatMap((l) => { const { rows } = curvRows(l), row = (k) => rows.find((r) => r[0].startsWith(k)), M = Math.hypot(l.load.Mx, l.load.My); return [1, 2].map((i) => h('tr', { key: `${l.index}-${i}` }, h('td', { class: 'tx' }, i === 1 ? loadName(l.load, l.index) : ''), h('td', { class: 'tx' }, i === 1 ? 'breve' : 'lungo'), h('td', null, i === 1 ? num(l.state.k[2], M, l.load.N) : ''), ...['χ_{1}', 'χ_{2}', 'ζ', 'χ_{m}', 'M/χ'].map((k) => h('td', null, (row(k) || [])[i] || '–')))); }))),
      charts && last ? h('div', { class: 'fig' }, drawing('curv', 690, 330, { s, R, L: last, time: 'lungo' }), h('p', { class: 'cap' }, rich(`Momento–curvatura in esercizio a lungo termine, combinazione ${loadName(last.load, last.index)}: sezione integra (1), fessurata (2) e valore intermedio.`))) : null] : null,
    list.length > MAX ? h('p', null, `Nelle tabelle sono riportate le prime ${MAX} combinazioni di esercizio su ${list.length}.`) : null);
}

/** Nome e versione, come chiedono le NTC (10.2.1) per i programmi usati. */
const version = () => { const m = document.querySelector('meta[name="generator"]'); return m ? m.content : 'MConcrete'; };

function methodPart(s, all) {
  const R = all[0], E = all.find((q) => q.part === 'sle'), U = all.some((q) => q.part !== 'sle'), o = s.opts, X = all.find((q) => q.part === 'ele'), sh = !!X && !noShear(X);
  return h('section', null, h('h2', null, 'Metodo di calcolo'), h('ul', null,
    R.onlyBars ? ['Le barre sono considerate da sole, senza calcestruzzo: gli sforzi si ripartiscono in campo elastico, con le sezioni che restano piane.'].map((t) => h('li', null, t)) : [`Norme tecniche per le costruzioni, D.M. 17 gennaio 2018, ${LOCK.seismic && LOCK.existing ? 'capitolo 4' : LOCK.existing ? 'capitoli 4 e 7' : 'capitoli 4, 7 e 8'}; EN 1992-1-1 dove richiamata nel testo.`,
      !U ? null : 'Stato limite ultimo: sezioni piane, perfetta aderenza, calcestruzzo non reagente a trazione. La resistenza a flessione, con o senza sforzo normale, si ottiene per integrazione esatta del legame parabola-rettangolo sui contorni e somma delle barre, cercando l’asse neutro che dà la direzione del momento assegnato.', `Tipo di verifica: ${kindText(R)}.`,
      !U ? null : o.path === 'e' ? 'Il coefficiente di flessione fa crescere insieme N e M (eccentricità costante).' : 'Il coefficiente di flessione confronta i momenti a sforzo normale costante.', E && E.stages ? (E.stages.length > 1 ? `Tensioni di esercizio: sezione parzializzata, metodo n, con due calcoli (Circolare 7/2019, C4.1.2.2.5). A breve termine n = ${fmt(E.stages[0].n, 2)}; a lungo termine n = ${fmt(E.stages[1].n, 2)}, con φ(∞, t_{0}) = ${fmt(E.stages[1].phi, 2)} (${phiSource(E.long, o)}). Per ogni verifica vale il più gravoso.`
        : `Tensioni di esercizio: sezione parzializzata, metodo n con n = ${plain(o.nHom, 1)} (Circolare 7/2019, C4.1.2.2.5); per le fessure k_{t} = ${plain(o.kt, 1)}.`) : null,
      E && E.cracks ? (o.crackNtc ? 'Fessure: decompressione e formazione con la sezione omogeneizzata non fessurata;' : 'Fessure, metodo semplificato: decompressione e formazione con il solo calcestruzzo, invece della sezione omogeneizzata del par. 4.1.2.2.4.5 delle NTC; α_{e} = n, invece di E_{s}/E_{cm} come nella Circolare;') + ' ampiezza w_{k} = 1,7·ε_{sm}·Δ_{sm} con la sezione fessurata (Circolare 7/2019, C4.1.2.2.4.5). Una sezione fessurata da una combinazione di esercizio resta fessurata nelle altre con il momento dello stesso verso.' : null,
      E && E.cracks ? `Curvatura: viscosità con il modulo efficace E_{cm}/(1 + φ), ritiro come deformazione impressa trattenuta dalle barre, contributo del calcestruzzo teso fra le fessure con ζ (Circolare 7/2019, C4.1.2.2.2). E_{s} = ${fS(o.EsE, 0)} ${UNIT.s}. I limiti della Circolare riguardano la freccia dell’elemento, non la curvatura.` : null,
      o.net ? 'Dal calcestruzzo compresso è tolta l’area occupata dalle barre (area netta).' : 'Il calcestruzzo è considerato per la sua area lorda, senza togliere quella delle barre.', sh ? `Taglio in due passi: prima la resistenza del solo calcestruzzo (par. 4.1.2.3.5.1); dove non basta servono le staffe, verificate con il traliccio a inclinazione variabile, cot θ fra ${plain(o.cotMin, 1)} e ${plain(o.cotMax, 1)} (par. 4.1.2.3.5.2). Ogni tratto è verificato con le sue staffe e con il taglio più gravoso fra le combinazioni che lo riguardano; una combinazione senza tratto indicato vale per tutti.` : null, E && E.defl && E.defl.end ? 'Freccia: integrazione delle curvature con carico uniforme e N = 0, stesse barre su tutta la lunghezza. Fra sezione integra e fessurata si usa il valore intermedio con ζ (Circolare 7/2019, [C4.1.2] e [C4.1.3]); i tratti fessurati sono quelli della combinazione rara. Agli incastri il momento è quello che lascia nulla la rotazione con le rigidezze fessurate.' : null, X && o.shift ? 'Il momento è traslato per effetto del taglio [4.1.30]; nei tratti senza staffe con fessure a 45° (par. 4.1.2.3.5.1).' : null].filter(Boolean).map((t) => h('li', null, rich(t)))),
  h('p', { class: 'by' }, `Calcolo eseguito con ${version()}, programma indipendente basato sulle NTC 2018 e sulla Circolare 7/2019. Licenza GNU GPL 3.0 o successiva.`));
}

export function Report() {
  if (!S.report) return null;
  const o = opts(), p = S.p, list = o.all ? p.sections : [p.sections[p.active]], info = p.info, put = (k) => (e) => update((_, q) => { q.info[k] = e.target.value; }, 'info' + k);
  const day = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }), want = WHICH.map(([k]) => k).filter((k) => o[k]), ready = list.map((s) => { const w = want.filter((k) => usesPart(s, k)); return [s, w.map((k) => ensure(s, k)).filter((R) => !notReady(R)), w.filter((k) => notReady(ensure(s, k)))]; }).filter(([, all]) => all.length), miss = list.length - ready.length;
  return h('div', { class: 'rep', key: 'rep', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Relazione delle verifiche' },
    h('div', { class: 'rep-bar' }, h('h2', null, 'Relazione delle verifiche'), h('span', { class: 'sp' }), btn('Stampa o salva in PDF', () => printReport(), { icon: 'print', primary: true }), btn('Chiudi', closeReport, { icon: 'close' })),
    h('div', { class: 'rep-m' }, h('aside', { class: 'rep-o' }, h('label', null, h('span', null, 'Opera'), h('input', { type: 'text', value: info.title, oninput: put('title') })), h('label', null, h('span', null, 'Committente'), h('input', { type: 'text', value: info.client, oninput: put('client') })), h('label', null, h('span', null, 'Progettista'), h('input', { type: 'text', value: info.author, oninput: put('author') })), h('label', null, h('span', null, 'Note'), h('textarea', { rows: 3, value: info.notes, oninput: put('notes') })),
      h('h3', null, 'Parti'), WHICH.map(([k, t]) => check(t, o[k], (v) => setPrefs((q) => { q.report = { ...o, [k]: v }; }), { key: 'w' + k })), h('h3', null, 'Contenuto'), PARTS.map(([k, t]) => check(t, o[k], (v) => setPrefs((q) => { q.report = { ...o, [k]: v }; }), { key: k })), p.sections.length > 1 ? [h('hr', null), check(`Tutte le ${p.sections.length} sezioni`, o.all, (v) => setPrefs((q) => { q.report = { ...o, all: v }; }), { key: 'all' })] : null, miss ? h('p', { class: 'hint' }, icon('warn', 13), want.length ? ' Le sezioni non complete restano fuori.' : ' Scegli almeno una parte.') : null, h('p', { class: 'hint' }, 'Nella finestra di stampa scegli «Salva come PDF» per avere il file.')),
    h('div', { class: 'paper' }, h('header', { class: 'cover' }, h('h1', null, info.title || 'Verifica di sezioni in cemento armato'), h('p', null, [info.client && `Committente: ${info.client}`, info.author && `Progettista: ${info.author}`, day].filter(Boolean).join(' · ')), info.notes ? h('p', { class: 'nt' }, info.notes) : null, h('p', { class: 'avv' }, NOTICE_SHORT)),
      ready.map(([s0, all, late], i) => {
        const U = all.find((R) => R.part === 'slu'), E = all.find((R) => R.part === 'sle'), X = all.find((R) => R.part === 'ele'), D = U || X, R = all[0], s = scoped(s0, X ? 'ele' : 'slu'), unmet = D ? D.unmet : [], nameOf = (k) => APP.find(([q]) => q === k)[1];
        return h('article', { class: i ? 'brk' : '', key: s.id }, h('h1', { class: 'tit' }, s.name, R.onlyBars ? null : h('span', { class: 'vds' }, all.map((q) => h('span', { key: q.part, class: cx('vd', !q.ok && 'no') }, `${{ slu: 'SLU', sle: 'SLE', ele: 'Elemento' }[q.part]} ${noLoads(q) ? 'senza sollecitazioni' : noShear(q) && q.ok ? 'senza taglio' : onlySag(q) ? `sola freccia ${q.ok ? 'verificata' : 'non verificata'}, coefficiente ${fmt(q.ratio, 2)}` : q.ok ? `${q.part === 'ele' ? 'verificato' : 'verificata'}, coefficiente ${fmt(q.ratio, 2)}` : q.part === 'ele' ? 'non verificato' : 'non verificata'}`)))), s.notes ? h('p', { class: 'nt' }, s.notes) : null, all.filter((q) => !(q === X && U)).map((q) => (blankText(q) ? h('p', { class: 'nt', key: 'blank' + q.part }, `${q.part.toUpperCase()}. ${blankText(q)}`) : null)),
          R.onlyBars ? null : all.map((q) => (notChecked(q) ? h('p', { class: 'nt', key: 'soon' + q.part }, `${nameOf(q.part)}. ${notChecked(q)}`) : null)), late.length ? h('p', { class: 'nt', key: 'late' }, `Non compresa perché mancano dati o sollecitazioni: ${late.map(nameOf).join(', ')}.`) : null,
          unmet.length ? h('p', { class: 'lm', key: 'lim' }, unmetText(unmet.length), ': ', unmet.map((q, j) => [j ? '; ' : '', rich(q.label), ' ', rich(valueText(q)), ` (${refText(q.ref)})`]), '. L’esito riguarda la resistenza, calcolata con la sezione così com’è.') : null,
          o.data ? dataPart(s, X || R) : null, o.loads ? loadsPart(s, all) : null, U && o.charts && !U.onlyBars ? chartsPart(s, U) : null, R.onlyBars ? barsPart(R) : null, U && o.checks && U.groups.length ? checksPart(s, U) : null, U && o.curv ? curvPart(s, U) : null,
          X && !X.onlyBars ? elementPart(s, X, o.charts) : null, X && o.checks && X.groups.length ? checksPart(s, X, U ? ['flex'] : []) : null, D && o.detail && !D.onlyBars ? detailPart(s, X || D) : null,
          E && !E.onlyBars ? [onlySag(E) ? null : servicePart(s, E, o.charts), deflectionPart(s, E, o.charts)] : null, E && o.checks && E.groups.length ? checksPart(s, E) : null, o.method ? methodPart(s, all) : null);
      }),
      h('section', { class: 'avv-f', key: 'avv' }, h('h2', null, 'Avvertenza'), NOTICE.map(([t, x]) => h('p', null, h('b', null, t + '. '), x))))));
}
function barsPart(R) {
  return h('section', null, h('h2', null, 'Sforzi nelle barre'), R.loads.map((L, i) => h('div', null, h('h3', null, loadName(L.load, i)), L.el && L.el.ok ? h('table', { class: 'rt nar' }, h('thead', null, h('tr', null, h('th', null, 'Barra'), h('th', null, 'x [cm]'), h('th', null, 'y [cm]'), h('th', null, `σ [${UNIT.s}]`), h('th', null, `Forza [${UNIT.f}]`))), h('tbody', null, R.bars.map((b, j) => h('tr', null, h('td', null, String(j + 1)), h('td', null, cm(b.x)), h('td', null, cm(b.y)), h('td', null, fS(-L.el.barStress[j], 2)), h('td', null, fF((-L.el.barStress[j] * b.A) / 1e3, 1)))))) : h('p', null, 'Non in equilibrio.'))), h('p', null, 'Valori positivi di compressione.'));
}
export function printReport() {
  const t = document.title; document.title = `Relazione - ${S.p.info.title || S.p.sections[S.p.active].name}`;
  document.body.classList.add('printing'); try { window.print(); } finally { document.body.classList.remove('printing'); document.title = t; }
}
