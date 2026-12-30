// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Disegna l'icona del programma (icona.ico, icona.svg) e il logo con la scritta, senza strumenti esterni.
// Uso: node launcher/icona.mjs [cartella]   (con la cartella scrive anche le icone in PNG, per guardarle)

import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { BARS, BAR_R, FLANKS, HEAD, LOGO, TIE, TIE_W, WORD_W, mark, word } from '../src/ui/logo.js';

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const roundRect = (x, y, w, h, r) => (px, py) => { const dx = Math.max(x + r - px, px - (x + w - r), 0), dy = Math.max(y + r - py, py - (y + h - r), 0); return px >= x && px <= x + w && py >= y && py <= y + h && dx * dx + dy * dy <= r * r; };
const poly = (P) => (px, py) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c; } return c; };
const oval = (cx, cy, rx, ry) => (px, py) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
const line = (P, w) => (px, py) => P.some(([ax, ay], i) => { const [bx, by] = P[(i + 1) % P.length], t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))); return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)) <= w / 2; });

/** Forme sulla griglia 100x100; alle misure piccole il simbolo e' piu' grande e senza staffa e barre. */
function shapes(size) {
  const small = size <= 32, k = small ? 1.14 : 1, big = (P) => P.map(([x, y]) => [50 + (x - 50) * k, 50 + (y - 50) * k]), ink = rgb(LOGO.left);
  const L = [[roundRect(0, 0, 100, 100, small ? 17 : 21), rgb(LOGO.back)], [poly(big(FLANKS[0])), ink], [poly(big(FLANKS[1])), rgb(LOGO.right)], [poly(big(HEAD)), rgb(LOGO.top)]];
  return small ? L : [...L, [line(TIE, TIE_W), ink], ...BARS.map(([x, y]) => [oval(x, y, ...BAR_R), ink])];
}
/** Pixel RGBA con i bordi sfumati (64 campioni per pixel). */
function raster(size) {
  const L = shapes(size), out = Buffer.alloc(size * size * 4), k = 100 / size, n = 8;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const px = (x + (i + 0.5) / n) * k, py = (y + (j + 0.5) / n) * k; let c = null;
      for (const [f, col] of L) if (f(px, py)) c = col;
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const o = (y * size + x) * 4;
    if (a) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); out[o + 3] = Math.round((a / (n * n)) * 255); }
  }
  return out;
}
const CRC = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(size, px) {
  const chunk = (t, d) => { const h = Buffer.alloc(8); h.writeUInt32BE(d.length, 0); h.write(t, 4, 'latin1'); const e = Buffer.alloc(4); e.writeUInt32BE(crc(Buffer.concat([h.subarray(4), d])), 0); return Buffer.concat([h, d, e]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1)); for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** Bitmap a 32 bit con maschera, il formato piu' compatibile per le misure piccole. */
function dib(size, px) {
  const h = Buffer.alloc(40), row = Math.ceil(size / 32) * 4, mask = Buffer.alloc(row * size), body = Buffer.alloc(size * size * 4);
  h.writeUInt32LE(40, 0); h.writeInt32LE(size, 4); h.writeInt32LE(size * 2, 8); h.writeUInt16LE(1, 12); h.writeUInt16LE(32, 14); h.writeUInt32LE(body.length + mask.length, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = (y * size + x) * 4, d = ((size - 1 - y) * size + x) * 4;
    body[d] = px[s + 2]; body[d + 1] = px[s + 1]; body[d + 2] = px[s]; body[d + 3] = px[s + 3];
    if (px[s + 3] < 128) mask[(size - 1 - y) * row + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return Buffer.concat([h, body, mask]);
}

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256], img = SIZES.map((s) => { const p = raster(s); return s >= 128 ? png(s, p) : dib(s, p); });
const head = Buffer.alloc(6 + 16 * SIZES.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4);
let at = head.length;
SIZES.forEach((s, i) => { const o = 6 + 16 * i; head[o] = s & 255; head[o + 1] = s & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(img[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += img[i].length; });
writeFileSync(new URL('icona.ico', import.meta.url), Buffer.concat([head, ...img]));
if (process.argv[2]) for (const s of SIZES) writeFileSync(`${process.argv[2]}/icona-${s}.png`, png(s, raster(s)));
console.log(`icona.ico: ${SIZES.length} misure, ${at} byte`);

// ---- versioni vettoriali: nella scheda del browser, sotto i 32 pixel, staffa e barre spariscono
const svg = (L) => L.map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join(''), save = (f, t) => writeFileSync(new URL(f, import.meta.url), t);
const badge = `<rect width="100" height="100" rx="21" fill="${LOGO.back}"/>` + svg(mark()), W = 126 + WORD_W;
save('icona.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>@media (max-width:31px){.f{display:none}}</style>${badge}</svg>`);
for (const [f, c] of [['logo-chiaro.svg', LOGO.left], ['logo-scuro.svg', LOGO.light]]) save(f, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 100" width="${W}" height="100">${badge}<g transform="translate(126 87)">${svg(word(LOGO.back, c))}</g></svg>`);
