// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Piccolo motore di interfaccia: descrizione dichiarativa dei nodi e aggiornamento del solo necessario.
// Serve a ridisegnare tutto a ogni modifica senza perdere il fuoco dei campi in cui si sta scrivendo.

import { richTokens } from '../app/format.js';

const NS = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'indeterminate', 'tabIndex', 'open']);

function flat(kids, out = []) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) flat(k, out); else out.push(typeof k === 'object' ? k : String(k));
  }
  return out;
}

export const h = (tag, props, ...kids) => ({ tag, props: props || {}, key: props ? props.key : undefined, kids: flat(kids) });

/** Testo con pedici e apici: V_{Rd}, cm^{2}. */
export const rich = (text) => richTokens(String(text)).map((q) => (q.k ? h(q.k, null, q.t) : q.t));
/** Lo stesso testo dentro un <text> SVG. */
export function richSvg(text, size = 12) {
  let back = 0;
  return richTokens(String(text)).map((q) => {
    const dy = (q.k === 'sub' ? size * 0.24 : q.k === 'sup' ? -size * 0.36 : 0) + back;
    back = q.k === 'sub' ? -size * 0.24 : q.k === 'sup' ? size * 0.36 : 0;
    return h('tspan', { dy: dy ? dy.toFixed(1) : null, 'font-size': q.k ? (size * 0.74).toFixed(1) : null }, q.t);
  });
}

let hooks = [], forceValue = false;

function setProp(el, k, v, old, svg) {
  if (k === 'key' || k === 'hook') return;
  if (k.startsWith('on')) { el[k.toLowerCase()] = v || null; return; }
  if (k === 'style' && v && typeof v === 'object') {
    for (const p of Object.keys(old && typeof old === 'object' ? old : {})) if (!(p in v)) el.style.removeProperty(p);
    for (const [p, q] of Object.entries(v)) if (q == null) el.style.removeProperty(p); else el.style.setProperty(p, String(q));
    return;
  }
  if (!svg && PROPS.has(k)) {
    if (k === 'value') {
      el.__val = v ?? '';
      const editing = el === document.activeElement && el.tagName !== 'SELECT';
      if ((!editing || forceValue) && el.value !== String(el.__val)) el.value = el.__val;
      return;
    }
    el[k] = v ?? (k === 'tabIndex' ? -1 : false);
    return;
  }
  if (v == null || v === false) el.removeAttribute(k); else el.setAttribute(k, v === true ? '' : v);
}

function create(v, svg) {
  if (typeof v === 'string') return document.createTextNode(v);
  const ns = v.tag === 'svg' || svg, el = ns ? document.createElementNS(NS, v.tag) : document.createElement(v.tag);
  const inner = ns && v.tag !== 'foreignObject';
  for (const k of v.kids) el.appendChild(create(k, inner));
  for (const k in v.props) if (v.props[k] != null) setProp(el, k, v.props[k], null, ns);     // dopo i figli: serve ai <select>
  if (v.props.hook) hooks.push([v.props.hook, el]);
  v.el = el;
  return el;
}

const same = (a, b) => typeof a === typeof b && (typeof a === 'string' || (a.tag === b.tag && a.key === b.key));

function patch(el, a, b, svg) {
  if (typeof b === 'string') { if (a !== b) el.nodeValue = b; return; }
  const ns = b.tag === 'svg' || svg, inner = ns && b.tag !== 'foreignObject';
  b.el = el;
  patchKids(el, a.kids, b.kids, inner);
  for (const k in a.props) if (!(k in b.props)) setProp(el, k, null, a.props[k], ns);
  for (const k in b.props) if (b.props[k] !== a.props[k] || k === 'value' || k === 'checked') setProp(el, k, b.props[k], a.props[k], ns);
  if (b.props.hook) hooks.push([b.props.hook, el]);
}

function patchKids(parent, old, now, svg) {
  if (!old.length && !now.length) return;                         // contenitori riempiti da un altro componente
  const els = Array.from(parent.childNodes), used = new Array(old.length).fill(false), match = [];
  const byKey = new Map();
  old.forEach((o, i) => { if (typeof o === 'object' && o.key !== undefined) byKey.set(o.tag + '|' + o.key, i); });
  let p = 0;
  for (const n of now) {
    let i = -1;
    if (typeof n === 'object' && n.key !== undefined) { const q = byKey.get(n.tag + '|' + n.key); if (q !== undefined && !used[q]) i = q; } else {
      while (p < old.length && (used[p] || (typeof old[p] === 'object' && old[p].key !== undefined))) p++;
      if (p < old.length && same(old[p], n)) i = p; else if (p < old.length) { for (let j = p + 1; j < Math.min(old.length, p + 6); j++) if (!used[j] && same(old[j], n) && (typeof n !== 'object' || n.key === undefined)) { i = j; break; } }
    }
    if (i >= 0) used[i] = true;
    match.push(i);
  }
  old.forEach((o, i) => { if (!used[i] && els[i]) parent.removeChild(els[i]); });     // prima si toglie, cosi' il campo attivo non si sposta
  let cur = parent.firstChild;
  now.forEach((n, j) => {
    const i = match[j];
    if (i < 0) { parent.insertBefore(create(n, svg), cur); return; }
    const el = els[i];
    patch(el, old[i], n, svg);
    if (el === cur) cur = cur.nextSibling; else parent.insertBefore(el, cur);
  });
}

/** Disegna l'albero dentro root, riusando i nodi gia' presenti. */
export function render(root, node, opt = {}) {
  const outer = hooks, f0 = forceValue; hooks = []; forceValue = !!opt.force || f0;
  const now = [node].flat(Infinity).filter((k) => k != null && k !== false);
  if (!root.__kids) root.textContent = '';
  patchKids(root, root.__kids || [], now, root.namespaceURI === NS);
  root.__kids = now;
  const run = hooks; hooks = outer;
  for (const [f, el] of run) f(el);
  forceValue = f0;
}

/** Alla perdita del fuoco il campo mostra il valore effettivamente memorizzato. */
export function watchFields(doc = document) {
  doc.addEventListener('focusout', (e) => {
    const el = e.target;
    if (el && el.__val !== undefined && el.tagName === 'INPUT') setTimeout(() => { if (el !== document.activeElement) { el.value = el.__val; el.removeAttribute('aria-invalid'); } });
  });
}
