// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Materiali secondo NTC 2018 (D.M. 17/01/2018).
// Unita' interne: N, mm, MPa. Deformazioni adimensionali (0.0035 = 3,5 per mille).

/** Classi di calcestruzzo: Tab. 4.1.I piu' C28/35 e C32/40 (gia' in uso). */
export const CONCRETE_CLASSES = [
  ['C16/20', 16, 20], ['C20/25', 20, 25], ['C25/30', 25, 30], ['C28/35', 28, 35],
  ['C30/37', 30, 37], ['C32/40', 32, 40], ['C35/45', 35, 45], ['C40/50', 40, 50],
  ['C45/55', 45, 55], ['C50/60', 50, 60], ['C55/67', 55, 67], ['C60/75', 60, 75],
  ['C70/85', 70, 85], ['C80/95', 80, 95], ['C90/105', 90, 105],
];

/** Acciai per c.a.: fyk, ftk, euk = (Agt)k, k = (ft/fy)k. */
export const STEEL_GRADES = [
  { name: 'B450C', fyk: 450, ftk: 540, euk: 0.075, k: 1.15, group: 'NTC 2018' },
  { name: 'B450A', fyk: 450, ftk: 540, euk: 0.025, k: 1.05, group: 'NTC 2018' },
  { name: 'FeB22k', fyk: 215, ftk: 335, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'FeB32k', fyk: 315, ftk: 490, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'FeB38k', fyk: 375, ftk: 450, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'FeB44k', fyk: 430, ftk: 540, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'A38 1972', fyk: 375, ftk: 450, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'A41 1972', fyk: 400, ftk: 490, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Aq42 1957', fyk: 225, ftk: 450, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Aq50 1957', fyk: 265, ftk: 540, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Aq60 1957', fyk: 305, ftk: 640, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Dolce 1939', fyk: 225, ftk: 450, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Semi duro 1939', fyk: 265, ftk: 540, euk: 0.075, k: 1.15, group: 'Esistenti' },
  { name: 'Duro 1939', fyk: 305, ftk: 640, euk: 0.075, k: 1.15, group: 'Esistenti' },
];

/** Diametri commerciali [mm]. */
export const BAR_DIAMETERS = [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 26, 28, 30, 32];

export const barArea = (d) => (Math.PI * d * d) / 4;

/** Massa lineare [kg/m] per un'area in mm2 (7850 kg/m3). */
export const steelMass = (area) => area * 7850e-6;

export function concreteClass(name) {
  const c = CONCRETE_CLASSES.find((r) => r[0] === name);
  return c ? { name: c[0], fck: c[1], Rck: c[2] } : null;
}

/** Classe con fck piu' vicino (usata quando SAP2000 fornisce solo fc). */
export function nearestConcreteClass(fck) {
  let best = CONCRETE_CLASSES[0];
  for (const c of CONCRETE_CLASSES) {
    if (Math.abs(c[1] - fck) < Math.abs(best[1] - fck)) best = c;
  }
  return best[0];
}

/** Parametri di deformazione del calcestruzzo, par. 4.1.2.1.2.1. */
export function concreteStrains(fck) {
  if (fck <= 50) return { ec2: 0.002, ecu: 0.0035, n: 2 };
  return {
    ec2: (2.0 + 0.085 * Math.pow(fck - 50, 0.53)) / 1000,
    ecu: (2.6 + 35 * Math.pow((90 - fck) / 100, 4)) / 1000,
    n: 1.4 + 23.4 * Math.pow((90 - fck) / 100, 4),
  };
}

/**
 * Calcestruzzo di progetto.
 * mode 'new': fcd = acc * fck / gc            [4.1.3]
 * mode 'existing': fcd = fcm / (FC * gc), acc = 1  (par. 8.5.4 e C8.5.4)
 */
export function makeConcrete(opt = {}) {
  const o = { fck: 25, gammaC: 1.5, alphaCC: 0.85, mode: 'new', FC: 1.2, ...opt };
  const fck = o.fck;
  const fcm = o.mode === 'existing' && o.fcm ? o.fcm : fck + 8;
  const fctm = fck <= 50 ? 0.3 * Math.pow(fck, 2 / 3) : 2.12 * Math.log(1 + fcm / 10);
  const fcd = o.fcd != null ? o.fcd
    : o.mode === 'existing' ? fcm / (o.FC * o.gammaC)
      : (o.alphaCC * fck) / o.gammaC;
  const st = concreteStrains(fck);
  return {
    name: o.name || nearestConcreteClass(fck),
    mode: o.mode, FC: o.FC, fck, fcm, fctm,
    fctk: 0.7 * fctm,
    fctd: (0.7 * fctm) / o.gammaC,
    fcfm: 1.2 * fctm,
    Ecm: 22000 * Math.pow(fcm / 10, 0.3),
    fcd, gammaC: o.gammaC, alphaCC: o.mode === 'existing' ? 1 : o.alphaCC,
    ec2: o.ec2 ?? st.ec2, ecu: o.ecu ?? st.ecu, n: o.n ?? st.n,
  };
}

/** Viscosita' a tempo infinito, Tab. 11.2.VI (umidita' 75%) e 11.2.VII (55%): una riga per ogni t0, una colonna per ogni h0. */
const CREEP = {
  75: [[3.5, 3.2, 3.0, 2.8], [2.9, 2.7, 2.5, 2.3], [2.6, 2.4, 2.2, 2.1], [2.3, 2.1, 1.9, 1.8], [2.0, 1.8, 1.7, 1.6]],
  55: [[4.5, 4.0, 3.6, 3.3], [3.7, 3.3, 3.0, 2.8], [3.3, 3.0, 2.7, 2.5], [2.9, 2.6, 2.3, 2.2], [2.5, 2.3, 2.1, 1.9]],
};
const CREEP_H = [75, 150, 300, 600];
export const CREEP_T = [3, 7, 15, 30, 60];

/** Posto di x fra i valori crescenti v: [indice, frazione], fermo agli estremi. */
const place = (v, x) => { let i = 0; while (i < v.length - 2 && x > v[i + 1]) i++; return [i, Math.max(0, Math.min(1, (x - v[i]) / (v[i + 1] - v[i])))]; };
/** Interpolazione lineare in una tabella con righe per r e colonne per c. */
const table = (T, rows, cols, r, c) => { const [i, a] = place(rows, r), [j, b] = place(cols, c), row = (q) => q[j] + b * (q[j + 1] - q[j]); return row(T[i]) + a * (row(T[i + 1]) - row(T[i])); };

/** Coefficiente di viscosita' fi(inf, t0), interpolato linearmente in h0 = 2 Ac/u [mm] e in t0 [giorni]. */
export const creepCoefficient = (h0, t0 = 30, rh = 75) => table(CREEP[rh] || CREEP[75], CREEP_T, CREEP_H, t0, h0);

/**
 * Lo stesso coefficiente in funzione anche della resistenza media fcm [MPa], che le tabelle non considerano: e' la
 * valutazione piu' precisa ammessa dal par. 11.2.10.7 delle NTC. Tempo infinito, cemento a indurimento normale.
 * fi = hum str age; a1 e a2 correggono l'effetto dell'umidita' sopra 35 MPa e sotto valgono 1.
 */
export function creepByStrength(fcm, h0, t0 = 30, rh = 75) {
  const a = Math.min(1, 35 / fcm), a1 = a ** 0.7, a2 = a ** 0.2, hum = (1 + ((1 - rh / 100) / (0.1 * Math.cbrt(h0))) * a1) * a2, str = 16.8 / Math.sqrt(fcm), age = 1 / (0.1 + t0 ** 0.2);
  return { fcm, a1, a2, hum, str, age, phi: hum * str * age };
}

/** Ritiro per essiccamento, Tab. 11.2.Va, come accorciamento in per mille: una riga per ogni fck, una colonna per ogni umidita'. */
const SHRINK = [[0.62, 0.58, 0.49, 0.3, 0.17, 0], [0.48, 0.46, 0.38, 0.24, 0.13, 0], [0.38, 0.36, 0.3, 0.19, 0.1, 0], [0.3, 0.28, 0.24, 0.15, 0.07, 0]];
/** Ritiro a tempo infinito [11.2.6]: essiccamento kh ec0 [11.2.7] piu' autogeno 2,5 (fck - 10) 1e-6 [11.2.10]. Accorciamenti positivi. */
export function shrinkageStrain(fck, h0, rh = 75) {
  const kh = table([[1, 0.85, 0.75, 0.7], [1, 0.85, 0.75, 0.7]], [0, 1], [100, 200, 300, 500], 0, h0);
  const cd = (kh * table(SHRINK, [20, 40, 60, 80], [20, 40, 60, 80, 90, 100], fck, rh)) / 1e3, ca = Math.max(0, 2.5e-6 * (fck - 10));
  return { kh, cd, ca, total: cd + ca };
}

/**
 * Acciaio di progetto. law 'epp' = elastico-perfettamente plastico,
 * 'bil' = bilineare con incrudimento fino a k*fyd per e = euk (limite 0,9 euk).
 */
export function makeSteel(opt = {}) {
  const o = { fyk: 450, ftk: 540, euk: 0.075, k: 1.15, gammaS: 1.15, Es: 200000, law: 'epp', mode: 'new', FC: 1.2, ...opt };
  const fyk = o.fyk;
  const fyd = o.fyd != null ? o.fyd
    : o.mode === 'existing' ? (o.fym || fyk) / (o.FC * o.gammaS)
      : fyk / o.gammaS;
  const eyd = fyd / o.Es;
  const eud = o.eud ?? 0.9 * o.euk;
  // modulo di incrudimento: da (eyd, fyd) a (euk, k*fyd)
  const Eh = o.law === 'bil' ? ((o.k - 1) * fyd) / (o.euk - eyd) : 0;
  return {
    name: o.name || 'B450C', mode: o.mode, FC: o.FC, fyk, ftk: o.ftk, fyd, Es: o.Es, eyd,
    euk: o.euk, eud, k: o.k, gammaS: o.gammaS, law: o.law, Eh,
  };
}

/** Tensione nell'acciaio, dispari in eps. */
export function steelStress(eps, st) {
  const a = Math.abs(eps);
  const s = a <= st.eyd ? a * st.Es : st.fyd + st.Eh * (a - st.eyd);
  return eps < 0 ? -s : s;
}

/** Parabola-rettangolo: eps > 0 in compressione, 0 in trazione. */
export function concreteStress(eps, c) {
  if (eps <= 0) return 0;
  if (eps >= c.ec2) return c.fcd;
  return c.fcd * (1 - Math.pow(1 - eps / c.ec2, c.n));
}

/**
 * Calcestruzzo confinato, [4.1.8]-[4.1.12].
 * sigma2 = pressione laterale efficace. Restituisce i parametri di progetto.
 */
export function confinedConcrete(c, sigma2) {
  const r = sigma2 / c.fck;
  const fckc = c.fck * (r <= 0.05 ? 1 + 5 * r : 1.125 + 2.5 * r);
  const st = concreteStrains(c.fck);
  return {
    ...c,
    fckc,
    fcd: (c.alphaCC * fckc) / c.gammaC,
    ec2: st.ec2 * Math.pow(fckc / c.fck, 2),
    ecu: st.ecu + 0.2 * r,
    n: 2,
    confined: true,
  };
}
