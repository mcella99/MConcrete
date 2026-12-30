// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Numeri in formato italiano e piccolo linguaggio per i simboli (V_{Rd}, cm^{2}).

const NNBSP = '\u202f', MINUS = '\u2212';

export function fmt(v, d = 2) {
  if (v == null || typeof v !== 'number' || Number.isNaN(v)) return '\u2013';
  if (!Number.isFinite(v)) return v > 0 ? '\u221e' : MINUS + '\u221e';
  let s = Math.abs(v).toFixed(d);
  const neg = v < 0 && +s !== 0;
  let [i, f] = s.split('.');
  if (i.length > 4) i = i.replace(/\B(?=(\d{3})+$)/g, NNBSP);
  s = f ? i + ',' + f : i;
  return neg ? MINUS + s : s;
}

/**
 * Coefficiente di sfruttamento, l'unico modo di scriverlo a due decimali: se cosi' si leggerebbe 1,00 ma non vale 1 i
 * decimali diventano tre (0,998 e 1,004), altrimenti non si capirebbe se la verifica e' soddisfatta.
 */
export function ratioText(v) {
  if (!Number.isFinite(v)) return fmt(v);
  if (v > 99) return '> 99';
  const s = fmt(v, 2);
  return s === '1,00' && Math.abs(v - 1) > 1e-6 ? fmt(v, 3) : s;
}
/** Due coefficienti a confronto nella stessa frase: tre decimali se con due si leggerebbero uguali. */
export const ratioPair = (a, b) => { const q = [a, b].map(ratioText); return q[0] === q[1] ? [a, b].map((v) => fmt(v, 3)) : q; };

/** Cifre significative: 0,0123 - 1,23 - 12,3 - 123 - 1234. */
export function sig(v, n = 3) {
  if (v == null || !Number.isFinite(v)) return fmt(v);
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)) + 1e-12);
  return fmt(v, Math.max(0, Math.min(6, n - 1 - e)));
}

/** Numero senza zeri finali, per i campi di immissione. */
export const plain = (v, d = 3) => (v == null || v === '' || Number.isNaN(+v) ? '' : String(+(+v).toFixed(d)).replace('.', ','));

/** Legge un numero scritto all'italiana o all'inglese; accetta anche semplici espressioni (3*2,01+4). */
export function parseNum(text) {
  if (typeof text === 'number') return text;
  let t = String(text ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/\u2212/g, '-');
  if (!t) return NaN;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(/,/g, '.') : t.replace(/,/g, '');
  else t = t.replace(/,/g, '.');
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return parseFloat(t);
  if (!/^[\d.+\-*/()]+$/.test(t)) return NaN;
  let p = 0;
  const prim = () => {
    if (t[p] === '-') { p++; return -prim(); }
    if (t[p] === '+') { p++; return prim(); }
    if (t[p] === '(') { p++; const v = sum(); if (t[p++] !== ')') throw 0; return v; }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(t.slice(p));
    if (!m) throw 0;
    p += m[0].length; return parseFloat(m[0]);
  };
  const mul = () => { let v = prim(); while (t[p] === '*' || t[p] === '/') { const o = t[p++], w = prim(); v = o === '*' ? v * w : v / w; } return v; };
  const sum = () => { let v = mul(); while (t[p] === '+' || t[p] === '-') { const o = t[p++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
  try { const v = sum(); return p === t.length && Number.isFinite(v) ? v : NaN; } catch { return NaN; }
}

/**
 * Spezza un testo con pedici e apici in frammenti { t, k: '' | 'sub' | 'sup' }.
 * Serve sia all'interfaccia sia alla relazione, senza passare da HTML scritto a mano.
 */
export function richTokens(text) {
  const out = [], re = /([_^])(?:\{([^}]*)\}|([A-Za-z0-9]))/g;
  let i = 0;
  for (let m; (m = re.exec(text));) {
    if (m.index > i) out.push({ t: text.slice(i, m.index), k: '' });
    out.push({ t: m[2] ?? m[3], k: m[1] === '_' ? 'sub' : 'sup' });
    i = re.lastIndex;
  }
  if (i < text.length) out.push({ t: text.slice(i), k: '' });
  return out;
}

export const richPlain = (text) => richTokens(text).map((q) => q.t).join('');

/** Unita' di lunghezza dell'interfaccia: i dati sono sempre in mm. */
export const LEN = { cm: { k: 10, d: 1, sq: 100 }, mm: { k: 1, d: 0, sq: 1 } };
