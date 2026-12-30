// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Esercizi d'esame svolti su carta (flessione, pressoflessione retta e deviata, tensioni di esercizio) rifatti in tre modi:
// il numero scritto a mano, un conto a strisce o a quadratini che non usa il motore, il programma.
// Sulla carta il calcestruzzo e' un blocco 0,8 x a tensione fcd, con Es = 210000 e area lorda. Il programma usa la
// parabola-rettangolo: il conto a strisce li sa fare tutti e due e fa da ponte.
// Dove il foglio aveva una svista il valore e' quello corretto con lo stesso metodo, segnato con fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSection, setConcreteClass } from '../src/app/model.js';
import { resistances } from '../src/app/analysis.js';
import { verify } from '../src/app/scope.js';

const FYD = 450 / 1.15, ECU = 0.0035, EC2 = 0.002, EUD = 0.0675, area = (n, d) => (n * Math.PI * d * d) / 4;
const near = (v, ref, tol, msg) => assert.ok(Number.isFinite(v) && Math.abs(v - ref) <= tol * Math.abs(ref), `${msg}: ${v} invece di ${ref}`);
const parabola = (e, fcd) => (e <= 0 ? 0 : e >= EC2 ? fcd : fcd * (1 - (1 - e / EC2) ** 2));

// ---- geometria: righe [b sopra, b sotto, h] dall'alto (lato compresso), fori [quota sopra, quota sotto, b sopra, b sotto]
const clean = (p) => p.filter((q, i) => { const r = p[(i + 1) % p.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9; });
const pieces = (rows, holes = []) => { let y = 0; return [...rows.map(([a, b, h]) => [y, (y += h), a, b, 1]), ...holes.map((q) => [...q, -1])]; };
const outline = (rows) => { const L = [], R = []; let y = 0; for (const [a, b, h] of rows) { R.push([a / 2, y], [b / 2, y + h]); L.push([-a / 2, y], [-b / 2, y + h]); y += h; } return clean([...R, ...L.reverse()]); };
const contours = (c) => c.cont || [outline(c.rows), ...(c.holes || []).map(([y0, y1, a, b]) => clean([[-a / 2, y0], [a / 2, y0], [b / 2, y1], [-b / 2, y1]]))];
/** Barre [quota, area totale, numero, larghezza utile, distanza dal bordo, centro in x] una per una: { x, y (quota), A }. */
const single = (bars) => bars.flatMap(([y, As, n, w = 200, c = 40, x0 = 0]) => Array.from({ length: n }, (_, i) => ({ x: x0 + (n === 1 ? 0 : -w / 2 + c + ((w - 2 * c) * i) / (n - 1)), y, A: As / n })));

/** Larghezza della sezione su strisce alte H/n, piu' area e baricentro. */
function strips(c, n = 6000) {
  const P = pieces(c.rows, c.holes), H = Math.max(...P.map((p) => p[1])), dy = H / n, W = new Float64Array(n); let A = 0, S = 0;
  for (let i = 0; i < n; i++) { const y = (i + 0.5) * dy; for (const [a, b, u, v, s] of P) if (y >= a && y < b) W[i] += s * (u + ((v - u) * (y - a)) / (b - a)); A += W[i] * dy; S += W[i] * dy * y; }
  return { W, H, dy, n, yG: S / A };
}
const bisect = (f, lo, hi, n = 80) => { for (let i = 0; i < n; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };

/** Momento resistente a mano, rispetto al baricentro del calcestruzzo. law: 'blocco' (0,8 x) o 'parabola'. */
function handMoment(c, { law, Es = 210000, net = false }) {
  const { W, H, dy, n, yG } = strips(c), fcd = (0.85 * c.fck) / 1.5, eyd = FYD / Es, k = c.hard || 1, N = (c.N || 0) * 1e3, d = Math.max(...c.bars.map((b) => b[0]));
  const steel = (e) => { const a = Math.abs(e); return Math.sign(e) * (a <= eyd ? a * Es : FYD + ((k - 1) * FYD * (a - eyd)) / (EUD - eyd)); };
  const at = (x) => {
    let top = ECU, chi = ECU / x; if (law !== 'blocco' && x > H) { top = (EC2 * x) / (x - (3 * H) / 7); chi = top / x; } if (chi * (d - x) > EUD) { chi = EUD / (d - x); top = chi * x; }
    let F = 0, M = 0;
    for (let i = 0; i < n; i++) { const y = (i + 0.5) * dy; if (y > x) break; const s = law === 'blocco' ? fcd * Math.max(0, Math.min(1, (0.8 * x - y) / dy + 0.5)) : parabola(top - chi * y, fcd); F += s * W[i] * dy; M += s * W[i] * dy * (yG - y); }
    for (const [y, As] of c.bars) { const e = top - chi * y, s = steel(e) - (net ? parabola(e, fcd) : 0); F += s * As; M += s * As * (yG - y); }
    return { F, M: M / 1e6 };
  };
  const x = bisect((q) => at(q).F - N, 0.5, 20 * H); return { x, M: at(x).M };
}

/** Lo stesso caso nel programma. flip = sezione capovolta con momento di segno opposto; type = forma del catalogo al posto del poligono. */
function program(c, part, { flip = false, net = true, Es = 200000, type = null, load = {}, turn = false } = {}) {
  const cs = contours(c), H = Math.max(...cs.flat().map((p) => p[1])), at = ({ x, y }) => (turn ? [-y, x] : [x, flip ? y - H : -y]);
  const s = makeSection({ name: c.t, shape: type || { type: 'poly', contours: cs.map((k) => k.map(([x, y]) => at({ x, y }))) }, kind: c.N ? 'presso' : 'retta', axis: turn ? 'y' : 'x', stirrups: { phi: 0 }, bars: { mode: 'free', free: [] }, member: { type: 'generica' }, opts: { net }, ...load.section });
  setConcreteClass(s.concrete, c.fck === 20 ? 'C20/25' : 'C25/30'); s.steel.Es = Es; if (c.hard) Object.assign(s.steel, { law: 'bil', k: c.hard, euk: EUD, eud: EUD });
  // le forme del catalogo hanno la loro origine: le barre si misurano dal lembo superiore
  const dy = type ? verify(s, part).props.ymax : 0;
  s.bars.free = single(c.bars).map((b) => { const [x, y] = at(b); return { x, y: y + dy, A: b.A, phi: Math.sqrt((4 * b.A) / Math.PI) }; });
  s.loads = [{ name: 'prova', type: part === 'sle' ? 'RARA' : 'SLU', N: c.N || 0, Mx: 0, My: 0, Vy: 0, Vx: 0, T: 0, ...(turn ? { My: 20 } : { Mx: flip ? -20 : 20 }), ...load.values }];
  const R = verify(s, part); assert.deepEqual([R.errors || [], R.todo || []], [[], []], c.t); return R;
}
const moment = (c, o = {}) => { const r = resistances(program(c, 'slu', o), 0); return Math.abs((o.flip ? r.xn : r.xp).M); };

// ---- stato limite ultimo: M scritto sul foglio, con x dove c'e'
const R = (b, h) => [[b, b, h]], p = 100 * Math.SQRT2, oh = 200 + 2 * p;
const DT = { type: 'dt', bs: 400, hs: 100, bw: 100, bi: 300, hi: 100, h: 500 }, dt = [[400, 400, 100], [100, 100, 300], [300, 300, 100]];
const U = { rows: [[600, 600, 100], [200, 200, 500]], cont: [[[-300, 0], [300, 0], [300, 600], [200, 600], [200, 100], [-200, 100], [-200, 600], [-300, 600]]], bars: [[30, 924, 6, 600], [570, 402, 2, 100, 30, -250], [570, 402, 2, 100, 30, 250]] };
const CC = { rows: [[600, 600, 100], [100, 100, 400], [600, 600, 100]], cont: [[[-300, 0], [300, 0], [300, 100], [-200, 100], [-200, 500], [300, 500], [300, 600], [-300, 600]]], bars: [[30, 924, 6, 600], [570, 1078, 7, 600]] };
const HEX = { rows: [[200, 400, 200], [400, 200, 400]], bars: [[30, 603.18, 3, 200], [570, 1256.64, 4, 200]] }, HEX2 = { rows: [[300, 520, 285], [520, 300, 285]], bars: [[30, 1884, 6, 300], [540, 1884, 6, 300]] };
const HAUNCH = { rows: [[500, 500, 100], [500, 200, 150], [200, 200, 300]], bars: [[40, 603, 3, 500], [510, 1432, 4, 200]] }, TT = { rows: [[520, 520, 200], [320, 300, 370]], bars: [[30, 1206, 6, 520], [540, 1884, 6, 300]] };
const HOLLOW = { rows: [[700, 300, 500]], holes: [[200, 300, 100, 100]], bars: [[30, 603, 3, 650], [470, 942, 3, 310]] };
const SLU = [
  { t: 'rettangolare, solo armatura tesa', fck: 25, rows: R(300, 500), bars: [[460, 804, 4, 300]], x: 92.57, M: 133.07, type: { type: 'rect', b: 300, h: 500 } },
  { t: 'rettangolare, armatura simmetrica', fck: 25, rows: R(300, 500), bars: [[40, 804, 4, 300], [460, 804, 4, 300]], x: 52.12, M: 135.5, type: { type: 'rect', b: 300, h: 500 } },
  { t: 'rettangolare, armatura diversa', fck: 25, rows: R(300, 500), bars: [[40, 402, 2, 300], [460, 1206, 6, 300]], x: 92.5, M: 199.1, type: { type: 'rect', b: 300, h: 500 } },
  { t: 'rettangolare, acciaio incrudente 1,15', fck: 25, rows: R(300, 500), bars: [[460, 803.84, 4, 300]], hard: 1.15, x: 95.02, M: 136.26, fix: 'errore di conto' },
  { t: 'rettangolare, acciaio incrudente 1,35', fck: 25, rows: R(300, 500), bars: [[40, 402, 2, 300], [460, 804, 4, 300]], hard: 1.35, x: 66.56, M: 147.3 },
  { t: 'T', fck: 25, rows: [[600, 600, 100], [400, 400, 700]], bars: [[40, 616, 4, 600], [760, 3184, 7, 400]], x: 159.26, M: 877, type: { type: 'tee', bf: 600, hf: 100, bw: 400, h: 800 } },
  { t: 'doppio T', fck: 20, rows: dt, bars: [[30, 804, 4, 400], [470, 2262, 5, 300]], x: 254, M: 366.1, fix: 'fcd di un\'altra classe', type: DT },
  { t: 'trapezia', fck: 25, rows: [[500, 300, 500]], bars: [[30, 1357.17, 3, 480], [440, 1570.8, 5, 320], [470, 1570.8, 5, 310]], x: 128.56, M: 508, type: { type: 'trap', rows: [[500, 300, 500]] } },
  { t: 'ottagono, N = 600', fck: 20, N: 600, rows: [[200, oh, p], [oh, oh, 200], [oh, 200, p]], bars: [[35, 628, 2, 200], [p, 628, 2, oh], [p + 200, 628, 2, oh], [oh - 35, 628, 2, 200]], x: 210.4, M: 241.97, fix: 'foglio non finito' },
  { t: 'clessidra', fck: 25, rows: [[400, 200, 300], [200, 400, 300]], bars: [[30, 603, 3, 380], [570, 1256, 4, 380]], x: 61.13, M: 266.65, fix: 'braccio del calcestruzzo' },
  { t: 'imbuto con foro', fck: 20, rows: [[600, 200, 250], [200, 200, 250]], holes: [[100, 250, 100, 100]], bars: [[30, 603.19, 3, 550], [440, 942.48, 3, 200], [470, 1256.64, 4, 200]], x: 136.25, M: 354.86 },
  { t: 'U con la soletta compressa, incrudente 1,2', fck: 25, ...U, hard: 1.2, x: 36.25, M: 198.6 },
  { t: 'rettangolare con foro triangolare, N = 600', fck: 25, N: 600, rows: R(400, 500), holes: [[500 / 3, 1000 / 3, 0, 400 / 3]], bars: [[30, 603, 3, 400], [470, 1570, 5, 400]], x: 172.78 / 0.8, M: 346.22, fix: 'due segni' },
  { t: 'cassone 40x60', fck: 25, rows: R(400, 600), holes: [[60, 540, 280, 280]], bars: [[30, 615.76, 4, 400], [570, 1570.8, 5, 400]], x: 100, M: 330.55 },
  { t: 'doppio T, N = 150', fck: 20, N: 150, rows: dt, bars: [[30, 804.25, 4, 400], [470, 1809.56, 4, 300]], x: 224.49, M: 322.57, type: DT },
  { t: 'esagono, N = 150', fck: 25, N: 150, ...HEX, x: 139.91, M: 292.24 },
  { t: 'T con raccordi, N = 200', fck: 25, N: 200, ...HAUNCH, x: 92.58, M: 300.14 },
  { t: 'T con anima trapezia', fck: 20, ...TT, x: 60.92, M: 377.56 },
  { t: 'esagono 300/520, N = 140', fck: 25, N: 140, ...HEX2, x: 57.98, M: 412.06 },
  { t: 'trapezia con foro, N = 150', fck: 20, N: 150, ...HOLLOW, x: 52.825, M: 192.87 },
  { t: 'C, incrudente 1,2', fck: 25, ...CC, hard: 1.2, x: 41.81, M: 260.87 },
  { t: 'trave 15x20', fck: 20, rows: R(150, 200), bars: [[25, area(2, 12), 2, 150, 25], [175, area(3, 12), 3, 150, 25]], x: 44.33, M: 20.35, type: { type: 'rect', b: 150, h: 200 } },
  { t: 'pilastro 40x60, N = 900', fck: 25, N: 900, rows: R(400, 600), bars: [[40, 2433.5, 6, 400], [560, 2433.5, 6, 400]], x: 198, M: 700, type: { type: 'rect', b: 400, h: 600 } },
];

test('SLU: il conto a strisce ritrova i momenti resistenti scritti sui fogli', () => {
  assert.equal(SLU.length, 23);
  for (const c of SLU) { const h = handMoment(c, { law: 'blocco' }); near(h.M, c.M, c.fix ? 2e-3 : 1e-2, `${c.t}, M`); near(h.x, c.x, 1e-2, `${c.t}, x`); }
});

test('SLU: con le stesse ipotesi il programma coincide con il conto a strisce', () => {
  for (const c of SLU) {
    near(moment(c, { net: false, Es: 210000 }), handMoment(c, { law: 'parabola' }).M, 1e-5, `${c.t}, area lorda`);
    const M = moment(c), h = handMoment(c, { law: 'parabola', Es: 200000, net: true }).M; near(M, h, 1e-5, `${c.t}, area netta`);
    near(moment(c, { flip: true }), M, 1e-8, `${c.t}, capovolta`); if (c.type) near(moment(c, { type: c.type }), M, 1e-8, `${c.t}, forma del catalogo`);
    // parabola-rettangolo e area netta contro blocco e area lorda: poco sotto, mai sopra
    const q = M / handMoment(c, { law: 'blocco' }).M; assert.ok(q > 0.98 && q <= 1.0001, `${c.t}: programma / blocco = ${q}`);
  }
});

// ---- T a pressoflessione deviata: N = 500 kN, Mx = My = 130 kNm
const TEE = { t: 'T deviata', fck: 25, N: 500, rows: [[400, 400, 150], [150, 150, 300]] }, YG = (400 * 150 * 75 + 150 * 300 * 300) / 105000;
const TB = [[-170, 30, 314], [170, 30, 314], [-45, 30, 201], [45, 30, 201], [-170, 120, 314], [170, 120, 314], [-45, 420, 201], [45, 420, 201]].map(([x, y, A]) => ({ x, y, A }));
/** Resistenza lungo la direzione Mx = My, con quadratini di lato h e asse neutro inclinato qualunque. */
function handBiaxial(net, Es, law, h = 2) {
  const fcd = (0.85 * 25) / 1.5, cells = [], N = 500e3; for (let y = h / 2; y < 450; y += h) { const w = y < 150 ? 200 : 75; for (let x = -w + h / 2; x < w; x += h) cells.push([x, YG - y]); }
  const edge = [[-200, YG], [200, YG], [200, YG - 150], [75, YG - 450], [-75, YG - 450], [-200, YG - 150]], steel = (e) => Math.max(-FYD, Math.min(FYD, e * Es));
  const at = (th, x) => {
    const c = Math.cos(th), s = Math.sin(th), q = edge.map(([a, b]) => a * c + b * s), top = Math.max(...q), D = top - Math.min(...q), et = x > D ? (EC2 * x) / (x - (3 * D) / 7) : ECU; let F = 0, X = 0, Y = 0;
    const add = (f, a, b) => { F += f; X += f * b; Y += f * a; };
    for (const [a, b] of cells) { const z = top - a * c - b * s; if (z < x) add(h * h * (law === 'blocco' ? (z <= 0.8 * x ? fcd : 0) : parabola(et * (1 - z / x), fcd)), a, b); }
    for (const { x: a, y, A } of TB) { const b = YG - y, e = et * (1 - (top - a * c - b * s) / x); add(A * (steel(e) - (net ? parabola(e, fcd) : 0)), a, b); }
    return [F, X, Y];
  };
  const sol = (th) => at(th, bisect((x) => at(th, x)[0] - N, 5, 3000, 34)), th = bisect((t) => { const [, X, Y] = sol(t); return X - Y; }, 0.01, Math.PI / 2 - 0.01, 24); return sol(th)[1] / 1e6;
}

test('SLU: T a pressoflessione deviata, dal foglio «verificata» ma oltre la resistenza', () => {
  const type = { type: 'tee', bf: 400, hf: 150, bw: 150, h: 450 }, run = (net, Es) => program({ ...TEE, bars: TB.map((b) => [b.y, b.A, 1, 0, 0, b.x]) }, 'slu', { net, Es, type, load: { section: { kind: 'deviata' }, values: { Mx: 130, My: 130 } } });
  const X = { ...TEE, bars: [[30, 1030, 1], [120, 628, 1], [420, 402, 1]] }, Y = { ...TEE, rows: [[150, 150, 125], [450, 450, 150], [150, 150, 125]], bars: [[30, 628, 1], [155, 402, 1], [245, 402, 1], [370, 628, 1]] };
  // sul foglio x = 90,02 e, corretto, xc = 201,54; MRdx corretto 143,9 con le deformazioni arrotondate
  const bx = handMoment(X, { law: 'blocco' }), by = handMoment(Y, { law: 'blocco' }); near(bx.x, 90.02, 2e-3, 'x'); near(bx.M, 143.88, 5e-3, 'MRdx'); near(by.x, 201.54, 2e-3, 'xc'); near(by.M, 139.13, 1e-3, 'MRdy');
  for (const [net, Es] of [[false, 210000], [true, 200000]]) {
    const q = run(net, Es), r = resistances(q, 0), L = q.loads[0].flex; near(r.xp.M, handMoment(X, { law: 'parabola', net, Es }).M, 1e-5, 'MRdx'); near(r.yp.M, handMoment(Y, { law: 'parabola', net, Es }).M, 1e-5, 'MRdy'); near(r.yn.M, -r.yp.M, 1e-8, 'simmetria');
    const M = handBiaxial(net, Es, 'parabola'); near(L.MRx / 1e6, M, 1e-3, 'Mx resistente'); near(L.MRy / 1e6, M, 1e-3, 'My resistente'); near(L.ratio, 130 / M, 1e-3, 'uso'); assert.equal(L.ok, false);
  }
  near(130 / handBiaxial(false, 210000, 'blocco'), 1.197, 5e-3, 'uso con il blocco 0,8 x');
});

// ---- stato limite di esercizio, n = 15: x, inerzia [1e6 mm4], momenti che danno 0,6 fck nel calcestruzzo e 360 MPa nell'acciaio
const SLE = [
  { t: 'T, momento negativo', fck: 25, rows: [[100, 100, 200], [500, 500, 40]], bars: [[30, 308, 2, 100, 30], [210, 154, 1]], x: 62.14, I: 63.273, Mc: 15.27, Ms: 10.27 },
  { t: 'T, momento positivo', fck: 25, rows: [[500, 500, 40], [100, 100, 200]], bars: [[30, 154, 1], [210, 308, 2, 100, 30]], x: 53.13, I: 139.62, Mc: 39.42, Ms: 21.36 },
  { t: 'U', fck: 25, ...U, x: 119.32, I: 2898.9, Mc: 364.4, Ms: 154.4, fix: 'inerzia della soletta, n = 15' },
  { t: 'trapezia', fck: 25, rows: [[500, 300, 500]], bars: [[30, 1357.17, 3, 480], [470, 1570.8, 5, 310]], x: 147, I: 3250.73, Mc: 331.7, Ms: 241.54 },
  { t: 'esagono', fck: 25, ...HEX, x: 201.16, I: 3508.5, Mc: 261.6, Ms: 228.3, fix: 'un quadrato dimenticato' },
  { t: 'T con raccordi', fck: 25, ...HAUNCH, x: 161.23, I: 3441.96, Mc: 320, Ms: 236.85 },
  { t: 'T con anima trapezia', fck: 20, ...TT, x: 173, I: 5073.7, Mc: 351.93, Ms: 331.79 },
  { t: 'esagono 300/520', fck: 25, ...HEX2, x: 182.65, I: 4948.23, Mc: 406.37, Ms: 332.32 },
  { t: 'trapezia con foro', fck: 20, ...HOLLOW, x: 113.16, I: 2188.97, Mc: 232.12, Ms: 147.22 },
];
/** Sezione fessurata a mano con asse neutro orizzontale: x dal momento statico nullo, poi inerzia. */
function handElastic(c, net = false) {
  const { W, H, dy, n } = strips(c), d = Math.max(...c.bars.map((b) => b[0]));
  const at = (x) => { let S = 0, I = 0; for (let i = 0; i < n && i * dy < x; i++) { const t = Math.min(dy, x - i * dy), z = x - i * dy - t / 2; S += W[i] * t * z; I += W[i] * (t * z * z + t ** 3 / 12); } for (const [y, A] of c.bars) { const m = 15 - (net && y < x ? 1 : 0); S += m * A * (x - y); I += m * A * (x - y) ** 2; } return [S, I]; };
  const x = bisect((q) => at(q)[0], 1, H), I = at(x)[1] / 1e6; return { x, I, Mc: (0.6 * c.fck * I) / x, Ms: (360 * I) / 15 / (d - x) };
}
const elastic = (c, o) => { const q = program(c, 'sle', o).loads[0].el; return { x: q.x, Mc: (20 * 0.6 * c.fck) / -q.sigC, Ms: (20 * 360) / q.sigS }; };

test('SLE: tensioni degli esercizi, foglio, conto a strisce e programma', () => {
  for (const c of SLE) {
    const h = handElastic(c); for (const k of ['x', 'I', 'Mc', 'Ms']) near(h[k], c[k], 3e-3, `${c.t}, ${k}`);
    for (const net of [false, true]) { const a = handElastic(c, net), b = elastic(c, { net }); for (const k of ['x', 'Mc', 'Ms']) near(b[k], a[k], 1e-5, `${c.t}, ${k}, ${net ? 'netta' : 'lorda'}`); }
  }
});

/** Sezione fessurata a quadratini di 1 mm; con free l'asse neutro si inclina finche' l'altro momento e' nullo. */
function handOblique({ inside, box, bars, turn }, free) {
  const cells = []; for (let x = box[0] + 0.5; x < box[1]; x++) for (let y = box[2] + 0.5; y < box[3]; y++) if (inside(x, y)) cells.push([x, y]);
  const main = turn ? 1 : 2, other = 3 - main, rhs = [0, 0, 0]; rhs[main] = 20e6; let u = [0, 0, 0]; u[main] = 1; const s = (x, y) => u[0] + u[1] * x + u[2] * y;
  for (let it = 0; it < 200; it++) {
    const K = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], add = (x, y, a) => { const v = [1, x, y]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K[i][j] += a * v[i] * v[j]; };
    for (const [x, y] of cells) if (s(x, y) > 0) add(x, y, 1); for (const { x, y, A } of bars) add(x, y, 15 * A);
    if (!free) { for (let i = 0; i < 3; i++) K[other][i] = K[i][other] = 0; K[other][other] = 1; }
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(K), was = u;
    u = [0, 1, 2].map((j) => det(K.map((r, i) => r.map((v, q) => (q === j ? rhs[i] : v)))) / D); if (it && Math.abs(u[main] - was[main]) < 1e-13 * Math.abs(u[main]) && Math.abs(u[0] - was[0]) < 1e-10 * Math.abs(u[0])) break;
  }
  const g = 0.5 * (Math.abs(u[1]) + Math.abs(u[2])), sc = cells.reduce((m, [x, y]) => Math.max(m, s(x, y) + g), 0), ss = Math.max(...bars.map((b) => -15 * s(b.x, b.y))); return { Mc: (20 * 15) / sc, Ms: (20 * 360) / ss };
}

test('SLE: sezioni non simmetriche, il programma lascia inclinare l\'asse neutro', () => {
  // la C ha l'asse orizzontale sul foglio; la T e' piegata di lato (sul foglio inerzia dell'ala e n = 15 da correggere: 74,74 e 103,57)
  const T = { t: 'T piegata di lato', fck: 25, cont: [[[-120, 0], [-80, 0], [-80, 200], [120, 200], [120, 300], [-80, 300], [-80, 500], [-120, 500]]], bars: [[30, 628, 2, 40, 10, -100], [230, 402, 2, 240, 30], [270, 402, 2, 240, 30], [470, 628, 2, 40, 10, -100]] };
  const C = { t: 'C', fck: 25, ...CC }, cases = [
    [C, { inside: (x, y) => y > -100 || y < -500 || x < -200, box: [-300, 300, -600, 0], bars: single(C.bars).map((b) => ({ ...b, y: -b.y })) }, 397.52, 206],
    [T, { turn: true, inside: (x, y) => y < -80 || (x < -200 && x > -300), box: [-500, 0, -120, 120], bars: single(T.bars).map((b) => ({ x: -b.y, y: b.x, A: b.A })) }, 74.74, 103.57],
  ];
  for (const [c, geo, Mc, Ms] of cases) {
    const par = handOblique(geo, false), obl = handOblique(geo, true), q = elastic(c, { net: false, turn: !!geo.turn });
    near(par.Mc, Mc, 1e-3, `${c.t}, asse parallelo, calcestruzzo`); near(par.Ms, Ms, 1e-3, `${c.t}, asse parallelo, acciaio`);
    near(q.Mc, obl.Mc, 1e-3, `${c.t}, calcestruzzo`); near(q.Ms, obl.Ms, 1e-3, `${c.t}, acciaio`); assert.ok(Math.abs(q.Mc / par.Mc - 1) > 5e-3, `${c.t}: l'asse non si inclina`);
  }
});
