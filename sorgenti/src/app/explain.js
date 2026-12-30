// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Spiegazione delle verifiche: formule con i numeri sostituiti, usate dal pannello dei risultati
// e dalla relazione. I testi usano la notazione V_{Rd}, cm^{2} di format.js.

import { barArea } from '../engine/materials.js';
import { anchorageLength, GAMMA_RD } from '../engine/checks.js';
import { LOAD_TYPES } from './model.js';
import { fmt, ratioText } from './format.js';
import { failureText, redistribution, dissipative } from './analysis.js';
import { CONCRETE_WEIGHT, crackedLength, deflectionTodo, endsName, peakOf } from './deflection.js';
import { UNIT, sF, sM, fF, fS, tF, tM, tS, shownIn } from './units.js';

const cm = (v, d = 1) => `${fmt(v / 10, d)} cm`;
const cm2 = (v, d = 2) => `${fmt(v / 100, d)} cm^{2}`;
const kN = (v) => tF(v / 1e3);
const kNm = (v) => tM(v / 1e6);
const mille = (v, d = 2) => `${fmt(v * 1e3, d)}‰`;
const mpa = (v) => tS(v);
const mpa2 = (v) => `${fS(v, 2)} ${UNIT.s}`;
/** Le formule della norma con f_{yk} da solo valgono in MPa. */
const inMPa = () => (UNIT.id === 'kN' ? '' : ', con f_{yk} in MPa');
const pitch = (v) => fmt(v / 10, v % 10 ? 1 : 0);

/** Da dove viene il coefficiente di viscosita': i passaggi della formula, la tabella o il valore scritto nei dati. */
export function creepText({ phi, h0, creep: c }) {
  return `φ = φ_{RH}·β(f_{cm})·β(t_{0}) = ${fmt(c.hum, 3)}·${fmt(c.str, 3)}·${fmt(c.age, 3)} = ${fmt(phi, 2)}, con f_{cm} = ${fmt(c.fcm, 0)} MPa e h_{0} = ${fmt(h0, 0)} mm`;
}
export const phiSource = (lt, o) => (o.phiC != null ? 'valore assegnato' : lt.creep ? `con la classe del calcestruzzo, NTC 11.2.10.7: ${creepText(lt)}` : 'tabelle 11.2.VI e 11.2.VII delle NTC');

/** Documento e punto a cui rimanda una verifica: le sigle che cominciano per C sono della Circolare. */
export const refText = (ref) => (/^(Tab\. |\[)?C\d/.test(ref) ? `Circolare 7/2019, ${ref}` : `NTC 2018, ${/^\d/.test(ref) ? 'par. ' : ''}${ref}`);

const digits = (q) => (q.unit === 'mm' && q.id === 'w' ? 3 : q.unit === 'mm' && q.group === 'defl' ? 1 : ['cm²', 'MPa', '%'].includes(q.unit) ? (Math.abs(q.limit) >= 100 ? 0 : 2) : q.unit === 'mm' ? 0 : q.unit === 'mm²/m' ? 0 : q.unit === 'kN' || q.unit === 'kNm' ? 1 : Math.abs(q.limit) >= 20 ? 1 : 3);
/** Valore e limite come testo, es. "164 ≤ 187 kN"; con fine i millimetri hanno un decimale quando serve. */
export function valueText(q) {
  if (q.shown) { const [k, a, b] = q.shown; return k === 'N' ? `N ${fF(a, 0)} / ${fF(b, 0)} ${UNIT.f}` : `M ${sM(a)} / ${sM(b)} ${UNIT.m}`; }
  const w = shownIn(q.unit), d = Math.max(0, digits(q) - w.less), t = (v) => (Number.isFinite(v) ? fmt(v / w.k, q.fine && Math.abs(v - Math.round(v)) >= 0.05 ? 1 : d) : '∞');
  if (q.id.startsWith('s-max') && !Number.isFinite(q.value)) return `servono ogni ${t(q.limit)} mm`;
  return `${t(q.value)} ${q.op === '>=' ? (q.ok ? '≥' : '<') : q.ok ? '≤' : '>'} ${t(q.limit)}${w.u ? ' ' + (w.u === q.unit ? w.u.replace('²', '^{2}') : w.u) : ''}`;
}
export const unmetText = (n) => (n === 1 ? '1 limite normativo non rispettato' : `${n} limiti normativi non rispettati`);
export const isBlank = (l) => ['N', 'Mx', 'My', 'Vy', 'Vx', 'T'].every((k) => !l[k]);
/** Tabella ancora senza sollecitazioni di questa parte. */
export const blankLoads = (R) => !R.onlyBars && R.loads.every((l) => !l.items.length || isBlank(l.load));
/** Parte SLE con la sola freccia, che ha i suoi carichi: l'esito c'e', ma non riguarda tensioni e fessure. */
export const onlySag = (R) => blankLoads(R) && (R.checks || []).some((q) => q.group === 'defl');
/** Parte senza sollecitazioni scritte: non c'e' niente da verificare, quindi nessun esito. */
export const noLoads = (R) => blankLoads(R) && !onlySag(R);
/** Parte Elementi con le sollecitazioni ma senza tagli: le staffe non sono verificate, quindi nessun esito. */
export const noShear = (R) => R.part === 'ele' && !!R.element && R.element.noShear;
/** Righe preparate ma lasciate vuote quando altre sono scritte: valgono zero e risulterebbero verificate, quindi va detto. */
export function blankText(R) {
  const q = R.onlyBars || blankLoads(R) ? [] : R.loads.filter((l) => l.items.length && isBlank(l.load)).map((l) => `«${l.load.name || LOAD_TYPES[l.load.type].label}»`);
  if (!q.length) return '';
  return q.length === 1 ? `${q[0]} è ancora da scrivere: per ora conta come zero.` : `${q.length > 4 ? `${q.length} combinazioni` : `${q.slice(0, -1).join(', ')} e ${q[q.length - 1]}`} sono ancora da scrivere: per ora contano come zero.`;
}
/** Tratti della parte Elementi dove il solo calcestruzzo non basta e le staffe non ci sono ancora; fuori quelli che nessuna staffa salva. */
export const lackTies = (R) => (R.part === 'ele' && R.element ? R.element.runs.filter((r) => r.missing && !r.stuck) : []);
/** Esito di una combinazione o di tutta la parte: 'ok', 'bad' oppure 'look', cioe' tutto verificato tranne il lembo opposto. */
export const outcome = (q) => (!q.ok ? 'bad' : q.look ? 'look' : 'ok');
export const OUTCOME = { ok: 'verificata', look: 'da controllare', bad: 'non verificata' };
/** Coefficiente da mostrare con quell'esito: quello del lembo opposto se e' da controllare. */
export const shownRatio = (q) => (q.look ? q.look.ratio : q.ratio);
/** Esito in una riga: prima la resistenza, poi i limiti normativi, che non la cambiano. */
export const verdictText = (R) => (noLoads(R) ? 'nessuna sollecitazione' : noShear(R) ? 'manca il taglio' : `${onlySag(R) ? 'sola freccia, ' : ''}${!R.ok && lackTies(R).length ? 'non verificata, servono le staffe' : OUTCOME[outcome(R)]}, coefficiente ${ratioText(shownRatio(R))}${R.unmet && R.unmet.length ? '; ' + unmetText(R.unmet.length) : ''}`);

/** Angolo dell'asse neutro rispetto all'orizzontale, in gradi fra -90 e 90. */
export function neutralAngle(st) {
  let a = (Math.atan2(-st.nx, st.ny) * 180) / Math.PI;
  while (a > 90) a -= 180;
  while (a <= -90) a += 180;
  return Math.abs(a) < 0.05 ? 0 : a;
}

const OVER = 'Lo sforzo normale supera da solo la resistenza della sezione.', UNSTABLE = "L'elemento è instabile: i momenti del secondo ordine crescono più della resistenza.";
/** Verifica a flessione senza uno stato di rottura da disegnare: [riga fra i risultati, avviso sul disegno o null]. */
export function noStateText(f) {
  if (f.unstable) return ['elemento instabile', UNSTABLE];
  if (f.pureAxial && f.ok) return [f.axial > 1e-9 ? 'solo sforzo normale, M = 0' : 'nessuna sollecitazione', null];
  if (f.outOfAxial || f.pureAxial) return ['N oltre la resistenza', OVER];
  return ['nessuna resistenza in questa direzione', 'Con questo sforzo normale la sezione non ha resistenza nella direzione del momento.'];
}

/** Vero se nella verifica f comanda il valore basso di quel momento, |M| - V·a1 (vedi designActions in analysis.js). */
const isCut = (f, key) => !!(f && f.act && f.act.cut && f.act.cut.includes(key));
/** Le due scelte per il momento scritto in una combinazione, nella parte Elementi: la prima e' quella di partenza. */
export const MOMENT_AT = ['Momento massimo dell’elemento', 'Sezione intermedia'];
/**
 * Momento di verifica di ogni combinazione con il taglio, una riga per direzione: { L, key, M, V, q, cut, MEd }, in kN e kNm.
 * q = conto dell'aumento (vedi shiftedMoment in analysis.js), null con il momento massimo dell'elemento; cut = nella deviata
 * comanda il valore basso, |M| - V·a1.
 */
export const shiftRows = (R) => (R.part !== 'ele' ? [] : R.loads.flatMap((L) => (!L.moved ? [] : [['Mx', 'Vy'], ['My', 'Vx']].filter(([k, v]) => L.load[v] && !R.kind.off.includes(k)).map(([key, v]) => {
  const M = Math.abs(L.load[key]), q = L.moved[key], cut = isCut(L.flex, key); return { L, key, M, V: Math.abs(L.load[v]), q, cut, MEd: cut ? Math.abs(L.flex.act[key]) / 1e6 : q ? q.MEd / 1e6 : M };
}))));
/**
 * Avviso accanto all'esito e nella relazione: combinazioni con V diverso da zero in cui il momento non e' aumentato,
 * perche' la scelta e' «Momento massimo dell'elemento». E' solo un testo: esito e coefficiente non cambiano. null = nessuna.
 */
export function unshiftedText(R) {
  const l = [...new Set(shiftRows(R).filter((r) => !r.L.load.mid).map((r) => r.L))]; if (!l.length) return null;
  const names = l.map(({ load, index }) => `«${load.name || `${load.type} ${index + 1}`}»`);
  return `Momento non aumentato per il taglio in ${l.length > 3 ? `${l.length} combinazioni` : names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]}: M_{Ed} = |M|, senza V·a_{1}. È corretto se M è il massimo dell’elemento o è già traslato. Altrimenti scegli «Sezione intermedia»: il coefficiente può salire [4.1.30].`;
}
/** Scelta e conto del momento di verifica per una combinazione. */
export function shiftLines(L, R) {
  const rows = shiftRows(R).filter((r) => r.L === L), ax = (r) => r.key[1], metres = (v) => fmt(v / 1000, 3);
  if (!rows.length) return [];
  if (!L.load.mid) return [`${MOMENT_AT[0]}: ${rows.map((r) => `M_{Ed,${ax(r)}} = |M_{${ax(r)}}| = ${tM(r.M)}`).join(', ')}. Nella sezione del momento massimo il taglio non lo aumenta.`];
  return [`${MOMENT_AT[1]}: al momento si aggiunge V·a_{1}.${R.kind.id === 'deviata' ? ' Si prova anche |M| − V·a_{1}, non sotto zero, e vale il più gravoso.' : ''}`, ...rows.flatMap(({ q, key, M, V, cut }) => {
    const x = key[1], v = x === 'x' ? 'y' : 'x', out = [q.plain ? `a_{1} = 0,9·d = 0,9·${fmt(q.d / 10, 1)} = ${cm(q.a1)}. Senza staffe le NTC non danno una formula per a_{1}: si ricava dal par. 4.1.2.3.5.1, con fessure a 45° e nelle barre uno sforzo in più pari al taglio.` : `a_{1} = 0,9·d·cot θ/2 = 0,9·${fmt(q.d / 10, 1)}·${fmt(q.cot, 2)}/2 = ${cm(q.a1)} [4.1.30]`,
      `${q.capped || cut ? '' : `M_{Ed,${x}} = `}|M_{${x}}| + V_{${v}}·a_{1} = ${sM(M)} + ${sF(V)}·${metres(q.a1)} = ${tM(M + q.add / 1e6)}`];
    if (q.capped) out.push(`Non oltre il momento massimo dell’elemento: ${cut ? '' : `M_{Ed,${x}} = `}${tM(q.MEd / 1e6)}`);
    if (q.low) out.push(`«M massimo» (${tM(q.cap / 1e6)}) è minore del momento scritto: non può essere il massimo dell’elemento e non è considerato.`);
    return out;
  })];
}
/** Nella deviata: conto del momento ridotto |M| - V·a1, quando e' piu' gravoso di quello aumentato. */
export function cutLines(L) {
  const a = L.flex && L.flex.act, keys = ['Mx', 'My'].filter((k) => isCut(L.flex, k)); if (!keys.length) return [];
  const one = (k) => {
    const q = L.moved[k], x = k[1], v = x === 'x' ? 'y' : 'x', M = sM(q.M / 1e6), add = sM(q.add / 1e6);
    return a[k] ? `M_{${x}} = ${a[k] < 0 ? `−(${M} − ${add})` : `${M} − ${add}`} = ${tM(a[k] / 1e6)}` : `M_{${x}} = 0, perché V_{${v}}·a_{1} = ${add} supera |M_{${x}}| = ${M}`;
  };
  if (keys.length > 1) return [`Comandano i momenti ridotti: ${keys.map(one).join('; ')}. Sono più gravosi di quelli aumentati [4.1.30]`];
  const k = keys[0], o = k === 'Mx' ? 'My' : 'Mx';
  return [`Comanda il momento ridotto: ${one(k)}${a[k] ? ', perché' : ', e'} ${a[o] ? `con M_{${o[1]}} ` : ''}il momento più piccolo è più gravoso [4.1.30]`];
}
/** Conto del lembo opposto, quando V·a1 supera |M| (vedi oppositeSide in analysis.js). */
export function backLines(L) {
  const b = L.back; if (!b) return [];
  const a = b.act, other = ['Mx', 'My'].filter((k) => !b.keys.includes(k) && (a[k] || isCut(b, k)));
  return [...b.keys.map((k) => { const q = L.moved[k], x = k[1], v = x === 'x' ? 'y' : 'x'; return `Lembo opposto: V_{${v}}·a_{1} supera |M_{${x}}| e il diagramma traslato cambia segno: M_{${x}} = ${a[k] < 0 ? '−' : ''}(${sM(q.add / 1e6)} − ${sM(q.M / 1e6)}) = ${tM(a[k] / 1e6)} [4.1.30]`; }),
    `Con ${[`N = ${kN(a.N)}`, ...other.map((k) => `M_{${k[1]}} = ${kNm(a[k])}${isCut(b, k) ? ' (ridotto)' : ''}`)].join(' e ')}: coefficiente ${ratioText(b.ratio)}, ${b.ratio > 1 + 1e-9 ? 'da controllare' : 'verificato'}.${b.tried > 1 ? ' Sono provate tutte le combinazioni dei momenti, questa è la più gravosa.' : ''}`];
}
/** Eccentricita' minima del pilastro, quando e' il caso peggiore. */
export function minLines(L, s) {
  const a = L.flex && L.flex.act; if (!a || a.note !== 'e min') return [];
  const x = a.axis, l0 = s.member['L0' + x] || s.member.lp || 0;
  return [`Eccentricità minima (par. 4.1.2.3.4.2): e_{${x}} = ${l0 > 0 ? `max(l_{0${x}}/200; 20 mm) = max(${fmt(l0, 0)}/200; 20) = ${fmt(a.e, 0)} mm` : `20 mm, perché l’altezza libera l_{0${x}} non è scritta`}; M_{Ed,${x}} = N_{Ed}·e_{${x}} = ${kNm(Math.abs(x === 'x' ? a.Mx : a.My))}`,
    'Il programma prova i momenti scritti, (N·e_{x}; 0) e (0; N·e_{y}), senza sommarli: vale il coefficiente più alto.'];
}

function flexLines(q, s, R) {
  const L = R.loads[q.load], f = L.flex, out = [], a = f.act;
  if (!a) return out;
  const k = R.kind, y = k.id !== 'deviata' && k.axis === 'y', biax = Math.abs(y ? a.Mx : a.My) > 1, tilt = biax || R.skew;
  const N = k.id === 'retta' && Math.abs(a.N) < 1 ? 'N_{Ed} = 0 (flessione retta)' : `N_{Ed} = ${kN(a.N)}`;
  out.push(biax ? `${N}, M_{Ed,x} = ${kNm(a.Mx)}, M_{Ed,y} = ${kNm(a.My)}` : `${N}, M_{Ed,${y ? 'y' : 'x'}} = ${kNm(y ? a.My : a.Mx)}`);
  if (a.note === '2° ordine') out.push('Il momento comprende gli effetti del secondo ordine.');
  if (a.note === 'e min') out.push(...minLines(L, s)); else out.push(...shiftLines(L, R), ...cutLines(L));
  if (L.torsion) out.push(`N ridotto di ${kN(L.torsion.Al * L.mat.steel.fyd)} per l'armatura longitudinale impegnata dalla torsione.`);
  if (f.unstable) { out.push("L'elemento è instabile: il momento del secondo ordine cresce più della resistenza."); return out; }
  if (f.outOfAxial) { out.push(OVER); return out; }
  const st = f.state;
  if (st) {
    const th = neutralAngle(st);
    out.push(`Asse neutro: x = ${cm(st.x)}${st.d ? `, d = ${cm(st.d)}, x/d = ${fmt(st.xd, 3)}` : ''}${tilt ? `, inclinazione ${fmt(th, 1)}°` : ''}`);
    if (R.skew && !biax) out.push('Sezione non simmetrica: con un solo momento l’asse neutro si inclina.');
    out.push(`ε_{c} = ${mille(st.eTop)}${st.eps != null ? `, ε_{s} = ${mille(st.eps)} (ε_{yd} = ${mille(L.sec.steel.eyd)}), σ_{s} = ${mpa(st.sigS)}` : ''}`);
    out.push(failureText(st, L.sec) + '.');
    if (s.member.type === 'trave' && Math.abs(a.N) < 1 && !biax) {
      const d = redistribution(st.xd, L.mat.concrete);
      if (d != null) out.push(d < 1 ? `Ridistribuzione ammessa: δ ≥ ${fmt(d, 2)} (riduzione del momento fino al ${fmt((1 - d) * 100, 0)}%) [4.1.1].` : 'Ridistribuzione dei momenti non ammessa: x/d troppo alto [4.1.1].');
    }
  }
  if (f.pureAxial) out.push(`N_{Rd} = ${kN(f.NR ?? 0)}, N_{Ed}/N_{Rd} = ${fmt(f.ratio, 3)}`);
  else if (s.opts.path === 'e') out.push(`A eccentricità costante: N_{Rd} = ${kN(f.NR)}, M_{Rd} = ${kNm(f.MR)}, E_{d}/R_{d} = ${fmt(f.ratio, 3)}`);
  else if (f.MR) {
    const rM = f.byN ? Math.hypot(a.Mx, a.My) / f.MR : f.ratio;
    out.push(biax
      ? `M_{Rd,x} = ${kNm(f.MRx)}, M_{Rd,y} = ${kNm(f.MRy)}, ρ_{M} = |M_{Ed}|/|M_{Rd}| = ${fmt(rM, 3)}`
      : `M_{Rd${Math.abs(a.My) > Math.abs(a.Mx) ? ',y' : R.kind.axis === 'x' && a.note === 'e min' ? ',x' : ''}} = ${kNm(f.MRx || f.MRy)}, M_{Ed}/M_{Rd} = ${fmt(rM, 3)}`);
    if (f.byN) out.push(`N_{Rd} = ${kN(L.sec.axialLimits().Nmax)}, N_{Ed}/N_{Rd} = ${fmt(f.axial, 3)}: è più alto del rapporto fra i momenti, quindi vale questo.`);
  }
  return out;
}

/** Resistenza a taglio con i numeri: vale per combinazioni e per gerarchia. */
export function shearLines(h, s, mat) {
  const out = [], c = mat.concrete, phi = h.phi ?? s.stirrups.phi;
  if (h.plain) {
    out.push(`d = ${cm(h.d)}, b_{w} = ${cm(h.bw)}, k = 1 + (200/d)^{1/2} = ${fmt(h.k, 2)}, ρ_{l} = ${fmt(h.rho * 100, 2)}%`);
    if (h.tension) out.push('Sezione tesa: senza staffe la resistenza a taglio è nulla.');
    else out.push(`V_{Rd,cls} = [0,18·k·(100·ρ_{l}·f_{ck})^{1/3}/γ_{c} + 0,15·σ_{cp}]·b_{w}·d = ${kN(h.VRd)}, con minimo v_{min} = 0,035·k^{3/2}·f_{ck}^{1/2} = ${mpa(h.vmin)}${UNIT.id === 'kN' ? '' : ' (formule con f_{ck} e σ_{cp} in MPa)'}`);
    return out;
  }
  if (h.G.round) out.push(`Sezione circolare equivalente (Clarke e Birjandi): b_{w} = ${cm(h.bw)}, d = ${cm(h.d)}, efficienza delle staffe 0,85`);
  else out.push(`d = ${cm(h.d)}, b_{w} = ${cm(h.bw)}`);
  out.push(`A_{sw}/s = ${h.legs} bracci φ${phi}/${pitch(h.s)} = ${fmt(h.aw * 10, 2)} cm^{2}/m, cot θ = ${fmt(h.cot, 2)}, α_{c} = ${fmt(h.ac, 2)}`);
  out.push(`V_{Rsd} = 0,9·d·(A_{sw}/s)·f_{yd}·cot θ = ${kN(h.VRsd)} [4.1.27]`);
  out.push(`V_{Rcd} = 0,9·d·b_{w}·α_{c}·0,5·f_{cd}·cot θ/(1 + cot^{2}θ) = ${kN(h.VRcd)} [4.1.28]`, `V_{Rd} = min(V_{Rsd}; V_{Rcd}) = ${kN(Math.min(h.VRsd, h.VRcd))}, f_{cd} = ${mpa(c.fcd)}`);
  if (h.weak) out.push(`Queste staffe portano meno del solo calcestruzzo, che resta: V_{Rd} = min(V_{Rcd}; V_{Rd,cls}) = ${kN(h.VRd)}`);
  if (h.c45 || (h.other && h.other.c45)) out.push('Trave in CD"A": nelle zone dissipative cot θ = 1 (par. 7.4.4.1.1).');
  if (h.other && Math.abs(h.other.VRd - h.VRd) > 1e-6 * h.VRd) out.push(`Decide il tratto ${h.zone ? 'in' : 'fuori dalla'} zona dissipativa. ${h.zone ? 'Fuori' : 'In'} zona, con φ${phi}/${pitch(h.other.s)} e cot θ = ${fmt(h.other.cot, 2)}: V_{Rd} = ${kN(h.other.VRd)}`);
  return out;
}

/** Taglio in due passi: prima il solo calcestruzzo, che dice se le staffe servono; poi, se ci sono, il traliccio. */
function shearStory(h, s, mat, L) {
  const V = Math.abs(h.V), a1 = `a_{1} = ${h.plain ? '0,9·d' : '0,9·d·cot θ/2'} = ${cm(h.plain ? 0.9 * h.d : 0.45 * h.d * h.cot)}`, mid = !!(L && L.load.mid), out = [`V_{Ed} = ${kN(V)}`, 'Passo 1, solo calcestruzzo [4.1.23].', ...shearLines({ ...h, ...h.bare, plain: true }, s, mat)];
  out.push(h.needs ? `V_{Ed} > V_{Rd,cls} = ${kN(h.bare.VRd)}: servono le staffe.` : 'V_{Ed} ≤ V_{Rd,cls}: per la resistenza le staffe non servono. Quelle minime delle NTC sono fra i limiti normativi.');
  if (!h.plain) out.push('Passo 2, con le staffe.', ...shearLines(h, s, mat));
  if (!(h.plain && h.needs)) out.push(`Le barre longitudinali portano anche lo sforzo dovuto al taglio${h.plain ? ', con fessure a 45° (par. 4.1.2.3.5.1)' : ''}: nelle sezioni intermedie il diagramma dei momenti va traslato di ${a1}${h.plain ? ', ricavato da quello sforzo' : ' [4.1.30]'}. ${mid ? 'Questa combinazione è in una sezione intermedia e il suo momento è aumentato.' : 'Questa combinazione ha il momento massimo dell’elemento, che non si aumenta.'}`);
  return out;
}

function torsionLines(q, s, R) {
  const L = R.loads[q.load], t = L.torsion;
  if (!t) return ['La torsione richiede staffe chiuse e barre longitudinali.'];
  const out = [`T_{Ed} = ${kNm(t.T)}, A = ${cm2(t.tors.A, 0)}, t = ${cm(t.tors.t)}, u_{m} = ${cm(t.tors.um, 0)}, cot θ = ${fmt(t.cot, 2)}`];
  if (q.id === 'tors-c') {
    out.push(`T_{Rcd} = 2·A·t·0,5·f_{cd}·cot θ/(1 + cot^{2}θ) = ${kNm(t.TRcd)} [4.1.35]`, `V_{Rcd} = ${kN(t.VRcd)}`);
    out.push(`T_{Ed}/T_{Rcd} + V_{Ed}/V_{Rcd} = ${fmt(t.concrete, 3)}`);
  } else {
    out.push(`Per braccio: A_{sw,1}/s = V_{Ed}/(n·0,9·d·f_{yd}·cot θ) + T_{Ed}/(2·A·f_{yd}·cot θ) = ${fmt(t.needPerLeg * 10, 2)} cm^{2}/m`);
    out.push(`Disponibile φ${s.stirrups.phi}/${pitch(t.s)}${t.zone == null ? '' : t.zone ? ' in zona dissipativa' : ' fuori dalla zona dissipativa'} = ${fmt((barArea(s.stirrups.phi) / t.s) * 10, 2)} cm^{2}/m`);
    out.push(`Armatura longitudinale: ΣA_{l} = T_{Ed}·u_{m}·cot θ/(2·A·f_{yd}) = ${cm2(t.Al)} [4.1.37]`);
  }
  return out;
}

function serviceLines(q, s, R) {
  const L = R.loads[q.load], k = q.stage, el = k.el, c = R.mat.concrete, a = R.mat.steel, two = L.stages.length > 1;
  if (!el.ok) return [];
  const out = [two ? `Decide il calcolo a ${k.id} termine: n = ${fS(s.opts.EsE, 0)}${k.phi != null ? `·(1 + ${fmt(k.phi, 2)})` : ''}/E_{cm} = ${fmt(k.n, 2)}` : '', `N = ${kN(L.load.N * 1e3)}, M_{x} = ${kNm(L.load.Mx * 1e6)}${L.load.My ? `, M_{y} = ${kNm(L.load.My * 1e6)}` : ''}; n = ${fmt(k.n, k.n % 1 ? 2 : 0)}${Number.isFinite(el.x) ? `, x = ${cm(el.x)}` : ''}`];
  if (q.id === 'sc-rara') out.push(`σ_{c} = ${mpa(q.value)} ≤ ${q.limit < 0.59 * c.fck ? '0,80·' : ''}0,60·f_{ck} = ${mpa(q.limit)}`);
  if (q.id === 'sc-qp') out.push(`σ_{c} = ${mpa(q.value)} ≤ ${q.limit < 0.44 * c.fck ? '0,80·' : ''}0,45·f_{ck} = ${mpa(q.limit)}`);
  if (q.id.startsWith('sc-') && q.limit < (q.id === 'sc-rara' ? 0.59 : 0.44) * c.fck) out.push('Elemento piano più sottile di 50 mm: limite ridotto del 20% (par. 4.1.2.2.5.1).');
  if (q.id === 'ss-rara') out.push(`σ_{s} = ${mpa(q.value)} ≤ 0,80·f_{yk} = ${mpa(0.8 * a.fyk)}`);
  if (q.id === 'sp-rara') out.push(`σ_{p} = ${mpa(q.value)} ≤ 0,80·f_{p(0,1)k} = ${mpa(0.8 * s.tendonSteel.fyk)}`);
  if (q.id === 'dec') out.push(`Sezione interamente reagente: trazione massima nel calcestruzzo ${mpa2(q.value)}. La sezione deve restare tutta compressa, perché i cavi sono sensibili alla corrosione.`);
  if (q.id === 'for') out.push(`Sezione interamente reagente: σ_{ct} = ${mpa2(q.value)} ≤ f_{ctm}/1,2 = ${mpa2(q.limit)}`);
  if (q.id === 'w') {
    const w = k.crack;
    const st = L.state, f = c.fctm / 1.2, ntc = s.opts.crackNtc;
    if (w.whole) out.push(`${ntc ? `Sezione omogeneizzata non fessurata, n = E_{s}/E_{cm} = ${fmt(st.n, 2)}` : 'Sezione non fessurata, solo calcestruzzo'}: σ_{ct} = ${mpa2(Math.max(0, st.st))} ≤ f_{ctm}/1,2 = ${mpa2(f)} [4.1.13]. Le fessure non si formano in questa né in altre combinazioni di esercizio dello stesso verso.`);
    else if (!w.cracked) out.push('Armatura non tesa: nessuna fessura.');
    else {
      if (st) out.push(st.w === q.load ? `Le fessure si formano: con la sezione ${ntc ? 'omogeneizzata non fessurata' : 'non fessurata, solo calcestruzzo,'} σ_{ct} = ${mpa2(st.st)} > f_{ctm}/1,2 = ${mpa2(f)} [4.1.13]` : `In questa combinazione σ_{ct} = ${mpa2(Math.max(0, st.st))} ≤ f_{ctm}/1,2, ma la sezione è già fessurata dalla combinazione «${R.loads[st.w].load.name || LOAD_TYPES[R.loads[st.w].load.type].label}».`);
      out.push(`σ_{s} = ${mpa(w.sigS)}, h_{c,ef} = ${cm(w.hcef)}, ρ_{eff} = A_{s}/A_{c,eff} = ${fmt(w.rho * 100, 2)}%, φ_{eq} = ${fmt(w.phi, 1)} mm`);
      if (w.ring) out.push('Sezione rotonda: A_{c,eff} è l’anello lungo il bordo, spesso h_{c,ef}, diviso fra le barre (qui una barra con la sua parte). È un’interpretazione, perché le figure della Circolare mostrano solo sezioni a lati dritti.');
      else if (w.through) out.push('Sezione tutta tesa: i due lembi sono controllati separatamente, questo è il più gravoso.');
      out.push(`Con k_{t} = ${fmt(k.kt, 1)}: ε_{sm} = [σ_{s} − k_{t}·f_{ctm}·(1 + α_{e}·ρ_{eff})/ρ_{eff}]/E_{s} ≥ 0,6·σ_{s}/E_{s} = ${mille(w.esm)}, α_{e} = ${ntc ? `E_{s}/E_{cm} = ${fmt(s.opts.EsE / c.Ecm, 2)}` : `n = ${fmt(k.n, k.n % 1 ? 2 : 0)}`}`);
      out.push(`s_{r,max} = 3,4·c + 0,425·k_{1}·k_{2}·φ/ρ_{eff}${w.wide ? '' : ` = ${fmt(w.srmax, 0)} mm`}, c = ${fmt(w.cover, Math.abs(w.cover - Math.round(w.cover)) < 0.05 ? 0 : 1)} mm, k_{2} = ${fmt(w.k2, 2)}`);
      if (w.wide) out.push(`Barre tese distanti ${cm(w.spacing)}, più di 5·(c + φ/2) = ${cm(w.reach)}: fra l’una e l’altra s_{r,max} = 1,7·0,75·(h − x) = ${fmt(w.srmax, 0)} mm [C4.1.10]`);
      if (w.wide && !w.ring && Math.min(Math.abs(k.el.nx), Math.abs(k.el.ny)) > 1e-3) out.push('Con l’asse neutro inclinato contano i lati rivolti al lembo teso entro 60°. È un’interpretazione, perché la Circolare non ha una figura per questo caso: quando un lato entra nella regola l’apertura può salire di colpo.');
      out.push(`w_{k} = ε_{sm}·s_{r,max} = ${fmt(w.wk, 3)} mm`);
    }
  }
  return out;
}

function stabilityLines(q, s, R) {
  const L = R.loads[q.load], ax = q.id.slice(4), t = L.flex.stab[ax];
  if (q.id.startsWith('col-')) return [`Massimo momento del primo ordine dal diagramma momento-curvatura, con e_{2} = φ·l_{0}^{2}/10: M_{1,Rd} = ${kNm(t.M1Rd)}`, `Deformata sinusoidale, l_{0} = ${fmt(t.L0 / 1000, 2)} m`];
  const out = [`λ = l_{0}/i = ${fmt(t.L0 / 1000, 2)} m / ${cm(t.i)} = ${fmt(t.lambda, 1)}`, `ν = N_{Ed}/(A_{c}·f_{cd}) = ${fmt(t.nu, 3)}, λ_{lim} = 25/ν^{1/2} = ${fmt(t.limit, 1)}`];
  if (t.e2 && !t.model) out.push(`Curvatura nominale (EN 1992-1-1, 5.8.8): K_{r} = ${fmt(t.K.Kr, 2)}, K_{φ} = ${fmt(t.K.Kphi, 2)}, 1/r = ${fmt(t.K.k * 1e6, 2)}·10^{−3} 1/m`, `e_{2} = (1/r)·l_{0}^{2}/10 = ${cm(t.e2)}`);
  if (t.e2 && t.model) out.push(`e_{2} = ${cm(t.e2)} dal diagramma momento-curvatura (colonna modello)`);
  return out;
}

function capacityLines(q, s, R) {
  const mem = s.member, g = GAMMA_RD[mem.cd];
  if (q.id === 'diag') return ['Servono armature diagonali quando V_{min}/V_{max} < −0,5 e V_{Ed} > V_{R1} = (2 − |V_{min}/V_{max}|)·f_{ctd}·b_{w}·d [7.4.1].'];
  const w = R.capacity[q.id.slice(4)];
  if (mem.type === 'trave') {
    const [o, sg, c] = w.low ? ['|', '−', '|'] : ['', '+', ''];
    return [`Decide l’estremo con momento ${w.low ? 'positivo, dove il sisma si sottrae ai carichi verticali' : 'negativo, dove il sisma si somma ai carichi verticali'}.`,
      `V_{Ed} = ${o}V_{G} ${sg} γ_{Rd}·(M_{Rd}^{+} + M_{Rd}^{−})/l_{p}${c} = ${o}${kN(Math.abs(mem.Vg || 0) * 1e3)} ${sg} ${fmt(g.beamShear, 2)}·(${sM(w.M / 1e6)} + ${sM(w.Mn / 1e6)})/${fmt(mem.lp / 1000, 2)}${c} = ${kN(w.V)}`, ...shearLines(w.h, s, R.mat)];
  }
  return [`N = ${kN(w.N)}: V_{Ed} = γ_{Rd}·${mem.cantilever ? 'M_{c,Rd}' : '(M_{c,Rd}^{s} + M_{c,Rd}^{i})'}/l_{p} = ${kN(w.V)}${mem.cantilever ? '' : ', con la stessa armatura in testa e al piede'}`, ...shearLines(w.h, s, R.mat)];
}

function ductilityLines(q, s, R) {
  const mem = s.member, d = R.ductility, k = R.conf;
  if (q.id === 'wwd') return [`Nucleo ${cm(k.b0)} × ${cm(k.h0)}, staffe φ${s.stirrups.phi}/${fmt(s.stirrups.sc / 10, s.stirrups.sc % 10 ? 1 : 0)} in zona dissipativa`, `ω_{wd} = (V_{staffe}/V_{nucleo})·f_{yd}/f_{cd} = ${fmt(k.omega, 3)} [7.4.30]`];
  const dem = mem.T1 && mem.TC && mem.T1 < mem.TC ? `μ_{φ} = 1,2·[1 + 2·(q_{0} − 1)·T_{C}/T_{1}] = ${fmt(d.mu, 1)}` : `μ_{φ} = 1,2·(2·q_{0} − 1) = ${fmt(d.mu, 1)}`;
  if (q.id === 'awwd') return [`α = α_{n}·α_{s} = ${fmt(k.an, 2)}·${fmt(k.as, 2)} = ${fmt(k.alpha, 2)}, ω_{wd} = ${fmt(k.omega, 3)}`, `${dem}, ν_{d} = ${fmt(d.nu, 3)} [7.4.3]`, `α·ω_{wd} ≥ 30·μ_{φ}·ν_{d}·ε_{sy,d}·b_{c}/b_{0} − 0,035 = ${fmt(d.need, 3)}`];
  const w = d.cap.reduce((b, p) => (!b || p.mu < b.mu ? p : b), null);
  return [`φ_{yd} = (M_{Rd}/M'_{yd})·φ'_{yd} = ${fmt(w.kyd * 1e6, 2)}·10^{−3} 1/m [4.1.2.3.4.2]`, `φ_{u} = ${fmt(w.ku * 1e6, 2)}·10^{−3} 1/m (${w.reason === 'calo 15%' ? 'calo del 15% del momento' : w.reason === 'acciaio' ? "deformazione ultima dell'acciaio" : w.reason === 'nucleo' ? 'deformazione ultima del nucleo confinato' : 'sezione non confinata'})`, `μ_{φ} = φ_{u}/φ_{yd} = ${fmt(w.mu, 1)}; richiesta ${dem}`, `Nucleo confinato: f_{ck,c} = ${mpa(d.cc.fckc)}, ε_{cu,c} = ${mille(d.cc.ecu)}`];
}

function detailLines(q, s, R) {
  const mem = s.member, A = mem.cd === 'A', col = mem.type === 'pilastro', id = q.id.replace(/~.*$/, '').replace(/-x?(-?1)?$/, '');
  switch (id) {
    case 'cls-min': return ['Con comportamento dissipativo: classe non inferiore a C20/25'];
    case 'steel-c': return ['Con comportamento dissipativo l’armatura è in B450C. Il B450A resta per reti, tralicci e, in casi particolari, per le staffe.'];
    case 'cover': return [`${q.cMin} mm per ${R.mat.concrete.name} in condizioni ${s.opts.env}${s.opts.plate ? ', elemento a piastra' : ''}, vita nominale di ${s.opts.life} anni, più ${fmt(s.opts.coverTol, 0)} mm di tolleranza di posa`,
      'Vita nominale, tolleranza e tipo di elemento si scelgono nei criteri di calcolo. Con il controllo di qualità sui copriferri la Circolare ammette 5 mm in meno.', R.tendons.length ? 'Per i cavi servono copriferri maggiori, da controllare a parte.' : ''];
    case 'cover-b': return [`Dalla superficie della barra φ${fmt(q.phi, 0)} al lembo: almeno φ${q.add ? ' + 5 mm (aggregato oltre 32 mm)' : ''} + ${fmt(s.opts.coverTol, 0)} mm di tolleranza = ${fmt(q.limit, 0)} mm`, 'Le NTC chiedono un copriferro adatto all’aderenza senza dare un numero: il valore è quello della UNI EN 1992-1-1.'];
    case 'phi-a': return [`Barre in ${R.mat.steel.name}: φ da ${q.allowed[0]} a ${q.allowed[1]} mm`];
    case 'gap': return [`Fra le superfici delle barre: almeno max(φ; 20 mm; d_{g} + 5 mm) = max(${fmt(q.phi, 0)}; 20; ${fmt(s.opts.dg + 5, 0)}) = ${fmt(q.limit, 0)} mm`, 'Le NTC chiedono un interferro adatto all’aggregato e all’aderenza senza dare un numero: il valore è quello della UNI EN 1992-1-1.'];
    case 'as-min': return col ? ['A_{s} ≥ max(0,10·N_{Ed}/f_{yd}; 0,003·A_{c})']
      : [`A_{s,min} = max(0,26·f_{ctm}/f_{yk}; 0,0013)·b_{t}·d = ${fmt(q.mn.k * 100, 3)}%·${cm(q.mn.bt)}·${cm(q.mn.d)}`];
    case 'as-max': return [col ? 'Fuori dalle sovrapposizioni: A_{s} ≤ 0,04·A_{c}' : 'Fuori dalle sovrapposizioni: A_{s} ≤ 0,04·A_{c}, per l’armatura tesa e per quella compressa prese da sole'];
    case 'ast': return [`A_{st} ≥ 1,5·b_{w} mm^{2}/m, con b_{w} in mm${q.G ? `: 1,5·${fmt(q.G.bw, 0)} = ${fmt(q.limit, 0)} mm^{2}/m` : ''}`];
    case 's-max': return [col ? `s ≤ min(12·φ_{min}; 250 mm) = min(12·${fmt(R.phiL.min, 0)}; 250) = ${fmt(q.limit, 0)} mm` : `s ≤ min(0,8·d; 333 mm)${q.G ? ` = min(0,8·${fmt(q.G.d, 0)}; 333) = ${fmt(q.limit, 0)} mm` : ''}, cioè almeno tre staffe al metro`];
    case 'as-end': return [q.end.h.plain ? `Senza staffe le barre inferiori portano all’appoggio uno sforzo pari al taglio: F = V_{Ed} = ${kN(q.end.F)} (par. 4.1.2.3.5.1).` : `Il traliccio lascia alle barre inferiori la trazione F = V_{Ed}·a_{1}/z = V_{Ed}·cot θ/2 = ${kN(Math.abs(q.end.h.V))}·${fmt(q.end.h.cot, 2)}/2 = ${kN(q.end.F)}, con lo stesso angolo della verifica a taglio.`, `A_{s} ≥ F/f_{yd} = ${cm2(q.end.F / q.end.fyd)}`,
      'Vale se l’estremo è un appoggio di estremità: il programma non lo può sapere, quindi è un’indicazione. Le barre vanno ancorate oltre l’appoggio.'];
    case 'half': return ['Almeno metà dell’armatura necessaria per il taglio deve essere fatta di staffe.', `Bracci chiusi: ${q.shut}·A_{φ}/s = ${fmt(q.have * 1000, 0)} mm^{2}/m. Necessaria per V_{Ed}: ${fmt(q.need * 1000, 0)} mm^{2}/m.`, 'Le NTC non dicono se un gancio vale come staffa: qui, per prudenza, non è contato. Con la «Doppia staffa» contano anche i bracci interni.'];
    case 's-comp': return ['Con barre compresse prese in conto nel calcolo: s ≤ 15·φ'];
    case 'phi-min': return ['Nei pilastri φ ≥ 12 mm'];
    case 'phi-st': return [!col ? 'Staffe di contenimento: φ_{st} ≥ 6 mm' : A ? 'φ_{st} ≥ max(6 mm; φ_{max}/4; 0,4·φ_{max}·(f_{yd,l}/f_{yd,st})^{1/2})' : 'φ_{st} ≥ max(6 mm; φ_{max}/4)'];
    case 'int': return [mem.cd === 'A' || mem.cd === 'B' ? 'Barre longitudinali a non più di 25 cm' : 'Barre longitudinali a non più di 300 mm'];
    case 'b-min': return [col ? 'Dimensione minima della sezione: 25 cm' : 'Larghezza della trave: almeno 20 cm'];
    case 'b-h': return ['b/h ≥ 0,25'];
    case 'n14': return ['Almeno due barre φ14 superiori e inferiori per tutta la lunghezza'];
    case 'rho-min': return [col ? '1% ≤ ρ ≤ 4%' : `ρ = A_{s}/(b·h) ≥ 1,4/f_{yk}${inMPa()}`];
    case 'rho-max': return [`ρ ≤ ρ_{comp} + 3,5/f_{yk}${inMPa()}`];
    case 'comp': return [mem.zone ? 'In zona dissipativa ρ_{comp} ≥ 0,5·ρ' : 'ρ_{comp} ≥ 0,25·ρ'];
    case 's-crit': return [col ? `s ≤ min(${A ? '1/3' : '1/2'} del lato minore; ${A ? 125 : 175} mm; ${A ? 6 : 8}·φ_{l,min})` : `s ≤ min(d/4; ${A ? 175 : 225} mm; ${A ? 6 : 8}·φ_{l,min}; 24·φ_{st})`];
    case 'tied': return [`Barre trattenute da staffe o legature a non più di ${A ? 15 : 20} cm`];
    default: return [];
  }
}

/** Carico al metro, da kN/m. */
export const perMetre = (v, d = 2) => `${fF(v, d)} ${UNIT.f}/m`;
/** Che cosa scrivere per avere la freccia: [frase, pulsante]. */
export const deflectionAsk = (s) => ({ len: ['Scrivi la lunghezza della trave nel riquadro «Freccia» a sinistra.', 'Scrivi la lunghezza'], load: ['Scrivi almeno un carico nel riquadro «Freccia» a sinistra.', 'Scrivi i carichi'] }[deflectionTodo(s)] || ['Per verificarla servono lunghezza, vincoli e carichi al metro della trave.', 'Verifica la freccia']);
/** Freccia: dal carico ai momenti, alle curvature, alla deformata. */
function deflectionLines(q, s, R) {
  const D = R.defl, d = D.spec, P = D.p, metres = (v) => `${fmt(v / 1000, 2)} m`, mm = (v) => `${fmt(v, 1)} mm`, curv = (v) => `${fmt(v * 1e6, 2)}·10^{−3} 1/m`, sbalzo = D.ends === 'me';
  const load = `${endsName(D.ends)}, L = ${metres(D.L)}. Carichi: ${[P.self ? `peso proprio ${fF(CONCRETE_WEIGHT, 0)} ${UNIT.f}/m^{3}·A = ${fF(P.self, 2)}` : '', `g_{1} = ${fF(P.g1, 2)}`, `g_{2} = ${fF(P.g2, 2)}`, `q = ${fF(P.q, 2)}`].filter(Boolean).join('; ')} ${UNIT.f}/m`;
  if (D.failed) return [load, 'La sezione si fessura in un punto dove non ci sono barre tese: lì non resiste e la freccia non si può calcolare. Servono barre su quel lato.'];
  if (q.id === 'fss') return [load, `Combinazione rara: p = ${perMetre(P.rare)}, momento massimo ${kNm(peakOf(D.rare).M)}`, `σ_{s} = ${mpa(q.value)} ${q.ok ? '≤' : '>'} 0,80·f_{yk} = ${mpa(q.limit)}`, 'La freccia è calcolata con materiali elastici. Se l’acciaio supera questo limite il calcolo non vale più e la freccia vera è maggiore.'];
  if (q.id === 'f500') { const x = D.after.max.x, a = D.end.pts.reduce((b, p) => (Math.abs(p.x - x) < Math.abs(b.x - x) ? p : b)).v; return [load, `Prima dei tramezzi ci sono solo peso proprio e g_{1}: p = ${perMetre(P.before)}`, `Nel punto x = ${metres(x)}: freccia a lungo termine ${fmt(a, 2)} mm, meno quella già presente ${fmt(a - D.after.max.v, 2)} = ${fmt(Math.abs(D.after.max.v), 2)} mm`, `Limite: L/500 = ${fmt(D.span / 10, 0)} cm/500 = ${mm(D.limitW)}`, 'Dalla freccia già presente si toglie solo quella immediata: la viscosità maturata prima dei tramezzi non si sottrae, a favore di sicurezza.']; }
  const w = peakOf(D.end), T = D.laws.long, Mf = (w.M >= 0 ? T.pos : T.neg).Mf, X = D.ends === 'ia' || D.ends === 'ii', rigid = (-P.qp * D.L * D.L) / (D.ends === 'ia' ? 8 : 12), len = crackedLength(D.end);
  return [load, `Combinazione quasi permanente: p = ${[P.self ? 'g_{0}' : '', 'g_{1}', 'g_{2}', 'ψ_{2}·q'].filter(Boolean).join(' + ')} = ${perMetre(P.qp)}, con ψ_{2} = ${fmt(P.psi, 2)}`,
    X ? `Momento all’incastro ${kNm(D.end.X)}: è quello con cui l’incastro non ruota, tenendo conto delle fessure e del ritiro. Con rigidezza costante sarebbe −p·L^{2}/${D.ends === 'ia' ? 8 : 12} = ${kNm(rigid)}.` : `Momento massimo: M = ${sbalzo ? '−p·L^{2}/2' : 'p·L^{2}/8'} = ${kNm(w.M)}`,
    len > 0 ? `La sezione si fessura con M_{f} = ${kNm(Mf)} (trazione pari a f_{ctm}). Con la combinazione rara, p = ${perMetre(P.rare)}, è fessurata per ${metres(len)} su ${metres(D.L)}.` : 'La combinazione rara non fessura la trave in nessun punto.',
    `Dove il momento è massimo${w.x > 0 ? `, x = ${metres(w.x)}` : ', all’incastro'}: χ_{1} = ${curv(w.k1)} (integra)${w.cracked ? `, χ_{2} = ${curv(w.k2)} (fessurata), ζ = 1 − c·β^{2} = ${fmt(w.zeta, 3)}, χ = ζ·χ_{2} + (1 − ζ)·χ_{1} = ${curv(w.k)} [C4.1.2]` : ''}`,
    `A lungo termine: φ = ${fmt(D.long.phi, 2)}, ritiro ${mille(D.long.esh)}, c = 0,5. La stessa curvatura si calcola in tutti i punti; integrandola due volte lungo la trave si ha la deformata.`,
    `Freccia: ${mm(q.value)} in x = ${metres(D.end.max.x)}. Appena applicato il carico: ${mm(Math.abs(D.now.max.v))}.`,
    `Limite: L/250 = ${fmt(D.span / 10, 0)} cm/250 = ${mm(D.limit)}${sbalzo ? `, con L pari ${d.twice ? 'al doppio dello sbalzo' : 'allo sbalzo'}` : ''}`];
}

/** Righe di spiegazione di una voce di verifica. Contano i dati con cui e' stato fatto il calcolo, senza le voci chiuse. */
export function explain(q, given, R) {
  const s = R.section || given; let out = [];
  if (q.id === 'flex') out = flexLines(q, s, R);
  else if (q.id === 'back') out = [...backLines(R.loads[q.load]), q.ok ? '' : 'Se l’elemento prosegue oltre questa sezione, qui la flessione non è verificata: servono più barre su quel lembo, oppure una cot θ massima più bassa nei «Criteri di calcolo». A un appoggio di estremità il conto può essere troppo severo.'];
  else if (q.id === 'nu') out = [`ν_{d} = N_{Ed}/(A_{c}·f_{cd}) = ${kN(R.loads[q.load].load.N * 1e3)}/(${cm2(R.props.A, 0)}·${mpa(R.mat.concrete.fcd)}) = ${fmt(q.value, 3)}`, 'Vale per tutte le combinazioni sismiche (Circolare 7/2019, C7.4.4).'];
  else if (q.h) out = shearStory(q.h, s, R.loads[q.load].mat || R.mat, R.loads[q.load]);
  else if (q.id.startsWith('tors')) out = torsionLines(q, s, R);
  else if (q.group === 'stress' || q.group === 'crack') out = serviceLines(q, s, R);
  else if (q.group === 'defl') out = deflectionLines(q, s, R);
  else if (q.group === 'stab') out = stabilityLines(q, s, R);
  else if (q.group === 'capacity') out = capacityLines(q, s, R);
  else if (q.group === 'duct') out = ductilityLines(q, s, R);
  else if (q.group === 'detail') out = detailLines(q, s, R);
  if (q.note) out.push(q.note);
  return out.filter(Boolean);
}

/** Regole sismiche da rispettare nei disegni, che dalla sola sezione non si possono controllare. */
export function drawingRules(s, R) {
  const mem = s.member, st = s.stirrups;
  if (!dissipative(mem) || mem.type === 'generica' || !R.critical) return [];
  const L = `${fmt(Math.ceil(R.critical / 10 - 1e-6), 0)} cm`, sc = st.phi > 0 && st.sc > 0 ? `, con staffe ogni ${pitch(st.sc)} cm` : '';
  const hooks = 'Staffe e legature con ganci a 135° lunghi almeno 10 diametri, agganciati alle barre longitudinali.';
  if (mem.type === 'trave') return [
    `Zona dissipativa lunga ${L} dal filo di ogni pilastro${sc}; prima staffa a non più di 5 cm dal filo.`, hooks,
    'Armatura superiore d’estremità per almeno il 75% nella larghezza dell’anima; almeno un quarto prosegue su tutta la trave.',
    'Barre passanti nei nodi, con diametro entro il limite [7.4.27]; quelle che si fermano vanno ancorate fuori dalla zona dissipativa.',
    'Nessuna giunzione saldata o meccanica nelle zone dissipative.',
    'Da verificare a parte: resistenza dei nodi trave-pilastro (par. 7.4.4.3) e taglio in condizioni cicliche (Circolare 7/2019, C7.4.4).',
  ];
  return [
    `Zona dissipativa lunga ${L} da ogni estremità${sc}.`, `${hooks} Le barre d’angolo sono sempre trattenute.`,
    'Dentro il nodo, staffe non meno fitte di quelle delle zone adiacenti (Circolare 7/2019, C7.4.6.2.3).',
    'Nessuna giunzione saldata nelle zone dissipative; quelle meccaniche solo se qualificate per la classe di duttilità.',
    'Da verificare a parte: gerarchia fra pilastri e travi [7.4.4], resistenza dei nodi (par. 7.4.4.3) e, allo spiccato, taglio in condizioni cicliche (Circolare 7/2019, C7.4.4).',
  ];
}

export { anchorageLength };
