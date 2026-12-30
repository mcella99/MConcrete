// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Tabella delle sollecitazioni: una riga per combinazione, con il coefficiente calcolato subito.

import { h, rich } from './vdom.js';
import { S, section, result, update, touch, setPrefs, redraw, act, part } from './store.js';
import { btn, select, num, menu, icon, toast, cx } from './controls.js';
import { cellKeys, focusCell } from './grid.js';
import { LOAD_TYPES, KINDS, kindOf, usedLoads, widenKind } from '../app/model.js';
import { splitTable, loadsFromTable, loadsFromCells, unknownHeader, HEADER_HELP } from '../app/loadtable.js';
import { PARTS, SOON, isShut, loadsOf, partOf } from '../app/scope.js';
import { hasRuns, runChoices } from '../app/runs.js';
import { fmt, ratioText } from '../app/format.js';
import { UNIT } from '../app/units.js';
import { isBlank as isEmpty, onlySag, outcome, shownRatio, OUTCOME, MOMENT_AT } from '../app/explain.js';
import { canDeflect } from '../app/deflection.js';
import { tabNow, openTab } from './views.js';

const PAGE = 200, ui = { page: 0, sort: false, rows: [] };
const FAMILY = [['Stato limite ultimo', (k) => LOAD_TYPES[k].uls && k !== 'SLV'], ['Sismica', (k) => k === 'SLV']];
const nameOf = (p) => PARTS.find(([k]) => k === p)[1];
/** Tipi di combinazione della parte aperta; quelli chiusi si vedono con il lucchetto. */
const typesOf = (p) => (p === 'sle' ? Object.keys(LOAD_TYPES).filter((k) => !LOAD_TYPES[k].uls).map((k) => [k, LOAD_TYPES[k].label]) : FAMILY.map(([t, has]) => { const keys = Object.keys(LOAD_TYPES).filter(has), shut = isShut({ type: keys[0] }); return { group: shut ? `${t}, ${SOON}` : t, items: keys.map((k) => [k, LOAD_TYPES[k].label, shut]) }; }));
const SLE = ['RARA', 'FREQ', 'QP'];
/** Tipo di una combinazione nuova: come l'ultima della parte; nell'esercizio il primo che manca. */
const nextType = (list, p) => { const own = list.filter((l) => partOf(l) === loadsOf(p) && !isShut(l)); if (p !== 'sle') return own.length ? own[own.length - 1].type : 'SLU'; return SLE.find((k) => !own.some((l) => l.type === k)) || own[own.length - 1].type; };
const firstType = (p) => (p === 'sle' ? 'RARA' : 'SLU');
const ACT = [['N', 'N', 'f', 'Sforzo normale, positivo di compressione'], ['Mx', 'M_{x}', 'm', 'Positivo se comprime il lembo superiore'], ['My', 'M_{y}', 'm', 'Positivo se comprime il lembo destro'], ['Vy', 'V_{y}', 'f', 'Taglio verticale'], ['Vx', 'V_{x}', 'f', 'Taglio orizzontale'], ['T', 'T', 'm', 'Momento torcente']];
const isV = (k) => k === 'Vy' || k === 'Vx';
/**
 * Colonne della tabella. Taglio solo nella parte Elementi, nella direzione del momento; l'altra compare con la deviata o
 * se contiene gia' dei valori: quello che entra nel calcolo si deve vedere. La torsione e' chiusa.
 */
function columns(now, s, kind) {
  if (now !== 'ele') return ACT.slice(0, 3);
  const main = kind.axis === 'y' ? 'Vx' : 'Vy';
  return ACT.filter(([k]) => (isV(k) ? kind.id === 'deviata' || k === main || s.loads.some((l) => l[k] && partOf(l) === 'slu') : k !== 'T'));
}
/** Posto di una componente nella riga: vale anche per le celle incollate, quindi non cambia se una colonna manca. */
const place = (k) => 2 + ACT.findIndex(([c]) => c === k);
const blank = (type = 'SLU') => ({ name: '', type, N: 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0 });

/** Numera le combinazioni senza nome. */
function autoName(list, l) { if (l.name) return l; let n = 1; const used = new Set(list.map((q) => q.name)); const base = LOAD_TYPES[l.type].label; while (used.has(`${base} ${n}`)) n++; l.name = `${base} ${n}`; return l; }

/** Indici delle combinazioni di una parte, nell'ordine in cui sono scritte. */
const indexes = (s, p = part()) => s.loads.map((l, i) => i).filter((i) => partOf(s.loads[i]) === loadsOf(p));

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
  let more = ''; const open = part(), now = loadsOf(open), full = list.map((q) => ({ ...blank(firstType(now)), ...q })), other = full.filter((l) => partOf(l) !== now).length;
  update((s) => {
    // si sostituiscono solo le parti presenti nei dati nuovi, oppure ancora vuote
    const out = ['slu', 'sle'].filter((p) => full.some((l) => partOf(l) === p) && (replace || s.loads.filter((l) => partOf(l) === p).every(isEmpty)));
    s.loads = s.loads.filter((l) => !out.includes(partOf(l)));
    const add = full.map((q) => { const l = autoName(s.loads, q); s.loads.push(l); return l; }), first = add.find((l) => partOf(l) === now);
    s.sel = first ? s.loads.indexOf(first) : Math.min(s.sel, s.loads.length - 1); more = widen(s, add);
  });
  const where = other ? `${other === list.length ? 'Sono' : `${fmt(other, 0)} ${other === 1 ? 'è' : 'sono'}`} nella parte «${nameOf(now === 'slu' ? 'sle' : 'slu')}».` : '';
  const cut = open === 'slu' && full.some((l) => l.Vy || l.Vx) ? 'I tagli si vedono e si verificano nella parte «Elementi».' : '';
  toast([list.length === 1 ? 'Una combinazione aggiunta.' : `${fmt(list.length, 0)} combinazioni aggiunte.`, unitsRead(info), where, cut, more].filter(Boolean).join(' '), { time: 7000 });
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
  const v = shownRatio(L), w = Math.min(1, v) * 100, st = outcome(L);
  return h('span', { class: cx('rt', st), title: st === 'look' ? 'Da controllare: lembo opposto' : OUTCOME[st].replace(/^./, (c) => c.toUpperCase()) }, h('span', { class: 'bar' }, h('i', { style: { width: w.toFixed(1) + '%' } })), h('b', null, ratioText(v)), icon({ ok: 'check', look: 'warn', bad: 'close' }[st], 12));
}

/** In kg i numeri convertiti hanno molte cifre: da 100 basta un decimale, da 1000 nessuno. Quello scritto a mano resta com'e'; nei dati non si arrotonda mai. */
const decOf = (v) => { const q = Math.abs(v / UNIT.kF), typed = Math.abs(q * 1e3 - Math.round(q * 1e3)) < 1e-5; return !UNIT.dF || typed || q < 100 ? 3 : q < 1000 ? 1 : 0; };
const MID_TIP = 'Momento massimo dell’elemento: M si usa com’è scritto. Sezione intermedia: M e V sono nello stesso punto, e il momento diventa |M| + V·a1 (NTC 4.1.2.3.5.2). Con due momenti Mx va con Vy e My con Vx, e si prova anche |M| − V·a1, non sotto zero';
const CAP_TIP = 'Facoltativo: il momento massimo dell’elemento con lo stesso segno di M, scritto senza segno. In una trave continua il massimo in campata non vale per l’appoggio. In una sezione intermedia |M| + V·a1 non lo supera';
const COLH = [['name', 'Combinazione'], ['type', 'Tipo']];
/** Che cosa scrivere nella tabella per il tipo scelto. */
const WRITE = { retta: (a) => `N = 0, scrivi M_{${a}}`, presso: (a) => `scrivi N e M_{${a}}`, deviata: () => 'scrivi N, M_{x} e M_{y}' };
const lockTip = (k, c) => (c === 'N' ? 'Flessione retta: N = 0. Per scrivere N scegli una pressoflessione in «Tipo di verifica».' : `${k.label}: un solo momento, M${k.axis}. Per scrivere anche ${c} scegli «Pressoflessione deviata» in «Tipo di verifica».`);

/** Tabella ancora senza combinazioni di questa parte. */
function Empty(now, cols) {
  const from = usedLoads(section()).some((l) => (now === 'sle' ? l.type === 'SLU' : l.type === 'RARA') && !isEmpty(l)), g = fmt(section().opts.gammaQ, 2);
  return h('tr', { key: 'none', class: 'none' }, h('td', { colSpan: cols }, h('div', { class: 'none-b' },
    h('p', null, now === 'sle' ? `Qui vanno le combinazioni di esercizio, per tensioni e fessure.${canDeflect(section()) ? ' La freccia ha i suoi carichi, nel riquadro «Freccia» a sinistra.' : ' La sezione è la stessa della parte SLU.'}` : now === 'ele' ? 'Qui vanno N, M e V dell’elemento allo stato limite ultimo: sono le stesse combinazioni della parte SLU, con in più il taglio.' : 'Qui vanno le combinazioni allo stato limite ultimo. La sezione è la stessa della parte SLE.'),
    h('div', { class: 'none-a' }, btn(now === 'sle' ? 'Rara, frequente e quasi permanente' : 'Aggiungi una combinazione', () => { addLoad(now === 'sle' ? SLE : null); focusFirst(); }, { icon: 'plus', primary: true }),
      from ? btn(now === 'sle' ? `Rare dalle SLU, divise per ${g}` : `SLU dalle rare, per ${g}`, () => convert(now === 'sle'), { title: 'Utile per una prima stima: γ_Q uguale per tutti i carichi'.replace('_', '') }) : null))));
}
/** Cursore nella prima casella da scrivere della combinazione scelta. */
const focusFirst = () => setTimeout(() => { const s = section(), k = kindOf(s), pos = ui.rows.indexOf(s.sel); const want = ['N', 'Mx', 'My'].filter((c) => !k.off.includes(c)), l = s.loads[s.sel], V = part() === 'ele' && l && want.some((c) => l[c]) ? (k.axis === 'y' && k.id !== 'deviata' ? 'Vx' : 'Vy') : null; focusCell('ld', Math.max(0, pos), place(V || want[0])); }, 40);

/** Dal passo «Sollecitazioni»: apre una scheda con la tabella, se la parte non ha ancora righe ne aggiunge, poi porta alla prima casella. */
export function startLoads() { const s = section(); if (tabNow() === 'props') openTab('section'); if (!indexes(s).length) addLoad(part() === 'sle' ? SLE : null); focusFirst(); }

export function Loads() {
  const now = part(), s = section(), R = result(), own = indexes(s, now), n = own.length, by = (i) => R && R.loads && R.loads[i], only = s.opts.onlyBars, kind = kindOf(s);
  const comp = columns(now, s, kind), off = (c) => kind.off.includes(c), skip = [1, ...ACT.map(([c]) => c).filter((c) => off(c) || !comp.some(([k]) => k === c)).map(place)], runs = now === 'ele' && hasRuns(s) ? runChoices(s) : null;
  // senza nemmeno un taglio la parte Elementi non ha un esito: le caselle del taglio restano in evidenza
  const noV = now === 'ele' && !own.some((i) => s.loads[i].Vy || s.loads[i].Vx);
  // parte Elementi: dove si trova il momento scritto; il tetto compare quando c'e' almeno una sezione intermedia
  const at = now === 'ele', caps = at && own.some((i) => s.loads[i].mid) ? ['Mx', 'My'].filter((c) => !off(c)) : [];
  // riga ancora da scrivere: niente nelle caselle aperte, che allora si mostrano vuote e in evidenza al posto di uno zero
  const open = comp.map(([c]) => c).filter((c) => !off(c)), bare = (l) => open.every((c) => !l[c]), ask = own.every((i) => bare(s.loads[i])) && !(R && R.loads && !R.errors.length && onlySag(R));
  const order = [...own], sel = own.includes(s.sel) ? s.sel : own[0];
  if (ui.sort && R && R.loads.length === s.loads.length) order.sort((a, b) => shownRatio(R.loads[b]) - shownRatio(R.loads[a]));
  const pages = Math.ceil(n / PAGE); ui.page = Math.max(0, Math.min(ui.page, pages - 1));
  const rows = order.slice(ui.page * PAGE, (ui.page + 1) * PAGE), bad = R && R.loads ? R.loads.filter((l) => l.items.length && !l.ok).length : 0, look = R && R.loads ? R.loads.filter((l) => l.look).length : 0, atOf = (l) => (runs.some(([k]) => k === (l.at || '')) ? l.at || '' : /[ab]/.test(l.at) ? 'e' : ''), TYPES = typesOf(now);
  ui.rows = rows;
  const one = (i, pos) => {
    const l = s.loads[i], todo = bare(l), put = (k) => (v) => update((q) => { q.loads[i][k] = v; }, `ld${i}${k}`), last = () => addLoad();
    return h('tr', { key: 'r' + i, class: cx(i === sel && 'sel'), onpointerdown: () => { if (s.sel !== i) touch((q) => { q.sel = i; }); }, onfocusin: () => { if (section().sel !== i) touch((q) => { q.sel = i; }); } },
      h('td', { class: 'n' }, String(own.indexOf(i) + 1)),
      h('td', { class: 'nm' }, h('input', { type: 'text', value: l.name, spellcheck: 'false', 'aria-label': `Nome della combinazione ${own.indexOf(i) + 1}`, 'data-cell': `ld:${pos}:0`, placeholder: LOAD_TYPES[l.type].label, oninput: (e) => put('name')(e.target.value), onkeydown: cellKeys('ld', pos, 0, rows.length, last, skip) })),
      h('td', { class: 'ty' }, select(l.type, TYPES, put('type'), { label: 'Tipo di combinazione', title: LOAD_TYPES[l.type].long })),
      runs ? h('td', { class: 'run-at', key: 'at' }, select(atOf(l), runs, (v) => update((q) => { if (v) q.loads[i].at = v; else delete q.loads[i].at; }), { label: 'Tratto dell’elemento', title: 'Tratto a cui si riferiscono queste sollecitazioni. «Tutti» = valgono in ogni tratto' })) : null,
      comp.map(([k]) => { const empty = todo || (noV && isV(k)); return off(k) ? h('td', { class: 'off', title: lockTip(kind, k), key: 'o' + k }, '0') : h('td', { key: 'c' + k, class: 'w' }, num(empty ? null : l[k], put(k), { k: UNIT.kF, dec: decOf(l[k]), empty: 0, cell: `ld:${pos}:${place(k)}`, label: `${k} combinazione ${i + 1}`, placeholder: empty ? 'scrivi' : null, cls: empty ? 'ask' : l[k] ? '' : 'zero', disabled: only && isV(k), onkey: cellKeys('ld', pos, place(k), rows.length, last, skip) })); }),
      at ? h('td', { class: 'mid', key: 'mid' }, select(l.mid ? '1' : '', [['', MOMENT_AT[0]], ['1', MOMENT_AT[1]]], (v) => update((q) => { if (v) q.loads[i].mid = true; else delete q.loads[i].mid; }), { label: 'Dove si trova il momento scritto', title: MID_TIP })) : null,
      caps.map((c) => { const k = c + 'max', v = l[k] ?? null; return h('td', { class: 'w cap', key: k }, num(v, (w) => update((q) => { if (w === null) delete q.loads[i][k]; else q.loads[i][k] = w; }, `ld${i}${k}`), { k: UNIT.kF, dec: decOf(v || 0), empty: null, min: 0, disabled: !l.mid, label: `${c} massimo dell’elemento, combinazione ${i + 1}`, title: CAP_TIP, placeholder: l.mid ? 'facolt.' : '–' })); }),
      h('td', { class: 'ra' }, ratioCell(by(i), R && (R.errors.length || (R.todo && R.todo.length)))),
      h('td', { class: 'x' }, h('button', { type: 'button', class: 'mini', title: 'Elimina la combinazione', 'aria-label': `Elimina la combinazione ${i + 1}`, onclick: () => update((q) => { q.loads.splice(i, 1); if (!q.loads.length) q.loads.push(autoName([], blank(firstType(now)))); q.sel = Math.max(0, Math.min(q.sel > i ? q.sel - 1 : q.sel, q.loads.length - 1)); }) }, icon('close', 12))));
  };
  return h('section', { class: cx('loads', ask && 'ask', runs && 'many', at && 'ele', caps.length && 'caps'), key: 'loads', style: { height: S.prefs.tableH + 'px', '--nw': comp.filter(([k]) => !off(k)).length, '--no': comp.filter(([k]) => off(k)).length, '--nc': caps.length, '--nr': runs ? 1 : 0 }, 'aria-label': 'Sollecitazioni' },
    h('div', { class: 'split', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Altezza della tabella', tabIndex: 0, onpointerdown: startSplit, onkeydown: (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setPrefs((p) => { p.tableH = clampH(p.tableH + (e.key === 'ArrowUp' ? 20 : -20)); }); } } }),
    h('div', { class: 'loads-h' }, h('h2', null, ask ? 'Scrivi qui le sollecitazioni' : 'Sollecitazioni', now === 'sle' ? h('span', null, ' di esercizio') : null), ask ? null : h('span', { class: 'count' }, n === 1 ? '1 combinazione' : `${fmt(n, 0)} combinazioni`, bad ? h('b', { class: 'bad' }, `, ${bad} non verificat${bad === 1 ? 'a' : 'e'}`) : null, look ? h('b', { class: 'look' }, `, ${look} da controllare`) : null), only ? null : h('span', { class: 'kd' }, h('b', null, kind.label + ': '), rich(WRITE[kind.id](kind.axis) + (now === 'ele' ? ', poi il taglio V' : ''))), h('span', { class: 'sp' }),
      btn('Aggiungi', () => { addLoad(); focusFirst(); }, { icon: 'plus', quiet: true }),
      btn('Incolla', () => act.pasteClipboard((t) => { const m = splitTable(t); if (unknownHeader(m)) { toast(HEADER_HELP, { error: true, time: 7000 }); return; } const info = {}, q = loadsFromTable(m, info) || loadsFromCells(m, 2).filter((l) => Object.keys(l).some((k) => k !== 'name' && k !== 'type')); if (q.length) mergeLoads(q, false, info); else toast('Negli appunti non ci sono sollecitazioni riconoscibili.', { error: true }); }), { icon: 'paste', quiet: true, title: `Aggiunge le combinazioni copiate da Excel (N, Mx, My${now === 'ele' ? ', Vy, Vx' : ''} oppure con intestazioni). Senza unità nelle intestazioni i numeri valgono in ${UNIT.f} e ${UNIT.m}` }),
      btn('', (e) => menu(e.currentTarget, [
        { label: 'Importa da Excel o CSV…', on: () => act.importLoadsFile() }, { label: 'Esporta in Excel', on: () => act.exportLoads('xlsx') }, { label: 'Esporta in CSV', on: () => act.exportLoads('csv') }, { sep: true },
        now === 'sle' ? { label: 'Crea combinazioni rare dalle SLU', hint: `prima stima: divide per γQ = ${fmt(s.opts.gammaQ, 2)}`, on: () => convert(true) } : { label: 'Crea combinazioni SLU dalle rare', hint: `prima stima: moltiplica per γQ = ${fmt(s.opts.gammaQ, 2)}`, on: () => convert(false) }, { sep: true },
        { label: 'Duplica la combinazione scelta', disabled: !n, on: () => update((q) => { q.loads.splice(sel + 1, 0, { ...q.loads[sel] }); q.sel = sel + 1; }) }, { label: 'Elimina tutte', hint: now === 'sle' ? 'quelle di esercizio' : 'quelle allo stato limite ultimo', disabled: !n, danger: true, on: () => update((q) => { q.loads = q.loads.filter((l) => partOf(l) !== loadsOf(now)); if (!q.loads.length) q.loads = [autoName([], blank(firstType(now)))]; q.sel = 0; }) },
      ], { right: true }), { icon: 'dots', quiet: true, title: 'Altre azioni sulla tabella' })),
    h('div', { class: 'loads-b', onpaste: onPaste }, h('table', null,
      h('thead', null, h('tr', null, h('th', { class: 'n' }, ''), COLH.map(([k, t]) => h('th', { class: k === 'name' ? 'nm' : 'ty' }, t)), runs ? h('th', { class: 'run-at', key: 'at', title: 'Tratto dell’elemento a cui si riferiscono le sollecitazioni' }, 'Tratto') : null, comp.map(([c, l, un, t]) => (off(c) ? h('th', { title: lockTip(kind, c), class: 'off', key: 'o' + c }, rich(l + ' = 0')) : h('th', { title: t, class: 'w', key: 'c' + c }, rich(l), h('small', null, UNIT[un])))),
        at ? h('th', { class: 'mid', key: 'mid', title: MID_TIP }, 'Momento scritto') : null, caps.map((c) => h('th', { class: 'w cap', key: c + 'max', title: `${CAP_TIP}. In ${UNIT.m}` }, caps.length > 1 ? rich(`M_{${c[1]}} max`) : 'M massimo')),
        h('th', { class: 'ra' }, h('button', { type: 'button', class: cx('th', ui.sort && 'on'), title: ui.sort ? 'Torna all’ordine di inserimento' : 'Ordina dalla più gravosa', onclick: () => { ui.sort = !ui.sort; ui.page = 0; redraw(); } }, 'Coefficiente', ui.sort ? icon('down', 11) : null)), h('th', { class: 'x' }, ''))),
      h('tbody', null, n ? rows.map(one) : Empty(now, comp.length + (runs ? 6 : 5) + (at ? 1 : 0))))),
    pages > 1 ? h('div', { class: 'pager' }, btn('', () => { ui.page--; redraw(); }, { icon: 'left', quiet: true, disabled: ui.page === 0, title: 'Pagina precedente' }), h('span', null, `${fmt(ui.page * PAGE + 1, 0)}–${fmt(Math.min(n, (ui.page + 1) * PAGE), 0)} di ${fmt(n, 0)}`), btn('', () => { ui.page++; redraw(); }, { icon: 'right', quiet: true, disabled: ui.page >= pages - 1, title: 'Pagina successiva' })) : null);
}

const clampH = (v) => Math.max(120, Math.min(Math.max(200, innerHeight - 330), v));
function startSplit(e) {
  e.preventDefault(); const y0 = e.clientY, h0 = S.prefs.tableH, el = e.currentTarget; el.setPointerCapture(e.pointerId);
  el.onpointermove = (m) => setPrefs((p) => { p.tableH = clampH(h0 + y0 - m.clientY); }); el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.onpointerup = null; };
}
/** Porta alla pagina della combinazione scelta (es. da un clic sui risultati). */
export function showLoad(i) { ui.sort = false; ui.page = Math.floor(Math.max(0, indexes(section()).indexOf(i)) / PAGE); touch((s) => { s.sel = i; }); }
