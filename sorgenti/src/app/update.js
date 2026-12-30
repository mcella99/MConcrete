// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Avviso di aggiornamento: confronta la versione in uso con quelle pubblicate su GitHub.
// Qui solo la logica, senza rete. Si legge e basta: nessun dato del progetto esce dal computer.

export const REPO = 'mconcrete-app/MConcrete';
export const API = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
export const PAGE = `https://github.com/${REPO}/releases/latest`; // gli indirizzi si scrivono qui, mai presi dalla risposta

const parts = (v) => { const m = /^v?(\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?$/.exec(String(v ?? '').trim()); return m ? [+m[1], +m[2], +(m[3] || 0)] : null; };
/** Vero se la versione a viene dopo la b; falso se una delle due non si legge. */
export function newer(a, b) { const p = parts(a), q = parts(b); if (!p || !q) return false; for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] > q[i]; return false; }

const plain = (t) => t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
/** Le novita' scritte nel testo della versione, sotto il titolo «Novità»: righe di testo semplice, i punti elenco con `li`. */
export function news(body, max = 12) {
  const L = String(body ?? '').replace(/\r/g, '').split('\n'), at = L.findIndex((t) => /^#{1,4}\s*novit[aà]/i.test(t.trim())), out = []; if (at < 0) return out;
  let open = false;
  for (const raw of L.slice(at + 1)) {
    const t = raw.trim(); if (/^#{1,4}\s/.test(t)) break;
    if (!t) { open = false; continue; }
    const li = /^[-*]\s+/.test(t), x = plain(li ? t.replace(/^[-*]\s+/, '') : t); if (!x) continue;
    if (open && !li) out[out.length - 1].t += ' ' + x; else out.push({ li, t: x }); // le righe spezzate si riuniscono
    open = true;
  }
  return out.slice(0, max).map((r) => ({ ...r, t: r.t.length > 280 ? r.t.slice(0, 279) + '…' : r.t }));
}
/** Indirizzo dello zip di una versione, composto dal numero: solo se quella versione lo contiene davvero, altrimenti null. */
export function zipOf(r) {
  const p = parts(r?.tag_name); if (!p) return null; const v = p.join('.'), name = `MConcrete-${v}.zip`;
  return r.tag_name === `v${v}` && Array.isArray(r.assets) && r.assets.some((a) => a && a.name === name && a.state === 'uploaded') ? `https://github.com/${REPO}/releases/download/v${v}/${name}` : null;
}
/** Dalle versioni pubblicate, quelle piu' recenti di quella in uso: null se non ce ne sono. Bozze e versioni di prova non contano. */
export function updateFrom(list, current) {
  if (!Array.isArray(list)) return null;
  const items = list.filter((r) => r && !r.draft && !r.prerelease && newer(r.tag_name, current)).map((r) => ({ v: String(r.tag_name).trim().replace(/^v/, ''), lines: news(r.body), zip: zipOf(r) })).sort((a, b) => (newer(a.v, b.v) ? -1 : 1));
  return items.length ? { v: items[0].v, zip: items[0].zip, items: items.slice(0, 5) } : null;
}
