// Fonctions de l'appli « Espace membre » côté téléphone : connexion, installation, documents hors ligne.
import { simulation, maaSimules, lvpSimule, etiquetteSimulation } from '../lib/simulation-alertes';
import { url } from '../lib/utils';
import { ephemeride, heureLocale } from '../lib/soleil';
import { rendreVent, lireMesure, ventStation, ligneTemperature, type Vent } from '../lib/vent';
import { trierNotam, proceduresNotam, ligneNotam, detailNotam, notamIndispo, sourceNotam, NOTAM_INFO, NOTAM_VIDE, type Notam, type Provenance } from '../lib/notam';
import { quiResa } from '../lib/noms-resa';
import { type Voisin } from '../lib/aero';
import { rendreVoisinsBruts } from '../lib/brut';

const CLE = 'acbt-membre';
const DOCS = 'acbt-membre-docs';

const lire = () => { try { return localStorage.getItem(CLE); } catch { return null; } };
const ecrire = (v: string | null) => { try { v ? localStorage.setItem(CLE, v) : localStorage.removeItem(CLE); } catch { /* navigation privée */ } };

export const estConnecte = () => !!lire();

/**
 * Connexion à l'espace membre.
 * - Sur Cloudflare, /api/connexion vérifie l'identifiant (adresse e-mail) et le mot de passe personnel,
 *   ou, sans identifiant, le mot de passe admin ou le mot de passe commun du club (tant qu'il est accepté).
 * - Tant qu'elle n'existe pas (maquette sur GitHub Pages), tout mot de passe est accepté.
 */
export type Refus = { minutes?: number };
export async function seConnecter(identifiant: string, motDePasse: string, robot = '', refus: Refus = {}): Promise<'ok' | 'refuse' | 'desactive' | 'identifiant' | 'robot' | 'trop' | 'maquette' | 'erreur'> {
  // Le mot de passe admin ouvre aussi l'appli : l'onglet Admin apparaît alors sur cet appareil
  try {
    const rep = await fetch(url('/api/connexion'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiant: identifiant.trim(), motDePasse, robot }),
      credentials: 'same-origin',
    });
    const corps = (rep.headers.get('content-type') || '').includes('json') ? await rep.json().catch(() => ({})) : null;
    if (rep.status === 429 && corps?.trop) { refus.minutes = corps.minutes; return 'trop'; }
    if (rep.status === 403 && corps?.robot) return 'robot';
    if (rep.status === 403 && corps?.desactive) return 'desactive';
    if (rep.status === 401) return corps?.identifiantRequis && !identifiant.trim() ? 'identifiant' : 'refuse';
    if (rep.ok && corps) {
      retenirConnexion(corps, identifiant, motDePasse);
      return 'ok';
    }
    if (rep.status >= 500) return 'erreur';
  } catch { /* pas de réseau ou pas de serveur */ }
  ecrire('maquette');
  return 'maquette';
}


/** Connexion réussie (mot de passe ou Face ID / empreinte) : l'appareil retient le compte, le rôle admin et le nom. */
export function retenirConnexion(corps: { admin?: boolean; cleAdmin?: string; compte?: boolean; prenom?: string; nom?: string }, identifiant = '', motDePasse = '') {
  ecrire('serveur');
  try {
    // Admin : mot de passe admin du site, ou clé propre à un compte « Administrateur »
    if (corps.admin) localStorage.setItem('acbt-admin-alertes', corps.cleAdmin || motDePasse.trim());
    else if (identifiant.trim()) localStorage.removeItem('acbt-admin-alertes');
    // Compte personnel : l'appli pourra proposer Face ID / empreinte (voir membre-compte.ts)
    if (corps.compte) localStorage.setItem('acbt-compte-perso', '1'); else localStorage.removeItem('acbt-compte-perso');
    localStorage.setItem('acbt-connecte-le', new Date().toISOString());
    if (corps.prenom || corps.nom) {
      const nom = `${corps.prenom || ''} ${corps.nom || ''}`.trim();
      localStorage.setItem('acbt-membre-nom', nom);
      // Perfs : le nom du pilote est déjà rempli (« Prénom NOM »), il reste modifiable dans Perfs
      localStorage.setItem('acbt-pilot', nom);
    } else localStorage.removeItem('acbt-membre-nom');
  } catch { /* navigation privée */ }
}

/** Le serveur a fermé la session (compte désactivé, mot de passe changé…) : l'appareil l'oublie aussi. */
export const oublierSession = () => ecrire(null);

export async function seDeconnecter() {
  ecrire(null);
  try { await caches.delete(DOCS); } catch { /* rien à effacer */ }
  // Documents gardés hors ligne par choix : effacés aussi (l'appareil est peut-être prêté)
  try { localStorage.removeItem('acbt-hors-ligne'); await caches.delete('acbt-membre-choisis'); } catch { /* rien à effacer */ }
  try { await fetch(url('/api/deconnexion'), { method: 'POST', credentials: 'same-origin' }); } catch { /* maquette */ }
  location.replace(url('/membre/connexion/'));
}

/**
 * Installe le service worker et garde l'appli à jour toute seule :
 * à chaque retour sur l'appli (et toutes les 30 min), on regarde si le site a changé ;
 * si oui, la nouvelle version s'installe et la page se recharge, sans rien désinstaller.
 * recharger = false (écran de connexion) : la nouvelle version s'installe sans recharger la page,
 * sinon la page se rechargeait au moment où l'on cliquait sur « Se connecter » et il fallait recommencer.
 */
export function enregistrer(recharger_ = true) {
  if (!('serviceWorker' in navigator)) return;
  const dejaActif = !!navigator.serviceWorker.controller;
  // Filet de sécurité : si la page affichée n'est pas la version en ligne (appli restée ouverte, ancien service worker…),
  // on la recharge, une seule fois par version.
  const aJour = async () => {
    const ici = document.documentElement.dataset.version;
    if (!ici || !navigator.onLine) return;
    try {
      const r = await fetch(url('/membre/api/version.txt'), { cache: 'no-store', credentials: 'same-origin' });
      const enLigne = r.ok && !r.redirected ? (await r.text()).trim() : '';
      if (!enLigne || enLigne === ici || sessionStorage.getItem('acbt-version-rechargee') === enLigne) return;
      if (document.activeElement?.matches('input, textarea') || document.body.dataset.telechargement === 'oui') return;
      sessionStorage.setItem('acbt-version-rechargee', enLigne);
      location.reload();
    } catch { /* hors ligne */ }
  };
  if (recharger_) aJour();
  // Deux portées pour le même service worker :
  // - /membre/ = l'appli installée : pages, mises à jour et notifications (Android les affiche alors avec le nom
  //   et le logo de l'appli, et non « Chrome », car la portée correspond à celle du manifeste) ;
  // - la racine : documents des pilotes (/uploads/membre/) ouverts hors ligne.
  const racine = navigator.serviceWorker.register(url('/sw-membre.js'), { scope: url('/'), updateViaCache: 'none' }).catch(() => null);
  navigator.serviceWorker.register(url('/sw-membre.js'), { scope: url('/membre/'), updateViaCache: 'none' }).then((reg) => {
    const verifier = () => { reg.update().catch(() => {}); racine.then((r) => r?.update().catch(() => {})); if (recharger_) aJour(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verifier(); });
    window.addEventListener('online', verifier);
    setInterval(verifier, 30 * 60 * 1000);
  }).catch(() => {});

  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!recharger_ || !dejaActif || recharge) return; // première installation : la page est déjà à jour
    const occupe = () => document.body.dataset.telechargement === 'oui' || document.activeElement?.matches('input, textarea');
    const recharger = () => { if (recharge) return; recharge = true; location.reload(); };
    if (document.visibilityState === 'hidden' || !occupe()) return recharger();
    // La personne est en train de taper ou de télécharger : on attend qu'elle ait fini
    const attendre = setInterval(() => { if (!occupe()) { clearInterval(attendre); recharger(); } }, 2000);
  });
}

export const estInstallee = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** Téléphone ou tablette : là, l'espace membres s'utilise en appli installée. */
export const mobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Doit-on d'abord proposer l'installation ? (mobile, pas déjà dans l'appli, pas choisi « continuer dans le navigateur » pour cette visite) */
export const installerAvant = () => {
  try { if (sessionStorage.getItem('acbt-navigateur')) return false; } catch { /* navigation privée */ }
  return mobile() && !estInstallee();
};
export const iphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Bouton « Installer l'appli » : invite du navigateur sur Android et ordinateur, explication sur iPhone. */
export function boutonInstaller(bouton: HTMLButtonElement | null, aide: HTMLElement | null) {
  if (!bouton || estInstallee()) return;
  let invite: (Event & { prompt: () => Promise<void> }) | null = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e as typeof invite; bouton.hidden = false; });
  window.addEventListener('appinstalled', () => { bouton.hidden = true; if (aide) aide.hidden = true; });
  if (iphone()) bouton.hidden = false;
  bouton.addEventListener('click', async () => {
    if (invite) { await invite.prompt(); invite = null; return; }
    if (aide) aide.hidden = !aide.hidden;
  });
}

/**
 * Badges de validité, recalculés dans le navigateur à chaque ouverture (justes même hors ligne).
 * Chaque badge porte data-fin (ISO), éventuellement data-debut. Pastille courte + échéance discrète.
 * Alimente aussi le bandeau « documents à renouveler » (les bulletins météo en sont exclus).
 */
export function badges(racine: ParentNode = document) {
  const PREAVIS = 30;
  const jour = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const auj = jour(new Date().toISOString());
  const midi = (d: string) => Date.parse(d + 'T12:00:00Z');
  const jours = (iso: string) => Math.round((midi(jour(iso)) - midi(auj)) / 86_400_000);
  const court = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit' });
  const alertes: { titre: string; code: string; date: string; vers?: string; im: string }[] = [];

  racine.querySelectorAll<HTMLElement>('.badge').forEach((b) => {
    const fin = b.dataset.fin;
    const debut = b.dataset.debut;
    let code = 'sans-fin', chip = 'Valide', ech = 'n’expire pas';
    if (debut && jours(debut) > 0) { code = 'a-venir'; chip = 'À venir'; ech = 'dès le ' + court(debut); }
    else if (fin) {
      const j = jours(fin);
      if (j < 0) { code = 'expire'; chip = 'Expiré'; ech = 'le ' + court(fin); }
      else if (j <= PREAVIS) { code = 'bientot'; chip = j === 0 ? 'Aujourd’hui' : `${j} j`; ech = 'jusqu’au ' + court(fin); }
      else { code = 'valide'; chip = 'Valide'; ech = 'jusqu’au ' + court(fin); }
    }
    b.dataset.code = code;
    b.textContent = chip;
    if (b.dataset.format === 'ligne') {
      // Ligne compacte (documents de vol) : la couleur de la ligne dit aussi l'état
      const l = b.closest<HTMLElement>('.doc');
      if (l) l.dataset.etat = code === 'sans-fin' ? 'valide' : code;
    }
    const e = b.parentElement?.querySelector<HTMLElement>('.ech');
    if (e) e.textContent = b.dataset.format === 'ligne' && code === 'sans-fin' ? 'sans échéance' : ech;
    // Un document remplacé (historique) n'est plus à renouveler : sa version en vigueur fait foi
    if ((code === 'expire' || code === 'bientot') && b.dataset.titre && !b.closest('.histo') && !alertes.some((a) => a.titre === b.dataset.titre))
      alertes.push({ titre: b.dataset.titre, code, date: fin ? 'jusqu’au ' + court(fin) : '', vers: b.dataset.vers, im: b.closest<HTMLElement>('[data-ims]')?.dataset.ims || '' });
  });

  const zone = racine.querySelector<HTMLElement>('#alerte-docs');
  if (zone) {
    const liste = zone.querySelector('[data-liste]');
    const vide = zone.querySelector<HTMLElement>('[data-vide]');
    const pleine = zone.querySelector<HTMLElement>('[data-pleine]');
    alertes.sort((a, b) => (a.code === b.code ? 0 : a.code === 'expire' ? -1 : 1));
    if (liste) liste.innerHTML = alertes
      .map((a) => `<li class="al al-${a.code}" data-vers="${a.vers || ''}" data-im="${a.im}"><span class="pt"></span><span class="al-t"><b>${a.titre}</b></span><span class="al-e">${a.date}</span></li>`)
      .join('');
    zone.dataset.n = String(alertes.length);
    if (vide) vide.hidden = alertes.length > 0;
    if (pleine) pleine.hidden = alertes.length === 0;
  }
}

/**
 * Bandeau d'alerte MAA (avertissement météo d'aérodrome) : bien visible dès qu'un bulletin est EN COURS,
 * c.-à-d. l'instant présent est entre debut et fin (horaires précis, en UTC). Un MAA terminé disparaît.
 * Chaque candidat porte .maa avec data-debut / data-fin (ISO) ; met aussi à jour les états « En cours / Terminé ».
 */
export function maa(racine: ParentNode = document) {
  const now = Date.now();
  let visibles = 0;
  racine.querySelectorAll<HTMLElement>('[data-maa]').forEach((el) => {
    const d = Date.parse(el.dataset.debut || '');
    const f = Date.parse(el.dataset.fin || '');
    const enCours = !isNaN(d) && !isNaN(f) && now >= d && now <= f;
    const aVenir = !isNaN(d) && now < d;
    el.dataset.etat = enCours ? 'en-cours' : aVenir ? 'a-venir' : 'passe';
    const titre = el.querySelector<HTMLElement>('[data-maa-titre]');
    if (titre) titre.textContent = enCours ? 'Alerte météo en cours' : aVenir ? 'Alerte météo à venir' : 'Alerte météo terminée';
    const chip = el.querySelector<HTMLElement>('[data-maa-etat]');
    if (chip) chip.textContent = enCours ? 'En cours' : aVenir ? 'À venir' : 'Terminé';
    const montrer = enCours || aVenir; // rouge si en cours, orange si à venir ; masqué une fois terminé
    if (el.classList.contains('maa-banniere')) { el.hidden = !montrer; if (montrer) visibles++; }
  });
  const zone = racine.querySelector<HTMLElement>('#maa-zone');
  if (zone) zone.hidden = visibles === 0;
  // Rien en cours ni à venir : on le dit clairement, au-dessus du METAR.
  majRien();
}

/* SNOWTAM en vigueur (saison d'hiver seulement, comme la TV) : lu dans les NOTAM */
let snowActif = false;
const hiver = () => { const m = new Date().getMonth() + 1; return m >= 11 || m <= 3; };
/* Bandeau vert quand il n'y a ni MAA (ni SNOWTAM l'hiver) en cours ou à venir : même texte que la TV */
function majRien() {
  const rien = document.querySelector<HTMLElement>('#maa-rien');
  const zone = document.querySelector<HTMLElement>('#maa-zone');
  if (!rien) return;
  const alerte = (zone ? !zone.hidden : false) || snowActif;
  const lvpEl = document.querySelector<HTMLElement>('#lvp');
  const lvpActif = !!lvpEl && !lvpEl.hidden;
  // Pendant les LVP : pas de bandeau vert (contredisait le rouge), la phrase passe dans le bandeau LVP
  rien.hidden = alerte || lvpActif;
  queueMicrotask(ileMaj);
  const lr = document.getElementById('lvp-rien');
  if (lr) { lr.hidden = alerte || !lvpActif; lr.textContent = hiver() ? 'Aucun MAA ni SNOWTAM, en cours ou à venir' : 'Aucun MAA, en cours ou à venir'; }
  const t = document.getElementById('maa-rien-t'), st = document.getElementById('maa-rien-s');
  if (t) t.textContent = hiver() ? 'Aucune alerte météo' : 'Aucun MAA';
  if (st) st.textContent = hiver() ? 'ni MAA ni SNOWTAM, en cours ou à venir' : 'en cours ou à venir';
}

/* ---------- Pastille d'alertes animée (idée A choisie par Hugo, 12/12) ----------
   Une ligne sombre qui passe d'une alerte à l'autre (LVP, MAA, SNOWTAM), avec une barre fine pour l'avancée du MAA.
   Au toucher, elle s'ouvre en liste (liens PDF des MAA). Sans aucune alerte : bandeau vert habituel. */
let lvpEtat: { type: string; depuis: Date | null } | null = null;
let ileRang = 0;
let ileMinuterie: number | undefined;
type IleLigne = { lg?: string; n?: string; t: string; q: string; cd: string; c: string; on: boolean; p: number; href?: string; vers?: string };
const ILE_H = 62; // hauteur d'une ligne (deux lignes de texte, version B du 14/12)
const ROUGE = '#ff5a4f', ORANGE = '#ffb21f', VERT = '#3ecf7a';
const hParis = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const jParis = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Paris' });
// Durées au format hh:mm comme ailleurs dans l'appli (« dans 05:00 », « reste 00:45 », demande d'Hugo 14/12)
const dureeIle = (ms: number) => { const m = Math.max(0, Math.round(ms / 60000)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const echap = (x: string) => x.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function ileLignes(): IleLigne[] {
  const now = Date.now();
  const l: IleLigne[] = [];
  if (lvpEtat) l.push({ lg: lvpEtat.type === 'Pré-LVP' ? 'PRÉ' : 'LVP', t: 'Faible visibilité', q: lvpEtat.depuis ? `En cours depuis ${hParis(lvpEtat.depuis)} LT` : 'Activées', cd: lvpEtat.depuis ? `depuis ${dureeIle(now - +lvpEtat.depuis)}` : '', c: ROUGE, on: true, p: 0 });
  const maas = [...document.querySelectorAll<HTMLAnchorElement>('#maa-zone .maa-banniere')].filter((el) => !el.hidden && (el.dataset.etat === 'en-cours' || el.dataset.etat === 'a-venir'));
  maas.sort((a, b) => Date.parse(a.dataset.debut || '') - Date.parse(b.dataset.debut || ''));
  for (const el of maas) {
    const d = new Date(el.dataset.debut || ''), f = new Date(el.dataset.fin || '');
    const motif = el.title ? `${el.title} · ` : '';
    const jour = (x: Date) => (+x - now < 20 * 3600e3 ? '' : `le ${jParis(x)} `); // la date seulement si c'est loin
    if (el.dataset.etat === 'en-cours') l.push({ n: el.dataset.numero, t: `MAA n°${el.dataset.numero || '—'}`, q: `${motif}fin ${jour(f)}${hParis(f)} LT`, cd: `reste ${dureeIle(+f - now)}`, c: ROUGE, on: true, p: Math.min(100, Math.max(0, ((now - +d) / (+f - +d)) * 100)), href: el.href });
    else l.push({ n: el.dataset.numero, t: `MAA n°${el.dataset.numero || '—'}`, q: `${motif}début ${jour(d)}${hParis(d)} LT`, cd: `dans ${dureeIle(+d - now)}`, c: ORANGE, on: false, p: 0, href: el.href });
  }
  if (snowActif) l.push({ lg: 'SN', t: 'SNOWTAM', q: 'État des pistes publié', cd: '', c: ROUGE, on: true, p: 0, vers: 'notam' });
  if (l.length && !maas.length && !snowActif) l.push({ t: hiver() ? 'Aucun MAA ni SNOWTAM' : 'Aucun MAA', q: 'En cours ou à venir', cd: '', c: VERT, on: false, p: 0 });
  return l;
}

const COCHE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function ileHtml(a: IleLigne, liste: boolean, rang = '') {
  const k = a.c === ORANGE ? ' o' : a.c === VERT ? ' v' : '';
  const tete = a.c === VERT ? `<span class="ile-tete">${COCHE}</span>`
    : `<span class="ile-tete${a.lg ? ' lg' : ''}${a.on ? ' on' : ''}">${echap(a.lg || a.n || '!')}</span>`;
  // Dans la liste ouverte, le bouton PDF / NOTAM se place à côté du titre : le motif garde toute la 2e ligne
  const lien = liste && a.href ? '<span class="ile-pdf">PDF ↗</span>' : liste && a.vers ? '<span class="ile-pdf">NOTAM ›</span>' : '';
  const corps = `${a.p ? `<i class="ile-remp" style="width:${a.p.toFixed(1)}%"></i>` : ''}${tete}<span class="ile-h"><b>${echap(a.t)}</b>${rang ? `<span class="ile-nb">${rang}</span>` : ''}${lien}</span><span class="cd">${a.cd}</span><span class="q">${echap(a.q)}</span>`;
  if (liste && a.href) return `<a class="ile-l${k}" href="${echap(a.href)}" target="_blank" rel="noopener">${corps}</a>`;
  if (liste && a.vers) return `<a class="ile-l${k}" href="#${a.vers}">${corps}</a>`;
  return `<div class="ile-l${k}">${corps}</div>`;
}

function ileMontre() {
  const l = ileLignes();
  const pile = document.getElementById('ile-pile'), ile = document.getElementById('ile');
  if (!pile || !ile || !l.length) return;
  if (ileRang >= l.length) ileRang = 0;
  pile.style.transform = `translateY(${-ILE_H * ileRang}px)`;
  ile.style.setProperty('--ombre', l[ileRang].c);
}

function ileMaj() {
  const ile = document.getElementById('ile'), accueil = document.getElementById('accueil');
  const pile = document.getElementById('ile-pile'), liste = document.getElementById('ile-liste');
  if (!ile || !pile || !liste) return;
  const l = ileLignes();
  ile.hidden = !l.length;
  accueil?.classList.toggle('avec-ile', l.length > 0);
  if (!l.length) { clearInterval(ileMinuterie); ileMinuterie = undefined; return; }
  pile.innerHTML = l.map((a, i) => ileHtml(a, false, l.length > 1 ? `${i + 1}/${l.length}` : '')).join('');
  liste.innerHTML = l.slice(1).map((a) => ileHtml(a, true)).join(''); // la 1re reste affichée en haut à l'ouverture
  if (ile.classList.contains('ouvert')) ile.style.height = `${ILE_H + liste.offsetHeight}px`;
  ileMontre();
  if (!ileMinuterie && l.length > 1) ileMinuterie = window.setInterval(() => {
    if (ile.classList.contains('ouvert') || document.hidden) return;
    ileRang = (ileRang + 1) % Math.max(1, ileLignes().length);
    ileMontre();
  }, 3500);
  if (l.length < 2) { clearInterval(ileMinuterie); ileMinuterie = undefined; ileRang = 0; ileMontre(); }
  if (!ile.dataset.pret) {
    ile.dataset.pret = '1';
    const bascule = () => {
      const o = !ile.classList.contains('ouvert');
      ile.classList.toggle('ouvert', o);
      ile.setAttribute('aria-expanded', String(o));
      ile.style.height = o ? `${ILE_H + liste.offsetHeight}px` : `${ILE_H}px`;
      if (o) { ileRang = 0; ileMontre(); }
    };
    ile.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) return; bascule(); });
    ile.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bascule(); } });
    setInterval(ileMaj, 30_000); // comptes à rebours
  }
}

/**
 * MAA reçus par mail (sur Cloudflare) : la liste vient de /membre/api/maa, réservée aux membres connectés.
 * Chaque bulletin ajoute un bandeau comme ceux écrits dans la page, puis maa() décide lesquels montrer.
 * Sans réseau (ou sur la maquette GitHub, sans serveur), on garde la dernière liste reçue sur l'appareil.
 */
/** Logo rouge « LVP » tant que l'aéroport n'a pas envoyé le mail de désactivation (logo toujours « LVP » ; LVP ou Pré-LVP précisé dans le texte). */
function lvp(etat?: { actif?: boolean; type?: string; depuis?: string } | null) {
  const el = document.querySelector<HTMLElement>('#lvp');
  if (!el || etat == null) return;
  el.hidden = !etat.actif;
  const d = etat.depuis ? new Date(etat.depuis) : null;
  lvpEtat = etat.actif ? { type: etat.type === 'Pré-LVP' ? 'Pré-LVP' : 'LVP', depuis: d && !isNaN(+d) ? d : null } : null;
  majRien();
  const txt = el.querySelector<HTMLElement>('#lvp-depuis');
  const type = etat.type === 'Pré-LVP' ? 'Pré-LVP' : 'LVP';
  if (txt) txt.textContent = `${type} activées`;
  if (txt && d && !isNaN(+d)) txt.textContent = `${type} activées depuis ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })} LT`;
}

type MaaEnLigne = { id: string; numero?: string; motif?: string; debut?: string; fin?: string };
export async function maaEnLigne() {
  const zone = document.querySelector<HTMLElement>('#maa-zone');
  const modele = document.querySelector<HTMLTemplateElement>('#maa-modele');
  if (!zone || !modele) return;
  let liste: MaaEnLigne[] | null = null;
  try {
    const r = await fetch(url('/membre/api/maa'), { cache: 'no-store', credentials: 'same-origin' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      const j = await r.json();
      liste = j.maa ?? [];
      lvp(j.lvp);
    }
  } catch { /* hors ligne */ }
  if (simulation) { liste = maaSimules(); lvp(lvpSimule()); etiquetteSimulation('calc(84px + env(safe-area-inset-bottom))'); } // ?simulation : alertes fictives, rien sur le serveur
  if (!liste) return;
  zone.querySelectorAll('[data-maa-en-ligne]').forEach((el) => el.remove());
  const deja = new Set([...zone.querySelectorAll<HTMLElement>('[data-maa]')].map((el) => `${el.dataset.numero}|${el.dataset.debut}`));
  for (const m of liste) {
    if (!m.debut || !m.fin || deja.has(`${m.numero}|${m.debut}`)) continue;
    const el = modele.content.firstElementChild!.cloneNode(true) as HTMLAnchorElement;
    el.dataset.maaEnLigne = '';
    el.dataset.numero = m.numero ?? '';
    el.dataset.debut = m.debut;
    el.dataset.fin = m.fin;
    el.href = simulation ? '#accueil' : url(`/membre/api/maa/${m.id}`);
    if (m.motif) el.title = m.motif;
    const num = el.querySelector<HTMLElement>('.maa-num');
    if (num) num.textContent = `MAA n°${m.numero ?? '—'}`;
    zone.append(el);
  }
  maa();
}

/**
 * Bouton clair / sombre dans la barre du haut. Par défaut l'appli suit le réglage du téléphone ;
 * le pilote peut forcer un mode, gardé sur l'appareil (localStorage 'acbt-theme', comme « Perfs ACBT »).
 */
const ICONE_LUNE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
const ICONE_SOLEIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

export function theme(bouton: HTMLElement | null) {
  if (!bouton) return;
  const racine = document.documentElement;
  const systeme = matchMedia('(prefers-color-scheme: dark)');
  const effectif = () => {
    const a = racine.getAttribute('data-theme');
    return a === 'dark' || a === 'light' ? a : (systeme.matches ? 'dark' : 'light');
  };
  const peindre = () => {
    const sombre = effectif() === 'dark';
    bouton.innerHTML = sombre ? ICONE_SOLEIL : ICONE_LUNE;
    bouton.setAttribute('aria-label', sombre ? 'Passer en mode clair' : 'Passer en mode sombre');
  };
  bouton.addEventListener('click', () => {
    const t = effectif() === 'dark' ? 'light' : 'dark';
    racine.setAttribute('data-theme', t);
    try { localStorage.setItem('acbt-theme', t); } catch { /* navigation privée */ }
    peindre();
  });
  systeme.addEventListener?.('change', peindre);
  document.addEventListener('theme-maj', peindre); // thème choisi dans Compte › Affichage
  peindre();
}

/**
 * Onglets de l'espace membre (Accueil, Avions, Club…). Une seule page : évite de recharger
 * et de recacher chaque sous-page dans l'appli. L'onglet choisi est gardé dans l'adresse (#avions).
 */
export function onglets() {
  const barre = document.getElementById('onglets');
  if (!barre) return;
  const boutons = [...barre.querySelectorAll<HTMLButtonElement>('[data-onglet]')];
  const sections = new Map(boutons.map((b) => [b.dataset.onglet!, document.getElementById(b.dataset.onglet!)]));
  let courant = '';
  // pousser : le changement d'onglet entre dans l'historique, la flèche ou le bouton retour du
  // téléphone ramènent donc à l'onglet d'avant (et non toujours au premier).
  const iosAppli = (navigator as unknown as { standalone?: boolean }).standalone === true;
  const montrer = (id: string, defiler = true, pousser = defiler) => {
    id = id.split('/')[0]; // « compte/infos » : une rubrique de l'onglet Compte
    if (id === 'admin') id = 'compte'; // l'ancien onglet Admin est rangé dans Compte
    const admin = document.documentElement.classList.contains('est-admin');
    if (!sections.has(id) || (!admin && boutons.find((b) => b.dataset.onglet === id)?.hasAttribute('data-admin'))) id = boutons[0].dataset.onglet!;
    boutons.forEach((b) => {
      const on = b.dataset.onglet === id;
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('actif', on);
    });
    sections.forEach((s, k) => { if (s) s.hidden = k !== id; });
    // À l'ouverture, on ne touche pas l'adresse : un « #accueil » posé avant la fin du chargement
    // faisait descendre la page jusqu'à la section (l'appli s'ouvrait au milieu, sous le 1er MAA).
    if (defiler) {
      try {
        // Appli installée sur iPhone : on ne touche pas l'adresse. Avec iOS 26, chaque changement d'adresse
        // (pushState / replaceState) fait réapparaître le dégradé flou sous la barre d'état jusqu'à la fermeture.
        // (sauf pour sortir d'une rubrique du Compte, « #compte/infos », sinon elle resterait ouverte)
        if (iosAppli) { if (location.hash.includes('/')) history.replaceState(null, '', location.pathname + location.search); }
        else if (pousser && courant && courant !== id) history.pushState(null, '', '#' + id);
        else if (pousser || location.hash.slice(1).split('/')[0] !== id) history.replaceState(null, '', '#' + id);
      } catch { /* navigation privée */ }
      scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    courant = id;
  };
  // Retour arrière (flèche du téléphone, du navigateur) entre deux onglets
  addEventListener('popstate', () => montrer(location.hash.replace('#', '') || boutons[0].dataset.onglet!, true, false));
  boutons.forEach((b) => b.addEventListener('click', () => montrer(b.dataset.onglet!)));
  document.querySelectorAll<HTMLElement>('[data-vers]').forEach((a) =>
    a.addEventListener('click', (e) => { e.preventDefault(); montrer(a.dataset.vers!); }));
  montrer(location.hash.replace('#', '') || boutons[0].dataset.onglet!, false);
  // Rouverte sur un onglet (#flotte…) : toujours en haut de page
  if (location.hash) addEventListener('load', () => scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }), { once: true });
  try { history.scrollRestoration = 'manual'; } catch { /* */ }
  return montrer;
}

/**
 * Sélecteur d'avion (menu déroulant). Fermé par défaut : « Choisir un avion », rien d'affiché dessous.
 * Chaque ligne porte une pastille d'état (vert à jour / orange bientôt / rouge expiré) calculée à partir
 * des badges de la fiche de l'avion (donc après badges()). Le choix est gardé sur l'appareil.
 */
export function avions() {
  const trig = document.getElementById('av-trig');
  const menu = document.getElementById('av-menu');
  const fiches = document.getElementById('fiches');
  if (!trig || !menu || !fiches) return;
  const opts = [...menu.querySelectorAll<HTMLElement>('.av-opt')];
  const items = [...document.querySelectorAll<HTMLElement>('#av-liste .av-item')]; // liste de la flotte (toujours visible)

  // jours restants (même logique que badges)
  const jour = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  const auj = jour(new Date().toISOString());
  const midi = (d: string) => Date.parse(d + 'T12:00:00Z');
  const joursDe = (iso: string) => Math.round((midi(jour(iso)) - midi(auj)) / 86_400_000);
  const court = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: '2-digit' });

  const RANG: Record<string, number> = { expire: 0, bientot: 1, 'a-venir': 2, valide: 3, 'sans-fin': 3 };
  const etat = (im: string) => {
    let pire = 3, finMin = '';
    fiches.querySelectorAll<HTMLElement>(`[data-ims="${im}"] .badge`).forEach((b) => {
      if (b.closest('.histo')) return; // historique : remplacé, ne compte pas
      const code = b.dataset.code || 'sans-fin';
      pire = Math.min(pire, RANG[code] ?? 3);
      // La couleur dit l'état ; on n'écrit que la date d'échéance la plus proche
      if ((code === 'expire' || code === 'bientot') && b.dataset.fin && (!finMin || joursDe(b.dataset.fin) < joursDe(finMin))) finMin = b.dataset.fin;
    });
    const txt = finMin ? 'jusqu’au ' + court(finMin) : '';
    if (pire === 0) return { dot: 'bad', txt };
    if (pire === 1) return { dot: 'warn', txt };
    return { dot: 'ok', txt: '' };
  };

  // remplit la pastille et le libellé d'état de chaque ligne (de nouveau quand des documents déposés arrivent)
  const points = () => [...opts, ...items].forEach((o) => {
    const e = etat(o.dataset.avion!);
    const dot = o.querySelector<HTMLElement>('.av-dot');
    const st = o.querySelector<HTMLElement>('.av-st');
    if (dot) dot.className = `av-dot av-${e.dot}`;
    if (st) { st.textContent = e.txt; st.className = `av-st av-${e.dot}`; }
  });
  points();
  document.addEventListener('docs-maj', points);

  const txt = trig.querySelector<HTMLElement>('.av-trig-txt');
  const sub = trig.querySelector<HTMLElement>('.av-trig-sub');
  const dot = trig.querySelector<HTMLElement>('.av-trig-dot');
  const stTrig = trig.querySelector<HTMLElement>('.av-trig-st');

  const choisir = (im: string) => {
    const ok = !!im && opts.some((o) => o.dataset.avion === im);
    [...opts, ...items].forEach((o) => o.setAttribute('aria-selected', String(ok && o.dataset.avion === im)));
    // Ne fait défiler que la liste des avions (jamais la page : sinon l'appli s'ouvrait au milieu de la Météo)
    const it = items.find((x) => x.dataset.avion === im), l = it?.parentElement;
    if (it && l) {
      const r = it.getBoundingClientRect(), lr = l.getBoundingClientRect();
      if (r.width && (r.left < lr.left || r.right > lr.right)) l.scrollLeft += r.left - lr.left - 8;
    }
    fiches.querySelectorAll<HTMLElement>('[data-ims]').forEach((el) => el.classList.toggle('cache', el.dataset.ims !== im));
    trig.dataset.vide = ok ? 'non' : 'oui';
    if (ok) {
      const o = opts.find((x) => x.dataset.avion === im)!;
      const e = etat(im);
      if (txt) txt.textContent = o.querySelector('b')?.textContent || im;
      if (sub) sub.textContent = o.querySelector('small')?.textContent || '';
      if (dot) dot.className = `av-trig-dot av-dot av-${e.dot}`;
      if (stTrig) { stTrig.textContent = e.txt; stTrig.className = `av-trig-st av-st av-${e.dot}`; }
    } else {
      if (txt) txt.textContent = 'Choisir un avion';
      if (sub) sub.textContent = '';
      if (stTrig) stTrig.textContent = '';
    }
    // Bandeau « Documents à renouveler » : seulement ceux de l'avion choisi (tous si aucun avion choisi)
    const zone = document.getElementById('alerte-docs');
    if (zone) {
      const lis = [...zone.querySelectorAll<HTMLElement>('li[data-im]')];
      lis.forEach((li) => { li.hidden = ok && li.dataset.im !== im; });
      const pleine = zone.querySelector<HTMLElement>('[data-pleine]');
      if (pleine) pleine.hidden = !lis.some((li) => !li.hidden);
    }
    try { ok ? localStorage.setItem('acbt-avion', im) : localStorage.removeItem('acbt-avion'); } catch { /* privé */ }
  };

  const ouvrir = (o: boolean) => { menu.hidden = !o; trig.setAttribute('aria-expanded', String(o)); };
  trig.addEventListener('click', (e) => { e.stopPropagation(); ouvrir(menu.hidden); });
  opts.forEach((o) => o.addEventListener('click', () => { choisir(o.dataset.avion!); ouvrir(false); }));
  items.forEach((o) => o.addEventListener('click', () => choisir(o.dataset.avion!)));
  document.addEventListener('click', (e) => { if (!menu.hidden && !(e.target as HTMLElement).closest('#selecteur')) ouvrir(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') ouvrir(false); });

  let init = '';
  try { init = localStorage.getItem('acbt-avion') || ''; } catch { /* rien */ }
  // La flotte est toujours visible : sans choix enregistré, on ouvre le premier avion plutôt qu'une fiche vide
  if (items.length && !items.some((x) => x.dataset.avion === init)) init = items[0].dataset.avion!;
  choisir(init);
}

/** Réduit une photo (1600 px au plus, JPEG) pour qu'elle parte vite et tienne dans la base du club. */
async function reduirePhoto(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.78));
    return b || f;
  } catch { return f; }
}

type SigEnAttente = { avion: string; probleme: string; nom: string; date: string };
const ATTENTE = 'acbt-signalements-attente';

/** Mail aux responsables (formulaire Web3Forms du club, même clé que la page Contact). Sans clé, rien n'est envoyé. */
async function mailSignalement(cle: string, page: string, s: SigEnAttente, nbPhotos: number) {
  if (!cle) return false;
  try {
    const r = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: cle,
        subject: `Signalement technique ${s.avion}`,
        from_name: 'Espace membres ACBT',
        Avion: s.avion,
        'Signalé par': s.nom || 'non précisé',
        'Problème': s.probleme,
        Photos: nbPhotos ? `${nbPhotos} photo(s), à voir dans l'appli` : 'aucune',
        Date: new Date(s.date).toLocaleString('fr-FR'),
        'Voir dans l\'appli': new URL(page, location.href).href,
      }),
    });
    return r.ok;
  } catch { return false; }
}

/**
 * Signalement d'un problème technique sur un avion, avec photos possibles.
 * Il part sur le serveur du club (base Cloudflare), qui prévient les admins par notification ; un mail part aussi.
 * Sans réseau, il est gardé sur l'appareil et renvoyé à la prochaine ouverture de l'appli.
 */
/** Pastille chiffrée « Signalements en cours » de chaque avion : nombre de signalements non traités (Hugo 10/12). */
export async function compterSignalements() {
  const dlg = document.getElementById('signalement') as HTMLDialogElement | null;
  if (!dlg?.dataset.api) return;
  try {
    const d = await (await fetch(dlg.dataset.api, { credentials: 'same-origin', cache: 'no-store' })).json();
    const n: Record<string, number> = {};
    for (const s of (d.signalements || []) as { avion: string; statut: string }[]) if (s.statut !== 'traite') n[s.avion] = (n[s.avion] || 0) + 1;
    document.querySelectorAll<HTMLElement>('[data-sig-nb]').forEach((el) => {
      const k = n[el.dataset.sigNb || ''] || 0;
      el.textContent = String(k);
      el.hidden = !k;
      el.setAttribute('aria-label', `${k} en cours`);
    });
  } catch { /* hors ligne : pastilles inchangées */ }
}

export function signalement() {
  const dlg = document.getElementById('signalement') as HTMLDialogElement | null;
  if (!dlg) return;
  compterSignalements();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') compterSignalements(); });
  const api = dlg.dataset.api || '';
  const cleMail = dlg.dataset.cleMail || '';
  const page = dlg.dataset.page || '';
  const avionOut = dlg.querySelector<HTMLElement>('#sig-avion');
  const nomIn = dlg.querySelector<HTMLInputElement>('#sig-nom');
  const desc = dlg.querySelector<HTMLTextAreaElement>('#sig-desc');
  const photos = dlg.querySelector<HTMLElement>('#sig-photos');
  const input = dlg.querySelector<HTMLInputElement>('#sig-fichiers');
  const envoyer = dlg.querySelector<HTMLButtonElement>('#sig-envoyer');
  const pied = dlg.querySelector<HTMLElement>('#sig-pied');
  const erreur = dlg.querySelector<HTMLElement>('#sig-erreur');
  const retour = dlg.querySelector<HTMLElement>('#sig-retour');
  const etapes = dlg.querySelectorAll<HTMLElement>('[data-etape]');
  let avion = '';
  let fichiers: File[] = [];

  const dessiner = () => {
    if (!photos) return;
    // Une ligne par fichier joint (petite vignette, nom, taille, retirer) : pas la photo en grand (Hugo 10/12)
    const taille = (o: number) => (o > 1e6 ? (o / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(o / 1e3)) + ' ko');
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    photos.innerHTML = fichiers.map((f, i) =>
      `<span class="m-fic"><img src="${URL.createObjectURL(f)}" alt=""><span class="m-fic-x"><b>${esc(f.name || `photo-${i + 1}.jpg`)}</b><small>${taille(f.size)}</small></span><button type="button" data-i="${i}" aria-label="Retirer ${esc(f.name || 'la photo')}">✕</button></span>`).join('');
    photos.hidden = fichiers.length === 0;
  };
  photos?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
    if (!b) return;
    fichiers.splice(Number(b.dataset.i), 1);
    dessiner();
  });
  dlg.querySelector('#sig-ajout')?.addEventListener('click', () => input?.click());
  input?.addEventListener('change', () => {
    if (input.files) fichiers = [...fichiers, ...input.files].slice(0, 6);
    input.value = '';
    dessiner();
  });
  desc?.addEventListener('input', () => desc.classList.remove('vide'));

  const etape = (n: string) => etapes.forEach((e) => { e.hidden = e.dataset.etape !== n; });
  const fermer = () => { try { dlg.close(); } catch { dlg.removeAttribute('open'); } };
  const ouvrir = (im: string) => {
    avion = im;
    if (avionOut) avionOut.textContent = im || '—';
    if (desc) { desc.value = ''; desc.classList.remove('vide'); }
    // Compte personnel : nom du compte, non modifiable (Hugo 10/12) ; mot de passe commun du club : nom à saisir
    let duCompte = '';
    try { duCompte = localStorage.getItem('acbt-compte-perso') ? localStorage.getItem('acbt-membre-nom') || '' : ''; } catch { /* rien */ }
    if (nomIn) {
      nomIn.readOnly = !!duCompte;
      nomIn.classList.toggle('fige', !!duCompte);
      if (duCompte) nomIn.value = duCompte;
      else { try { if (!nomIn.value) nomIn.value = localStorage.getItem('acbt-nom') || ''; } catch { /* rien */ } }
    }
    if (erreur) erreur.hidden = true;
    fichiers = [];
    dessiner();
    etape('saisie');
    if (pied) pied.hidden = false;
    if (envoyer) { envoyer.disabled = false; envoyer.textContent = 'Envoyer'; }
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  };

  /** Envoi au serveur ; renvoie true si le club l'a bien reçu. */
  const transmettre = async (s: SigEnAttente, imgs: Blob[]) => {
    const f = new FormData();
    f.set('avion', s.avion); f.set('probleme', s.probleme); f.set('nom', s.nom);
    imgs.forEach((b, i) => f.append('photos', b, `photo-${i + 1}.jpg`));
    const r = await fetch(api, { method: 'POST', body: f, credentials: 'same-origin' });
    if (!r.ok) throw new Error(String(r.status));
    await mailSignalement(cleMail, page, s, imgs.length);
    compterSignalements();
    return true;
  };

  // Signalements restés sur l'appareil faute de réseau : on les renvoie (sans photos) dès que possible
  const renvoyer = async () => {
    let liste: SigEnAttente[] = [];
    try { liste = JSON.parse(localStorage.getItem(ATTENTE) || '[]'); } catch { return; }
    if (!liste.length || !navigator.onLine) return;
    const reste: SigEnAttente[] = [];
    for (const s of liste) { try { await transmettre({ ...s, probleme: s.probleme + '\n(envoyé en différé)' }, []); } catch { reste.push(s); } }
    try { localStorage.setItem(ATTENTE, JSON.stringify(reste)); } catch { /* rien */ }
  };
  renvoyer();
  addEventListener('online', renvoyer);

  document.querySelectorAll<HTMLButtonElement>('[data-signaler]').forEach((b) =>
    b.addEventListener('click', () => ouvrir(b.dataset.avion || '')));
  dlg.querySelectorAll<HTMLElement>('[data-fermer]').forEach((b) => b.addEventListener('click', fermer));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fermer(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) fermer(); }); // clic sur le fond

  envoyer?.addEventListener('click', async () => {
    if (!desc?.value.trim()) { desc?.classList.add('vide'); desc?.focus(); return; }
    const s: SigEnAttente = { avion, probleme: desc.value.trim(), nom: nomIn?.value.trim() || '', date: new Date().toISOString() };
    try { localStorage.setItem('acbt-nom', s.nom); } catch { /* rien */ }
    envoyer.disabled = true;
    envoyer.textContent = 'Envoi…';
    if (erreur) erreur.hidden = true;
    try {
      const imgs = await Promise.all(fichiers.map(reduirePhoto));
      await transmettre(s, imgs);
      if (retour) retour.textContent = 'Les responsables techniques sont prévenus.';
    } catch {
      if (!navigator.onLine) {
        try {
          const liste = JSON.parse(localStorage.getItem(ATTENTE) || '[]');
          liste.push(s);
          localStorage.setItem(ATTENTE, JSON.stringify(liste));
        } catch { /* rien */ }
        if (retour) retour.textContent = "Pas de réseau : il est gardé sur ce téléphone et partira tout seul dès le retour du réseau (sans les photos).";
      } else {
        if (erreur) { erreur.textContent = "L'envoi n'a pas abouti. Réessayez dans un instant."; erreur.hidden = false; }
        envoyer.disabled = false;
        envoyer.textContent = 'Envoyer';
        return;
      }
    }
    etape('ok');
    if (pied) pied.hidden = true;
  });
}

/** Encadré « Hors ligne » : compte les documents déjà gardés et permet de tout télécharger d'un coup. */
export async function horsLigne(zone: HTMLElement | null) {
  if (!zone || !('caches' in window)) { if (zone) zone.hidden = true; return; }
  const fichiers: string[] = JSON.parse(zone.dataset.fichiers || '[]');
  const etat = zone.querySelector<HTMLElement>('[data-etat]');
  const bouton = zone.querySelector<HTMLButtonElement>('button');
  const barre = zone.querySelector<HTMLProgressElement>('progress');
  const cle = (f: string) => { const u = new URL(f, location.href); return u.pathname + u.search; };
  const compter = async () => {
    const cache = await caches.open(DOCS);
    let n = 0;
    for (const f of fichiers) if (await cache.match(cle(f))) n++;
    return n;
  };
  const afficher = (n: number) => {
    if (etat) etat.textContent = n === fichiers.length
      ? `Les ${n} documents sont disponibles sans réseau.`
      : `${n} document${n > 1 ? 's' : ''} sur ${fichiers.length} disponible${n > 1 ? 's' : ''} sans réseau.`;
    if (bouton) bouton.hidden = n === fichiers.length;
  };
  afficher(await compter());
  bouton?.addEventListener('click', async () => {
    bouton.disabled = true;
    document.body.dataset.telechargement = 'oui';
    try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
    const cache = await caches.open(DOCS);
    if (barre) { barre.hidden = false; barre.max = fichiers.length; barre.value = 0; }
    let echecs = 0;
    for (const f of fichiers) {
      if (!(await cache.match(cle(f)))) {
        try {
          const rep = await fetch(f, { credentials: 'same-origin', cache: 'reload' });
          if (rep.ok && !rep.redirected) await cache.put(cle(f), rep); else echecs++;
        } catch { echecs++; }
      }
      if (barre) barre.value++;
    }
    if (barre) barre.hidden = true;
    bouton.disabled = false;
    delete document.body.dataset.telechargement;
    afficher(await compter());
    if (echecs && etat) etat.textContent += ` ${echecs} n'ont pas pu être téléchargés : réessayez avec une meilleure connexion.`;
  });
}

/* ------------------------------------------------------------------ */
/* Soleil à LFOB (onglet Météo) : aube civile, jour aéronautique, lever, coucher, nuit aéronautique, crépuscule civil */
/* ------------------------------------------------------------------ */

export function soleil() {
  const zone = document.getElementById('soleil');
  if (!zone) return;
  const e = ephemeride();
  if (!e) return;
  (Object.keys(e) as (keyof typeof e)[]).forEach((k) => {
    const el = zone.querySelector<HTMLElement>(`[data-soleil="${k}"]`);
    const d = e[k];
    if (el) el.textContent = d ? heureLocale(d) : '—';
  });
  // Compte à rebours et frise des 24 h (heure de Paris) : nuit hachurée, jour aéro. encadré, soleil levé en plein
  {
    const t = Date.now();
    const q = (sel: string) => zone.querySelector<HTMLElement>(sel)!;
    const minutes = (x: Date) => { const [h, m] = heureLocale(x).split(':').map(Number); return h * 60 + m; };
    const pct = (x: Date) => `${(minutes(x) / 1440 * 100).toFixed(2)}%`;
    const bloc = (el: HTMLElement, a: Date, b: Date) => { el.style.left = pct(a); el.style.width = `${((minutes(b) - minutes(a)) / 1440 * 100).toFixed(2)}%`; };
    bloc(q('[data-soleil-a]'), e.jourAero, e.nuitAero);
    bloc(q('[data-soleil-j]'), e.lever, e.coucher);
    // Aube et crépuscule civils (soleil à 6° sous l'horizon), comme la TV
    bloc(q('[data-soleil-c1]'), e.aubeCivile ?? new Date(e.jourAero.getTime() - 1800000), e.lever);
    bloc(q('[data-soleil-c2]'), e.coucher, e.crepuscule ?? new Date(e.nuitAero.getTime() + 1800000));
    const maintenant = new Date(t);
    q('[data-soleil-now]').style.left = pct(maintenant);
    q('[data-soleil-h]').textContent = heureLocale(maintenant);
  }
}

/* ------------------------------------------------------------------ */
/* Onglet Flotte : potentiels et réservations lus sur Aerogest (via /membre/api/flotte) */
/* ------------------------------------------------------------------ */
interface Resa { debut: string; fin: string; pilote: string | null; instructeur: string | null; type: string | null; duree?: number | null }
interface AvionFlotte { occupe?: { debut: string; fin: string }[]; dernier?: { debut: string; fin: string; temps: string | null; pilote?: string | null; instructeur?: string | null } | null; immat: string; potentiel: number | null; tolerance: number; dernierVol: string | null; enCours: Resa | null; prochaine: Resa | null; indispo: { debut: string; fin: string; motif: string } | null }

const hhmm = (min: number) => { const n = min < 0; const a = Math.abs(min); return `${n ? '-' : ''}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
// « AAAAMMJJHHmm » (heure de Paris) → objet simple
const lireAg = (s: string) => ({ j: s.slice(0, 8), h: `${s.slice(8, 10)}:${s.slice(10, 12)}`, date: new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), 12)) });
const jourParis = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '');
function quand(s: string) {
  const r = lireAg(s);
  const auj = jourParis(new Date());
  const dem = jourParis(new Date(Date.now() + 86400000));
  if (r.j === auj) return r.h;
  if (r.j === dem) return `demain · ${r.h}`;
  const jour = r.date.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  return `${jour} · ${r.h}`;
}
const vol = (r: Resa) => (r.duree ? ` (${Math.floor(r.duree / 60)} h ${String(r.duree % 60).padStart(2, '0')} de vol)` : '');
const duree = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
// « AAAAMMJJHHmm » → [jour AAAAMMJJ, minutes depuis minuit]
const jm = (s: string): [string, number] => [s.slice(0, 8), +s.slice(8, 10) * 60 + +s.slice(10, 12)];
const minutesParis = (d: Date) => { const [h, m] = heureLocale(d).split(':').map(Number); return h * 60 + m; };

/**
 * Prochain créneau libre d'au moins 30 min, dans le jour aéronautique (lever − 30 min → coucher + 30 min),
 * aujourd'hui ou dans les 6 jours suivants. Renvoie [jour, début, fin] en minutes (heure de Paris).
 */
function dispo(occupe: { debut: string; fin: string }[]): [string, number, number] | null {
  const maint = new Date();
  const [aujJ, aujM] = [jourParis(maint), minutesParis(maint)];
  for (let i = 0; i < 7; i++) {
    const d = new Date(maint.getTime() + i * 86400000);
    const e = ephemeride(d);
    if (!e) continue;
    const j = jourParis(d);
    let debut = Math.max(minutesParis(e.jourAero), j === aujJ ? aujM : 0);
    const fin = minutesParis(e.nuitAero);
    // Créneaux occupés ce jour-là, ramenés en minutes
    const pris = occupe.map((o) => {
      const [dj, dm] = jm(o.debut); const [fj, fm] = jm(o.fin);
      if (fj < j || dj > j) return null;
      return [dj < j ? 0 : dm, fj > j ? 1440 : fm] as [number, number];
    }).filter(Boolean).sort((x, y) => x![0] - y![0]) as [number, number][];
    for (const [pd, pf] of pris) {
      if (pd - debut >= 30 && debut < fin) return [j, debut, Math.min(pd, fin)];
      debut = Math.max(debut, pf);
    }
    if (fin - debut >= 30) return [j, debut, fin];
  }
  return null;
}
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function texteDispo(x: [string, number, number] | null) {
  if (!x) return 'Aucune dans les 7 jours';
  const [j, d, f] = x;
  const jour = quand(`${j}${hm(d).replace(':', '')}`).replace(/ · \d\d:\d\d$|^\d\d:\d\d$/, '');
  return `${jour ? jour + ' · ' : ''}${hm(d)} → ${hm(f)} (${duree(f - d)})`;
}
function texteDernier(a: AvionFlotte) {
  if (a.dernier) {
    const d = lireAg(a.dernier.debut), f = lireAg(a.dernier.fin);
    const [dj, dm] = jm(a.dernier.debut); const [fj, fm] = jm(a.dernier.fin);
    const min = (fj === dj ? 0 : 1440) + fm - dm;
    return `${f.j.slice(6, 8)}/${f.j.slice(4, 6)} · ${d.h} → ${f.h} (${min > 0 ? duree(min) : a.dernier.temps ?? ''})`;
  }
  return a.dernierVol ? a.dernierVol.replace(/\/\d{4}\s+/, ' · ') : '—';
}
// Jour seul : « Aujourd'hui », « Demain » ou « Dim. 23/11 »
function jourTxt(j: string) {
  if (j === jourParis(new Date())) return 'Aujourd’hui';
  if (j === jourParis(new Date(Date.now() + 86400000))) return 'Demain';
  const t = new Date(Date.UTC(+j.slice(0, 4), +j.slice(4, 6) - 1, +j.slice(6, 8), 12)).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Jour passé : « Aujourd’hui », « Hier », sinon la date (21/11)
function jourPasse(j: string) {
  if (j === jourParis(new Date())) return 'Aujourd’hui';
  if (j === jourParis(new Date(Date.now() - 86400000))) return 'Hier';
  return `${j.slice(6, 8)}/${j.slice(4, 6)}`;
}
const qui = (r: Resa) => quiResa(r);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function flotte() {
  const liste = document.getElementById('flotte-liste');
  const info = document.getElementById('flotte-info');
  if (!liste) return;
  const modeles: Record<string, string> = JSON.parse(liste.dataset.modeles || '{}');
  const api = liste.dataset.api!;
  const charger = async () => {
    let d: { ok: boolean; maj?: string; avions?: AvionFlotte[]; erreur?: string } | null = null;
    try { d = await fetch(api, { cache: 'no-store' }).then((r) => r.json()); } catch { /* hors ligne */ }
    if (!d?.ok || !d.avions?.length) {
      if (!liste.children.length) liste.innerHTML = `<p class="fl-vide">Les données d'Aerogest ne sont pas disponibles pour le moment.</p>`;
      return;
    }
    // Ordre du club, mais les avions indisponibles en bas, par fin de maintenance (la plus lointaine en dernier)
    const avions = [...d.avions].sort((x, y) => (x.indispo ? 1 : 0) - (y.indispo ? 1 : 0) || (x.indispo && y.indispo ? x.indispo.fin.localeCompare(y.indispo.fin) : 0));
    liste.innerHTML = avions.map((a) => {
      const etat = a.indispo ? ['bad', 'Maintenance'] : a.enCours ? ['info', 'Réservé'] : ['ok', 'Disponible'];
      const pot = a.potentiel;
      const niv = pot == null ? '' : pot < 120 ? 'bad' : pot <= 300 ? 'warn' : 'ok';
      const part = pot == null ? 0 : pot <= 0 ? 1 : Math.min(1, pot / (50 * 60));
      // Chaque texte tient sur une seule ligne (points de suspension si trop long)
      const L = (cls: string, t: string) => `<span class="fl-l ${cls}">${esc(t)}</span>`;
      // Réservation en cours, sinon prochaine réservation, à côté du cadran
      const r = a.enCours ?? a.prochaine;
      const hs = a.indispo;
      const jours = hs ? Math.round((lireAg(hs.fin).date.getTime() - lireAg(jourParis(new Date()) + '0000').date.getTime()) / 86400000) : 0;
      const heureFin = hs && !/23:59|00:00/.test(lireAg(hs.fin).h) ? ` · à ${lireAg(hs.fin).h}` : '';
      const motifHs = hs ? hs.motif.trim().replace(/^./, (c) => c.toUpperCase()) : '';
      const haut = hs
        ? L('fl-lbl fl-rouge', motifHs && motifHs.toLowerCase() !== 'maintenance' ? motifHs : 'Retour prévu')
          + L('fl-jour', 'Retour ' + (jours <= 0 ? 'aujourd’hui' : jours === 1 ? 'demain' : `dans ${jours} jours`) + heureFin)
          + L('fl-gros', jourTxt(hs.fin.slice(0, 8)))
          + L('fl-nom', `depuis le ${hs.debut.slice(6, 8)}/${hs.debut.slice(4, 6)}`)
        : r
        ? L('fl-lbl', a.enCours ? 'Réservation en cours' : 'Prochaine réservation')
          + L('fl-jour', jourTxt(r.debut.slice(0, 8)))
          + L('fl-gros', `${lireAg(r.debut).h} → ${lireAg(r.fin).h}`)
          + (qui(r) ? L('fl-nom', qui(r)) : '')
        : L('fl-lbl', 'Prochaine réservation') + L('fl-jour', 'dans les 7 jours') + L('fl-gros', 'Aucune');
      const ligne = (lbl: string, sous: string, heure: string, petit: string, cls = '', type = '') =>
        `<div class="fl-r${type ? ' fl-r-' + type : ''}"><span class="fl-g">${L('fl-lbl ' + cls, lbl)}${sous ? L(cls ? 'fl-jour' : 'fl-nom', sous) : ''}</span><span class="fl-h">${esc(heure)}<small>${esc(petit)}</small></span></div>`;
      const lignes: string[] = [];
      if ((a.enCours || hs) && a.prochaine) {
        const p = a.prochaine;
        lignes.push(ligne('Réservation suivante', qui(p) || jourTxt(p.debut.slice(0, 8)), `${lireAg(p.debut).h} → ${lireAg(p.fin).h}`, jourTxt(p.debut.slice(0, 8)), '', 'resa'));
      }
      const x = dispo(a.occupe ?? []);
      // Créneau qui va jusqu'à la nuit aéro : « Dès 15:00 » ; tout le jour aéro : « Toute la journée »
      const eph = x ? ephemeride(new Date(Date.UTC(+x[0].slice(0, 4), +x[0].slice(4, 6) - 1, +x[0].slice(6, 8), 12))) : null;
      const finJour = !!(x && eph && x[2] >= minutesParis(eph.nuitAero));
      const toutJour = finJour && !!eph && x![1] <= minutesParis(eph.jourAero);
      // Après la nuit aéro, l'avion peut rester libre (vol de nuit) : on regarde la réservation suivante du même jour
      const apres = !x ? null : (a.occupe ?? []).map((o) => jm(o.debut)).filter(([dj, dm]) => dj === x[0] && dm >= x[2]).sort((p, q) => p[1] - q[1])[0] ?? null;
      const suite = apres ? `libre jusqu’à ${hm(apres[1])}` : 'aucune réservation ensuite';
      // Libre dès maintenant (créneau d'aujourd'hui qui commence à l'heure actuelle) : « Dès maintenant » ou « Maintenant → 11:00 »
      const tout_de_suite = !!x && x[0] === jourParis(new Date()) && x[1] <= minutesParis(new Date()) + 1 && !toutJour;
      const creneau: [string, string] = !x ? ['', ''] : toutJour ? ['Toute la journée', apres ? suite : 'aucune réservation'] : finJour ? [tout_de_suite ? 'Dès maintenant' : `Dès ${hm(x[1])}`, suite] : [`${tout_de_suite ? 'Maintenant' : hm(x[1])} → ${hm(x[2])}`, duree(x[2] - x[1])];
      if (!hs) lignes.push(x ? ligne('Prochaine dispo.', jourTxt(x[0]), creneau[0], creneau[1], 'fl-vert', 'dispo') : ligne('Prochaine dispo.', 'dans les 7 jours', 'Aucune', '', 'fl-vert', 'dispo'));
      if (a.dernier) {
        const dd = lireAg(a.dernier.debut), ff = lireAg(a.dernier.fin);
        const [dj, dm] = jm(a.dernier.debut); const [fj, fm] = jm(a.dernier.fin);
        const min = (fj === dj ? 0 : 1440) + fm - dm;
        const nom = quiResa(a.dernier);
        lignes.push(ligne('Dernier vol', nom, `${dd.h} → ${ff.h}`, `${jourPasse(ff.j)} · ${min > 0 ? duree(min) : a.dernier.temps ?? ''}`, '', 'dernier'));
      } else if (a.dernierVol) {
        const m = a.dernierVol.match(/^(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d:\d\d)/);
        lignes.push(ligne('Dernier vol', '', m ? m[4] : a.dernierVol, m ? jourPasse(m[3] + m[2] + m[1]) : '', '', 'dernier'));
      } else lignes.push(ligne('Dernier vol', '', '—', '', '', 'dernier'));
      // Réservé en ce moment : bandeau marine en haut de la carte (choix A d'Hugo)
      const resa = !hs && a.enCours;
      const ruban = resa ? `<div class="fl-ruban"><b><i></i>Réservé en ce moment</b><span>jusqu’à ${lireAg(a.enCours!.fin).h}</span></div>` : '';
      return `<article class="fl-carte${a.indispo ? ' fl-hs' : ''}${resa ? ' fl-res' : ''}" data-q="${esc(a.immat.toLowerCase())}">${ruban}
        <div class="fl-tete"><span class="fl-l"><b class="fl-im">${esc(a.immat)}</b>${modeles[a.immat] ? `<small>${esc(modeles[a.immat])}</small>` : ''}</span><span class="fl-etat fl-${etat[0]}"><i></i>${etat[1]}</span></div>
        <div class="fl-haut">
          <div class="fl-cadran fl-${niv}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle class="fl-arc" cx="20" cy="20" r="17" stroke-dasharray="${(part * 106.8).toFixed(1)} 107"/></svg><div><b>${pot == null ? '—' : hhmm(pot)}</b><small>${pot != null && pot <= 0 ? 'visite dépassée' : 'avant visite'}</small></div></div>
          <div class="fl-g">${haut}</div>
        </div>
        <div class="fl-lignes">${lignes.join('')}</div>
        ${a.tolerance > 0 ? `<p class="fl-tol">dont ${hhmm(a.tolerance)} de tolérance</p>` : ''}
      </article>`;
    }).join('');
    if (info && d.maj) info.textContent = `Source Aerogest · mis à jour à ${new Date(d.maj).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`;
  };
  charger();
  setInterval(() => { if (!document.hidden) charger(); }, 60_000); // toutes les minutes
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); }); // au retour dans l'appli
}

/* Onglet NOTAM : LFOB (même liste que le tableau de bord TV, sans défilement), ou un autre terrain cherché par code ou nom */
type ListeNotam = { ok: boolean; raison?: string; nom?: string; notam?: Notam[]; sup?: Notam[]; obstacles?: Notam[] } & Provenance;
export function notam() {
  const liste = document.getElementById('notam-liste');
  const nb = document.getElementById('notam-nb');
  const info = document.getElementById('notam-info');
  const lieuEl = document.getElementById('notam-lieu');
  const nomEl = document.getElementById('notam-nom');
  if (!liste) return;
  const api = liste.dataset.api!;
  const vide = (t: string) => `<p class="vide">${esc(t)}</p>`;
  let lfob: ListeNotam | null = null; // dernière bonne liste de Beauvais : gardée hors ligne et au retour d'un autre terrain
  let autre: string | null = null; // autre terrain affiché
  let affiches: Notam[] = [];
  // Obstacles et procédures IFR : dépliés en fin de liste par le bouton du bas
  const plus = document.getElementById('notam-plus') as HTMLButtonElement | null;
  let dernier: ListeNotam | null = null; // liste à l'écran
  let deplie = false;
  let affiche = ''; // contenu de la liste, pour ne la redessiner que si elle change
  // Toucher un NOTAM : le message brut
  const fiche = document.getElementById('notam-detail') as HTMLDialogElement | null;
  liste.addEventListener('click', (e) => {
    const n = (e.target as HTMLElement).closest('.n');
    const x = n && affiches[[...liste.querySelectorAll('.n')].indexOf(n)];
    if (!x || !fiche) return;
    fiche.querySelector('.nd-corps')!.innerHTML = detailNotam(x);
    fiche.showModal();
  });
  fiche?.addEventListener('click', (e) => { if (e.target === fiche || (e.target as HTMLElement).closest('.nd-fermer')) fiche.close(); });

  const message = (t: string) => { affiches = []; dernier = null; affiche = ''; if (plus) plus.hidden = true; liste.innerHTML = vide(t); if (nb) nb.textContent = ''; if (info) info.textContent = ''; };
  const afficher = (d: ListeNotam) => {
    const l = trierNotam(d.notam);
    // Autre terrain : les SUP AIP sont listés à la suite
    const sup = autre ? trierNotam(d.sup) : [];
    const n = l.length + sup.length;
    const proc = proceduresNotam([...(d.notam ?? []), ...(d.sup ?? [])]);
    const obst = d.obstacles ?? [];
    dernier = d;
    affiches = [...l, ...sup, ...(deplie ? [...proc, ...obst] : [])];
    const html = (n ? l.map((x) => ligneNotam(x)).join('') + sup.map((x) => ligneNotam(x, true)).join('') : vide(NOTAM_VIDE)) + (deplie ? [...proc, ...obst].map((x) => ligneNotam(x)).join('') : '');
    if (html !== affiche) liste.innerHTML = affiche = html;
    if (plus) {
      const nom = proc.length && obst.length ? 'obstacles et procédures IFR' : proc.length ? 'procédures IFR' : 'obstacles';
      plus.hidden = !proc.length && !obst.length;
      plus.setAttribute('aria-expanded', String(deplie));
      plus.innerHTML = deplie ? `Masquer ${nom} <i>▴</i>` : `${nom[0].toUpperCase()}${nom.slice(1)} <i>${proc.length + obst.length}</i> <i>▾</i>`;
    }
    if (nb) nb.textContent = `${n} en vigueur`;
    if (info) {
      info.textContent = `${sourceNotam(d)}${deplie ? '' : ` · ${NOTAM_INFO}`} · heures UTC`;
      if (autre) info.insertAdjacentHTML('beforeend', '<br>Espace aérien non compris : <a href="https://sofia-briefing.aviation-civile.gouv.fr/sofia/pages/prepavol.html" target="_blank" rel="noopener">vol complet sur SOFIA-Briefing ↗</a>');
    }
  };
  plus?.addEventListener('click', () => {
    if (!dernier) return;
    deplie = !deplie;
    const y = scrollY;
    afficher(dernier);
    scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }); // les NOTAM dépliés apparaissent là où était le bouton
  });
  const lire = async (adresse: string): Promise<ListeNotam | null> => {
    try { return await fetch(adresse, { cache: 'no-store' }).then((r) => r.json()); } catch { return null; /* hors ligne */ }
  };
  const chargerLfob = async () => {
    const d = await lire(api);
    if (d?.ok) {
      lfob = d;
      snowActif = hiver() && trierNotam(d.notam).some((x) => x.snow);
      const sa = document.getElementById('snow-alerte');
      if (sa) sa.hidden = !snowActif;
      majRien();
    }
    if (autre) return;
    if (d?.ok) afficher(d);
    else if (!lfob) message(notamIndispo(d?.raison));
  };
  const chargerAutre = async (premier: boolean) => {
    const lieu = autre!;
    const d = await lire(`${api}?lieu=${lieu}`);
    if (autre !== lieu) return; // un autre terrain a été choisi entre-temps
    if (d?.ok) { if (nomEl) nomEl.textContent = d.nom || ''; afficher(d); }
    else if (premier) message(d ? notamIndispo(d.raison) : 'Connexion nécessaire pour un autre terrain.');
  };
  const charger = () => { chargerLfob(); if (autre) chargerAutre(false); };

  // Recherche d'un autre terrain
  const forme = document.getElementById('notam-recherche') as HTMLFormElement | null;
  const champ = document.getElementById('notam-q') as HTMLInputElement | null;
  const effacer = document.getElementById('notam-effacer');
  const retour = document.getElementById('notam-retour'); // « Revenir à NOTAM LFOB »
  const choix = document.getElementById('notam-choix');
  if (forme && champ && effacer && choix) {
    let terrains: [string, string][] = [];
    const lireTerrains = () => import('../data/terrains-fr.json').then((m) => { if (!terrains.length) { terrains = Object.entries(m.default as Record<string, string>); proposer(); } }).catch(() => { /* hors ligne : le code OACI suffit */ });
    const cle = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    const trouver = (): [string, string][] => {
      const q = cle(champ.value);
      if (q.length < 2) return [];
      const rang = ([code, nom]: [string, string]) => { const n = cle(nom); return code.startsWith(q) ? 0 : n.startsWith(q) ? 1 : ` ${n}`.includes(` ${q}`) ? 2 : 9; };
      return terrains.map((t) => ({ t, r: rang(t) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.t[1].localeCompare(b.t[1])).slice(0, 6).map((x) => x.t);
    };
    const proposer = () => {
      effacer.hidden = !champ.value;
      const actif = document.activeElement === champ;
      const l = actif ? trouver() : [];
      const rien = actif && !l.length && terrains.length > 0 && cle(champ.value).length >= 3 && !/^[A-Z]{4}$/.test(cle(champ.value));
      choix.hidden = !l.length && !rien;
      choix.innerHTML = rien ? '<p class="vide">Aucun terrain à ce nom.</p>' : l.map(([code, nom]) => `<button type="button" data-lieu="${code}"><b>${code}</b><span>${esc(nom)}</span></button>`).join('');
    };
    const ouvrir = (lieu: string) => {
      autre = lieu === 'LFOB' ? null : lieu;
      deplie = false;
      champ.value = '';
      champ.blur();
      choix.hidden = true;
      effacer.hidden = true;
      if (retour) retour.hidden = !autre;
      if (lieuEl) lieuEl.textContent = lieu;
      if (nomEl) nomEl.textContent = autre ? terrains.find(([c]) => c === lieu)?.[1] ?? '' : '';
      if (autre) { message('Chargement des NOTAM…'); chargerAutre(true); }
      else if (lfob) afficher(lfob);
      else { message('Chargement des NOTAM…'); chargerLfob(); }
    };
    champ.addEventListener('focus', () => { lireTerrains(); proposer(); });
    champ.addEventListener('input', proposer);
    champ.addEventListener('blur', () => { choix.hidden = true; });
    choix.addEventListener('pointerdown', (e) => e.preventDefault()); // le champ garde le curseur jusqu'au choix
    choix.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lieu]'); if (b) ouvrir(b.dataset.lieu!); });
    effacer.addEventListener('click', () => { champ.value = ''; champ.focus(); proposer(); });
    retour?.addEventListener('click', () => ouvrir('LFOB'));
    forme.addEventListener('submit', (e) => {
      e.preventDefault();
      // Un code OACI complet passe tel quel (terrains étrangers compris), sinon la première proposition
      const l = trouver();
      const code = champ.value.trim().toUpperCase();
      if (/^[A-Z]{4}$/.test(code) && (!l.length || l[0][0] === code)) ouvrir(code);
      else if (l.length) ouvrir(l[0][0]);
    });
  }

  charger();
  setInterval(() => { if (!document.hidden) charger(); }, 10 * 60_000); // la source est relue toutes les 10 min
  setInterval(() => { if (!document.hidden && dernier) afficher(dernier); }, 60_000); // badges ACTIF / HORS HORAIRES à l'heure, même hors ligne
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (dernier) afficher(dernier); charger(); });
}

/* Vent et pistes (onglet Météo) : même bloc que le tableau de bord TV.
   Station Météo-France de Beauvais-Tillé (une mesure toutes les 6 min), METAR en secours si sa mesure a plus de 40 min. */
export function vent() {
  const boite = document.getElementById('vent');
  const info = document.getElementById('vent-info');
  if (!boite) return;
  const api = boite.dataset.api!;
  let coneAng: number | null = null;
  let charge = false;
  const hU = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  const charger = async () => {
    let d: { ok: boolean; mesures?: unknown; metar?: (Vent & { heure?: string | null }) | null } | null = null;
    try { d = await fetch(api, { cache: 'no-store' }).then((r) => r.json()); } catch { /* hors ligne */ }
    if (!d?.ok) { if (!charge) boite.innerHTML = '<p class="vide">Vent indisponible pour le moment.</p>'; return; }
    const o = lireMesure(d.mesures);
    const st = o && Date.now() - o.t < 40 * 60000 ? o : null;
    const metar = d.metar ?? null;
    const m = st ? ventStation(st) : metar;
    if (!m) { if (!charge) boite.innerHTML = '<p class="vide">Vent indisponible pour le moment.</p>'; return; }
    if (info) info.innerHTML = st ? `<span class="dot"></span>&nbsp;Station LFOB · ${hU(st.t)} UTC`
      : `<span class="dot ko"></span>&nbsp;Secours METAR ${metar?.heure ? hU(Date.parse(metar.heure)) + ' UTC' : ''}`;
    const { svg, gauche, droite, sous, qfus } = rendreVent(m, !!st, coneAng);
    boite.innerHTML = `<div class="vd"><div class="t"><span>${gauche}</span>${droite}</div>${sous}${ligneTemperature(st)}${svg}</div><div class="qfus">${qfus}</div>`;
    const g = boite.querySelector<SVGGElement>('.cone');
    if (g) {
      const v = Number(g.dataset.vers);
      if (coneAng != null && v !== coneAng) { g.getBoundingClientRect(); requestAnimationFrame(() => { g.style.transform = `rotate(${v}deg)`; }); }
      coneAng = v;
    } else coneAng = null;
    charge = true;
  };
  charger();
  setInterval(() => { if (!document.hidden) charger(); }, 2 * 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });
}

/* METAR voisins (onglet Météo) : même bloc que le METAR LFOB (src/lib/brut.ts). Les vents en altitude restent uniquement sur la TV. */
export function aero() {
  const vois = document.getElementById('voisins');
  if (!vois) return;
  const api = vois.dataset.api!;
  let charge = false;
  const charger = async () => {
    let d: { ok: boolean; voisins?: Voisin[] | null } | null = null;
    try { d = await fetch(api, { cache: 'no-store' }).then((r) => r.json()); } catch { /* hors ligne */ }
    if (!d?.ok && charge) return;
    const l = d?.voisins ?? [];
    vois.innerHTML = l.length ? rendreVoisinsBruts(l) : '<p class="vide">METAR indisponibles pour le moment.</p>';
    charge = true;
  };
  charger();
  setInterval(() => { if (!document.hidden) charger(); }, 5 * 60_000); // toutes les 5 min (copie serveur de 5 min)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); }); // au retour dans l'appli
}


/**
 * Documents des avions déposés depuis l'appli (onglet Admin) : rangés sur Cloudflare (base D1), ajoutés ici dans les fiches.
 * Un document de vol prend la place prévue pour son type (l'ancien passe dans l'historique) ;
 * un manuel, un guide, un mémo ou une checklist s'ajoute aux « Manuels du matériel ».
 * Les lignes sont copiées sur celles déjà dans la page, pour garder exactement le même style.
 */
type DocDepose = { id: string; avion: string; type: string; colonne: string; titre: string; debut: string | null; fin: string | null; fichier: string; archive: string | null; url?: string | null };
// Document du site retiré d'un avion depuis l'admin : il passe dans l'historique de la fiche
type DocSiteRetire = { doc: string; avion: string; archive: string };
const PLACE: Record<string, string> = {
  "Certificat d'immatriculation": 'immat', 'Certificat de navigabilité (CDN)': 'cdn', "Certificat d'examen de navigabilité (CEN)": 'cen',
  'Licence station radio': 'lsa', 'Certificat acoustique': 'acoustique', Assurance: 'assurance', 'Fiche de pesée et centrage': 'pesee', 'Manuel de vol': 'mdv',
};
export async function documentsDeposes() {
  const fiches = document.getElementById('fiches');
  if (!fiches) return;
  let docs: DocDepose[] = [];
  let retires: DocSiteRetire[] = [];
  try {
    const r = await fetch(url('/membre/api/documents'), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return;
    const j = await r.json();
    docs = j.docs || []; retires = j.site || [];
    // Liste à jour reçue : un document gardé hors ligne qui n'existe plus peut être oublié
    document.body.dataset.docsAvions = 'ok';
  } catch { return; }
  if (!docs.length && !retires.length) { document.dispatchEvent(new Event('docs-maj')); return; }
  const modeleLigne = fiches.querySelector<HTMLElement>('.doc.ligne:not(.manquant)') || fiches.querySelector<HTMLElement>('.doc.ligne');
  const modeleManuel = document.querySelector<HTMLElement>('.liste > .doc:not(.ligne)');
  const finIso = (d: string | null) => (d ? `${d}T12:00:00.000Z` : '');
  // Document du site ajouté à un avion : son adresse d'origine ; sinon le fichier rangé dans la base
  const lienDe = (d: DocDepose) => (d.url ? url(d.url) : url(`/membre/api/documents/${d.id}`));
  const ligne = (d: DocDepose, nom: string) => {
    if (!modeleLigne) return null;
    const a = modeleLigne.cloneNode(true) as HTMLAnchorElement;
    a.classList.remove('manquant', 'vide');
    a.removeAttribute('role');
    a.href = lienDe(d); a.target = '_blank'; a.rel = 'noopener';
    a.dataset.doc = 'd1-' + d.id;
    a.querySelector('strong')!.textContent = nom;
    let val = a.querySelector<HTMLElement>('.lg-val');
    if (!val) {
      // le modèle était une place vide : on reprend le bloc d'état d'une autre ligne
      const v = fiches.querySelector<HTMLElement>('.doc.ligne .lg-val');
      if (v) { val = v.cloneNode(true) as HTMLElement; a.append(val); }
    }
    const b = val?.querySelector<HTMLElement>('.badge');
    if (b) {
      b.dataset.fin = finIso(d.fin); b.dataset.debut = finIso(d.debut); b.dataset.titre = d.titre; b.dataset.vers = 'avions';
      if (!d.fin) delete b.dataset.fin;
      if (!d.debut) delete b.dataset.debut;
    }
    return a;
  };
  const manuel = (d: DocDepose) => {
    if (!modeleManuel) return null;
    const a = modeleManuel.cloneNode(true) as HTMLAnchorElement;
    a.classList.remove('vide', 'manquant');
    a.href = lienDe(d); a.target = '_blank'; a.rel = 'noopener';
    a.dataset.doc = 'd1-' + d.id;
    // un document du site ajouté à un avion garde son nom tel quel
    a.querySelector('strong')!.textContent = d.url ? d.titre.replace(/^(Manuel|Guide|Mémo|Checklist) - /, '') : d.titre.replace(/^(Manuel|Guide|Mémo|Checklist) - /, '$1 · ');
    a.querySelector('.valid')?.remove(); a.querySelector('.meta')?.remove();
    const t = a.querySelector<HTMLElement>('.type');
    if (t) { t.textContent = /\.(mp4|mov|webm)$/i.test(d.fichier) || /youtu|vimeo/.test(d.url || '') ? 'VIDÉO' : d.url && !/^\//.test(d.url) ? 'LIEN' : 'PDF'; t.classList.remove('attente'); }
    return a;
  };
  const histo = (f: HTMLElement, el: HTMLElement) => {
    const h = f.querySelector<HTMLDetailsElement>('.histo');
    if (!h) { el.remove(); return; }
    h.hidden = false;
    h.querySelector('.liste')?.append(el);
    const s = h.querySelector('summary');
    if (s) s.textContent = `Historique (${h.querySelectorAll('.liste > *').length})`;
  };
  // Documents du site retirés d'un avion : dans l'historique ; une place de vol vidée affiche « Non disponible »
  for (const s of retires) {
    const f = fiches.querySelector<HTMLElement>(`[data-ims="${s.avion}"]`);
    const el = f?.querySelector<HTMLElement>(`[data-doc="${CSS.escape(s.doc)}"]:not(.histo *)`);
    if (!f || !el) continue;
    if (el.dataset.place) {
      const vide = el.cloneNode(true) as HTMLElement;
      vide.classList.add('manquant'); vide.removeAttribute('href'); vide.removeAttribute('data-doc'); vide.setAttribute('role', 'group');
      vide.querySelector('.lg-val')?.remove();
      el.replaceWith(vide);
      delete el.dataset.place;
    }
    histo(f, el);
    const m = f.querySelector<HTMLElement>('[data-manuels]');
    if (m && !m.children.length) f.querySelector<HTMLElement>('[data-manuels-t]')?.setAttribute('hidden', '');
  }
  // du plus ancien au plus récent : le dernier déposé finit à sa place
  for (const d of [...docs].reverse()) {
    const f = fiches.querySelector<HTMLElement>(`[data-ims="${d.avion}"]`);
    if (!f) continue;
    if (d.colonne === 'manuel') {
      const el = manuel(d);
      const liste = f.querySelector<HTMLElement>('[data-manuels]');
      if (el && liste) { (d.archive ? histo(f, el) : liste.prepend(el)); f.querySelector<HTMLElement>('[data-manuels-t]')?.removeAttribute('hidden'); }
      continue;
    }
    const nom = d.type === 'Autre document de vol' ? d.titre.replace(`${d.avion} - `, '') : f.querySelector<HTMLElement>(`[data-place="${PLACE[d.type]}"] strong`)?.textContent || d.type;
    const el = ligne(d, nom);
    if (!el) continue;
    if (d.archive) { histo(f, el); continue; }
    const place = PLACE[d.type] && f.querySelector<HTMLElement>(`.compacte [data-place="${PLACE[d.type]}"]`);
    if (place) {
      el.dataset.place = PLACE[d.type];
      place.replaceWith(el);
      // l'ancien document (s'il y en avait un) passe dans l'historique
      if (!place.classList.contains('manquant')) { delete place.dataset.place; histo(f, place); }
    } else f.querySelector('.compacte')?.append(el);
  }
  badges();
  document.dispatchEvent(new Event('docs-maj'));
}

/* Ciel au lever et au coucher du soleil à LFOB (prévision Sunsethue, modèle ICON) : aujourd'hui et demain. */
type EvCiel = { type: 'lever' | 'coucher'; heure: string; prevision: boolean; qualite: number | null; nuages: number | null; doree?: string[] | null; bleue?: string[] | null };
const NIVEAUX_CIEL = ['Mauvais', 'Moyen', 'Bon', 'Très beau', 'Exceptionnel'];
const niveauCiel = (q: number) => Math.min(4, Math.max(0, Math.ceil(q * 5 - 1e-9) - 1));

export function rendreCiel(evts: EvCiel[], maintenant = new Date()): string {
  const jours = new Map<string, Partial<Record<'lever' | 'coucher', EvCiel>>>();
  for (const e of evts) {
    const j = jourParis(new Date(e.heure));
    if (!jours.has(j)) jours.set(j, {});
    jours.get(j)![e.type] = e;
  }
  const auj = jourParis(maintenant);
  const dem = jourParis(new Date(maintenant.getTime() + 86400000));
  const nomJour = (j: string) => j === auj ? "Aujourd'hui" : j === dem ? 'Demain'
    : new Date(`${j.slice(0, 4)}-${j.slice(4, 6)}-${j.slice(6, 8)}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).replace(/^./, (c) => c.toUpperCase());
  const ICONE = {
    lever: '<svg class="cl-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0M12 9V2M8.5 5.5 12 2l3.5 3.5M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1"/></svg>',
    coucher: '<svg class="cl-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0M12 2v7M15.5 5.5 12 9 8.5 5.5M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1"/></svg>',
  };
  const evenement = (type: 'lever' | 'coucher', e?: EvCiel) => {
    const nom = type === 'lever' ? 'Lever' : 'Coucher';
    if (!e) return `<span class="cl-ev cl-vide" title="${nom}">${ICONE[type]}<span class="cl-h">–</span></span>`;
    const h = new Date(e.heure);
    const passe = h.getTime() < maintenant.getTime();
    const heure = `<span class="cl-h">${heureLocale(h)}<small>LT</small></span>`;
    const nuages = e.nuages != null ? ` · nuages ${Math.round(e.nuages * 100)} %` : '';
    if (!e.prevision || e.qualite == null) return `<span class="cl-ev${passe ? ' cl-passe' : ''}" title="${nom}">${ICONE[type]}${heure}<span class="cl-pill cl-sans">–</span></span>`;
    const n = niveauCiel(e.qualite);
    return `<span class="cl-ev cl-${n}${passe ? ' cl-passe' : ''}" title="${nom} ${heureLocale(h)} : ${NIVEAUX_CIEL[n]}${nuages}">${ICONE[type]}${heure}<span class="cl-pill">${NIVEAUX_CIEL[n]}</span></span>`;
  };
  // Heure bleue et heure dorée (Sunsethue « magics » : [début, fin] en UTC), dans l'ordre du temps (version A d'Hugo, 12/12)
  const plage = (v?: string[] | null) => (Array.isArray(v) && v.length === 2 && v.every((x) => !Number.isNaN(Date.parse(x)))
    ? `${heureLocale(new Date(v[0]))}–${heureLocale(new Date(v[1]))}` : '');
  const magiques = (e?: EvCiel) => {
    if (!e) return '';
    const b = plage(e.bleue), d = plage(e.doree);
    const l = (k: string, nom: string, v: string) => (v ? `<span class="cl-m-${k}"><i></i>${nom} ${v}</span>` : '');
    const lignes = e.type === 'lever' ? l('b', 'Bleue', b) + l('d', 'Dorée', d) : l('d', 'Dorée', d) + l('b', 'Bleue', b);
    return lignes ? `<span class="cl-mag${new Date(e.heure).getTime() < maintenant.getTime() ? ' cl-passe' : ''}">${lignes}</span>` : '';
  };
  const bloc = (type: 'lever' | 'coucher', e?: EvCiel) => `<div class="cl-bloc">${evenement(type, e)}${magiques(e)}</div>`;
  return [...jours.entries()].sort(([a], [b]) => a.localeCompare(b)).filter(([j]) => j >= auj).slice(0, 2)
    .map(([j, e]) => `<div class="cl-jour"><span class="cl-j">${nomJour(j)}</span>${bloc('lever', e.lever)}${bloc('coucher', e.coucher)}</div>`).join('');
}

export function ciel() {
  const zone = document.getElementById('ciel');
  if (!zone) return;
  const api = zone.dataset.api!;
  // Heure bleue / dorée masquées : toucher un lever ou un coucher les affiche (ou les masque) pour tout le bloc (Hugo, 12/12)
  zone.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('.cl-bloc, .cl-plus')) return;
    zone.classList.toggle('cl-ouvert');
  });
  let d: { ok: boolean; evenements?: EvCiel[] } | null = null;
  const afficher = () => {
    // Bouton d'invitation (chevron animé) ; masqué sur PC où tout reste déplié (Hugo, 12/12)
    zone.innerHTML = d?.evenements?.length ? rendreCiel(d.evenements) + '<button type="button" class="cl-plus"><span class="cl-plus-o">Voir l’heure bleue et l’heure dorée</span><span class="cl-plus-f">Masquer l’heure bleue et l’heure dorée</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' : '<p class="vide">Prévision indisponible pour le moment.</p>';
  };
  const charger = async () => {
    let r: typeof d = null;
    try { r = await fetch(api, { cache: 'no-store' }).then((x) => x.json()); } catch { /* hors ligne */ }
    if (r?.ok || !d) d = r;
    afficher();
  };
  charger();
  setInterval(() => { if (!document.hidden) charger(); }, 30 * 60_000);
}

// Onglet Météo, tablette et PC (2 colonnes) : « METAR voisins » et « Couleurs du ciel » vont chacun dans la colonne
// qui donne la page la moins haute (comme grandEcran de Perfs). On essaie les 4 placements possibles et on garde
// le plus court ; à égalité, la place d'origine (colonne de droite). Téléphone (1 colonne) : place d'origine.
export function equilibrerMeteo(): void {
  const g = document.querySelector<HTMLElement>('#vue-terrain .col-g');
  const d = document.querySelector<HTMLElement>('#vue-terrain .col-d');
  const cartes = [document.querySelector<HTMLElement>('.bloc-voisins'), document.querySelector<HTMLElement>('.bloc-ciel')]
    .filter((c): c is HTMLElement => !!c);
  if (!g || !d || !cartes.length) return;
  const placer = (choix: number[]) => cartes.forEach((c, i) => {
    const col = choix[i] ? g : d;
    if (c.parentElement !== col || col.lastElementChild !== c) col.appendChild(c);
  });
  const hauteur = (col: HTMLElement) => Math.max(0, ...[...col.children].map((e) => e.getBoundingClientRect().bottom));
  let attente = 0;
  const calculer = () => {
    attente = 0;
    const deuxColonnes = matchMedia('(min-width: 760px)').matches;
    if (!deuxColonnes) { placer(cartes.map(() => 0)); return; }
    if (!g.offsetParent) return; // onglet masqué : on recalculera à l'affichage
    const actuel = cartes.map((c) => (c.parentElement === g ? 1 : 0));
    let meilleur: number[] = actuel, min = Infinity;
    for (let n = 0; n < 1 << cartes.length; n++) {
      const choix = cartes.map((_, i) => (n >> i) & 1);
      placer(choix);
      const h = Math.max(hauteur(g), hauteur(d));
      if (h < min - 2) { min = h; meilleur = choix; }
    }
    placer(meilleur);
  };
  const plusTard = () => { if (!attente) attente = requestAnimationFrame(calculer); };
  const ro = new ResizeObserver(plusTard);
  // Le contenu change (TAF chargé, ciel déplié…) : on observe l'intérieur des cartes, pas les colonnes
  document.querySelectorAll<HTMLElement>('#vue-terrain .bloc-vent, #vue-terrain .carte-lfob, #voisins, #ciel').forEach((e) => ro.observe(e));
  ro.observe(document.getElementById('vue-terrain')!);
  addEventListener('resize', plusTard);
  plusTard();
}
