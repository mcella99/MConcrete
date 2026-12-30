// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Finestre: progetto dell'armatura, libreria dei materiali, importazione DXF, testo da incollare, guida.

import { checkUpdates, current } from './updates.js';
import { h, rich } from './vdom.js';
import { S, section, result, update, setPrefs, redraw, addSection, clone, act } from './store.js';
import { btn, seg, select, num, row, check, icon, len, lenUnit, unitOf, toast, cx, pick } from './controls.js';
import { sectionScene } from './scene.js';
import { colors } from './views.js';
import { DESIGN_DEFAULTS, DATA_LIMITS, designSection, designKind } from '../app/design.js';
import { valueText, refText } from '../app/explain.js';
import { makeSection, describeShape } from '../app/model.js';
import { LOCK, SLU_LOCK, NOT_CHECKED, isSeismic, isShut, partOf, scoped, verify } from '../app/scope.js';
import { dxfToSection, guessUnit } from '../io/dxf.js';
import { BAR_DIAMETERS } from '../engine/materials.js';
import { fmt, plain, ratioText } from '../app/format.js';
import { UNIT } from '../app/units.js';
import { COPYRIGHT, NOTICE, NOTICE_SHORT, NOTICE_V } from '../app/notice.js';

let back = null;
/** L'avvertenza da accettare resta aperta: le altre finestre aspettano il loro turno. */
const open = (d) => { if (S.dialog && S.dialog.must) { S.dialog.next = d; return; } back = document.activeElement; S.dialog = d; redraw(); setTimeout(() => { const el = document.querySelector('.dlg [autofocus], .dlg .primary, .dlg button'); if (el) el.focus(); }, 40); };
export function closeDialog() { if (!S.dialog || S.dialog.must) return; if (S.dialog.stop) S.dialog.stop(); S.dialog = null; redraw(); if (back && back.isConnected) back.focus(); back = null; }

const frame = (title, body, foot, o = {}) => h('div', { class: 'veil', key: 'veil', onpointerdown: (e) => { if (e.target === e.currentTarget && !o.keep) closeDialog(); } },
  h('div', { class: cx('dlg', o.cls), role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onkeydown: trap }, h('header', null, h('h2', null, title), o.keep ? null : btn('', closeDialog, { icon: 'close', quiet: true, title: 'Chiudi' })), h('div', { class: 'dlg-b' }, body), foot ? h('footer', null, foot) : null));
function trap(e) {
  if (e.key !== 'Tab') return;
  const f = [...e.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, a[href]')]; if (!f.length) return;
  const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
}

// ---------------------------------------------------------------- progetto dell'armatura

const KIND = { layers: 'Barre a strati', perimeter: 'Barre sui quattro lati', ring: 'Barre in cerchio', contour: 'Barre lungo il contorno' };

export function openDesign() {
  const R = result(), miss = R && R.todo.find((q) => q.id === 'shape' || q.id === 'cover' || q.id === 'mat' || q.id === 'tendons' || q.id === 'only' || q.id === 'loads' || (SLU_LOCK.shear && q.id === 'stirrups'));
  if (miss) { toast(miss.text, { error: true }); return; }
  if (!R || R.errors.length || R.onlyBars) { toast('Completa prima la geometria della sezione.', { error: true }); return; }
  open({ type: 'design', opt: { ...DESIGN_DEFAULTS, phis: [12, 14, 16, 18, 20, 22, 24], phiSt: [8, 10], ...S.prefs.design, sizing: 'no' }, run: 0, res: null, busy: false, stop() { this.run++; } });
  runDesign();
}
async function runDesign() {
  const d = S.dialog, id = ++d.run, s = clone(section()); d.busy = true; d.prog = 0; d.name = s.name; redraw();
  setPrefs((p) => { const { sizing, ...o } = d.opt; p.design = o; });
  let res; const t = performance.now();
  try { res = await designSection(scoped(s), { ...d.opt, lock: SLU_LOCK }, (v) => { if (S.dialog === d && d.run === id) { d.prog = v; redraw(); } }); } catch (e) { console.error(e); res = { solutions: [], message: 'Il progetto non è riuscito per questi dati: ' + e.message }; }
  if (S.dialog !== d || d.run !== id) return;
  d.res = res; d.busy = false; d.time = performance.now() - t; redraw();
}
let wait = 0;
const opt = (f) => { const d = S.dialog; f(d.opt); d.run++; d.busy = true; redraw(); clearTimeout(wait); wait = setTimeout(() => { if (S.dialog === d) runDesign(); }, 350); };
const chips = (all, sel, on) => h('div', { class: 'chips' }, all.map((v) => h('button', { type: 'button', class: sel.includes(v) ? 'on' : '', 'aria-pressed': String(sel.includes(v)), onclick: () => { const n = sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v].sort((a, b) => a - b); if (n.length) on(n); } }, 'φ' + v)));

function apply(q) {
  const n = section().name;
  update((s) => { Object.assign(s, clone({ shape: q.s.shape, bars: q.s.bars, stirrups: q.s.stirrups })); });
  closeDialog(); toast(`Armatura applicata a «${n}». Si può annullare con Ctrl+Z.`);
}
const stText = (s) => { const t = s.stirrups, seis = isSeismic(s), legs = s.bars.mode === 'perimeter' ? (t.tiesB + t.tiesH ? `, ${t.tiesB + t.tiesH} legatur${t.tiesB + t.tiesH === 1 ? 'a' : 'e'}` : '') : t.legsY > 2 ? `, ${t.legsY} bracci` : ''; return `φ${t.phi}/${plain(t.s / 10, 1)}${seis ? ` e φ${t.phi}/${plain(t.sc / 10, 1)}` : ''}${legs}`; };
const layerText = (s) => { const pos = { top: 'sup.', bottom: 'inf.', side: 'parete', y: 'quota' }; return s.bars.mode === 'layers' ? s.bars.layers.filter((l) => l.n > 0).map((l) => `${pos[l.pos]} ${l.pos === 'side' ? '2×' : ''}${l.n}φ${l.phi}${l.n2 > 0 ? `+${l.n2}φ${l.phi2}` : ''}`).join(', ') : null; };

function DesignDialog(d) {
  const s = section(), R1 = result(), o = d.opt, r = d.res, C = colors(), kind = designKind(s), can = ['rect', 'tee', 'ell', 'circ'].includes(s.shape.type), col = s.member.type === 'pilastro', rect = s.shape.type === 'rect', best = r && r.solutions[0], data = best ? best.R.unmet.filter((q) => DATA_LIMITS.has(q.id)) : [];
  const nl = s.loads.filter((l) => !isShut(l) && partOf(l) === 'slu').length, dimName = { b: 'base', h: 'altezza', D: 'diametro' };
  return frame('Progetta armatura', h('div', { class: 'des' },
    h('div', { class: 'des-o' },
      h('p', { class: 'lead' }, `${R1 && R1.kind ? `${R1.kind.label}${R1.kind.id === 'retta' ? ', N = 0' : ''}. ` : ''}${KIND[kind]}, per ${nl === 1 ? 'la combinazione assegnata' : `tutte le ${nl} combinazioni ultime`}: resistenza${SLU_LOCK.shear ? '' : ', taglio'} e limiti normativi. Tensioni, fessure e freccia si controllano poi nella parte «SLE».${SLU_LOCK.shear ? ' Le staffe restano quelle della sezione: il loro passo si decide nella parte «Elementi».' : ''}`),
      h('div', { class: 'fg' }, h('span', { class: 'lab' }, 'Diametri delle barre'), chips(BAR_DIAMETERS.filter((v) => v >= (col ? 12 : 10)), o.phis, (v) => opt((q) => { q.phis = v; }))),
      SLU_LOCK.shear ? null : h('div', { class: 'fg' }, h('span', { class: 'lab' }, 'Diametri delle staffe'), chips([6, 8, 10, 12, 14], o.phiSt, (v) => opt((q) => { q.phiSt = v; }))),
      row('Coefficiente massimo', num(o.target, (v) => opt((q) => { q.target = v; }), { min: 0.3, max: 1, step: 0.05 }), { key: 'tg', title: 'Meno di 1 per lasciare un margine' }),
      kind === 'layers' ? row('Armatura compressa / tesa, almeno', num(o.comp * 100, (v) => opt((q) => { q.comp = v / 100; }), { min: 0, max: 100, step: 5, dec: 0 }), { unit: '%', key: 'co' }) : null,
      kind === 'layers' ? row('File di barre per lembo', select(o.rows, [[1, 'una'], [2, 'fino a due']], (v) => opt((q) => { q.rows = +v; })), { key: 'ro' }) : null,
      kind !== 'ring' && kind !== 'contour' ? check('Ammetti due diametri', o.mix, (v) => opt((q) => { q.mix = v; }), { key: 'mx' }) : null,
      can ? h('div', { class: 'fg' }, h('span', { class: 'lab' }, 'Dimensioni della sezione'), select(o.sizing, [['no', 'Assegnate'], ...(rect ? [['b', "Cerca la base, altezza fissa"], ['h', "Cerca l'altezza, base fissa"]] : [['h', s.shape.type === 'circ' ? 'Cerca il diametro' : "Cerca l'altezza"]])], (v) => opt((q) => { q.sizing = v; }), { label: 'Dimensioni della sezione' }),
        o.sizing !== 'no' ? [row('Passo di arrotondamento', len(o.step, (v) => opt((q) => { q.step = v; }), { min: 10 }), { unit: lenUnit(), key: 'st' }), row('Percentuale massima', num(o.rho, (v) => opt((q) => { q.rho = v; }), { min: 0.2, max: 4, step: 0.1 }), { sym: 'ρ', unit: '%', key: 'rh' }), col ? null : row('Profondità relativa massima', num(o.xd, (v) => opt((q) => { q.xd = v; }), { min: 0.1, max: 0.64, step: 0.05 }), { sym: 'x/d', key: 'xd' })] : null) : null),
    h('div', { class: cx('des-r', d.busy && 'busy') },
      d.busy ? h('div', { class: 'prog' }, h('i', { style: { width: `${Math.round((d.prog || 0) * 100)}%` } })) : null,
      r && r.message ? h('div', { class: 'blank' }, icon('warn', 22), h('p', null, r.message)) : null,
      best && r.sized ? h('p', { class: 'sized' }, `Dimensione trovata: ${dimName[r.sized.key]} ${plain(r.sized.v / unitOf().k, 1)} ${lenUnit()}.`) : null,
      data.length ? h('p', { class: 'lm data-lim' }, icon('warn', 13), h('span', null, 'Con qualunque armatura restano fuori dai limiti: ', data.map((u, j) => [j ? '; ' : '', rich(u.label), ' ', rich(valueText(u)), ` (${refText(u.ref)})`]), '.')) : null,
      r && r.solutions.length ? h('div', { class: 'sols' }, r.solutions.map((q, i) => h('article', { class: cx('sol', i === 0 && 'first'), key: 'q' + i },
        sectionScene(q.s, q.R, { w: 150, h: 132, C, L: null, id: 'd' + i, show: { dims: false, labels: false, axes: false, diagrams: false, stress: false } }).node,
        h('div', { class: 'sol-t' }, h('h3', null, q.label, i === 0 ? h('small', null, 'la più leggera e semplice') : null), layerText(q.s) ? h('p', null, layerText(q.s)) : null, SLU_LOCK.shear ? null : h('p', null, `Staffe ${stText(q.s)}`), r.sized ? h('p', null, describeShape(q.s)) : null, h('p', { class: 'q' }, h('span', null, `${fmt(q.kg, 1)} kg/m`), h('span', null, `ρ ${fmt((q.As / q.R.props.A) * 100, 2)}%`), h('span', null, 'coefficiente ', h('b', null, ratioText(q.ratio)))), q.unmet.length ? h('p', { class: 'lm' }, icon('warn', 13), h('span', null, 'Limiti non rispettati: ', q.unmet.map((u, j) => [j ? '; ' : '', rich(u.label), ' ', rich(valueText(u))]))) : null),
        btn('Applica', () => apply(q), { primary: i === 0, title: SLU_LOCK.shear ? 'Sostituisce le barre della sezione' : 'Sostituisce armature e staffe della sezione' })))) : d.busy && !r ? h('div', { class: 'blank' }, h('p', null, 'Ricerca in corso…')) : null)),
  h('p', { class: 'hint' }, 'Ogni proposta è ricontrollata con la stessa analisi della scheda Risultati.'), { cls: 'wide' });
}

// ---------------------------------------------------------------- libreria dei materiali

export function openMaterials() { open({ type: 'mat', tab: 'c' }); }
function MaterialsDialog(d) {
  const P = S.prefs, conc = d.tab === 'c', list = conc ? P.concretes : P.steels, key = conc ? 'concretes' : 'steels';
  const put = (i, k) => (v) => setPrefs((p) => { p[key][i][k] = v; }), cols = conc ? [['fck', `f_{ck} [${UNIT.s}]`, 1], ['fcd', `f_{cd} [${UNIT.s}]`, 2, 'calcolata'], ['ec2', 'ε_{c2} [‰]', 2, '2,00'], ['ecu', 'ε_{cu} [‰]', 2, '3,50']] : [['fyk', `f_{yk} [${UNIT.s}]`, 1], ['ftk', `f_{tk} [${UNIT.s}]`, 1], ['euk', 'ε_{uk} [%]', 2]];
  const k = (c) => (c === 'ec2' || c === 'ecu' ? 1e-3 : c === 'euk' ? 1e-2 : UNIT.kS);
  return frame('Libreria dei materiali', [
    h('p', { class: 'lead' }, 'Le classi della norma e gli acciai storici sono già negli elenchi. Qui si aggiungono materiali propri: restano memorizzati su questo computer.'),
    seg(d.tab, [['c', 'Calcestruzzi'], ['s', 'Acciai']], (v) => { d.tab = v; redraw(); }),
    list.length ? h('table', { class: 'grid mats' }, h('thead', null, h('tr', null, h('th', null, 'Nome'), cols.map((c) => h('th', null, rich(c[1]))), h('th', { class: 'x' }, ''))), h('tbody', null, list.map((m, i) => h('tr', { key: 'm' + i }, h('td', null, h('input', { type: 'text', value: m.name, 'aria-label': 'Nome del materiale', oninput: (e) => put(i, 'name')(e.target.value) })), cols.map(([c, t, dec, ph]) => h('td', null, num(m[c] ?? null, put(i, c), { k: k(c), dec, min: 0, label: t, ...(ph ? { empty: null, placeholder: ph } : {}) }))), h('td', { class: 'x' }, h('button', { type: 'button', class: 'mini', title: 'Elimina', 'aria-label': 'Elimina ' + m.name, onclick: () => setPrefs((p) => { p[key].splice(i, 1); }) }, icon('close', 12))))))) : h('p', { class: 'blank' }, 'Nessun materiale personale.'),
    btn('Aggiungi', () => setPrefs((p) => { p[key].push(conc ? { name: `Calcestruzzo ${p[key].length + 1}`, fck: 25, fcd: null, ec2: null, ecu: null } : { name: `Acciaio ${p[key].length + 1}`, fyk: 450, ftk: 540, euk: 0.075, k: 1.15 }); }), { icon: 'plus', quiet: true })], btn('Fine', closeDialog, { primary: true }));
}

// ---------------------------------------------------------------- DXF

export function openDxfPicker() { pick('.dxf', (f) => act.load(f).catch((e) => toast(e.message, { error: true }))); }
export function openDxf(data, name) {
  if (!data.loops.length && !data.circles.length) { toast('Nel DXF non ci sono polilinee chiuse né cerchi.', { error: true }); return; }
  const by = (k) => data.layers.filter((l) => l[k]).sort((a, b) => b[k] - a[k]), L = by('loops'), B = by('circles'), like = (l, re) => l.find((q) => re.test(q.name));
  const tend = LOCK.prestress ? null : like(B, /cav|tref|prec/i);
  open({ type: 'dxf', data, name, sel: { section: L.length === 1 ? L[0].name : like(L, /sez|cls|calc|cont/i) ? like(L, /sez|cls|calc|cont/i).name : '*', bars: (B.filter((q) => q !== tend)[0] || { name: '' }).name, tendons: tend ? tend.name : '', unit: data.unit || guessUnit(data) } });
}
function DxfDialog(d) {
  const { layers } = d.data, opts = (k, none) => [...(none ? [['', none]] : [['*', 'Tutti i layer']]), ...layers.filter((l) => l[k]).map((l) => [l.name, `${l.name} (${l[k]})`])], set = (k) => (v) => { d.sel[k] = k === 'unit' ? +v : v; redraw(); };
  const q = dxfToSection(d.data, d.sel), ok = q.contours.length > 0, mk = () => makeSection({ name: d.name.replace(/\.dxf$/i, '').slice(0, 60), shape: { type: 'poly', contours: q.contours }, bars: { mode: 'free', free: q.bars }, tendons: q.tendons, member: { type: 'generica' }, concrete: section().concrete, steel: section().steel, loads: section().loads, kind: section().kind, axis: section().axis });
  let view = null; if (ok) { const s = mk(), R = verify(s); view = R.errors.length ? h('p', { class: 'blank' }, R.errors[0]) : sectionScene(s, R, { w: 380, h: 300, C: colors(), L: null, id: 'dx', unit: { k: unitOf().k }, show: { dims: true, labels: false, axes: false, diagrams: false, stress: false } }).node; }
  return frame('Importa da DXF', h('div', { class: 'dxf' }, h('div', null,
    row('Contorno', select(d.sel.section, opts('loops'), set('section')), { wide: true, key: 'c' }), row('Barre', select(d.sel.bars, opts('circles', 'nessuna'), set('bars')), { wide: true, key: 'b' }), LOCK.prestress ? null : row('Cavi da precompressione', select(d.sel.tendons, opts('circles', 'nessuno'), set('tendons')), { wide: true, key: 't' }),
    row('Unità del disegno', select(d.sel.unit, [[1, 'millimetri'], [10, 'centimetri'], [1000, 'metri'], [25.4, 'pollici']], set('unit')), { wide: true, key: 'u' }),
    h('p', { class: 'hint' }, ok ? `${q.contours.length === 1 ? 'Un contorno' : `${q.contours.length} contorni`}, ${q.bars.length} barre${q.tendons.length ? `, ${q.tendons.length} cavi (tensione da completare)` : ''}.` : 'Su questo layer non ci sono contorni chiusi.')),
  h('div', { class: 'prev' }, view || h('p', { class: 'blank' }, 'Nessuna anteprima'))),
  [btn('Annulla', closeDialog), btn('Sostituisci la sezione attuale', () => { const s = mk(); update((c) => { Object.assign(c, { shape: s.shape, bars: s.bars, tendons: s.tendons }); c.opts.onlyBars = false; }); closeDialog(); }, { disabled: !ok }), btn('Crea una nuova sezione', () => { addSection(mk()); closeDialog(); }, { primary: true, disabled: !ok })], { cls: 'mid' });
}

// ---------------------------------------------------------------- testo da incollare, guida

export function openText(o) { open({ type: 'text', ...o, value: '' }); }
function TextDialog(d) {
  return frame(d.title, [h('p', { class: 'lead' }, d.hint), h('textarea', { rows: 9, autofocus: true, 'aria-label': d.title, placeholder: 'Ctrl+V', oninput: (e) => { d.value = e.target.value; } })], [btn('Annulla', closeDialog), btn(d.ok, () => { const f = d.on, v = d.value; closeDialog(); if (v.trim()) f(v); }, { primary: true })]);
}

/** Domanda con piu' risposte: buttons = [[testo, azione, principale]]. */
export function openAsk(o) { open({ type: 'ask', ...o }); }
const AskDialog = (d) => frame(d.title, h('p', { class: 'lead' }, d.text), d.buttons.map(([t, f, main]) => btn(t, () => { closeDialog(); if (f) f(); }, { primary: !!main })));

export function openHelp() { open({ type: 'help' }); }
function HelpDialog() {
  const k = (a, b) => h('tr', null, h('th', null, a.split('+').map((t, i) => [i ? '+' : '', h('kbd', null, t)])), h('td', null, b));
  return frame('Convenzioni e scorciatoie', h('div', { class: 'help' }, h('div', null, h('h3', null, 'Segni e unità'), h('ul', null, ['N è positivo di compressione.', 'Mx positivo comprime il lembo superiore, My positivo il lembo destro.', `Sollecitazioni in ${UNIT.f} e ${UNIT.m}, tensioni in ${UNIT.s}, lunghezze in ${S.p.units}: si cambiano in alto a destra.`, 'kg è il chilogrammo forza: 1 kN = 101,97 kg e 1 MPa = 10,197 kg/cm². Il calcolo e i file salvati restano in kN e MPa.', 'Il coefficiente è la domanda divisa per la capacità: fino a 1 la verifica è soddisfatta.', 'Rosso indica compressione, blu trazione.'].map((t) => h('li', null, t))), h('h3', null, 'I tre tipi di verifica'), h('ul', null, ['Flessione retta: N = 0 e un solo momento. La resistenza è un solo numero per verso, M_{Rd}.', 'Pressoflessione retta: N e un solo momento. M_{Rd} dipende da N: è il dominio N–M.', 'Pressoflessione deviata: N, M_{x} e M_{y} insieme. L’asse neutro si inclina: è il dominio M_{x}–M_{y} a quell’N.'].map((t) => h('li', null, rich(t)))), h('h3', null, 'Che cosa verifica'), h('p', null, 'Sezione SLU: resistenza a flessione retta, pressoflessione retta e deviata secondo le NTC 2018. I limiti normativi di travi e pilastri sono segnalati a parte e non cambiano la resistenza.'), h('p', null, 'SLE: tensioni, apertura delle fessure e curvatura della stessa sezione, a breve e a lungo termine. Per le travi anche la freccia, da lunghezza, vincoli e carichi al metro.'), h('p', null, 'Elementi: una trave o un pilastro con la sua lunghezza e le staffe a tratti, più fitte agli estremi. Da N, M e V verifica ogni tratto a taglio, controlla passo e staffe minime e mostra la posizione delle staffe in 3D.'), h('p', null, NOT_CHECKED.slu), h('p', null, NOT_CHECKED.sle), h('p', null, NOT_CHECKED.ele)),
    h('div', null, h('h3', null, 'Tastiera'), h('table', { class: 'keys' }, h('tbody', null, k('Ctrl+S', 'Salva'), k('Ctrl+O', 'Apri un progetto, un file .slu o un DXF'), k('Ctrl+Z', 'Annulla'), k('Ctrl+Y', 'Ripeti'), k('Ctrl+P', 'Relazione: riepilogo di confronto'), k('Invio', 'Riga successiva; sull’ultima ne aggiunge una'), k('↑+↓', 'Cambia il valore di un passo, con Maiusc di dieci'), k('Canc', 'Elimina la barra scelta sul disegno'))), h('p', null, 'Nei campi si possono scrivere operazioni, per esempio 5*4,52.'), h('h3', null, 'Aggiornamenti'), h('p', { class: 'ver' }, `Versione ${current()}. `, h('button', { type: 'button', class: 'link', onclick: () => checkUpdates(true) }, 'Controlla ora')), check('Avvisami all’avvio se c’è una versione nuova', S.prefs.updates, (v) => setPrefs((p) => { p.updates = v; }), { title: 'Legge da GitHub il numero dell’ultima versione e le novità. Sezioni e progetti non vengono inviati.' }), h('h3', null, 'Progetto indipendente'), h('p', null, 'Codice e metodo di calcolo di MConcrete sono scritti da zero, sulla base delle NTC 2018 e della Circolare 7/2019. MConcrete non è collegato ad altri programmi né ai loro autori. I conti sono scritti passaggio per passaggio nel file «Calcoli svolti MConcrete.pdf», distribuito con il programma. È un software libero, con licenza GNU GPL 3.0 o successiva.'), h('p', { class: 'ver' }, COPYRIGHT), h('h3', null, 'Avvertenza'), h('p', null, NOTICE_SHORT, ' ', h('button', { type: 'button', class: 'link', onclick: () => openNotice() }, 'Leggi tutto')))), btn('Chiudi', closeDialog, { primary: true }), { cls: 'mid' });
}

// ---------------------------------------------------------------- avvertenza

/** Con then e' quella del primo avvio: va accettata per continuare. */
export function openNotice(then = null) { open({ type: 'notice', must: !!then, then }); }
function accept() { const d = S.dialog; S.dialog = null; setPrefs((p) => { p.notice = NOTICE_V; }); if (d.next) open(d.next); else d.then(); }
const NoticeDialog = (d) => frame(d.must ? 'Prima di iniziare' : 'Avvertenza', [NOTICE.map(([t, x]) => [h('h3', null, t), h('p', null, x)]), d.must ? h('p', { class: 'hint' }, 'Se non sei d’accordo, chiudi il programma. Ritrovi questo testo con il pulsante «?».') : null],
  d.must ? btn('Ho letto e accetto', accept, { primary: true }) : btn('Chiudi', closeDialog, { primary: true }), { keep: d.must, cls: 'notice' });

export function Dialog() { const d = S.dialog; if (!d) return null; return { design: DesignDialog, mat: MaterialsDialog, dxf: DxfDialog, text: TextDialog, ask: AskDialog, help: HelpDialog, notice: NoticeDialog }[d.type](d); }
