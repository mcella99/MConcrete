// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Documento «Calcoli svolti»: scrive calcoli.html con i passaggi e i numeri di conti.mjs, da stampare in PDF con Edge.
// node manuale/calcoli.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { M, r, B1, B2, bar, T, P, Tneg, state as st, ultimate, breakAt, atCurvature, skew as sk, solve, service, cracked, creepByClass } from './conti.mjs';
import { F, section, state, moment, domain, skew, crackFig } from './figure.mjs';
import { compare, support, beamRuns, columnRuns } from './confronto.mjs';
import { elementScene, VIEW } from '../src/ui/beam.js';
import { chartDefl } from '../src/ui/deflview.js';
import { LIGHT } from '../src/ui/palette.js';
import { COPYRIGHT, NOTICE } from '../src/app/notice.js';

const here = path.dirname(fileURLToPath(import.meta.url)), V = JSON.parse(fs.readFileSync(path.join(here, '../package.json'), 'utf8')).version;
const kN = (v, d = 1) => F(v / 1e3, d), km = (v, d = 2) => F(v / 1e6, d), pm = (v, d = 3) => F(v * 1e3, d), cu = (v, d = 3) => F(v * 1e6, d), a18 = bar(18);
const f = (...l) => `<div class="f">${l.map((q) => `<p>${q}</p>`).join('')}</div>`, ok = (a, b) => `<b class="${a <= b ? 'ok' : 'ko'}">${a <= b ? 'verificato' : 'non rispettato'}</b>`;
const table = (head, rows, cls = '') => `<table class="num ${cls}"><thead><tr>${head.map((q) => `<th>${q}</th>`).join('')}</tr></thead>${rows.map((q) => `<tr${q.sum ? ' class="sum"' : ''}>${(q.sum || q).map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</table>`;
const ref = (t) => `<span class="ref">${t}</span>`;

const h = solve(), n = support(), cmp = compare(h), u = h.t.u, y = h.t.duct.y, wT = h.wT, lt = h.lt, k25 = creepByClass(25, lt.h0), k45 = creepByClass(45, lt.h0);
/** Tabella delle forze di uno stato della sezione, con risultante e momento. */
const forces = (S, q) => table(['Elemento', 'y [mm]', 'ε [‰]', 'σ<sub>s</sub> [MPa]', 'σ<sub>c</sub> tolta [MPa]', 'forza F [kN]', 'braccio z [mm]', 'F·z [kNm]'], [
  ['Calcestruzzo', F(q.yc, 1), '', '', '', kN(q.C), F(S.h / 2 - q.yc, 1), km(q.C * (S.h / 2 - q.yc))], ...q.rows.map((b) => [b.t, F(b.y, 0), pm(b.e), F(b.s, 1), F(b.c, 2), kN(b.F), F(b.z, 0), km(b.F * b.z)]), { sum: ['Somma', '', '', '', '', `N = ${kN(q.N)}`, '', `M = ${km(q.M)}`] }]);
/** Tentativi per trovare l'asse neutro. */
const trials = (S, N, list, eTop = M.ecu) => table(['x di prova [mm]', 'C [kN]', 'forza delle barre [kN]', 'N interno [kN]', 'N cercato [kN]', 'che cosa fare'], list.map((x) => { const q = st(S, eTop, x), v = q.N - N; return [F(x, 2), kN(q.C), kN(q.N - q.C), kN(q.N), kN(N), Math.abs(v) < 60 ? '<b>equilibrio trovato</b>' : v < 0 ? 'troppo poco: aumentare x' : 'troppo: diminuire x']; }));

// ---------------------------------------------------------------- testo
const head = `<img class="logo" src="../launcher/logo-chiaro.svg" alt="MConcrete"><h1>Calcoli svolti</h1>
<p>MConcrete ${V}. ${COPYRIGHT}. Licenza GNU GPL 3.0 o successiva.</p>
<p class="lead">Tutti i conti che MConcrete fa su una sezione rettangolare, passaggio per passaggio: stato limite ultimo, stato limite di esercizio con la freccia della trave e taglio con le staffe a tratti, secondo NTC 2018 e Circolare 7/2019.</p>
<div class="box"><b>A che cosa serve.</b> Chi usa un programma deve poter sapere che cosa calcola. Qui ogni formula è scritta, poi ripetuta con i numeri, con il paragrafo di norma da cui viene. I conti si possono rifare con una calcolatrice. L'ultima parte mette i risultati a mano accanto a quelli del programma.</div>
<div class="box"><b>Solo per confronto e predimensionamento.</b> MConcrete non sostituisce il calcolo strutturale né le verifiche del progettista. Il testo completo è nella parte 11.</div>
<h2>Che cosa trovi</h2>
<table class="idx"><tr><td>1</td><td>Dati, ipotesi e materiali</td><td>5</td><td>Pilastro, SLU: pressoflessione deviata</td></tr><tr><td>2</td><td>Trave, SLU: flessione retta e duttilità</td><td>6</td><td>Pilastro: limiti normativi</td></tr><tr><td>3</td><td>Trave: limiti normativi</td><td>7</td><td>Trave, SLE: tensioni, fessure, curvatura</td></tr><tr><td>4</td><td>Pilastro, SLU: pressoflessione retta e dominio N–M</td><td>8</td><td>Pilastro, SLE: tensioni, fessure, curvatura</td></tr><tr><td></td><td></td><td>9</td><td>Trave, SLE: la freccia</td></tr><tr><td></td><td></td><td>10</td><td>Elementi: taglio e staffe a tratti</td></tr><tr><td></td><td></td><td>11</td><td>Scelte di calcolo, limiti e avvertenza</td></tr><tr><td></td><td></td><td>12</td><td>Conti a mano e programma a confronto</td></tr></table>`;

const s1 = `<h2>1. Dati, ipotesi e materiali</h2>
<p>Le sezioni sono quelle degli «Esempi» del programma: si aprono con <b>Esempi</b>, in alto. Barre φ18, area di ognuna π·18²/4 = ${F(a18, 2)} mm². Copriferro netto 35 mm, staffe φ8: il centro delle barre dista dal lembo d′ = 35 + 8 + 18/2 = <b>52 mm</b>.</p>
<div class="two"><div><h3>Trave 30×50 cm</h3>${section(T, 47)}<p>Sopra 5φ18, A′_{s} = ${F(T.A2, 1)} mm². Sotto 4φ18, A_{s} = ${F(T.As, 1)} mm². d = 500 − 52 = 448 mm. Staffe φ8/15 a due bracci.</p></div><div><h3>Pilastro 40×40 cm</h3>${section(P, 50)}<p>8φ18, tre per lato, A_{s} = ${F(P.As, 1)} mm². d = 400 − 52 = 348 mm. Staffe φ8/20.</p></div></div>
<table class="num"><thead><tr><th>Sollecitazioni</th><th>SLU</th><th>Rara</th><th>Frequente</th><th>Quasi permanente</th></tr></thead><tr><td>Trave, campata</td><td>M = 120 kNm</td><td>86</td><td>70</td><td>63</td></tr><tr><td>Trave, appoggio</td><td>M = −145 kNm</td><td>−104</td><td>−84</td><td>−76</td></tr><tr><td>Pilastro, N e M<sub>x</sub></td><td>N = 300, 900, 1800 kN con M = 130 kNm</td><td>640 e 92</td><td>570 e 74</td><td>540 e 66</td></tr><tr><td>Pilastro, deviata</td><td>N = 900 kN, M<sub>x</sub> = 100, M<sub>y</sub> = 60 kNm</td><td>–</td><td>–</td><td>–</td></tr></table>
<p><b>Segni.</b> N è positivo di compressione, i momenti sono riferiti al centro della sezione, le deformazioni sono positive se accorciano. Il momento positivo comprime il lembo superiore. Le quote y partono dal lembo compresso.</p>
<h3>Calcestruzzo C25/30</h3>
${f(`f_{cd} = α_{cc}·f_{ck}/γ_{c} = 0,85·25/1,5 = <b>${F(M.fcd, 3)} MPa</b> ${ref('NTC 4.1.2.1.1.1')}`, `f_{cm} = f_{ck} + 8 = 33 MPa,   f_{ctm} = 0,30·f_{ck}^{2/3} = 0,30·25^{2/3} = <b>${F(M.fctm, 3)} MPa</b> ${ref('NTC 11.2.10.1 e 11.2.10.2')}`, `E_{cm} = 22000·(f_{cm}/10)^{0,3} = 22000·3,3^{0,3} = <b>${F(M.Ecm, 0)} MPa</b> ${ref('NTC 11.2.10.3')}`)}
<p>Il legame per lo SLU è la parabola-rettangolo ${ref('NTC 4.1.2.1.2.1')}: la tensione cresce con una parabola fino a ε_{c2} = 2‰, poi resta f_{cd} fino alla rottura ε_{cu} = 3,5‰. La trazione è trascurata.</p>
${f(`per ε ≤ 2‰:  σ_{c} = f_{cd}·[1 − (1 − ε/2‰)²];   per 2‰ &lt; ε ≤ 3,5‰:  σ_{c} = f_{cd}`)}
<h3>Acciaio B450C</h3>
${f(`f_{yd} = f_{yk}/γ_{s} = 450/1,15 = <b>${F(M.fyd, 2)} MPa</b> ${ref('NTC 4.1.2.1.1.3')}`, `ε_{yd} = f_{yd}/E_{s} = ${F(M.fyd, 2)}/200000 = <b>${pm(M.eyd)}‰</b>`, `ε_{ud} = 0,9·ε_{uk} = 0,9·7,5% = <b>67,5‰</b>,   σ_{s} = E_{s}·ε, al massimo f_{yd} ${ref('NTC 4.1.2.1.2.2')}`)}
<div class="box"><b>Le ipotesi del calcolo allo SLU.</b> <ul><li>Le sezioni restano piane e le barre si deformano come il calcestruzzo che hanno intorno ${ref('NTC 4.1.2.3.4.1')}.</li><li>La sezione si rompe quando il calcestruzzo arriva a 3,5‰ oppure l'acciaio a 67,5‰: vale il primo che si raggiunge.</li><li>Dove una barra sta nel calcestruzzo compresso, la sua area è tolta dal calcestruzzo: la forza della barra è A·(σ_{s} − σ_{c}). È una scelta del programma, più precisa e un po' prudente; si può togliere in «Criteri di calcolo».</li><li>N resta costante mentre il momento cresce fino a M_{Rd}.</li></ul></div>`;

const xb = [60, 70, u.x], qn = h.t.neg, duct = h.t.duct, xd = u.x / T.d;
const s2 = `<h2>2. Trave, SLU: flessione retta</h2>
<p>Campata: N = 0, M_{Ed} = 120 kNm. Si cerca l'asse neutro x per cui le forze interne si annullano, poi si calcola il loro momento ${ref('NTC 4.1.2.3.4.2')}.</p>
<h3>Passo 1. Quanto spinge il calcestruzzo</h3>
<p>Con 3,5‰ al lembo superiore, il tratto curvo del diagramma è lungo 2/3,5 = ${F(r, 4)} di x. L'area del diagramma e la posizione della sua risultante sono:</p>
${f(`β_{1} = 1 − ${F(r, 4)}/3 = <b>${F(B1, 4)}</b>,   β_{2} = 1 − (1/2 − ${F(r, 4)}²/12)/${F(B1, 4)} = <b>${F(B2, 4)}</b>`, `C = β_{1}·b·x·f_{cd} = ${F(B1, 4)}·300·x·${F(M.fcd, 3)} = ${F(B1 * 300 * M.fcd, 1)}·x   [N, con x in mm],   applicata a β_{2}·x dal lembo`)}
<h3>Passo 2. Quanto tirano o spingono le barre</h3>
${f(`ε(y) = 3,5‰·(x − y)/x,   σ_{s} = E_{s}·ε con limite ±${F(M.fyd, 2)} MPa,   F = A·(σ_{s} − σ_{c})`)}
<h3>Passo 3. Si cerca x per tentativi</h3>
${trials(T, 0, xb)}
<p>Il programma fa la stessa ricerca da solo, restringendo ogni volta l'intervallo finché l'equilibrio è esatto.</p>
<h3>Passo 4. Forze e momento resistente con x = ${F(u.x, 2)} mm</h3>
<div class="mid">${state(T, u, 148)}</div>
${f(`barre superiori:  ε = 3,5·(${F(u.x, 2)} − 52)/${F(u.x, 2)} = ${pm(u.rows[0].e)}‰,   σ_{s} = 200000·${pm(u.rows[0].e)}‰ = ${F(u.rows[0].s, 1)} MPa`, `  calcestruzzo tolto:  σ_{c} = ${F(M.fcd, 3)}·[1 − (1 − ${pm(u.rows[0].e)}/2)²] = ${F(u.rows[0].c, 2)} MPa`, `barre inferiori:  ε = 3,5·(${F(u.x, 2)} − 448)/${F(u.x, 2)} = ${pm(u.rows[1].e)}‰, oltre ε_{yd}: acciaio snervato, σ_{s} = −${F(M.fyd, 1)} MPa`)}
${forces(T, u)}
${f(`M_{Rd} = <b>${km(u.M)} kNm</b>,   M_{Ed}/M_{Rd} = 120/${km(u.M)} = <b>${F(120e6 / u.M, 3)}</b> ≤ 1   ${ok(120e6, u.M)}`)}
<p>Rottura: il calcestruzzo arriva a 3,5‰ quando l'acciaio è a ${pm(u.es, 1)}‰, lontano dal limite di 67,5‰. x/d = ${F(u.x, 1)}/448 = ${F(xd, 3)}.</p>
<p><b>Ridistribuzione dei momenti</b> ${ref('NTC 4.1.1.1, [4.1.1]')}: δ ≥ 0,44 + 1,25·(0,6 + 0,0014/0,0035)·x/d = 0,44 + 1,25·${F(xd, 3)} = ${F(0.44 + 1.25 * xd, 3)}, con minimo 0,70. Qui vale δ ≥ ${F(Math.max(0.7, 0.44 + 1.25 * xd), 2)}. Il programma lo indica soltanto, senza ridurre i momenti.</p>
<h3>Appoggio: M_{Ed} = −145 kNm</h3>
<p>Il momento negativo comprime il lembo inferiore. I passaggi sono gli stessi con la sezione capovolta: 5φ18 tese e 4φ18 compresse. L'equilibrio si trova con x = ${F(qn.x, 2)} mm dal lembo inferiore.</p>
${forces(Tneg, qn)}
${f(`M_{Rd} = <b>−${km(qn.M)} kNm</b>,   M_{Ed}/M_{Rd} = 145/${km(qn.M)} = <b>${F(145e6 / qn.M, 3)}</b> ≤ 1   ${ok(145e6, qn.M)}`)}
<h3>Momento–curvatura e duttilità ${ref('NTC 4.1.2.3.4.2')}</h3>
<p>La curvatura è la pendenza del diagramma delle deformazioni: φ = ε_{c}/x. Servono due punti: quando la sezione comincia a plasticizzarsi e quando si rompe.</p>
<p><b>Prima plasticizzazione.</b> È la minore fra la curvatura con l'acciaio a ε_{yd} = ${pm(M.eyd)}‰ e quella con il calcestruzzo a 2‰. Nella trave arriva prima l'acciaio. Imponendo ε_{yd} nelle barre tese, il lembo compresso è a ε_{c} = ε_{yd}·x/(d − x) e l'equilibrio si trova con x = ${F(y.x, 2)} mm. Qui ε_{c} non arriva a 2‰, quindi il diagramma del calcestruzzo è solo parabola:</p>
${f(`ε_{c} = ${pm(M.eyd)}·${F(y.x, 2)}/(448 − ${F(y.x, 2)}) = ${pm(y.eTop)}‰,   φ′_{yd} = ${pm(M.eyd)}‰/(448 − ${F(y.x, 2)}) = <b>${cu(y.phi)}·10⁻³ 1/m</b>`, `con α = ε_{c}/2‰ = ${F(y.eTop / M.ec2, 4)}:  C = b·x·f_{cd}·(α − α²/3) = 300·${F(y.x, 2)}·${F(M.fcd, 3)}·${F(y.eTop / M.ec2 - (y.eTop / M.ec2) ** 2 / 3, 4)} = ${kN(y.C)} kN`, `distanza di C dal lembo = x·(4 − α)/(12 − 4·α) = ${F((y.x * (4 - y.eTop / M.ec2)) / (12 - (4 * y.eTop) / M.ec2), 1)} mm`)}
${forces(T, y)}
<div class="side"><div>${moment(duct, Array.from({ length: 90 }, (_, i) => { const p = ((i + 1) / 90) * u.phi, q = atCurvature(T, 0, p); return [p, q.M]; }).reduce((a, q) => (a.push(q), a), [[0, 0]]), [0, 60, 10], [0, 200, 50], 92)}</div><div>
${f(`M′_{yd} = ${km(y.M)} kNm`, `φ_{u} = 3,5‰/${F(u.x, 2)} = <b>${cu(u.phi, 2)}·10⁻³ 1/m</b>`, `φ_{yd} = φ′_{yd}·M_{Rd}/M′_{yd}`, `  = ${cu(y.phi)}·${km(u.M)}/${km(y.M)} = ${cu(duct.kyd)}·10⁻³ 1/m`, `μ_{φ} = φ_{u}/φ_{yd} = ${cu(u.phi, 2)}/${cu(duct.kyd)} = <b>${F(duct.mu, 2)}</b>`)}
<p>La linea nera è la curva vera, calcolata punto per punto con lo stesso equilibrio; quella tratteggiata è la bilineare che la norma usa per definire la duttilità. Le staffe non sono considerate: il confinamento è in via di sviluppo.</p></div></div>`;

const kmin = Math.max((0.26 * M.fctm) / M.fyk, 0.0013), ast = (2 * bar(8)) / 150 * 1000;
const s3 = `<h2>3. Trave: limiti normativi</h2>
<p>Questi controlli sono separati dalla resistenza: se uno non è rispettato il programma lo segnala, ma M_{Rd} non cambia. Sono le regole per le zone non sismiche.</p>
${table(['Regola', 'Riferimento', 'Conto', 'Valore', 'Limite', 'Esito'], [
  ['Interferro', 'NTC 4.1.6.1.3; UNI EN 1992-1-1, 8.2', `(300 − 2·52 − 4·18)/4 = 31; limite max(18; 20; 20 + 5)`, '31 mm', '≥ 25 mm', ok(25, 31)],
  ['Copriferro, durabilità', 'Circolare C4.1.6.1.3, Tab. C4.1.IV', '25 mm per C25/30 in ambiente ordinario, più 10 di tolleranza', '35 mm', '≥ 35 mm', ok(35, 35)],
  ['Copriferro delle barre, aderenza', 'NTC 4.1.6.1.3; UNI EN 1992-1-1, 4.4.1.2', '35 + 8 = 43; limite φ + 10', '43 mm', '≥ 28 mm', ok(28, 43)],
  ['Armatura tesa minima, sotto', 'NTC 4.1.6.1.1, [4.1.45]', `max(0,26·${F(M.fctm, 3)}/450; 0,0013)·300·448 = ${F(kmin, 6)}·134400`, `${F(T.As, 0)} mm²`, `≥ ${F(kmin * 134400, 0)} mm²`, ok(kmin * 134400, T.As)],
  ['Armatura tesa minima, sopra', 'come sopra', 'stesso conto per il momento negativo', `${F(T.A2, 0)} mm²`, `≥ ${F(kmin * 134400, 0)} mm²`, ok(kmin * 134400, T.A2)],
  ['Armatura massima', 'NTC 4.1.6.1.1', '0,04·300·500, per ogni lembo', `${F(T.A2, 0)} mm²`, '≤ 6000 mm²', ok(T.A2, 6000)],
  ['Staffe minime', 'NTC 4.1.6.1.1', '2·50,27/0,150 m; limite 1,5·300', `${F(ast, 0)} mm²/m`, '≥ 450 mm²/m', ok(450, ast)],
  ['Passo delle staffe', 'NTC 4.1.6.1.1', 'min(0,8·448; 1000/3)', '150 mm', '≤ 333 mm', ok(150, 333)],
  ['Passo con barre compresse', 'NTC 4.1.6.1.1', '15·18', '150 mm', '≤ 270 mm', ok(150, 270)]], 'lim')}`;

const mi = h.min, p9 = h.p[900], p3 = h.p[300], p18 = h.p[1800], p0 = ultimate(P, 0), pd = h.pd, xbal = (P.d * M.ecu) / (M.ecu + M.eyd), bal = breakAt(P, xbal), full = breakAt(P, 1e9), Nt = -P.As * M.fyd, xpm = 278, best = Array.from({ length: 2000 }, (_, i) => breakAt(P, 150 + i * 0.05)).reduce((a, q) => (q.M > a.M ? q : a));
const curve = [[Nt, 0], ...Array.from({ length: 60 }, (_, i) => breakAt(P, 1 + i * 2)), ...Array.from({ length: 56 }, (_, i) => breakAt(P, 122 + i * 5)), ...Array.from({ length: 40 }, (_, i) => breakAt(P, 402 * 1.12 ** i)), full].map((q) => (Array.isArray(q) ? q : [q.N, Math.max(0, q.M)]));
const s4 = `<h2>4. Pilastro, SLU: pressoflessione retta</h2>
<p>N = 900 kN, M_{Ed} = 130 kNm. La differenza rispetto alla trave è una sola: la somma delle forze interne deve dare N, non zero ${ref('NTC 4.1.2.3.4.2')}.</p>
<h3>Passo 1. Eccentricità minima ${ref('NTC 4.1.2.3.4.2')}</h3>
<p>Il pilastro va verificato anche con la compressione spostata dal centro di almeno e. Il programma prova tre casi, uno alla volta e mai sommati, e tiene il coefficiente più alto: i momenti scritti, N·e attorno a x, N·e attorno a y. Se manca l_{0} il programma usa e = 20 mm e lo scrive in un avviso.</p>
${f(`e = max(l_{0}/200; 20 mm) = max(3000/200; 20) = 20 mm,   uguale nelle due direzioni`, `N·e = 900·0,020 = 18 kNm      casi (M_{x}; M_{y}):  (130; 0)   (18; 0)   (0; 18)`)}
<p>La sezione è quadrata e armata allo stesso modo sui due lati, quindi comanda il momento scritto: M_{Ed} = 130 kNm.</p>
<h3>Passo 2. Si cerca x</h3>
<p>C = ${F(B1, 4)}·400·x·${F(M.fcd, 3)} = ${F(B1 * 400 * M.fcd, 1)}·x. Le barre sono su tre file: y = 52, 200 e 348 mm.</p>
${trials(P, 9e5, [180, 220, p9.x])}
<h3>Passo 3. Forze e momento resistente con x = ${F(p9.x, 2)} mm</h3>
<div class="mid">${state(P, p9, 128)}</div>
${forces(P, p9)}
${f(`M_{Rd}(N = 900) = <b>${km(p9.M)} kNm</b>,   M_{Ed}/M_{Rd} = 130/${km(p9.M)} = <b>${F(130e6 / p9.M, 3)}</b> ≤ 1   ${ok(130e6, p9.M)}`)}
<h3>Lo stesso momento con altri due sforzi normali</h3>
${table(['N [kN]', 'x [mm]', 'ε barre lontane [‰]', 'acciaio teso', 'M<sub>Rd</sub> [kNm]', 'M<sub>Ed</sub>/M<sub>Rd</sub>'], [[300, p3], [900, p9], [1800, p18]].map(([N, q]) => [F(N, 0), F(q.x, 2), pm(-q.es), q.es >= M.eyd ? 'snervato' : 'elastico', km(q.M), `${F(130e6 / q.M, 3)} ${ok(130e6, q.M)}`]))}
<p>Il pilastro resiste di più con N = 900 che con N = 300, e di meno con N = 1800: per questo M_{Rd} va sempre calcolato con l'N della combinazione.</p>
<h3>Un pilastro in cui comanda l'eccentricità minima</h3>
<p>Pilastro 25×60 cm, 6φ16 (tre per lato lungo), copriferro 35 mm, staffe φ8, l_{0} = 6,00 m nelle due direzioni, N = 1700 kN, M_{x} = 80 kNm. Il centro delle barre è a 35 + 8 + 8 = 51 mm dal lembo. I passaggi per M_{Rd} sono quelli di sopra.</p>
${f(`e = max(6000/200; 20) = ${F(mi.e, 0)} mm,   N·e = 1700·0,030 = ${km(mi.Me, 0)} kNm`)}
${table(['Caso', 'altezza che lavora', 'x [mm]', 'M<sub>Ed</sub> [kNm]', 'M<sub>Rd</sub> [kNm]', 'M<sub>Ed</sub>/M<sub>Rd</sub>'], [['Momento scritto, (80; 0)', '600 mm', F(mi.sx.x, 1), '80', km(mi.sx.M), F(mi.cases[0], 3)], ['(N·e; 0)', '600 mm', F(mi.sx.x, 1), km(mi.Me, 0), km(mi.sx.M), F(mi.cases[1], 3)], ['(0; N·e)', '250 mm', F(mi.sy.x, 1), km(mi.Me, 0), km(mi.sy.M), `<b>${F(mi.cases[2], 3)}</b>`]])}
<p>Vale ${F(mi.cases[2], 3)}: il momento scritto agisce sul lato lungo, ma la direzione debole è l'altra. Il programma controlla anche la sola compressione, N_{Rd} = f_{cd}·(A_{c} − A_{s}) + f_{yd}·A_{s} = ${kN(mi.NRd, 0)} kN, che qui dà 1700/${F(mi.NRd / 1e3, 0)} = ${F(mi.N / mi.NRd, 3)}. In un 30×30 con 4φ16, stessa l_{0} e N = 900 kN, comanda invece proprio questa: N·e = 27 kNm su M_{Rd} = ${km(mi.M3)} kNm dà ${F(27e6 / mi.M3, 3)}, mentre 900/${F(mi.N3 / 1e3, 0)} = <b>${F(mi.r3, 3)}</b>.</p>
<h3>Il dominio N–M</h3>
<p>Ripetendo il conto per tutti gli assi neutri possibili si ottiene la curva. Un'azione è verificata se il suo punto cade dentro.</p>
<div class="side"><div>${domain(curve, [[p3.N, p3.M, '300', { dx: -7, dy: -7, a: 'end' }, 1], [p9.N, p9.M, '900', { dx: -4, dy: -9, a: 'end' }, 1], [p18.N, p18.M, '1800', { dx: 8, dy: -3 }, 1], [p0.N, p0.M, 'N = 0', { dx: 8, dy: 9 }], [Nt, 0, '', {}], [full.N, 0, '', {}]], 130, 90)}</div><div>
${table(['Punto', 'N [kN]', 'M [kNm]'], [['Trazione pura', kN(Nt, 0), '0'], ['Flessione semplice', '0', km(p0.M, 1)], ...(Math.abs(best.x - xbal) < 0.1 ? [['Rottura bilanciata, momento massimo', kN(bal.N, 0), km(bal.M, 1)]] : [['Rottura bilanciata', kN(bal.N, 0), km(bal.M, 1)], ['Momento massimo', kN(best.N, 0), km(best.M, 1)]]), ['Compressione pura', kN(full.N, 0), '0']])}
${f(`trazione: −A_{s}·f_{yd} = −${F(P.As, 1)}·${F(M.fyd, 2)}`, `bilanciata, barre tese a ε_{yd}:`, `  x = 348·3,5/(3,5 + ${pm(M.eyd)}) = ${F(xbal, 1)} mm`, `compressione:`, `  160000·${F(M.fcd, 3)} + ${F(P.As, 1)}·(${F(M.fyd, 2)} − ${F(M.fcd, 3)})`)}</div></div>
<p>Quando tutta la sezione è compressa (x > h) il lembo non può arrivare a 3,5‰: il diagramma ruota attorno al punto a 2‰, che sta a 3/7 di h dal lembo più compresso, fino a 2‰ uniforme in compressione pura.</p>
<h3>Momento–curvatura a N = 900 kN</h3>
<div class="side"><div>${moment(pd, [[0, 0], ...Array.from({ length: 70 }, (_, i) => { const p = ((i + 1) / 70) * pd.u.phi; return [p, atCurvature(P, 9e5, p).M]; })], [0, 20, 5], [0, 250, 50], 86)}</div><div><p>Qui arriva prima il calcestruzzo a 2‰, con x = ${F(pd.y.x, 2)} mm, mentre l'acciaio teso è a ${pm(pd.y.es)}‰.</p>
${f(`φ′_{yd} = 2‰/${F(pd.y.x, 2)} = ${cu(pd.y.phi)}·10⁻³ 1/m`, `M′_{yd} = ${km(pd.y.M)} kNm`, `φ_{yd} = ${cu(pd.y.phi)}·${km(pd.u.M)}/${km(pd.y.M)} = ${cu(pd.kyd)}·10⁻³ 1/m`, `φ_{u} = 3,5‰/${F(pd.u.x, 2)} = ${cu(pd.u.phi)}·10⁻³ 1/m`, `μ_{φ} = ${cu(pd.u.phi)}/${cu(pd.kyd)} = <b>${F(pd.mu, 2)}</b>`)}<p>La compressione riduce molto la duttilità: ${F(duct.mu, 2)} nella trave, ${F(pd.mu, 2)} qui.</p></div></div>`;

const D = h.dev, D12 = sk(D.th, D.x, 12), MR = Math.hypot(D.Mx, D.My) / 1e6, ME = Math.hypot(100, 60), deg = (D.th * 180) / Math.PI;
const s5 = `<h2>5. Pilastro, SLU: pressoflessione deviata</h2>
<p>N = 900 kN, M_{x} = 100 kNm, M_{y} = 60 kNm insieme. L'asse neutro si inclina, quindi le incognite sono due: la sua distanza x dallo spigolo più compresso e l'inclinazione θ. Le condizioni sono due ${ref('NTC 4.1.2.3.4.2')}:</p>
${f(`somma delle forze = N = 900 kN`, `M_{Rd,y}/M_{Rd,x} = M_{Ed,y}/M_{Ed,x} = 60/100 = 0,600   (la resistenza ha la stessa direzione del momento)`)}
<p>Il programma trova <b>θ = ${F(deg, 2)}°</b> e <b>x = ${F(D.x, 2)} mm</b>. Chi controlla non deve rifare la ricerca: basta verificare che con questi due valori le due condizioni tornino. X e Y partono dal centro della sezione.</p>
<div class="side"><div>${skew(D12, 200, 66)}</div><div>
${f(`distanza lungo la direzione di massima compressione:`, `  s = X·sen θ + Y·cos θ = ${F(D.nx, 4)}·X + ${F(D.ny, 4)}·Y`, `spigolo:  s_{max} = 200·(${F(D.nx, 4)} + ${F(D.ny, 4)}) = ${F(D.smax, 1)} mm`, `asse neutro:  s_{0} = ${F(D.smax, 1)} − ${F(D.x, 1)} = ${F(D.s0, 1)} mm`, `deformazione:  ε = 3,5‰·(s − s_{0})/x`)}
<p>La zona compressa è divisa in 12 strisce parallele all'asse neutro, spesse ${F(D.x / 12, 2)} mm. Per ogni striscia si usa la deformazione nel suo baricentro. I numeri nella figura sono quelli della tabella.</p></div></div>
<div class="duo">${table(['Striscia', 'area [mm²]', 'X', 'Y', 'ε [‰]', 'σ<sub>c</sub>', 'F [kN]'], D12.strips.map((q) => [q.i + 1, F(q.A, 0), F(q.X, 1), F(q.Y, 1), pm(q.e), F(q.s, 2), kN(q.F)]))}
${table(['Barra', 'X', 'Y', 'ε [‰]', 'σ<sub>s</sub>', 'σ<sub>c</sub>', 'F [kN]'], D12.bars.map((q, i) => ['abcdefgh'[i], F(q.X, 0), F(q.Y, 0), pm(q.e), F(q.s, 1), F(q.c, 2), kN(q.F)]))}</div>
${table(['', 'N = ΣF [kN]', 'M<sub>x</sub> = ΣF·Y [kNm]', 'M<sub>y</sub> = ΣF·X [kNm]', 'M<sub>y</sub>/M<sub>x</sub>'], [['A mano, 12 strisce', kN(D12.N), km(D12.Mx), km(D12.My), F(D12.My / D12.Mx, 3)], ['A mano, 400 strisce', kN(D.N), km(D.Mx), km(D.My), F(D.My / D.Mx, 3)]])}
<p>Con 12 strisce l'errore è già dello ${F((D12.N / 9e5 - 1) * 100, 1)}% su N. Il programma non usa strisce: integra le tensioni lungo il contorno della zona compressa, con un risultato esatto per la parabola-rettangolo.</p>
${f(`|M_{Rd}| = √(${km(D.Mx)}² + ${km(D.My)}²) = ${F(MR, 2)} kNm,   |M_{Ed}| = √(100² + 60²) = ${F(ME, 2)} kNm`, `ρ_{M} = |M_{Ed}|/|M_{Rd}| = ${F(ME, 2)}/${F(MR, 2)} = <b>${F(ME / MR, 3)}</b> ≤ 1   ${ok(ME, MR)}`)}
<p>I due momenti verificati uno alla volta darebbero 100/${km(p9.M, 1)} = ${F(1e8 / p9.M, 2)} e 60/${km(p9.M, 1)} = ${F(6e7 / p9.M, 2)}: insieme pesano di più. Per vedere questo caso apri l'esempio del pilastro, scegli «Pressoflessione deviata» e scrivi N, M_{x} e M_{y}.</p>`;

const asP = Math.max(1.8e5 * 1 / M.fyd, 0.003 * 160000);
const s6 = `<h2>6. Pilastro: limiti normativi</h2>
<p>L'armatura minima dipende da N: si usa il più grande fra le combinazioni, 1800 kN.</p>
${table(['Regola', 'Riferimento', 'Conto', 'Valore', 'Limite', 'Esito'], [
  ['Armatura minima', 'NTC 4.1.6.1.2, [4.1.46]', `max(0,10·1800000/${F(M.fyd, 2)}; 0,003·160000)`, `${F(P.As, 0)} mm²`, `≥ ${F(asP, 0)} mm²`, ok(asP, P.As)], ['Armatura massima', 'NTC 4.1.6.1.2', `${F(P.As, 0)}/160000`, `${F((P.As / 1600), 2)}%`, '≤ 4%', ok(P.As, 6400)],
  ['Diametro delle barre', 'NTC 4.1.6.1.2', '8φ18', '18 mm', '≥ 12 mm', ok(12, 18)], ['Interasse delle barre', 'NTC 4.1.6.1.2', '(400 − 2·52)/2', '148 mm', '≤ 300 mm', ok(148, 300)],
  ['Diametro delle staffe', 'NTC 4.1.6.1.2', 'max(6; 18/4)', '8 mm', '≥ 6 mm', ok(6, 8)], ['Passo delle staffe', 'NTC 4.1.6.1.2', 'min(12·18; 250)', '200 mm', '≤ 216 mm', ok(200, 216)],
  ['Interferro', 'NTC 4.1.6.1.3; UNI EN 1992-1-1, 8.2', '148 − 18', '130 mm', '≥ 25 mm', ok(25, 130)], ['Copriferro, durabilità', 'Circolare C4.1.6.1.3, Tab. C4.1.IV', '25 + 10', '35 mm', '≥ 35 mm', ok(35, 35)], ['Copriferro delle barre, aderenza', 'NTC 4.1.6.1.3; UNI EN 1992-1-1, 4.4.1.2', '35 + 8; limite 18 + 10', '43 mm', '≥ 28 mm', ok(28, 43)]], 'lim')}`;

const tr = h.sT.rara, tf = h.sT.freq, tq = h.sT.qp, B = 14 * T.A2 + 15 * T.As, G = 14 * T.A2 * 52 + 15 * T.As * 448, WT = wT.J / (500 - wT.y), [cb, cl] = h.cT;
const wkRow = (nm, q, mf, lim) => [nm, F(q.m, 0), F(q.ss, 1), F(q.w.a * 1e3, 3), F(q.w.b * 1e3, 3), F(q.w.sr, 0), `<b>${F(q.w.wk, 3)}</b>`, `≤ ${lim}`, ok(q.w.wk, parseFloat(lim.replace(',', '.')))];
const wkHead = ['Combinazione', 'M [kNm]', 'σ<sub>s</sub> [MPa]', 'ε<sub>sm</sub>, formula [‰]', 'ε<sub>sm</sub>, minimo [‰]', 's<sub>r,max</sub> [mm]', 'w<sub>k</sub> [mm]', 'limite', 'esito'];
const curvTab = (c, x) => table(['Termine', 'n = E<sub>s</sub>/E<sub>c,eff</sub>', 'χ<sub>1</sub>, sezione integra', 'χ<sub>2</sub>, sezione fessurata', 'ζ', 'χ<sub>m</sub> = ζ·χ<sub>2</sub> + (1 − ζ)·χ<sub>1</sub>'], c.map((q, i) => [i ? 'Lungo' : 'Breve', F(q.n, 3), cu(q.one.k), cu(q.two.k), F(q.zeta, 3), `<b>${cu(q.k)}</b>`]));
const s7 = `<h2>7. Trave, SLE</h2>
<p>In esercizio i materiali restano elastici e il calcestruzzo teso non reagisce. L'area delle barre conta n = 15 volte ${ref('Circolare C4.1.2.2.5')}, o n − 1 = 14 dove la barra sta nel calcestruzzo compresso, già contato.</p>
<h3>Passo 1. Asse neutro e inerzia della sezione fessurata</h3>
${f(`b·x²/2 + 14·A′_{s}·(x − d′) = 15·A_{s}·(d − x)`, `150·x² + (14·${F(T.A2, 1)} + 15·${F(T.As, 1)})·x − (14·${F(T.A2, 1)}·52 + 15·${F(T.As, 1)}·448) = 0`, `150·x² + ${F(B, 0)}·x − ${F(G, 0)} = 0`, `x = [−${F(B, 0)} + √(${F(B, 0)}² + 4·150·${F(G, 0)})]/300 = <b>${F(tr.x, 2)} mm</b>`, `J = 300·${F(tr.x, 2)}³/3 + 14·${F(T.A2, 1)}·(${F(tr.x, 2)} − 52)² + 15·${F(T.As, 1)}·(448 − ${F(tr.x, 2)})² = <b>${F(tr.Jn / 1e4, 0)} cm⁴</b>`)}
<h3>Passo 2. Tensioni ${ref('NTC 4.1.2.2.5')}</h3>
${f(`σ_{c} = M·x/J = 86·10⁶·${F(tr.x, 2)}/(${F(tr.Jn / 1e4, 0)}·10⁴) = ${F(tr.sc)} MPa   (rara)`, `σ_{s} = 15·M·(d − x)/J = 15·86·10⁶·(448 − ${F(tr.x, 2)})/(${F(tr.Jn / 1e4, 0)}·10⁴) = ${F(tr.ss, 1)} MPa   (rara)`)}
${table(['Controllo', 'Combinazione', 'Valore [MPa]', 'Limite [MPa]', 'Esito'], [['Calcestruzzo, [4.1.15]', 'Rara, M = 86', F(tr.sc), '0,60·25 = 15,00', ok(tr.sc, 15)], ['Calcestruzzo, [4.1.16]', 'Quasi permanente, M = 63', F(tq.sc), '0,45·25 = 11,25', ok(tq.sc, 11.25)], ['Acciaio, [4.1.17]', 'Rara, M = 86', F(tr.ss, 1), '0,80·450 = 360,0', ok(tr.ss, 360)]])}
<h3>Passo 3. La sezione si fessura? ${ref('NTC 4.1.2.2.4, [4.1.13]')}</h3>
<p>Si usa la sezione intera con le barre omogeneizzate: n = E_{s}/E_{cm} = 210000/${F(M.Ecm, 0)} = ${F(M.ne, 3)}. In esercizio il modulo dell'acciaio è 210000 MPa, come nella Circolare. Senza N la decompressione è a M = 0.</p>
${f(`A = 150000 + ${F(M.ne - 1, 3)}·(${F(T.A2, 1)} + ${F(T.As, 1)}) = ${F(wT.A, 0)} mm²,   baricentro a ${F(wT.y, 2)} mm dal lembo superiore`, `J = 300·500³/12 + 150000·(250 − ${F(wT.y, 2)})² + ${F(M.ne - 1, 3)}·[${F(T.A2, 1)}·(${F(wT.y, 2)} − 52)² + ${F(T.As, 1)}·(448 − ${F(wT.y, 2)})²] = ${F(wT.J / 1e4, 0)} cm⁴`, `W = J/(500 − ${F(wT.y, 2)}) = ${F(WT / 1e3, 0)} cm³,   soglia f_{ctm}/1,2 = ${F(M.fctm / 1.2, 3)} MPa`, `M_{fess} = ${F(M.fctm / 1.2, 3)}·${F(WT / 1e3, 0)}·10³ = <b>${km(h.mfT)} kNm</b>`)}
<p>Tutte e tre le combinazioni (86, 70 e 63 kNm) lo superano: la sezione è fessurata e bisogna calcolare l'apertura.</p>
<h3>Passo 4. Apertura delle fessure ${ref('NTC [4.1.14]; Circolare C4.1.2.2.4.5')}</h3>
<div class="side"><div>${crackFig(T, tf, tf.w, 92)}</div><div><p>La fascia blu è il calcestruzzo teso che lavora con le barre. La sua altezza è la minore di tre:</p>
${f(`h_{c,ef} = min[2,5·(h − d); (h − x)/3; h/2]`, `  = min[130; ${F(tf.w.lim[1], 1)}; 250] = ${F(tf.w.hc, 1)} mm`, `ρ_{eff} = A_{s}/(b·h_{c,ef}) = ${F(T.As, 1)}/(300·${F(tf.w.hc, 1)}) = ${F(tf.w.rho * 100, 3)}%`)}</div></div>
<p>Deformazione media dell'acciaio e distanza massima fra le fessure, combinazione frequente. k_{t} = 0,4 (carichi di lunga durata), k_{1} = 0,8 (barre ad aderenza migliorata), k_{2} = 0,5 (flessione), α_{e} = E_{s}/E_{cm} = ${F(M.ne, 3)}, c = 43 mm è il copriferro della barra:</p>
${f(`ε_{sm} = [σ_{s} − k_{t}·f_{ctm}·(1 + α_{e}·ρ_{eff})/ρ_{eff}]/E_{s} = [${F(tf.ss, 1)} − 0,4·${F(M.fctm, 3)}·(1 + ${F(M.ne, 3)}·${F(tf.w.rho, 5)})/${F(tf.w.rho, 5)}]/210000 = ${F(tf.w.a * 1e3, 3)}‰`, `con minimo 0,6·σ_{s}/E_{s} = 0,6·${F(tf.ss, 1)}/210000 = ${F(tf.w.b * 1e3, 3)}‰`, `s_{r,max} = 3,4·c + 0,425·k_{1}·k_{2}·φ/ρ_{eff} = 3,4·43 + 0,425·0,8·0,5·18/${F(tf.w.rho, 5)} = ${F(tf.w.sr, 1)} mm`, `w_{k} = 1,7·ε_{sm}·Δ_{sm} = ε_{sm}·s_{r,max} = ${F(tf.w.esm * 1e3, 3)}‰·${F(tf.w.sr, 1)} = <b>${F(tf.w.wk, 3)} mm</b>`)}
${table(wkHead, [wkRow('Frequente', tf, 0, '0,4'), wkRow('Quasi permanente', tq, 0, '0,3')])}
<p>Limiti della Tab. 4.1.IV per ambiente ordinario e armatura poco sensibile. La formula di s_{r,max} vale con barre vicine, interasse ≤ 5·(c + φ/2) = 260 mm: qui è 49 mm. Con barre più lontane il programma usa 1,7·0,75·(h − x) [C4.1.10].</p>
<h3>Passo 5. Curvatura ${ref('Circolare C4.1.2.2.2')}</h3>
<p>Combinazione quasi permanente, M = 63 kNm. Fra una fessura e l'altra il calcestruzzo collabora: la curvatura vera sta fra quella della sezione integra, χ_{1}, e quella della sezione fessurata, χ_{2}. La soglia qui è f_{ctm}: M_{f} = ${F(M.fctm, 3)}·${F(WT / 1e3, 0)}·10³ = ${km(h.mfT2)} kNm.</p>
<p><b>Breve termine</b>, n = ${F(cb.n, 3)}: sezione integra J = ${F(cb.w.J / 1e4, 0)} cm⁴; sezione fessurata x = ${F(cb.q.x, 2)} mm, J = ${F(cb.q.Jn / 1e4, 0)} cm⁴. Sono le formule dei Passi 1 e 3 con questo n al posto di 15.</p>
${f(`χ_{1} = M/(E_{cm}·J) = 63·10⁶/(${F(M.Ecm, 0)}·${F(cb.w.J / 1e4, 0)}·10⁴) = ${cu(cb.one.k)}·10⁻³ 1/m`, `χ_{2} = 63·10⁶/(${F(M.Ecm, 0)}·${F(cb.q.Jn / 1e4, 0)}·10⁴) = ${cu(cb.two.k)}·10⁻³ 1/m`, `ζ = 1 − c·(M_{f}/M)² = 1 − 1·(${km(h.mfT2)}/63)² = ${F(cb.zeta, 3)}`, `χ_{m} = ${F(cb.zeta, 3)}·${cu(cb.two.k)} + ${F(1 - cb.zeta, 3)}·${cu(cb.one.k)} = <b>${cu(cb.k)}·10⁻³ 1/m</b>`)}
<p><b>Lungo termine.</b> La viscosità riduce il modulo del calcestruzzo e il ritiro aggiunge curvatura. Umidità 75%, carico a 30 giorni ${ref('NTC 11.2.10.6 e 11.2.10.7')}.</p>
${f(`h_{0} = 2·A_{c}/u = 2·150000/1600 = ${F(lt.h0, 1)} mm,   φ = ${F(lt.phi, 3)}   (Tab. 11.2.VI: 2,1 a 150 mm e 1,9 a 300 mm)`, `E_{c,eff} = E_{cm}/(1 + φ) = ${F(M.Ecm, 0)}/${F(1 + lt.phi, 3)} = ${F(cl.Ec, 0)} MPa,   n = 210000/${F(cl.Ec, 0)} = ${F(cl.n, 3)}`, `ε_{c0} con umidità 75%:  ${F(lt.e20, 4)}‰ per f_{ck} = 20,  ${F(lt.e40, 4)}‰ per f_{ck} = 40,  quindi ${pm(lt.ec0, 4)}‰ per f_{ck} = 25   (Tab. 11.2.Va)`, `k_{h} = ${F(lt.kh, 4)}   (Tab. 11.2.Vb: 1,00 a 100 mm e 0,85 a 200 mm)`, `ritiro da essiccamento:  k_{h}·ε_{c0} = ${F(lt.kh, 4)}·${pm(lt.ec0, 4)}‰ = ${pm(lt.cd, 4)}‰`, `ritiro autogeno:  2,5·(25 − 10)·10⁻⁶ = ${pm(lt.ca, 4)}‰,   totale ε_{cs} = <b>${pm(lt.tot, 4)}‰</b>`, `curvatura da ritiro:  χ_{cs} = ε_{cs}·n·S/J,   S = momento statico delle barre rispetto al baricentro`)}
<p>x, J e baricentro si ricalcolano con n = ${F(cl.n, 3)}: l'acciaio pesa di più perché il calcestruzzo si è ammorbidito.</p>
${table(['Sezione', 'x o baricentro [mm]', 'J [cm⁴]', 'S [cm³]', 'dal carico M/(E<sub>c,eff</sub>·J)', 'dal ritiro χ<sub>cs</sub>', 'totale [10⁻³ 1/m]'], [['Integra', F(cl.w.y, 2), F(cl.w.J / 1e4, 0), F(cl.one.St / 1e3, 1), cu(cl.one.load), cu(cl.one.sh), cu(cl.one.k)], ['Fessurata', F(cl.q.x, 2), F(cl.q.Jn / 1e4, 0), F(cl.two.St / 1e3, 1), cu(cl.two.load), cu(cl.two.sh), cu(cl.two.k)]])}
${f(`ζ = 1 − 0,5·(${km(h.mfT2)}/63)² = ${F(cl.zeta, 3)},   χ_{m} = ${F(cl.zeta, 3)}·${cu(cl.two.k)} + ${F(1 - cl.zeta, 3)}·${cu(cl.one.k)} = <b>${cu(cl.k)}·10⁻³ 1/m</b>`)}
<p>La curvatura non ha un limite di norma. I limiti riguardano la freccia, che dipende da luce, vincoli e carichi: è nella parte 9.</p>
<p><b>Se si sceglie «Viscosità secondo: Classe del cls».</b> La tabella non distingue la classe del calcestruzzo. La formula, ammessa come valutazione più precisa ${ref('NTC 11.2.10.7')}, usa la resistenza media f_{cm} in MPa e h_{0} in mm:</p>
${f(`φ = φ_{RH}·β(f_{cm})·β(t_{0}),   β(f_{cm}) = 16,8/√f_{cm},   β(t_{0}) = 1/(0,1 + t_{0}^{0,2})`, `φ_{RH} = 1 + (1 − RH)/(0,1·∛h_{0})   se f_{cm} ≤ 35;   φ_{RH} = [1 + α_{1}·(1 − RH)/(0,1·∛h_{0})]·α_{2}   se f_{cm} &gt; 35`, `α_{1} = (35/f_{cm})^{0,7},   α_{2} = (35/f_{cm})^{0,2}`, `C25/30:  φ_{RH} = 1 + 0,25/(0,1·∛${F(lt.h0, 1)}) = ${F(k25.rh, 3)},   φ = ${F(k25.rh, 3)}·${F(k25.bf, 3)}·${F(k25.bt, 3)} = <b>${F(k25.phi, 3)}</b>   (tabella: ${F(lt.phi, 3)})`, `C45/55:  φ_{RH} = (1 + ${F(k45.a1, 3)}·${F(k45.dry, 3)})·${F(k45.a2, 3)} = ${F(k45.rh, 3)},   φ = ${F(k45.rh, 3)}·${F(k45.bf, 3)}·${F(k45.bt, 3)} = <b>${F(k45.phi, 3)}</b>   (tabella: ${F(lt.phi, 3)})`)}
<h3>Appoggio in esercizio</h3>
<p>Stessi passaggi con la sezione capovolta: 5φ18 tese, x = ${F(n.rara.x, 2)} mm, J = ${F(n.rara.Jn / 1e4, 0)} cm⁴, M_{fess} = ${km(n.mf)} kNm.</p>
${table(['Combinazione', 'M [kNm]', 'σ<sub>c</sub> [MPa]', 'σ<sub>s</sub> [MPa]', 'h<sub>c,ef</sub> [mm]', 'ρ<sub>eff</sub>', 's<sub>r,max</sub> [mm]', 'w<sub>k</sub> [mm]'], [['Rara', n.rara, 0], ['Frequente', n.freq, 1], ['Quasi permanente', n.qp, 1]].map(([t, q, w]) => [t, `−${q.m}`, F(q.sc), F(q.ss, 1), ...(w ? [F(q.w.hc, 1), `${F(q.w.rho * 100, 3)}%`, F(q.w.sr, 1), F(q.w.wk, 3)] : ['–', '–', '–', 'non richiesta'])]))}
<p>Le tensioni sono sotto 15,00, 11,25 e 360 MPa, le fessure sotto 0,4 e 0,3 mm: verificato. Curvatura quasi permanente: ${cu(n.c[0].k)} a breve e ${cu(n.c[1].k)}·10⁻³ 1/m a lungo termine.</p>`;

const pr = h.sP.rara, pf = h.sP.freq, pq = h.sP.qp, wP = h.wP, WP = wP.J / 200, lp = h.lp, [pb, pl] = h.cP;
const eqn = (x) => { const c = cracked(P, 15, x), Mn = 92e6 + 640e3 * (x - 200); return [F(x, 2), F(c.Sn / 1e6, 3), F(c.Jn / 1e8, 4), km(Mn), F(Mn / c.Jn * c.Sn / 1e3, 1), '640,0']; };
const s8 = `<h2>8. Pilastro, SLE</h2>
<p>Con lo sforzo normale l'asse neutro dipende anche da N, quindi cambia da una combinazione all'altra. Il conto è svolto per la rara: N = 640 kN, M = 92 kNm.</p>
<h3>Passo 1. Asse neutro</h3>
<p>Le tensioni crescono in modo lineare dall'asse neutro: σ = k·(x − y). Le due condizioni di equilibrio, scritte rispetto all'asse neutro, sono:</p>
${f(`N = k·S(x),   M_{n} = M + N·(x − h/2) = k·J(x)   da cui   N = M_{n}·S(x)/J(x)`, `S = b·x²/2 + Σ n_{i}·A_{i}·(x − y_{i}),   J = b·x³/3 + Σ n_{i}·A_{i}·(x − y_{i})²,   n_{i} = 14 se compressa, 15 se tesa`)}
${table(['x di prova [mm]', 'S [10⁶ mm³]', 'J [10⁸ mm⁴]', 'M<sub>n</sub> [kNm]', 'N trovato [kN]', 'N cercato [kN]'], [220, 270, pr.x].map(eqn))}
<h3>Passo 2. Tensioni ${ref('NTC 4.1.2.2.5')}</h3>
${f(`k = M_{n}/J = ${km(pr.Mn)}·10⁶/(${F(pr.Jn / 1e8, 4)}·10⁸) = ${F(pr.k, 6)} MPa/mm`, `σ_{c} = k·x = ${F(pr.k, 6)}·${F(pr.x, 2)} = ${F(pr.sc)} MPa,   σ_{s} = 15·k·(348 − ${F(pr.x, 2)}) = ${F(pr.ss, 1)} MPa`)}
${table(['Combinazione', 'N [kN]', 'M [kNm]', 'x [mm]', 'σ<sub>c</sub> [MPa]', 'limite', 'σ<sub>s</sub> [MPa]', 'limite', 'esito'], [['Rara', pr.N, pr.m, F(pr.x, 2), F(pr.sc), '15,00', F(pr.ss, 1), '360', ok(pr.sc, 15)], ['Frequente', pf.N, pf.m, F(pf.x, 2), F(pf.sc), '–', F(pf.ss, 1), '–', '–'], ['Quasi permanente', pq.N, pq.m, F(pq.x, 2), F(pq.sc), '11,25', F(pq.ss, 1), '–', ok(pq.sc, 11.25)]])}
<h3>Passo 3. Decompressione e formazione delle fessure ${ref('NTC 4.1.2.2.4')}</h3>
${f(`sezione intera, n = ${F(M.ne, 3)}:  A = 160000 + ${F(M.ne - 1, 3)}·${F(P.As, 1)} = ${F(wP.A, 0)} mm²,   J = ${F(wP.J / 1e4, 0)} cm⁴,   W = J/200 = ${F(WP / 1e3, 0)} cm³`, `M_{dec} = (N/A)·W,   M_{fess} = (f_{ctm}/1,2 + N/A)·W`)}
${table(['Combinazione', 'N/A [MPa]', 'M<sub>dec</sub> [kNm]', 'M<sub>fess</sub> [kNm]', 'M [kNm]', 'stato'], [['Rara', pr], ['Frequente', pf], ['Quasi permanente', pq]].map(([t, q]) => [t, F((q.N * 1e3) / wP.A, 3), km(q.mdec), km(q.mf), q.m, 'fessurata']))}
<h3>Passo 4. Apertura delle fessure ${ref('NTC [4.1.14]; Circolare C4.1.2.2.4.5')}</h3>
<div class="side"><div>${crackFig(P, pf, pf.w, 88)}</div><div>${f(`frequente, barre tese 3φ18 = ${F(3 * a18, 1)} mm²`, `h_{c,ef} = min[130; (400 − ${F(pf.x, 1)})/3; 200] = ${F(pf.w.hc, 1)} mm`, `ρ_{eff} = ${F(3 * a18, 1)}/(400·${F(pf.w.hc, 1)}) = ${F(pf.w.rho * 100, 3)}%`, `s_{r,max} = 3,4·43 + 0,17·18/${F(pf.w.rho, 5)} = ${F(pf.w.sr, 1)} mm`, `ε_{sm} = max(${F(pf.w.a * 1e3, 3)}; 0,6·${F(pf.ss, 1)}/210000) = ${F(pf.w.esm * 1e3, 3)}‰`, `w_{k} = ${F(pf.w.esm * 1e3, 3)}‰·${F(pf.w.sr, 1)} = <b>${F(pf.w.wk, 3)} mm</b>`)}</div></div>
${table(wkHead, [wkRow('Frequente', pf, 0, '0,4'), wkRow('Quasi permanente', pq, 0, '0,3')])}
<p>Con tensioni così basse governa il minimo 0,6·σ_{s}/E_{s}: la prima formula darebbe un valore ${pf.w.a < 0 ? 'negativo' : 'più piccolo'}.</p>
<h3>Passo 5. Curvatura quasi permanente ${ref('Circolare C4.1.2.2.2')}</h3>
<p>N = 540 kN, M = 66 kNm. La soglia con f_{ctm} è M_{f} = (${F(M.fctm, 3)} + ${F(5.4e5 / wP.A, 3)})·${F(WP / 1e3, 0)}·10³ = ${km(pq.mf2)} kNm. Da sola la quasi permanente non la supera, ma la rara sì (92 contro ${km(pr.mf2)} kNm). Una sezione fessurata resta fessurata: il programma lo tiene in conto e pone M_{f}/M = 1.</p>
${f(`breve termine:  ζ = 1 − 1·1² = 0: vale la sezione integra,  χ_{m} = χ_{1} = 66·10⁶/(${F(pb.Ec, 0)}·${F(pb.w.J / 1e4, 0)}·10⁴) = <b>${cu(pb.k)}·10⁻³ 1/m</b>`, `lungo termine:  h_{0} = 2·160000/1600 = ${F(lp.h0, 0)} mm,  φ = ${F(lp.phi, 3)},  E_{c,eff} = ${F(pl.Ec, 0)} MPa,  n = ${F(pl.n, 3)},  ε_{cs} = ${pm(lp.tot, 4)}‰`, `  χ_{1} = 66·10⁶/(${F(pl.Ec, 0)}·${F(pl.w.J / 1e4, 0)}·10⁴) = ${cu(pl.one.k)}   (ritiro nullo: armatura simmetrica)`, `  χ_{2} = [66 + 540·(${F(pl.q.y, 2)} − 200)/1000]·10⁶/(${F(pl.Ec, 0)}·${F(pl.q.J / 1e4, 0)}·10⁴) + ritiro = ${cu(pl.two.load)} + ${cu(pl.two.sh)} = ${cu(pl.two.k)}`, `  ζ = 1 − 0,5·1² = 0,5,   χ_{m} = 0,5·${cu(pl.two.k)} + 0,5·${cu(pl.one.k)} = <b>${cu(pl.k)}·10⁻³ 1/m</b>`)}
<p>In χ_{2} il momento è riportato al baricentro della sezione che reagisce, a ${F(pl.q.y, 2)} mm dal lembo compresso con x = ${F(pl.q.x, 2)} mm. Anche J è riferito a quel punto: J = J(x) − A·(x − ${F(pl.q.y, 2)})², con A = ${F(pl.q.A, 0)} mm² area omogeneizzata che reagisce. Il ritiro si calcola come nella trave, con k_{h} = 0,85.</p>`;

// ---- parte Elementi. I disegni sono quelli del programma, sulle stesse due sezioni
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const str = (q) => (Array.isArray(q) ? q.map(str).join('') : q == null || q === false ? '' : typeof q !== 'object' ? esc(q) : `<${q.tag}${Object.entries(q.props).filter(([k, v]) => v != null && v !== false && !k.startsWith('on') && !['key', 'hook'].includes(k)).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${q.kids.map(str).join('')}</${q.tag}>`);
const X = h.el, XT = X.t, XP = X.p, sX = beamRuns(), sY = columnRuns(), solid = (s, R, w, hh, box) => str(elementScene({ w, h: hh, C: LIGHT, s, R, view: VIEW[s.member.type], show: { dims: true, conc: true } }).node).replace(/ width="\d+" height="\d+" viewBox="[^"]*"/, ` viewBox="${box}"`), Q9 = (d, b) => 0.9 * d * b * 0.5 * M.fcd;
const trussText = (b, d, A, s, q, ac) => [`A_{sw}/s = ${F(A, 2)}/${s} = ${F(A / s, 4)} mm²/mm`, `cot θ = √[${b}·${ac ? `${F(q.ac, 4)}·` : ''}0,5·${F(M.fcd, 3)}/(${F(A / s, 4)}·${F(M.fyd, 2)}) − 1] = ${F(q.raw, 3)}${q.raw > 2.5 ? ' > 2,5,  quindi cot θ = 2,5' : ''}`, `V_{Rsd} = 0,9·${d}·${F(A / s, 4)}·${F(M.fyd, 2)}·${F(q.cot, 3)} = ${kN(q.Vs)} kN`, `V_{Rcd} = 0,9·${d}·${b}·${ac ? `${F(q.ac, 4)}·` : ''}0,5·${F(M.fcd, 3)}·${F(q.cot, 3)}/(1 + ${F(q.cot, 3)}²) = ${kN(q.Vc)} kN`, `V_{Rd} = min(V_{Rsd}; V_{Rcd}) = <b>${kN(q.V)} kN</b>`];
const s10 = `<h2 class="pg">10. Elementi: taglio e staffe a tratti</h2>
<p>La trave della parte 9 e un pilastro, con la loro lunghezza e le staffe divise in tratti: più fitte agli estremi, più larghe al centro. Ogni tratto ha la sua resistenza e si confronta con il taglio delle combinazioni che lo riguardano. Le combinazioni N, M e V le scrive chi usa il programma: i carichi al metro servono solo per la freccia.</p>
<h3>Trave 30×50 cm, L = 6,00 m, 4φ18 sopra e 4φ18 sotto</h3>
<div class="mid" style="width:82%;margin:0 auto">${solid(sX, cmp.X[0], 760, 330, '0 34 760 250')}</div>
<p>Estremi: φ8/15 a due bracci per 1,20 m, V_{Ed} = 170 kN. Centro: φ8/20 per 3,60 m, V_{Ed} = 105 kN. d = 448 mm, A_{sw} = 2·50,27 = ${F(XT.A, 2)} mm².</p>
<h3>Passo 1. Basta il solo calcestruzzo? ${ref('NTC 4.1.2.3.5.1, [4.1.23]')}</h3>
<p>Si comincia sempre da qui, come se le staffe non ci fossero. V_{Rd,cls} è la resistenza del solo calcestruzzo, aiutato dalle barre tese.</p>
${f(`k = 1 + √(200/448) = ${F(X.bare.k, 3)},   ρ_{1} = A_{sl}/(b_{w}·d) = ${F(T.As, 1)}/(300·448) = ${F(X.bare.rho * 100, 3)}%`, `v = max[0,18·k·(100·ρ_{1}·f_{ck})^{1/3}/γ_{c};  0,035·k^{3/2}·√f_{ck}] = max(${F(X.bare.v1, 3)}; ${F(X.bare.v2, 3)}) MPa`, `V_{Rd,cls} = ${F(Math.max(X.bare.v1, X.bare.v2), 3)}·300·448 = <b>${kN(X.bare.V)} kN</b>`, `estremi:  170 &gt; ${kN(X.bare.V)}      centro:  105 &gt; ${kN(X.bare.V)}      <b>servono le staffe</b> in tutti e due i tratti`)}
<p>Finché le staffe non sono scritte le barre stanno 8 mm più in fuori: d = 456 mm e V_{Rd,cls} = ${kN(X.none.V)} kN. Se il calcestruzzo bastasse, le NTC chiederebbero comunque le staffe minime (Passo 5) e le barre inferiori dovrebbero portare all'appoggio uno sforzo pari al taglio.</p>
<h3>Passo 2. L'inclinazione delle bielle ${ref('NTC 4.1.2.3.5.2')}</h3>
<p>Con le staffe il taglio è portato da un traliccio: bielle di calcestruzzo compresse e staffe tese. L'angolo si sceglie dove i due si rompono insieme, V_{Rsd} = V_{Rcd}, con 1 ≤ cot θ ≤ 2,5 [4.1.25]. Senza sforzo normale α_{c} = 1.</p>
${f(`V_{Rsd} = 0,9·d·(A_{sw}/s)·f_{yd}·cot θ   ${ref('[4.1.27]')}      V_{Rcd} = 0,9·d·b_{w}·α_{c}·0,5·f_{cd}·cot θ/(1 + cot²θ)   ${ref('[4.1.28]')}`, `uguali per   cot θ = √[b_{w}·α_{c}·0,5·f_{cd}/((A_{sw}/s)·f_{yd}) − 1]`)}
<h3>Passo 3. Resistenza di ogni tratto</h3>
<div class="duo"><div><p><b>Estremi, φ8/15</b></p>${f(...trussText(300, 448, XT.A, 150, XT.e), `170/${kN(XT.e.V)} = ${F(XT.e.ratio, 3)}   ${ok(XT.e.ratio, 1)}`)}</div><div><p><b>Centro, φ8/20</b></p>${f(...trussText(300, 448, XT.A, 200, XT.c), `105/${kN(XT.c.V)} = ${F(XT.c.ratio, 3)}   ${ok(XT.c.ratio, 1)}`)}</div></div>
<h3>Passo 4. Il passo più largo che basta</h3>
<p>Si prende l'inclinazione più bassa che le bielle sopportano con quel taglio, poi si calcola il passo delle staffe.</p>
${f(`v = V_{Ed}/(0,9·d·b_{w}·0,5·f_{cd}),   cot θ = min{2,5; [1 + √(1 − 4v²)]/(2v)},   s = A_{sw}·0,9·d·f_{yd}·cot θ/V_{Ed}`, `estremi:  v = 170/${kN(Q9(448, 300))} = ${F(XT.e.VEd / Q9(448, 300), 3)},  cot θ = ${F(XT.e.max.cot, 2)},  s = <b>${F(XT.e.max.s, 0)} mm</b>`, `centro:  v = 105/${kN(Q9(448, 300))} = ${F(XT.c.VEd / Q9(448, 300), 3)},  cot θ = ${F(XT.c.max.cot, 2)},  s = <b>${F(XT.c.max.s, 0)} mm</b>`)}
<h3>Passo 5. Limiti normativi, a parte ${ref('NTC 4.1.6.1.1')}</h3>
${table(['Regola', 'Conto', 'Estremi', 'Centro', 'Limite'], [['Staffe minime', '1,5·300', `${F(XT.e.ast, 0)} mm²/m`, `${F(XT.c.ast, 0)} mm²/m`, '≥ 450 mm²/m'], ['Passo massimo', 'min(0,8·448; 1000/3)', '150 mm', '200 mm', '≤ 333 mm'], ['Passo con barre compresse', '15·18', '150 mm', '200 mm', '≤ 270 mm']])}
<p>Il passo più largo ammesso dalle regole è il più piccolo fra 333, 270 e quello delle staffe minime, ${F(XT.A, 2)}·1000/450 = ${F((XT.A * 1000) / 450, 0)} mm. Il programma mostra i due valori separati, quello del taglio e quello delle regole, e propone il passo più largo, fra quelli usuali (50, 75, 100, 125, 150, 200, 250 e 300 mm), che rispetta tutti e due senza peggiorare l'esito: 200 mm.</p>
<h3>Passo 6. Effetti sulle barre longitudinali ${ref('NTC 4.1.2.3.5.2, [4.1.30]; 4.1.6.1.1')}</h3>
<p><b>Momento da verificare.</b> Le NTC chiedono di dimensionare le barre con il diagramma dei momenti traslato di a_{1}, nel verso meno favorevole. Dove il momento è massimo non cambia nulla; nelle altre sezioni il momento cresce al più di V_{Ed}·a_{1} e non supera il massimo dell'elemento. Per ogni combinazione si sceglie quindi dove si trova:</p>
<ul><li><b>Momento massimo dell'elemento</b> (scelta di partenza): M_{Ed} = |M|. È il caso delle due combinazioni di questa trave, 145 kNm all'appoggio e 120 kNm in campata.</li><li><b>Sezione intermedia:</b> M_{Ed} = |M| + V_{Ed}·a_{1}. Se si scrive anche «M massimo», che deve avere lo stesso segno di M, M_{Ed} non lo supera.</li></ul>
${f(`a_{1} = 0,9·d·cot θ/2 = 0,9·448·${F(XT.c.cot, 1)}/2 = <b>${F(X.a1c, 0)} mm</b>`, `M = 25, V = 105:  M_{Ed} = 25 + 105·${F(X.a1c / 1e3, 3)} = <b>${km(X.mid[0].MEd, 1)} kNm</b>,   M_{Ed}/M_{Rd} = ${km(X.mid[0].MEd, 1)}/${km(X.MRd, 1)} = ${F(X.mid[0].ratio, 3)}`, `M = 100, V = 50, M massimo 120:  100 + 50·${F(X.a1c / 1e3, 3)} = ${km(X.mid[1].full, 1)} &gt; 120,   quindi M_{Ed} = <b>120 kNm</b>,   M_{Ed}/M_{Rd} = ${F(X.mid[1].ratio, 3)}`)}
<p><b>Lembo opposto.</b> Nel primo caso V_{Ed}·a_{1} = ${km(X.mid[0].full - X.mid[0].m * 1e6, 1)} kNm supera M = 25: da una parte il diagramma traslato cambia segno e tende il lembo superiore. Il programma prova anche quel momento, con lo stesso N. Se il suo coefficiente supera 1 e tutto il resto è verificato, l'esito è <b>«Da controllare»</b>. Qui basta, perché i ferri sono 4φ18 anche sopra:</p>
${f(`M = −(${km(X.mid[0].full - X.mid[0].m * 1e6, 1)} − 25) = <b>−${km(X.mid[0].back, 1)} kNm</b>,   coefficiente ${km(X.mid[0].back, 1)}/${km(X.MRd, 1)} = ${F(X.mid[0].back / X.MRd, 3)}`)}
<p>Nella pressoflessione deviata M_{x} va con V_{y} e M_{y} con V_{x}. Si prova anche |M| − V_{Ed}·a_{1}, non sotto zero, perché con due momenti il più piccolo può essere il più gravoso. Senza staffe le NTC non danno una formula per a_{1}: il programma usa a_{1} = 0,9·d, ricavato dal par. 4.1.2.3.5.1, con fessure a 45° e nelle barre uno sforzo in più pari al taglio.</p>
${f(`all'appoggio di estremità:  F = V_{Ed}·cot θ/2 = 170·2,5/2 = ${kN(X.end)} kN,   A_{s} ≥ F/f_{yd} = ${F(X.end / M.fyd, 0)} mm²;   ci sono 4φ18 = ${F(T.As, 0)} mm²`)}
<h3>Passo 7. Numero delle staffe</h3>
${f(`estremi:  1200/150 = 8 per parte      centro:  3600/200 = 18      totale 8 + 18 + 8 = 34`)}
<p>Se la divisione non è esatta si arrotonda per eccesso. Nel disegno le staffe sono distribuite in modo uniforme nel tratto, quindi a un passo non più largo di quello scritto; la verifica usa il passo scritto.</p>
<h3>Pilastro 40×40 cm, L = 3,20 m, 8φ18</h3>
<div class="side"><div style="width:40mm">${solid(sY, cmp.X[1], 300, 420, '48 20 192 380')}</div><div><p>Piede e testa: φ8/10 per 0,60 m. Centro: φ8/20 per 2,00 m. Con una legatura per lato i bracci sono tre: A_{sw} = 3·50,27 = ${F(XP.A, 2)} mm². d = 348 mm.</p><p><b>Solo calcestruzzo.</b> Alla resistenza si aggiunge 0,15·σ_{cp}, con σ_{cp} = N/A_{c} non oltre 0,2·f_{cd} = ${F(0.2 * M.fcd, 2)} MPa: qui vale il limite in tutte e due le combinazioni. Dal lato teso ci sono 3φ18.</p>${f(`V_{Rd,cls} = [max(${F(XP.N[0].bare.v1, 3)}; ${F(XP.N[0].bare.v2, 3)}) + 0,15·${F(0.2 * M.fcd, 2)}]·400·348 = <b>${kN(XP.N[0].bare.V)} kN</b>`, `V_{Ed} = 50 ≤ ${kN(XP.N[0].bare.V)}:  per la resistenza le staffe non servono`)}<p><b>Con le staffe</b>, che le regole sui pilastri chiedono comunque, la compressione aiuta le bielle finché non è troppo alta: α_{c} dipende da σ_{cp} = N/A_{c}.</p>${f(`α_{c} = 1 + σ_{cp}/f_{cd}   se σ_{cp} &lt; 0,25·f_{cd} = ${F(0.25 * M.fcd, 2)} MPa`, `α_{c} = 1,25   fino a 0,5·f_{cd} = ${F(0.5 * M.fcd, 2)} MPa`, `α_{c} = 2,5·(1 − σ_{cp}/f_{cd})   oltre`, `N = 500 kN:  σ_{cp} = 500000/160000 = ${F(XP.N[0].e.sigma, 3)},  α_{c} = ${F(XP.N[0].e.ac, 4)}`, `N = 1200 kN:  σ_{cp} = ${F(XP.N[1].e.sigma, 3)},  α_{c} = ${F(XP.N[1].e.ac, 4)}`)}</div></div>
<div class="duo"><div><p><b>Piede e testa, N = 500 kN</b></p>${f(...trussText(400, 348, XP.A, 100, XP.N[0].e, true))}</div><div><p><b>Centro, N = 500 kN</b></p>${f(...trussText(400, 348, XP.A, 200, XP.N[0].c, true))}</div></div>
${table(['Combinazione', 'Tratto', 'α<sub>c</sub>', 'cot θ', 'V<sub>Rd</sub> [kN]', 'V<sub>Ed,y</sub>', 'V<sub>Ed,x</sub>', 'coefficiente'], XP.N.flatMap((l) => [['e', 'Piede e testa'], ['c', 'Centro']].map(([k, t]) => [`N = ${F(l.N, 0)} kN`, t, F(l[k].ac, 4), F(l[k].cot, 3), kN(l[k].V), F(l.Vy, 0), F(l.Vx, 0), `<b>${F(l[k].ratio, 3)}</b>`])))}
<p>La sezione è quadrata, quindi V_{Rd} è uguale nelle due direzioni. V_{y} e V_{x} si verificano una alla volta, come fanno le formule delle NTC. Limiti del pilastro (4.1.6.1.2): φ staffe ≥ max(6; 18/4), passo ≤ min(12·18; 250) = 216 mm.</p>`;

// ---- freccia: la stessa trave su due appoggi, poi con due incastri come nell'esempio del programma
const D1 = h.f1, D2 = h.f2, chart = (R, w, hh) => str(chartDefl({ w, h: hh, C: LIGHT, R }).node).replace(/ width="\d+" height="\d+"/, ''), half = [0, 1, 2, 3, 4, 5, 6].map((i) => i * 500), simp = [1, 4, 2, 4, 2, 4, 1], coarse = (0.5 / 3) * half.reduce((v, x, i) => v + simp[i] * D1.end.at(x).k * 1e6 * (x / 1e3), 0), M1 = D1.end.at(3000), M0 = D1.now.at(3000);
const lawRow = (t, q) => [t, F(q.v.n, 3), F(q.v.w.J / 1e4, 0), F(q.v.q.x, 2), F(q.v.q.Jn / 1e4, 0), F(q.a1 * 1e12, 4), F(q.a2 * 1e12, 4), cu(q.s2)];
const s9 = `<h2 class="pg">9. Trave, SLE: la freccia</h2>
<p>Trave 30×50 cm, L = 6,00 m, con 4φ18 sopra e 4φ18 sotto; materiali e copriferro non cambiano. Qui si scrivono i carichi al metro e i vincoli. Dal carico vengono i momenti, dai momenti le curvature di ogni punto, dalle curvature la freccia ${ref('Circolare C4.1.2.2.2')}.</p>
<h3>Passo 1. Carichi e momenti, trave su due appoggi</h3>
${f(`peso proprio  g_{0} = 25·0,30·0,50 = ${F(D1.p.rare - 22, 2)} kN/m,   g_{1} = 6,   g_{2} = 8,   q = 8 kN/m,   ψ_{2} = 0,3`, `rara:  p = 3,75 + 6 + 8 + 8 = ${F(D1.p.rare, 2)} kN/m,   M = p·L²/8 = ${km(D1.rare.mid)} kNm in mezzeria`, `quasi permanente:  p = 3,75 + 6 + 8 + 0,3·8 = ${F(D1.p.qp, 2)} kN/m,   M = ${km(D1.end.mid)} kNm`)}
<p>La combinazione rara apre le fessure, che poi restano aperte. La freccia si calcola con quella quasi permanente, cioè con il carico che resta nel tempo.</p>
<h3>Passo 2. Dove la trave è fessurata</h3>
${f(`J = ${F(D1.w.J / 1e4, 0)} cm⁴ (sezione integra con le barre, n = ${F(M.ne, 3)}),   M_{f} = f_{ctm}·J/250 = ${F(M.fctm, 3)}·${F(D1.w.J / 1e4, 0)}·10⁴/250 = <b>${km(D1.Mf)} kNm</b>`, `M(x) = p·x·(L − x)/2 supera M_{f}, con la rara, da x = L/2 − √(L²/4 − 2·M_{f}/p) = ${F((3000 - Math.sqrt(9e6 - (2 * D1.Mf) / D1.p.rare)) / 1e3, 3)} m fino al punto simmetrico`)}
<h3>Passo 3. Curvatura per ogni kNm</h3>
<p>Le formule sono quelle della parte 7, Passo 5, con 4φ18 anche sopra. Viscosità e ritiro sono gli stessi: φ = ${F(D1.lt.phi, 3)}, ε_{cs} = ${pm(D1.lt.tot, 4)}‰.</p>
${table(['Tempo', 'n', 'J integra [cm⁴]', 'x fessurata [mm]', 'J fessurata [cm⁴]', 'χ<sub>1</sub>/M [10⁻³ 1/m per kNm]', 'χ<sub>2</sub>/M', 'χ<sub>cs</sub>, fessurata [10⁻³ 1/m]'], [lawRow('Subito', D1.short), lawRow('Lungo termine', D1.long)])}
<p>Con barre uguali sopra e sotto il ritiro non curva la sezione integra. In mezzeria, con M = ${km(D1.end.mid)} kNm:</p>
${f(`subito:  ζ = 1 − (${km(D1.Mf)}/${km(D1.end.mid)})² = ${F(M0.z, 3)},   χ = ${F(M0.z, 3)}·${cu(M0.k2)} + ${F(1 - M0.z, 3)}·${cu(M0.k1)} = ${cu(M0.k)}·10⁻³ 1/m`, `lungo termine:  ζ = 1 − 0,5·(${km(D1.Mf)}/${km(D1.end.mid)})² = ${F(M1.z, 3)},   χ = ${F(M1.z, 3)}·${cu(M1.k2)} + ${F(1 - M1.z, 3)}·${cu(M1.k1)} = ${cu(M1.k)}·10⁻³ 1/m`)}
<h3>Passo 4. Dalle curvature alla freccia</h3>
<p>In una trave simmetrica su due appoggi la freccia in mezzeria è la somma di χ·x su metà luce:  f = ∫ χ(x)·x·dx,  da 0 a L/2. A lungo termine:</p>
${table(['x [m]', 'M rara [kNm]', 'M q. perm. [kNm]', 'fessurata', 'ζ', 'χ<sub>1</sub>', 'χ<sub>2</sub>', 'χ [10⁻³ 1/m]', 'χ·x [10⁻³]'], half.map((x) => { const e = D1.end.at(x), g = D1.rare.at(x); return [F(x / 1e3, 1), km(g.m, 1), km(e.m, 1), e.open ? 'sì' : 'no', F(e.z, 3), cu(e.k1), cu(e.k2), cu(e.k), F(e.k * 1e6 * (x / 1e3), 3)]; }))}
${f(`Simpson, sei strisce da 0,5 m:  f = 0,5/3·(${simp.map((k, i) => `${k > 1 ? `${k}·` : ''}${F(D1.end.at(half[i]).k * 1e6 * (half[i] / 1e3), 3)}`).join(' + ')}) = ${F(coarse, 1)} mm`, `strisce di 0,1 mm:  f = <b>${F(D1.end.v, 2)} mm</b> a lungo termine;   subito ${F(D1.now.v, 2)} mm`)}
<p>Le sei strisce bastano per controllare l'ordine di grandezza: non vedono il punto esatto in cui cominciano le fessure.</p>
<h3>Passo 5. Limiti</h3>
<p>I tramezzi soffrono solo la freccia che arriva dopo di loro. Si toglie quella immediata di peso proprio e g_{1}, p = ${F(D1.p.first, 2)} kN/m: ${F(D1.first.v, 2)} mm. La viscosità maturata prima non si toglie, a favore di sicurezza. Le tensioni si calcolano come nella parte 7, con n = 15.</p>
${table(['Controllo', 'Valore', 'Limite', 'Riferimento', 'Esito'], [['Freccia a lungo termine', `${F(D1.end.v, 1)} mm`, '6000/250 = 24,0 mm', 'C4.1.2.2.2', ok(D1.end.v, 24)], ['Freccia dopo i tramezzi, se ci sono', `${F(D1.end.v, 2)} − ${F(D1.first.v, 2)} = ${F(D1.after, 2)} mm`, '6000/500 = 12,0 mm', 'C4.1.2.2.2', ok(D1.after, 12)], ['Acciaio, rara', `${F(D1.ss, 1)} MPa`, '0,8·450 = 360,0 MPa', 'NTC [4.1.17]', ok(D1.ss, 360)]])}
<p>L'ultimo controllo serve perché tutto il conto è elastico: se l'acciaio supera il limite la freccia vera è più grande di quella calcolata.</p>
<h3>Passo 6. La stessa trave con due incastri</h3>
<p>È l'esempio del programma: g_{1} = 12, g_{2} = 9, q = 17 kN/m, quindi rara ${F(D2.p.rare, 2)} e quasi permanente ${F(D2.p.qp, 2)} kN/m. Il momento d'incastro X non si ricava dal solo equilibrio: è quello che lascia l'estremo senza rotazione, e dipende da dove la trave è fessurata.</p>
${f(`M(x) = X + p·x·(L − x)/2,      X si cerca per tentativi finché   ∫ χ(x)·dx = 0   da 0 a L/2`, `f = −∫ χ(x)·(L/2 − x)·dx   da 0 a L/2`)}
${table(['', 'X [kNm]', '−p·L²/12, senza fessure', 'M in mezzeria [kNm]', 'freccia [mm]'], [['Rara, apre le fessure', D2.rare, 0], ['Quasi permanente, subito', D2.now, 1], ['Quasi permanente, lungo termine', D2.end, 1]].map(([t, q, w]) => [t, `<b>${km(q.X)}</b>`, km((-q.load * 36e6) / 12), km(q.mid), w ? `<b>${F(q.v, 2)}</b>` : '–']))}
<div class="mid" style="width:78%;margin:0 auto">${chart(cmp.Y[1], 760, 400)}</div>
<p>Freccia ${F(D2.end.v, 1)} ≤ 24,0 mm; dopo i tramezzi ${F(D2.after, 1)} ≤ 12,0 mm; acciaio in combinazione rara, all'incastro, ${F(D2.ss, 0)} ≤ 360 MPa: verificato.</p>
<p><b>Che cosa non comprende.</b> Il carico è uniforme su tutta la luce e le barre sono le stesse da un estremo all'altro. Non ci sono carichi concentrati, controfreccia e vibrazioni. L'incastro perfetto è raro: se il nodo ruota la freccia è maggiore. Per lo sbalzo il limite è riferito alla sua lunghezza; una spunta usa il doppio.</p>`;

const s11 = `<h2>11. Scelte di calcolo, limiti e avvertenza</h2>
<p>Un altro programma può dare numeri un po' diversi senza che uno dei due sbagli. Di solito dipende da queste scelte.</p>
<ul><li><b>Area delle barre</b> tolta dal calcestruzzo compresso, allo SLU. Senza toglierla M_{Rd} sale leggermente.</li><li><b>Modulo dell'acciaio:</b> 200000 MPa allo SLU, 210000 MPa in esercizio.</li><li><b>n = 15</b> per le tensioni; E_{s}/E_{cm} = ${F(M.ne, 2)} per la formazione delle fessure e per ε_{sm}.</li><li><b>Eccentricità minima dei pilastri:</b> tre casi separati, vale il peggiore. Chi la somma al momento scritto trova coefficienti più alti.</li><li><b>Momento con il taglio:</b> dipende dalla scelta fatta per ogni combinazione, momento massimo dell'elemento o sezione intermedia.</li><li><b>Soglia di fessurazione:</b> f_{ctm}/1,2 per le fessure, f_{ctm} per la curvatura.</li><li><b>Copriferro netto</b> misurato fino alla staffa: chi chiede il centro della barra deve scrivere 52 mm, non 35.</li></ul>
<h3>Che cosa questo documento non copre</h3>
<ul><li><b>In via di sviluppo, quindi non verificati dal programma:</b> torsione, snellezza e secondo ordine, verifiche di duttilità, confinamento con le staffe, zone sismiche, gerarchia delle resistenze, strutture esistenti, precompressione e pali.</li><li><b>«Progetta armatura»:</b> prova molte disposizioni di barre e ricontrolla ognuna con questi stessi conti.</li><li><b>Altre forme di sezione:</b> ipotesi e materiali sono gli stessi, cambia la geometria.</li><li><b>Altri materiali e ambienti:</b> cambiano i numeri di partenza, non i passaggi. Oltre C50/60 cambiano anche le deformazioni limite del calcestruzzo.</li></ul>
<div class="box"><b>Avvertenza.</b>${NOTICE.map(([a, b]) => `<p><b>${a}.</b> ${b}</p>`).join('')}</div>
<p>MConcrete è un progetto indipendente. NTC 2018: D.M. 17 gennaio 2018. Circolare: C.S.LL.PP. n. 7 del 21 gennaio 2019. I valori della UNI EN 1992-1-1 sono indicati dove le NTC rimandano a norme di comprovata validità.</p>`;

const groups = [...new Set(cmp.rows.map((q) => q[0]))], err = (a, b) => Math.abs(a / b - 1) * 100, worst = Math.max(...cmp.rows.map((q) => err(q[2], q[3])));
const s12 = `<h2 class="pg">12. Conti a mano e programma a confronto</h2>
<p>La colonna «A mano» viene dalle formule di questo documento. La colonna «MConcrete» è il risultato del programma, versione ${V}, sugli stessi dati. Sono due calcoli scritti separatamente: quello a mano non usa il motore del programma. Lo scarto più grande sulle ${cmp.rows.length} grandezze è ${worst < 0.001 ? 'minore dello 0,001%' : `${F(worst, 3)}%`}. Il confronto è anche una prova automatica: se una versione futura cambia uno di questi numeri, la prova fallisce.</p>
${[[[groups[0], groups[1]], [groups[2], groups[3]]], [[groups[6]], [groups[4], groups[5]]]].map((pair) => `<div class="duo cmp">${pair.map((g) => `<div>${g.map((k) => `<h3>${k}</h3>${table(['Grandezza', 'A mano', 'MConcrete', ''], cmp.rows.filter((q) => q[0] === k).map((q) => [q[1], F(q[2], q[5]), F(q[3], q[5]), q[4]]))}`).join('')}</div>`).join('')}</div>`).join('')}`;

const css = `@page{size:A4;margin:14mm 16mm 16mm;@bottom-right{content:counter(page);font:9pt "Segoe UI";color:#666}@bottom-left{content:"MConcrete ${V} – Calcoli svolti";font:9pt "Segoe UI";color:#666}}
*{box-sizing:border-box}body{margin:0;font:9.4pt/1.42 "Segoe UI",sans-serif;color:#1b1d20}h1{font:700 25pt/1.1 Bahnschrift,"Segoe UI";margin:0 0 4pt}.logo{display:block;height:40pt;margin:0 0 12pt}.lead{font-size:10.6pt}
h2{font:700 14.5pt/1.2 Bahnschrift,"Segoe UI";margin:14pt 0 5pt;break-after:avoid;border-bottom:1.6pt solid #ff6a13;padding-bottom:2pt}h2.pg{break-before:page;margin-top:0}h3{font:600 10.8pt/1.3 "Segoe UI";margin:9pt 0 3pt;break-after:avoid}p{margin:0 0 5pt}ul{margin:0 0 6pt;padding-left:15pt}li{margin:0 0 2.5pt}
.ref{font:400 8pt "Segoe UI";color:#5b6067;white-space:nowrap}.f{margin:3pt 0 7pt;padding:4pt 8pt;background:#f6f4f1;border-left:2pt solid #ff6a13;break-inside:avoid;font:10pt/1.55 Cambria,"Cambria Math",serif}.f p{margin:0;white-space:pre-wrap}.f .ref{margin-left:6pt}
sub,sup{font-size:70%;line-height:0}table{width:100%;border-collapse:collapse;margin:3pt 0 8pt}td,th{text-align:left;vertical-align:top;padding:2.7pt 6pt 2.7pt 0;border-bottom:.6pt solid #d5d7da}th{font-weight:600;font-size:8.4pt;vertical-align:bottom}tr{break-inside:avoid}thead{display:table-header-group}.num{break-inside:avoid;font-size:8.8pt;font-variant-numeric:tabular-nums}.num td:first-child{font-weight:600}.sum td{font-weight:700;border-top:1pt solid #1b1d20}
.lim{break-inside:avoid}.lim td:nth-child(2){font-size:8pt;color:#5b6067;width:21%}.lim td:first-child{width:18%}.lim td:nth-child(4),.lim td:nth-child(5){white-space:nowrap}.idx td{border:0;padding:1.5pt 6pt 1.5pt 0}.idx td:nth-child(odd){width:12pt;font-weight:700;color:#c2480a}
.box{border:.8pt solid #1b1d20;padding:6pt 9pt;margin:6pt 0;break-inside:avoid}.box ul{margin:3pt 0 0}.box p{margin:3pt 0 0}.ok{color:#1a7a3c;font-weight:600}.ko{color:#b3261e}
.two,.side,.duo{display:flex;gap:14pt;break-inside:avoid}.two>*,.duo>*{flex:1;min-width:0}.side{align-items:center}.side>:last-child{flex:1;min-width:0}.side>:first-child{flex:none}.duo{align-items:flex-start}.mid{text-align:center;break-inside:avoid}svg{display:block;max-width:100%;margin:2pt auto}.duo .num{font-size:8pt}.duo:not(.cmp) td{padding-top:1.1pt;padding-bottom:1.1pt}.cmp td{padding-right:4pt}.cmp td:first-child{font-weight:400;width:54%}.cmp td:last-child{white-space:nowrap}.cmp th{white-space:nowrap}p:has(+.side),p:has(+.mid),p:has(+.f),p:has(+table){break-after:avoid}.cmp h3{margin-top:4pt}`;
// numeri da cinque cifre in su con il punto delle migliaia, e niente a capo fra numero, unita' e segno di uguale
const plain = (t) => t.split(/(<div class="f">[\s\S]*?<\/div>|<svg[\s\S]*?<\/svg>)/).map((q) => (q.startsWith('<svg') ? q : (q.startsWith('<div class="f"') ? q : q.replace(/ (=|≤|≥) /g, '\u00a0$1\u00a0')).replace(/(\d) (mm|cm|MPa|kNm|kN|1\/m)/g, '$1\u00a0$2').replace(/(?<![\d.,\w])\d{5,7}(?!\d|\w)/g, (v) => F(+v, 0)))).join('');
const mark = (t) => plain(t).replace(/_\{([^}]*)\}/g, '<sub>$1</sub>').replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>');
fs.writeFileSync(path.join(here, 'calcoli.html'), `<!DOCTYPE html>\n<!-- Scritto da calcoli.mjs: non modificare a mano. PDF: msedge --headless=new --no-pdf-header-footer --print-to-pdf="Calcoli svolti MConcrete.pdf" calcoli.html -->\n<html lang="it"><head><meta charset="utf-8"><title>Calcoli svolti da MConcrete ${V}</title><style>${css}</style></head><body>\n${mark([head, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12].join('\n'))}\n</body></html>\n`);
console.log('calcoli.html scritto, scarto massimo', worst.toExponential(1) + '%');
