// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// DXF in formato testo: lettura di contorni e barre, scrittura del disegno della sezione (R12).

import { signedArea } from '../engine/geometry.js';

/** Coppie codice-valore del file. */
function pairs(text) {
  const L = text.split(/\r\n|\r|\n/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { i--; continue; } out.push([c, L[i + 1].trim()]); }
  return out;
}

const UNITS = { 1: 25.4, 4: 1, 5: 10, 6: 1000, 14: 100 };

/** Arco del segmento con "bulge" (tangente di un quarto dell'angolo). */
function bulgePoints(a, b, k) {
  if (!k) return [];
  const th = 4 * Math.atan(k), dx = b[0] - a[0], dy = b[1] - a[1], ch = Math.hypot(dx, dy), n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 16)));
  if (ch < 1e-9) return [];
  const r = ch / (2 * Math.sin(th / 2)), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = r * Math.cos(th / 2), cx = m[0] - (dy / ch) * q, cy = m[1] + (dx / ch) * q, a0 = Math.atan2(a[1] - cy, a[0] - cx), R = Math.abs(r), out = [];
  for (let i = 1; i < n; i++) { const t = a0 + (th * i) / n; out.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }
  return out;
}

/** Legge le entita' utili: polilinee, linee, archi e cerchi, con il loro layer. */
export function parseDxf(text) {
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error('Il DXF è in formato binario: salvalo in formato ASCII.');
  const P = pairs(text), ents = [];
  let unit = null, sec = null, i = 0;
  for (; i < P.length; i++) {
    const [c, v] = P[i];
    if (c === 9 && v === '$INSUNITS' && P[i + 1]) unit = UNITS[+P[i + 1][1]] || null;
    if (c === 0 && v === 'SECTION') { sec = P[i + 1] && P[i + 1][0] === 2 ? P[i + 1][1] : null; continue; }
    if (c === 0 && v === 'ENDSEC') { sec = null; continue; }
    if (sec !== 'ENTITIES' || c !== 0) continue;
    const e = { type: v, g: [] };
    let j = i + 1;
    for (; j < P.length && P[j][0] !== 0; j++) e.g.push(P[j]);
    const one = (k, d = 0) => { const q = e.g.find((p) => p[0] === k); return q ? parseFloat(q[1]) : d; }, layer = (e.g.find((p) => p[0] === 8) || [8, '0'])[1];
    if (v === 'LWPOLYLINE') {
      const pts = [], b = []; for (const [k, x] of e.g) { if (k === 10) { pts.push([parseFloat(x), 0]); b.push(0); } else if (k === 20 && pts.length) pts[pts.length - 1][1] = parseFloat(x); else if (k === 42 && pts.length) b[pts.length - 1] = parseFloat(x); }
      ents.push({ kind: 'line', layer, closed: !!(one(70) & 1), pts, b });
    } else if (v === 'POLYLINE') {
      const pts = [], b = [], closed = !!(one(70) & 1);
      while (j < P.length && P[j][1] === 'VERTEX') { const g = []; for (j++; j < P.length && P[j][0] !== 0; j++) g.push(P[j]); const val = (k) => { const q = g.find((p) => p[0] === k); return q ? parseFloat(q[1]) : 0; }; pts.push([val(10), val(20)]); b.push(val(42)); }
      ents.push({ kind: 'line', layer, closed, pts, b });
    } else if (v === 'LINE') ents.push({ kind: 'line', layer, closed: false, pts: [[one(10), one(20)], [one(11), one(21)]], b: [0, 0] });
    else if (v === 'ARC') {
      const r = one(40), a0 = (one(50) * Math.PI) / 180; let a1 = (one(51) * Math.PI) / 180; if (a1 <= a0) a1 += 2 * Math.PI;
      const n = Math.max(2, Math.ceil((a1 - a0) / (Math.PI / 16))), pts = []; for (let q = 0; q <= n; q++) { const t = a0 + ((a1 - a0) * q) / n; pts.push([one(10) + r * Math.cos(t), one(20) + r * Math.sin(t)]); }
      ents.push({ kind: 'line', layer, closed: false, pts, b: pts.map(() => 0) });
    } else if (v === 'CIRCLE') ents.push({ kind: 'circle', layer, x: one(10), y: one(20), r: one(40) });
    i = j - 1;
  }
  const open = [], loops = [], circles = ents.filter((e) => e.kind === 'circle');
  for (const e of ents) {
    if (e.kind !== 'line' || e.pts.length < 2) continue;
    const n = e.pts.length, pts = [];
    for (let q = 0; q < n - (e.closed ? 0 : 1); q++) pts.push(e.pts[q], ...bulgePoints(e.pts[q], e.pts[(q + 1) % n], e.b[q]));
    if (!e.closed) pts.push(e.pts[n - 1]);
    const near = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-3;
    if (e.closed || (near && pts.length > 3)) { if (near) pts.pop(); loops.push({ layer: e.layer, pts }); } else open.push({ layer: e.layer, pts });
  }
  loops.push(...joinChains(open));
  const layers = new Map(), add = (l, k) => { const q = layers.get(l) || { name: l, loops: 0, circles: 0 }; q[k]++; layers.set(l, q); };
  loops.forEach((l) => add(l.layer, 'loops')); circles.forEach((c) => add(c.layer, 'circles'));
  return { unit, loops: loops.filter((l) => l.pts.length >= 3), circles, layers: [...layers.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Unisce linee e archi consecutivi in contorni chiusi, layer per layer. */
function joinChains(open) {
  const out = [], rest = open.slice(), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
  while (rest.length) {
    const s = rest.shift(), pts = s.pts.slice();
    for (let go = true; go;) {
      go = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i].layer !== s.layer) continue;
        const q = rest[i].pts, end = pts[pts.length - 1];
        if (near(end, q[0])) pts.push(...q.slice(1)); else if (near(end, q[q.length - 1])) pts.push(...q.slice(0, -1).reverse()); else continue;
        rest.splice(i, 1); go = true; break;
      }
    }
    if (pts.length > 3 && near(pts[0], pts[pts.length - 1])) { pts.pop(); out.push({ layer: s.layer, pts }); }
  }
  return out;
}

/** Unita' probabile [mm] di un disegno che non la dichiara, dalle dimensioni del contorno piu' grande. */
export function guessUnit(d) {
  const p = d.loops.length ? d.loops.map((l) => l.pts) : d.circles.map((c) => [[c.x - c.r, c.y], [c.x + c.r, c.y]]);
  const size = Math.max(0, ...p.map((q) => Math.max(Math.max(...q.map((v) => v[0])) - Math.min(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1])) - Math.min(...q.map((v) => v[1])))));
  return size > 0 && size < 8 ? 1000 : size > 0 && size < 180 ? 10 : 1;
}

/** Contorni e barre [mm] dai layer scelti. Il riferimento e' il centro del rettangolo circoscritto. */
export function dxfToSection(d, o) {
  const k = o.unit || 1, r2 = (v) => Math.round(v * 100) / 100;
  let loops = d.loops.filter((l) => o.section === '*' || l.layer === o.section).map((l) => l.pts.map(([x, y]) => [x * k, y * k])).filter((p) => Math.abs(signedArea(p)) > 1);
  const pick = (name) => d.circles.filter((c) => name === '*' || c.layer === name).map((c) => ({ x: c.x * k, y: c.y * k, d: 2 * c.r * k }));
  let bars = o.bars ? pick(o.bars) : [], tendons = o.tendons ? pick(o.tendons) : [];
  // i cerchi grandi sono contorni (pilastri circolari, fori), non barre
  const big = bars.filter((b) => b.d > 60); bars = bars.filter((b) => b.d <= 60);
  if (o.section === '*' || (o.bars === o.section)) for (const b of big) loops.push(Array.from({ length: 64 }, (_, i) => { const a = (2 * Math.PI * i) / 64; return [b.x + (b.d / 2) * Math.cos(a), b.y + (b.d / 2) * Math.sin(a)]; }));
  if (!loops.length) return { contours: [], bars: [], tendons: [] };
  const xs = loops.flat().map((p) => p[0]), ys = loops.flat().map((p) => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  loops = loops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a))).map((p) => p.map(([x, y]) => [r2(x - cx), r2(y - cy)]));
  const bar = (b) => { const f = Math.round(b.d); return { x: r2(b.x - cx), y: r2(b.y - cy), ...(Math.abs(b.d - f) < 0.06 ? { phi: f } : { A: (Math.PI * b.d * b.d) / 4 }) }; };
  return { contours: loops, bars: bars.map(bar), tendons: tendons.map((b) => ({ x: r2(b.x - cx), y: r2(b.y - cy), A: Math.round(((Math.PI * b.d * b.d) / 4) * 10) / 10, sp: 0 })) };
}

// ---------------------------------------------------------------- scrittura

/**
 * Disegno in scala 1:1 [mm]. d = { contours, bars, tendons, paths, dims: [{x1,y1,x2,y2,off,text}], notes: [] }.
 */
export function writeDxf(d) {
  const o = [], n = (v) => (Math.round(v * 1e4) / 1e4).toString(), put = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); };
  const LAY = { SEZIONE: 7, ARMATURE: 1, STAFFE: 3, CAVI: 6, QUOTE: 8, TESTI: 7 };
  // solo variabili previste dal formato R12: l'unita' di disegno e' il millimetro
  const all = [...d.contours.flat(), ...[...d.bars, ...(d.tendons || [])].map((b) => [b.x, b.y])], m = d.dims && d.dims.length ? Math.max(...d.dims.map((q) => Math.abs(q.off))) * 1.3 : 0, ex = (f, i, v) => n(all.length ? f(...all.map((p) => p[i])) + v : 0);
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, ex(Math.min, 0, -m), 20, ex(Math.min, 1, -m), 9, '$EXTMAX', 10, ex(Math.max, 0, m), 20, ex(Math.max, 1, m), 9, '$LUNITS', 70, 2, 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, Object.keys(LAY).length);
  for (const [k, c] of Object.entries(LAY)) put(0, 'LAYER', 2, k, 70, 0, 62, c, 6, 'CONTINUOUS');
  put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const poly = (pts, closed, layer) => { put(0, 'POLYLINE', 8, layer, 66, 1, 70, closed ? 1 : 0, 10, 0, 20, 0, 30, 0); for (const [x, y] of pts) put(0, 'VERTEX', 8, layer, 10, n(x), 20, n(y), 30, 0); put(0, 'SEQEND', 8, layer); };
  const line = (a, b, layer) => put(0, 'LINE', 8, layer, 10, n(a[0]), 20, n(a[1]), 30, 0, 11, n(b[0]), 21, n(b[1]), 31, 0);
  const ascii = (t) => String(t).replace(/φ/g, '%%c').replace(/Ø/g, '%%c').replace(/×/g, 'x').replace(/[ρ]/g, 'ro').replace(/²/g, '2').replace(/\u202f/g, ' ').replace(/[\u2212–]/g, '-').replace(/[’]/g, "'");
  const txt = (x, y, hh, t, rot = 0, mid = false) => { put(0, 'TEXT', 8, 'TESTI', 10, n(x), 20, n(y), 30, 0, 40, n(hh), 1, ascii(t), 50, n(rot)); if (mid) put(72, 1, 11, n(x), 21, n(y), 31, 0); };
  for (const c of d.contours) poly(c, true, 'SEZIONE');
  for (const p of d.paths || []) poly(p.pts, p.closed, 'STAFFE');
  for (const b of d.bars) put(0, 'CIRCLE', 8, 'ARMATURE', 10, n(b.x), 20, n(b.y), 30, 0, 40, n(b.d / 2));
  for (const b of d.tendons || []) put(0, 'CIRCLE', 8, 'CAVI', 10, n(b.x), 20, n(b.y), 30, 0, 40, n(Math.sqrt(b.A / Math.PI)));
  const hh = d.textHeight || 25;
  for (const q of d.dims || []) {
    const L = Math.hypot(q.x2 - q.x1, q.y2 - q.y1) || 1, ux = (q.x2 - q.x1) / L, uy = (q.y2 - q.y1) / L, nx = -uy * q.off, ny = ux * q.off, a = [q.x1 + nx, q.y1 + ny], b = [q.x2 + nx, q.y2 + ny], t = hh * 0.35;
    line(a, b, 'QUOTE'); for (const p of [a, b]) line([p[0] - t * (ux + uy), p[1] - t * (uy - ux)], [p[0] + t * (ux + uy), p[1] + t * (uy - ux)], 'QUOTE');
    line([q.x1 + nx * 0.25, q.y1 + ny * 0.25], [q.x1 + nx * 1.12, q.y1 + ny * 1.12], 'QUOTE'); line([q.x2 + nx * 0.25, q.y2 + ny * 0.25], [q.x2 + nx * 1.12, q.y2 + ny * 1.12], 'QUOTE');
    txt((a[0] + b[0]) / 2 - uy * hh * 0.4, (a[1] + b[1]) / 2 + ux * hh * 0.4, hh, q.text, (Math.atan2(uy, ux) * 180) / Math.PI, true);
  }
  (d.notes || []).forEach((t) => txt(t.x, t.y, t.h || hh, t.t));
  put(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}
