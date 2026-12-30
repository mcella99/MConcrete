// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// I conti svolti a mano nel documento «Calcoli svolti» devono restare uguali ai risultati del programma.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../manuale/confronto.mjs';

test('calcoli svolti a mano e programma danno gli stessi numeri', () => {
  const { rows } = compare(); assert.equal(rows.length, 105);
  for (const [g, name, hand, prog] of rows) assert.ok(Number.isFinite(hand) && Number.isFinite(prog) && Math.abs(hand - prog) <= 1e-3 * Math.abs(prog), `${g}, ${name}: a mano ${hand}, programma ${prog}`);
});
