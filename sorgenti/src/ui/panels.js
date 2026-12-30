// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Colonna dei dati: forma, armature, staffe, materiali, elemento, criteri di calcolo, cavi.

import { h, rich } from './vdom.js';
import { S, section, result, update, setPrefs, part, act } from './store.js';
import { btn, seg, select, num, row, len, lenRow, lenUnit, unitOf, stressRow, check, panel, set, menu, icon, cx } from './controls.js';
import { grid, pasteInto, numericRows } from './grid.js';
import { startLoads } from './loads.js';
import { SHAPES, barModes, BAR_MODE_LABEL, changeShape, setConcreteClass, setSteelGrade, describeShape, sectionContours, shapeErrors, materialsOf, KINDS, kindOf, setKind, leftOut, todo, unfinished, blankShape, halfLayer, newDeflection } from '../app/model.js';
import { CONCRETE_CLASSES, STEEL_GRADES, BAR_DIAMETERS, CREEP_T, barArea } from '../engine/materials.js';
import { layerBars, toFreeBars, innerTies, lowSide } from '../app/rebar.js';
import { leftOutText } from '../app/analysis.js';
import { creepText, lackTies, perMetre, valueText } from '../app/explain.js';
import { CONCRETE_WEIGHT, ENDS, canDeflect, deflectionTodo } from '../app/deflection.js';
import { ELEMENTS, LOCK, LOCKED, SOON, isExisting, isSeismic, scoped } from '../app/scope.js';
import { fmt, plain } from '../app/format.js';
import { UNIT, fF, fS } from '../app/units.js';
import { hasRuns, newRuns, runNames, runsOf } from '../app/runs.js';
import { openMaterials, openDxfPicker } from './dialogs.js';

const PH = BAR_DIAMETERS.map((d) => [d, String(d)]);
const phiSelect = (v, on, o = {}) => select(v, (v === null ? [['', '–']] : []).concat(o.none ? [['0', 'nessuna']] : [], BAR_DIAMETERS.includes(v) || !(v > 0) ? PH : [...PH, [v, plain(v, 1)]].sort((a, b) => a[0] - b[0])), (x) => { if (x) on(+x); }, { label: o.label || 'Diametro', cls: cx('phi', o.cls), title: o.title });

// ---------------------------------------------------------------- dati ancora da scrivere

let next = null;
/** Classi di una casella vuota: q-… per trovarla, need se e' fra quelle da scrivere adesso. */
const ask = (id, v) => (v === null ? cx('q-' + id, next === id && 'need') : '');
/** Porta al primo dato da scrivere di un passo: apre il riquadro e mette il cursore nella casella. */
export function goTo(id, tries = 12) {
  if (id === 'loads') { startLoads(); return; }
  const p = { cover: 'bars', len: part() === 'sle' ? 'defl' : 'member' }[id] || id, box = `[data-panel="${p}"] `;
  if (!S.prefs.panels[p]) setPrefs((q) => { q.panels[p] = true; });
  const el = document.querySelector(`${box}.q-${id}`) || (tries <= 0 ? document.querySelector(id === 'cover' ? `${box}.cov` : `${box}.panel-b input, ${box}.panel-b select`) : null);
  if (el) { el.scrollIntoView({ block: 'nearest' }); el.focus(); } else if (tries > 0) setTimeout(() => goTo(id, tries - 1), 25);
}

// ---------------------------------------------------------------- tipo di verifica

const KIND_TEXT = {
  retta: ['Trave: N = 0, un solo momento', 'Senza N la resistenza è un solo numero per verso: M_{Rd}, da confrontare con M_{Ed}.', 'Senza N l’asse neutro della sezione fessurata è fisso: le tensioni crescono in proporzione al momento.'],
  presso: ['Pilastro: N e un solo momento', 'La resistenza dipende da N: scrivi N e M di ogni combinazione, M_{Rd} è calcolato a quell’N.', 'N di compressione ritarda le fessure e sposta l’asse neutro: scrivi N e M di ogni combinazione.'],
  deviata: ['Pilastro: N, M_{x} e M_{y} insieme', 'I due momenti agiscono insieme e l’asse neutro si inclina: non si verificano uno alla volta.', 'I due momenti agiscono insieme: le fessure partono dallo spigolo più teso e l’asse neutro è inclinato.'],
};
/** Sezione con zona compressa e asse neutro: poco compressa, molto compressa, compressa d'angolo. */
const KIND_ART = { retta: ['M12 5h20v8H12z', 'M7 13h30'], presso: ['M12 5h20v19H12z', 'M7 24h30'], deviata: ['M12 5h20v24L12 11z', 'M6 5.6L38 34.4'] };
const kindArt = (id) => h('svg', { width: 40, height: 40, viewBox: '0 0 44 44', 'aria-hidden': 'true' }, h('path', { d: 'M12 5h20v34H12z', class: 'gl' }), h('path', { d: KIND_ART[id][0], class: 'cz' }), h('path', { d: 'M12 5h20v34H12z', class: 'ol' }),
  [[16, 9], [28, 9], [16, 35], [28, 35], ...(id === 'retta' ? [[22, 35]] : [[16, 22], [28, 22]])].map(([cx, cy]) => h('circle', { cx, cy, r: 1.7, class: 'br' })), h('path', { d: KIND_ART[id][1], class: 'na' }));

function kindPanel(s, R) {
  if (s.opts.onlyBars) return null;
  const k = kindOf(s), left = leftOut(s, k), all = kindOf({ ...s, kind: null }), other = k.axis === 'x' ? 'verticale' : 'orizzontale';
  return panel('kind', 'Tipo di verifica', k.label,
    h('div', { class: 'kinds', role: 'radiogroup', 'aria-label': 'Tipo di verifica' }, Object.entries(KINDS).map(([id, q]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(id === k.id), class: id === k.id ? 'on' : '', key: id, onclick: () => { if (id !== k.id) update((x) => { setKind(x, id); }); } },
      kindArt(id), h('span', null, h('b', null, q.label), h('small', null, rich(KIND_TEXT[id][0])))))),
    h('p', { class: 'hint', key: 'kh' }, rich(KIND_TEXT[k.id][part() === 'sle' ? 2 : 1])),
    k.id !== 'deviata' ? row('Momento attorno all’asse', select(k.axis, [['x', 'x (Mx)'], ['y', 'y (My)']], (v) => update((x) => { x.axis = v; })), { key: 'ka', title: 'x è l’asse orizzontale della sezione: Mx comprime il lembo superiore o inferiore. y è quello verticale.' }) : null,
    R && R.skew ? h('p', { class: 'hint', key: 'ks' }, rich(`Sezione non simmetrica rispetto all’asse ${other}: anche con il solo M_{${k.axis}} l’asse neutro si inclina, e il calcolo ne tiene conto.`)) : null,
    left.length ? h('div', { class: 'left-out', key: 'kl' }, h('p', null, icon('warn', 13), h('span', null, rich(leftOutText(s, k)))), h('p', null,
      h('button', { type: 'button', class: 'link', onclick: () => update((x) => { const t = kindOf({ ...x, kind: null }); setKind(x, t.id); x.axis = t.axis; }) }, `Passa a «${all.label}»`),
      h('button', { type: 'button', class: 'link', onclick: () => update((x) => { for (const l of x.loads) for (const c of kindOf(x).off) l[c] = 0; }) }, 'Azzera questi valori'))) : null);
}

// ---------------------------------------------------------------- forma

const GLYPH = {
  rect: 'M7 3h10v18H7z', tee: 'M3 4h18v5h-6v12H9V9H3z', ell: 'M4 4h16v5h-9v12H4z', dt: 'M4 3h16v4h-6v10h6v4H4v-4h6V7H4z', box: 'M3 5h18v14H3zM7 9v6h10V9z',
  circ: 'M12 3a9 9 0 100 18 9 9 0 000-18z', regpoly: 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z', trap: 'M3 3h18v4l-6 4v7h3v3H6v-3h3v-7L3 7z', poly: 'M3 6l7-3 3 6 8-1-3 12-9 1z',
};
const glyph = (t) => h('svg', { width: 26, height: 26, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: GLYPH[t], 'fill-rule': 'evenodd', class: 'gl' }));

function setShape(type) {
  update((s) => { const free = shapeErrors(s).length ? [] : toFreeBars(s, s.opts.onlyBars ? [] : sectionContours(s)); s.opts.onlyBars = false; changeShape(s, type, free); });
}

let contourTab = 0;
function polyEditor(s) {
  const g = s.shape, u = unitOf(), i = Math.min(contourTab, g.contours.length - 1), c = g.contours[i] || [];
  const edit = (f) => update((q) => { if (!q.shape.contours[i]) q.shape.contours[i] = []; f(q.shape.contours, i); });
  return [
    h('div', { class: 'tabs2', key: 'ct' }, g.contours.map((_, j) => h('button', { type: 'button', class: j === i ? 'on' : '', onclick: () => { contourTab = j; setPrefs(() => {}); } }, j ? `Foro ${j}` : 'Contorno')),
      btn('', () => { update((q) => { const P = result() && result().props, m = P && P.A ? [P.xg, P.yg] : [0, 0]; q.shape.contours.push([[m[0] - 50, m[1] - 50], [m[0] + 50, m[1] - 50], [m[0] + 50, m[1] + 50], [m[0] - 50, m[1] + 50]]); }); contourTab = g.contours.length - 1; }, { icon: 'plus', quiet: true, title: 'Aggiungi un foro' }),
      i > 0 ? btn('', () => { edit((cs, k) => cs.splice(k, 1)); contourTab = 0; }, { icon: 'trash', quiet: true, title: 'Elimina questo foro' }) : null),
    h('div', { key: 'cp', onpaste: pasteInto((m, r) => { const v = numericRows(m).map((q) => [q[0] * u.k, q[1] * u.k]); if (v.length) edit((cs, k) => { if (v.length >= 3 && r === 0) cs[k] = v; else cs[k].splice(r, v.length, ...v); }); }) },
      grid({
        id: 'poly' + i, rows: c, cols: [{ key: 0, label: 'x', unit: lenUnit(), k: u.k }, { key: 1, label: 'y', unit: lenUnit(), k: u.k }], onSet: (r, k, v) => update((q) => { q.shape.contours[i][r][k] = v; }, `poly${i}-${r}-${k}`),
        onAdd: () => edit((cs, k) => cs[k].push(cs[k].length ? cs[k][cs[k].length - 1].slice() : [0, 0])), onRemove: (r) => edit((cs, k) => cs[k].splice(r, 1)), addLabel: 'Vertice', empty: 'Inserisci i vertici in ordine, oppure incollali da Excel.',
        tools: btn('Da DXF', () => openDxfPicker(), { icon: 'open', quiet: true }),
      })),
  ];
}

function shapePanel(s) {
  const g = s.shape, only = s.opts.onlyBars, t = SHAPES[g.type], step = (k) => (k === 'nv' ? 1 : S.p.units === 'cm' ? 1 : 10);
  const err = shapeErrors(s).slice(unfinished(g) ? 1 : 0);
  return panel('shape', 'Sezione', only ? 'solo barre' : describeShape(s, S.p.units),
    h('div', { class: 'shapes', role: 'radiogroup', 'aria-label': 'Forma della sezione' }, Object.entries(SHAPES).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(!only && k === g.type), class: !only && k === g.type ? 'on' : '', title: v.label, 'aria-label': v.label, onclick: () => setShape(k) }, glyph(k)))),
    only ? h('p', { class: 'hint' }, 'Il calcestruzzo non è considerato: gli sforzi si ripartiscono fra le barre (pali, bulloni). Scegli una forma per tornare alla sezione.') : null,
    only ? null : t.params.map(([k, label, sym]) => (k === 'nv' ? row(label, num(g.nv, set('shape.nv'), { int: true, min: 3, max: 64, step: 1, cls: ask('shape', g.nv) }), { sym, key: k }) : lenRow(label, g[k], set('shape.' + k), { sym, step: step(k), key: g.type + k, cls: ask('shape', g[k]), ...(k === 'Di' || k === 'Ri' ? { empty: 0 } : {}) }))),
    !only && g.type === 'tee' ? check('Ala in basso (T rovescia)', g.flangeBottom, (v) => update((q) => { q.shape.flangeBottom = v; }), { key: 'fb' }) : null,
    !only && g.type === 'ell' ? check('Ala verso sinistra', g.mirror, (v) => update((q) => { q.shape.mirror = v; }), { key: 'mi' }) : null,
    !only && g.type === 'trap' ? h('div', { key: 'tp', onpaste: pasteInto((m) => { const v = numericRows(m, 3).map((r) => r.slice(0, 3).map((x) => x * unitOf().k)); if (v.length) update((q) => { q.shape.rows = v; }); }) }, grid({
      id: 'trap', rows: g.rows, cols: [{ key: 0, label: 'b sup.', unit: lenUnit(), k: unitOf().k, min: 0 }, { key: 1, label: 'b inf.', unit: lenUnit(), k: unitOf().k, min: 0 }, { key: 2, label: 'h', unit: lenUnit(), k: unitOf().k, min: 0 }],
      onSet: (r, k, v) => update((q) => { q.shape.rows[r][k] = v; }, `trap${r}-${k}`), onAdd: () => update((q) => { const l = q.shape.rows[q.shape.rows.length - 1]; q.shape.rows.push(l && !l.includes(null) ? [l[1], l[1], 100] : [null, null, null]); }), onRemove: (r) => update((q) => { q.shape.rows.splice(r, 1); }), addLabel: 'Trapezio', empty: 'Aggiungi i trapezi, oppure incollali da Excel.',
    }), h('p', { class: 'hint' }, "Dall'alto verso il basso, simmetrici rispetto all'asse verticale.")) : null,
    !only && g.type === 'poly' ? polyEditor(s) : null,
    err.length ? h('ul', { class: 'errs', key: 'er' }, err.map((e) => h('li', null, e))) : null);
}

// ---------------------------------------------------------------- armature

const POS = [['top', 'Superiore'], ['bottom', 'Inferiore'], ['side', 'Parete'], ['y', 'A quota d']];
const cm2 = (v) => fmt(v / 100, 2);

function layerRow(l, i, s) {
  const q = layerBars(l), up = (f, t) => update((x) => f(x.bars.layers[i], x.bars.layers), t && `lay${i}${t}`), dt = ['tee', 'ell', 'dt', 'box'].includes(s.shape.type), manual = l.As > 0;
  // da scrivere: prima gli strati lasciati a meta', poi, finche' non ce n'e' uno completo, quelli vuoti
  const all = s.bars.layers, wait = (k) => (halfLayer(l) || (!all.some(halfLayer) && !all.some((q2) => q2.As > 0 || q2.n > 0)) ? ask('bars', l[k]) : '');
  const area = l.pos === 'side' ? 2 * q.A : q.A;
  return h('div', { class: 'layer', key: 'l' + i },
    h('div', { class: 'l1' },
      select(l.pos, POS, (v) => up((o) => { o.pos = v; if (v === 'y' && !(o.y > 0)) o.y = o.n === null ? null : Math.round((s.shape.h || 500) / 2); if (v === 'side') { delete o.As; delete o.n2; delete o.phi2; if (!(o.n > 0) && o.n !== null) o.n = 1; if (!(o.phi > 0) && o.phi !== null) o.phi = 12; } }), { label: 'Posizione', cls: 'pos' }),
      l.pos === 'y' ? h('span', { class: 'at', title: 'Distanza dal lembo superiore' }, 'd', len(l.y, (v) => up((o) => { o.y = v; }, 'y'), { label: 'Quota dal lembo superiore', cls: wait('y') })) : null,
      num(manual ? null : l.n, (v) => up((o) => { o.n = v; delete o.As; if (!(o.phi > 0) && o.phi !== null) o.phi = 16; }, 'n'), { int: true, min: 0, max: 60, step: 1, cls: cx('n', wait('n')), label: 'Numero di barre', placeholder: '·' }),
      h('span', { class: 'fi' }, 'φ'),
      manual ? select('', [['', '·'], ...PH], (v) => up((o) => { if (!v) return; const A = o.As; o.phi = +v; o.n = Math.max(2, Math.round(A / barArea(+v))); delete o.As; }), { label: 'Diametro', cls: 'phi' }) : phiSelect(l.phi, (v) => up((o) => { o.phi = v; }), { cls: wait('phi') }),
      h('span', { class: 'as', title: l.pos === 'side' ? 'Area complessiva sui due lati [cm²]' : 'Area dello strato [cm²]: si può anche scrivere direttamente' }, l.pos === 'side' ? h('b', null, cm2(area)) : num(!manual && (l.n === null || l.phi === null) ? null : area, (v) => up((o) => { if (v > 0) { o.As = v; } else delete o.As; }, 'As'), { k: 100, dec: 2, min: 0, label: 'Area dello strato in cm²', cls: manual ? 'as man' : 'as' })),
      h('button', { type: 'button', class: 'mini', title: 'Altre opzioni dello strato', 'aria-label': 'Altre opzioni dello strato', onclick: (e) => menu(e.currentTarget, [
        l.pos !== 'side' && !manual && !(l.n2 > 0) && { label: 'Aggiungi un secondo diametro', on: () => up((o) => { o.n2 = 2; o.phi2 = o.phi > 12 ? BAR_DIAMETERS[BAR_DIAMETERS.indexOf(o.phi) - 1] || 12 : 12; }) },
        dt && l.pos !== 'side' && { label: l.zone === 'ala' ? "Limita all'anima" : "Distribuisci su tutta l'ala", on: () => up((o) => { if (o.zone) delete o.zone; else o.zone = 'ala'; }) },
        { label: 'Duplica', on: () => up((o, a) => a.splice(i + 1, 0, { ...o })) }, { sep: true }, { label: 'Elimina strato', danger: true, on: () => up((o, a) => a.splice(i, 1)) },
      ], { right: true }) }, icon('dots', 14))),
    l.n2 > 0 && !manual ? h('div', { class: 'l2' }, h('span', { class: 'plus' }, '+'), num(l.n2, (v) => up((o) => { o.n2 = v; }, 'n2'), { int: true, min: 0, max: 60, step: 1, cls: 'n', label: 'Numero di barre del secondo diametro' }), h('span', { class: 'fi' }, 'φ'), phiSelect(l.phi2, (v) => up((o) => { o.phi2 = v; })), h('button', { type: 'button', class: 'mini', title: 'Togli il secondo diametro', 'aria-label': 'Togli il secondo diametro', onclick: () => up((o) => { delete o.n2; delete o.phi2; }) }, icon('close', 12))) : null);
}

function setMode(m) {
  update((s) => { if (m === 'free' && !shapeErrors(s).length) s.bars.free = toFreeBars(s, s.opts.onlyBars ? [] : sectionContours(s)); s.bars.mode = m; });
}

export function freeCols() {
  const u = unitOf();
  return [{ key: 'x', label: 'x', unit: lenUnit(), k: u.k }, { key: 'y', label: 'y', unit: lenUnit(), k: u.k }, { key: 'phi', label: 'φ', unit: 'mm', dec: 1, min: 0, get: (b) => (b.A > 0 ? null : b.phi), placeholder: '·' }, { key: 'A', label: 'A', unit: 'cm^{2}', k: 100, dec: 2, min: 0, get: (b) => (b.A > 0 ? b.A : barArea(b.phi || 0)) }];
}

function barsPanel(s, R) {
  const b = s.bars, modes = barModes(s.shape.type), As = R && R.reb ? R.reb.As : 0, rho = R && R.props && R.props.A ? (As / R.props.A) * 100 : 0;
  const u = unitOf();
  return panel('bars', 'Armature', As > 0 ? `${cm2(As)} cm^{2}${rho ? `, ρ ${fmt(rho, 2)}%` : ''}` : todo(s).some((q) => q.id === 'bars' || q.id === 'cover') ? 'da scrivere' : 'nessuna',
    s.opts.onlyBars ? null : seg(b.mode, modes.map((m) => [m, BAR_MODE_LABEL[m]]), setMode, { cls: 'fill', title: 'Disposizione delle barre' }),
    b.mode === 'layers' ? [h('div', { class: 'layers' }, h('div', { class: 'lh' }, h('span', null, 'Strato'), h('span', null, 'n'), h('span', null, ''), h('span', null, 'φ'), h('span', null, rich('A_{s} [cm^{2}]'))), b.layers.map((l, i) => layerRow(l, i, s))),
      btn('Aggiungi strato', (e) => menu(e.currentTarget, POS.map(([k, t]) => ({ label: t, on: () => update((q) => { const ref = q.bars.layers.find((l) => l.pos === k) || q.bars.layers[0]; q.bars.layers.push(!q.bars.layers.some((l) => l.As > 0 || l.n > 0) ? { pos: k, n: null, phi: null, ...(k === 'y' ? { y: null } : {}), ...(q.shape.type === 'dt' && k !== 'side' ? { zone: 'ala' } : {}) } : k === 'side' ? { pos: k, n: 1, phi: 12 } : { pos: k, n: 2, phi: (ref && ref.phi) || 16, ...(k === 'y' ? { y: Math.round((q.shape.h || 500) / 2) } : {}), ...(q.shape.type === 'dt' ? { zone: 'ala' } : {}) }); }) }))), { icon: 'plus', quiet: true })] : null,
    b.mode === 'perimeter' ? sideRows(b.perimeter) : null,
    b.mode === 'ring' ? [row('Numero di barre', num(b.ring.n, set('bars.ring.n'), { int: true, min: 1, max: 80, step: 1, cls: ask('bars', b.ring.n) }), { key: 'n' }), row('Diametro', phiSelect(b.ring.phi, set('bars.ring.phi'), { cls: ask('bars', b.ring.phi) }), { sym: 'φ', unit: 'mm', key: 'f' }),
      lenRow('Distanza bordo–baricentro', b.ring.dc, set('bars.ring.dc'), { empty: null, hint: 'Se vuoto si ricava da copriferro, staffa e diametro.', key: 'dc' })] : null,
    b.mode === 'contour' ? [row('Diametro', phiSelect(b.contour.phi, set('bars.contour.phi'), { cls: ask('bars', b.contour.phi) }), { sym: 'φ', unit: 'mm', key: 'f' }), lenRow('Passo massimo', b.contour.step, set('bars.contour.step'), { min: 20, key: 's', cls: ask('bars', b.contour.step) })] : null,
    b.mode === 'free' ? h('div', { key: 'fr', onpaste: pasteInto((m, r) => { const v = numericRows(m, 3).map((q) => ({ x: q[0] * u.k, y: q[1] * u.k, phi: q[2] })); if (v.length) update((q) => { if (r === 0 && v.length > 1) q.bars.free = v; else q.bars.free.splice(r, v.length, ...v); }); }) }, grid({
      id: 'free', rows: b.free, cols: freeCols(), onSet: (r, k, v) => update((q) => { const o = q.bars.free[r]; if (k === 'A') { o.A = v; delete o.phi; } else if (k === 'phi') { o.phi = v; delete o.A; } else o[k] = v; }, `free${r}${k}`),
      onAdd: () => update((q) => { const l = q.bars.free[q.bars.free.length - 1]; q.bars.free.push(l ? { ...l } : { x: 0, y: 0, phi: 16 }); }), onRemove: (r) => update((q) => { q.bars.free.splice(r, 1); }), addLabel: 'Barra', empty: 'Aggiungi le barre qui, incollale da Excel (x, y, φ) o disegnale sulla sezione.', sel: S.pickBar, onSel: (i) => { S.pickBar = i; setPrefs(() => {}); },
    })) : null,
    s.opts.onlyBars ? null : lenRow('Copriferro netto', s.cover, set('cover'), { sym: 'c', hint: 'Distanza fra la superficie e la staffa', step: S.p.units === 'cm' ? 0.5 : 5, key: 'cov', cls: cx('cov', ask('cover', s.cover)) }));
}

/** Barre sui quattro lati: una colonna per lato. Sopra e sotto partono uguali; tolta la spunta hanno numero, spigoli e diametri propri. */
function sideRows(p) {
  const P = 'bars.perimeter.', low = P + 'low.', q = p.low;
  const top = { n: [p.nb, P + 'nb'], c: [p.phiC, P + 'phiC'], i: [p.phiB, P + 'phiB'], two: p.nb === 2 }, side = { n: [p.nh, P + 'nh'], c: null, i: [p.phiH, P + 'phiH'], two: p.nh === 2 };
  const cols = q ? [['Sopra', top, 'Lato superiore'], ['Sotto', { n: [q.n, low + 'n'], c: [q.phiC, low + 'phiC'], i: [q.phiB, low + 'phiB'], two: q.n === 2 }, 'Lato inferiore'], ['Fianchi', side, 'I due lati verticali, uguali fra loro']] : [['Sopra e sotto', top, 'Lati superiore e inferiore, uguali fra loro'], ['Fianchi', side, 'I due lati verticali, uguali fra loro']];
  const line = (t, u, title, f) => h('tr', { key: t, title }, h('th', null, t, u ? h('small', null, u) : null), cols.map(([name, c]) => h('td', { key: name }, f(c, `${t}, ${name.toLowerCase()}`))));
  return [h('table', { class: cx('runs sides', q && 'three'), key: 'sd' }, h('thead', null, h('tr', null, h('th', null, ''), cols.map(([t, , title]) => h('th', { key: t, class: 'end', title }, t)))), h('tbody', null,
    line('Barre', 'per lato', 'Quante barre su ogni lato, compresi gli spigoli', (c, l) => num(c.n[0], set(c.n[1]), { int: true, min: 2, max: 30, step: 1, label: l, cls: ask('bars', c.n[0]) })),
    line('Spigoli', 'φ', 'Diametro delle barre d’angolo', (c, l) => (c.c ? phiSelect(c.c[0], set(c.c[1]), { label: l, cls: ask('bars', c.c[0]) }) : h('output', { title: 'Sono quelli di sopra e di sotto' }, '–'))),
    line('Interne', 'φ', 'Diametro delle barre fra uno spigolo e l’altro', (c, l) => (c.two ? h('output', { title: 'Ci sono solo gli spigoli' }, '–') : phiSelect(c.i[0], set(c.i[1]), { label: l, cls: ask('bars', c.i[0]) }))))),
    check('Sopra e sotto uguali', !q, (v) => update((s) => { const o = s.bars.perimeter; o.low = v ? null : { ...lowSide(o) }; }), { key: 'lw', title: 'Togli la spunta per ferri diversi sopra e sotto, spigoli compresi: per esempio 4φ24 sopra e 5φ20 sotto' })];
}

// ---------------------------------------------------------------- staffe

/** Tratti dove servono le staffe e non ci sono: la casella del diametro va in evidenza. */
const lacking = () => { const R = part() === 'ele' ? result() : null; return R && !(R.todo && R.todo.length) ? lackTies(R).map((r) => r.key) : []; };

function stirrupPanel(s) {
  const lack = lacking(), miss = lack.length > 0;
  const st = s.stirrups, seis = isSeismic(s), g = s.shape, round = g.type === 'circ' || g.type === 'regpoly', per = s.bars.mode === 'perimeter', on = st.phi > 0, stp = S.p.units === 'cm' ? 1 : 10, runsOn = part() === 'ele' && hasRuns(s) && !seis;
  const ps = (v) => (v === null ? '…' : plain(v / unitOf().k, 1)), sum = hasRuns(s) ? runsOf(s).filter((q) => q.phi > 0).map((q) => `φ${q.phi}/${ps(q.s)}`).join(' · ') : on ? `φ${st.phi}/${ps(st.s)}${seis ? ` · φ${st.phi}/${ps(st.sc)}` : ''}` : miss ? 'servono, da inserire' : st.phi === null ? 'non inserite' : 'nessuna';
  return s.opts.onlyBars ? null : panel('stirrups', 'Staffe', sum,
    miss ? h('p', { class: 'want-t', key: 'wt' }, icon('warn', 14), h('span', null, 'Il calcestruzzo da solo non porta il taglio: scrivi qui le staffe.')) : null,
    runsOn ? null : row('Diametro', phiSelect(st.phi, set('stirrups.phi'), { none: true, cls: cx(ask('stirrups', st.phi), miss && 'q-stirrups want') }), { sym: 'φ', unit: 'mm', key: 'f' }),
    runsOn ? runRows(s, stp) : on ? [lenRow(seis ? 'Passo fuori dalle zone critiche' : 'Passo', st.s, set('stirrups.s'), { sym: 's', step: stp, key: 's', cls: ask('stirrups', st.s) }), seis ? lenRow('Passo in zona dissipativa', st.sc, set('stirrups.sc'), { sym: 's_{c}', step: stp, key: 'sc', cls: ask('stirrups', st.sc) }) : null,
      part() !== 'ele' && hasRuns(s) ? h('p', { class: 'hint', key: 'rh' }, 'Staffe a tratti: questi sono i dati del tratto centrale. Gli estremi si scrivono nella parte «Elementi».') : null,
      round ? (g.type === 'circ' ? check('A spirale', st.spiral, set('stirrups.spiral'), { key: 'sp' }) : null) : per ? [row('Legature sulle barre del lato b', num(st.tiesB, set('stirrups.tiesB'), { int: true, min: 0, max: 28, step: 1 }), { key: 'tb' }), row('Legature sulle barre del lato h', num(st.tiesH, set('stirrups.tiesH'), { int: true, min: 0, max: 28, step: 1 }), { key: 'th' })]
        : [row('Bracci verticali', num(st.legsY, set('stirrups.legsY'), { int: true, min: 2, max: 20, step: 1 }), { key: 'ly' }), row('Bracci orizzontali', num(st.legsX, set('stirrups.legsX'), { int: true, min: 2, max: 20, step: 1 }), { key: 'lx' })], hasRuns(s) && runsOn ? null : innerRow(s), part() === 'ele' && !seis ? runRows(s, stp) : null] : h('p', { class: 'hint' }, part() !== 'ele' ? 'Facoltative: alla flessione servono solo per mettere le barre al loro posto, dentro la staffa.' : miss ? 'Scegli il diametro: poi compaiono passo, bracci e tratti. Oppure premi «Inserisci le staffe» nei risultati.' : `Il taglio si verifica prima con il solo calcestruzzo: se non basta, qui lo vedi evidenziato e inserisci le staffe. ${s.opts.plate && s.member.type === 'trave' ? 'Con «Elemento a piastra» le staffe minime non sono richieste.' : 'Travi e pilastri vogliono comunque le staffe minime delle NTC.'}`));
}

/** Bracci oltre i due della staffa esterna: staffe chiuse interne o ganci. Una scelta sola per tutto l'elemento. */
function innerRow(s) {
  const per = s.bars.mode === 'perimeter', p = s.bars.perimeter, list = part() === 'ele' && hasRuns(s) && !isSeismic(s) ? runsOf(s) : [s.stirrups];
  if (['circ', 'regpoly', 'box'].includes(s.shape.type)) return null;
  const most = Math.max(...list.filter((r) => r.phi > 0).flatMap((r) => (per ? [Math.min(r.tiesB || 0, Math.max(p.nb, lowSide(p).n) - 2), Math.min(r.tiesH || 0, p.nh - 2)] : [(r.legsY || 2) - 2, (r.legsX || 2) - 2])), 0);
  if (most < 1) return null;
  if (most === 1) return h('p', { class: 'hint', key: 'in' }, per ? 'Una sola legatura è un gancio. Da due in su puoi scegliere anche la doppia staffa.' : 'Il terzo braccio è un gancio. Da quattro bracci puoi scegliere anche la doppia staffa.');
  return [h('div', { class: 'pick', key: 'in' }, h('span', { class: 'lab' }, per ? 'Legature' : 'Bracci interni'), seg(innerTies(s), [['staffa', 'Doppia staffa', 'Staffe chiuse dentro quella esterna, due bracci alla volta; se sono dispari quello di mezzo è un gancio'], ['ganci', 'Ganci', 'Un ferro dritto con un uncino a ogni estremo, uno per braccio']], set('stirrups.inner'), { cls: 'fill', title: 'Bracci interni delle staffe' }))];
}

/** Staffe diverse agli estremi e al centro: una colonna per tratto. Il centro usa i dati di s.stirrups. */
function runRows(s, stp) {
  const lack = lacking(), st = s.stirrups, r = st.runs, g = s.shape, n = runNames(s), round = g.type === 'circ' || g.type === 'regpoly', per = s.bars.mode === 'perimeter', col = s.member.type === 'pilastro';
  const box = check(col ? 'Staffe più fitte al piede e in testa' : 'Staffe più fitte agli estremi', !!r, (v) => update((q) => { q.stirrups.runs = v ? newRuns(q.stirrups) : null; if (!v) for (const l of q.loads) delete l.at; }), { key: 'rn', title: 'Divide l’elemento in tre tratti, ognuno con lunghezza, diametro, passo e bracci propri' });
  if (!r) return box;
  const list = r.same ? [['a', n.e], ['c', n.c]] : [['a', n.a], ['c', n.c], ['b', n.b]], mid = runsOf(s).find((q) => q.key === 'c').len, short = (t) => t.replace(/^Estremo /, '').replace(/^./, (c) => c.toUpperCase());
  const at = (k) => (k === 'c' ? st : r[k]), put = (k, f) => set(k === 'c' ? `stirrups.${f}` : `stirrups.runs.${k}.${f}`), line = (t, u, f) => h('tr', { key: t }, h('th', null, rich(t), u ? h('small', null, u) : null), list.map(([k, name]) => h('td', { key: k }, f(k, `${t}, ${name.toLowerCase()}`))));
  const count = (f, t, min, max) => line(t, '', (k, l) => num(at(k)[f], put(k, f), { int: true, min, max, step: 1, label: l }));
  return [box, h('table', { class: cx('runs', !r.same && 'three'), key: 'rt' }, h('thead', null, h('tr', null, h('th', null, ''), list.map(([k, t]) => h('th', { key: k, class: k === 'c' ? 'mid' : 'end' }, short(t))))), h('tbody', null,
    line('Lunghezza', 'm', (k, l) => (k === 'c' ? h('output', { title: 'Quello che resta fra i due estremi' }, mid > 0 ? fmt(mid / 1000, 2) : '–') : num(r[k].len, put(k, 'len'), { k: 1000, dec: 2, min: 10, step: 0.1, label: l, cls: ask('stirrups', r[k].len) }))),
    line('Diametro', 'mm', (k, l) => phiSelect(at(k).phi, put(k, 'phi'), { none: true, label: l, cls: cx(ask('stirrups', at(k).phi), lack.includes(k === 'a' && r.same ? 'e' : k) && 'q-stirrups want') })),
    line('Passo', lenUnit(), (k, l) => len(at(k).s, put(k, 's'), { step: stp, label: l, cls: ask('stirrups', at(k).s) })),
    round ? null : per ? [count('tiesB', 'Legature lato b', 0, 28), count('tiesH', 'Legature lato h', 0, 28)] : [count('legsY', 'Bracci verticali', 2, 20), count('legsX', 'Bracci orizzontali', 2, 20)])), innerRow(s),
    check(col ? 'Piede e testa uguali' : 'Estremi uguali', r.same, (v) => update((q) => { const o = q.stirrups.runs; o.same = v; if (!v) o.b = { ...o.a }; for (const l of q.loads) if (v ? /^[ab]$/.test(l.at) : l.at === 'e') { if (v) l.at = 'e'; else delete l.at; } }), { key: 'rs' })];
}

// ---------------------------------------------------------------- materiali

let matMore = false;
const more = (on, onset, l1 = 'Altri parametri', l2 = 'Nascondi parametri') => h('button', { type: 'button', class: 'link', 'aria-expanded': String(on), onclick: onset }, icon(on ? 'down' : 'right', 12), on ? l2 : l1);

function matPanel(s) {
  const c = s.concrete, a = s.steel, m = materialsOf(s), P = S.prefs;
  const cls = [{ group: 'NTC 2018', items: CONCRETE_CLASSES.map((q) => [q[0], q[0]]) }], own = P.concretes.map((q) => ['u:' + q.name, q.name]); if (own.length) cls.push({ group: 'Personali', items: own });
  const isOwn = P.concretes.some((q) => q.name === c.cls), known = CONCRETE_CLASSES.some((q) => q[0] === c.cls) || isOwn; if (!known) cls.unshift([c.cls, c.cls || 'Altro']);
  const st = [{ group: 'Attuali', items: STEEL_GRADES.filter((q) => q.group !== 'Esistenti').map((q) => [q.name, q.name]) }, { group: LOCK.existing ? `Strutture esistenti, ${SOON}` : 'Strutture esistenti', items: STEEL_GRADES.filter((q) => q.group === 'Esistenti').map((q) => [q.name, q.name, LOCK.existing]) }], ownS = P.steels.map((q) => ['u:' + q.name, q.name]); if (ownS.length) st.push({ group: 'Personali', items: ownS });
  const isOwnS = P.steels.some((q) => q.name === a.name), knownS = STEEL_GRADES.some((q) => q.name === a.name) || isOwnS; if (!knownS) st.unshift([a.name, a.name || 'Altro']);
  const conf = (o, k) => select(String(o.FC), [['1.35', 'LC1, FC 1,35'], ['1.2', 'LC2, FC 1,20'], ['1', 'LC3, FC 1,00']], (v) => set(k)(+v), { label: 'Livello di conoscenza' });
  const forced = (label, v, k, ph, key) => stressRow(label, v, set(k), { empty: null, min: 0, dec: 2, placeholder: ph, hint: 'Vuoto = calcolato', key });
  if (LOCK.existing && isExisting(s)) return panel('mat', 'Materiali', 'struttura esistente', h('div', { class: 'shut' }, icon('lock', 16), h('p', null, `Le strutture esistenti sono ${SOON}. I valori scritti restano nel progetto finché non scegli materiali nuovi.`)),
    btn('Usa materiali nuovi', () => update((q) => { q.concrete.existing = q.steel.existing = false; setConcreteClass(q.concrete, CONCRETE_CLASSES.some((x) => x[0] === q.concrete.cls) ? q.concrete.cls : 'C25/30'); setSteelGrade(q.steel, 'B450C'); }), { cls: 'q-mat', title: 'Passa a una classe di calcestruzzo delle NTC e a B450C' }));
  return panel('mat', 'Materiali', `${c.existing ? 'cls esistente' : c.cls}, ${a.name}`,
    h('div', { class: 'sub', key: 'c0' }, 'Calcestruzzo'),
    c.existing ? stressRow('Resistenza media in opera', c.fcm, set('concrete.fcm'), { min: 1, step: 1, dec: 1, sym: 'f_{cm}', key: 'fcm' })
      : row('Classe', select(isOwn ? 'u:' + c.cls : c.cls, cls, (v) => update((q) => { if (v.startsWith('u:')) { const o = P.concretes.find((x) => x.name === v.slice(2)); Object.assign(q.concrete, { cls: o.name, fck: o.fck, fcd: o.fcd ?? null, ec2: o.ec2 ?? null, ecu: o.ecu ?? null }); } else setConcreteClass(q.concrete, v); }), { label: 'Classe del calcestruzzo' }), { key: 'cls' }),
    c.existing ? row('Livello di conoscenza', conf(c, 'concrete.FC'), { key: 'cFC' }) : null,
    h('dl', { class: 'read', key: 'cr' }, [['f_{cd}', m.concrete.fcd, 2], ['f_{ctm}', m.concrete.fctm, 2], ['E_{cm}', m.concrete.Ecm, 0]].map(([k, v, d]) => [h('dt', null, rich(k)), h('dd', null, fS(v, d))]), h('dd', { class: 'u' }, UNIT.s)),
    h('div', { class: 'sub', key: 's0' }, 'Acciaio'),
    row('Tipo', select(isOwnS ? 'u:' + a.name : a.name, st, (v) => update((q) => { if (v.startsWith('u:')) { const o = P.steels.find((x) => x.name === v.slice(2)); Object.assign(q.steel, { name: o.name, fyk: o.fyk, ftk: o.ftk, euk: o.euk ?? 0.075, k: o.k ?? 1.15, fyd: null, eud: null }); } else setSteelGrade(q.steel, v); }), { label: "Tipo di acciaio" }), { key: 'gr' }),
    a.existing ? row('Livello di conoscenza', conf(a, 'steel.FC'), { key: 'sFC' }) : null,
    h('dl', { class: 'read', key: 'sr' }, [['f_{yk}', a.fyk, 0], ['f_{yd}', m.steel.fyd, 1], ['ε_{ud}', m.steel.eud * 100, 2]].map(([k, v, d], i) => [h('dt', null, rich(k)), h('dd', null, i === 2 ? fmt(v, d) + '%' : fS(v, d))]), h('dd', { class: 'u' }, UNIT.s)),
    h('div', { class: 'btnrow', key: 'mb' }, more(matMore, () => { matMore = !matMore; setPrefs(() => {}); }), h('button', { type: 'button', class: 'link', onclick: openMaterials }, icon('library', 12), 'Libreria')),
    matMore ? h('div', { class: 'more', key: 'mm' },
      LOCK.existing ? null : check('Calcestruzzo di struttura esistente', c.existing, set('concrete.existing')), LOCK.existing ? null : check('Acciaio di struttura esistente', a.existing, set('steel.existing')),
      c.existing ? null : stressRow('Resistenza caratteristica', c.fck, (v) => update((q) => { q.concrete.fck = v; if (CONCRETE_CLASSES.some((x) => x[0] === q.concrete.cls && x[1] !== v)) q.concrete.cls = 'Altro'; }, 'fck'), { min: 5, step: 1, dec: 1, sym: 'f_{ck}', key: 'fck' }),
      row('Coefficiente parziale', num(c.gammaC, set('concrete.gammaC'), { min: 1, max: 3, step: 0.1 }), { sym: 'γ_{c}', key: 'gc' }), c.existing ? null : row('Lunga durata', num(c.alphaCC, set('concrete.alphaCC'), { min: 0.5, max: 1, step: 0.05 }), { sym: 'α_{cc}', key: 'acc' }),
      forced('f_{cd} imposto', c.fcd, 'concrete.fcd', fS(m.concrete.fcd, 2), 'fcd'),
      row('ε_{c2} / ε_{cu}', h('span', { class: 'two' }, num(c.ec2 == null ? null : c.ec2 * 1e3, (v) => update((q) => { q.concrete.ec2 = v == null ? null : v / 1e3; }, 'ec2'), { empty: null, min: 0.5, max: 10, placeholder: fmt(m.concrete.ec2 * 1e3, 2) }), num(c.ecu == null ? null : c.ecu * 1e3, (v) => update((q) => { q.concrete.ecu = v == null ? null : v / 1e3; }, 'ecu'), { empty: null, min: 1, max: 40, placeholder: fmt(m.concrete.ecu * 1e3, 2) })), { unit: '‰', key: 'ec' }),
      h('hr', null),
      stressRow('Snervamento', a.fyk, set('steel.fyk'), { min: 50, step: 5, dec: 1, sym: 'f_{yk}', key: 'fyk' }), stressRow('Rottura', a.ftk, set('steel.ftk'), { min: 50, step: 5, dec: 1, sym: 'f_{tk}', key: 'ftk' }),
      row('Coefficiente parziale', num(a.gammaS, set('steel.gammaS'), { min: 1, max: 3, step: 0.05 }), { sym: 'γ_{s}', key: 'gs' }), stressRow('Modulo elastico', a.Es, set('steel.Es'), { min: 1000, step: 1000, dec: 0, sym: 'E_{s}', key: 'Es' }),
      forced('f_{yd} imposto', a.fyd, 'steel.fyd', fS(m.steel.fyd, 1), 'fyd'),
      row('Deformazione ultima', num(a.eud == null ? null : a.eud * 100, (v) => update((q) => { q.steel.eud = v == null ? null : v / 100; }, 'eud'), { empty: null, min: 0.1, max: 20, placeholder: fmt(m.steel.eud * 100, 2) }), { sym: 'ε_{ud}', unit: '%', key: 'eud' }),
      row('Legame', select(a.law, [['epp', 'Elastico-plastico'], ['bil', 'Con incrudimento']], set('steel.law')), { key: 'law' })) : null);
}

// ---------------------------------------------------------------- elemento

function memberPanel(s, R) {
  const m = s.member, col = m.type === 'pilastro', beam = m.type === 'trave', seis = isSeismic(s), mt = (k) => (v) => set('member.' + k)(v == null ? v : v), mm = { k: 1000, dec: 2, min: 0, step: 0.1 };
  const T = { trave: 'trave', pilastro: 'pilastro', generica: 'solo sezione' }, D = { statico: 'non sismica', ND: 'non dissipativa', B: 'CD"B"', A: 'CD"A"' };
  if (s.opts.onlyBars) return null;
  const ele = part() === 'ele';
  return panel('member', 'Elemento', T[m.type] + (ele && m.len > 0 ? `, L ${fmt(m.len / 1000, 2)} m` : '') + (m.type === 'generica' || LOCK.seismic ? '' : ', ' + D[m.cd]),
    seg(m.type, [['trave', 'Trave'], ['pilastro', 'Pilastro'], ['generica', 'Solo sezione']], set('member.type'), { cls: 'fill', title: 'Tipo di elemento' }),
    ele ? row(col ? 'Altezza del pilastro' : beam ? 'Lunghezza della trave' : 'Lunghezza', num(m.len, mt('len'), { ...mm, min: 100, cls: ask('len', m.len) }), { sym: 'L', unit: 'm', key: 'len', title: `Lunghezza netta, fra i fili degli appoggi: su questa si distribuiscono le staffe.${beam ? ' È la stessa della freccia, nella parte SLE.' : ''}` }) : null,
    h('p', { class: 'hint' }, { trave: 'Controlla i limiti normativi delle travi. La resistenza calcolata non cambia.', pilastro: 'Controlla i limiti normativi dei pilastri e confronta i momenti scritti con l’eccentricità minima: vale il caso peggiore. La resistenza calcolata non cambia.', generica: 'Resistenza della sezione senza il controllo dei limiti normativi.' }[m.type]),
    LOCK.seismic ? null : row('Comportamento sismico', select(m.cd, [['statico', 'Non sismica'], ['ND', 'Non dissipativo'], ['B', 'Dissipativo, CD"B"'], ['A', 'Dissipativo, CD"A"']], set('member.cd'), { label: 'Comportamento sismico' }), { key: 'cd', title: 'Con il comportamento non dissipativo la resistenza delle combinazioni SLV è quella al limite elastico (par. 7.4.1).' }),
    seis && m.type !== 'generica' ? [
      beam ? check('Sezione in zona dissipativa', m.zone, set('member.zone'), { key: 'zo' }) : LOCK.ductility ? null : check('Sezione alla base del pilastro', m.base, set('member.base'), { key: 'ba', title: 'Alla base si verifica anche la duttilità in curvatura.' }),
      beam && LOCK.capacity ? null : row('Luce libera', num(m.lp, mt('lp'), mm), { sym: 'l_{p}', unit: 'm', key: 'lp', title: 'Distanza fra le cerniere: per la lunghezza della zona dissipativa e l’eccentricità minima' }),
      LOCK.capacity ? null : beam ? row('Taglio per carichi verticali', num(m.Vg, set('member.Vg'), { k: UNIT.kF, min: 0, step: UNIT.dF ? 500 : 5, dec: 1 }), { sym: 'V_{G}', unit: UNIT.f, key: 'Vg', title: 'Taglio all’estremità della trave semplicemente appoggiata, con i carichi della combinazione sismica' }) : check('Mensola (una sola cerniera)', m.cantilever, set('member.cantilever'), { key: 'ca' }),
      col && m.base && !LOCK.ductility ? [row('Fattore di comportamento', num(m.q0, set('member.q0'), { min: 1, max: 10, step: 0.1 }), { sym: 'q_{0}', key: 'q0' }), row('T_{1} e T_{C}', h('span', { class: 'two' }, num(m.T1, set('member.T1'), { empty: null, min: 0, max: 10, placeholder: '–' }), num(m.TC, set('member.TC'), { empty: null, min: 0, max: 10, placeholder: '–' })), { unit: 's', title: 'Servono solo se il periodo è minore di TC', key: 'T1' })] : null] : null,
    beam || (LOCK.slender && !col) ? null : [
      row(LOCK.slender ? 'Altezza libera di inflessione' : 'Lunghezza libera', h('span', { class: 'two' }, num(m.L0x, mt('L0x'), { ...mm, label: 'l0 attorno a x' }), num(m.L0y, mt('L0y'), { ...mm, label: 'l0 attorno a y' })), { sym: 'l_{0x}, l_{0y}', unit: 'm', key: 'L0', title: LOCK.slender ? 'Attorno a x e a y. Serve per l’eccentricità minima dei pilastri compressi: l0/200 e almeno 20 mm (par. 4.1.2.3.4.2)' : 'Lunghezze libere di inflessione attorno a x e a y; zero = snellezza trascurata' }),
      !LOCK.slender && (m.L0x > 0 || m.L0y > 0) ? [row('Secondo ordine', select(m.second, [['curvatura', 'Curvatura nominale'], ['colonna', 'Colonna modello'], ['no', 'Solo controllo di λ']], set('member.second')), { key: 'se' }), m.second === 'curvatura' ? row('Viscosità efficace', num(m.phiEf, set('member.phiEf'), { min: 0, max: 5, step: 0.1 }), { sym: 'φ_{ef}', key: 'ph' }) : null] : null]);
}

// ---------------------------------------------------------------- freccia

/** Usi piu' comuni e coefficiente ψ2, Tab. 2.5.I. */
const USES = [['0.3', 'Abitazioni, uffici'], ['0.6', 'Negozi, scuole, auto'], ['0.8', 'Magazzini, archivi'], ['0', 'Copertura, vento, neve'], ['0.2', 'Neve oltre 1000 m']];
/** Dai risultati o dalla scheda: mette la spunta e porta al primo dato da scrivere, la lunghezza o un carico. */
act.askDeflection = () => { if (!section().member.defl) update((p) => { p.member.defl = newDeflection(); }); goTo(section().member.len === null ? 'len' : 'defl'); };
/** Parte SLE. Carichi e vincoli della freccia: hanno senso solo per una trave, e non cambiano le sollecitazioni della tabella. */
function deflectionPanel(s, R) {
  if (s.opts.onlyBars || s.tendons.length) return null;
  if (!canDeflect(s)) return panel('defl', 'Freccia', 'solo per le travi', h('p', { class: 'hint', key: 'h0' }, `La freccia si calcola per le travi${s.member.type === 'pilastro' ? ', questo è un pilastro' : ''}. Il tipo si cambia nel riquadro «Elemento», nelle altre due parti.`));
  const d = s.member.defl, D = R && R.defl, wait = deflectionTodo(s), L = s.member.len, q = D && !D.todo ? R.all.filter((c) => c.group === 'defl' && c.id !== 'fss').reduce((b, c) => (!b || c.ratio > b.ratio ? c : b), null) : null, me = d && d.ends === 'me', f = (k) => set('member.defl.' + k);
  const load = (k, label, sym, title) => row(label, num(d[k], f(k), { k: UNIT.kF, empty: null, min: 0, step: UNIT.dF ? 50 : 0.5, dec: UNIT.dF ? 0 : 2, cls: cx(k === 'g1' && 'q-defl', wait === 'load' && 'need') }), { sym, unit: `${UNIT.f}/m`, key: k, title });
  return panel('defl', 'Freccia', !d ? 'non richiesta' : wait === 'len' ? 'lunghezza da scrivere' : wait ? 'carichi da scrivere' : q ? valueText(q) : '',
    check('Verifica la freccia', !!d, (v) => update((p) => { p.member.defl = v ? newDeflection() : null; }), { key: 'on', title: 'Deformazione in esercizio: Circolare 7/2019, C4.1.2.2.2' }),
    !d ? h('p', { class: 'hint', key: 'h0' }, 'Scrivi carico e vincoli della trave: momenti, fessure e deformata li calcola il programma.') : [
      row('Lunghezza della trave', num(L, set('member.len'), { k: 1000, dec: 2, min: 100, step: 0.1, cls: L === null ? cx('q-len', wait === 'len' && 'need') : '' }), { sym: 'L', unit: 'm', key: 'len', title: 'Lunghezza netta, fra i fili degli appoggi: è la stessa della parte «Elementi»' }),
      row('Vincoli', select(d.ends, ENDS, f('ends'), { label: 'Vincoli della trave' }), { key: 'en', wide: true }),
      row(me ? 'Lunghezza dello sbalzo' : 'Luce di calcolo', num(d.span, f('span'), { k: 1000, dec: 2, min: 100, step: 0.1, empty: null, placeholder: L > 0 ? fmt(L / 1000, 2) : '' }), { unit: 'm', key: 'sp', title: 'Vuoto = la lunghezza scritta sopra. Se vuoi la distanza fra gli assi degli appoggi scrivila qui: la freccia cresce con la quarta potenza della luce' }),
      h('h3', { class: 'sub', key: 's1' }, 'Carichi al metro, senza coefficienti'),
      check(`Aggiungi il peso proprio${D && D.p.self ? `: ${perMetre(D.p.self)}` : ''}`, d.self, f('self'), { key: 'se', title: `Area della sezione per ${fF(CONCRETE_WEIGHT, 0)} ${UNIT.f}/m³. Se la sezione è la parte di un solaio già compresa nei carichi, togli la spunta` }),
      load('g1', 'Permanenti strutturali', 'g_{1}', 'Per esempio il solaio portato dalla trave. Il peso della trave è a parte'), load('g2', 'Permanenti portati', 'g_{2}', 'Massetti, pavimenti, tramezzi, intonaci'), load('q', 'Variabili', 'q', 'Valore caratteristico, senza coefficienti'),
      row('Uso', select(USES.some(([v]) => +v === d.psi) ? String(d.psi) : '', [...(USES.some(([v]) => +v === d.psi) ? [] : [['', 'Altro']]), ...USES], (v) => { if (v !== '') f('psi')(+v); }, { label: 'Uso della costruzione' }), { key: 'us', title: 'Sceglie il coefficiente ψ2 della Tab. 2.5.I. Auto fino a 30 kN; per quelle più pesanti ψ2 = 0,3' }),
      row('Quota che resta nel tempo', num(d.psi, f('psi'), { min: 0, max: 1, step: 0.1, dec: 2 }), { sym: 'ψ_{2}', key: 'ps', title: 'Parte dei carichi variabili che conta nella combinazione quasi permanente' }),
      check('Sopra o sotto ci sono tramezzi o finiture che si possono lesionare (L/500)', d.walls, f('walls'), { key: 'wa', title: 'Aggiunge la verifica della freccia che nasce dopo la loro costruzione: al più 1/500 della luce' }),
      me ? check('Nel limite usa il doppio dello sbalzo', d.twice, f('twice'), { key: 'tw', title: 'Le NTC contano il doppio dello sbalzo per le mensole in acciaio e in legno; per il calcestruzzo non lo dicono. Senza la spunta il limite è più severo' }) : null,
      h('p', { class: 'hint', key: 'h1' }, 'Servono solo per la freccia. Per tensioni e fessure scrivi le sollecitazioni di esercizio nella tabella in basso.')]);
}

// ---------------------------------------------------------------- criteri di calcolo

/** Sole barre senza calcestruzzo; tornando indietro senza un contorno si riparte da un rettangolo da misurare. */
const setOnlyBars = (v) => update((q) => { if (v && !shapeErrors(q).length && q.bars.mode !== 'free') { q.bars.free = toFreeBars(q, sectionContours(q)); q.bars.mode = 'free'; } else if (v && unfinished(q.shape)) { q.shape = { type: 'poly', contours: [] }; q.bars.mode = 'free'; } q.opts.onlyBars = v; if (!v && q.shape.type === 'poly' && !q.shape.contours.some((c) => c.length >= 3)) q.shape = blankShape('rect'); });

/** Dati che valgono nelle due parti: punto a cui si riferiscono i momenti, ambiente, area netta. */
const refRow = (o) => [row('Momenti riferiti a', select(o.ref, [['baricentro', 'Baricentro'], ['centro', 'Centro del rettangolo'], ['coord', 'Coordinate']], set('opts.ref')), { key: 'rf' }),
  o.ref === 'coord' ? row('Punto x, y', h('span', { class: 'two' }, len(o.xN, set('opts.xN'), { min: null }), len(o.yN, set('opts.yN'), { min: null })), { unit: lenUnit(), key: 'xy' }) : null];
const envRow = (o, title) => row('Condizioni ambientali', select(o.env, [['ordinarie', 'Ordinarie'], ['aggressive', 'Aggressive'], ['molto aggressive', 'Molto aggressive']], set('opts.env')), { key: 'en', title });
const netRow = (o) => check("Togli dal calcestruzzo l'area delle barre", o.net, set('opts.net'), { key: 'ne', title: "Più preciso: le barre compresse occupano posto nel calcestruzzo. Senza questa opzione l'area è lorda, come nelle formule usuali." });

/** Parte SLE: come si calcolano tensioni, fessure e curvatura. */
function servicePanel(s, R) {
  const o = s.opts, two = o.nMode === 'durata', g = two && R && R.stages && R.stages.length > 1 ? R.stages : null, lt = R && R.long;
  if (o.onlyBars) return null;
  return panel('sle', 'Criteri di esercizio', `n = ${g ? g.map((q) => fmt(q.n, 1)).join(' e ') : plain(o.nHom, 1)}, ${o.env}`,
    envRow(o, 'Decidono l’apertura massima delle fessure (Tab. 4.1.IV)'),
    h('h3', { class: 'sub', key: 's1' }, 'Tensioni e fessure'),
    row('Calcolo delle tensioni', select(o.nMode, [['unico', 'Un solo calcolo'], ['durata', 'Breve e lungo']], set('opts.nMode')), { key: 'nm', title: 'Breve e lungo = due calcoli, a breve e a lungo termine, con la viscosità delle NTC. Un solo calcolo con n = 15 è ammesso dalla Circolare (C4.1.2.2.5), ma di solito dà tensioni più basse nel calcestruzzo.' }),
    two ? null : row('Coefficiente di omogeneizzazione', num(o.nHom, set('opts.nHom'), { min: 1, max: 100, step: 1 }), { sym: 'n', key: 'n' }),
    s.tendons.length ? row('Omogeneizzazione dei cavi', num(o.nP, set('opts.nP'), { min: 0, max: 100, step: 1 }), { sym: 'n_{p}', key: 'np' }) : null,
    two ? null : row('Durata del carico', select(String(o.kt), [['0.4', 'Lunga, kt = 0,4'], ['0.6', 'Breve, kt = 0,6']], (v) => set('opts.kt')(+v)), { key: 'kt', title: 'Per il calcolo delle fessure' }),
    s.tendons.length ? null : check('Fessure secondo NTC e Circolare', o.crackNtc, set('opts.crackNtc'), { key: 'cn', title: 'Con la spunta: soglia di fessurazione con la sezione omogeneizzata (par. 4.1.2.2.4.5) e αe = Es/Ecm (Circolare). Senza: soglia con il solo calcestruzzo e αe = n, come in alcuni testi.' }),
    s.tendons.length || o.crackNtc ? null : h('p', { class: 'hint', key: 'cnh' }, rich('Metodo semplificato: soglia di fessurazione con il solo calcestruzzo, α_{e} = n nel calcolo delle fessure. Serve per confronto: la norma chiede la sezione omogeneizzata.')),
    check('Calcestruzzo reagente a trazione', o.tension, set('opts.tension'), { key: 'te', title: 'Per le sole tensioni. La Circolare (C4.1.2.2.5) chiede di trascurare la trazione nel calcestruzzo: le fessure si calcolano sempre così.' }),
    h('h3', { class: 'sub', key: 's2' }, 'Lungo termine'),
    row('Umidità dell’aria', select(String(o.rh), [['75', '75%, all’esterno'], ['55', '55%, all’interno']], (v) => set('opts.rh')(+v)), { key: 'rh' }),
    row('Età al primo carico', select(String(o.t0), CREEP_T.map((t) => [String(t), t === 60 ? '60 giorni o più' : `${t} giorni`]), (v) => set('opts.t0')(+v)), { sym: 't_{0}', key: 't0' }),
    row('Viscosità secondo', select(o.phiFrom, [['tab', 'Tabelle NTC'], ['cls', 'Classe del cls']], set('opts.phiFrom'), { disabled: o.phiC != null }), { key: 'ff', title: o.phiC != null ? 'Vale il valore di φ scritto sotto: cancellalo per scegliere' : 'Tabelle NTC = 11.2.VI e 11.2.VII, uguali per tutte le classi. Classe del cls = formula che tiene conto anche della resistenza del calcestruzzo: le NTC (11.2.10.7) ammettono valutazioni più precise delle tabelle' }),
    row('Viscosità', num(o.phiC, set('opts.phiC'), { empty: null, min: 0, max: 8, step: 0.1, placeholder: lt ? fmt(lt.phi, 2) : '' }), { sym: 'φ', key: 'fi', title: `Vuoto = ${o.phiFrom === 'cls' ? 'dalla formula con la classe del calcestruzzo' : 'dalle tabelle 11.2.VI e 11.2.VII delle NTC'}` }),
    lt && lt.creep ? h('p', { class: 'hint', key: 'fih' }, rich(creepText(lt))) : null,
    row('Ritiro', num(o.eshC, set('opts.eshC'), { empty: null, k: 1e-3, min: 0, max: 2e-3, step: 0.05, placeholder: lt ? fmt(lt.sh.total * 1e3, 2) : '' }), { sym: 'ε_{cs}', unit: '‰', key: 'cs', title: 'Accorciamento a tempo infinito. Vuoto = dalle tabelle 11.2.Va e 11.2.Vb delle NTC; 0 = ritiro escluso' }),
    h('h3', { class: 'sub', key: 's3' }, 'Altri dati'),
    stressRow('Acciaio in esercizio', o.EsE, set('opts.EsE'), { min: 100000, max: 220000, step: 1000, dec: 0, sym: 'E_{s}', key: 'ee', hint: '210000 MPa: è il valore che la Circolare indica per le tensioni di esercizio (C4.1.2.2.5)' }),
    refRow(o),
    row('Coefficiente sulle azioni', num(o.gammaQ, set('opts.gammaQ'), { min: 1, max: 2, step: 0.05 }), { sym: 'γ_{Q}', key: 'gq', title: 'Solo per creare combinazioni rare dalle SLU, come prima stima' }),
    netRow(o));
}

function calcPanel(s) {
  const o = s.opts;
  return panel('calc', 'Criteri di calcolo', `condizioni ${o.env}`,
    refRow(o),
    row('Percorso di carico', select(o.path, [['N', 'N costante'], ['e', 'Eccentricità costante']], set('opts.path')), { key: 'pa', title: 'Come crescono le sollecitazioni fino al dominio' }),
    envRow(o, 'Per il copriferro minimo'),
    part() !== 'ele' ? null : row('cot θ minima e massima', h('span', { class: 'two' }, num(o.cotMin, set('opts.cotMin'), { min: 1, max: 2.5, step: 0.1 }), num(o.cotMax, set('opts.cotMax'), { min: 1, max: 2.5, step: 0.1 })), { key: 'ct' }),
    row('Aggregato massimo', num(o.dg, set('opts.dg'), { min: 4, max: 60, step: 1, dec: 0 }), { sym: 'd_{g}', unit: 'mm', key: 'dg' }),
    part() !== 'ele' ? null : h('p', { class: 'hint', key: 'sh' }, 'Per l’aumento del momento dovuto al taglio [4.1.30] scegli in ogni combinazione, nella tabella in basso, se il momento è il massimo dell’elemento o di una sezione intermedia.'), check('Controlla i limiti normativi', o.details, set('opts.details'), { key: 'de', title: 'Armature minime e massime, interferro, copriferro, staffe, dimensioni. Non cambiano la resistenza calcolata: quelli non rispettati sono elencati a parte, con il paragrafo.' }),
    o.details ? [
      row('Vita nominale', select(String(o.life), [['50', '50 anni'], ['100', '100 anni']], (v) => set('opts.life')(+v)), { key: 'vn', title: 'Per il copriferro minimo: con 100 anni la Circolare chiede 10 mm in più' }),
      row('Tolleranza di posa', num(o.coverTol, set('opts.coverTol'), { min: 0, max: 20, step: 1, dec: 0 }), { unit: 'mm', key: 'tp', title: 'Si aggiunge al copriferro minimo: 10 mm o meno (Circolare 7/2019, C4.1.6.1.3)' }),
      check('Elemento a piastra (soletta, sbalzo pieno, parete)', o.plate, set('opts.plate'), { key: 'pi', title: 'Copriferro minimo della colonna «elementi a piastra» della Tabella C4.1.IV e nessuna staffa minima da trave' }),
      o.plate ? h('p', { class: 'hint', key: 'ph' }, 'Può rientrarci anche lo sbalzo a soletta piena, per esempio un balcone. Se il solo calcestruzzo porta il taglio e i carichi si ripartiscono in senso trasversale, le staffe minime si possono omettere (NTC 4.1.2.3.5.1). Una trave a sbalzo le vuole sempre.') : null,
    ] : null,
    netRow(o),
    LOCK.onlyBars ? null : check('Solo barre, senza calcestruzzo (pali)', o.onlyBars, setOnlyBars, { key: 'ob' }));
}

// ---------------------------------------------------------------- cavi

function tendonPanel(s) {
  const t = s.tendonSteel, u = unitOf();
  if (s.opts.onlyBars || (LOCK.prestress && !s.tendons.length)) return null;
  if (LOCK.prestress) return panel('tendons', 'Precompressione', `${s.tendons.length} cavi`, h('div', { class: 'shut' }, icon('lock', 16), h('p', null, `La precompressione è ${SOON}. I cavi restano nel progetto finché non li togli.`)),
    btn('Togli i cavi', () => update((q) => { q.tendons = []; }), { cls: 'q-tendons', title: 'Lascia solo le barre: si può annullare con Ctrl+Z' }));
  return panel('tendons', 'Precompressione', s.tendons.length ? `${s.tendons.length} cavi` : 'nessun cavo',
    h('div', { onpaste: pasteInto((m) => { const v = numericRows(m, 4).map((q) => ({ x: q[0] * u.k, y: q[1] * u.k, A: q[2], sp: q[3] })); if (v.length) update((q) => { q.tendons = v; }); }) }, grid({
      id: 'tend', rows: s.tendons, cols: [{ key: 'x', label: 'x', unit: lenUnit(), k: u.k }, { key: 'y', label: 'y', unit: lenUnit(), k: u.k }, { key: 'A', label: 'A_{p}', unit: 'mm^{2}', dec: 1, min: 0 }, { key: 'sp', label: 'σ_{p}', unit: UNIT.s, k: UNIT.kS, dec: 0, min: 0 }],
      onSet: (r, k, v) => update((q) => { q.tendons[r][k] = v; }, `ten${r}${k}`), onAdd: () => update((q) => { const l = q.tendons[q.tendons.length - 1]; q.tendons.push(l ? { ...l, x: l.x + 50 } : { x: 0, y: 0, A: 139, sp: 1000 }); }), onRemove: (r) => update((q) => { q.tendons.splice(r, 1); }), addLabel: 'Cavo',
      empty: "Cavi aderenti: area e tensione dopo le cadute, a calcestruzzo decompresso.",
    })),
    s.tendons.length ? [stressRow('Tensione caratteristica', t.fyk, set('tendonSteel.fyk'), { min: 100, step: 10, dec: 0, sym: 'f_{p(0,1)k}', key: 'fp' }), row('Coefficiente parziale', num(t.gammaS, set('tendonSteel.gammaS'), { min: 1, max: 3, step: 0.05 }), { sym: 'γ_{s}', key: 'gp' }), stressRow('Modulo elastico', t.Es, set('tendonSteel.Es'), { min: 1000, step: 1000, dec: 0, sym: 'E_{p}', key: 'Ep' }),
      row('Deformazione ultima', num(t.eud * 100, (v) => update((q) => { q.tendonSteel.eud = v / 100; }, 'peud'), { min: 0.1, max: 10 }), { sym: 'ε_{ud}', unit: '%', key: 'eu', title: 'Oltre la decompressione' })] : null);
}

export function Panels() {
  const s = section(), R = result(), t = R && R.todo ? R.todo[0] : todo(scoped(s, part()))[0], shut = LOCK.onlyBars && s.opts.onlyBars;
  next = t ? t.id : null;
  const later = part() === 'ele' ? [...ELEMENTS.map((q) => [q, q]), ...LOCKED] : LOCKED;
  return h('aside', { class: 'left', 'aria-label': 'Dati della sezione' }, shut ? panel('only', 'Solo barre', SOON, h('div', { class: 'shut' }, icon('lock', 16), h('p', null, `I gruppi di sole barre e i pali sono ${SOON}. I dati restano nel progetto.`)), btn('Passa a una sezione in calcestruzzo', () => setOnlyBars(false), { cls: 'q-only', title: 'Le barre restano; la forma è da scrivere. Si può annullare con Ctrl+Z' })) : null,
    // nella parte Elementi vengono prima i dati dell'elemento; la sezione e' quella delle altre parti
    part() === 'ele' ? [memberPanel(s, R), stirrupPanel(s), kindPanel(s, R), shapePanel(s), barsPanel(s, R)] : [kindPanel(s, R), shapePanel(s), barsPanel(s, R), stirrupPanel(s)], s.opts.onlyBars ? null : matPanel(s), part() === 'sle' ? [deflectionPanel(s, R), servicePanel(s, R)] : part() === 'ele' ? calcPanel(s) : [memberPanel(s, R), calcPanel(s)], tendonPanel(s), later.length ? h('section', { class: 'later', key: 'later', 'aria-label': SOON }, h('h2', null, icon('lock', 14), 'In via di sviluppo'), h('ul', null, later.map(([k, q]) => h('li', { key: k }, q)))) : null);
}
