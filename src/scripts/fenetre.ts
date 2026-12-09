// Fenêtres de l'espace membres (à la place de confirm(), alert() et prompt() du navigateur, jugés laids par Hugo) :
// mêmes couleurs que l'appli, clair et sombre, feuille en bas sur téléphone et centrée sur tablette/PC.
//   await demander('Supprimer ce document ?', { ok: 'Supprimer', danger: true })  → true / false
//   await informer('Suppression impossible.')
//   await montrerLien('Copiez ce lien :', lien)
const STYLE = `
.fx { width: min(440px, 100vw); max-width: 100vw; margin: auto auto 0; border: 0; border-radius: 20px 20px 0 0; padding: 0; background: var(--surface, #fff); color: var(--ink, #0f1d33); box-shadow: 0 -10px 40px rgba(14,26,43,.25); font-family: var(--font, system-ui, sans-serif); }
@media (min-width: 600px) { .fx { margin: auto; border-radius: 20px; } }
.fx::backdrop { background: rgba(14,26,43,.5); }
.fx-c { padding: 22px 20px 6px; }
.fx-t { margin: 0 0 8px; font-size: 1.15rem; font-weight: 800; letter-spacing: -.01em; }
.fx-m { margin: 0; color: var(--ink-2, #33415c); font-size: 1rem; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.fx-l { width: 100%; box-sizing: border-box; margin-top: 12px; border: 1px solid var(--line, #d8dee8); border-radius: 12px; padding: 10px 12px; font: inherit; font-size: .9rem; background: var(--surface-2, #f3f5f9); color: var(--ink, #0f1d33); }
.fx-p { display: grid; gap: 8px; padding: 16px 20px calc(16px + env(safe-area-inset-bottom, 0px)); }
.fx-p button { height: 50px; border: 0; border-radius: 12px; font: inherit; font-weight: 800; font-size: 1rem; cursor: pointer; }
.fx-ok { background: var(--navy, #0b2a5b); color: #fff; }
.fx-ok.fx-danger { background: var(--bad, #c4161c); }
.fx-non { height: 44px !important; background: none; color: var(--muted, #6b7a90); font-weight: 700 !important; }
`;

function ouvrir(message: string, o: { titre?: string; ok?: string; annuler?: string | null; danger?: boolean; lien?: string }): Promise<boolean> {
  if (!document.getElementById('fx-style')) {
    const s = document.createElement('style');
    s.id = 'fx-style'; s.textContent = STYLE;
    document.head.append(s);
  }
  return new Promise((fin) => {
    const d = document.createElement('dialog');
    d.className = 'fx';
    // Première ligne d'un long message = titre ; le reste en dessous
    let titre = o.titre ?? '';
    let texte = message;
    if (!titre) {
      const [a, ...b] = message.split(/\n\s*\n/);
      const q = message.search(/\?\s/); // « Question ? Précision. » : la question en titre
      if (b.length) { titre = a; texte = b.join('\n\n'); }
      else if (q > 0) { titre = message.slice(0, q + 1).trim(); texte = message.slice(q + 1).trim(); }
      else if (message.length < 90) { titre = message; texte = ''; }
    }
    const c = document.createElement('div'); c.className = 'fx-c';
    if (titre) { const h = document.createElement('h3'); h.className = 'fx-t'; h.textContent = titre; c.append(h); }
    if (texte) { const p = document.createElement('p'); p.className = 'fx-m'; p.textContent = texte; c.append(p); }
    if (o.lien) { const i = document.createElement('input'); i.className = 'fx-l'; i.readOnly = true; i.value = o.lien; i.addEventListener('focus', () => i.select()); c.append(i); }
    const p = document.createElement('div'); p.className = 'fx-p';
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = `fx-ok${o.danger ? ' fx-danger' : ''}`; ok.textContent = o.ok || 'OK';
    p.append(ok);
    let non: HTMLButtonElement | null = null;
    if (o.annuler !== null) { non = document.createElement('button'); non.type = 'button'; non.className = 'fx-non'; non.textContent = o.annuler || 'Annuler'; p.append(non); }
    d.append(c, p);
    document.body.append(d);
    let rep = false;
    const fermer = (v: boolean) => { rep = v; d.close(); };
    ok.addEventListener('click', () => fermer(true));
    non?.addEventListener('click', () => fermer(false));
    d.addEventListener('click', (e) => { if (e.target === d) fermer(false); });
    d.addEventListener('close', () => { d.remove(); fin(rep); });
    d.showModal();
    (o.lien ? c.querySelector<HTMLInputElement>('.fx-l') : ok)?.focus();
  });
}

/** Question oui / non (remplace confirm). */
export const demander = (message: string, o: { titre?: string; ok?: string; annuler?: string; danger?: boolean } = {}) =>
  ouvrir(message, { ok: o.ok || 'Confirmer', ...o });

/** Simple information (remplace alert). */
export const informer = (message: string, titre?: string) => ouvrir(message, { titre, ok: 'OK', annuler: null }).then(() => undefined);

/** Lien à copier à la main (remplace prompt). */
export const montrerLien = (message: string, lien: string) => ouvrir(message, { lien, ok: 'Fermer', annuler: null }).then(() => undefined);
