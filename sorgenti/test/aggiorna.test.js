// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Avviso di aggiornamento: confronto delle versioni e lettura delle novita'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { API, PAGE, REPO, newer, news, updateFrom, zipOf } from '../src/app/update.js';

const rel = (tag_name, body = '', o = {}) => ({ tag_name, body, draft: false, prerelease: false, ...o });

test('confronto delle versioni', () => {
  for (const [a, b, r] of [['1.10.0', '1.9.1', true], ['v1.10.0', '1.9.1', true], ['1.9.1', '1.9.1', false], ['1.9.0', '1.9.1', false], ['2.0', '1.99.9', true], ['1.10.1', '1.10.0', true], ['1.9.1', '1.10.0', false]]) assert.equal(newer(a, b), r, `${a} ${b}`);
  for (const bad of ['', null, undefined, 'ultima', '1', '1.2.3.4', '1.2.x', '1.2.3-beta', {}]) { assert.equal(newer(bad, '1.0.0'), false); assert.equal(newer('9.0.0', bad), false); }
});

test('novità: solo la sezione giusta, testo semplice', () => {
  const t = 'Presentazione.\r\n\r\n## Novità\r\n\r\nPrima riga\r\nche continua.\r\n\r\n- **Colori** più [chiari](https://esempio.it)\r\n- <img src=x onerror=alert(1)>\r\n\r\n## Che cosa scaricare\r\n- altro';
  assert.deepEqual(news(t), [{ li: false, t: 'Prima riga che continua.' }, { li: true, t: 'Colori più chiari' }, { li: true, t: '<img src=x onerror=alert(1)>' }]);
  assert.deepEqual(news('senza titolo'), []); assert.deepEqual(news(null), []);
  const long = news('## Novità\n' + Array.from({ length: 40 }, () => '- ' + 'a'.repeat(900)).join('\n')); assert.equal(long.length, 12); assert.equal(long[0].t.length, 280);
});

test('versioni pubblicate: contano solo quelle più recenti, senza bozze e prove', () => {
  const L = [rel('v1.10.0', '## Novità\n- b'), rel('v1.12.0', '## Novità\n- d'), rel('v1.11.0', ''), rel('v1.9.1'), rel('v3.0.0', '', { draft: true }), rel('v2.0.0', '', { prerelease: true }), null, rel('prova')];
  const u = updateFrom(L, '1.9.1'); assert.equal(u.v, '1.12.0'); assert.deepEqual(u.items.map((q) => q.v), ['1.12.0', '1.11.0', '1.10.0']); assert.deepEqual(u.items[1].lines, []);
  assert.equal(updateFrom(L, '1.12.0'), null); assert.equal(updateFrom([], '1.0.0'), null);
  for (const bad of [null, undefined, { message: 'Not Found' }, 'x']) assert.equal(updateFrom(bad, '1.0.0'), null);
  assert.equal(updateFrom(L, ''), null);
});

test('zip da scaricare: indirizzo composto dal numero, solo se il file esiste', () => {
  const file = (name, state = 'uploaded') => ({ name, state, browser_download_url: 'https://esempio.it/altro.exe' }), z = (v) => `https://github.com/${REPO}/releases/download/v${v}/MConcrete-${v}.zip`;
  assert.equal(zipOf(rel('v1.14.0', '', { assets: [file('altro.txt'), file('MConcrete-1.14.0.zip')] })), z('1.14.0'));
  for (const bad of [rel('v1.14.0'), rel('v1.14.0', '', { assets: [] }), rel('v1.14.0', '', { assets: 'x' }), rel('v1.14.0', '', { assets: [null, file('MConcrete-1.13.0.zip'), file('MConcrete-1.14.0.exe')] }), rel('v1.14.0', '', { assets: [file('MConcrete-1.14.0.zip', 'new')] }),
    rel('1.14.0', '', { assets: [file('MConcrete-1.14.0.zip')] }), rel('v1.14', '', { assets: [file('MConcrete-1.14.0.zip')] }), rel('v1.14.0/../x', '', { assets: [file('MConcrete-1.14.0.zip')] }), rel('prova'), null]) assert.equal(zipOf(bad), null);
  const L = [rel('v1.13.0', '', { assets: [file('MConcrete-1.13.0.zip')] }), rel('v1.14.0', '', { assets: [file('MConcrete-1.14.0.zip')] })];
  assert.equal(updateFrom(L, '1.12.0').zip, z('1.14.0')); assert.equal(updateFrom([L[0], rel('v1.14.0')], '1.12.0').zip, null); // mai lo zip di una versione piu' vecchia
});

test('gli indirizzi sono solo quelli di GitHub', () => {
  assert.match(REPO, /^[\w-]+\/MConcrete$/); assert.equal(new URL(API).origin, 'https://api.github.com'); assert.equal(new URL(PAGE).origin, 'https://github.com');
});
