// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Lettura e scrittura di file .xlsx senza librerie esterne.
// La lettura e' a flusso: i fogli delle sollecitazioni di SAP2000 possono superare
// il milione di righe e non entrerebbero in un'unica stringa.

const td = new TextDecoder();

async function bytes(blob, a, b) { return new Uint8Array(await blob.slice(a, b).arrayBuffer()); }

/** Indice dei file contenuti nell'archivio zip. */
export async function zipEntries(blob) {
  const n = Math.min(blob.size, 66000), base = blob.size - n;
  const tail = await bytes(blob, base, blob.size), dv = new DataView(tail.buffer);
  let e = -1;
  for (let i = n - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Il file non è un archivio .xlsx valido (se è un vecchio .xls salvalo come .xlsx).');
  let count = dv.getUint16(e + 10, true), size = dv.getUint32(e + 12, true), off = dv.getUint32(e + 16, true);
  if (off === 0xffffffff || count === 0xffff) {                      // zip64
    for (let i = e - 20; i >= 0; i--) if (dv.getUint32(i, true) === 0x07064b50) {
      const p = Number(dv.getBigUint64(i + 8, true)), z = new DataView((await bytes(blob, p, p + 56)).buffer);
      count = Number(z.getBigUint64(32, true)); size = Number(z.getBigUint64(40, true)); off = Number(z.getBigUint64(48, true));
      break;
    }
  }
  const cd = await bytes(blob, off, off + size), v = new DataView(cd.buffer), out = new Map();
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length && v.getUint32(p, true) === 0x02014b50; i++) {
    const method = v.getUint16(p + 10, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    let cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), lo = v.getUint32(p + 42, true);
    const name = td.decode(cd.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\//, '');
    for (let q = p + 46 + nl; q + 4 <= p + 46 + nl + xl;) {           // campi extra zip64
      const id = v.getUint16(q, true), len = v.getUint16(q + 2, true);
      if (id === 1) {
        let r = q + 4;
        if (us === 0xffffffff) { us = Number(v.getBigUint64(r, true)); r += 8; }
        if (cs === 0xffffffff) { cs = Number(v.getBigUint64(r, true)); r += 8; }
        if (lo === 0xffffffff) lo = Number(v.getBigUint64(r, true));
      }
      q += 4 + len;
    }
    out.set(name.toLowerCase(), { name, method, csize: cs, usize: us, offset: lo });
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** Decomprime un file dell'archivio passando il testo a blocchi. */
async function streamText(blob, entry, onChunk) {
  const h = new DataView((await bytes(blob, entry.offset, entry.offset + 30)).buffer);
  const start = entry.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  let s = blob.slice(start, start + entry.csize).stream();
  if (entry.method === 8) s = s.pipeThrough(new DecompressionStream('deflate-raw'));
  else if (entry.method !== 0) throw new Error('Compressione zip non supportata.');
  const rd = s.getReader(), dec = new TextDecoder();
  let done = 0;
  for (;;) {
    const r = await rd.read();
    if (r.done) break;
    done += r.value.length;
    const go = await onChunk(dec.decode(r.value, { stream: true }), done, entry.usize);
    if (go === false) { await rd.cancel(); return; }
  }
  await onChunk(dec.decode(), done, entry.usize);
}

async function readText(blob, entry) {
  let s = '';
  await streamText(blob, entry, (t) => { s += t; });
  return s;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function xmlDecode(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}

const attr = (s, k) => { const m = new RegExp('\\b' + k + '="([^"]*)"').exec(s); return m ? xmlDecode(m[1]) : null; };
/** Alcuni programmi scrivono i tag con prefisso (<x:row>): si riporta tutto alla forma semplice. */
const unprefix = (s) => s.replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z])/g, '<$1');

function textOf(si) {
  let t = '';
  const re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
  const clean = si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  for (let m; (m = re.exec(clean));) t += m[1] || '';
  return xmlDecode(t);
}

function colIndex(ref) {
  let c = 0;
  for (let i = 0; i < ref.length; i++) {
    const k = ref.charCodeAt(i);
    if (k >= 65 && k <= 90) c = c * 26 + k - 64; else if (k >= 97 && k <= 122) c = c * 26 + k - 96; else break;
  }
  return c - 1;
}

/** Apre la cartella di lavoro: elenco fogli e funzione per scorrerne le righe. */
export async function openXlsx(blob) {
  const zip = await zipEntries(blob);
  const wbE = zip.get('xl/workbook.xml') || [...zip.values()].find((e) => /workbook\.xml$/i.test(e.name));
  if (!wbE) throw new Error('Cartella di lavoro Excel non riconosciuta.');
  const wb = unprefix(await readText(blob, wbE)), root = wbE.name.replace(/[^/]*$/, '');
  const relE = zip.get((root + '_rels/' + wbE.name.slice(root.length) + '.rels').toLowerCase());
  const rel = {};
  if (relE) for (const m of unprefix(await readText(blob, relE)).matchAll(/<Relationship\b[^>]*>/g)) rel[attr(m[0], 'Id')] = attr(m[0], 'Target');
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const id = (/(?:\b|:)id="([^"]*)"/.exec(m[0].replace(/\bsheetId="[^"]*"/, '')) || [])[1];
    let t = rel[id] || `worksheets/sheet${sheets.length + 1}.xml`;
    t = t[0] === '/' ? t.slice(1) : root + t;
    const parts = [];
    for (const q of t.split('/')) { if (q === '..') parts.pop(); else if (q !== '.') parts.push(q); }
    const entry = zip.get(parts.join('/').toLowerCase());
    if (entry) sheets.push({ name: attr(m[0], 'name'), entry });
  }
  let shared = null;
  const loadShared = async () => {
    if (shared) return shared;
    shared = [];
    const e = zip.get((root + 'sharedStrings.xml').toLowerCase());
    if (!e) return shared;
    let buf = '';
    await streamText(blob, e, (t) => {
      buf += t;
      const k = buf.lastIndexOf('si>');
      if (k < 0) return;
      const part = unprefix(buf.slice(0, k + 3)); buf = buf.slice(k + 3);
      const re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
      for (let m; (m = re.exec(part));) shared.push(m[1] ? textOf(m[1]) : '');
    });
    return shared;
  };

  /** onRow(celle, indiceRiga) -> false per interrompere. onProgress(frazione). */
  async function readSheet(sheet, onRow, onProgress) {
    const ss = await loadShared();
    let buf = '', stop = false, rowNo = 0;
    const reRow = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    const reCell = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    const reV = /<v\b[^>]*>([\s\S]*?)<\/v>/;
    await streamText(blob, sheet.entry, async (t, done, tot) => {
      buf += t;
      const k = buf.lastIndexOf('row>');
      if (k < 0) return undefined;
      const part = buf.charCodeAt(buf.indexOf('<', 0)) ? unprefix(buf.slice(0, k + 4)) : '';
      buf = buf.slice(k + 4);
      reRow.lastIndex = 0;
      for (let m; (m = reRow.exec(part));) {
        const cells = []; let next = 0;
        rowNo++;
        const r = /\br="(\d+)"/.exec(m[1]);
        if (r) rowNo = +r[1];
        if (m[2]) {
          reCell.lastIndex = 0;
          for (let c; (c = reCell.exec(m[2]));) {
            const a = c[1], ref = /\br="([A-Za-z]+)/.exec(a), i = ref ? colIndex(ref[1]) : next;
            next = i + 1;
            if (!c[2]) continue;
            const ty = (/\bt="(\w+)"/.exec(a) || [])[1];
            let v;
            if (ty === 'inlineStr') v = textOf(c[2]);
            else {
              const q = reV.exec(c[2]);
              if (!q) continue;
              if (ty === 's') v = ss[+q[1]];
              else if (ty === 'str' || ty === 'e') v = xmlDecode(q[1]);
              else if (ty === 'b') v = q[1] === '1';
              else v = +q[1];
            }
            cells[i] = v;
          }
        }
        if (onRow(cells, rowNo) === false) { stop = true; break; }
      }
      if (onProgress && tot) await onProgress(Math.min(1, done / tot));
      return stop ? false : undefined;
    });
  }
  return { sheets, readSheet };
}

// ---------------------------------------------------------------- scrittura

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
  return t;
})();
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

async function deflate(b) {
  const s = new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Crea un archivio zip da [{name, data: Uint8Array|string}]. */
export async function makeZip(files, type = 'application/zip') {
  const enc = new TextEncoder(), parts = [], cd = [];
  let off = 0;
  for (const f of files) {
    const raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data, name = enc.encode(f.name);
    const z = await deflate(raw), use = z.length < raw.length, body = use ? z : raw, crc = crc32(raw);
    const head = (sig, extra) => {
      const h = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let p = 0;
      const u16 = (v) => { h.setUint16(p, v, true); p += 2; }, u32 = (v) => { h.setUint32(p, v, true); p += 4; };
      u32(sig); if (extra) u16(20); u16(20); u16(0x0800); u16(use ? 8 : 0); u16(0); u16(0x5a21); u32(crc); u32(body.length); u32(raw.length); u16(name.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(off); }
      return new Uint8Array(h.buffer);
    };
    cd.push(head(0x02014b50, true), name);
    parts.push(head(0x04034b50, false), name, body);
    off += 30 + name.length + body.length;
  }
  const cs = cd.reduce((s, b) => s + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cd, new Uint8Array(e.buffer)], { type });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
export function colName(i) { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; }

/**
 * Scrive una cartella .xlsx. sheets = [{ name, rows: [[...]], widths, header: numero righe di testata,
 * formats: { indiceColonna: 'int'|'dec1'|'dec2'|'dec3'|'pct' } }]. Una cella puo' essere { v, s } con stile
 * 'ok' | 'bad' | 'warn' | 'bold' | 'title'.
 */
export async function writeXlsx(sheets) {
  const NF = { int: 1, dec1: 164, dec2: 2, dec3: 165, pct: 9 };
  const styles = ['', 'head', 'ok', 'bad', 'warn', 'bold', 'title', ...Object.keys(NF)];
  const xf = (o) => `<xf numFmtId="${o.nf || 0}" fontId="${o.f || 0}" fillId="${o.fill || 0}" borderId="${o.b || 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${o.wrap ? ' wrapText="1" horizontal="center"' : ''}/></xf>`;
  const cellXfs = [xf({}), xf({ f: 1, fill: 2, b: 1, wrap: true }), xf({ fill: 3, nf: 2 }), xf({ fill: 4, nf: 2, f: 1 }), xf({ fill: 5, nf: 2 }), xf({ f: 1 }), xf({ f: 2 }), ...Object.values(NF).map((n) => xf({ nf: n }))];
  const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.000"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FFE8EDF2')}${fill('FFDDF3E0')}${fill('FFF9D7D7')}${fill('FFFDEFCB')}</fills><borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FF9AA5B1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cellXfs.length}">${cellXfs.join('')}</cellXfs></styleSheet>`;
  const used = new Set(), names = sheets.map((s, i) => {
    let n = (s.name || 'Foglio' + (i + 1)).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), k = 2;
    while (used.has(n.toLowerCase())) n = n.slice(0, 28) + ' ' + k++;
    used.add(n.toLowerCase());
    return n;
  });
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: stylesXml },
  ];
  sheets.forEach((sh, si) => {
    const nh = sh.header ?? 1, out = [];
    const ncol = sh.rows.reduce((m, r) => Math.max(m, r.length), 1);
    sh.rows.forEach((r, i) => {
      const cs = [];
      r.forEach((cell, j) => {
        let v = cell, st = null;
        if (cell && typeof cell === 'object') { v = cell.v; st = cell.s; }
        if (v == null || v === '') { if (st || i < nh) cs.push(`<c r="${colName(j)}${i + 1}" s="${styles.indexOf(st || 'head')}"/>`); return; }
        const id = i < nh && !st ? 1 : st ? styles.indexOf(st) : (typeof v === 'number' && sh.formats && sh.formats[j] ? styles.indexOf(sh.formats[j]) : 0);
        if (typeof v === 'number' && Number.isFinite(v)) cs.push(`<c r="${colName(j)}${i + 1}" s="${id}"><v>${v}</v></c>`);
        else cs.push(`<c r="${colName(j)}${i + 1}" s="${id}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
      });
      out.push(`<row r="${i + 1}">${cs.join('')}</row>`);
    });
    const w = Array.from({ length: ncol }, (_, j) => (sh.widths && sh.widths[j]) || 12);
    files.push({
      name: `xl/worksheets/sheet${si + 1}.xml`,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${si === 0 ? ' tabSelected="1"' : ''}>${nh ? `<pane ySplit="${nh}" topLeftCell="A${nh + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><cols>${w.map((v, j) => `<col min="${j + 1}" max="${j + 1}" width="${v}" customWidth="1"/>`).join('')}</cols><sheetData>${out.join('')}</sheetData>${sh.filter && sh.rows.length > nh ? `<autoFilter ref="A${nh}:${colName(ncol - 1)}${sh.rows.length}"/>` : ''}</worksheet>`,
    });
  });
  return makeZip(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
