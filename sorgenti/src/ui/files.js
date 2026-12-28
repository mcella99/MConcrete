// Apri, salva, importa ed esporta. Tutto resta sul computer: nessun dato esce dal programma.

import { render } from './vdom.js';
import { S, section, result, ensure, openProject, addSection, setFile, takeLeft, dropLeft, act, notReady } from './store.js';
import { goTo } from './panels.js';
import { toast, pick, menu } from './controls.js';
import { parseProject, serializeProject, sectionFromSlu, newProject } from '../app/project.js';
import { parseDxf, writeDxf } from '../io/dxf.js';
import { openXlsx, writeXlsx } from '../io/xlsx.js';
import { splitTable, loadsFromTable, loadsFromCells, unknownHeader, HEADER_HELP, loadHead, shownLoads } from '../app/loadtable.js';
import { LOAD_TYPES, usedLoads, isService } from '../app/model.js';
import { mergeLoads } from './loads.js';
import { chartNM, chartMM, chartMK, chartCurv, dataMK, dataCurv, loadName } from './charts.js';
import { alongMoment } from '../engine/curvature.js';
import { LIGHT } from './palette.js';
import { V, sceneNode, selected, ultimateOf, axisOf } from './views.js';
import { plain } from '../app/format.js';
import { UNIT, shownIn } from '../app/units.js';
import { refText, isBlank } from '../app/explain.js';
import { barSummary } from '../app/rebar.js';
import { NOTICE } from '../app/notice.js';
import { NOT_CHECKED, partOf } from '../app/scope.js';
import { openDxf, openText, openAsk } from './dialogs.js';

/** Messaggio dopo l'importazione: come in VcaSlu l'area delle barre resta nel calcestruzzo, e si puo' cambiare. */
const sluMessage = (s, notes) => [notes.length ? notes.join(' ') : `Sezione «${s.name}» importata da VcaSlu.`, "Come in VcaSlu, l'area delle barre non è tolta dal calcestruzzo: si cambia in Criteri di calcolo.", s.loads.some(isService) ? 'Le sollecitazioni di esercizio sono nella parte «Sezione SLE».' : ''].filter(Boolean).join(' ');

const EXT = '.mconcrete', OLD = '.armaslu';                     // fino alla 1.4.1 il programma si chiamava ArmaSLU: i suoi progetti si aprono ancora
const PICK = [{ description: 'Progetto MConcrete', accept: { 'application/json': [EXT] } }];
const safe = (t) => (t || 'Sezione').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Sezione';

export function download(data, name, type = 'application/octet-stream') {
  const b = data instanceof Blob ? data : new Blob([data], { type }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
const decode = async (f) => { const b = new Uint8Array(await f.arrayBuffer()); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } };
const fail = (e) => { if (e && e.name === 'AbortError') return; console.error(e); toast(e && e.message ? e.message : 'Operazione non riuscita.', { error: true }); };

// ---------------------------------------------------------------- progetto

let picking = false;
/** Una finestra di scelta alla volta: con una gia' aperta, un secondo comando non fa nulla. */
async function one(fn) { if (picking) return false; picking = true; try { return await fn(); } finally { picking = false; } }

export const openFile = () => one(async () => {
  let hd = null;
  if (window.showOpenFilePicker) {
    try { [hd] = await showOpenFilePicker({ types: [{ description: 'Progetti MConcrete, file VcaSlu, DXF', accept: { 'application/json': [EXT, OLD], 'text/plain': ['.slu'], 'image/vnd.dxf': ['.dxf'] } }], multiple: false }); } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  if (!hd) { pick(`${EXT},.slu,.dxf,.json`, (f) => load(f).catch(fail)); return; }
  try { await load(await hd.getFile(), hd); } catch (e) { fail(e); }
});
/** Riconosce il file dal nome e dal contenuto. */
export async function load(file, handle = null) {
  const n = file.name.toLowerCase();
  if (/\.(xlsx|xlsm|csv|txt|tsv)$/.test(n)) return loadLoads(file);
  const text = await decode(file);
  if (n.endsWith('.dxf')) { openDxf(parseDxf(text), file.name); return; }
  if (n.endsWith('.slu')) { addSlu(text, file.name); return; }
  const p = parseProject(text);
  guard(() => openProject(p, { name: file.name.replace(/\.(mconcrete|armaslu|json)$/i, ''), handle }));
}
/**
 * File passato all'avvio dal programma (doppio clic su un file): { name, text }, dove text e' il JSON
 * di un progetto oppure, per gli altri tipi, il contenuto in base64.
 */
export async function givenFile(g) {
  if (!g || !g.text) return {};
  const name = g.name || '';
  if (/\.(mconcrete|armaslu|json)$/i.test(name)) return { project: { text: g.text, name: name.replace(/\.\w+$/, '') } };
  const f = new File([Uint8Array.from(atob(g.text), (c) => c.charCodeAt(0))], name);
  if (!/\.slu$/i.test(name)) return { project: { p: newProject() }, after: () => load(f).catch(fail) };
  try {
    const { section: s, notes } = sectionFromSlu(await decode(f), name);
    return { project: { p: newProject([s]), dirty: true }, after: () => toast(sluMessage(s, notes), { time: 7000 + 6000 * notes.length }) };
  } catch (e) { return { after: () => fail(e) }; }
}
/** Lavori lasciati da finestre chiuse, dal piu' recente: nome, data e comando per riprenderli. */
export function leftItems() {
  const first = (q) => { try { const d = JSON.parse(q.json), n = d.sections.length; return d.sections[0].name + (n > 1 ? ` e altre ${n - 1}` : ''); } catch { return ''; } }, when = (t) => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return S.left.map((q) => ({ label: q.name || first(q) || 'Progetto senza nome', hint: when(q.t), on: () => guard(() => takeLeft(q).catch(fail)) }));
}
/** «Apri»: subito la scelta del file; se una finestra chiusa ha lasciato dei lavori, prima un elenco. */
export function openMenu(e) {
  if (!S.left.length) { openFile(); return; }
  menu(e.currentTarget, [{ label: 'Apri un file…', on: openFile }, { sep: true, label: 'Riprendi un lavoro' }, ...leftItems(), { sep: true },
    { label: 'Elimina questi lavori', danger: true, on: () => openAsk({ title: S.left.length > 1 ? `Eliminare questi ${S.left.length} lavori?` : 'Eliminare questo lavoro?', text: 'Quello che non hai salvato in un file non si potrà recuperare. I file già salvati restano dove sono.', buttons: [['Annulla'], ['Elimina', dropLeft, true]] }) }]);
}
function addSlu(text, name) {
  const { section: s, notes } = sectionFromSlu(text, name);
  addSection(s);
  toast(sluMessage(s, notes), { time: 7000 + 6000 * notes.length });
}
export async function loadMany(files) { for (const f of files) { try { await load(f); } catch (e) { fail(e); } } }

export const saveFile = (as = false) => one(async () => {
  const text = serializeProject(S.p);
  try {
    let hd = as ? null : S.file.handle;
    if (window.showSaveFilePicker) {
      // file di una sessione precedente: il browser chiede di nuovo il permesso; se il file non c'e' piu' si sceglie dove salvare
      if (hd) { try { if ((await hd.requestPermission({ mode: 'readwrite' })) !== 'granted') { toast('Non salvato: manca il permesso di modificare il file. Da «Esporta» puoi salvare una copia.', { error: true }); return false; } await hd.getFile(); } catch (e) { if (e.name !== 'NotFoundError') throw e; hd = null; } }
      if (!hd) hd = await showSaveFilePicker({ suggestedName: safe(S.file.name || S.p.info.title || S.p.sections[0].name) + EXT, types: PICK });
      const w = await hd.createWritable(); await w.write(text); await w.close();
      setFile({ name: hd.name.replace(/\.(mconcrete|armaslu)$/i, ''), handle: hd, dirty: false });
      toast(`Salvato: ${hd.name}`); return true;
    }
  } catch (e) { if (e && e.name === 'AbortError') return false; if (!(e && /Security|NotAllowed/.test(e.name))) { fail(e); return false; } }
  const name = safe(S.file.name || S.p.info.title || S.p.sections[0].name);
  download(text, name + EXT, 'application/json'); setFile({ ...S.file, name, dirty: false }); toast(`Salvato nella cartella dei download: ${name + EXT}`);
  return true;
});
/** Progetto nuovo: senza sezioni date parte da una vuota, con il cursore sulla prima misura. */
export function newFile(sections) { guard(() => { openProject(newProject(sections), { name: '' }); if (!sections) goTo('shape'); }); }
/** Prima di sostituire il progetto aperto chiede che cosa fare delle modifiche non salvate. */
function guard(next) {
  if (!S.file.dirty) { next(); return; }
  openAsk({
    title: 'Modifiche non salvate', text: `Il progetto aperto${S.file.name ? ` («${S.file.name}»)` : ''} ha modifiche che non sono in un file. Se continui senza salvare vanno perse.`,
    buttons: [['Annulla'], ['Continua senza salvare', next], ['Salva e continua', async () => { if (await saveFile()) next(); }, true]],
  });
}

// ---------------------------------------------------------------- sollecitazioni

export function importLoadsFile() { pick('.xlsx,.xlsm,.csv,.txt,.tsv', (f) => loadLoads(f).catch(fail)); }
async function loadLoads(file) {
  let m = []; const info = {};
  if (/\.xls[xm]$/i.test(file.name)) {
    const x = await openXlsx(file); let best = null;
    for (const sh of x.sheets) { const r = []; await x.readSheet(sh, (c) => { r.push(Array.from(c, (v) => v ?? '')); return r.length < 100000; }); const q = loadsFromTable(r, info); if (q && q.length) { best = q; break; } if (!m.length) m = r; }
    if (best) { mergeLoads(best, false, info); return; }
  } else m = splitTable(await decode(file));
  if (unknownHeader(m)) throw new Error(HEADER_HELP);
  const q = loadsFromTable(m, info) || loadsFromCells(m, 2).filter((l) => Object.keys(l).some((k) => !['name', 'type'].includes(k)));
  if (!q.length) throw new Error('Nel file non ho trovato colonne N, Mx, My, Vy, Vx, T.');
  mergeLoads(q, false, info);
}
export async function exportLoads(kind) {
  // ogni combinazione prende l'esito dalla sua parte, SLU o SLE
  const s = section(), all = ['slu', 'sle'].map((p) => ensure(s, p)).filter((R) => !notReady(R)), of = (l) => all.find((R) => R.part === partOf(l)), head = [...loadHead(), 'Coefficiente', 'Esito'];
  const rows = usedLoads(s).map((l, i) => { const R = of(l), q = R && R.loads[i], has = q && q.items.length && !isBlank(l); return [l.name, LOAD_TYPES[l.type].label, ...shownLoads(l), has && Number.isFinite(q.ratio) ? { v: q.ratio, s: q.ok ? 'ok' : 'bad' } : '', has ? (q.ok ? 'verificata' : 'non verificata') : '']; });
  if (kind === 'csv') { const c = (v) => { const t = typeof v === 'object' ? plain(v.v, 4) : typeof v === 'number' ? plain(v, 4) : String(v); return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }; download('\ufeff' + [head, ...rows].map((r) => r.map(c).join(';')).join('\r\n'), safe(s.name) + ' - sollecitazioni.csv', 'text/csv;charset=utf-8'); return; }
  const chk = all.length ? [['Verifica', 'Riferimento', 'Combinazione', 'Valore', 'Limite', 'Unità', 'Coefficiente', 'Esito'], ...all.flatMap((R) => R.all.map((q) => [q.label.replace(/[_^{}]/g, ''), q.ref ? refText(q.ref) : '', q.load != null ? loadName(R.loads[q.load].load, q.load) : '', num(q.value / shownIn(q.unit).k), num(q.limit / shownIn(q.unit).k), shownIn(q.unit).u, num(q.ratio), { v: q.ok ? 'sì' : q.advisory ? 'indicativa' : q.group === 'detail' ? 'limite non rispettato' : 'NO', s: q.ok ? 'ok' : q.advisory || q.group === 'detail' ? 'warn' : 'bad' }]))] : null;
  const E = all.find((R) => R.part === 'sle'), cur = E && E.loads.some((l) => l.curv && l.curv.every((q) => q.ok)) ? curvSheet(E) : null, not = all.map((R) => NOT_CHECKED[R.part]).filter(Boolean);
  download(await writeXlsx([{ name: 'Sollecitazioni', rows: [head, ...rows], widths: [24, 9, 11, 11, 11, 11, 11, 11, 13, 15], filter: true }, ...(chk ? [{ name: 'Verifiche', rows: chk, widths: [44, 52, 22, 12, 12, 9, 13, 21], formats: { 3: 'dec3', 4: 'dec3', 6: 'dec3' }, filter: true }] : []), ...(cur ? [cur] : []), { name: 'Avvertenza', rows: [['Avvertenza', ''], ...NOTICE, ...not.map((t) => ['Non verificati', t]), ...(cur && !s.opts.crackNtc ? [['Fessure', 'Metodo semplificato, non quello della norma: soglie con il solo calcestruzzo e αe = n.']] : [])], widths: [26, 160] }]), safe(s.name) + ' - verifiche.xlsx');
}
/** Foglio con la curvatura della sezione nelle combinazioni di esercizio, a breve e a lungo termine. */
function curvSheet(R) {
  const rows = R.loads.filter((l) => l.curv).flatMap((l) => l.curv.filter((q) => q.ok).map((q) => {
    const a = (k) => num(alongMoment(k, l.load) * 1e6), M = Math.hypot(l.load.Mx, l.load.My);
    return [loadName(l.load, l.index), q.id, num(l.load.N / UNIT.kF), num(M / UNIT.kM), l.load.N >= 0 && Number.isFinite(l.state.k[2]) ? num((l.state.k[2] * M) / UNIT.kM) : '', num(q.phi), num(q.esh * 1e3), a(q.one.k), q.two.ok ? a(q.two.k) : '', num(q.zeta), a(q.k)];
  }));
  return { name: 'Curvatura', rows: [['Combinazione', 'Termine', `N [${UNIT.f}]`, `M [${UNIT.m}]`, `Mf [${UNIT.m}]`, 'φ', 'εcs [‰]', 'χ1 [10⁻³ 1/m]', 'χ2 [10⁻³ 1/m]', 'ζ', 'χm [10⁻³ 1/m]'], ...rows], widths: [24, 9, 11, 11, 11, 9, 10, 15, 15, 9, 15], formats: Object.fromEntries([3, 4, 5, 6, 7, 8, 9, 10].map((k) => [k, 'dec3'])) };
}
const num = (v) => (Number.isFinite(v) ? Math.round(v * 1e5) / 1e5 : '∞');

/** Legge gli appunti; se il browser non lo permette apre un riquadro in cui incollare. */
export async function pasteClipboard(on) {
  try { const t = await navigator.clipboard.readText(); if (t && t.trim()) { on(t); return; } } catch { /* permesso negato: si passa al riquadro */ }
  openText({ title: 'Incolla le sollecitazioni', hint: 'Colonne nell’ordine N, Mx, My, Vy, Vx, T, oppure con la riga di intestazione. Anche nome e tipo, se ci sono. Senza unità nelle intestazioni i numeri valgono in ' + `${UNIT.f} e ${UNIT.m}.`, ok: 'Aggiungi', on });
}
export async function copyText(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg); } catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? msg : 'Copia non riuscita.', { error: !ok }); }
}

// ---------------------------------------------------------------- disegni

/** SVG autonomo del disegno richiesto, sempre con i colori chiari. */
export function drawing(kind, w, hh, over = {}) {
  const s = over.s || section(), R = over.R || result(), L = over.L !== undefined ? over.L : selected(), C = LIGHT, o = { w, h: hh, C, R, L };
  if (kind === 'section') return sceneNode(s, R, L, { ...o, show: over.show || S.prefs.view, id: over.id || 'x' + Math.random().toString(36).slice(2, 7) }).scene.node;
  if (kind === 'nm') { const ax = over.axis || axisOf(s, 'axisNM'); return chartNM({ ...o, axis: ax === 'd' && !(L && L.flex && L.flex.act) ? 'x' : ax }).node; }
  if (kind === 'mm') return chartMM({ ...o, L: L && L.flex ? L : ultimateOf(R, L) }).node;
  if (kind === 'curv') return chartCurv({ ...o, data: L ? dataCurv(R.section, R, L, over.time || (S.prefs.time === 'breve' ? 'breve' : 'lungo')) : null }).node;
  return chartMK({ ...o, data: over.data || dataMK(R.section, R, over.axis || axisOf(s, 'axisK'), L ? L.index : 0) }).node;
}
export function svgString(node) {
  const box = document.createElement('div'); render(box, node);
  const el = box.firstChild; el.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff'); el.insertBefore(bg, el.firstChild);
  return new XMLSerializer().serializeToString(el);
}
async function toPng(svg, w, hh, k = 2.5) {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Immagine non creata.'))), 'image/png'));
}
export async function exportImage(kind, how) {
  try {
    const w = Math.max(640, V.w), hh = Math.max(380, V.h), svg = svgString(drawing(kind, w, hh)), name = safe(section().name) + { section: '', nm: ' - dominio N-M', mm: ' - dominio Mx-My', mk: ' - momento-curvatura', curv: ' - curvatura in esercizio' }[kind];
    if (how === 'svg') { download(svg, name + '.svg', 'image/svg+xml'); return; }
    if (how === 'png') { download(await toPng(svg, w, hh), name + '.png'); return; }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(svg, w, hh) })]); toast('Immagine copiata negli appunti.');
  } catch (e) { fail(how === 'copy' ? new Error('Il browser non permette di copiare immagini: usa «Salva PNG».') : e); }
}

/** Disegno DXF in scala 1:1, in millimetri. */
export function exportDxf() {
  const s = section(), R = result(); if (notReady(R)) { toast('La sezione non è ancora completa.', { error: true }); return; }
  const P = R.props, B = P.xmax - P.xmin, H = P.ymax - P.ymin, m = Math.max(B, H), hh = Math.max(12, Math.round(m / 25)), cm = (v) => plain(v / 10, 1), st = s.stirrups;
  const dims = [{ x1: P.xmin, y1: P.ymin, x2: P.xmax, y2: P.ymin, off: -m * 0.12, text: cm(B) }, { x1: P.xmin, y1: P.ymin, x2: P.xmin, y2: P.ymax, off: m * 0.12, text: cm(H) }];
  const g = s.shape; if (g.type === 'tee' && !g.flangeBottom) dims.push({ x1: -g.bw / 2, y1: P.ymax, x2: g.bw / 2, y2: P.ymax, off: m * 0.08, text: cm(g.bw) }, { x1: P.xmax, y1: P.ymax - g.hf, x2: P.xmax, y2: P.ymax, off: -m * 0.08, text: cm(g.hf) });
  const notes = [s.name, `Barre: ${barSummary(R.bars)}`, st.phi > 0 && !R.onlyBars ? `Staffe: φ${st.phi}/${cm(st.s)}` : null, R.onlyBars ? null : `Copriferro ${cm(s.cover)} cm, ${s.concrete.existing ? 'calcestruzzo esistente' : s.concrete.cls}, ${s.steel.name}`].filter(Boolean).map((t, i) => ({ x: P.xmax + m * 0.18, y: P.ymax - hh * (1 + 1.8 * i), t, h: i ? hh : hh * 1.3 }));
  download(writeDxf({ contours: R.contours, bars: R.bars, tendons: R.tendons, paths: R.reb.paths, dims, notes, textHeight: hh }), safe(s.name) + '.dxf', 'image/vnd.dxf');
}

/** Trascinamento di file sulla finestra. */
export function watchDrop() {
  let n = 0; const on = (v) => document.body.classList.toggle('drop', v), files = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', (e) => { if (files(e)) { n++; on(true); e.preventDefault(); } }); addEventListener('dragleave', (e) => { if (files(e) && --n <= 0) { n = 0; on(false); } }); addEventListener('dragover', (e) => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); n = 0; on(false); loadMany([...e.dataTransfer.files]); });
}
Object.assign(act, { exportImage, copyText, importLoadsFile, exportLoads, pasteClipboard, load });
