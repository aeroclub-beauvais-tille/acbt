// Intègre l'appli « Performances » (dépôt aeroclub-beauvais-tille/calculateurperformances) dans l'espace membre,
// sous /membre/perfs/ : même adresse que l'appli membre, donc elle s'ouvre dedans, sans barre de navigateur,
// et garde ses réglages (avion, pilote, marge…) dans la même mémoire.
//
// Lancé à chaque publication (npm run build) : les modifications faites sur Perfs arrivent toutes seules.
// Si le dépôt n'est pas joignable, la copie déjà présente dans public/membre/perfs/ est gardée telle quelle.
//
//   node scripts/importer-perfs.mjs            → télécharge la dernière version
//   node scripts/importer-perfs.mjs <dossier>  → utilise un dossier local
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEPOT = 'https://github.com/aeroclub-beauvais-tille/calculateurperformances';
// Fonctions serveur de Perfs (OpenAIP, archive des fiches) :
// - sur Cloudflare, elles sont dans ce site (functions/openaip.js, functions/api/fiches.js) : adresses relatives ;
// - ailleurs (GitHub Pages, sans serveur), on garde celles de l'hébergement d'origine de Perfs.
const ANCIEN_SERVEUR = 'https://prepa-vols-acbt.pages.dev';
const SERVEUR = process.env.CF_PAGES ? '' : ANCIEN_SERVEUR;
// Archive des fiches : une seule base pour tout le club, celle de l'hébergement d'origine de Perfs.
// Les fiches faites depuis l'espace membre et celles faites sur prepa-vols-acbt.pages.dev arrivent au même endroit,
// et la page Archives de l'espace membre affiche la même liste.
// 2026-12-10 (Hugo) : sur acbt60.fr, les fiches sont rangées dans la base D1 du site (table fiches, /api/fiches),
// plus sur prepa-vols-acbt (anciennes fiches abandonnées). Ailleurs (GitHub Pages), on garde l'archive d'origine.
const ARCHIVE = SERVEUR === '' ? '' : ANCIEN_SERVEUR;
const CIBLE = 'public/membre/perfs';

let src = process.argv[2];
let temp;
if (!src) {
  temp = mkdtempSync(join(tmpdir(), 'perfs-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', '--quiet', DEPOT, temp], { stdio: 'inherit', timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    src = temp;
  } catch {
    console.warn('[perfs] dépôt injoignable : copie existante conservée.');
    adapterCopie();
    process.exit(0);
  }
}

// Copie déjà présente : sur Cloudflare, ses appels serveur passent par les fonctions de ce site.
function adapterCopie() {
  for (const f of ['index.html', 'archives.html', 'documentation.html']) {
    const chemin = join(CIBLE, f);
    if (existsSync(chemin)) writeFileSync(chemin, navAppli(f === 'archives.html' ? bandeauArchives(readFileSync(chemin, 'utf8')) : readFileSync(chemin, 'utf8')));
  }
  if (SERVEUR === ANCIEN_SERVEUR) return;
  for (const f of ['index.html', 'archives.html']) {
    const chemin = join(CIBLE, f);
    if (existsSync(chemin)) writeFileSync(chemin, readFileSync(chemin, 'utf8').split(ANCIEN_SERVEUR + '/openaip').join(SERVEUR + '/openaip'));
  }
}

// Appli installée sur iPhone : passer d'une page à l'autre sans empiler l'historique (flou d'iOS 26), comme dans l'espace membres
const NAV = '<script src="/membre/nav-appli.js"></script>';
function navAppli(html) { return html.includes(NAV) ? html : html.replace('</head>', NAV + '\n</head>'); }

// Archives : même bandeau que les autres pages de l'appli (BarreMembre) : marine, 54 px, logo 40 px blanc, titre 16,8 px
const BANDEAU = '<style id="bandeau-acbt">:root{--bar:#082B50;--bar-ink:#fff}'
  + '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bar:#0a1124;--bar-ink:#eef2fa}}:root[data-theme="dark"]{--bar:#0a1124;--bar-ink:#eef2fa}'
  + '.topbar{background:var(--bar);border-bottom:0;backdrop-filter:none;-webkit-backdrop-filter:none}'
  + '.topbar .topbar-in{max-width:none;min-height:calc(54px + env(safe-area-inset-top,0px));padding:env(safe-area-inset-top,0px) 14px 0;gap:10px}'
  + '.topbar .back{width:22px;height:38px;margin:0 -4px 0 -6px;color:var(--bar-ink);border-radius:0}'
  + '.topbar .brand-logo{height:40px;color:var(--bar-ink)}'
  + '.topbar .brand{font:800 16.8px/normal var(--body);letter-spacing:-.01em;color:var(--bar-ink)}'
  + '@media (min-width:900px){.topbar .topbar-in{padding-inline:max(14px,calc((100% - 980px)/2 + 14px))}}'
  + '@media (min-width:1100px){.topbar .topbar-in{padding-inline:max(14px,calc((100% - 1760px)/2 + 28px))}}</style>';
function bandeauArchives(html) { return html.includes('id="bandeau-acbt"') ? html : html.replace('</head>', BANDEAU + '\n</head>'); }

const lire = (f) => readFileSync(join(src, f), 'utf8');

// acbt60.fr : archives réservées aux comptes Administrateur, sans aucun mot de passe à saisir (demande d'Hugo, 09/12/2026).
// La clé admin du compte (gardée sur l'appareil à la connexion) est acceptée directement par /api/fiches du site,
// base D1 du site. Compte membre : message + bouton pour se reconnecter avec un compte admin.
function archivesAdmin(html) {
  html = html.replace('</head>', '<script>try{var a=localStorage.getItem("acbt-admin-alertes");a?sessionStorage.setItem("acbt-archives-pw",a):sessionStorage.removeItem("acbt-archives-pw");}catch(e){}</script>\n</head>');
  html = remplacer(html,
    '<input class="inp" id="pw" type="password" autocomplete="current-password" placeholder="Mot de passe des archives" aria-label="Mot de passe des archives" required>\n      <button class="btn pri" type="submit">Ouvrir les archives</button>',
    '<p class="admin-seul">Les archives sont réservées aux administrateurs. Vous êtes connecté avec un compte membre : reconnectez-vous avec un compte administrateur pour les voir.</p>\n      <button class="btn pri" type="submit">Se connecter avec un compte admin</button>',
    'archives.html');
  html = html.replace('</style>', '.admin-seul{margin:0 0 6px;color:var(--muted);line-height:1.45}</style>');
  // Bouton : ferme la session membre, puis écran de connexion qui ramène ici
  html = remplacer(html,
    "$('loginForm').addEventListener('submit', e => { e.preventDefault(); pw = $('pw').value.trim(); $('loginMsg').textContent = ''; enter(); });",
    "$('loginForm').addEventListener('submit', async e => { e.preventDefault(); try { ['acbt-membre', 'acbt-admin-alertes', 'acbt-compte', 'acbt-compte-perso'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem(KEY); } catch (_) {} try { await fetch('/api/deconnexion', { method: 'POST', credentials: 'same-origin' }); } catch (_) {} location.href = '/membre/connexion/?retour=' + encodeURIComponent('/membre/perfs/archives.html'); });",
    'archives.html');
  html = remplacer(html, "e.status === 401 || e.status === 403 ? 'Mot de passe incorrect.' : e.message", "e.status === 401 || e.status === 403 ? '' : e.message", 'archives.html');
  // Pas de « Se déconnecter » : l'accès suit le compte de l'espace membre
  html = remplacer(html, "$('logout').hidden = false;", '', 'archives.html');
  // Compte admin : on ne montre pas l'écran « réservé » pendant le chargement ; en cas de panne, seulement l'erreur
  html = remplacer(html, "  if (pw) enter();", "  if (pw) { $('loginCard').hidden = true; enter(); }", 'archives.html');
  html = remplacer(html, "$('loginCard').hidden = false; $('app').hidden = true; $('band').hidden = true;",
    "$('loginCard').hidden = false; $('app').hidden = true; $('band').hidden = true; if (e.status !== 401 && e.status !== 403) { $('loginCard').querySelector('.admin-seul').hidden = true; $('loginCard').querySelector('button').hidden = true; }", 'archives.html');
  return html;
}
function remplacer(texte, avant, apres, fichier) {
  if (!texte.includes(avant)) throw new Error(`[perfs] « ${avant} » introuvable dans ${fichier} : à adapter.`);
  return texte.split(avant).join(apres);
}

const RETOUR = '<a class="icon-btn perfs-retour" href="../#preparer" aria-label="Retour à l\'espace membres" title="Espace membres">'
  + '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></a>\n    ';

try {
  let index = lire('index.html');
  // Pas de manifeste propre : la page fait partie de l'appli « Espace membres ».
  index = remplacer(index, '<link rel="manifest" href="/manifest.json"/>', '', 'index.html');
  index = remplacer(index, 'href="/icons/', 'href="icons/', 'index.html');
  // Un seul service worker : celui de l'espace membre garde aussi Perfs pour le hors-ligne.
  index = remplacer(index, "navigator.serviceWorker.register('/sw.js')", 'Promise.resolve()', 'index.html');
  index = remplacer(index, '`/openaip?', '`' + SERVEUR + '/openaip?', 'index.html');
  index = remplacer(index, "'/api/fiches'", `'${ARCHIVE}/api/fiches'`, 'index.html');
  // Bandeau identique à l'espace membre : comme là-bas, toucher le logo et le titre ramène à l'espace membres (onglet Préparer).
  // Flèche ‹ devant le logo, comme dans le bandeau des autres pages de l'appli (BarreMembre)
  index = remplacer(index, '<div class="brand-wrap">', RETOUR + '<a class="brand-wrap" href="../#preparer" aria-label="Retour à l\'espace membres">', 'index.html');
  index = index.replace('</head>', '<style>.topbar .topbar-in .perfs-retour{width:22px;margin:0 4px 0 -6px}.topbar .topbar-in .perfs-retour svg{width:22px;height:22px;stroke-width:2.4}</style>\n</head>');
  index = remplacer(index, '</h1></div>', '</h1></a>', 'index.html');

  let doc = lire('documentation.html').split('href="/icons/').join('href="icons/');
  let archives = lire('archives.html');
  if (SERVEUR === '') archives = archivesAdmin(archives);
  else {
    archives = archives.split("fetch('/api/fiches").join(`fetch('${ARCHIVE}/api/fiches`);
    // Connecté en admin dans l'espace membre : le mot de passe admin gardé sur l'appareil ouvre directement les archives
    archives = archives.replace('</head>', '<script>try{if(!sessionStorage.getItem("acbt-archives-pw")){var a=localStorage.getItem("acbt-admin-alertes");if(a)sessionStorage.setItem("acbt-archives-pw",a);}}catch(e){}</script>\n</head>');
  }

  rmSync(CIBLE, { recursive: true, force: true });
  mkdirSync(CIBLE, { recursive: true });
  writeFileSync(join(CIBLE, 'index.html'), navAppli(index));
  writeFileSync(join(CIBLE, 'documentation.html'), navAppli(doc));
  writeFileSync(join(CIBLE, 'archives.html'), navAppli(bandeauArchives(archives)));
  for (const d of ['fonts', 'icons']) if (existsSync(join(src, d))) cpSync(join(src, d), join(CIBLE, d), { recursive: true });
  console.log('[perfs] appli Performances intégrée dans', CIBLE);
} catch (e) {
  // Perfs a changé de forme : on garde l'ancienne copie plutôt que de publier une appli cassée.
  console.warn(String(e.message || e), '— copie existante conservée.');
  adapterCopie();
} finally {
  if (temp) rmSync(temp, { recursive: true, force: true });
}
