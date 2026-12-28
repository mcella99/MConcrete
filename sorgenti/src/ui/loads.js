// Tabella delle sollecitazioni: una riga per combinazione, con il coefficiente calcolato subito.

import { h, rich } from './vdom.js';
import { S, section, result, update, touch, setPrefs, redraw, act, part } from './store.js';
import { btn, select, num, menu, icon, toast, cx } from './controls.js';
import { cellKeys, focusCell } from './grid.js';
import { LOAD_TYPES, KINDS, kindOf, usedLoads, widenKind } from '../app/model.js';
import { splitTable, loadsFromTable, loadsFromCells, unknownHeader, HEADER_HELP } from '../app/loadtable.js';
import { LOCK, PARTS, SHEAR, SOON, isShut, partOf } from '../app/scope.js';
import { fmt } from '../app/format.js';
import { UNIT, fF } from '../app/units.js';
import { isBlank as isEmpty } from '../app/explain.js';
import { tabNow, openTab } from './views.js';

const PAGE = 200, ui = { page: 0, sort: false, rows: [] };
const FAMILY = [['Stato limite ultimo', (k) => LOAD_TYPES[k].uls && k !== 'SLV'], ['Sismica', (k) => k === 'SLV']];
const nameOf = (p) => PARTS.find(([k]) => k === p)[1];
/** Tipi di combinazione della parte aperta; quelli chiusi si vedono con il lucchetto. */
const typesOf = (p) => (p === 'sle' ? Object.keys(LOAD_TYPES).filter((k) => !LOAD_TYPES[k].uls).map((k) => [k, LOAD_TYPES[k].label]) : FAMILY.map(([t, has]) => { const keys = Object.keys(LOAD_TYPES).filter(has), shut = isShut({ type: keys[0] }); return { group: shut ? `${t}, ${SOON}` : t, items: keys.map((k) => [k, LOAD_TYPES[k].label, shut]) }; }));
const SLE = ['RARA', 'FREQ', 'QP'];
/** Tipo di una combinazione nuova: come l'ultima della parte; nell'esercizio il primo che manca. */
const nextType = (list, p) => { const own = list.filter((l) => partOf(l) === p && !isShut(l)); if (p === 'slu') return own.length ? own[own.length - 1].type : 'SLU'; return SLE.find((k) => !own.some((l) => l.type === k)) || own[own.length - 1].type; };
const firstType = (p) => (p === 'sle' ? 'RARA' : 'SLU');
const ACT = [['N', 'N', 'f', 'Sforzo normale, positivo di compressione'], ['Mx', 'M_{x}', 'm', 'Positivo se comprime il lembo superiore'], ['My', 'M_{y}', 'm', 'Positivo se comprime il lembo destro'], ['Vy', 'V_{y}', 'f', 'Taglio verticale'], ['Vx', 'V_{x}', 'f', 'Taglio orizzontale'], ['T', 'T', 'm', 'Momento torcente']];
const blank = (type = 'SLU') => ({ name: '', type, N: 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0 });

/** Numera le combinazioni senza nome. */
function autoName(list, l) { if (l.name) return l; let n = 1; const used = new Set(list.map((q) => q.name)); const base = LOAD_TYPES[l.type].label; while (used.has(`${base} ${n}`)) n++; l.name = `${base} ${n}`; return l; }

/** Indici delle combinazioni di una parte, nell'ordine in cui sono scritte. */
const indexes = (s, p = part()) => s.loads.map((l, i) => i).filter((i) => partOf(s.loads[i]) === p);

/** Aggiunge combinazioni vuote alla parte aperta; types = i loro tipi, di norma uno solo. */
export function addLoad(types = null) {
  update((s) => {
    const n = s.loads.length; for (const k of types || [nextType(s.loads, part())]) s.loads.push(autoName(s.loads, blank(k)));
    s.sel = n; ui.page = Math.floor((indexes(s).length - 1) / PAGE);
  });
}
/** Se le combinazioni nuove hanno componenti che il tipo non prevede, il tipo si allarga; restituisce la frase che lo dice. */
const widen = (s, list) => (widenKind(s, list) ? `Il tipo di verifica ora è «${KINDS[s.kind].label}», perché i dati contengono ${KINDS[s.kind].use.map((c) => (c === 'M' ? 'M' + s.axis : c)).join(', ').replace(/, (?=[^,]*$)/, ' e ')}.` : '');
/** Con quali unita' e' stata letta una tabella: un errore qui cambia tutto, quindi si dice sempre. */
const unitsRead = (info) => (info.units && info.units.length ? `Unità lette nella tabella: ${info.units.join(', ')}.` : `Numeri letti in ${UNIT.f} e ${UNIT.m}, le unità scelte in alto.`);
/** Aggiunge o sostituisce combinazioni lette da una tabella. */
export function mergeLoads(list, replace = false, info = {}) {
  if (!list.length) return;
  let more = ''; const now = part(), full = list.map((q) => ({ ...blank(firstType(now)), ...q })), other = full.filter((l) => partOf(l) !== now).length;
  update((s) => {
    // si sostituiscono solo le parti presenti nei dati nuovi, oppure ancora vuote
    const out = ['slu', 'sle'].filter((p) => full.some((l) => partOf(l) === p) && (replace || s.loads.filter((l) => partOf(l) === p).every(isEmpty)));
    s.loads = s.loads.filter((l) => !out.includes(partOf(l)));
    const add = full.map((q) => { const l = autoName(s.loads, q); s.loads.push(l); return l; }), first = add.find((l) => partOf(l) === now);
    s.sel = first ? s.loads.indexOf(first) : Math.min(s.sel, s.loads.length - 1); more = widen(s, add);
  });
  const where = other ? `${other === list.length ? 'Sono' : `${fmt(other, 0)} ${other === 1 ? 'è' : 'sono'}`} nella parte «${nameOf(now === 'slu' ? 'sle' : 'slu')}».` : '';
  toast([list.length === 1 ? 'Una combinazione aggiunta.' : `${fmt(list.length, 0)} combinazioni aggiunte.`, unitsRead(info), where, more].filter(Boolean).join(' '), { time: 7000 });
}

function onPaste(e) {
  const t = e.clipboardData && e.clipboardData.getData('text/plain');
  if (!t || !/[\t\n;]/.test(t.trim())) return;
  e.preventDefault();
  const m = splitTable(t), info = {}, head = loadsFromTable(m, info);
  if (head) { mergeLoads(head, true, info); return; }
  if (unknownHeader(m)) { toast(HEADER_HELP, { error: true, time: 7000 }); return; }
  const el = e.target.closest('[data-cell]'), [, r, c] = el ? el.dataset.cell.split(':').map(Number) : [0, 0, 2], list = loadsFromCells(m, c);
  let more = '';
  update((s) => {
    // le righe sono quelle che si vedono; quelle in piu' prendono il tipo della prima
    const at = ui.rows.map((i) => s.loads[i]), like = at[r] && !isShut(at[r]) ? at[r].type : firstType(part());
    const hit = list.map((q, i) => { if (at[r + i]) return Object.assign(at[r + i], q); const l = autoName(s.loads, { ...blank(like), ...q }); s.loads.push(l); return l; });
    // contano solo le componenti appena incollate, non quelle rimaste escluse da prima
    if (kindOf(s).off.some((k) => list.some((q) => q[k]))) more = widen(s, hit);
  });
  if (more) toast(more, { time: 7000 });
}

/** Sollecitazioni di esercizio dalle ultime e viceversa, dividendo o moltiplicando per γQ. */
function convert(toSle) {
  const s = section(), g = s.opts.gammaQ, src = usedLoads(s).filter((l) => (toSle ? l.type === 'SLU' : l.type === 'RARA') && !isEmpty(l));
  if (!src.length) { toast(toSle ? 'Non ci sono combinazioni SLU da convertire.' : 'Non ci sono combinazioni rare da convertire.', { error: true }); return; }
  const f = toSle ? 1 / g : g, r = (v) => Math.round(v * f * 100) / 100;
  update((q) => { for (const l of src) { const n = { ...blank(toSle ? 'RARA' : 'SLU'), name: `${l.name || 'Comb.'} ${toSle ? '÷' : '×'} ${fmt(g, 2)}` }; for (const k of ['N', 'Mx', 'My', 'Vy', 'Vx', 'T']) n[k] = r(l[k]); q.loads.push(n); } });
}

function ratioCell(L, wait) {
  if (!L && wait) return h('span', { class: 'rt none', title: 'Il coefficiente compare quando la sezione è completa' }, '–');
  if (!L) return h('span', { class: 'rt' }, '…');
  if (isShut(L.load)) return h('span', { class: 'rt none', title: `Combinazione sismica: ${SOON}` }, icon('lock', 12));
  if (!L.items.length) return h('span', { class: 'rt none', title: 'Nessuna verifica per questa combinazione' }, L.el && !L.el.ok ? 'non in equilibrio' : '–');
  if (isEmpty(L.load)) return h('span', { class: 'rt none', title: 'Il coefficiente compare quando scrivi le sollecitazioni' }, '–');
  const v = L.ratio, w = Math.min(1, v) * 100;
  return h('span', { class: cx('rt', L.ok ? 'ok' : 'bad'), title: L.ok ? 'Verificata' : 'Non verificata' }, h('span', { class: 'bar' }, h('i', { style: { width: w.toFixed(1) + '%' } })), h('b', null, v > 99 ? '> 99' : fmt(v, 2)), icon(L.ok ? 'check' : 'close', 12));
}

/** In kg i numeri convertiti hanno molte cifre: da 100 basta un decimale, da 1000 nessuno. Quello scritto a mano resta com'e'; nei dati non si arrotonda mai. */
const decOf = (v) => { const q = Math.abs(v / UNIT.kF), typed = Math.abs(q * 1e3 - Math.round(q * 1e3)) < 1e-5; return !UNIT.dF || typed || q < 100 ? 3 : q < 1000 ? 1 : 0; };
const COLH = [['name', 'Combinazione'], ['type', 'Tipo']];
/** Che cosa scrivere nella tabella per il tipo scelto. */
const WRITE = { retta: (a) => `N = 0, scrivi M_{${a}}`, presso: (a) => `scrivi N e M_{${a}}`, deviata: () => 'scrivi N, M_{x} e M_{y}' };
const lockTip = (k, c) => (c === 'N' ? 'Flessione retta: N = 0. Per scrivere N scegli una pressoflessione in «Tipo di verifica».' : `${k.label}: un solo momento, M${k.axis}. Per scrivere anche ${c} scegli «Pressoflessione deviata» in «Tipo di verifica».`);

/** Tabella ancora senza combinazioni di questa parte. */
function Empty(now, cols) {
  const from = usedLoads(section()).some((l) => (now === 'sle' ? l.type === 'SLU' : l.type === 'RARA') && !isEmpty(l)), g = fmt(section().opts.gammaQ, 2);
  return h('tr', { key: 'none', class: 'none' }, h('td', { colSpan: cols }, h('div', { class: 'none-b' },
    h('p', null, now === 'sle' ? 'Qui vanno le combinazioni di esercizio. La sezione è la stessa della parte SLU.' : 'Qui vanno le combinazioni allo stato limite ultimo. La sezione è la stessa della parte SLE.'),
    h('div', { class: 'none-a' }, btn(now === 'sle' ? 'Rara, frequente e quasi permanente' : 'Aggiungi una combinazione', () => { addLoad(now === 'sle' ? SLE : null); focusFirst(); }, { icon: 'plus', primary: true }),
      from ? btn(now === 'sle' ? `Rare dalle SLU, divise per ${g}` : `SLU dalle rare, per ${g}`, () => convert(now === 'sle'), { title: 'Utile per una prima stima: γ_Q uguale per tutti i carichi'.replace('_', '') }) : null))));
}
/** Cursore nella prima casella da scrivere della combinazione scelta. */
const focusFirst = () => setTimeout(() => { const s = section(), k = kindOf(s), pos = ui.rows.indexOf(s.sel); focusCell('ld', Math.max(0, pos), 2 + ['N', 'Mx', 'My'].findIndex((c) => !k.off.includes(c))); }, 40);

/** Dal passo «Sollecitazioni»: apre una scheda con la tabella, se la parte non ha ancora righe ne aggiunge, poi porta alla prima casella. */
export function startLoads() { const s = section(); if (tabNow() === 'props') openTab('section'); if (!indexes(s).length) addLoad(part() === 'sle' ? SLE : null); focusFirst(); }

export function Loads() {
  const now = part(), s = section(), R = result(), own = indexes(s, now), n = own.length, by = (i) => R && R.loads && R.loads[i], only = s.opts.onlyBars, kind = kindOf(s);
  // nell'esercizio contano solo N e i momenti: il taglio non ha colonne
  const comp = now === 'sle' ? ACT.slice(0, 3) : ACT, shut = (c) => LOCK.shear && SHEAR.includes(c), off = (c) => kind.off.includes(c) || shut(c), skip = [1, ...comp.map(([c], j) => (off(c) ? j + 2 : 0)).filter(Boolean)];
  // riga ancora da scrivere: niente nelle caselle aperte, che allora si mostrano vuote e in evidenza al posto di uno zero
  const open = comp.map(([c]) => c).filter((c) => !off(c)), bare = (l) => open.every((c) => !l[c]), ask = own.every((i) => bare(s.loads[i]));
  const order = [...own], sel = own.includes(s.sel) ? s.sel : own[0];
  if (ui.sort && R && R.loads.length === s.loads.length) order.sort((a, b) => R.loads[b].ratio - R.loads[a].ratio);
  const pages = Math.ceil(n / PAGE); ui.page = Math.max(0, Math.min(ui.page, pages - 1));
  const rows = order.slice(ui.page * PAGE, (ui.page + 1) * PAGE), bad = R && R.loads ? R.loads.filter((l) => l.items.length && !l.ok).length : 0, TYPES = typesOf(now);
  ui.rows = rows;
  const one = (i, pos) => {
    const l = s.loads[i], todo = bare(l), put = (k) => (v) => update((q) => { q.loads[i][k] = v; }, `ld${i}${k}`), last = () => addLoad();
    return h('tr', { key: 'r' + i, class: cx(i === sel && 'sel'), onpointerdown: () => { if (s.sel !== i) touch((q) => { q.sel = i; }); }, onfocusin: () => { if (section().sel !== i) touch((q) => { q.sel = i; }); } },
      h('td', { class: 'n' }, String(own.indexOf(i) + 1)),
      h('td', { class: 'nm' }, h('input', { type: 'text', value: l.name, spellcheck: 'false', 'aria-label': `Nome della combinazione ${own.indexOf(i) + 1}`, 'data-cell': `ld:${pos}:0`, placeholder: LOAD_TYPES[l.type].label, oninput: (e) => put('name')(e.target.value), onkeydown: cellKeys('ld', pos, 0, rows.length, last, skip) })),
      h('td', { class: 'ty' }, select(l.type, TYPES, put('type'), { label: 'Tipo di combinazione', title: LOAD_TYPES[l.type].long })),
      comp.map(([k], j) => (shut(k) ? h('td', { class: 'off shr', title: `Taglio e torsione: ${SOON}`, key: 'o' + k }, l[k] ? fF(l[k], 1) : '–') : off(k) ? h('td', { class: 'off', title: lockTip(kind, k), key: 'o' + k }, '0') : h('td', { key: 'c' + k, class: 'w' }, num(todo ? null : l[k], put(k), { k: UNIT.kF, dec: decOf(l[k]), empty: 0, cell: `ld:${pos}:${j + 2}`, label: `${k} combinazione ${i + 1}`, placeholder: todo ? 'scrivi' : null, cls: todo ? 'ask' : l[k] ? '' : 'zero', disabled: only && (k === 'Vy' || k === 'Vx' || k === 'T'), onkey: cellKeys('ld', pos, j + 2, rows.length, last, skip) })))),
      h('td', { class: 'ra' }, ratioCell(by(i), R && (R.errors.length || (R.todo && R.todo.length)))),
      h('td', { class: 'x' }, h('button', { type: 'button', class: 'mini', title: 'Elimina la combinazione', 'aria-label': `Elimina la combinazione ${i + 1}`, onclick: () => update((q) => { q.loads.splice(i, 1); if (!q.loads.length) q.loads.push(autoName([], blank(firstType(now)))); q.sel = Math.max(0, Math.min(q.sel > i ? q.sel - 1 : q.sel, q.loads.length - 1)); }) }, icon('close', 12))));
  };
  return h('section', { class: cx('loads', ask && 'ask'), key: 'loads', style: { height: S.prefs.tableH + 'px' }, 'aria-label': 'Sollecitazioni' },
    h('div', { class: 'split', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Altezza della tabella', tabIndex: 0, onpointerdown: startSplit, onkeydown: (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setPrefs((p) => { p.tableH = clampH(p.tableH + (e.key === 'ArrowUp' ? 20 : -20)); }); } } }),
    h('div', { class: 'loads-h' }, h('h2', null, ask ? 'Scrivi qui le sollecitazioni' : 'Sollecitazioni', now === 'sle' ? h('span', null, ' di esercizio') : null), ask ? null : h('span', { class: 'count' }, n === 1 ? '1 combinazione' : `${fmt(n, 0)} combinazioni`, bad ? h('b', { class: 'bad' }, `, ${bad} non verificat${bad === 1 ? 'a' : 'e'}`) : null), only ? null : h('span', { class: 'kd' }, h('b', null, kind.label + ': '), rich(WRITE[kind.id](kind.axis))), h('span', { class: 'sp' }),
      btn('Aggiungi', () => { addLoad(); focusFirst(); }, { icon: 'plus', quiet: true }),
      btn('Incolla', () => act.pasteClipboard((t) => { const m = splitTable(t); if (unknownHeader(m)) { toast(HEADER_HELP, { error: true, time: 7000 }); return; } const info = {}, q = loadsFromTable(m, info) || loadsFromCells(m, 2).filter((l) => Object.keys(l).some((k) => k !== 'name' && k !== 'type')); if (q.length) mergeLoads(q, false, info); else toast('Negli appunti non ci sono sollecitazioni riconoscibili.', { error: true }); }), { icon: 'paste', quiet: true, title: `Aggiunge le combinazioni copiate da Excel (N, Mx, My${now === 'sle' ? '' : ', Vy, Vx, T'} oppure con intestazioni). Senza unità nelle intestazioni i numeri valgono in ${UNIT.f} e ${UNIT.m}` }),
      btn('', (e) => menu(e.currentTarget, [
        { label: 'Importa da Excel o CSV…', on: () => act.importLoadsFile() }, { label: 'Esporta in Excel', on: () => act.exportLoads('xlsx') }, { label: 'Esporta in CSV', on: () => act.exportLoads('csv') }, { sep: true },
        now === 'sle' ? { label: 'Crea combinazioni rare dalle SLU', hint: `prima stima: divide per γQ = ${fmt(s.opts.gammaQ, 2)}`, on: () => convert(true) } : { label: 'Crea combinazioni SLU dalle rare', hint: `prima stima: moltiplica per γQ = ${fmt(s.opts.gammaQ, 2)}`, on: () => convert(false) }, { sep: true },
        { label: 'Duplica la combinazione scelta', disabled: !n, on: () => update((q) => { q.loads.splice(sel + 1, 0, { ...q.loads[sel] }); q.sel = sel + 1; }) }, { label: 'Elimina tutte', hint: `quelle della parte «${nameOf(now)}»`, disabled: !n, danger: true, on: () => update((q) => { q.loads = q.loads.filter((l) => partOf(l) !== now); if (!q.loads.length) q.loads = [autoName([], blank(firstType(now)))]; q.sel = 0; }) },
      ], { right: true }), { icon: 'dots', quiet: true, title: 'Altre azioni sulla tabella' })),
    h('div', { class: 'loads-b', onpaste: onPaste }, h('table', null,
      h('thead', null, h('tr', null, h('th', { class: 'n' }, ''), COLH.map(([k, t]) => h('th', { class: k === 'name' ? 'nm' : 'ty' }, t)), comp.map(([c, l, un, t]) => (shut(c) ? (c === SHEAR[0] ? h('th', { colSpan: 3, class: 'off lock', title: `Taglio e torsione: ${SOON}`, key: 'lk' }, h('span', null, icon('lock', 12), `Taglio, ${SOON}`)) : null) : off(c) ? h('th', { title: lockTip(kind, c), class: 'off', key: 'o' + c }, rich(l + ' = 0')) : h('th', { title: t, class: 'w', key: 'c' + c }, rich(l), h('small', null, UNIT[un])))),
        h('th', { class: 'ra' }, h('button', { type: 'button', class: cx('th', ui.sort && 'on'), title: ui.sort ? 'Torna all’ordine di inserimento' : 'Ordina dalla più gravosa', onclick: () => { ui.sort = !ui.sort; ui.page = 0; redraw(); } }, 'Coefficiente', ui.sort ? icon('down', 11) : null)), h('th', { class: 'x' }, ''))),
      h('tbody', null, n ? rows.map(one) : Empty(now, comp.length + 5)))),
    pages > 1 ? h('div', { class: 'pager' }, btn('', () => { ui.page--; redraw(); }, { icon: 'left', quiet: true, disabled: ui.page === 0, title: 'Pagina precedente' }), h('span', null, `${fmt(ui.page * PAGE + 1, 0)}–${fmt(Math.min(n, (ui.page + 1) * PAGE), 0)} di ${fmt(n, 0)}`), btn('', () => { ui.page++; redraw(); }, { icon: 'right', quiet: true, disabled: ui.page >= pages - 1, title: 'Pagina successiva' })) : null);
}

const clampH = (v) => Math.max(120, Math.min(Math.max(200, innerHeight - 330), v));
function startSplit(e) {
  e.preventDefault(); const y0 = e.clientY, h0 = S.prefs.tableH, el = e.currentTarget; el.setPointerCapture(e.pointerId);
  el.onpointermove = (m) => setPrefs((p) => { p.tableH = clampH(h0 + y0 - m.clientY); }); el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.onpointerup = null; };
}
/** Porta alla pagina della combinazione scelta (es. da un clic sui risultati). */
export function showLoad(i) { ui.sort = false; ui.page = Math.floor(Math.max(0, indexes(section()).indexOf(i)) / PAGE); touch((s) => { s.sel = i; }); }
