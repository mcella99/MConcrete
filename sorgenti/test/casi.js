// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Sezioni di prova per il motore: anche con taglio, esercizio, cavi, pali e materiali esistenti, che nel programma sono
// chiusi con un lucchetto. Non sono gli esempi del programma: quelli sono in src/app/project.js.

import { makeSection } from '../src/app/model.js';

const beamLoads = [
  { name: 'SLU campata', type: 'SLU', Mx: 120, Vy: 60 }, { name: 'SLU appoggio', type: 'SLU', Mx: -145, Vy: 165 },
  { name: 'Rara', type: 'RARA', Mx: -98 }, { name: 'Freq.', type: 'FREQ', Mx: -84 }, { name: 'Q.p.', type: 'QP', Mx: -78 },
];

const MODELLI = [
  { id: 'trave', label: 'Trave rettangolare', hint: 'Flessione retta, 30×50 cm', shape: 'rect', make: () => makeSection({ name: 'Trave 30×50', loads: [{ name: 'SLU 1', type: 'SLU', Mx: 100, Vy: 80 }] }) },
  { id: 'spessore', label: 'Trave a spessore', hint: 'Flessione retta, 80×24 cm', shape: 'flat', make: () => makeSection({ name: 'Trave a spessore', shape: { type: 'rect', b: 800, h: 240 }, cover: 25, bars: { layers: [{ pos: 'top', n: 6, phi: 16 }, { pos: 'bottom', n: 6, phi: 16 }] }, stirrups: { phi: 8, s: 150, sc: 50, legsY: 4 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 70, Vy: 90 }] }) },
  { id: 'tee', label: 'Trave a T', hint: 'Flessione retta, ala 80×20 e anima 30×50 cm', shape: 'tee', make: () => makeSection({ name: 'Trave a T', shape: { type: 'tee', bf: 800, hf: 200, bw: 300, h: 500 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 120, Vy: 110 }] }) },
  { id: 'pilastro', label: 'Pilastro rettangolare', hint: 'Pressoflessione deviata, 40×40 cm', shape: 'perimeter', make: () => makeSection({ name: 'Pilastro 40×40', shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 200, sc: 100, tiesB: 1, tiesH: 1 }, member: { type: 'pilastro', lp: 3000, L0x: 3000, L0y: 3000 }, loads: [{ name: 'SLU 1', type: 'SLU', N: 900, Mx: 80, My: 40, Vy: 50 }] }) },
  { id: 'circolare', label: 'Pilastro circolare', hint: 'Pressoflessione retta, Ø50 cm', shape: 'circ', make: () => makeSection({ name: 'Pilastro Ø50', shape: { type: 'circ', D: 500, Di: 0 }, bars: { mode: 'ring', ring: { n: 8, phi: 20, dc: null } }, stirrups: { phi: 8, s: 200, sc: 100 }, member: { type: 'pilastro', lp: 3000, L0x: 3000, L0y: 3000 }, loads: [{ name: 'SLU 1', type: 'SLU', N: 1000, Mx: 110, Vy: 50 }] }) },
  { id: 'coordinate', label: 'Forma qualsiasi', hint: 'Pressoflessione deviata, per coordinate', shape: 'poly', make: () => makeSection({ name: 'Sezione a L', shape: { type: 'poly', contours: [[[0, 0], [300, 0], [300, 300], [700, 300], [700, 600], [0, 600]]] }, bars: { mode: 'contour' }, member: { type: 'generica' }, loads: [{ name: 'SLU 1', type: 'SLU', N: 800, Mx: 150, My: 80 }] }) },
];

const COMPLETI = [
  { id: 'edificio', label: 'Trave continua di edificio', hint: 'Campata e appoggio, stati limite ultimi e di esercizio', make: () => makeSection({ name: 'Trave continua 30×50', bars: { layers: [{ pos: 'top', n: 5, phi: 18 }, { pos: 'bottom', n: 4, phi: 18 }] }, loads: beamLoads }) },
  { id: 'sismico', label: 'Pilastro sismico in CD"B"', hint: 'Pressoflessione deviata, limiti di armatura, duttilità alla base', make: () => makeSection({
    name: 'Pilastro 40×60 CD"B"', shape: { type: 'rect', b: 400, h: 600 }, concrete: { cls: 'C28/35', fck: 28 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 4, phiC: 20, phiB: 18, phiH: 18 } }, stirrups: { phi: 8, s: 180, sc: 80, tiesB: 1, tiesH: 2 },
    member: { type: 'pilastro', cd: 'B', base: true, lp: 3000, L0x: 3000, L0y: 3000, q0: 3.9 },
    loads: [{ name: 'Sisma X', type: 'SLV', N: 1200, Mx: 300, My: 90, Vy: 170, Vx: 60 }, { name: 'Sisma Y', type: 'SLV', N: 650, Mx: -210, My: 140, Vy: 120, Vx: 110 }, { name: 'Gravitazionale', type: 'SLU', N: 1900, Mx: 60, My: 40, Vy: 30 }] }) },
  { id: 'torsione', lock: 'shear', label: 'Trave a T con torsione', hint: 'Taglio, torsione e barre di parete', make: () => makeSection({ name: 'Trave di bordo a T', shape: { type: 'tee', bf: 900, hf: 200, bw: 350, h: 650 }, bars: { layers: [{ pos: 'top', n: 4, phi: 20 }, { pos: 'side', n: 1, phi: 14 }, { pos: 'bottom', n: 5, phi: 20 }] }, stirrups: { phi: 10, s: 130 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 230, Vy: 180, T: 28 }, { name: 'SLU 2', type: 'SLU', Mx: -170, Vy: 220, T: 22 }, { name: 'Q.p.', type: 'QP', Mx: 140 }] }) },
  { id: 'esistente', lock: 'existing', label: 'Trave esistente anni ’60', hint: 'Acciaio Aq50, livello di conoscenza LC1: non passa a taglio', fails: true, make: () => makeSection({ name: 'Trave esistente 30×50', concrete: { existing: true, fcm: 18, FC: 1.35 }, steel: { name: 'Aq50 1957', fyk: 265, ftk: 540, existing: true, FC: 1.35 }, bars: { layers: [{ pos: 'top', n: 2, phi: 14 }, { pos: 'bottom', n: 5, phi: 18 }] }, stirrups: { phi: 6, s: 250 }, loads: [{ name: 'SLU 1', type: 'SLU', Mx: 72, Vy: 68 }] }) },
  { id: 'precompressa', label: 'Trave precompressa a doppio T', hint: 'Trefoli aderenti e armatura lenta', make: () => makeSection({
    name: 'Trave precompressa', shape: { type: 'dt', bs: 600, hs: 150, bw: 160, bi: 500, hi: 200, h: 1200 }, concrete: { cls: 'C45/55', fck: 45 }, bars: { layers: [{ pos: 'top', n: 4, phi: 12, zone: 'ala' }, { pos: 'bottom', n: 4, phi: 14, zone: 'ala' }] },
    tendons: [-150, -50, 50, 150].map((x) => ({ x, y: -540, A: 278, sp: 1050 })).concat([-50, 50].map((x) => ({ x, y: -490, A: 278, sp: 1050 }))), stirrups: { phi: 10, s: 150 }, member: { type: 'generica' },
    loads: [{ name: 'SLU', type: 'SLU', Mx: 2300, Vy: 420 }, { name: 'Rara', type: 'RARA', Mx: 1350 }, { name: 'Q.p.', type: 'QP', Mx: 1050 }] }) },
  { id: 'pali', label: 'Palificata', hint: 'Solo barre: sforzi nei pali di un plinto', make: () => makeSection({ name: 'Plinto su quattro pali', shape: { type: 'poly', contours: [] }, bars: { mode: 'free', free: [[-900, -900], [900, -900], [900, 900], [-900, 900]].map(([x, y]) => ({ x, y, phi: 600 })) }, stirrups: { phi: 0 }, member: { type: 'generica' }, opts: { onlyBars: true, ref: 'coord' }, loads: [{ name: 'Rara', type: 'RARA', N: 3200, Mx: 450, My: 220 }] }) },
];

export const CASES = [...MODELLI, ...COMPLETI];
