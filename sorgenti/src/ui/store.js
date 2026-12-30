// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Stato del programma: progetto aperto, sezione attiva, annulla/ripeti, salvataggio automatico
// e risultati dell'analisi, ricalcolati a ogni modifica.

import { PARTS, loadsOf, partOf, scoped, verify } from '../app/scope.js';
import { newProject, parseProject, serializeProject, withId, isEmptySection } from '../app/project.js';
import { makeSection } from '../app/model.js';
import { UNIT, setForces } from '../app/units.js';

// chiavi con il nome usato fino alla 1.4.1: cambiarle farebbe perdere il lavoro salvato da solo
const SLOT = 'armaslu.progetto.', PREF = 'armaslu.preferenze', WIN = 'armaslu.finestra';
const clone = (o) => JSON.parse(JSON.stringify(o));
const disk = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* memoria non disponibile */ } },
  keys() { try { return Object.keys(localStorage); } catch { return []; } },
};

// ---- salvataggio automatico: ogni finestra ha un posto suo, prenotato con un lucchetto del browser,
// cosi' due finestre aperte insieme non si sovrascrivono e nulla di non salvato va perso.

const slots = () => disk.keys().filter((k) => k.startsWith(SLOT)).map((k) => { try { return { ...JSON.parse(disk.get(k)), id: k.slice(SLOT.length) }; } catch { return null; } }).filter((q) => q && q.json).sort((a, b) => (b.t || 0) - (a.t || 0));
/** Prenota un posto fino alla chiusura della finestra (keep) o controlla solo che sia libero. */
const lock = (id, { keep = true, wait = false } = {}) => new Promise((ok) => {
  try { navigator.locks.request(SLOT + id, wait ? {} : { ifAvailable: true }, (l) => { ok(!!l); return l && keep ? new Promise(() => {}) : null; }).catch(() => ok(true)); } catch { ok(true); }
});
/** I file aperti si ricordano fra una sessione e l'altra: «Salva» riscrive lo stesso file. */
const files = (mode, fn) => new Promise((ok) => {
  try {
    const r = indexedDB.open('armaslu', 1); r.onupgradeneeded = () => r.result.createObjectStore('file'); r.onerror = () => ok(null);
    r.onsuccess = () => { const t = r.result.transaction('file', mode), q = fn(t.objectStore('file')); t.oncomplete = () => { r.result.close(); ok(q.result || null); }; t.onerror = t.onabort = () => { r.result.close(); ok(null); }; };
  } catch { ok(null); }
});

export const PREF_DEFAULTS = {
  theme: 'auto', forces: 'kN', part: 'slu', panels: { kind: true, shape: true, bars: true, stirrups: true, mat: true, member: true, calc: false, sle: true, defl: true, tendons: true, only: true }, groups: {},
  view: { dims: true, labels: true, axes: false, stress: true, diagrams: true }, tab: 'section', tabE: 'section', tabL: 'elem', view3: { dims: true, conc: true }, time: 'lungo', tableH: 236, axisNM: 'x', axisMK: 'x', axisK: 'd', concretes: [], steels: [], design: {}, report: {}, updates: true, skip: '',
};

export const S = {
  p: null, prefs: PREF_DEFAULTS, file: { name: '', handle: null, dirty: false }, results: new Map(), stale: false,
  past: [], future: [], last: { tag: null, t: 0 }, listeners: [], cost: 0, timer: 0, frame: 0, force: false, slot: '', left: [],
};

/** Comandi registrati dai moduli di livello superiore (file, esportazioni): evita dipendenze circolari. */
export const act = {};

export const section = () => S.p.sections[S.p.active];
/** Parte aperta: 'slu', 'sle' o 'ele'. */
export const part = () => (['sle', 'ele'].includes(S.prefs.part) ? S.prefs.part : 'slu');
const slotOf = (s, p) => s.id + '|' + p;
/** Risultato gia' calcolato di una sezione in una parte (di norma quella aperta). */
export const result = (s = section(), p = part()) => { const q = S.results.get(slotOf(s, p)); return q ? q.R : null; };
/** Sezione senza esito: mancano dati o la geometria non e' valida. */
export const notReady = (R) => !R || R.errors.length > 0 || R.todo.length > 0;
export const onRender = (f) => { S.listeners.push(f); };

/** Ridisegna al prossimo fotogramma. */
export function redraw(force = false) {
  S.force ||= force;
  if (S.frame) return;
  S.frame = (document.hidden ? (f) => setTimeout(f, 16) : requestAnimationFrame)(() => { S.frame = 0; const f = S.force; S.force = false; refresh(); for (const l of S.listeners) l(f); });
}

function compute(s, p = part()) {
  const json = JSON.stringify(s), key = slotOf(s, p), q = S.results.get(key);
  if (q && q.json === json) return false;
  const t = performance.now(), o = clone(s); let R;
  try { R = verify(o, p); } catch (e) { console.error(e); R = { part: p, errors: ['Calcolo non riuscito per questi dati: ' + e.message], todo: [], loads: [], checks: [], groups: [], ok: false }; }
  // i risultati si riferiscono alla copia analizzata, non ai dati che intanto possono cambiare
  R.section = scoped(o, p);
  S.results.set(key, { json, R });
  S.cost = performance.now() - t;
  return true;
}

/** Risultati aggiornati di una sezione qualsiasi, calcolati subito se mancano (relazione con tutte le sezioni). */
export function ensure(s, p = part()) { const c = S.cost; compute(s, p); S.cost = c; return result(s, p); }

/** Con calcoli lenti si aspetta una pausa nella digitazione. */
function refresh() {
  const s = section(), q = S.results.get(slotOf(s, part()));
  clearTimeout(S.timer);
  if (S.cost > 70 && q && q.json !== JSON.stringify(s)) { S.stale = true; S.timer = setTimeout(() => { S.stale = false; compute(s); redraw(); }, 220); } else { S.stale = false; compute(s); }
  idle();
}
let idleTimer = 0;
/** Le altre sezioni e le altre parti si calcolano una alla volta, a riposo, per mostrarne l'esito in alto. */
function idle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const late = (q, p) => { const r = S.results.get(slotOf(q, p)); return !(q === section() && p === part()) && (!r || r.json !== JSON.stringify(q)); };
    let s = null, w = null;
    for (const p of [part(), ...PARTS.map(([k]) => k).filter((k) => k !== part())]) if ((s = S.p.sections.find((q) => late(q, p)))) { w = p; break; }
    if (s && compute(s, w)) { S.cost = Math.min(S.cost, 60); redraw(); }
  }, 250);
}

const snap = () => JSON.stringify({ sections: S.p.sections, active: S.p.active, info: S.p.info, units: S.p.units });
function restore(json) { const d = JSON.parse(json); Object.assign(S.p, d); }

let saveTimer = 0;
function changed() {
  S.file.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveLocal, 400);
  redraw();
}
export function saveLocal() { clearTimeout(saveTimer); return !!S.p && disk.set(SLOT + S.slot, JSON.stringify({ json: serializeProject(S.p), name: S.file.name, dirty: S.file.dirty, t: Date.now() })); }
/** Associa (o scioglie) il file su disco del progetto aperto. */
export function setFile(f) { S.file = f; files('readwrite', (o) => (f.handle ? o.put(f.handle, S.slot) : o.delete(S.slot))); saveLocal(); redraw(); }

/**
 * Modifica il progetto. fn riceve (sezione, progetto). Modifiche ravvicinate con lo stesso tag
 * (es. la digitazione in un campo) contano come una sola per l'annullamento.
 */
export function update(fn, tag = null) {
  const now = Date.now();
  if (!(tag && tag === S.last.tag && (tag[0] === '!' || now - S.last.t < 1400))) { S.past.push(snap()); if (S.past.length > 200) S.past.shift(); }
  S.last = { tag, t: now }; S.future = [];
  fn(section(), S.p);
  changed();
}
/** Come update ma senza lasciare traccia nell'annullamento (es. riga selezionata). */
export function touch(fn) { fn(section(), S.p); redraw(); clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 400); }

export function undo() { if (!S.past.length) return; S.future.push(snap()); restore(S.past.pop()); S.pickBar = null; S.last = { tag: null, t: 0 }; changed(); redraw(true); }
export function redo() { if (!S.future.length) return; S.past.push(snap()); restore(S.future.pop()); S.pickBar = null; S.last = { tag: null, t: 0 }; changed(); redraw(true); }

/** Aggiunge una sezione; se quella aperta e' ancora del tutto vuota ne prende il posto, cosi' non resta una scheda inutile. */
export function addSection(s, at = S.p.sections.length) {
  const q = withId(s), swap = isEmptySection(section()) && !isEmptySection(q);
  update((_, p) => { if (swap) at = p.active; p.sections.splice(at, swap ? 1 : 0, q); p.active = at; });
}
export function duplicateSection(i) {
  const s = clone(S.p.sections[i]), names = new Set(S.p.sections.map((q) => q.name)), base = s.name.replace(/ \(\d+\)$/, '');
  let n = 2; while (names.has(`${base} (${n})`)) n++;
  s.name = `${base} (${n})`;
  addSection(s, i + 1);
}
export function removeSection(i) { update((_, p) => { p.sections.splice(i, 1); p.active = Math.max(0, Math.min(p.active > i ? p.active - 1 : p.active, p.sections.length - 1)); }); }
export function activate(i) { touch((_, p) => { p.active = i; }); redraw(true); }
const picked = new Map();
/** Apre una parte. La sezione resta la stessa; combinazioni ultime e di esercizio ricordano ognuna quella scelta. */
export function setPart(p) {
  if (p === part() || !PARTS.some(([k, , , shut]) => k === p && !shut)) return;
  const s = section(), was = s.loads[s.sel], from = loadsOf(part()), to = loadsOf(p); if (was && partOf(was) === from) picked.set(slotOf(s, from), s.sel);
  const i = picked.get(slotOf(s, to)), own = s.loads.findIndex((l) => partOf(l) === to), at = i != null && s.loads[i] && partOf(s.loads[i]) === to ? i : own;
  S.prefs.part = p; if (at >= 0) touch((q) => { q.sel = at; });
  setPrefs(() => {}); redraw(true);
}

export function openProject(p, file = {}) {
  S.p = p; S.results.clear(); S.past = []; S.future = []; S.last = { tag: null, t: 0 };
  setFile({ name: '', handle: null, dirty: false, ...file }); redraw(true);
}
/** Riprende un lavoro lasciato da una finestra chiusa, se nel frattempo non l'ha preso un'altra. */
export async function takeLeft(q) {
  S.left = S.left.filter((x) => x !== q);
  if (!disk.get(SLOT + q.id) || !(await lock(q.id, { keep: false }))) throw new Error('Questo progetto è già aperto in un’altra finestra.');
  openProject(parseProject(q.json), { name: q.name || '', dirty: !!q.dirty, handle: await files('readonly', (o) => o.get(q.id)) });
  drop(q.id);
}
function drop(id) { disk.del(SLOT + id); files('readwrite', (o) => o.delete(id)); }
export function dropLeft() { for (const q of S.left) drop(q.id); S.left = []; redraw(); }

/**
 * Avvio. Una pagina ricaricata riprende dal proprio posto; altrimenti si apre il progetto dato oppure
 * la sezione vuota, e i lavori delle finestre chiuse restano da riprendere (S.left). Restituisce { note, resumed }.
 */
export async function start(given) {
  const pr = disk.get(PREF);
  try { const d = pr ? JSON.parse(pr) : {}; S.prefs = { ...PREF_DEFAULTS, ...d, panels: { ...PREF_DEFAULTS.panels, ...d.panels }, view: { ...PREF_DEFAULTS.view, ...d.view } }; } catch { S.prefs = clone(PREF_DEFAULTS); }
  setForces(S.prefs.forces); S.prefs.forces = UNIT.id;
  const all = slots(), use = (q) => { try { S.p = parseProject(q.json); S.file = { name: q.name || '', handle: null, dirty: !!q.dirty }; S.slot = q.id; return true; } catch { return false; } };
  let was = null, note = null, mine = null;
  try { was = sessionStorage.getItem(WIN); } catch { /* memoria non disponibile */ }
  if (was) mine = all.find((q) => q.id === was && use(q));
  if (mine) lock(mine.id, { wait: true });
  else {
    if (given) { try { S.p = given.p || parseProject(given.text); S.file = { name: given.name || '', handle: null, dirty: !!given.dirty }; } catch (e) { note = e.message; } }
    S.slot = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); lock(S.slot);
    S.p ||= newProject();
    try { sessionStorage.setItem(WIN, S.slot); } catch { /* memoria non disponibile */ }
  }
  const f = S.file; files('readonly', (o) => o.get(S.slot)).then((h) => { if (h) f.handle = h; });
  // delle finestre chiuse restano i lavori non salvati in un file, al massimo gli ultimi venti, e l'ultimo progetto aperto da un file
  const blank = (q) => { try { return parseProject(q.json).sections.every(isEmptySection); } catch { return false; } };
  for (const q of all) if (q.id !== S.slot && (await lock(q.id, { keep: false }))) { if ((q.dirty || (q.name && !S.left.length)) && S.left.length < 20 && !blank(q)) S.left.push(q); else drop(q.id); }
  return { note, resumed: !!mine };
}
export function setPrefs(fn) { fn(S.prefs); disk.set(PREF, JSON.stringify(S.prefs)); redraw(); }
/** Unita' di forze, momenti e tensioni. I dati restano in kN e MPa; i risultati si rifanno perche' alcuni testi e i grafici tengono i numeri gia' convertiti. */
export function setForcesUnit(id) { setForces(id); S.results.clear(); setPrefs((p) => { p.forces = UNIT.id; }); redraw(true); }
export { makeSection, clone };
