// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Avviso di aggiornamento: chiede a GitHub le versioni pubblicate e mostra un riquadro con le novita'.
// All'avvio e in silenzio: senza rete, o se GitHub non risponde, il programma va avanti come sempre.

import { h } from './vdom.js';
import { S, redraw, setPrefs } from './store.js';
import { btn, toast } from './controls.js';
import { API, PAGE, updateFrom } from '../app/update.js';

export const current = () => { const m = document.querySelector('meta[name="generator"]'), v = m && /(\d+\.\d+\.\d+)/.exec(m.content); return v ? v[1] : ''; };
let busy = false;

/** Con `asked` risponde sempre (pulsante «Controlla ora»); altrimenti compare solo se c'e' qualcosa di nuovo da dire. */
export async function checkUpdates(asked = false) {
  if (busy || (!asked && (!S.prefs.updates || navigator.onLine === false))) return;
  busy = true; const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(API, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status));
    const u = updateFrom(await r.json(), current());
    if (u && (asked || S.prefs.skip !== u.v)) { S.update = u; if (asked) S.dialog = null; redraw(); } else if (asked) toast(`Hai già l’ultima versione, la ${current()}.`);
  } catch { if (asked) toast('Controllo non riuscito: verifica la connessione e riprova più tardi.', { error: true }); } finally { clearTimeout(timer); busy = false; }
}

const close = () => { S.update = null; redraw(); };
const page = (o, t) => h('a', { ...o, href: PAGE, target: '_blank', rel: 'noopener noreferrer' }, t);
export function UpdateCard() {
  const u = S.update; if (!u) return null; const many = u.items.length > 1;
  const body = (L) => { const li = L.filter((r) => r.li), p = L.filter((r) => !r.li); return [p.map((r) => h('p', null, r.t)), li.length ? h('ul', null, li.map((r) => h('li', null, r.t))) : null]; };
  return h('section', { class: 'upd', key: 'upd', role: 'status', 'aria-label': 'Aggiornamento disponibile' },
    h('h2', null, `È uscito MConcrete ${u.v}`), h('p', { class: 'hint' }, `Tu hai la versione ${current()}.`),
    h('div', { class: 'upd-b' }, u.items.map((it) => [many ? h('h3', null, `Novità della ${it.v}`) : it.lines.length ? h('h3', null, 'Novità') : null, it.lines.length ? body(it.lines) : many ? h('p', null, 'Le novità sono nella pagina della versione.') : null])),
    h('div', { class: 'upd-f' }, u.zip ? h('a', { class: 'btn primary', href: u.zip, rel: 'noreferrer' }, `Scarica la ${u.v}`) : page({ class: 'btn primary' }, 'Vai al download'),
      btn('Più tardi', close), h('button', { type: 'button', class: 'link', onclick: () => { setPrefs((p) => { p.skip = u.v; }); close(); } }, 'Ignora questa versione')),
    h('div', { class: 'upd-s' }, h('h3', null, 'Come si aggiorna'),
      h('ol', null, h('li', null, u.zip ? 'Scarica il file con il pulsante qui sopra.' : 'Scarica lo zip dalla pagina della versione.'), h('li', null, 'Chiudi MConcrete.'), h('li', null, 'Estrai lo zip nella cartella di prima e scegli «Sostituisci i file».')),
      h('p', { class: 'hint' }, 'Preferenze e salvataggio automatico restano.', u.zip ? [' Se il download non parte, ', page({}, 'apri la pagina della versione'), '.'] : null)));
}
