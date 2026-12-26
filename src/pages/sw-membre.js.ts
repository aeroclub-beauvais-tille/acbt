// Service worker de l'appli « Espace membre » : garde les pages et les documents des pilotes pour qu'ils s'ouvrent sans réseau.
// Il est placé à la racine du site et enregistré deux fois (voir enregistrer() dans membre-app.ts) :
// portée /membre/ pour l'appli et ses notifications, portée racine pour servir aussi les fichiers de /uploads/membre/.
// Il ne s'occupe que de l'espace membre : le reste du site fonctionne exactement comme avant.
import type { APIRoute } from 'astro';
import { url } from '../lib/utils';
import { fichiersMembre, versionAppli } from '../lib/membre';

export const GET: APIRoute = async () => {
  const { liste } = await fichiersMembre();
  const conf = {
    version: versionAppli(liste),
    racine: url('/'),
    membre: url('/membre/'),
    connexion: url('/membre/connexion/'),
    perfs: url('/membre/perfs/'),
    docs: url('/uploads/membre/'),
    coquille: [url('/membre/'), url('/membre/checklists/'), url('/membre/connexion/'), url('/membre/manifest.webmanifest'), url('/icones/acbt-192.png'), url('/icones/acbt-512.png'), url('/uploads/logo/logo-acbt.png')],
    fichiers: liste,
  };
  const code = `const C = ${JSON.stringify(conf)};
const APP = 'acbt-membre-app-' + C.version;
const DOCS = 'acbt-membre-docs';
// Documents que la personne a choisi de garder hors ligne (icône sur chaque document, voir src/scripts/membre-hors-ligne.ts)
const CHOISIS = 'acbt-membre-choisis';
// Adresse de chaque document → adresse avec son empreinte (?v=…)
const VERSIONS = Object.fromEntries(C.fichiers.map((f) => [f.split('?')[0], f]));

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(APP);
    // « reload » : on va chercher la version en ligne, jamais une copie ancienne du navigateur
    await cache.addAll(C.coquille.map((u) => new Request(u, { cache: 'reload' })));
    // Styles et scripts de la page, pour qu'elle s'affiche correctement hors ligne
    // (page d'accueil de l'appli et outil Checklists et ATIS, utilisé en vol)
    const html = (await Promise.all([C.membre, C.membre + 'checklists/'].map(async (p) => { const r = await cache.match(p); return r ? r.text() : ''; }))).join('');
    const assets = [...new Set([
      ...[...html.matchAll(/(?:href|src)="([^"]*\\/_astro\\/[^"]+)"/g)].map((m) => m[1]),
      // Photos de la page (en-tête, avions, logos des outils)
      ...[...html.matchAll(/["'(]([^"'()\\s]*\\/uploads\\/(?!membre\\/)[^"'()\\s]+\\.(?:jpe?g|png|webp|svg|gif))/gi)].map((m) => m[1]),
    ])];
    await Promise.all(assets.map((a) => cache.add(a).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('acbt-membre-app-') && k !== APP) await caches.delete(k);
    // Seuls les documents choisis (icône « hors ligne ») restent sur l'appareil : les copies faites à l'ouverture sont effacées
    await caches.delete(DOCS);
    await self.clients.claim();
  })());
});

const depuisMembre = (req) => {
  try { return new URL(req.referrer).pathname.startsWith(C.membre); } catch { return false; }
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // Route .gpx « partagée » depuis SDVFR, SkyDemon… : gardée un instant, puis Préparation des vols l'importe
  if (req.method === 'POST' && new URL(req.url).pathname === C.perfs + 'partage-gpx') {
    e.respondWith((async () => {
      try {
        const fd = await req.formData();
        const f = fd.getAll('gpx').find((x) => x && typeof x.text === 'function');
        if (f) await (await caches.open('acbt-share')).put('/shared-gpx', new Response(await f.text(), { headers: { 'Content-Type': 'application/gpx+xml' } }));
      } catch { /* fichier illisible : Préparation des vols s'ouvre simplement */ }
      return Response.redirect(C.perfs + '?gpx=partage', 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const ici = u.origin === self.location.origin;

  // Téléchargement demandé par l'appli pour garder un document hors ligne : directement au réseau
  if (req.headers.has('x-acbt-hors-ligne')) return;
  // Fichier d'un document déposé depuis l'appli (avion ou club) gardé hors ligne par choix : la copie de l'appareil
  const fichierAppli = ici && (u.pathname.startsWith(C.membre + 'api/documents/') || u.pathname.startsWith(C.membre + 'api/documents-club/'));
  if (fichierAppli) {
    e.respondWith((async () => {
      const garde = await (await caches.open(CHOISIS)).match(u.pathname);
      if (garde) return garde;
      // Pas choisi : jamais gardé, ni par l'appli ni par le navigateur (sans réseau, il ne s'ouvre pas)
      if (req.headers.has('range')) return fetch(req);
      return fetch(u.href, { credentials: 'same-origin', cache: 'no-cache' });
    })());
    return;
  }

  // Données en direct de l'espace membre (ex. MAA reçus par mail) et API du site (/api/…) : le réseau d'abord,
  // la dernière réponse si hors ligne. /api/ était servi depuis la copie gardée : le défi de connexion par empreinte
  // était celui de la fois d'avant, déjà utilisé, et le 1er essai échouait toujours.
  if (ici && (u.pathname.startsWith(C.membre + 'api/') || u.pathname.startsWith(C.racine + 'api/'))) {
    e.respondWith((async () => {
      try {
        const rep = await fetch(req);
        if (rep.ok && !rep.redirected) (await caches.open(APP)).put(u.pathname, rep.clone());
        return rep;
      } catch {
        return (await caches.match(u.pathname)) || Response.error();
      }
    })());
    return;
  }

  // Pages de l'espace membre : la version en ligne d'abord, la copie gardée si pas de réseau
  if (req.mode === 'navigate' && ici && u.pathname.startsWith(C.membre)) {
    e.respondWith((async () => {
      try {
        const rep = await fetch(req);
        if (rep.ok && !rep.redirected) (await caches.open(APP)).put(u.pathname, rep.clone());
        return rep;
      } catch {
        return (await caches.match(u.pathname, { ignoreSearch: true })) || (await caches.match(C.membre));
      }
    })());
    return;
  }

  // Documents des pilotes : la copie de l'appareil s'ils ont été choisis « hors ligne », sinon le réseau seulement
  if (ici && u.pathname.startsWith(C.docs)) {
    e.respondWith((async () => {
      const cle = VERSIONS[u.pathname] || u.pathname;
      const garde = await (await caches.open(CHOISIS)).match(cle);
      if (garde) return garde;
      if (req.headers.has('range')) return fetch(req);
      return fetch(cle, { credentials: 'same-origin', cache: 'no-cache' });
    })());
    return;
  }

  // Styles, scripts (fichiers /_astro/, dont le nom change à chaque version), polices et images utilisés par l'espace membre : copie gardée, rafraîchie en arrière-plan
  if ((ici && (depuisMembre(req) || u.pathname.startsWith(C.racine + '_astro/'))) || /^fonts\\.(googleapis|gstatic)\\.com$/.test(u.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(APP);
      const garde = await cache.match(req);
      const frais = fetch(req).then((rep) => { if (rep.ok || rep.type === 'opaque') cache.put(req, rep.clone()); return rep; }).catch(() => garde);
      return garde || frais;
    })());
    return;
  }

  // Photos appelées par une feuille de style (ex. l'en-tête) : la copie gardée seulement si le réseau manque
  if (ici && u.pathname.startsWith(C.racine + 'uploads/')) {
    e.respondWith(fetch(req).catch(async () => (await caches.match(u.pathname)) || Response.error()));
  }
});
// Notifications : le titre et le texte arrivent chiffrés dans la notification (le navigateur les déchiffre).
// Notification vide (téléphone abonné avant le chiffrement) : on va lire la dernière alerte (cookie membre compris).
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let a = null;
    try { if (e.data) a = e.data.json(); } catch { a = null; }
    if (!a || !a.titre) {
      try {
        const r = await fetch(C.membre + 'api/alertes/derniere', { credentials: 'same-origin', cache: 'no-store' });
        if (r.ok) a = (await r.json()).alerte;
      } catch { /* hors ligne */ }
    }
    const titre = ((a && a.important) ? 'Important : ' : '') + ((a && a.titre) || 'Alerte ACBT');
    // Options d'affichage (web.dev, « Display a notification ») : badge = petite icône blanche de la barre d'état Android,
    // timestamp = heure de l'envoi, lang = français ; une alerte météo reste à l'écran jusqu'à ce qu'on la touche (ordinateur)
    // et fait vibrer plus nettement le téléphone.
    const meteo = !!(a && a.tag && /^acbt-(lvp|maa)/.test(a.tag));
    // Message du club « Important » : titre précédé de « Important », reste à l'écran, vibration marquée
    const important = !!(a && a.important);
    // Fin des LVP / Pré-LVP : bonne nouvelle, notification silencieuse (ni son, ni vibration)
    const finLvp = !!(a && a.tag === 'acbt-lvp' && /^Fin des/.test(a.titre || ''));
    const fort = (meteo && !finLvp) || important;
    const quand = Date.parse((a && a.date) || '');
    await self.registration.showNotification(titre, {
      body: (a && a.texte) || "Ouvrez l'appli pour voir le détail.",
      icon: C.racine + 'icones/acbt-192.png',
      badge: C.racine + 'icones/acbt-badge-96.png',
      lang: 'fr',
      dir: 'ltr',
      timestamp: isNaN(quand) ? Date.now() : quand,
      tag: (a && a.tag) || 'acbt-alerte-' + ((a && a.date) || Date.now()),
      renotify: !!(a && a.tag) && !finLvp,
      requireInteraction: fort,
      silent: finLvp,
      ...(finLvp ? {} : { vibrate: fort ? [300, 150, 300, 150, 300] : [200, 100, 200] }),
      data: { lien: (a && a.lien) || C.membre },
    });
    await pastille();
    // Appli déjà ouverte : elle affiche le message tout de suite, en plein écran
    const fen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const f of fen) f.postMessage({ type: 'acbt-notif', notif: { titre: (a && a.titre) || titre, important, texte: (a && a.texte) || '', lien: (a && a.lien) || '', date: (a && a.date) || new Date().toISOString() } });
  })());
});

// Pastille sur l'icône de l'appli : nombre de notifications encore affichées (effacée à l'ouverture de l'appli)
async function pastille() {
  try {
    const n = (await self.registration.getNotifications()).length;
    if (n && self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
    else if (self.navigator.clearAppBadge) await self.navigator.clearAppBadge();
  } catch { /* navigateur sans pastille */ }
}
self.addEventListener('notificationclose', (e) => e.waitUntil(pastille()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(pastille());
  const lien = new URL((e.notification.data && e.notification.data.lien) || C.membre, self.location.origin).href;
  e.waitUntil((async () => {
    const fen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // De préférence une fenêtre de l'appli (pas un onglet du site public ouvert dans Chrome)
    const appli = fen.filter((f) => f.url.startsWith(self.location.origin + C.membre));
    for (const f of appli.length ? appli : fen) if (f.url.startsWith(self.location.origin) && 'navigate' in f) { await f.focus(); return f.navigate(lien); }
    return self.clients.openWindow(lien);
  })());
});
`;
  return new Response(code, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
};
