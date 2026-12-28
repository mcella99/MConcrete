// Colonna dei risultati: esito, verifiche con formule, stato della sezione, momenti resistenti, quantita'.

import { h, rich } from './vdom.js';
import { S, section, result, update, setPrefs } from './store.js';
import { btn, icon, lenUnit, unitOf, toast, cx } from './controls.js';
import { selected, isElastic, elasticOf, ultimateOf, axisOf, tabNow } from './views.js';
import { showLoad, startLoads } from './loads.js';
import { goTo } from './panels.js';
import { leftItems } from './files.js';
import { usedLoads } from '../app/model.js';
import { isEmptySection } from '../app/project.js';
import { openDesign, openNotice } from './dialogs.js';
import { explain, neutralAngle, refText, valueText, unmetText, noLoads, noStateText, blankText } from '../app/explain.js';
import { failureText, redistribution } from '../app/analysis.js';
import { dataMK, loadName, momentsOf } from './charts.js';
import { NOT_CHECKED, partOf } from '../app/scope.js';
import { alongMoment } from '../engine/curvature.js';
import { fmt, sig } from '../app/format.js';
import { UNIT, fS, sF, sM, sS, tF, tM, tS } from '../app/units.js';

const bar = (v, st) => h('span', { class: 'rb ' + st }, h('i', { style: { width: (Math.min(1, v) * 100).toFixed(1) + '%' } }));
const ICON = { ok: 'check', soft: 'info', warn: 'warn', bad: 'close' };
const ratioText = (v) => (Number.isFinite(v) ? (v > 99 ? '> 99' : fmt(v, 2)) : '∞');
let openItem = null;

function Item(q, s, R) {
  const key = q.group + q.id, on = openItem === key, st = q.ok ? 'ok' : q.advisory ? 'soft' : q.group === 'detail' ? 'warn' : 'bad';
  return h('div', { class: cx('it', on && 'on'), key },
    h('button', { type: 'button', class: 'it-h', 'aria-expanded': String(on), onclick: () => { openItem = on ? null : key; setPrefs(() => {}); } },
      h('span', { class: 'st ' + st }, icon(ICON[st], 12)), h('span', { class: 'l' }, rich(q.label)), h('span', { class: 'v' }, rich(valueText(q)), R.part === 'sle' && q.load != null ? ` · ${loadName(R.loads[q.load].load, q.load)}` : null), h('b', { class: 'r' }, ratioText(q.ratio))),
    on ? h('div', { class: 'ex' }, explain(q, s, R).map((t) => h('p', null, rich(t))), h('p', { class: 'src' }, q.ref ? refText(q.ref) : '', q.load != null && R.loads.length > 1 ? h('button', { type: 'button', class: 'link', onclick: () => showLoad(q.load) }, loadName(R.loads[q.load].load, q.load)) : null)) : null);
}

/**
 * Limiti normativi non rispettati, a parte dall'esito: la sezione e' calcolata com'e' e questi non cambiano la
 * resistenza. Un clic su una riga apre la regola nell'elenco completo.
 */
function Limits(R) {
  const l = R.unmet || [], MAX = 4; if (!l.length) return null;
  const go = (q) => { if (q) openItem = q.group + q.id; setPrefs((p) => { p.groups.detail = true; }); setTimeout(() => { const e = document.querySelector('.gr[data-group="detail"]'); if (e) (e.querySelector('.it.on') || e).scrollIntoView({ block: 'nearest' }); }, 30); };
  return h('section', { class: 'limits', key: 'lim', 'aria-label': 'Limiti normativi' }, h('h3', null, icon('warn', 15), unmetText(l.length)),
    h('ul', null, l.slice(0, MAX).map((q) => h('li', { key: q.id }, h('button', { type: 'button', title: 'Mostra la regola', onclick: () => go(q) }, h('span', { class: 'l' }, rich(q.label)), h('b', null, rich(valueText(q))), h('small', null, refText(q.ref)))))),
    l.length > MAX ? h('button', { type: 'button', class: 'link', onclick: () => go(null) }, `Mostra tutti e ${l.length}`) : null, h('p', null, 'La resistenza è calcolata con la sezione così com’è.'));
}

function Groups(s, R, list = R.groups) {
  return h('div', { class: 'groups' }, list.map((g) => {
    const lim = g.id === 'detail', on = S.prefs.groups[g.id] ?? (['flex', 'shear', 'stress', 'crack'].includes(g.id) || (!g.ok && !lim)), soft = g.items.some((q) => q.advisory && !q.ok), st = g.ok ? 'ok' : lim ? 'warn' : 'bad';
    return h('section', { class: cx('gr', on && 'open'), 'data-group': g.id, key: g.id }, h('button', { type: 'button', class: 'gr-h', 'aria-expanded': String(on), onclick: () => setPrefs((p) => { p.groups[g.id] = !on; }) },
      h('span', { class: 'st ' + st }, icon(ICON[st], 13)), h('span', { class: 't' }, g.title), soft && g.ok ? h('span', { class: 'note', title: 'Ci sono indicazioni non vincolanti' }, icon('info', 12)) : null, bar(g.ratio, g.soft ? (g.ratio <= 1 ? 'ok' : 'soft') : st), h('b', null, ratioText(g.ratio)), icon(on ? 'down' : 'right', 12)),
    on ? h('div', { class: 'gr-b' }, g.items.map((q) => Item(q, s, R))) : null);
  }));
}

const dl = (rows) => h('table', { class: 'kv' }, h('tbody', null, rows.filter(Boolean).map(([a, b, c]) => h('tr', { class: c || '' }, h('th', null, rich(a)), h('td', null, rich(b))))));

/** Esercizio a breve e a lungo termine, una colonna per calcolo. */
function StageTable(s, R, L) {
  const k = unitOf(), un = lenUnit(), max = (v) => Math.max(...v), rows = [
    [`σ_{c} [${UNIT.s}]`, (e) => fS(-e.sigC, 2)], R.bars.length ? [`σ_{s} tesa [${UNIT.s}]`, (e) => (max(e.barStress) > 0 ? fS(max(e.barStress), 1) : '–')] : null, R.bars.length ? [`σ_{s} compressa [${UNIT.s}]`, (e) => (Math.min(...e.barStress) < 0 ? fS(-Math.min(...e.barStress), 1) : '–')] : null,
    R.tendons.length ? [`σ_{p} [${UNIT.s}]`, (e) => fS(e.sigP, 0)] : null, [`Asse neutro x [${un}]`, (e) => (Number.isFinite(e.x) ? fmt(e.x / k.k, k.k === 10 ? 2 : 1) : '–')], L.stages.some((g) => g.crack) ? ['Fessure w_{k} [mm]', (e, g) => (g.crack && g.crack.cracked ? fmt(g.crack.wk, 3) : '–')] : null];
  return h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, ''), L.stages.map((g) => h('th', null, `${g.id}, n = ${fmt(g.n, 1)}`)))), h('tbody', null, rows.filter(Boolean).map(([t, f]) => h('tr', null, h('th', null, rich(t)), L.stages.map((g) => h('td', null, g.el.ok ? f(g.el, g) : '–'))))));
}

/** Righe con lo stato della sezione per la combinazione scelta. */
export function stateRows(s, R, L, elastic, u = unitOf(), un = lenUnit()) {
  const ln = (v, d = u.k === 10 ? 2 : 1) => (Number.isFinite(v) ? `${fmt(v / u.k, d)} ${un}` : '–');
  if (elastic) {
    const e = elasticOf(R, L);
    if (!e || !e.ok) return [['Metodo n', e ? e.reason : '–']];
    const rows = [];
    if (!R.onlyBars) rows.push(['σ_{c}', `${fS(-e.sigC, 2)} ${UNIT.s} ${e.sigC <= 0 ? '(compr.)' : '(traz.)'}`, 'c']);
    if (s.opts.tension && e.sigCt > 0) rows.push(['σ_{ct}', `${fS(e.sigCt, 2)} ${UNIT.s} (traz.)`, 't']);
    if (R.onlyBars) { for (const [t, v] of [['σ massima', -Math.min(...e.barStress)], ['σ minima', -Math.max(...e.barStress)]]) rows.push([t, `${tS(Math.abs(v))} ${v >= 0 ? '(compr.)' : '(traz.)'}`, v >= 0 ? 'c' : 't']); return rows; }
    if (R.bars.length) { const mx = Math.max(...e.barStress), mn = Math.min(...e.barStress); if (mx > 0) rows.push(['σ_{s} massima', `${fS(mx, 1)} ${UNIT.s} ${mx >= 0 ? '(traz.)' : '(compr.)'}`, 't']); if (mn < 0) rows.push(["σ_{s} compressa", `${fS(-mn, 1)} ${UNIT.s}`, 'c']); }
    if (R.tendons.length) rows.push(['σ_{p}', `${fS(e.sigP, 0)} ${UNIT.s}`]);
    if (Number.isFinite(e.x)) rows.push(['Asse neutro x', ln(e.x)], e.d ? ['x/d', fmt(e.x / e.d, 3)] : null);
    if (L.crack) rows.push(['Fessure w_{k}', L.crack.cracked ? `${fmt(L.crack.wk, 3)} mm` : 'non fessurata']);
    return rows;
  }
  const U = ultimateOf(R, L), f = U && U.flex, st = f && f.state;
  if (!st) return [['Stato ultimo', f ? noStateText(f)[0] : '–']];
  const a = f.act, dN = a ? a.N / 1e3 - L.load.N : 0, dMx = a ? a.Mx / 1e6 - L.load.Mx : 0, dMy = a ? a.My / 1e6 - L.load.My : 0, moved = Math.abs(dMx) > 0.05 || Math.abs(dMy) > 0.05;
  const cause = moved ? (a.note === '2° ordine' ? 'con 2° ordine' : a.note === 'e min' ? 'con ecc. minima' : 'traslato') : '';
  const biax = Math.abs(st.nx) > 0.009, dlt = s.member.type !== 'pilastro' && st.xd != null ? redistribution(st.xd, U.mat.concrete) : null;
  return [
    f.MR != null && !f.pureAxial ? (Math.min(Math.abs(f.MRx), Math.abs(f.MRy)) > 1e-3 * f.MR ? ['M_{Rd,x}; M_{Rd,y}', `${sM(f.MRx / 1e6)}; ${tM(f.MRy / 1e6)}`, 'big'] : ['M_{Rd}', tM((Math.abs(f.MRx) > Math.abs(f.MRy) ? f.MRx : f.MRy) / 1e6, 4), 'big']) : null,
    Math.abs(dN) > 0.05 ? ['N con torsione', tF(a.N / 1e3)] : null, moved ? [`M ${cause}`, `${sM(a.Mx / 1e6)}${Math.abs(a.My) > 1 ? `; ${sM(a.My / 1e6)}` : ''} ${UNIT.m}`] : null,
    ['Rottura', failureText(st, U.sec).replace(/^Rottura /, '')], ['ε_{c}', `${fmt(st.eTop * 1e3, 2)}‰`, 'c'], st.eps != null ? ['ε_{s}', `${fmt(st.eps * 1e3, 2)}‰${st.eps >= U.sec.steel.eyd ? ' (snervato)' : ''}`, 't'] : null, st.sigS != null ? ['σ_{s}', `${fS(Math.abs(st.sigS), 1)} ${UNIT.s}`, 't'] : null,
    ['Asse neutro x', ln(st.x)], st.d ? ['Altezza utile d', ln(st.d)] : null, st.xd != null ? ['x/d', fmt(st.xd, 3)] : null, dlt != null && Math.abs(L.load.N) < 1 ? ['Ridistribuzione δ', dlt >= 1 ? 'non ammessa' : `≥ ${fmt(dlt, 2)}`] : null, biax && (!R.kind || R.kind.id === 'deviata' || Math.abs(st.ny) > 0.009) ? ['Inclinazione asse neutro', `${fmt(neutralAngle(st), 1)}°`] : null,
    st.tendonStrain && st.tendonStrain.length ? ['ε_{sp}', `${fmt(Math.max(...st.tendonStrain) * 1e3, 2)}‰`] : null, f.stab && (f.stab.x && f.stab.x.e2 || f.stab.y && f.stab.y.e2) ? ['Eccentricità 2° ordine', ['x', 'y'].filter((a) => f.stab[a] && f.stab[a].e2).map((a) => ln(f.stab[a].e2)).join('; ')] : null,
  ];
}

const kNm = 1e6, cur = (v) => `${fmt(v * 1e6, 2)}`;
/** I tre passi della fessurazione per la combinazione scelta: decompressione, formazione, ampiezza. */
export function crackRows(s, R, L) {
  const q = L.state; if (!q) return null;
  const M = Math.hypot(L.load.Mx, L.load.My), N = L.load.N, w = L.crack, by = q.w != null && q.w !== L.index ? R.loads[q.w] : null, pull = N < 0, of = (k) => (pull ? `al ${fmt(k * 100, 0)}% del carico` : tM(k * M));
  const step = (k, never) => (k <= 1e-9 ? (pull ? 'subito' : M > 0 && k > -1e-9 ? `0 ${UNIT.m}` : 'subito') : Number.isFinite(k) && (pull || M > 0) ? of(k) : never);
  return [
    pull ? null : ['M della combinazione', tM(M)], [pull ? 'Decompressione' : 'M_{dec} di decompressione', step(q.k[0], 'mai')], [pull ? 'Formazione delle fessure' : 'M_{fess} di formazione', step(q.k[1], 'mai')],
    ['σ_{ct} sezione integra', `${fS(Math.max(0, q.st), 2)} ${UNIT.s} (limite ${fS(R.mat.concrete.fctm / 1.2, 2)})`],
    ['Stato', q.w === null ? 'non fessurata' : by ? `fessurata dalla «${loadName(by.load, by.index)}»` : 'fessurata', q.w === null ? '' : 't'],
    w && w.cracked ? ['w_{k}', `${fmt(w.wk, 3)} mm`, 'big'] : null, w && w.cracked ? ['Distanza fra le fessure Δ_{sm}', `${fmt(w.sm / 10, 1)} cm`] : null, w && w.cracked ? ['ε_{sm}', `${fmt(w.esm * 1e3, 3)}‰`] : null,
  ].filter(Boolean);
}
function Cracks(s, R, L) {
  const rows = crackRows(s, R, L); if (!rows) return null;
  return h('section', { class: 'box', key: 'crk' }, h('h3', null, 'Fessurazione', h('small', null, loadName(L.load, L.index))), dl(rows),
    s.opts.crackNtc ? null : h('p', { class: 'hint' }, rich('Metodo semplificato, non quello della norma: soglie con il solo calcestruzzo e α_{e} = n. Si cambia in «Criteri di esercizio».')),
    L.load.type === 'RARA' ? h('p', { class: 'hint' }, 'Per la combinazione rara la norma non chiede l’ampiezza delle fessure, ma la sezione resta fessurata anche per le altre.') : null);
}

/** Righe della deformazione, una colonna per tempo: [etichetta, breve, lungo, classe]. */
export function curvRows(L) {
  const q = L.curv; if (!q || !q.every((v) => v.ok)) return null;
  const a = (k) => alongMoment(k, L.load), M = Math.hypot(L.load.Mx, L.load.My) * kNm, two = (f) => q.map(f), side = q.some((v) => { const m = Math.hypot(...v.k); return M > 0 && m > 0 && Math.sqrt(Math.max(0, m * m - a(v.k) ** 2)) > 0.02 * m; });
  return { rows: [
    ['φ', ...two((v) => (v.phi ? fmt(v.phi, 2) : '–'))], ['ε_{cs} [‰]', ...two((v) => (v.esh ? fmt(v.esh * 1e3, 2) : '–'))],
    ['χ_{1} integra', ...two((v) => cur(a(v.one.k)))], ['χ_{2} fessurata', ...two((v) => (v.two.ok ? cur(a(v.two.k)) : '–'))], ['ζ', ...two((v) => fmt(v.zeta, 2))],
    ['χ_{m}', ...two((v) => cur(a(v.k))), 'main'], M > 0 ? [`M/χ_{m} [${UNIT.m}^{2}]`, ...two((v) => (Math.abs(a(v.k)) > 1e-12 ? sig(M / a(v.k) / (UNIT.M * 1e3), 4) : '–'))] : null,
  ].filter(Boolean), side };
}
function Curvature(s, R, L) {
  const d = curvRows(L); if (!d) return L.curv ? h('section', { class: 'box', key: 'cur' }, h('h3', null, 'Curvatura della sezione'), h('p', { class: 'hint' }, 'La sezione fessurata non è in equilibrio con queste sollecitazioni.')) : null;
  const st = L.state, M = Math.hypot(L.load.Mx, L.load.My), held = st.d !== null && st.k[2] > 1 - 1e-9;
  return h('section', { class: 'box', key: 'cur' }, h('h3', null, 'Curvatura della sezione', h('small', null, rich('χ in 10^{−3} 1/m'))),
    h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'breve'), h('th', null, 'lungo'))), h('tbody', null, d.rows.map(([t, a, b, c]) => h('tr', { class: c || '' }, h('th', null, rich(t)), h('td', null, a), h('td', null, b))))),
    h('p', { class: 'hint' }, rich(st.d === null ? `Trazione sotto f_{ctm}: conta la sezione integra, χ_{m} = χ_{1}.` : held ? `Il momento è sotto M_{f}${L.load.N >= 0 && Number.isFinite(st.k[2]) ? ` = ${tM(st.k[2] * M)}` : ''}, ma le fessure ci sono già per la «${loadName(R.loads[st.d].load, st.d)}»: si usa β = 1.` : L.load.N >= 0 ? `M_{f} = ${tM(st.k[2] * M)}, con σ_{ct} = f_{ctm}.` : `Le fessure si formano al ${fmt(st.k[2] * 100, 0)}% del carico, con σ_{ct} = f_{ctm}.`)),
    d.side ? h('p', { class: 'hint' }, 'Le curvature sono nel piano del momento; la sezione si incurva anche di lato.') : null);
}

/** Righe del diagramma momento-curvatura allo stato limite ultimo: prima plasticizzazione, rottura, duttilita'. */
export function mkRows(d) {
  const k = (v) => `${fmt(v * 1e6, 2)}·10^{−3} 1/m`, q = d.duct;
  return [
    q ? ['Prima plasticizzazione', q.by === 'acciaio' ? 'acciaio a f_{yd}' : 'calcestruzzo a ε_{c2}'] : null, q ? ["M'_{yd}", tM(q.M1 / kNm)] : null, q ? ["φ'_{yd}", k(q.k1)] : null, q && q.mu ? ["φ_{yd} = φ'_{yd}·M_{Rd}/M'_{yd}", k(q.kyd)] : null,
    ['M_{Rd}', tM(d.MRd / kNm, 4)], ['φ_{u}', k(d.ku)], ['Rottura', `lato ${d.end}`], q && q.mu ? ['Duttilità μ_{φ} = φ_{u}/φ_{yd}', fmt(q.mu, 2), 'big'] : null,
  ].filter(Boolean);
}
/** Note al diagramma, valide anche per la relazione. */
export function mkNotes(s, d) {
  const last = d.pts[d.pts.length - 1];
  return [
    d.duct && d.duct.mu ? '' : d.duct ? 'Lo sforzo normale non passa per il baricentro delle barre: la formula convenzionale di φ_{yd}, che suppone momento nullo senza curvatura, qui non si può usare.' : 'Con questo sforzo normale la prima plasticizzazione arriva già senza momento: la duttilità non è definita.',
    Math.abs(last.side) > 0.02 * d.ku ? 'Le curvature sono nel piano del momento; la sezione si incurva anche di lato.' : '',
    s.opts.path === 'e' && Math.abs(d.N) > 1 ? 'Il diagramma è a N costante: con il percorso a eccentricità costante M_{Rd} dell’esito è un altro.' : '',
  ].filter(Boolean);
}
function Mk(s, R, L) {
  const d = dataMK(R.section, R, axisOf(s, 'axisK'), L.index); if (!d || d.reason) return null;
  return h('section', { class: 'box', key: 'mk' }, h('h3', null, 'Momento–curvatura', h('small', null, `a N = ${tF(d.N / 1e3, 4)}`)), dl(mkRows(d)), mkNotes(s, d).map((t) => h('p', { class: 'hint' }, rich(t))),
    h('p', { class: 'hint' }, 'Materiali di progetto, calcestruzzo senza l’effetto delle staffe (confinamento), che è in via di sviluppo. È un’informazione in più: non cambia l’esito.'));
}

function copyMoment(k, M) {
  const L = selected(); if (!L) return;
  update((s) => { const l = s.loads[s.sel]; l.Mx = k[0] === 'x' ? Math.round(M * 100) / 100 : 0; l.My = k[0] === 'y' ? Math.round(M * 100) / 100 : 0; });
  toast(`Momento copiato nella combinazione «${loadName(L.load, L.index)}».`);
}

function Moments(R, L) {
  const q = momentsOf(R, L.index), k = R.kind; if (!q) return null;
  const copy = (id, v) => (v ? h('button', { type: 'button', class: 'mr', title: 'Copia nelle sollecitazioni', onclick: () => copyMoment(id, v.M) }, sM(v.M, 4)) : '–'), cell = (id) => copy(id, q[id]);
  const head = (title, small) => h('h3', null, h('span', null, rich(title)), small ? h('small', null, rich(small)) : null);
  if (k.id !== 'deviata') {
    // verifica retta: prima l'asse del momento, poi l'altro per confronto
    const a = k.axis, b = a === 'x' ? 'y' : 'x', val = (v) => (v ? sM(v.M, 4) : '–'), line = (t, p, n, cls) => h('tr', { class: cls || '' }, h('th', null, rich(t)), h('td', null, p), h('td', null, n));
    return h('section', { class: 'box', key: 'mom' }, k.id === 'retta' ? head('Momento resistente M_{Rd}', 'N = 0') : head('Momento resistente M_{Rd}', `a N = ${tF(q.N, 4)}`),
      h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'positivo'), h('th', null, 'negativo'))), h('tbody', null,
        line(`M_{${a}} [${UNIT.m}]`, q.free ? copy(a, q.free.p) : cell(a + 'p'), q.free ? copy(a, q.free.n) : cell(a + 'n'), 'main'),
        q.free ? line(`M_{${a}}, asse neutro ${a === 'x' ? 'orizzontale' : 'verticale'}`, val(q[a + 'p']), val(q[a + 'n']), 'side') : null,
        line(`M_{${b}} [${UNIT.m}], per confronto`, val(q[b + 'p']), val(q[b + 'n']), 'side'))));
  }
  return h('section', { class: 'box', key: 'mom' }, h('h3', null, h('span', null, rich(`Momenti resistenti a N = ${tF(q.N, 4)}`))), h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'positivo'), h('th', null, 'negativo'))), h('tbody', null, h('tr', null, h('th', null, rich(`M_{x} [${UNIT.m}]`)), h('td', null, cell('xp')), h('td', null, cell('xn'))), h('tr', null, h('th', null, rich(`M_{y} [${UNIT.m}]`)), h('td', null, cell('yp')), h('td', null, cell('yn'))))));
}

/** Pali o bulloni: sforzo in ogni barra, positivo se di compressione. */
function BarForces(R, L) {
  return h('section', { class: 'box', key: 'bf' }, h('h3', null, 'Sforzi nelle barre', h('small', null, 'compressione positiva')), h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, 'Barra'), h('th', null, `σ [${UNIT.s}]`), h('th', null, `N [${UNIT.f}]`))), h('tbody', null, R.bars.map((b, i) => h('tr', null, h('th', null, String(i + 1)), h('td', null, sS(-L.el.barStress[i])), h('td', null, sF((-L.el.barStress[i] * b.A) / 1e3, 4)))))));
}

/** All'avvio, con la sezione ancora vuota: i lavori lasciati da finestre chiuse. Gli altri sono in «Apri». */
function Resume(s) {
  if (!S.left.length || S.p.sections.length > 1 || !isEmptySection(s)) return null;
  const list = leftItems();
  return h('section', { class: 'box resume', key: 'resume' }, h('h3', null, 'Riprendi un lavoro'), list.slice(0, 3).map((q, i) => h('button', { type: 'button', key: i, onclick: q.on }, h('b', null, q.label), h('small', null, q.hint))), list.length > 3 ? h('p', { class: 'hint' }, `Altri ${list.length - 3} in «Apri».`) : null);
}

/** Sezione da completare: i passi in ordine, quelli fatti e quello da fare adesso. Un clic porta alla casella. */
function Guide(s, R) {
  const left = new Map(R.todo.map((q) => [q.id, q.text])), first = R.todo[0], loads = usedLoads(s).some((l) => partOf(l) === R.part && ['N', 'Mx', 'My'].some((k) => l[k]));
  const steps = [left.has('only') && ['only', 'Solo barre'], left.has('tendons') && ['tendons', 'Precompressione'], left.has('mat') && ['mat', 'Materiali'], ['shape', 'Misure della sezione'], ['bars', 'Armature'], ['cover', 'Copriferro'], left.has('stirrups') && ['stirrups', 'Staffe'], ['loads', R.part === 'sle' ? 'Sollecitazioni di esercizio' : 'Sollecitazioni']].filter(Boolean), ready = !left.has('shape') && !left.has('cover');
  return h('aside', { class: 'right', 'aria-label': 'Risultati' }, h('div', { class: 'verdict wait' }, h('div', { class: 'vt' }, icon('edit', 20), h('b', null, 'Da completare')), h('p', null, first.text),
    h('ol', { class: 'steps' }, steps.map(([id, t]) => { const ok = id === 'loads' ? loads && !left.has(id) : !left.has(id); return h('li', { key: id, class: cx(ok && 'done', id === first.id && 'now') }, h('button', { type: 'button', 'aria-current': id === first.id ? 'step' : null, onclick: () => goTo(id) }, h('span', { class: 'st' }, ok ? icon('check', 12) : null), h('span', null, t, id === 'loads' && !ok ? h('small', null, 'nella tabella in basso') : null))); })),
    !left.has('bars') || left.has('shape') ? null : R.part === 'sle' ? h('p', { class: 'hint' }, 'Le armature può cercarle il programma nella parte «Sezione SLU», con «Progetta armatura».') : ready && loads ? h('div', { class: 'cta' }, btn('Progetta armatura', () => openDesign(), { primary: true, title: 'Cerca le armature che soddisfano tutte le combinazioni' })) : h('p', { class: 'hint' }, `Le armature può cercarle il programma: scrivi ${[left.has('cover') && 'il copriferro', !loads && 'le sollecitazioni'].filter(Boolean).join(' e ')}, poi «Progetta armatura».`)), Resume(s));
}

export function Results() {
  const s = section(), R = result();
  if (R && R.todo && R.todo.length) return Guide(s, R);
  if (!R || R.errors.length) return h('aside', { class: 'right', 'aria-label': 'Risultati' }, h('div', { class: 'verdict wait' }, h('div', { class: 'vt' }, icon('warn', 20), h('b', null, 'Dati da completare')), h('p', null, R && R.errors[0] ? R.errors[0] : '')));
  const L = selected(), el = isElastic(R), sle = R.part === 'sle', not = NOT_CHECKED[R.part], g = R.governing, empty = noLoads(R), blank = blankText(R);
  const res = R.all ? R.all.filter((q) => !q.advisory && q.group !== 'detail' && q.group !== 'duct').reduce((b, q) => (!b || q.ratio > b.ratio ? q : b), null) : null;
  const why = !R.ok && res && res.ok ? R.failed[0] : res || g;
  return h('aside', { class: cx('right', S.stale && 'stale'), 'aria-label': 'Risultati' },
    R.onlyBars ? h('div', { class: 'verdict wait' }, h('div', { class: 'vt' }, icon('info', 20), h('b', null, 'Solo barre')), h('p', null, 'Sforzi elastici nelle barre, senza verifica di resistenza.'))
      : h('div', { class: cx('verdict', empty ? 'wait' : R.ok ? 'ok' : 'bad'), role: 'status' },
        h('div', { class: 'vt' }, icon(empty ? 'info' : R.ok ? 'check' : 'close', 20), h('b', null, empty ? 'Nessuna sollecitazione' : R.ok ? 'Verificata' : 'Non verificata'), empty ? null : h('span', { class: 'big', title: 'Coefficiente di sfruttamento: la domanda divisa per la capacità' }, ratioText(R.ratio))),
        h('p', null, empty ? rich({ retta: `Scrivi M_{${R.kind.axis}} nella tabella in basso: nella flessione retta N = 0.`, presso: `Scrivi N e M_{${R.kind.axis}} nella tabella in basso.`, deviata: 'Scrivi N, M_{x} e M_{y} nella tabella in basso.' }[R.kind.id]) : why ? [R.ok ? 'Governa: ' : R.failed.length > 1 ? `${R.failed.length} verifiche non soddisfatte. La prima: ` : 'Non soddisfatta: ', rich(why.label), why.load != null && R.loads.length > 1 ? [', ', h('button', { type: 'button', class: 'link', onclick: () => showLoad(why.load) }, loadName(R.loads[why.load].load, why.load))] : '.'] : ''),
        empty ? h('div', { class: 'cta', key: 'go' }, btn('Scrivi le sollecitazioni', () => startLoads(), { primary: true, icon: 'edit', title: 'Porta alla prima casella da scrivere, nella tabella in basso' })) : null,
        sle ? null : h('div', { class: 'cta', key: 'des' }, btn('Progetta armatura', () => openDesign(), { primary: !empty, title: 'Cerca le armature che soddisfano tutte le combinazioni' }))),
    Limits(R),
    blank || (R.warnings && R.warnings.length) ? h('ul', { class: 'warns' }, [blank, ...(R.warnings || [])].filter(Boolean).map((w) => h('li', null, icon('warn', 14), h('span', null, rich(w))))) : null,
    R.groups.length ? Groups(s, R, empty ? R.groups.filter((q) => q.id === 'detail') : R.groups) : null,
    R.onlyBars || !not ? null : h('p', { class: 'soons', key: 'soon' }, icon('lock', 14), h('span', null, not)),
    sle && L && !empty ? [Cracks(s, R, L), Curvature(s, R, L)] : null,
    !sle && !R.onlyBars && L && tabNow() === 'mk' ? Mk(s, R, L) : null,
    L ? h('section', { class: 'box', key: 'state' }, h('h3', null, loadName(L.load, L.index), h('small', null, el ? 'elastico, metodo n' : 'stato ultimo')), el && L.stages && L.stages.length > 1 ? StageTable(s, R, L) : dl(stateRows(s, R, L, el)), L.items.length > 1 ? h('div', { class: 'mini-items' }, L.items.map((q) => h('div', { key: q.id }, h('span', { class: cx('st', q.ok ? 'ok' : 'bad') }, icon(q.ok ? 'check' : 'close', 11)), h('span', { class: 'l' }, rich(q.label)), h('b', null, ratioText(q.ratio))))) : null) : null,
    R.onlyBars && L && L.el && L.el.ok ? BarForces(R, L) : null,
    !R.onlyBars && !sle && L ? Moments(R, L) : null,
    !R.onlyBars && !sle && R.steel ? h('section', { class: 'box', key: 'qty' }, h('h3', null, 'Armatura'), dl([['A_{s}', `${fmt(R.reb.As / 100, 2)} cm^{2} (${fmt((R.reb.As / R.props.A) * 100, 2)}%)`], ['Barre', `${fmt(R.steel.long, 2)} kg/m`], R.steel.st ? ['Staffe', `${fmt(R.steel.st, 2)} kg/m`] : null, ['Incidenza', `${fmt(R.steel.perM3, 0)} kg/m^{3}`], R.critical ? ['Lunghezza zona dissipativa', `${fmt(R.critical / unitOf().k, 0)} ${lenUnit()}`] : null])) : null,
    R.anchorage && R.anchorage.length ? h('section', { class: 'box', key: 'anc' }, h('h3', null, 'Ancoraggio delle barre', h('small', null, R.anchorPull ? '+50%, pilastro teso dal sisma' : 'NTC 4.1.2.3.10')), anchorTable(R.anchorage, 'good', 'poor')) : null,
    R.anchorage && R.anchorage.some((q) => q.nodeGood) ? h('section', { class: 'box', key: 'ancn' }, h('h3', null, 'Ancoraggio nei nodi', h('small', null, 'dal filo del pilastro')), anchorTable(R.anchorage, 'nodeGood', 'nodePoor')) : null,
    h('p', { class: 'foot-n', key: 'note' }, 'Solo per confronto e predimensionamento. ', h('button', { type: 'button', class: 'link', onclick: () => openNotice() }, 'Avvertenza')));
}
const anchorTable = (list, a, b) => h('table', { class: 'mt' }, h('thead', null, h('tr', null, h('th', null, 'φ'), h('th', null, 'buona aderenza'), h('th', null, 'altra posizione'))), h('tbody', null, list.map((q) => h('tr', { key: q.d }, h('th', null, 'φ' + q.d), [a, b].map((k) => h('td', null, `${fmt(q[k] / unitOf().k, 0)} ${lenUnit()}`))))));
