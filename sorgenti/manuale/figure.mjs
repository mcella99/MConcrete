// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disegni in SVG del documento «Calcoli svolti». Misure in mm della sezione, scala s in px/mm.
export const F = (v, d = 2) => (Object.is(v, -0) || Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const INK = '#1b1d20', RED = '#c8322b', BLU = '#0b5fd0', ORA = '#ff6a13', CLS = '#efeae4', GRY = '#8b8f94';
const line = (x1, y1, x2, y2, c = INK, w = 1, dash = '') => `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${c}" stroke-width="${w}" fill="none"${dash && ` stroke-dasharray="${dash}"`}/>`;
const text = (x, y, t, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${o.c || INK}" text-anchor="${o.a || 'start'}"${o.b ? ' font-weight="700"' : ''}>${t}</text>`;
const poly = (p, fill, o = 1, st = 'none') => `<path d="M${p.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z" fill="${fill}" fill-opacity="${o}" stroke="${st}"/>`;
const arrow = (x1, x2, y, c) => { const k = Math.sign(x2 - x1) * 6; return line(x1, y, x2 - k * 0.8, y, c, 1.8) + poly([[x2, y], [x2 - k, y - 3.2], [x2 - k, y + 3.2]], c); };
const wrap = (w, h, body, mm) => `<svg viewBox="0 0 ${w} ${h}" style="width:${mm}mm" font-family="Segoe UI" font-size="11">${body}</svg>`;
const xs = (S, n) => { const a = S.dp; return n < 2 ? [S.b / 2] : Array.from({ length: n }, (_, i) => a + (i * (S.b - 2 * a)) / (n - 1)); };
const spots = (S, col = () => INK, only) => S.rows.flatMap(([y, , t], j) => (S.rows.length === 3 && j === 1 ? [S.dp, S.b - S.dp] : xs(S, +t[0])).map((x) => [x, y, col(j)])).filter((q, i) => !only || only(i));
const bars = (S, X, Y, s, col) => spots(S, col).map(([x, y, c]) => `<circle cx="${(X + x * s).toFixed(1)}" cy="${(Y + y * s).toFixed(1)}" r="${(9 * s).toFixed(1)}" fill="${c}"/>`).join('');
const shell = (S, X, Y, s) => `<rect x="${X}" y="${Y}" width="${S.b * s}" height="${S.h * s}" fill="${CLS}" stroke="${INK}" stroke-width="1.4"/><rect x="${X + 39 * s}" y="${Y + 39 * s}" width="${(S.b - 78) * s}" height="${(S.h - 78) * s}" rx="4" fill="none" stroke="${GRY}" stroke-width="${8 * s}"/>`;

/** Sezione quotata. */
export function section(S, mm = 62) {
  const s = 0.38, X = 34, Y = 8, W = S.b * s, H = S.h * s, d = S.rows.at(-1)[0]; let o = shell(S, X, Y, s) + bars(S, X, Y, s);
  o += S.rows.map(([y, , t]) => text(X + W + 8, Y + y * s + 4, t, { b: 1 })).join('') + line(X, Y + H + 13, X + W, Y + H + 13) + line(X, Y + H + 9, X, Y + H + 17) + line(X + W, Y + H + 9, X + W, Y + H + 17) + text(X + W / 2, Y + H + 27, `b = ${S.b}`, { a: 'middle' });
  o += line(X - 9, Y, X - 9, Y + H) + line(X - 13, Y, X - 5, Y) + line(X - 13, Y + H, X - 5, Y + H) + `<text transform="translate(${X - 15} ${Y + H / 2}) rotate(-90)" text-anchor="middle">h = ${S.h}</text>`;
  o += line(X + W + 46, Y, X + W + 46, Y + d * s) + line(X + W + 42, Y, X + W + 50, Y) + line(X + W + 42, Y + d * s, X + W + 50, Y + d * s) + `<text transform="translate(${X + W + 59} ${Y + (d * s) / 2}) rotate(-90)" text-anchor="middle">d = ${d}</text>`; return wrap(X + W + 66, Y + H + 32, o, mm);
}
/** Sezione, deformazioni e forze per uno stato ultimo o di prima plasticizzazione. */
export function state(S, q, mm = 150) {
  const s = 0.36, X = 6, Y = 18, W = S.b * s, H = S.h * s, na = Y + Math.min(q.x, S.h) * s, X2 = X + W + 95, bot = S.rows.at(-1)[0], em = Math.max(q.eTop, -q.rows.at(-1).e), k = 62 / em, X3 = X2 + 185, m = Math.max(q.C, ...q.rows.map((r) => Math.abs(r.F))), g = 78 / m;
  let o = shell(S, X, Y, s) + `<rect x="${X}" y="${Y}" width="${W}" height="${na - Y}" fill="${RED}" fill-opacity=".22"/>` + bars(S, X, Y, s, (j) => (q.rows[j].e >= 0 ? RED : BLU)) + line(X - 5, na, X2 + 75, na, INK, 0.9, '6 3 1.5 3') + text(X + W + 5, na - 4, `x = ${F(q.x, 1)}`);
  const e = (y) => (q.eTop * (q.x - y)) / q.x; o += text(X2, 10, 'deformazioni [‰]', { a: 'middle', c: GRY }) + text(X3, 10, 'forze [kN]', { a: 'middle', c: GRY }) + line(X2, Y, X2, Y + H, INK, 1.1);
  o += poly([[X2, Y], [X2 + e(0) * k, Y], [X2, na]], RED, 0.22, RED) + poly([[X2, na], [X2 + e(bot) * k, Y + bot * s], [X2, Y + bot * s]], BLU, 0.16, BLU) + text(X2 + e(0) * k + 4, Y + 9, F(q.eTop * 1e3)) + text(X2 + e(bot) * k - 4, Y + bot * s + 4, F(-e(bot) * 1e3), { a: 'end' });
  o += line(X3, Y, X3, Y + H, INK, 1.1) + arrow(X3 + q.C * g, X3, Y + q.yc * s, RED) + text(X3 + q.C * g + 5, Y + q.yc * s + 4, `C = ${F(q.C / 1e3, 1)}`);
  q.rows.forEach((r) => { const y = Y + r.y * s, L = Math.max(14, Math.abs(r.F) * g), near = Math.abs(r.y - q.yc) * s < 11, ty = near ? y + (r.y >= q.yc ? 11 : -2) : y + 4; o += r.F >= 0 ? arrow(X3 + L, X3, y, RED) + text(X3 + Math.max(L, near ? q.C * g : 0) + 5, ty, F(r.F / 1e3, 1)) : arrow(X3, X3 - L, y, BLU) + text(X3 - L - 5, y + 4, F(-r.F / 1e3, 1), { a: 'end' }); });
  return wrap(X3 + 150, Y + H + 6, o, mm);
}
/** Assi con griglia leggera. */
function axes(w, h, [x0, x1, dx], [y0, y1, dy], xl, yl) {
  const L = 44, T = 20, W = w - L - 14, H = h - T - 34, X = (v) => L + ((v - x0) / (x1 - x0)) * W, Y = (v) => T + H - ((v - y0) / (y1 - y0)) * H; let o = '';
  for (let v = y0; v <= y1 + 1e-9; v += dy) o += line(L, Y(v), L + W, Y(v), v ? '#e3e4e6' : INK, v ? 0.7 : 1) + text(L - 6, Y(v) + 4, F(v, 0), { a: 'end' });
  for (let v = x0; v <= x1 + 1e-9; v += dx) o += line(X(v), T, X(v), T + H, Math.abs(v) < 1e-9 ? INK : '#e3e4e6', Math.abs(v) < 1e-9 ? 1 : 0.7) + text(X(v), T + H + 14, F(v, 0), { a: 'middle' });
  return { X, Y, o: o + text(L, 11, yl, { b: 1 }) + text(L + W, T + H + 29, xl, { a: 'end', b: 1 }) };
}
const path = (p, A, c = INK, w = 2, dash = '') => `<path d="M${p.map(([x, y]) => `${A.X(x).toFixed(1)} ${A.Y(y).toFixed(1)}`).join('L')}" fill="none" stroke="${c}" stroke-width="${w}"${dash && ` stroke-dasharray="${dash}"`}/>`;
const dot = (x, y, A, t, o = {}) => `<circle cx="${A.X(x).toFixed(1)}" cy="${A.Y(y).toFixed(1)}" r="3.6" fill="${o.f || ORA}" stroke="${INK}"/>` + text(A.X(x) + (o.dx ?? 7), A.Y(y) + (o.dy ?? 4), t, { a: o.a });
/** Momento-curvatura con la bilineare convenzionale: curva = coppie [curvatura 1/mm, M in Nmm]. */
export function moment(q, curve, rx, ry, mm = 96) {
  const A = axes(400, 236, rx, ry, 'curvatura φ [10⁻³ 1/m]', 'M [kNm]'), u = q.u, y = q.y, P = (a, b) => [a * 1e6, b / 1e6];
  return wrap(400, 236, A.o + path([[0, 0], P(q.kyd, u.M), P(u.phi, u.M)], A, GRY, 1.3, '5 3') + path(curve.map(([a, b]) => P(a, b)), A) + dot(...P(y.phi, y.M), A, 'φ′<tspan font-size="8" dy="2">yd</tspan>', { dx: 8, dy: 10 }) + dot(...P(u.phi, u.M), A, 'φ<tspan font-size="8" dy="2">u</tspan>', { dx: -2, dy: 15, a: 'end' }) + dot(...P(q.kyd, u.M), A, 'φ<tspan font-size="8" dy="2">yd</tspan>', { dx: -4, dy: -7, a: 'end', f: '#fff' }), mm);
}
/** Dominio N-M del pilastro con i punti calcolati e le azioni. */
export function domain(curve, pts, Med, mm = 108) {
  const A = axes(430, 300, [-1000, 3500, 500], [0, 250, 50], 'N [kN], compressione positiva', 'M [kNm]'), p = curve.map(([a, b]) => [a / 1e3, b / 1e6]);
  return wrap(430, 300, A.o + `<path d="M${p.map(([a, b]) => `${A.X(a).toFixed(1)} ${A.Y(b).toFixed(1)}`).join('L')}Z" fill="${ORA}" fill-opacity=".12"/>` + path(p, A) + path([[-1000, Med], [3500, Med]], A, GRY, 1, '4 3') + text(A.X(3450), A.Y(Med) - 4, `M<tspan font-size="8" dy="2">Ed</tspan><tspan dy="-2"> = ${Med}</tspan>`, { a: 'end' }) + pts.map(([n, m, t, o]) => dot(n / 1e3, m / 1e6, A, t, o)).join('') + pts.filter((q) => q[4]).map((q) => `<circle cx="${A.X(q[0] / 1e3).toFixed(1)}" cy="${A.Y(Med).toFixed(1)}" r="3" fill="${INK}"/>`).join(''), mm);
}
/** Quadrato con asse neutro inclinato, strisce e barre numerate. */
export function skew(q, L, mm = 74) {
  const s = 0.62, O = 30 + L * s, X = (x) => O + x * s, Y = (y) => O - 14 - y * s, P = (p) => p.map(([a, b]) => [X(a), Y(b)]); const tag = (t) => { const s = (t.a + t.b) / 2, x = Math.min(L - 16, (s - q.ny * -40) / q.nx), y = (s - q.nx * x) / q.ny; return t.i ? [x, y] : [t.X, t.Y]; }; let o = `<rect x="${X(-L)}" y="${Y(L)}" width="${2 * L * s}" height="${2 * L * s}" fill="${CLS}" stroke="${INK}" stroke-width="1.4"/>`;
  o += q.strips.map((t) => poly(P(t.p), RED, 0.1 + (0.36 * t.s) / 14.17, '#fff') + (t.i % 2 ? '' : (([x, y]) => text(X(x), Y(y) + 3.5, t.i + 1, { a: 'middle' }))(tag(t)))).join('') + q.bars.map((b, i) => `<circle cx="${X(b.X)}" cy="${Y(b.Y)}" r="7.5" fill="${b.e >= 0 ? RED : BLU}"/><text x="${X(b.X)}" y="${Y(b.Y) + 3.8}" text-anchor="middle" fill="#fff" font-weight="700">${'abcdefgh'[i]}</text>`).join('');
  const [ta, tb] = [[-1.12, 0], [1.12, 0]].map(([k]) => { const X0 = k * L; return [X0, (q.s0 - q.nx * X0) / q.ny]; }); o += line(X(ta[0]), Y(ta[1]), X(tb[0]), Y(tb[1]), INK, 1.5, '7 3 2 3') + `<text transform="translate(${X(-62).toFixed(1)} ${(Y((q.s0 + q.nx * 62) / q.ny) + 15).toFixed(1)}) rotate(${((q.th * 180) / Math.PI).toFixed(1)})" text-anchor="middle">asse neutro</text>`;
  o += line(X(0), Y(-L) + 4, X(0), Y(L) - 12, GRY, 0.7) + line(X(-L) - 6, Y(0), X(L) + 14, Y(0), GRY, 0.7) + text(X(0) + 4, Y(L) - 6, 'Y', { b: 1 }) + text(X(L) + 7, Y(0) - 4, 'X', { b: 1 }); return wrap(2 * O + 4, 2 * O - 22, o, mm);
}
/** Sezione fessurata in esercizio: tensioni e area efficace. */
export function crackFig(S, q, w, mm = 104) {
  const s = 0.36, X = 6, Y = 18, W = S.b * s, H = S.h * s, na = Y + q.x * s, X2 = X + W + 120, bot = S.rows.at(-1)[0]; let o = shell(S, X, Y, s) + `<rect x="${X}" y="${Y}" width="${W}" height="${na - Y}" fill="${RED}" fill-opacity=".22"/><rect x="${X}" y="${Y + H - w.hc * s}" width="${W}" height="${w.hc * s}" fill="${BLU}" fill-opacity=".14" stroke="${BLU}" stroke-dasharray="5 3"/>` + bars(S, X, Y, s, (j) => (S.rows[j][0] < q.x ? RED : BLU));
  o += line(X - 5, na, X2 + 75, na, INK, 0.9, '6 3 1.5 3') + text(X + W + 5, na - 4, `x = ${F(q.x, 1)}`) + text(X + W + 5, Y + H - (w.hc * s) / 2 + 4, `h<tspan font-size="8" dy="2">c,ef</tspan><tspan dy="-2"> = ${F(w.hc, 1)}</tspan>`, { c: BLU }) + text(X2, 10, 'tensioni [MPa]', { a: 'middle', c: GRY }) + line(X2, Y, X2, Y + H, INK, 1.1);
  o += poly([[X2, Y], [X2 + 46, Y], [X2, na]], RED, 0.22, RED) + text(X2 + 50, Y + 9, `σ<tspan font-size="8" dy="2">c</tspan><tspan dy="-2"> = ${F(q.sc)}</tspan>`) + arrow(X2, X2 - 42, Y + bot * s, BLU) + text(X2 + 6, Y + bot * s + 4, `σ<tspan font-size="8" dy="2">s</tspan><tspan dy="-2"> = ${F(q.ss, 1)}</tspan>`); return wrap(X2 + 115, Y + H + 6, o, mm);
}
