// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Staffe a tratti lungo una trave o un pilastro: estremo, centro, estremo. Il tratto centrale usa i dati di
// s.stirrups; i due estremi stanno in s.stirrups.runs = { same, a, b }, con same = estremi uguali (vale a).
// Senza runs le staffe sono le stesse su tutta la lunghezza. Lunghezze in mm.

const FIELDS = ['phi', 's', 'legsY', 'legsX', 'tiesB', 'tiesH'];
const take = (o) => Object.fromEntries(FIELDS.map((k) => [k, o[k] ?? (k === 'legsY' || k === 'legsX' ? 2 : k === 'tiesB' || k === 'tiesH' ? 0 : null)]));

export const hasRuns = (s) => !!s.stirrups.runs;
/** Tratti di estremita' da scrivere: diametro e bracci partono da quelli del centro, lunghezza e passo li decide chi usa il programma. */
export const newRuns = (st) => { const r = { ...take(st), len: null, s: null }; return { same: true, a: r, b: { ...r } }; };

const NAMES = {
  trave: { u: 'Tutta la trave', e: 'Estremi', a: 'Estremo sinistro', c: 'Centro', b: 'Estremo destro' },
  pilastro: { u: 'Tutto il pilastro', e: 'Piede e testa', a: 'Piede', c: 'Centro', b: 'Testa' },
};
export const runNames = (s) => NAMES[s.member.type === 'pilastro' ? 'pilastro' : 'trave'];
/** Tratti a cui una combinazione si puo' riferire: [chiave, nome]; '' = tutti. */
export function runChoices(s) {
  const n = runNames(s); if (!hasRuns(s)) return [];
  return [['', 'Tutti'], ...(s.stirrups.runs.same ? ['e', 'c'] : ['a', 'c', 'b']).map((k) => [k, n[k]])];
}

/** Tratti da verificare, ognuno con le sue staffe: { key, name, phi, s, legsY, legsX, tiesB, tiesH, len }. */
export function runsOf(s) {
  const st = s.stirrups, n = runNames(s), L = s.member.len > 0 ? s.member.len : null, r = st.runs;
  if (!r) return [{ key: 'u', name: n.u, ...take(st), len: L }];
  const b = r.same ? r.a : r.b, mid = { key: 'c', name: n.c, ...take(st), len: L === null || r.a.len === null || b.len === null ? null : L - r.a.len - b.len };
  return r.same ? [{ key: 'e', name: n.e, ...take(r.a), len: r.a.len }, mid] : [{ key: 'a', name: n.a, ...take(r.a), len: r.a.len }, mid, { key: 'b', name: n.b, ...take(r.b), len: r.b.len }];
}

/** Vero se la combinazione riguarda il tratto. Senza un tratto indicato li riguarda tutti, a favore di sicurezza. */
export function onRun(load, key) {
  const at = load.at || '';
  if (!at || key === 'u') return true;
  if (key === 'c' || at === 'c') return at === key;
  return key === 'e' || at === 'e' || at === key;
}

/** Diametro che decide il posto delle barre: sono dritte, quindi passano dentro la staffa piu' grossa. */
export const outerTie = (s) => { const st = s.stirrups, r = st.runs; return Math.max(st.geo || 0, st.phi || 0, ...(r ? [r.a.phi || 0, r.same ? 0 : r.b.phi || 0] : [])); };
/** Sezione con le sole staffe di un tratto; le barre restano dove sono. */
export const atRun = (s, run) => ({ ...s, stirrups: { ...s.stirrups, ...take(run), runs: null, geo: outerTie(s) } });

/** Tratti nella loro posizione, dal primo estremo: { key, z0, z1, n, step, z }. Le staffe sono distribuite in modo uniforme, a mezzo passo dai bordi del tratto. */
export function spans(s) {
  const L = s.member.len, r = s.stirrups.runs, list = runsOf(s), by = (k) => list.find((q) => q.key === k);
  if (!(L > 0)) return [];
  // finche' le lunghezze dei tratti mancano, o insieme superano l'elemento, si vede il solo tratto centrale
  const parts = !r ? [[by('u'), 0, L, 'u']] : (() => { const a = by(r.same ? 'e' : 'a'), b = by(r.same ? 'e' : 'b'), fit = (a.len || 0) + (b.len || 0) <= L + 1e-6, la = fit ? a.len || 0 : 0, lb = fit ? b.len || 0 : 0; return [[a, 0, la, 'a'], [by('c'), la, L - lb, 'c'], [b, L - lb, L, 'b']]; })();
  return parts.filter(([, z0, z1]) => z1 - z0 > 1e-6).map(([run, z0, z1, side]) => {
    const len = z1 - z0, n = run.phi > 0 && run.s > 0 ? Math.max(1, Math.ceil(len / run.s - 1e-9)) : 0, step = n ? len / n : null;
    return { key: run.key, side, run, z0, z1, n, step, z: Array.from({ length: n }, (_, i) => z0 + (i + 0.5) * step) };
  });
}

/** Dati dell'elemento ancora da scrivere, dopo quelli della sezione: [{ id, text }]. */
export function todoElement(s) {
  const out = [], st = s.stirrups, r = st.runs, n = runNames(s), what = s.member.type === 'pilastro' ? 'del pilastro' : s.member.type === 'trave' ? 'della trave' : 'dell’elemento', put = (id, text) => out.push({ id, text });
  if (!(s.member.len > 0)) put('len', `Scrivi la lunghezza ${what}.`);
  // senza staffe la verifica parte lo stesso, con il solo calcestruzzo: e' il primo passo
  if (!r) return out;
  const ends = r.same ? [[r.a, n.e]] : [[r.a, n.a], [r.b, n.b]];
  for (const [q, t] of ends) {
    const left = [!(q.len > 0) && 'la lunghezza', q.phi === null && 'il diametro', q.phi > 0 && !(q.s > 0) && 'il passo'].filter(Boolean);
    if (left.length) { put('stirrups', `Staffe, ${t.toLowerCase()}: scrivi ${left.join(', ').replace(/, (?=[^,]*$)/, ' e ')}.`); return out; }
  }
  const sum = r.a.len + (r.same ? r.a.len : r.b.len);
  if (s.member.len > 0 && sum > s.member.len + 1e-6) put('stirrups', `I due tratti di estremità sono più lunghi ${what}.`);
  return out;
}
