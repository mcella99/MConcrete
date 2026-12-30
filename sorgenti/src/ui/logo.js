// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Il logo di MConcrete: un pilastro visto dall'alto, con staffa e barre in sommita' e la M nei fianchi.
// Solo disegno, su griglia 100x100: lo usano la finestra, l'icona, il manuale e la pagina GitHub.

export const LOGO = { back: '#ff6a13', left: '#140b05', right: '#3d2010', top: '#fff3ea', light: '#f3f4f4' };

const M = [[0, 0], [1, 0], [1, 0.46], [0.42, 0.46], [0.42, 1], [0, 1]]; // mezza M: trave in alto e gamba, sul fianco
const flank = (s) => M.map(([u, v]) => [+(50 + s * 36 * (1 - u)).toFixed(2), +(37.6 + 20.8 * u + 40 * v).toFixed(2)]);
export const FLANKS = [flank(-1), flank(1)];
export const HEAD = [[50, 13.6], [86, 34.4], [50, 55.2], [14, 34.4]];
export const TIE = [[50, 21.2], [72.8, 34.4], [50, 47.6], [27.2, 34.4]], TIE_W = 2.6;
export const BARS = [[50, 23], [69.6, 34.4], [50, 45.8], [30.4, 34.4]], BAR_R = [5, 2.9];

const poly = (P) => 'M' + P.map((p) => p.join(' ')).join('L') + 'Z';
/** Forme del simbolo senza riquadro, come [elemento, attributi]; `detail` false toglie staffa e barre. */
export const mark = (detail = true) => [
  ['path', { d: poly(FLANKS[0]), fill: LOGO.left }], ['path', { d: poly(FLANKS[1]), fill: LOGO.right }], ['path', { d: poly(HEAD), fill: LOGO.top }],
  ...(detail ? [['path', { class: 'f', d: poly(TIE), fill: 'none', stroke: LOGO.left, 'stroke-width': TIE_W, 'stroke-linejoin': 'round' }], ...BARS.map(([cx, cy]) => ['ellipse', { class: 'f', cx, cy, rx: BAR_R[0], ry: BAR_R[1], fill: LOGO.left }])] : []),
];

// Le lettere a tratto costante: larghezza e linee d'asse; maiuscole alte 74, minuscole 54, linea di base y = 0.
const S = 13, G = {
  C: [50, 'M41.6 -57.5A18.5 18.5 0 0 0 25 -67.5A18.5 18.5 0 0 0 6.5 -49V-25A18.5 18.5 0 0 0 25 -6.5A18.5 18.5 0 0 0 41.6 -16.5'],
  o: [44, 'M22 -47.5A15.5 15.5 0 0 1 37.5 -32V-22A15.5 15.5 0 0 1 6.5 -22V-32A15.5 15.5 0 0 1 22 -47.5Z'],
  n: [44, 'M6.5 0V-54M6.5 -47.5H22M6.5 -32A15.5 15.5 0 0 1 37.5 -32V0'],
  c: [42, 'M35.9 -38.8A15.5 15.5 0 0 0 6.5 -32V-22A15.5 15.5 0 0 0 35.9 -15.2'],
  r: [32, 'M6.5 0V-54M6.5 -47.5H23M6.5 -31A16.5 16.5 0 0 1 23 -47.5H31'],
  e: [44, 'M6.5 -27H37.5V-32A15.5 15.5 0 0 0 6.5 -32V-22A15.5 15.5 0 0 0 35.9 -15.2'],
  t: [34, 'M13.5 -69V-20A13.5 13.5 0 0 0 27 -6.5H33M1 -47.5H32'],
}, GAP = { C: 3.5, r: 3, t: 4 };
export const WORD_W = [...'Concrete'].reduce((x, c, i, a) => x + G[c][0] + (i < a.length - 1 ? GAP[c] ?? 7.5 : 0), 71);
/** La scritta «MConcrete»: colore della M e colore del resto. */
export function word(first, rest) {
  let x = 71; const L = [['path', { d: 'M0 0V-74H14L31 -43.5L48 -74H62V0H49V-50L36.5 -27.5H25.5L13 -50V0Z', fill: first }]];
  for (const c of 'Concrete') { L.push(['path', { d: G[c][1], transform: `translate(${+x.toFixed(1)} 0)`, fill: 'none', stroke: rest, 'stroke-width': S }]); x += G[c][0] + (GAP[c] ?? 7.5); }
  return L;
}
