// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Regole e precisazioni introdotte con la 1.1.0, controllate con conti a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeSection } from '../src/app/model.js';
import { analyze, buildModel, serviceStages, serviceRatio } from '../src/app/analysis.js';
import { parseProject, serializeProject, newProject, sectionFromSlu } from '../src/app/project.js';
import { CASES } from './casi.js';
import { Section } from '../src/engine/section.js';
import { makeConcrete, makeSteel, barArea, creepCoefficient, creepByStrength } from '../src/engine/materials.js';
import { circle, polygonProps, edgeDistance } from '../src/engine/geometry.js';
import { anchorageLength, minimumCover } from '../src/engine/checks.js';

const near = (v, ref, pct, msg = '') => assert.ok(Math.abs(v - ref) <= (Math.abs(ref) * pct) / 100 + 1e-12, `${msg}: ${v} invece di ${ref} (tolleranza ${pct}%)`);
const item = (R, id) => R.all.filter((q) => q.id === id).sort((a, b) => b.ratio - a.ratio)[0];
const top2 = { pos: 'top', n: 2, phi: 16 }, bottom = (n, phi) => ({ pos: 'bottom', n, phi });

// ---------------------------------------------------------------- area netta e cerchi

test('area netta: predefinita nelle sezioni nuove, non nei progetti gia\' salvati ne\' nei file .slu', () => {
  assert.equal(makeSection({}).opts.net, true);
  const saved = JSON.parse(serializeProject(newProject([makeSection({})])));
  assert.equal(parseProject(JSON.stringify(saved)).sections[0].opts.net, true);
  delete saved.sections[0].opts.net;
  assert.equal(parseProject(JSON.stringify(saved)).sections[0].opts.net, false);
  const own = fs.readFileSync(new URL('./sezione.slu', import.meta.url), 'latin1');       // sezione nostra, scritta nel formato .slu
  assert.equal(sectionFromSlu(own, 'sezione.slu').section.opts.net, false);
});

test('area netta: compressione centrata e calcestruzzo nella risultante', () => {
  const R = analyze(makeSection({ shape: { type: 'rect', b: 400, h: 400 }, member: { type: 'pilastro' }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, loads: [{ N: 1500, Mx: 150 }] }));
  const As = 8 * barArea(18), { fcd } = R.mat.concrete, { fyd } = R.mat.steel;
  near(R.limits.Nmax, (160000 - As) * fcd + As * fyd, 0.001, 'NRd');
  // equilibrio: risultante del calcestruzzo (senza i fori) piu' barre = N
  const st = R.loads[0].flex.state, bars = R.bars.reduce((t, b, i) => t + st.barStress[i] * b.A, 0);
  near(st.Nc + bars, 1500e3, 0.001, 'N');
});

test('cerchio: area esatta e resistenza indipendente dal numero di lati', () => {
  near(polygonProps(circle(500)).A, Math.PI * 250 ** 2, 1e-6, 'area'); near(polygonProps(circle(800, 500)).A, Math.PI * (400 ** 2 - 250 ** 2), 1e-6, 'corona');
  const bars = Array.from({ length: 10 }, (_, i) => ({ x: 200 * Math.cos((i * Math.PI) / 5), y: 200 * Math.sin((i * Math.PI) / 5), A: barArea(20) }));
  const M = (n) => new Section({ contours: circle(500, 0, n), bars, concrete: makeConcrete({ fck: 25 }), steel: makeSteel({}) }).mrd(800e3);
  near(M(180), M(4000), 0.003, 'MRd');
  const R = analyze(makeSection({ shape: { type: 'circ', D: 500, Di: 0 }, bars: { mode: 'ring' }, member: { type: 'pilastro' }, loads: [{ N: 500 }] }));
  near(polygonProps(R.reb.core).A, (Math.PI * R.reb.D0 ** 2) / 4, 1e-6, 'nucleo confinato');
});

// ---------------------------------------------------------------- esercizio

test('viscosita\': tabelle 11.2.VI e 11.2.VII e interpolazione', () => {
  for (const [h0, t0, rh, v] of [[75, 3, 75, 3.5], [600, 60, 75, 1.6], [150, 7, 55, 3.3], [300, 30, 55, 2.3], [225, 30, 75, 2], [50, 1, 75, 3.5], [1000, 100, 55, 1.9]]) near(creepCoefficient(h0, t0, rh), v, 0.001, `h0 ${h0}, t0 ${t0}, ${rh}%`);
});

test('viscosita\' con la classe del calcestruzzo: conto a parte, continuita\' a 35 MPa, accordo con le tabelle a C25/30', () => {
  // valori calcolati fuori dal programma, con la formula scritta nei due casi separati
  for (const [fcm, h0, t0, rh, v] of [[33, 150, 30, 75, 2.0732], [53, 150, 30, 55, 1.67244], [35, 300, 7, 75, 2.47511], [98, 600, 60, 75, 0.6674], [20, 75, 3, 55, 5.7702], [41, 187.5, 30, 75, 1.70458], [58, 187.5, 30, 75, 1.25608]]) near(creepByStrength(fcm, h0, t0, rh).phi, v, 0.001, `fcm ${fcm}, h0 ${h0}, t0 ${t0}, ${rh}%`);
  near(creepByStrength(35.0001, 300, 7, 75).phi, creepByStrength(35, 300, 7, 75).phi, 0.001, 'continua'); assert.equal(creepByStrength(28, 200).a1, 1);
  for (const rh of [75, 55]) for (const t0 of [3, 7, 15, 30, 60]) for (const h0 of [75, 150, 300, 600]) near(creepByStrength(33, h0, t0, rh).phi, creepCoefficient(h0, t0, rh), 5, `tabella h0 ${h0}, t0 ${t0}, ${rh}%`);
});

test('esercizio a breve e a lungo termine: trave 30x50, calcolo a mano', () => {
  const s = makeSection({ opts: { nMode: 'durata' }, bars: { layers: [bottom(4, 16)] }, loads: [{ type: 'RARA', Mx: 100 }, { type: 'QP', Mx: 70 }] }), R = analyze(s);
  const Ecm = 22000 * (33 / 10) ** 0.3, d = 500 - 30 - 8 - 8, As = 4 * barArea(16), phi = 2.1 + ((187.5 - 150) / 150) * (1.9 - 2.1);      // h0 = 2 Ac/u = 187,5 mm
  const hand = (n, M) => { const x = ((n * As) / 300) * (Math.sqrt(1 + (600 * d) / (n * As)) - 1); return { sc: (2 * M) / (300 * x * (d - x / 3)), ss: M / (As * (d - x / 3)) }; };
  const [a, b] = serviceStages(s, buildModel(s)); near(a.n, 210000 / Ecm, 0.01, 'n breve'); near(b.n, (210000 / Ecm) * (1 + phi), 0.01, 'n lungo'); assert.deepEqual([a.kt, b.kt], [0.6, 0.4]);
  // nel calcestruzzo decide il breve termine, nell'acciaio il lungo
  near(item(R, 'sc-rara').value, hand(a.n, 100e6).sc, 0.01, 'calcestruzzo'); assert.equal(item(R, 'sc-rara').stage.id, 'breve');
  near(item(R, 'ss-rara').value, hand(b.n, 100e6).ss, 0.01, 'acciaio'); assert.equal(item(R, 'ss-rara').stage.id, 'lungo'); assert.equal(item(R, 'w').stage.id, 'lungo');
  s.opts.nMode = 'unico'; near(item(analyze(s), 'sc-rara').value, hand(15, 100e6).sc, 0.01, 'n = 15');
  s.opts.nMode = 'durata'; s.opts.phiC = 3; near(serviceStages(s, buildModel(s))[1].n, (210000 / Ecm) * 4, 0.01, 'viscosita\' assegnata');
});

test('fessure con due strati di barre: l\'altezza utile arriva al baricentro dell\'acciaio', () => {
  const s = makeSection({ bars: { layers: [top2, bottom(3, 16), bottom(3, 16)] }, loads: [{ type: 'QP', Mx: 70 }] }), R = analyze(s), w = R.loads[0].crack, x = R.loads[0].el.x;
  const y = [...new Set(R.bars.filter((b) => b.g === 'bottom').map((b) => b.y + 250))].sort((a, b) => a - b), g = (y[0] + y[1]) / 2;
  assert.equal(y.length, 2); near(w.hcef, Math.min(2.5 * g, (500 - x) / 3), 0.01, 'hc,ef'); near(w.As, 6 * barArea(16), 0.01, 'As nell\'area efficace');
  // un solo strato piu' le barre di parete lontane: queste non entrano
  const one = analyze(makeSection({ shape: { type: 'rect', b: 300, h: 900 }, bars: { layers: [top2, { pos: 'side', n: 2, phi: 12 }, bottom(4, 16)] }, loads: [{ type: 'QP', Mx: 200 }] })).loads[0].crack;
  near(one.As, 4 * barArea(16), 0.01, 'barre di parete escluse'); near(one.hcef, 2.5 * 46, 0.01, 'hc,ef con uno strato');
});

test('fessure delle sezioni rotonde: area efficace ad anello, calcolo a mano e rotazione delle barre', () => {
  const round = (over, t = 0, M = 100) => analyze(makeSection({ shape: { type: 'circ', D: 600, Di: 0 }, cover: 30, bars: { mode: 'ring', ring: { n: 8, phi: 20 } }, member: { type: 'generica' }, loads: [{ type: 'QP', Mx: M * Math.cos(t), My: M * Math.sin(t) }], ...over })).loads[0];
  const L = round({}), w = L.crack, A = barArea(20), hc = Math.min(2.5 * 48, (600 - L.el.x) / 3), Ac = (Math.PI * (300 ** 2 - (300 - hc) ** 2)) / 8, rho = A / Ac, c = makeConcrete({ fck: 25 });
  assert.equal(w.ring, true); near(w.hcef, hc, 0.1, 'altezza'); near(w.rho, rho, 0.1, 'rho'); near(w.cover, 38, 0.1, 'ricoprimento');
  const sig = Math.max(...L.el.barStress), esm = Math.max((sig - (0.4 * c.fctm * (1 + (210000 / c.Ecm) * rho)) / rho) / 210000, (0.6 * sig) / 210000);
  near(w.wk, esm * (3.4 * 38 + (0.8 * 0.5 * 0.425 * 20) / rho), 0.1, 'wk');
  // girare il momento di mezzo passo fra le barre non deve spostare il risultato
  const all = [0, 0.25, 0.5, 0.75, 1].map((k) => round({}, (k * Math.PI) / 8).crack.wk); assert.ok(Math.max(...all) / Math.min(...all) < 1.09, all.join(' '));
  // cava con parete sottile: l'anello si ferma alla parete; barre lontane fra loro: [C4.1.10]
  near(round({ shape: { type: 'circ', D: 1000, Di: 840 }, bars: { mode: 'ring', ring: { n: 20, phi: 16 } } }, 0, 400).crack.Aeff, (Math.PI * (500 ** 2 - 420 ** 2)) / 20, 0.05, 'parete');
  const far = round({ shape: { type: 'circ', D: 1000, Di: 0 } }, 0, 400), chord = 2 * (500 - 48) * Math.sin(Math.PI / 8); near(far.crack.spacing, chord, 0.02, 'distanza'); near(far.crack.srmax, 1.7 * 0.75 * (1000 - far.el.x), 0.02, 's r,max'); assert.equal(far.crack.wide, true);
  // un quadrato smussato ha i vertici su una circonferenza ma non e' rotondo
  const cut = [[-200, -300], [200, -300], [300, -200], [300, 200], [200, 300], [-200, 300], [-300, 200], [-300, -200]];
  assert.ok(!round({ shape: { type: 'poly', contours: [cut] } }).crack.ring); assert.ok(round({ shape: { type: 'regpoly', R: 320, Ri: 0, nv: 8 } }).crack.ring);
});

test('fessure: sezione tutta tesa controllata ai due lembi, ricoprimento vero, barre distanti', () => {
  let L = analyze(makeSection({ shape: { type: 'rect', b: 300, h: 300 }, member: { type: 'generica' }, bars: { layers: [{ pos: 'top', n: 2, phi: 12 }, bottom(3, 16)] }, loads: [{ type: 'QP', N: -150, Mx: 4 }] })).loads[0];
  // equilibrio attorno alle barre inferiori: quelle superiori, piu' piccole, sono le piu' tese
  near(L.crack.sigS, (150e3 * 104 - 4e6) / 210 / (2 * barArea(12)), 0.05, 'barre superiori'); assert.equal(L.crack.through, true); near(L.crack.phi, 12, 0.01, 'diametro');
  // quote delle barre date dal lembo superiore: c = 500 - 440 - fi/2, non il copriferro dei dati
  L = analyze(makeSection({ cover: 20, bars: { layers: [{ pos: 'y', y: 440, n: 4, phi: 20 }] }, loads: [{ type: 'QP', Mx: 70 }] })).loads[0]; near(L.crack.cover, 50, 0.01, 'ricoprimento');
  // striscia di fondazione con barre a quasi mezzo metro: fra l'una e l'altra vale Dsm = 0,75 (h - x) [C4.1.10]
  L = analyze(makeSection({ shape: { type: 'rect', b: 1000, h: 600 }, stirrups: { phi: 0 }, member: { type: 'generica' }, bars: { layers: [bottom(3, 24)] }, loads: [{ type: 'QP', Mx: 150 }] })).loads[0];
  assert.ok(L.crack.wide && L.crack.spacing > L.crack.reach); near(L.crack.srmax, 1.7 * 0.75 * (600 - L.el.x), 0.01, 's r,max');
});

test('sezioni precompresse: limiti per armature sensibili, Tab. 4.1.IV', () => {
  const make = (env, type, Mx) => { const s = CASES.find((t) => t.id === 'precompressa').make(); s.opts.env = env; s.loads = [{ ...s.loads[0], type, N: 0, Mx }]; return s; };
  const get = (env, type, Mx) => { const s = make(env, type, Mx), R = analyze(s); return [...R.loads[0].items.filter((q) => ['w', 'dec', 'for'].includes(q.id)).map((q) => [q.id, q.limit, q.ok])][0]; };
  assert.deepEqual(get('ordinarie', 'FREQ', 800), ['w', 0.3, true]); assert.deepEqual(get('ordinarie', 'QP', 800), ['w', 0.2, true]); assert.deepEqual(get('aggressive', 'FREQ', 800), ['w', 0.2, true]);
  assert.deepEqual(get('aggressive', 'QP', 800), ['dec', 0, true]); assert.deepEqual(get('aggressive', 'QP', 2000), ['dec', 0, false]);
  const f = get('molto aggressive', 'FREQ', 800); assert.equal(f[0], 'for'); near(f[1], (0.3 * 45 ** (2 / 3)) / 1.2, 0.01, 'fctm/1,2');
  // il limite nullo non deve bloccare il progetto automatico
  let s = make('aggressive', 'QP', 800); assert.ok(serviceRatio(s, buildModel(s)) < 1); s = make('aggressive', 'QP', 2000); assert.equal(serviceRatio(s, buildModel(s)), Infinity);
});

// ---------------------------------------------------------------- altezze utili

test('distanza dal contorno: solo i lati rivolti verso il lembo teso', () => {
  const c = [[[0, 0], [300, 0], [300, 500], [0, 500]], [[100, 100], [100, 400], [200, 400], [200, 100]]];
  near(edgeDistance(30, 50, c), 30, 1e-9, 'lato piu\' vicino'); near(edgeDistance(30, 50, c, [0, -1]), 50, 1e-9, 'lembo inferiore'); near(edgeDistance(150, 60, c), 40, 1e-9, 'foro');
});

test('x/d: con due strati d arriva al baricentro delle barre tese', () => {
  const R = analyze(makeSection({ bars: { layers: [top2, bottom(4, 20), bottom(2, 20)] }, loads: [{ Mx: 150 }] })), y = R.bars.filter((b) => b.g === 'bottom').map((b) => b.y + 250);
  near(R.loads[0].flex.state.d, 500 - y.reduce((a, b) => a + b, 0) / 6, 0.001, 'd');
});

test('curvatura nominale: con barre distribuite d = h/2 + is', () => {
  const s = makeSection({ shape: { type: 'rect', b: 400, h: 400 }, cover: 33, member: { type: 'pilastro', L0x: 8000 }, bars: { mode: 'perimeter', perimeter: { nb: 3, nh: 3, phiC: 18, phiB: 18, phiH: 18 } }, loads: [{ N: 800, Mx: 100 }] }), t = analyze(s).loads[0].flex.stab.x;
  const fcd = (0.85 * 25) / 1.5, As = 8 * barArea(18), n = 800e3 / (160000 * fcd), nu = 1 + (As * 450) / 1.15 / (160000 * fcd), Kr = Math.min(1, (nu - n) / (nu - 0.4));
  near(t.e2, ((Kr * (450 / 1.15 / 200000)) / (0.45 * (200 + 150 * Math.sqrt(6 / 8)))) * 6.4e6, 0.05, 'e2');
});

// ---------------------------------------------------------------- zona sismica

test('taglio in zona dissipativa: conta il passo peggiore e in CD"A" le bielle sono a 45 gradi', () => {
  const beam = (cd) => analyze(makeSection({ stirrups: { phi: 8, s: 200, sc: 100 }, member: { type: 'trave', cd, zone: true, lp: 5000, Vg: 60 }, loads: [{ type: 'SLV', Mx: -120, Vy: 80 }, { type: 'SLU', Mx: 60, Vy: 80 }] }));
  const d = 500 - 46, fyd = 450 / 1.15, V = (s, cot) => (0.9 * d * ((2 * barArea(8)) / s) * fyd * cot) / 1e3, A = beam('A'), B = beam('B');
  near(item(A, 'cap-y').limit, Math.min(V(100, 1), V(200, 2.5)), 0.05, 'CD A'); near(item(B, 'cap-y').limit, V(200, 2.5), 0.05, 'CD B');
  // la combinazione non sismica usa sempre l'inclinazione libera
  near(A.loads[1].items.find((q) => q.id === 'Vy').limit, V(200, 2.5), 0.05, 'SLU');
  // lunghezza della zona dissipativa: 1,5 h in CD"A", h in CD"B"
  assert.deepEqual([A.critical, B.critical], [750, 500]);
});

test('taglio da gerarchia della trave: carichi e sisma si sommano dove il momento e\' negativo', () => {
  const R = analyze(makeSection({ stirrups: { phi: 8, s: 150, sc: 100 }, bars: { layers: [{ pos: 'top', n: 4, phi: 16 }, bottom(3, 16)] }, member: { type: 'trave', cd: 'B', zone: true, lp: 5000, Vg: 100 }, loads: [{ type: 'SLV', Mx: -100 }] })), w = R.capacity.y;
  const Vs = (1.1 * (w.M + w.Mn)) / 5000; near(w.V, 100e3 + Vs, 0.001, 'VEd'); near(w.Vmin, 100e3 - Vs, 0.001, 'Vmin'); assert.equal(w.low, false);
});

test('pilastro sismico: materiali, barre trattenute e zona dissipativa', () => {
  const col = (o) => analyze(makeSection({ shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter' }, stirrups: { phi: 8, s: 150, sc: 80 }, member: { type: 'pilastro', cd: 'B', lp: 3000 }, loads: [{ type: 'SLV', N: 500, Mx: 80 }], ...o }));
  assert.equal(item(col({ concrete: { cls: 'C16/20', fck: 16 } }), 'cls-min').ok, false); assert.equal(item(col({}), 'cls-min').ok, true);
  assert.equal(item(col({}), 'steel-c').ok, true); assert.equal(item(col({ steel: { name: 'B450A', fyk: 450, ftk: 473, euk: 0.025, k: 1.05 } }), 'steel-c').ok, false);
  assert.equal(col({}).critical, Math.max(400, 3000 / 6, 450));
  // nel pilastro circolare la staffa tocca tutte le barre: 6 barre su 60 cm distano piu' di 20 cm
  const round = (n) => col({ shape: { type: 'circ', D: 600, Di: 0 }, bars: { mode: 'ring', ring: { n, phi: 20 } } });
  assert.equal(item(round(6), 'tied').ok, false); assert.equal(item(round(10), 'tied').ok, true);
});

test('ancoraggi: barre di trave nel nodo e pilastri tesi dal sisma', () => {
  const c = makeConcrete({ fck: 25 }), beam = analyze(makeSection({ member: { type: 'trave', cd: 'B' }, loads: [{ type: 'SLV', Mx: -80 }] })), a = beam.anchorage.find((q) => q.d === 16);
  near(a.nodeGood, 6 * 16 + anchorageLength(c, 16, 1.25 * 450, true), 0.01, 'nel nodo');
  const col = (N) => analyze(makeSection({ shape: { type: 'rect', b: 400, h: 400 }, bars: { mode: 'perimeter' }, member: { type: 'pilastro', cd: 'B' }, loads: [{ type: 'SLV', N, Mx: 50 }] })).anchorage[0].good;
  near(col(-100) / col(100), 1.5, 0.01, 'pilastro teso');
});

test('copriferro secondo la Circolare e avvisi su quello che non viene controllato', () => {
  assert.deepEqual([minimumCover(25, 'ordinarie'), minimumCover(35, 'ordinarie'), minimumCover(30, 'aggressive'), minimumCover(45, 'molto aggressive'), minimumCover(25, 'aggressive')], [25, 20, 35, 40, 40]);
  const Q = analyze(makeSection({ cover: 20, loads: [{ Mx: 50 }] })), q = item(Q, 'cover'); assert.equal(q.value, 20); assert.equal(q.ok, false); assert.ok(Q.unmet.includes(q)); assert.equal(Q.ok, true);
  const W = (o) => analyze(makeSection({ loads: [{ type: 'SLV', N: 100, Mx: 50 }], ...o })).warnings.join(' ');
  assert.match(W({ member: { type: 'trave', cd: 'B', lp: 5000 } }), /carichi verticali/); assert.match(W({ member: { type: 'trave', cd: 'B', lp: 0 } }), /luce libera/);
  assert.match(W({ shape: { type: 'ell', bf: 600, hf: 300, bw: 300, h: 600 }, bars: { mode: 'contour' }, member: { type: 'pilastro', cd: 'B', lp: 3000 } }), /confinamento/);
});
