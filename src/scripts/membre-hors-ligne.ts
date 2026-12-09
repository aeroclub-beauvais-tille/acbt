// Documents « hors ligne » choisis un par un (onglets Avions et Préparer de l'espace membre).
// Chaque document du club ou d'un avion porte une petite icône : la toucher garde le fichier sur cet appareil,
// la toucher de nouveau le retire. Le choix est propre à chaque appareil (localStorage + cache du navigateur).
// Quand le document est remplacé (nouvelle version du site, nouveau dépôt depuis l'appli), la copie est mise à jour toute seule.
// Le service worker (src/pages/sw-membre.js.ts) sert ces copies en priorité, même sans réseau.

export const CACHE_CHOISIS = 'acbt-membre-choisis';
const CLE = 'acbt-hors-ligne';

type Choix = { url: string; titre: string; taille?: number };
const lireChoix = (): Record<string, Choix> => { try { return JSON.parse(localStorage.getItem(CLE) || '{}') || {}; } catch { return {}; } };
const ecrireChoix = (c: Record<string, Choix>) => { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* plein ou privé */ } };

// Adresse sans domaine (clé du cache, la même que celle utilisée par le service worker)
const chemin = (href: string) => { const u = new URL(href, location.href); return u.pathname + u.search; };

/** Fichiers du site avec leur empreinte (?v=…) : une nouvelle empreinte = document remplacé. */
let VERSIONS: Record<string, string> = {};
const versionDe = (href: string) => {
  const u = new URL(href, location.href);
  if (u.origin !== location.origin) return '';
  return VERSIONS[u.pathname] || u.pathname + u.search;
};

/** Seuls les fichiers rangés par le club se gardent (pas les liens vers d'autres sites). */
const gardable = (a: HTMLAnchorElement) => {
  const h = a.getAttribute('href');
  if (!h) return false;
  const u = new URL(h, location.href);
  if (u.origin !== location.origin) return false;
  return /\/uploads\/membre\//.test(u.pathname) || /\/membre\/api\/documents(-club)?\/[^/]+$/.test(u.pathname);
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Identité stable d'un document : elle ne change pas quand le document est remplacé. */
function identite(a: HTMLAnchorElement): string | null {
  if (a.classList.contains('dc')) return a.dataset.cle ? `club:${a.dataset.cle}` : null;
  const fiche = a.closest<HTMLElement>('[data-ims]');
  if (!fiche) return null;
  const im = fiche.dataset.ims;
  // Document de vol : sa place (certificat, assurance, manuel de vol…) ; autre document : son nom dans la fiche
  if (a.dataset.place) return `av:${im}:${a.dataset.place}`;
  const nom = a.querySelector('strong')?.textContent || '';
  return nom ? `av:${im}:t:${norm(nom)}` : null;
}

const titreDe = (a: HTMLAnchorElement) => {
  const t = (a.querySelector('strong, .dc-x b')?.textContent || 'Document').trim();
  const im = a.closest<HTMLElement>('[data-ims]')?.dataset.ims;
  return im && !t.includes(im) ? `${t} ${im}` : t;
};

const ICONE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/></svg>';
const ICONE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="none"/><path d="M7.8 12.3l2.8 2.8 5.6-5.8" stroke="#fff"/></svg>';
const ICONE_ATTENTE = '<svg class="hl-tourne" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>';

type Etat = 'off' | 'on' | 'attente';
function montrer(b: HTMLButtonElement, etat: Etat, titre: string) {
  if (b.dataset.etat === etat && b.dataset.titre === titre) return;
  b.dataset.etat = etat; b.dataset.titre = titre;
  b.innerHTML = etat === 'on' ? ICONE_ON : etat === 'attente' ? ICONE_ATTENTE : ICONE_OFF;
  const lib = etat === 'on' ? `${titre} : disponible hors ligne. Toucher pour le retirer de cet appareil`
    : etat === 'attente' ? `${titre} : téléchargement en cours` : `Garder ${titre} hors ligne sur cet appareil`;
  b.setAttribute('aria-label', lib);
  b.title = etat === 'on' ? 'Disponible hors ligne' : etat === 'attente' ? 'Téléchargement…' : 'Garder hors ligne';
  b.setAttribute('aria-pressed', String(etat === 'on'));
}

const enCours = new Set<string>();

function liens(): HTMLAnchorElement[] {
  const l: HTMLAnchorElement[] = [];
  document.querySelectorAll<HTMLAnchorElement>('#fiches a.doc[href]').forEach((a) => { if (!a.closest('.histo')) l.push(a); });
  document.querySelectorAll<HTMLAnchorElement>('#docs-club a.dc[href]').forEach((a) => l.push(a));
  return l.filter(gardable);
}

/** Pose (ou remet à jour) l'icône sur chaque document. */
function decorer() {
  const choix = lireChoix();
  // Un document qui n'est plus gardable (ex. ligne copiée) perd son icône
  document.querySelectorAll<HTMLButtonElement>('#fiches .hl, #docs-club .hl').forEach((b) => {
    const a = b.closest<HTMLAnchorElement>('a');
    if (!a || !gardable(a) || a.closest('.histo')) b.remove();
  });
  for (const a of liens()) {
    const id = identite(a);
    if (!id) continue;
    a.dataset.hl = id;
    let b = a.querySelector<HTMLButtonElement>(':scope > .hl');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'hl';
      a.append(b);
    }
    const etat: Etat = enCours.has(id) ? 'attente' : choix[id] ? 'on' : 'off';
    montrer(b, etat, titreDe(a));
  }
}

function majBoutons(id: string) {
  const choix = lireChoix();
  document.querySelectorAll<HTMLAnchorElement>(`a[data-hl="${CSS.escape(id)}"]`).forEach((a) => {
    const b = a.querySelector<HTMLButtonElement>(':scope > .hl');
    if (b) montrer(b, enCours.has(id) ? 'attente' : choix[id] ? 'on' : 'off', titreDe(a));
  });
}

/** Télécharge le fichier et le range dans le cache « choisis » (copie complète, sans redirection). */
async function telecharger(href: string): Promise<{ cle: string; taille: number }> {
  const cle = versionDe(href);
  const rep = await fetch(cle, { credentials: 'same-origin', cache: 'no-store', headers: { 'X-Acbt-Hors-Ligne': '1' } });
  const type = rep.headers.get('content-type') || '';
  // Session expirée : le serveur renvoie la page de connexion au lieu du fichier
  if (!rep.ok || type.includes('text/html')) throw new Error('refus');
  const corps = await rep.blob();
  const entetes = new Headers({ 'Content-Type': type || 'application/pdf' });
  const disp = rep.headers.get('content-disposition');
  if (disp) entetes.set('Content-Disposition', disp);
  const cache = await caches.open(CACHE_CHOISIS);
  await cache.put(cle, new Response(corps, { status: 200, headers: entetes }));
  // Si le fichier a été obtenu par redirection (document du site ajouté à un avion), on le range aussi à son adresse finale
  if (rep.redirected && rep.url) { const fin = chemin(rep.url); if (fin !== cle) await cache.put(versionDe(fin), new Response(corps, { status: 200, headers: entetes })); }
  return { cle, taille: corps.size };
}

async function oublierFichier(url: string) {
  try { await (await caches.open(CACHE_CHOISIS)).delete(url); } catch { /* rien */ }
  // Ancienne copie faite à l'ouverture (versions précédentes de l'appli) : effacée aussi
  try { for (const n of await caches.keys()) { const c = await caches.open(n); await c.delete(url, { ignoreSearch: true }); } } catch { /* rien */ }
}

const mo = (n?: number) => (!n ? '' : n < 1e6 ? ` (${Math.max(1, Math.round(n / 1e3))} ko)` : ` (${(n / 1e6).toFixed(1).replace('.', ',')} Mo)`);

function bulle(texte: string) {
  document.querySelector('.hl-bulle')?.remove();
  const b = document.createElement('div');
  b.className = 'hl-bulle';
  b.setAttribute('role', 'status');
  b.textContent = texte;
  document.body.append(b);
  setTimeout(() => b.remove(), 3800);
}

async function basculer(a: HTMLAnchorElement) {
  const id = a.dataset.hl;
  const href = a.getAttribute('href');
  if (!id || !href || enCours.has(id)) return;
  const choix = lireChoix();
  const titre = titreDe(a);
  if (choix[id]) {
    const ancien = choix[id];
    delete choix[id];
    ecrireChoix(choix);
    await oublierFichier(ancien.url);
    majBoutons(id);
    bulle(`${titre} n'est plus gardé hors ligne.`);
    return;
  }
  enCours.add(id); majBoutons(id);
  document.body.dataset.telechargement = 'oui';
  try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
  try {
    const { cle, taille } = await telecharger(href);
    const c = lireChoix();
    c[id] = { url: cle, titre, taille };
    ecrireChoix(c);
    bulle(`${titre} est disponible hors ligne${mo(taille)}.`);
  } catch {
    bulle(navigator.onLine ? `${titre} n'a pas pu être téléchargé. Réessayez dans un instant.` : 'Pas de réseau : reconnectez-vous pour garder ce document hors ligne.');
  } finally {
    enCours.delete(id);
    delete document.body.dataset.telechargement;
    majBoutons(id);
  }
}

/**
 * Met les copies à jour : document remplacé → nouvelle version téléchargée, ancienne effacée.
 * Un document qui n'existe plus est oublié, mais seulement une fois la liste à jour reçue du serveur.
 */
let synchro = false;
async function synchroniser() {
  if (synchro || !navigator.onLine) return;
  synchro = true;
  try {
    const choix = lireChoix();
    const cache = await caches.open(CACHE_CHOISIS);
    const majs: Record<string, Choix | null> = {};
    for (const [id, c] of Object.entries(choix)) {
      if (enCours.has(id)) continue;
      const a = document.querySelector<HTMLAnchorElement>(`a[data-hl="${CSS.escape(id)}"]`);
      if (!a) {
        const famille = id.startsWith('club:') ? 'docsClub' : 'docsAvions';
        if (document.body.dataset[famille] === 'ok') { await cache.delete(c.url); majs[id] = null; }
        continue;
      }
      const cible = versionDe(a.getAttribute('href') || '');
      if (cible === c.url && (await cache.match(cible))) continue;
      enCours.add(id); majBoutons(id);
      try {
        const { cle, taille } = await telecharger(cible);
        if (c.url !== cle) await cache.delete(c.url);
        majs[id] = { url: cle, titre: titreDe(a), taille };
      } catch { /* on réessaiera au prochain passage */ }
      enCours.delete(id); majBoutons(id);
    }
    if (Object.keys(majs).length) {
      // La personne a pu toucher une icône pendant ce temps : on part de ses choix actuels
      const actuel = lireChoix();
      for (const [id, m] of Object.entries(majs)) {
        if (!actuel[id]) continue;
        if (m) actuel[id] = m; else delete actuel[id];
      }
      ecrireChoix(actuel);
    }
  } finally { synchro = false; }
}

export async function oublierTout() {
  try { localStorage.removeItem(CLE); } catch { /* rien */ }
  try { await caches.delete(CACHE_CHOISIS); } catch { /* rien */ }
}

export function horsLigneChoisis() {
  if (!('caches' in window)) return;
  try { VERSIONS = Object.fromEntries((JSON.parse(document.getElementById('docs-versions')?.textContent || '[]') as string[]).map((f) => [f.split('?')[0], f])); } catch { VERSIONS = {}; }
  // L'icône est dans le lien : la toucher ne doit pas ouvrir le document
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.hl');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.closest<HTMLAnchorElement>('a');
    if (a) basculer(a);
  }, true);
  let attente = 0;
  const passer = () => { clearTimeout(attente); attente = window.setTimeout(() => { decorer(); synchroniser(); }, 150); };
  passer();
  document.addEventListener('docs-maj', passer);
  document.addEventListener('docs-club-maj', passer);
  addEventListener('online', passer);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') passer(); });
}

/** Documents gardés sur cet appareil (onglet Compte › Hors ligne). */
export const listeHorsLigne = () => Object.entries(lireChoix()).map(([id, c]) => ({ id, ...c }));

/** Retire un document gardé (depuis Compte › Hors ligne) ; l'icône du document repasse en flèche. */
export async function retirerHorsLigne(id: string) {
  const choix = lireChoix();
  const c = choix[id];
  if (!c) return;
  delete choix[id];
  ecrireChoix(choix);
  await oublierFichier(c.url);
  majBoutons(id);
}
