// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Finestra principale: barra in alto, schede delle sezioni, disposizione e scorciatoie.

import { WORD_W, mark, word } from './logo.js';
import { h, render, watchFields } from './vdom.js';
import { S, start, onRender, redraw, update, undo, redo, activate, duplicateSection, removeSection, addSection, setPrefs, saveLocal, section, notReady, part, setPart, setForcesUnit, result } from './store.js';
import { FORCES, UNIT } from '../app/units.js';
import { PARTS, ELEMENTS, SOON } from '../app/scope.js';
import { btn, seg, icon, menu, closeMenu, toast, tip, cx } from './controls.js';
import { Panels, goTo } from './panels.js';
import { Center, isDark, deletePicked, tabNow, V } from './views.js';
import { Loads } from './loads.js';
import { Results } from './results.js';
import { Dialog, closeDialog, openHelp, openNotice } from './dialogs.js';
import { NOTICE_V } from '../app/notice.js';
import { UpdateCard, checkUpdates } from './updates.js';
import { Report, openReport, closeReport, printReport } from './report.js';
import { openFile, openMenu, givenFile, saveFile, newFile, exportDxf, exportLoads, watchDrop } from './files.js';
import { TEMPLATES, EXAMPLES, emptySection, nextName, isEmptySection } from '../app/project.js';
import { verdictText, noLoads, noShear } from '../app/explain.js';

let naming = null, nameWas = '';
const startNaming = (s) => { naming = s.id; nameWas = s.name; redraw(); };
/** Chiude la rinomina; con undoIt torna il nome di prima. */
function endNaming(i, undoIt = false) {
  if (naming === null) return;
  const s = S.p.sections[i], name = undoIt ? nameWas : s.name.trim() || nameWas || 'Sezione'; naming = null;
  if (name !== s.name) update((_, p) => { p.sections[i].name = name; }, 'name' + s.id);
  redraw();
}

const logo = () => h('div', { class: 'logo', role: 'img', 'aria-label': 'MConcrete' }, h('svg', { width: 32, height: 31, viewBox: '13 13 74 72', 'aria-hidden': 'true' }, mark().map(([t, a]) => h(t, a))), h('svg', { class: 'word', width: 112, height: 18.4, viewBox: `0 -74 ${WORD_W} 74`, 'aria-hidden': 'true' }, word('currentColor', 'currentColor').map(([t, a]) => h(t, a))));

const BLANK = { label: 'Sezione vuota', hint: 'Misure, armature e sollecitazioni le scrivi tu' };
const newMenu = (e) => menu(e.currentTarget, [{ sep: true, label: 'Nuovo progetto' }, { ...BLANK, on: () => newFile() }, { sep: true, label: 'Oppure da un modello già compilato' }, ...TEMPLATES.map((t) => ({ label: t.label, hint: t.hint, on: () => newFile([t.make()]) }))]);
const exMenu = (e) => menu(e.currentTarget, [{ sep: true, label: 'Aggiungi al progetto un esempio' }, ...EXAMPLES.map((t) => ({ label: t.label, hint: t.hint, on: () => { addSection(t.make()); if (t.part) setPart(t.part); } }))]);
const expMenu = (e) => menu(e.currentTarget, [{ label: 'Relazione: riepilogo di confronto (stampa, PDF)', on: openReport }, { label: 'Disegno della sezione in DXF', on: exportDxf }, { label: 'Verifiche e combinazioni in Excel', on: () => exportLoads('xlsx') }, { label: 'Combinazioni in CSV', on: () => exportLoads('csv') }, { sep: true }, { label: 'Salva una copia del progetto…', on: () => saveFile(true) }]);

const stateOf = (R) => (notReady(R) || noLoads(R) || noShear(R) ? 'none' : !R.ok ? 'bad' : R.look ? 'look' : R.unmet && R.unmet.length ? 'warn' : 'ok');
const dot = (st) => h('span', { class: 'dot ' + st, 'aria-hidden': 'true' }, st === 'ok' ? icon('check', 10) : st === 'bad' ? icon('close', 10) : st === 'warn' ? '!' : st === 'look' ? '?' : null);

/** Le tre parti del programma. La sezione e' la stessa in tutte: qui si sceglie che cosa si studia. */
function Parts() {
  const now = part(), s = section();
  return h('nav', { class: 'parts', 'aria-label': 'Parti del programma' }, PARTS.map(([k, t, what, shut]) => {
    const R = shut ? null : result(s, k), st = stateOf(R), on = k === now;
    return h('button', { type: 'button', key: k, class: cx(on && 'on', shut && 'shut'), disabled: !!shut, 'aria-current': on ? 'page' : null, title: shut ? `${SOON[0].toUpperCase() + SOON.slice(1)}. Qui andranno: ${ELEMENTS.join(', ').toLowerCase()}` : `${t}: ${notReady(R) ? 'da completare' : verdictText(R)}`, onclick: () => { if (on) return; V.edit = false; V.hover = null; S.pickBar = null; setPart(k); } },
      shut ? h('span', { class: 'dot none' }, icon('lock', 12)) : dot(st), h('span', { class: 'pt' }, h('b', null, t), h('small', null, shut ? `${what}: ${SOON}` : what)));
  }));
}

let shownTab = null;
/** Porta in vista la scheda attiva quando cambia. */
const reveal = (el) => { const id = section().id + S.p.sections.length; if (id === shownTab) return; shownTab = id; const t = el.querySelector('.sec.on'); if (t) { if (t.offsetLeft < el.scrollLeft) el.scrollLeft = t.offsetLeft - 8; else if (t.offsetLeft + t.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = t.offsetLeft + t.offsetWidth - el.clientWidth + 8; } };

function secTabs() {
  const p = S.p;
  return h('nav', { class: 'secs', 'aria-label': 'Sezioni del progetto' }, h('div', { class: 'strip', onwheel: (e) => { if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY; }, hook: reveal }, p.sections.map((s, i) => {
    const R = result(s), on = i === p.active, st = stateOf(R);
    const more = (e) => menu(e.currentTarget || e, [{ label: 'Rinomina', on: () => startNaming(s) }, { label: 'Duplica', on: () => duplicateSection(i) }, { label: 'Sposta a sinistra', disabled: i === 0, on: () => move(i, -1) }, { label: 'Sposta a destra', disabled: i === p.sections.length - 1, on: () => move(i, 1) }, { sep: true }, { label: 'Elimina', danger: true, disabled: p.sections.length === 1, on: () => { removeSection(i); toast(`Sezione «${s.name}» eliminata. Ctrl+Z per recuperarla.`); } }]);
    return h('div', { class: cx('sec', on && 'on'), key: s.id, oncontextmenu: (e) => { e.preventDefault(); more({ x: e.clientX, y: e.clientY }); } },
      naming === s.id ? h('input', { type: 'text', class: 'ren', value: s.name, 'aria-label': 'Nome della sezione', hook: (el) => { if (!el.dataset.go) { el.dataset.go = 1; setTimeout(() => { el.focus(); el.select(); }); } }, oninput: (e) => update((_, q2) => { q2.sections[i].name = e.target.value.slice(0, 80); }, 'name' + s.id), onblur: () => endNaming(i), onkeydown: (e) => { if (e.key === 'Enter') endNaming(i); else if (e.key === 'Escape') { e.stopPropagation(); endNaming(i, true); } } })
        : h('button', { type: 'button', class: 'nm', title: `${s.name}${R && R.ok !== undefined && st !== 'none' && !R.onlyBars ? `: ${verdictText(R)}` : ''}`, 'aria-current': on ? 'page' : null, onclick: () => { if (!on) { V.edit = false; S.pickBar = null; activate(i); } }, ondblclick: () => startNaming(s) }, dot(st), h('span', { class: 'tx' }, s.name || 'Sezione')),
      on && naming !== s.id ? h('button', { type: 'button', class: 'mini', title: 'Rinomina, duplica, elimina', 'aria-label': 'Azioni sulla sezione', onclick: more }, icon('down', 12)) : null);
  })), p.sections.length > 5 ? btn('', (e) => menu(e.currentTarget, p.sections.map((s, i) => { const R = result(s); return { label: s.name || 'Sezione', hint: notReady(R) ? 'Da completare' : R.onlyBars ? 'Solo barre' : verdictText(R).replace(/^./, (c) => c.toUpperCase()), on: () => { if (i !== S.p.active) { V.edit = false; S.pickBar = null; activate(i); } } }; })), { icon: 'down', quiet: true, title: `Elenco delle ${p.sections.length} sezioni` }) : null, btn('', (e) => menu(e.currentTarget, [{ sep: true, label: 'Nuova sezione' }, { ...BLANK, on: () => { addSection(emptySection(nextName(S.p.sections))); goTo('shape'); } }, { sep: true, label: 'Oppure da un modello già compilato' }, ...TEMPLATES.map((t) => ({ label: t.label, hint: t.hint, on: () => addSection(t.make()) })), { sep: true }, { label: 'Duplica quella attuale', on: () => duplicateSection(S.p.active) }]), { icon: 'plus', quiet: true, title: 'Aggiungi una sezione al progetto' }));
}
const move = (i, d) => update((_, p) => { const [s] = p.sections.splice(i, 1); p.sections.splice(i + d, 0, s); p.active = i + d; });

function Top() {
  const f = S.file, dark = isDark();
  return h('header', { class: 'top' }, logo(),
    h('div', { class: 'acts' }, btn('Nuovo', newMenu, { icon: 'file', quiet: true, title: 'Nuovo progetto' }), btn('Apri', openMenu, { icon: 'open', quiet: true, title: 'Apri un progetto, un file .slu di VcaSlu o un DXF (Ctrl+O)' }), btn('Salva', () => saveFile(), { icon: 'save', quiet: true, title: `${f.name ? f.name + ': ' : ''}${f.dirty ? 'modifiche non salvate in un file' : 'salvato'} (Ctrl+S)`, cls: f.dirty ? 'dirty' : '' }), btn('Esporta', expMenu, { icon: 'export', quiet: true }), btn('Esempi', exMenu, { icon: 'library', quiet: true })),
    secTabs(),
    h('div', { class: 'acts end' }, btn('', undo, { icon: 'undo', quiet: true, title: 'Annulla (Ctrl+Z)', disabled: !S.past.length }), btn('', redo, { icon: 'redo', quiet: true, title: 'Ripeti (Ctrl+Y)', disabled: !S.future.length }),
      seg(S.p.units, [['cm', 'cm'], ['mm', 'mm']], (v) => { update((_, p) => { p.units = v; }); redraw(true); }, { title: 'Unità delle lunghezze' }),
      seg(UNIT.id, FORCES, setForcesUnit, { title: 'Unità di forze, momenti e tensioni' }),
      btn('', () => setPrefs((p) => { p.theme = dark ? 'light' : 'dark'; }), { icon: dark ? 'sun' : 'moon', quiet: true, title: dark ? 'Tema chiaro' : 'Tema scuro' }), btn('', openHelp, { icon: 'help', quiet: true, title: 'Convenzioni e scorciatoie' }), btn('Relazione', openReport, { icon: 'report', title: 'Riepilogo di confronto (Ctrl+P)', cls: 'rel' })));
}

function view(force) {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document.title = `${S.file.dirty ? '• ' : ''}${S.file.name || S.p.info.title || section().name} – MConcrete`;
  render(document.getElementById('app'), [h('div', { class: 'shell', key: 'shell', 'aria-hidden': S.report ? 'true' : null }, Top(), Parts(), h('div', { class: 'work' }, Panels(), Center(tabNow() === 'props' ? null : Loads()), Results())), Report(), UpdateCard(), Dialog()], { force });
}

function keys(e) {
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, field = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === 'Escape') { if (S.dialog) { closeDialog(); e.preventDefault(); } else if (S.update) { S.update = null; redraw(); e.preventDefault(); } else if (S.report) { closeReport(); e.preventDefault(); } return; }
  if (ctrl && k === 's') { e.preventDefault(); saveFile(e.shiftKey); } else if (ctrl && k === 'o') { e.preventDefault(); openFile(); } else if (ctrl && k === 'p') { e.preventDefault(); if (S.report) printReport(); else openReport(); } else if (ctrl && !S.dialog && (k === 'z' || k === 'y')) {
    if (e.target.tagName === 'TEXTAREA') return;
    e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && !field && !S.dialog && !S.report && deletePicked()) e.preventDefault();
}

export async function boot() {
  const g = await givenFile(window.MCONCRETE_FILE), { note, resumed } = await start(g.project);
  onRender(view);
  watchFields(); watchDrop();
  addEventListener('keydown', keys); addEventListener('pagehide', saveLocal); addEventListener('blur', () => closeMenu()); addEventListener('resize', () => { closeMenu(); tip(null, null); shownTab = null; redraw(); });
  // il lavoro si salva da solo; si avvisa prima di chiudere solo se il salvataggio automatico non riesce
  addEventListener('beforeunload', (e) => { if (S.file.dirty && !saveLocal()) e.preventDefault(); });
  redraw(true);
  const ready = () => { if (!g.after && isEmptySection(section())) goTo('shape'); setTimeout(checkUpdates, 1500); };
  if (S.prefs.notice === NOTICE_V) ready(); else openNotice(ready);
  if (note) setTimeout(() => toast(note, { error: true }), 300);
  else if (g.after && !resumed) setTimeout(g.after, 100);
}
