// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Prepara la cartella del programma: la pagina, MConcrete.exe e gli esempi. Per l'eseguibile usa il compilatore
// C# gia' presente in Windows (.NET Framework 4). Uso: node launcher/exe.mjs [uscita.exe] [--prova]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAMPLES, newProject, serializeProject } from '../src/app/project.js';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), args = process.argv.slice(2), test = args.includes('--prova');
const out = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(root, '..', 'MConcrete.exe'));
const csc = ['Framework64', 'Framework'].map((f) => path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find((f) => fs.existsSync(f));
if (!csc) throw new Error('Compilatore C# non trovato: serve .NET Framework 4.');
execFileSync(process.execPath, [path.join(root, 'build.mjs'), ...(test ? ['--solo-dist'] : [])], { stdio: 'inherit' });
if (!fs.existsSync(path.join(here, 'icona.ico'))) execFileSync(process.execPath, [path.join(here, 'icona.mjs')], { stdio: 'inherit' });
// il segnaposto deve esserci una volta sola, altrimenti i file passati al programma non si aprirebbero
if (fs.readFileSync(path.join(root, 'dist', 'MConcrete.html'), 'utf8').split('/*PROGETTO*/null').length !== 2) throw new Error('Segnaposto del progetto mancante o ripetuto nella pagina.');
execFileSync(csc, ['/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/warn:4', '/utf8output', '/codepage:65001', ...(test ? ['/define:PROVA'] : []), `/out:${out}`, `/win32icon:${path.join(here, 'icona.ico')}`, `/win32manifest:${path.join(here, 'MConcrete.manifest')}`, `/resource:${path.join(root, 'dist', 'MConcrete.html')},pagina`, '/reference:System.dll', '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll', path.join(here, 'MConcrete.cs')], { stdio: 'inherit' });
console.log(`${path.basename(out)}: ${(fs.statSync(out).size / 1024).toFixed(0)} kB`);
if (!test) {
  const dir = path.join(root, '..', 'Esempi'); fs.mkdirSync(dir, { recursive: true });
  for (const e of EXAMPLES) fs.writeFileSync(path.join(dir, e.label.replace(/:/g, ',').replace(/×/g, 'x') + '.mconcrete'), serializeProject(newProject([e.make()])));
  console.log(`Esempi: ${EXAMPLES.length} progetti`);
}
