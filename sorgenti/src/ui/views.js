// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Area centrale: disegno della sezione, domini, momento-curvatura, caratteristiche.

import { h, rich, render } from './vdom.js';
import { S, section, result, update, touch, setPrefs, redraw, act, part } from './store.js';
import { btn, seg, check, icon, tip, menu, len, lenUnit, unitOf, select, cx } from './controls.js';
import { sectionScene, sceneState } from './scene.js';
import { chartNM, chartMM, chartMK, chartCurv, dataCurv, draw3D, dataMK, momentsAt, loadName } from './charts.js';
import { elementScene, elementSide, shearDirs, tiesText, VIEW } from './beam.js';
import { chartDefl, sagOf } from './deflview.js';
import { LIGHT, DARK } from './palette.js';
import { atRun, hasRuns, runNames } from '../app/runs.js';
import { sectionProperties, clipContours } from '../engine/elastic.js';
import { orientContours } from '../engine/geometry.js';
import { toFreeBars } from '../app/rebar.js';
import { sectionContours, kindOf, makeSection, defaultShape, SHAPES } from '../app/model.js';
import { buildModel } from '../app/analysis.js';
import { BAR_DIAMETERS } from '../engine/materials.js';
import { deflectionAsk, neutralAngle, noStateText, OUTCOME } from '../app/explain.js';
import { canDeflect, deflectionRows, endsName } from '../app/deflection.js';
import { LOCK, SOON, isShut, loadsOf, partOf } from '../app/scope.js';
import { fmt, ratioText, sig } from '../app/format.js';
import { UNIT, decF, tF, tS } from '../app/units.js';

export const V = { w: 800, h: 420, hover: null, table: false, edit: false, tool: 'move', phi: 16, scene: null, drag: null, yaw: -0.6, pitch: 0.42, zoom: 1, vertex: null, cam: null, over: null, run: null, dir: null };
const kN = 1e3, kNm = 1e6;
const mqDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
export const isDark = () => (S.prefs.theme === 'dark' || (S.prefs.theme === 'auto' && mqDark.matches));
export const colors = () => (isDark() ? DARK : LIGHT);
if (mqDark.addEventListener) mqDark.addEventListener('change', () => redraw());

/** Combinazione scelta; se non e' di questa parte, o e' di un tipo chiuso, vale la prima verificata qui. */
export const selected = () => { const R = result(), s = section(), own = (l) => l && partOf(l.load) === loadsOf(R.part) && !isShut(l.load), L = R && R.loads ? R.loads[Math.min(s.sel, R.loads.length - 1)] : null; return !R || !R.loads || own(L) || R.onlyBars ? L || null : R.loads.find(own) || null; };
export const unitArg = () => ({ k: unitOf().k });

/** Analisi elastica (metodo n) di una combinazione di esercizio. */
export const elasticOf = (R, L) => (L && L.el) || null;
/** Stato ultimo della combinazione. */
export function ultimateOf(R, L) {
  if (!L || L.flex || !R.sec) return L;
  const m = (R.memo ||= new Map()), key = 'ul' + L.index;
  if (!m.has(key)) { const q = R.sec.check(L.load.N * kN, L.load.Mx * kNm, L.load.My * kNm); m.set(key, { ...L, sec: R.sec, mat: R.mat, flex: { ...q, act: { N: L.load.N * kN, Mx: L.load.Mx * kNm, My: L.load.My * kNm } } }); }
  return m.get(key);
}
/** Nella parte SLE il disegno mostra le tensioni di esercizio, nella parte SLU la rottura. */
export const isElastic = (R) => !!(R.onlyBars || R.part === 'sle');

const TABS = {
  slu: [['section', 'Sezione'], ['nm', 'Dominio N–M'], ['mm', 'Mx–My'], ['3d', '3D'], ['mk', 'Momento–curvatura'], ['props', 'Caratteristiche']],
  sle: [['section', 'Tensioni e fessure'], ['curv', 'Curvatura'], ['defl', 'Freccia'], ['elem', 'Trave in 3D'], ['props', 'Caratteristiche']],
  ele: [['elem', 'Elemento 3D'], ['side', 'Prospetto e taglio'], ['section', 'Sezione'], ['nm', 'Dominio N–M']],
};
/** Schede della parte aperta; nella parte SLE freccia e disegno in 3D riguardano solo le travi. */
const tabs = () => { const s = section(), p = part(); return p === 'sle' && s && !canDeflect(s) ? TABS[p].filter(([k]) => k !== 'defl' && k !== 'elem') : TABS[p]; };
/** Ogni parte ricorda la sua scheda. */
const tabKey = () => ({ sle: 'tabE', ele: 'tabL' }[part()] || 'tab');
/** Scheda aperta: se quella salvata ora e' chiusa si torna al disegno. */
export const openTab = (k) => setPrefs((p) => { p[tabKey()] = k; });
export const tabNow = () => { const t = S.prefs[tabKey()]; return tabs().some(([k, , off]) => k === t && !off) ? t : tabs()[0][0]; };

/**
 * Asse dei grafici (which = 'axisNM' o 'axisK', momento-curvatura): nelle verifiche rette e' quello del momento, finche' non se ne sceglie
 * un altro per questa sezione; nella deviata vale la preferenza. Se nella combinazione scelta comanda l'eccentricita' minima
 * sull'altro asse, il dominio N-M si apre su quello.
 */
export const minAxis = (L) => (L && L.flex && L.flex.act && L.flex.act.note === 'e min' ? L.flex.act.axis : null);
const axisKey = (s) => { const k = kindOf(s); return k.id === 'deviata' ? null : `${s.id}|${k.id}|${k.axis}`; };
export function axisOf(s, which) {
  const key = axisKey(s);
  return !key ? S.prefs[which] : V.axis && V.axis.key === key && V.axis[which] ? V.axis[which] : (which === 'axisNM' && minAxis(selected())) || kindOf(s).axis;
}
function setAxis(s, which, v) {
  const key = axisKey(s);
  if (key) { V.axis = { ...(V.axis && V.axis.key === key ? V.axis : { key }), [which]: v }; redraw(); } else setPrefs((p) => { p[which] = v; });
}

const lines = (el, rows) => render(el, rows.map(([a, b, c]) => h('div', { class: cx('tl', c) }, h('span', null, rich(a)), b != null ? h('b', null, rich(b)) : null)));
const cmv = (v) => fmt(v / unitOf().k, unitOf().k === 10 ? 1 : 0) + ' ' + lenUnit();

// ---------------------------------------------------------------- sezione

function barTip(e, i, b, R, st) {
  const v = st && st.bar ? st.bar[i] : null, rows = [[`φ${fmt(b.d, b.d % 1 ? 1 : 0)}`, `${fmt(b.A / 100, 2)} cm^{2}`, 'h'], ['x, y', `${cmv(b.x)}; ${cmv(b.y)}`]];
  if (v != null) { if (st.strain) rows.push(['ε_{s}', `${fmt(-st.strain[i] * 1e3, 2)}‰`]); rows.push(['σ_{s}', `${tS(Math.abs(v))} ${v >= 0 ? 'compr.' : 'traz.'}`, v >= 0 ? 'c' : 't'], ['Forza', `${sig(Math.abs(v) * b.A / UNIT.F)} ${UNIT.f}`]); }
  tip(e, rows, lines);
}

let dragId = 0;
const snapTo = (v, e) => (e.altKey ? Math.round(v) : Math.round(v / 5) * 5);
const local = (e) => { const r = V.svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

function ensureFree(tag) {
  const s = section();
  if (s.bars.mode !== 'free') update((q) => { q.bars.free = toFreeBars(q, q.opts.onlyBars ? [] : sectionContours(q)); q.bars.mode = 'free'; }, tag);
}
function startBar(e, i) {
  if (!V.edit || e.button) return;
  e.preventDefault(); e.stopPropagation();
  S.pickBar = i; V.vertex = null;
  V.drag = { kind: 'bar', i, tag: '!d' + ++dragId, moved: false }; V.svg.setPointerCapture(e.pointerId); redraw();
}
function startVertex(e, c, j) {
  if (!V.edit || e.button) return;
  e.preventDefault(); e.stopPropagation();
  V.vertex = [c, j]; S.pickBar = null; V.drag = { kind: 'vertex', c, j, tag: '!v' + ++dragId }; V.svg.setPointerCapture(e.pointerId); redraw();
}
const stage = {
  onpointerdown: (e) => {
    if (!V.edit || e.button) return;
    if (V.tool === 'add') {
      const [x, y] = V.scene.toWorld(...local(e)), tag = '!a' + ++dragId; ensureFree(tag);
      update((q) => { q.bars.free.push({ x: snapTo(x, e), y: snapTo(y, e), phi: V.phi }); S.pickBar = q.bars.free.length - 1; }, tag);
    } else { S.pickBar = null; V.vertex = null; redraw(); }
  },
  onpointermove: (e) => {
    const d = V.drag; if (!d) return;
    const [x, y] = V.scene.toWorld(...local(e)), px = snapTo(x, e), py = snapTo(y, e);
    if (d.kind === 'bar') { const R = result(), b = R && R.bars[d.i]; if (!d.moved && b && Math.hypot(b.x - x, b.y - y) * V.scene.k < 3) return; d.moved = true; ensureFree(d.tag); update((q) => { const o = q.bars.free[d.i]; if (o) { o.x = px; o.y = py; } }, d.tag); } else update((q) => { const c = q.shape.contours[d.c]; if (c && c[d.j]) c[d.j] = [px, py]; }, d.tag);
    tip(e, [['x, y', `${cmv(px)}; ${cmv(py)}`]], lines);
  },
  onpointerup: () => { V.drag = null; tip(null, null); }, onpointercancel: () => { V.drag = null; tip(null, null); },
};
/** Elimina la barra o il vertice scelto in modifica. */
export function deletePicked() {
  if (!V.edit) return false;
  if (S.pickBar != null) { const i = S.pickBar; ensureFree(null); update((q) => { q.bars.free.splice(i, 1); }); S.pickBar = null; return true; }
  if (V.vertex) { const [c, j] = V.vertex; update((q) => { if (q.shape.contours[c].length > 3) q.shape.contours[c].splice(j, 1); }); V.vertex = null; return true; }
  return false;
}

export function sceneNode(s, R, L, o) {
  const el = isElastic(R), U = el ? L : ultimateOf(R, L), E = el ? elasticOf(R, L) : null;
  return { scene: sectionScene(s, R, { unit: unitArg(), ...o, L: U, elastic: E }), U, E, el };
}

/** Tratto di cui si vede la sezione; di partenza il primo. */
const runNow = (R) => (R.part === 'ele' && R.element ? R.element.runs.find((r) => r.key === V.run) || R.element.runs[0] : null);
function SectionView(s0, R0, C) {
  // le barre sono le stesse in tutti i tratti: cambiano solo staffe e bracci
  const run = runNow(R0), s = run ? atRun(s0, run) : s0, R = run ? { ...R0, reb: run.reb } : R0;
  const L = selected(), v = S.prefs.view, q0 = isElastic(R), st0 = v.stress && L ? sceneState(q0 ? L : ultimateOf(R, L), R, q0 ? elasticOf(R, L) : null) : null;
  const q = sceneNode(s, R, L, {
    w: V.w, h: V.h, C, show: v, edit: V.edit, picked: V.edit ? S.pickBar : null, id: 'main', svg: V.edit ? { ...stage, class: 'editing ' + V.tool, hook: (el) => { V.svg = el; } } : { hook: (el) => { V.svg = el; } },
    onBar: (i, b) => ({ onpointerdown: (e) => startBar(e, i), onpointermove: (e) => { if (!V.drag) barTip(e, i, b, R, st0); }, onpointerleave: () => { if (!V.drag) tip(null, null); } }),
    onTendon: (i, t) => ({ onpointermove: (e) => tip(e, [['Cavo', `${fmt(t.A, 0)} mm^{2}`, 'h'], ['x, y', `${cmv(t.x)}; ${cmv(t.y)}`], ...(st0 && st0.tendon ? [['σ_{p}', tS(st0.tendon[i])]] : [])], lines), onpointerleave: () => tip(null, null) }),
    onVertex: V.edit && V.tool === 'move' ? (c, j) => ({ onpointerdown: (e) => startVertex(e, c, j) }) : null,
  });
  V.scene = q.scene;
  let note = null;
  if (q.el && q.E && !q.E.ok) note = q.E.reason || 'La sezione parzializzata non è in equilibrio con queste sollecitazioni.';
  else if (!q.el && q.U && q.U.flex && !q.U.flex.state) note = noStateText(q.U.flex)[1];
  return [q.scene.node, note ? h('p', { class: 'stage-note' }, icon('warn'), note) : null];
}

// ---------------------------------------------------------------- elemento

/** Punto di vista: riparte da capo quando cambia la sezione o il tipo di elemento. */
function camera(s, R) {
  const key = `${s.id}|${R.element.column}`;
  if (!V.cam || V.cam.key !== key) V.cam = { key, ...VIEW[R.element.column ? 'pilastro' : 'trave'], zoom: 1, px: 0, py: 0, focus: null, moved: false };
  return V.cam;
}
const resetView = () => { V.cam = null; redraw(); };
const focusOn = (side) => { const c = V.cam; Object.assign(c, { focus: c.focus === side ? null : side, zoom: 1, px: 0, py: 0 }); redraw(); };
/** Tratti corti per i pulsanti: [lato, nome]. */
const sideNames = (s) => { const n = runNames(s); return [['a', n.a.replace(/^Estremo /, '')], ['c', n.c], ['b', n.b.replace(/^Estremo /, '')]].map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)]); };
/** Nome di un tratto nella sua posizione: i due estremi uguali hanno lo stesso esito ma posti diversi. */
const spanName = (s, g) => runNames(s)[g.side];

function runTip(e, s, R, g) {
  const r = g.run, rows = [[spanName(s, g), `${fmt((g.z1 - g.z0) / 1000, 2)} m`, 'h'], ['Staffe', tiesText(r) + (g.n ? `, ${g.n} in tutto` : '')]];
  for (const d of ['y', 'x']) { const u = r.use[d]; if (u && (u.h.V !== 0 || (!r.act.length && d === shearDirs(R)[0]))) rows.push([`V_{Ed,${d}}`, u.h.V ? tF(Math.abs(u.h.V) / kN) : 'non scritto'], [`V_{Rd,${d}}`, tF(u.h.VRd / kN)]); }
  if (r.act.length) rows.push(['Coefficiente', ratioText(r.ratio), r.ok ? '' : 'c']);
  if (r.unmet.length) rows.push([r.unmet.length === 1 ? '1 limite non rispettato' : `${r.unmet.length} limiti non rispettati`, null, 'c']);
  tip(e, rows, lines);
}

/** Elemento in tre dimensioni: si gira trascinando, si ingrandisce con la rotella, un clic su un tratto lo porta vicino. */
function ElementView(s, R, C) {
  const c = camera(s, R), v = S.prefs.view3, end = (e) => { const d = V.spin; V.spin = null; if (d && !d.moved && e.type === 'pointerup' && V.over && R.element.spans.length > 1) focusOn(V.over); };
  const q = elementScene({ w: V.w, h: V.h, C, s, R, view: c, show: v, sag: v.sag !== false ? sagOf(R) : null, svg: {
    class: 'spin', onpointerdown: (e) => { V.spin = { x: e.clientX, y: e.clientY, moved: false, pan: e.shiftKey || e.button > 0 }; }, onpointerup: end, onpointercancel: end, oncontextmenu: (e) => e.preventDefault(), ondblclick: resetView,
    onpointermove: (e) => {
      const d = V.spin; if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.moved && Math.hypot(dx, dy) < 4) return;
      if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); tip(null, null); }
      if (d.pan) { c.px += dx; c.py += dy; } else { c.yaw += dx * 0.008; c.pitch = Math.max(-1.45, Math.min(1.45, c.pitch + dy * 0.008)); }
      d.x = e.clientX; d.y = e.clientY; c.moved = true; redraw();
    },
    onwheel: (e) => { e.preventDefault(); const z = Math.max(0.5, Math.min(12, c.zoom * Math.exp(-e.deltaY * 0.0012))), f = z / c.zoom; c.zoom = z; c.px *= f; c.py *= f; c.moved = true; redraw(); },
    onpointerleave: () => { V.over = null; tip(null, null); },
  }, onRun: (g) => ({ onpointerdown: () => { V.over = g.side; }, onpointermove: (e) => { V.over = g.side; if (!V.spin) runTip(e, s, R, g); }, onpointerleave: () => { V.over = null; if (!V.spin) tip(null, null); } }) });
  return q.node;
}

function SideView(s, R, C) {
  const dirs = shearDirs(R), dir = dirs.includes(V.dir) ? V.dir : dirs[0];
  return elementSide({ w: V.w, h: V.h, C, R, dir }).node;
}

/** Al posto dei disegni della freccia, finche' manca qualcosa: che cosa, e un pulsante che porta a scriverlo. */
const SagBlank = (s, R) => { const on = !!s.member.defl, [say, go] = R.defl && !R.defl.todo ? ['Il disegno in 3D ha bisogno della lunghezza della trave: scrivila nel riquadro «Freccia» a sinistra.', 'Scrivi la lunghezza'] : deflectionAsk(s); return h('div', { class: 'blank' }, h('p', null, on ? say : 'La freccia dipende da lunghezza, vincoli e carichi della trave.'), btn(go, () => act.askDeflection(), { primary: true, title: on ? null : 'Mette la spunta nel riquadro «Freccia» e porta al primo dato da scrivere' })); };

/** Freccia: trave con carico e fessure, deformata e momenti; in tabella gli stessi valori a distanze uguali. */
function DeflView(s, R, C) {
  const D = R.defl;
  if (!D || D.todo === 'len') return SagBlank(s, R);
  if (V.table && D.end) {
    const rows = deflectionRows(D, 20).map((q) => [fmt(q.x / 1000, 2), fmt(q.M / UNIT.M, decF(1)), q.cracked ? 'sì' : 'no', fmt(q.zeta, 3), fmt(q.k * 1e6, 3), fmt(q.now, 2), fmt(q.v, 2), ...(D.first ? [fmt(q.v - q.first, 2)] : [])]), head = ['x [m]', `M [${UNIT.m}]`, 'Fessurata', 'ζ', 'χ [10^{−3} 1/m]', 'Freccia subito [mm]', 'A lungo termine [mm]', ...(D.first ? ['Dopo i tramezzi [mm]'] : [])];
    V.tsv = [head.map((t) => t.replace(/[_^{}]/g, '')), ...rows];
    return tableView(head, rows, `${endsName(D.ends)}, combinazione quasi permanente. x parte da sinistra${D.ends === 'aa' ? '' : ', dove c’è l’incastro'}; ζ e χ sono a lungo termine.`);
  }
  const q = chartDefl({ w: V.w, h: V.h - 26, C, R, hover: V.hover, svg: hoverSvg() }), p = V.hover && q.near;
  if (p) tip({ clientX: V.hover[2], clientY: V.hover[3] }, [[`x = ${fmt(p.x / 1000, 2)} m`, p.cracked ? 'fessurata' : 'integra', 'h'], ['M', `${sig(p.M / UNIT.M)} ${UNIT.m}`], ['χ', `${fmt(p.k * 1e6, 2)}·10^{−3} 1/m`], ['Freccia subito', `${fmt(p.now, 1)} mm`], ['A lungo termine', `${fmt(p.v, 1)} mm`], p.first != null ? ['Prima dei tramezzi', `${fmt(p.first, 1)} mm`] : null].filter(Boolean), lines); else if (V.hover) tip(null, null);
  return [q.node, legend(D.end ? [['acc', 'A lungo termine'], ['dash', 'Subito, appena caricata'], D.first ? ['dots', 'Prima dei tramezzi'] : null, D.end.zones.length ? ['crk', 'Tratti fessurati'] : null] : [])];
}

/** Sezione senza misure: il contorno tratteggiato mostra quali sono; quelle gia' scritte compaiono con il loro numero. */
function ShapeGuide(s, R, C) {
  const g = s.shape, tip = h('p', { class: 'stage-tip' }, 'Il tratteggio indica solo quali sono le misure: la sezione si disegna con i tuoi numeri.');
  if (!SHAPES[g.type].params.length) return h('div', { class: 'blank' }, h('p', null, g.type === 'poly' ? 'Scrivi i vertici del contorno nella colonna a sinistra, uno dopo l’altro, oppure incollali da Excel o leggili da un DXF.' : 'Scrivi i trapezi nella colonna a sinistra, dall’alto verso il basso.'));
  const q = makeSection({ shape: { ...defaultShape(g.type), mirror: g.mirror, flangeBottom: g.flangeBottom }, bars: { mode: 'free' }, stirrups: { phi: 0 } }), sym = Object.fromEntries(SHAPES[g.type].params.map(([k, , t]) => [k, t.replace(/_(\w)/, '_{$1}')]));
  const ghost = (k) => (k === '2R' ? (g.R > 0 ? fmt((2 * g.R) / unitOf().k, 1) : '2 R') : g[k] > 0 ? fmt(g[k] / unitOf().k, unitOf().k === 10 && g[k] % 10 ? 1 : 0) : sym[k]);
  return [sectionScene(q, buildModel(q), { w: V.w, h: Math.max(120, V.h - 44), C: { ...C, dim: 17 }, L: null, id: 'ghost', ghost, show: { labels: false, axes: false, stress: false, diagrams: false } }).node, tip];
}

function editBar(s) {
  const i = S.pickBar, b = s.bars.mode === 'free' ? s.bars.free[i] : null;
  return h('div', { class: 'editbar' },
    seg(V.tool, [['move', 'Sposta'], ['add', 'Aggiungi barra']], (v) => { V.tool = v; redraw(); }),
    V.tool === 'add' ? h('span', { class: 'inl' }, 'φ', select(V.phi, BAR_DIAMETERS.map((d) => [d, d]), (v) => { V.phi = +v; redraw(); }, { label: 'Diametro della nuova barra', cls: 'phi' })) : null,
    b ? h('span', { class: 'inl' }, 'x', len(b.x, (v) => update((q) => { q.bars.free[i].x = v; }, 'ex'), { min: null, label: 'x della barra' }), 'y', len(b.y, (v) => update((q) => { q.bars.free[i].y = v; }, 'ey'), { min: null, label: 'y della barra' }), 'φ', select(b.phi || '', [['', '–'], ...BAR_DIAMETERS.map((d) => [d, d])], (v) => { if (v) update((q) => { const o = q.bars.free[i]; o.phi = +v; delete o.A; }); }, { label: 'Diametro della barra', cls: 'phi' })) : null,
    (b || V.vertex || S.pickBar != null) ? btn('Elimina', () => deletePicked(), { icon: 'trash', quiet: true }) : h('span', { class: 'hint' }, V.tool === 'add' ? 'Clic sulla sezione per inserire una barra.' : `Trascina barre${s.shape.type === 'poly' ? ' e vertici' : ''}: passo 5 mm, con Alt 1 mm.`));
}

// ---------------------------------------------------------------- grafici

const hoverSvg = (extra) => ({ onpointermove: (e) => { const r = e.currentTarget.getBoundingClientRect(); V.hover = [e.clientX - r.left, e.clientY - r.top, e.clientX, e.clientY]; redraw(); }, onpointerleave: () => { V.hover = null; tip(null, null); redraw(); }, ...extra });
const nearest = (pts, x, y) => pts.reduce((b, p) => { const d = Math.hypot(p.x - x, p.y - y); return d < 14 && (!b || d < b.d) ? { ...p, d } : b; }, null);
const pickLoad = (pts) => (e) => { const r = e.currentTarget.getBoundingClientRect(), q = nearest(pts(), e.clientX - r.left, e.clientY - r.top); if (q) touch((s) => { s.sel = q.l.index; }); };
const legend = (items) => h('div', { class: 'legend' }, items.filter(Boolean).map(([k, t]) => h('span', null, h('i', { class: 'k ' + k }), t)));
const tableView = (head, rows, note) => h('div', { class: 'tview' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, head.map((t) => h('th', null, rich(t))))), h('tbody', null, rows.map((r) => h('tr', { class: r.cls || '' }, (r.v || r).map((c) => h('td', null, rich(c))))))), note ? h('p', { class: 'hint' }, rich(note)) : null);

function NMView(s, R, C) {
  let axis = axisOf(s, 'axisNM'); const L = selected(), retta = R.kind.id === 'retta' && axis === R.kind.axis;
  if (axis === 'd' && !(L && L.flex && L.flex.act)) axis = 'x';
  let q = null;
  const o = { w: V.w, h: V.h - 26, C, R, L, axis, hover: V.hover, svg: hoverSvg({ onclick: pickLoad(() => q.pts) }) };
  q = chartNM(o);
  if (V.table) {
    const { Nmin, Nmax } = R.sec.axialLimits(), n = 21, rows = [], Ns = Array.from({ length: n }, (_, i) => (Nmin + ((Nmax - Nmin) * i) / (n - 1)) / UNIT.F);
    if (Nmin < 0 && Nmax > 0) Ns.push(0);
    for (const N of Ns.sort((a, b) => a - b)) { const m = momentsAt(q.main, Math.min(Nmax / UNIT.F * (Nmax > 0 ? 0.99999 : 1.00001), Math.max(Nmin / UNIT.F * (Nmin < 0 ? 0.99999 : 1.00001), N))); rows.push([fmt(N, decF(1)), m ? fmt(m.hi, decF(2)) : '–', m ? fmt(m.lo, decF(2)) : '–']); if (retta && N === 0) { const v = rows.pop(); if (q.cut) { v[1] = fmt(q.cut.hi, decF(2)); v[2] = fmt(q.cut.lo, decF(2)); } rows.push({ v, cls: 'zero-n' }); } }
    V.tsv = [[`N [${UNIT.f}]`, `M+ [${UNIT.m}]`, `M- [${UNIT.m}]`], ...rows.map((r) => r.v || r)];
    return tableView([`N [${UNIT.f}]`, `M_{Rd}^{+} [${UNIT.m}]`, `M_{Rd}^{−} [${UNIT.m}]`], rows, (retta ? 'Flessione retta: conta la riga evidenziata, N = 0. ' : '') + 'N positivo di compressione. Per avere la tabella su Excel usa «Copia».');
  }
  if (V.hover) {
    const near = nearest(q.pts, V.hover[0], V.hover[1]), e = { clientX: V.hover[2], clientY: V.hover[3] };
    if (near) loadTip(e, near.l); else { const N = q.f.inv(V.hover[0], 0)[0], m = momentsAt(q.main, N); tip(e, m ? [['N', `${sig(N, 4)} ${UNIT.f}`, 'h'], ['M_{Rd}^{+}', `${sig(m.hi)} ${UNIT.m}`], ['M_{Rd}^{−}', `${sig(m.lo)} ${UNIT.m}`]] : null, lines); }
  }
  return [q.node, legend([['line', 'Dominio di resistenza'], q.cut && ['cut', retta ? 'Flessione retta: conta solo N = 0' : 'Momenti resistenti a N della combinazione'], q.extra && ['dash', q.extra.label], q.pts.some((p) => !p.l.look) && ['ok', 'Verificata'], q.pts.some((p) => p.l.look) && ['look', 'Da controllare: lembo opposto'], q.pts.some((p) => !p.l.flex.ok) && ['bad', 'Non verificata'], q.pts.some((p) => p.l.flex.act && axis !== 'd' && Math.abs(axis === 'x' ? p.l.flex.act.My : p.l.flex.act.Mx) > 0.02 * Math.hypot(p.l.flex.act.Mx, p.l.flex.act.My)) && ['hol', R.kind.id === 'deviata' ? 'Flessione deviata: punto proiettato' : 'Comanda l’eccentricità minima sull’altro asse']])];
}
function loadTip(e, l) {
  const a = l.flex.act || {}; tip(e, [[loadName(l.load, l.index), l.look ? OUTCOME.look : l.flex.ok ? 'verificata' : 'non verificata', 'h'], ['N', `${sig((a.N ?? l.load.N * kN) / UNIT.F, 4)} ${UNIT.f}`], ['M_{x}', `${sig((a.Mx ?? 0) / UNIT.M)} ${UNIT.m}`], ['M_{y}', `${sig((a.My ?? 0) / UNIT.M)} ${UNIT.m}`], ['Coefficiente', fmt(l.flex.ratio, 3)], ...(l.back && l.back.ratio > l.flex.ratio ? [['Lembo opposto', fmt(l.back.ratio, 3)]] : [])], lines);
}

function MMView(s, R, C) {
  const L = selected() || null; let q = null;
  const o = { w: V.w, h: V.h - 26, C, R, L: L && L.flex ? L : ultimateOf(R, L), hover: V.hover, svg: hoverSvg({ onclick: pickLoad(() => q.pts) }) };
  q = chartMM(o);
  if (V.table) {
    const m = R.memo.get(`mm|${L ? L.index : ''}`), rows = m.pts.filter((_, i) => i % 4 === 0).map((p) => [fmt(p.Mx, decF(2)), fmt(p.My, decF(2)), fmt(neutralAngle({ nx: Math.cos(p.a), ny: Math.sin(p.a) }), 1)]);
    V.tsv = [[`Mx [${UNIT.m}]`, `My [${UNIT.m}]`, 'Asse neutro [°]'], ...rows];
    return tableView([`M_{Rd,x} [${UNIT.m}]`, `M_{Rd,y} [${UNIT.m}]`, 'Asse neutro [°]'], rows, `Dominio a N = ${sig(m.N / UNIT.F, 4)} ${UNIT.f}. L'ultima colonna è l'inclinazione dell'asse neutro sull'orizzontale.`);
  }
  if (V.hover) { const near = nearest(q.pts, V.hover[0], V.hover[1]), e = { clientX: V.hover[2], clientY: V.hover[3] }; if (near) loadTip(e, near.l); else if (q.near) tip(e, [['Sul dominio', null, 'h'], ['M_{x}', `${sig(q.near.Mx)} ${UNIT.m}`], ['M_{y}', `${sig(q.near.My)} ${UNIT.m}`]], lines); }
  return [q.node, legend([['line', 'Dominio allo sforzo normale della combinazione'], q.pts.length && ['ok', 'Verificata'], q.pts.some((p) => !p.l.flex.ok) && ['bad', 'Non verificata']])];
}

function MKView(s, R, C) {
  const L = selected(), data = dataMK(R.section, R, axisOf(s, 'axisK'), L ? L.index : 0), ok = data && !data.reason, mil = (v) => (Number.isFinite(v) ? fmt(v * 1e3, 2) : '–');
  if (V.table && ok) {
    const rows = data.pts.map((p) => [fmt(p.k * 1e6, 3), fmt(p.M / UNIT.M, decF(2)), mil(p.eTop), mil(p.es), ...(data.best ? [fmt(p.e2 / 10, 2), fmt(p.M1 / UNIT.M, decF(2))] : [])]);
    const head = ['φ [10^{−3} 1/m]', `M [${UNIT.m}]`, 'ε_{c} [‰]', 'ε_{s} [‰]', ...(data.best ? ['e_{2} [cm]', `M_{1} [${UNIT.m}]`] : [])]; V.tsv = [head.map((t) => t.replace(/[_^{}]/g, '')), ...rows];
    return tableView(head, rows, data.best ? 'M_{1} è il massimo momento del primo ordine sopportabile con quella curvatura.' : `N = ${sig(data.N / UNIT.F, 4)} ${UNIT.f}. ε_{c} positiva di accorciamento, ε_{s} positiva di allungamento. Per avere la tabella su Excel usa «Copia».`);
  }
  const q = chartMK({ w: V.w, h: V.h - 26, C, data, hover: V.hover, svg: hoverSvg() });
  if (V.hover && q.near) tip({ clientX: V.hover[2], clientY: V.hover[3] }, [['Curvatura', `${fmt(q.near.k * 1e6, 2)}·10^{−3} 1/m`], ['M', `${sig(q.near.M / UNIT.M)} ${UNIT.m}`], ['ε_{c}', `${mil(q.near.eTop)}‰`], Number.isFinite(q.near.es) ? ['ε_{s}', `${mil(q.near.es)}‰`] : null].filter(Boolean), lines);
  return [q.node, legend(ok ? [['line', 'Momento–curvatura a N costante, fino a rottura'], data.duct && data.duct.mu && ['thin', 'Bilineare convenzionale, per la duttilità'], data.cap && data.cap.confined && ['dash', 'Nucleo confinato, copriferro espulso'], data.best && ['dot', 'N·e₂: momento del secondo ordine']] : [])];
}

/** Diagramma momento-curvatura in esercizio: sezione integra, fessurata e valore intermedio. */
function CurvView(s, R, C) {
  if (!selected()) return h('div', { class: 'blank' }, h('p', null, 'Il grafico compare quando scrivi le sollecitazioni di esercizio.'));
  const L = selected(), time = S.prefs.time === 'breve' ? 'breve' : 'lungo', data = L ? dataCurv(R.section, R, L, time) : null;
  if (V.table && data && data.pts) {
    const rows = data.pts.map((p) => [fmt(p.M / UNIT.M, decF(2)), fmt(p.k1 * 1e6, 3), p.k2 == null ? '–' : fmt(p.k2 * 1e6, 3), fmt(p.zeta, 3), fmt(p.k * 1e6, 3)]), head = [`M [${UNIT.m}]`, 'χ_{1} [10^{−3} 1/m]', 'χ_{2} [10^{−3} 1/m]', 'ζ', 'χ_{m} [10^{−3} 1/m]'];
    V.tsv = [head.map((t) => t.replace(/[_^{}]/g, '')), ...rows];
    return tableView(head, rows, `Combinazione «${loadName(L.load, L.index)}», N = ${tF(L.load.N, 4)}, a ${time} termine.`);
  }
  const q = chartCurv({ w: V.w, h: V.h - 26, C, data, hover: V.hover, svg: hoverSvg() });
  if (V.hover && q.near) { const p = q.near; tip({ clientX: V.hover[2], clientY: V.hover[3] }, [['M', `${sig(p.M / UNIT.M)} ${UNIT.m}`, 'h'], ['χ_{1} integra', `${fmt(p.k1 * 1e6, 2)}·10^{−3} 1/m`], p.k2 == null ? null : ['χ_{2} fessurata', `${fmt(p.k2 * 1e6, 2)}·10^{−3} 1/m`], ['χ_{m} intermedia', `${fmt(p.k * 1e6, 2)}·10^{−3} 1/m`]].filter(Boolean), lines); }
  return [q.node, legend(data && data.pts ? [['line', 'Curvatura intermedia, primo carico'], ['dash', 'Sezione integra (1) e fessurata (2)'], ['now', data.held ? 'Combinazione scelta, sezione già fessurata' : 'Combinazione scelta']] : [])];
}

function View3D(s, R, C) {
  const move = (e) => {
    if (V.rot) { V.yaw += (e.clientX - V.rot[0]) * 0.01; V.pitch = Math.max(-1.4, Math.min(1.4, V.pitch + (e.clientY - V.rot[1]) * 0.01)); V.rot = [e.clientX, e.clientY]; redraw(); return; }
    const r = e.currentTarget.getBoundingClientRect(), q = nearest(V.pts3 || [], e.clientX - r.left, e.clientY - r.top); if (q) loadTip(e, q.l); else tip(null, null);
  };
  return [h('canvas', { class: 'c3', style: { width: V.w + 'px', height: V.h - 26 + 'px' }, 'aria-label': 'Dominio di resistenza tridimensionale N, Mx, My', role: 'img',
    onpointerdown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); V.rot = [e.clientX, e.clientY]; }, onpointermove: move, onpointerup: () => { V.rot = null; }, onpointercancel: () => { V.rot = null; }, onpointerleave: () => tip(null, null),
    onwheel: (e) => { e.preventDefault(); V.zoom = Math.max(0.5, Math.min(3, V.zoom * Math.exp(-e.deltaY * 0.001))); redraw(); }, ondblclick: pickLoad(() => V.pts3 || []),
    hook: (cv) => { V.pts3 = draw3D(cv, { w: V.w, h: V.h - 26, R, L: selected(), C, view: V }); } }),
  legend([['line', 'Superficie di resistenza'], ['sel', "Sezione allo sforzo normale scelto"], ['ok', 'Verificata'], R.loads.some((l) => l.flex && !l.flex.ok) && ['bad', 'Non verificata']])];
}

// ---------------------------------------------------------------- caratteristiche geometriche

function PropsView(s, R) {
  const L = selected(), sle = R.part === 'sle', E = sle ? elasticOf(R, L) : null, o = R.section.opts, n = E && E.ok ? E.n : R.stages ? R.stages[0].n : o.nHom, q = sectionProperties(R.def, n, o.nP, o.net), u = unitOf(), P = R.props;
  const cr = E && E.ok && E.vertices ? crackedProps(R, E, o) : null;
  const cols = [['Calcestruzzo', q.concrete], [`Omogeneizzata, n = ${fmt(n, n % 1 ? 1 : 0)}`, q.transformed], cr && ['Parzializzata', cr]].filter((c, i) => c && c[1] && (i === 0 || sle));
  const sci = (v, p, d = 0) => fmt(v / Math.pow(10, p), d), rows = [
    ['Area', (z) => sci(z.A, 2, 1), 'cm^{2}'], ['Baricentro x', (z) => fmt(z.xg / u.k, 2), lenUnit()], ['Baricentro y', (z) => fmt(z.yg / u.k, 2), lenUnit()], ["Distanza dal lembo superiore", (z) => fmt((P.ymax - z.yg) / u.k, 2), lenUnit()],
    ['I_{x}', (z) => sci(z.Ixx, 4), 'cm^{4}'], ['I_{y}', (z) => sci(z.Iyy, 4), 'cm^{4}'], ['I_{xy}', (z) => sci(z.Ixy, 4), 'cm^{4}'], ['I_{1}', (z) => sci(z.I1, 4), 'cm^{4}'], ['I_{2}', (z) => sci(z.I2, 4), 'cm^{4}'], ['Angolo asse 1', (z) => fmt((z.angle * 180) / Math.PI, 2), '°'],
    ['i_{x}', (z) => fmt(Math.sqrt(z.Ixx / z.A) / u.k, 2), lenUnit()], ['i_{y}', (z) => fmt(Math.sqrt(z.Iyy / z.A) / u.k, 2), lenUnit()], ['W_{x} superiore', (z) => sci(z.Ixx / (P.ymax - z.yg), 3), 'cm^{3}'], ['W_{x} inferiore', (z) => sci(z.Ixx / (z.yg - P.ymin), 3), 'cm^{3}'],
  ];
  V.tsv = [['', ...cols.map((c) => c[0]), ''], ...rows.map(([t, f, un]) => [t.replace(/[_{}]/g, ''), ...cols.map((c) => f(c[1])), un.replace(/[\^{}]/g, '')])];
  return h('div', { class: 'tview' }, h('table', { class: 'data props' }, h('thead', null, h('tr', null, h('th', null, ''), cols.map((c) => h('th', null, c[0])), h('th', null, ''))), h('tbody', null, rows.map(([t, f, un]) => h('tr', null, h('th', null, rich(t)), cols.map((c) => h('td', null, f(c[1]))), h('td', { class: 'u' }, rich(un)))))),
    h('p', { class: 'hint' }, "Coordinate riferite all'origine del disegno. ", cr ? `La sezione parzializzata è quella della combinazione «${loadName(L.load, L.index)}» (x = ${cmv(E.x)}).` : ''), );
}
function crackedProps(R, E, o) {
  const cs = clip(R.contours, E); if (!cs) return null;
  const [a, b, c] = E.plane, q = sectionProperties({ ...R.def, contours: cs }, E.n, o.nP, o.net && ((x, y) => a + b * x + c * y > 0)); return q.transformed;
}
const clip = (cs, E) => { const g = Math.hypot(E.plane[1], E.plane[2]); if (!(g > 0)) return null; const z = clipContours(cs, E.plane[0] / g, E.nx, E.ny); return z.length ? orientContours(z) : null; };

// ---------------------------------------------------------------- cornice

const eye = () => { const v = S.prefs.view, t = (k, l) => check(l, v[k], (x) => setPrefs((p) => { p.view[k] = x; })); return h('span', { class: 'opts' }, t('dims', 'Quote'), t('labels', 'Etichette'), t('stress', 'Tensioni'), t('diagrams', 'Diagrammi'), t('axes', 'Assi principali')); };

export function Center(children) {
  const s = section(), R = result(), tab = tabNow(), bad = !R || R.errors.length, only = R && R.onlyBars, left = (R && R.todo) || [], wait = left.length > 0, C = colors();
  let body, tools = null;
  // nella parte SLE la freccia si puo' chiedere anche prima di scrivere le sollecitazioni: le manca solo quello che e' suo
  const sag = part() === 'sle' && (tab === 'defl' || tab === 'elem'), free = sag && !bad && left.every((q) => q.id === 'loads');
  if (sag && free && (tab === 'defl' ? !R.defl : !R.element)) body = SagBlank(s, R);
  else if (tab === 'elem' || tab === 'side' || tab === 'defl') {
    if (R && !bad && (tab === 'defl' ? R.defl && !wait : R.element)) { try { body = { elem: ElementView, side: SideView, defl: DeflView }[tab](s, R, C); } catch (e) { console.error(e); body = h('div', { class: 'blank' }, h('p', null, 'Disegno non disponibile per questi dati.')); } } else body = h('div', { class: 'blank' }, only ? h('p', null, 'Con le sole barre non c’è un elemento da disegnare.') : left.length ? [h('p', null, left[0].text), h('p', null, sag ? 'La freccia compare quando la sezione è completa.' : 'L’elemento si disegna con la sezione e la lunghezza.')] : [icon('warn', 22), h('p', null, R && R.errors.length ? R.errors.join(' ') : 'Calcolo in corso…')]);
  } else if (wait && (bad ? tab !== 'section' : !['section', 'props'].includes(tab))) body = h('div', { class: 'blank' }, h('p', null, left[0].text), h('p', null, tab === 'props' ? 'Le caratteristiche compaiono con le misure della sezione.' : 'Il grafico compare quando la sezione è completa.'));
  else if (bad && wait) body = ShapeGuide(s, R, C);
  else if (bad) body = h('div', { class: 'blank' }, icon('warn', 22), h('p', null, R && R.errors.length ? R.errors.join(' ') : 'Calcolo in corso…'));
  else if (only && !['section', 'props'].includes(tab)) body = h('div', { class: 'blank' }, h('p', null, 'Con le sole barre non esiste un dominio di resistenza: guarda gli sforzi nella scheda Sezione.'));
  else {
    try { body = { section: SectionView, nm: NMView, mm: MMView, mk: MKView, curv: CurvView, '3d': View3D, props: PropsView }[tab](s, R, C); } catch (e) { console.error(e); body = h('div', { class: 'blank' }, h('p', null, 'Disegno non disponibile per questi dati.')); }
  }
  const E = R && R.element, solid = E && !bad && (tab === 'elem' || tab === 'side'), chart = !wait && (['nm', 'mm', 'mk', 'curv'].includes(tab) || (tab === 'defl' && !!R.defl && !!R.defl.end)), tableOn = chart && V.table;
  if (!bad) tools = [
    tab === 'curv' && chart && !only ? seg(S.prefs.time === 'breve' ? 'breve' : 'lungo', [['breve', 'Breve termine', 'All’applicazione del carico: senza viscosità né ritiro'], ['lungo', 'Lungo termine', 'A tempo infinito: con viscosità e ritiro']], (v) => setPrefs((p) => { p.time = v; })) : null,
    tab === 'elem' && solid ? [
      E.spans.length > 1 ? seg((V.cam && V.cam.focus) || '', [['', 'Tutto'], ...sideNames(s)], (v) => { camera(s, R); if (v) focusOn(v); else resetView(); }, { title: 'Parte da inquadrare' }) : null,
      h('span', { class: 'opts' }, [['dims', 'Quote'], ['conc', 'Calcestruzzo'], ...(sagOf(R) ? [['sag', 'Deformata']] : [])].map(([k, t]) => check(t, S.prefs.view3[k] !== false, (v) => setPrefs((p) => { p.view3 = { ...p.view3, [k]: v }; })))),
      V.cam && V.cam.moved ? btn('Vista iniziale', resetView, { quiet: true, title: 'Rimette l’elemento come all’inizio (doppio clic sul disegno)' }) : h('span', { class: 'hint' }, 'Trascina per ruotare, rotella per ingrandire.')] : null,
    tab === 'side' && solid && shearDirs(R).length > 1 ? seg(shearDirs(R).includes(V.dir) ? V.dir : 'y', [['y', 'Taglio Vy'], ['x', 'Taglio Vx']], (v) => { V.dir = v; redraw(); }) : null,
    tab === 'section' && R.part === 'ele' && E && hasRuns(s) ? seg(runNow(R).key, E.runs.map((r) => [r.key, r.name]), (v) => { V.run = v; redraw(); }, { title: 'Tratto di cui si vedono le staffe' }) : null,
    tab === 'section' ? eye() : null,
    tab === 'nm' && chart && !only ? seg(axisOf(s, 'axisNM'), [['x', 'Mx'], ['y', 'My'], ['d', 'Direzione di M', 'Piano del momento della combinazione scelta']], (v) => setAxis(s, 'axisNM', v)) : null,
    tab === 'mk' && chart && !only ? seg(axisOf(s, 'axisK'), [['x', 'Mx'], ['y', 'My'], kindOf(s).id === 'deviata' && ['d', 'Direzione di M', 'Piano del momento della combinazione scelta']].filter(Boolean), (v) => setAxis(s, 'axisK', v)) : null,
    tab === 'mk' && chart && !only && LOCK.confinement ? h('span', { class: 'lockopt', title: `Seconda curva con l’effetto delle staffe sul calcestruzzo: ${SOON}` }, icon('lock', 12), h('span', null, 'Confinamento con staffe', h('small', null, SOON))) : null,
    tab === '3d' && !only && !wait ? h('span', { class: 'hint' }, 'Trascina per ruotare, rotella per ingrandire.') : null,
    h('span', { class: 'sp' }),
    tab === 'section' && !only ? btn('Modifica', () => { V.edit = !V.edit; S.pickBar = null; V.vertex = null; redraw(); }, { icon: 'edit', quiet: true, active: V.edit, title: 'Sposta, aggiungi o elimina barre sul disegno' }) : null,
    chart && !only ? btn('', () => { V.table = !V.table; V.hover = null; tip(null, null); redraw(); }, { icon: V.table ? 'chart' : 'table', quiet: true, title: V.table ? 'Mostra il grafico' : 'Mostra la tabella dei valori' }) : null,
    tab === 'props' || tableOn ? btn('Copia', () => act.copyText(V.tsv.map((r) => r.join('\t')).join('\n').replace(/\u202f/g, '').replace(/\u2212/g, '-'), 'Tabella copiata: incollala in Excel.'), { icon: 'copy', quiet: true })
      : tab === 'section' || chart || solid ? btn('', (e) => menu(e.currentTarget, [{ label: 'Copia come immagine', on: () => act.exportImage(tab, 'copy') }, { label: 'Salva PNG', on: () => act.exportImage(tab, 'png') }, { label: 'Salva SVG (vettoriale)', on: () => act.exportImage(tab, 'svg') }], { right: true }), { icon: 'copy', quiet: true, title: 'Copia o salva il disegno' }) : null];
  return h('main', { class: 'center' },
    h('nav', { class: 'tabs', role: 'tablist' }, tabs().map(([k, t, off]) => h('button', { type: 'button', role: 'tab', disabled: !!off, title: off ? `${t}: ${SOON}` : null, 'aria-selected': String(k === tab), class: k === tab ? 'on' : '', onclick: () => { V.hover = null; tip(null, null); setPrefs((p) => { p[tabKey()] = k; }); } }, off ? icon('lock', 12) : null, t))),
    h('div', { class: 'tools' }, tools),
    V.edit && tab === 'section' && !bad ? editBar(s) : null,
    h('div', { class: cx('stage', S.stale && 'stale'), key: 'stage', hook: watchSize }, h('div', { class: 'fit' }, body)),
    children);
}

let ro = null, watched = null;
function watchSize(el) {
  if (watched === el) return;
  watched = el; if (ro) ro.disconnect();
  const go = () => { const w = Math.floor(el.clientWidth), hh = Math.floor(el.clientHeight); if (w > 40 && hh > 40 && (w !== V.w || hh !== V.h)) { V.w = w; V.h = hh; redraw(); } };
  ro = new ResizeObserver(go); ro.observe(el); go();
}
