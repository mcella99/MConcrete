// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Unisce i moduli in un solo file HTML, senza dipendenze: dist/MConcrete.html e copia nella cartella del programma.
// Ogni modulo diventa una funzione che restituisce le proprie esportazioni, quindi i nomi non si scontrano.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPYRIGHT } from './src/app/notice.js';

const root = path.dirname(fileURLToPath(import.meta.url)), src = path.join(root, 'src'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
/** Richiamo a licenza e avvertenza in testa a ogni sorgente: nella pagina sta una volta sola, in cima. */
const HEAD = /^(\/\/ (MConcrete\. Copyright|Vale l'avvertenza) .*\r?\n){2}/;
const order = [], state = new Map(), mods = new Map(), given = new Map();

function visit(file, from) {
  const id = path.relative(src, file).replace(/\\/g, '/');
  if (state.get(id) === 'done') return id;
  if (state.get(id) === 'open') throw new Error(`Dipendenza circolare: ${from} -> ${id}`);
  state.set(id, 'open');
  let code = fs.readFileSync(file, 'utf8').replace(HEAD, ''); const exp = new Map();
  const names = (t) => t.split(',').map((q) => q.trim()).filter(Boolean).map((q) => q.split(/\s+as\s+/).map((v) => v.trim()));
  code = code.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?[ \t]*$/gm, (_, list, p) => { const dep = visit(path.resolve(path.dirname(file), p), id); for (const [a] of names(list)) if (!given.get(dep).has(a)) throw new Error(`${id} importa «${a}», che ${dep} non esporta: un nome per ogni riga «export const»`); return `const { ${names(list).map(([a, b]) => (b ? `${a}: ${b}` : a)).join(', ')} } = M['${dep}'];`; });
  if (/^import\s/m.test(code)) throw new Error(`Import non gestito in ${id}: ${/^import\s.*$/m.exec(code)[0]}`);
  code = code.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, list) => { for (const [a, b] of names(list)) exp.set(b || a, a); return ''; });
  code = code.replace(/^export\s+(async\s+function|function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm, (_, k, n) => { exp.set(n, n); if (k === 'let') throw new Error(`export let non gestito in ${id}: ${n}`); return `${k} ${n}`; });
  if (/^export\s/m.test(code)) throw new Error(`Export non gestito in ${id}: ${/^export\s.*$/m.exec(code)[0]}`);
  // le importazioni in fondo al file vanno in testa: i const non sono sollevati
  const heads = []; code = code.replace(/^const \{[^}]*\} = M\['[^']+'\];$/gm, (l) => { heads.push(l); return ''; });
  mods.set(id, `// ---- ${id}\nM['${id}'] = (() => {\n${heads.join('\n')}\n${code.trim()}\nreturn { ${[...exp].map(([a, b]) => (a === b ? a : `${a}: ${b}`)).join(', ')} };\n})();\n`);
  given.set(id, exp); order.push(id); state.set(id, 'done');
  return id;
}
visit(path.join(src, 'ui', 'app.js'), '');
const js = `'use strict';\nconst M = {};\n${order.map((id) => mods.get(id)).join('\n')}\nM['ui/app.js'].boot();\n`;
const css = fs.readFileSync(path.join(src, 'ui', 'style.css'), 'utf8');
const icon = fs.existsSync(path.join(root, 'launcher', 'icona.svg')) ? 'data:image/svg+xml,' + encodeURIComponent(fs.readFileSync(path.join(root, 'launcher', 'icona.svg'), 'utf8').replace(/\s+/g, ' ')) : '';
const html = `<!DOCTYPE html>
<!-- MConcrete ${pkg.version}. ${COPYRIGHT}. Software libero: licenza GNU GPL 3.0 o successiva, senza alcuna garanzia. Solo per confronto e predimensionamento.
     L'avvertenza del programma (pulsante «?») è un termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0 e va conservata. -->
<html lang="it" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src https://api.github.com; form-action 'none'">
<meta name="generator" content="MConcrete ${pkg.version}">
<meta name="copyright" content="${COPYRIGHT}">
<title>MConcrete</title>
${icon ? `<link rel="icon" href="${icon}">\n` : ''}<style>
${css}</style>
</head>
<body>
<div id="app"></div>
<noscript>MConcrete ha bisogno di JavaScript.</noscript>
<script>window.MCONCRETE_FILE = /*PROGETTO*/null;</script>
<script>
${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
// un errore di sintassi renderebbe bianca la finestra: meglio fermarsi qui
try { new Function(js); } catch (e) { console.error('Pagina non costruita, errore di sintassi: ' + e.message); process.exit(1); }
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'MConcrete.html'), html);
if (!process.argv.includes('--solo-dist')) fs.writeFileSync(path.join(root, '..', 'MConcrete.html'), html);
console.log(`MConcrete.html: ${(html.length / 1024).toFixed(0)} kB, ${order.length} moduli`);
