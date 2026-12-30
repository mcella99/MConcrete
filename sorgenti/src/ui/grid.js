// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Piccole tabelle modificabili: vertici, trapezi, barre, cavi. Si incollano blocchi di celle da Excel.

import { h, rich } from './vdom.js';
import { btn, icon, num } from './controls.js';
import { splitTable } from '../app/loadtable.js';
import { parseNum } from '../app/format.js';

/** Sposta il fuoco sulla cella (riga, colonna) di una tabella, anche se la riga nasce al prossimo disegno. */
export function focusCell(id, r, c, tries = 30) {
  const el = document.querySelector(`[data-cell="${id}:${r}:${c}"]`);
  if (el) { el.focus(); if (el.select) el.select(); } else if (tries) setTimeout(() => focusCell(id, r, c, tries - 1), 30);
}

/** Tasti di spostamento fra celle; onEnd viene chiamata quando si scende oltre l'ultima riga, skip = colonne da saltare. */
export const cellKeys = (id, r, c, rows, onEnd, skip = []) => (e) => {
  if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (r + 1 >= rows && onEnd && e.key === 'Enter') onEnd(); focusCell(id, r + 1, c); return true; }
  if (e.key === 'ArrowUp') { e.preventDefault(); focusCell(id, r - 1, c); return true; }
  if (e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; let t = c + d; while (skip.includes(t)) t += d; focusCell(id, r, t); return true; }
  return false;
};

/**
 * o = { id, cols: [{ key, label, unit, k, dec, min, width, get, set }], rows, onSet(r, key, v), onAdd(), onRemove(r),
 *       onPaste(r, matrice), sel, onSel, addLabel, empty, max }
 */
export function grid(o) {
  const cols = o.cols;
  return h('div', { class: 'grid-w', key: 'g' + o.id },
    h('table', { class: 'grid' },
      h('thead', null, h('tr', null, h('th', { class: 'n' }, ''), cols.map((c) => h('th', { style: c.width ? `width:${c.width}` : null }, rich(c.label), c.unit ? h('small', null, ' ', rich(c.unit)) : null)), o.onRemove ? h('th', { class: 'x' }, '') : null)),
      h('tbody', null, o.rows.map((r, i) => h('tr', { key: 'r' + i, class: o.sel === i ? 'sel' : '', onclick: o.onSel ? () => o.onSel(i) : null },
        h('td', { class: 'n' }, String(i + 1)),
        cols.map((c, j) => h('td', null, c.render ? c.render(r, i) : num(c.get ? c.get(r) : r[c.key], (v) => (c.set ? o.onSet(i, c.key, v, c.set) : o.onSet(i, c.key, v)), {
          k: c.k, dec: c.dec ?? 2, min: c.min, int: c.int, cell: `${o.id}:${i}:${j}`, label: `${c.label} ${i + 1}`, placeholder: c.placeholder, ...(c.empty !== undefined ? { empty: c.empty } : {}), onkey: cellKeys(o.id, i, j, o.rows.length, o.onAdd),
        }))),
        o.onRemove ? h('td', { class: 'x' }, h('button', { type: 'button', class: 'mini', title: 'Elimina riga', 'aria-label': `Elimina riga ${i + 1}`, onclick: (e) => { e.stopPropagation(); o.onRemove(i); } }, icon('close', 12))) : null))),
    ),
    !o.rows.length && o.empty ? h('p', { class: 'hint' }, o.empty) : null,
    o.onAdd ? h('div', { class: 'grid-f' }, btn(o.addLabel || 'Aggiungi riga', () => { o.onAdd(); focusCell(o.id, o.rows.length, 0); }, { icon: 'plus', quiet: true }), o.tools || null) : null);
}

/** Gestore dell'incolla sul contenitore: riceve la matrice e la cella di partenza. */
export const pasteInto = (handler) => (e) => {
  const t = e.clipboardData && e.clipboardData.getData('text/plain');
  if (!t || !/[\t\n;]/.test(t.trim())) return;
  const m = splitTable(t); if (m.length < 2 && m[0].length < 2) return;
  e.preventDefault();
  const el = e.target.closest ? e.target.closest('[data-cell]') : null, q = el ? el.dataset.cell.split(':') : null;
  handler(m, q ? +q[1] : 0, q ? +q[2] : 0);
};
/** Righe solo numeriche di una matrice (salta intestazioni). */
export const numericRows = (m, n = 2) => m.map((r) => r.map(parseNum)).filter((r) => r.filter(Number.isFinite).length >= n);
