// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Mattoni dell'interfaccia: campi numerici, scelte, gruppi richiudibili, icone.

import { h, rich } from './vdom.js';
import { S, setPrefs, update } from './store.js';
import { parseNum, plain, LEN } from '../app/format.js';
import { UNIT } from '../app/units.js';

/** Icone a tratto su griglia 16×16. */
const PATHS = {
  plus: 'M8 3v10M3 8h10', minus: 'M3 8h10', close: 'M4 4l8 8M12 4l-8 8', check: 'M3 8.5l3.2 3.2L13 5', warn: 'M8 2.2L14.4 13.4H1.6zM8 6.4v3.2M8 11.3v.5', down: 'M4 6l4 4 4-4', right: 'M6 4l4 4-4 4',
  undo: 'M3 6.5h6.2a3.3 3.3 0 010 6.6H6M3 6.5L5.8 3.7M3 6.5l2.8 2.8', redo: 'M13 6.5H6.8a3.3 3.3 0 000 6.6H10M13 6.5l-2.8-2.8M13 6.5l-2.8 2.8', file: 'M4 2h5l3 3v9H4zM9 2v3h3', open: 'M2 12.5V4h4l1.2 1.6H13v1.9M2 12.5l1.8-5h11l-1.8 5z', save: 'M3 3h8l2 2v8H3zM5.5 3v3h4V3M5 13V9h6v4',
  export: 'M8 10V2.5M5 5.2l3-2.7 3 2.7M3 9.5v4h10v-4', copy: 'M5.5 5.5h7v7h-7zM10.5 5.5v-2h-7v7h2', trash: 'M3 4.5h10M6.2 4.5V3h3.6v1.5M4.3 4.5l.6 8.5h6.2l.6-8.5M6.8 7v3.8M9.2 7v3.8', edit: 'M3 13l.7-3L10.8 3l2.2 2.2L6 12.3z', report: 'M4 2h8v12H4zM6 5.5h4M6 8h4M6 10.5h2.5', sun: 'M8 5.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zM8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1', moon: 'M13 9.6A5.4 5.4 0 016.4 3a5.4 5.4 0 106.6 6.6z', menu: 'M3 5h10M3 8h10M3 11h10', help: 'M5.8 6a2.2 2.2 0 114 1.3c-.7.7-1.8 1-1.8 2.2M8 12v.6', table: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M2.5 9.5h11M6.5 3.5v9', chart: 'M2.5 2.5v11h11M4.5 10.5l3-4 2.3 2 3.2-5', swap: 'M3 5.5h9M9.5 3l2.5 2.5L9.5 8M13 10.5H4M6.5 8L4 10.5 6.5 13', dots: 'M3.5 8h.01M8 8h.01M12.5 8h.01', left: 'M10 4L6 8l4 4', up: 'M4 10l4-4 4 4',
  info: 'M8 7.2v4M8 4.6v.5M8 1.8a6.2 6.2 0 100 12.4A6.2 6.2 0 008 1.8z', library: 'M3 3h2.4v10H3zM6.8 3h2.4v10H6.8zM10.7 3.4l2.2-.5 1.9 9.7-2.2.5z', paste: 'M5.5 3.5h-2v10h9v-10h-2M5.5 2.5h5v2h-5z', lock: 'M3.5 7.5h9v6h-9zM5.5 7.5V5a2.5 2.5 0 015 0v2.5M8 10v1.4', print: 'M4.5 6V2.5h7V6M4.5 11h-2V6h11v5h-2M4.5 9.5h7v4h-7z',
};
export const icon = (name, size = 16) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'dots' ? 2.2 : 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' }, h('path', { d: PATHS[name] }));

export const cx = (...a) => a.filter(Boolean).join(' ');

/** Pulsante; o = { icon, primary, quiet, title, on, active, disabled } */
export const btn = (label, onclick, o = {}) => h('button', { type: 'button', class: cx('btn', o.primary && 'primary', o.quiet && 'quiet', o.active && 'active', !label && 'only', o.cls), title: o.title || null, 'aria-label': !label ? o.title : null, 'aria-pressed': o.active === undefined ? null : String(!!o.active), disabled: !!o.disabled, onclick, key: o.key }, o.icon ? icon(o.icon) : null, label ? h('span', null, label) : null);

export const seg = (value, options, onset, o = {}) => h('div', { class: cx('seg', o.cls), role: 'radiogroup', 'aria-label': o.title || null }, options.map(([v, l, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'on' : '', title: t || null, disabled: !!o.disabled, onclick: () => { if (v !== value) onset(v); } }, rich(l))));

export const select = (value, options, onset, o = {}) => h('select', { class: o.cls || null, value: value == null ? '' : String(value), title: o.title || null, 'aria-label': o.label || o.title || null, disabled: !!o.disabled, onchange: (e) => onset(e.target.value) },
  options.map((q) => (q.group ? h('optgroup', { label: q.group, key: 'g' + q.group }, q.items.map(opt)) : opt(q))));
const opt = ([v, l, off]) => h('option', { value: String(v), key: 'o' + v, disabled: !!off }, l);

/**
 * Campo numerico. Accetta virgola, punto ed espressioni; si aggiorna mentre si scrive.
 * o = { min, max, step, dec, empty (valore se vuoto), title, label, disabled, placeholder, k (fattore di unita') }
 */
export function num(value, onset, o = {}) {
  const k = o.k || 1, dec = o.dec ?? 3, show = value == null || value === '' ? '' : plain(value / k, dec);
  const read = (el) => {
    const t = el.value.trim();
    if (!t) return 'empty' in o ? { v: o.empty } : null;
    let v = parseNum(t); if (!Number.isFinite(v)) return null;
    v *= k;
    if ((o.min != null && v < o.min - 1e-9) || (o.max != null && v > o.max + 1e-9)) return null;
    return { v: o.int ? Math.round(v) : v };
  };
  const push = (el) => { const q = read(el); if (!q) { el.setAttribute('aria-invalid', 'true'); return; } el.removeAttribute('aria-invalid'); if (q.v !== value) onset(q.v); };
  return h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: cx('num', o.cls), value: show, title: o.title || null, 'aria-label': o.label || o.title || null, placeholder: o.placeholder || null, disabled: !!o.disabled, 'data-cell': o.cell || null,
    oninput: (e) => push(e.target),
    onfocus: (e) => { const el = e.target; setTimeout(() => { if (el === document.activeElement) el.select(); }); },
    onkeydown: (e) => {
      if (o.onkey && o.onkey(e)) return;
      if (e.key === 'Enter') { const q = read(e.target); if (q) e.target.value = q.v == null ? '' : plain(q.v / k, dec); e.target.select(); }
      if (e.key === 'Escape') { e.target.value = e.target.__val; e.target.removeAttribute('aria-invalid'); e.target.blur(); }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && o.step && !e.altKey) {
        e.preventDefault();
        const st = o.step * (e.shiftKey ? 10 : 1), v = parseNum(e.target.value), n = (Number.isFinite(v) ? v : 0) + (e.key === 'ArrowUp' ? st : -st);
        const lo = o.min != null ? o.min / k : -Infinity, hi = o.max != null ? o.max / k : Infinity;
        e.target.value = plain(Math.min(hi, Math.max(lo, Math.round(n * 1e6) / 1e6)), dec); push(e.target);
      }
    },
  });
}

/** Riga etichetta + campo; sym e' il simbolo (con pedici), unit l'unita'. */
export const row = (label, field, o = {}) => h('label', { class: cx('row', o.wide && 'wide', o.off && 'off'), title: o.title || null, key: o.key }, h('span', { class: 'lab' }, rich(label), o.sym ? h('i', null, rich(o.sym)) : null), h('span', { class: 'fld' }, field, o.unit ? h('span', { class: cx('unit', o.unit === UNIT.s && UNIT.dS && 'long') }, rich(o.unit)) : null));

export const unitOf = () => LEN[S.p.units];
export const lenUnit = () => S.p.units;
/** Lunghezza in mm mostrata nell'unita' scelta. */
export const len = (value, onset, o = {}) => num(value, onset, { k: unitOf().k, dec: 2, step: S.p.units === 'cm' ? 1 : 10, min: 0, ...o });
export const lenRow = (label, value, onset, o = {}) => row(label, len(value, onset, o), { sym: o.sym, unit: lenUnit(), title: o.hint, key: o.key });

/** Tensione in MPa mostrata nell'unita' scelta: min e max restano in MPa, il passo si adatta. */
export const stress = (value, onset, o = {}) => num(value, onset, { ...o, k: UNIT.kS, step: o.step && UNIT.dS ? o.step * 10 : o.step });
export const stressRow = (label, value, onset, o = {}) => row(label, stress(value, onset, o), { sym: o.sym, unit: UNIT.s, title: o.hint, key: o.key });

export const check = (label, value, onset, o = {}) => h('label', { class: 'chk', title: o.title || null, key: o.key }, h('input', { type: 'checkbox', checked: !!value, disabled: !!o.disabled, onchange: (e) => onset(e.target.checked) }), h('span', null, rich(label)));

/** Gruppo richiudibile della colonna dati. */
export function panel(id, title, summary, ...kids) {
  const on = !!S.prefs.panels[id];
  return h('section', { class: cx('panel', on && 'open'), key: 'p' + id, 'data-panel': id },
    h('button', { type: 'button', class: 'panel-h', 'aria-expanded': String(on), onclick: () => setPrefs((p) => { p.panels[id] = !on; }) }, icon(on ? 'down' : 'right', 14), h('span', { class: 't' }, title), h('span', { class: 's' }, rich(summary || ''))),
    on ? h('div', { class: 'panel-b' }, kids) : null);
}

/** Scorciatoia per modificare un campo annidato: set('stirrups.phi')(v). */
export const set = (path, tag = path) => (v) => update((s) => { const k = path.split('.'), last = k.pop(); let o = s; for (const q of k) o = o[q]; o[last] = v; }, tag);

/** Voce di menu a comparsa: { label, icon, on, sep, disabled, hint }. */
export function menu(anchor, items, o = {}) {
  closeMenu();
  const box = document.createElement('div'); box.className = 'menu'; box.setAttribute('role', 'menu');
  for (let q of items.filter(Boolean)) {
    if (q.sep) { const d = document.createElement('div'); d.className = q.label ? 'sep lab' : 'sep'; d.textContent = q.label || ''; box.appendChild(d); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.disabled = !!q.disabled; b.className = q.danger ? 'danger' : '';
    const t = document.createElement('span'); t.textContent = q.label; b.appendChild(t);
    if (q.hint) { const s = document.createElement('small'); s.textContent = q.hint; b.appendChild(s); }
    b.onclick = () => { closeMenu(); q.on(); };
    box.appendChild(b);
  }
  document.body.appendChild(box);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, bottom: anchor.y, top: anchor.y }, w = box.offsetWidth, hh = box.offsetHeight;
  const x = o.right ? r.right - w : r.left, y = r.bottom + 4;
  box.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + 'px'; box.style.top = Math.max(6, y + hh > innerHeight - 6 ? Math.max(6, r.top - hh - 4) : y) + 'px';
  const first = box.querySelector('button:not(:disabled)'); if (first) first.focus({ preventScroll: true });
  box.onkeydown = (e) => {
    const all = [...box.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { all[(i + 1) % all.length].focus(); e.preventDefault(); } else if (e.key === 'ArrowUp') { all[(i + all.length - 1) % all.length].focus(); e.preventDefault(); } else if (e.key === 'Escape') { closeMenu(); if (anchor.focus) anchor.focus(); }
  };
  current = { box, off: (e) => { if (!box.contains(e.target)) closeMenu(); } };
  setTimeout(() => { if (current && current.box === box) { document.addEventListener('pointerdown', current.off, true); } });
}
let current = null;
export function closeMenu() { if (!current) return; document.removeEventListener('pointerdown', current.off, true); current.box.remove(); current = null; }

let tipEl = null;
/** Suggerimento vicino al puntatore; lines = [[testo, forte?], ...] con pedici ammessi. */
export function tip(e, node, render) {
  if (!node) { if (tipEl) tipEl.style.display = 'none'; return; }
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.appendChild(tipEl); }
  tipEl.style.display = 'block';
  render(tipEl, node);
  const w = tipEl.offsetWidth, hh = tipEl.offsetHeight, x = e.clientX + 16 + w > innerWidth ? e.clientX - w - 14 : e.clientX + 16, y = Math.min(innerHeight - hh - 8, Math.max(8, e.clientY + 14));
  tipEl.style.left = Math.max(4, x) + 'px'; tipEl.style.top = y + 'px';
}

let toastTimer = 0;
export function toast(msg, o = {}) {
  let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.toggle('err', !!o.error); t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), o.time || (o.error ? 7000 : 3500));
}

/** Finestra di scelta file, sempre dal campo <input type=file>: funziona anche con la pagina aperta dal disco. */
export function pick(accept, on, multiple = false) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.style.display = 'none'; document.body.appendChild(i);
  i.onchange = () => { const f = [...i.files]; i.remove(); if (f.length) on(multiple ? f : f[0]); };
  i.oncancel = () => i.remove();
  i.click();
}
