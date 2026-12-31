// Garde de l'espace membre sur Cloudflare Pages : /membre/ et /uploads/membre/ ne s'ouvrent qu'avec le cookie de session.
// L'écran de connexion, l'icône et la fiche de l'appli restent accessibles à tous.
import { egal, jetonDash, lireCookieDash, motDePasseDash } from './_session.js';
import { session } from './_comptes.js';
import { aCompter, compter } from './_visites.js';
import { rappelDocs } from './_rappels.js';
import { veilleNotam } from './_notam_veille.js';

const LIBRES = ['/membre/connexion', '/membre/mot-de-passe', '/membre/manifest.webmanifest'];

// Chaque page vue par un vrai navigateur est comptée (voir _visites.js), sans ralentir la réponse.
export async function onRequest(context) {
  const adresse = deplacer(context.request);
  if (adresse) return adresse;
  let rep = await garde(context);
  // Une seule adresse pour les moteurs de recherche : acbt60.fr. Les autres (acbt60.pages.dev, aperçus) ne sont pas indexées.
  if (new URL(context.request.url).hostname !== DOMAINE) {
    rep = new Response(rep.body, rep);
    rep.headers.set('X-Robots-Tag', 'noindex');
  }
  try {
    const url = new URL(context.request.url);
    if (aCompter(context.request, rep, url)) context.waitUntil(compter(context.request, context.env, url));
    // Rappels d'expiration des documents avion : une fois par jour (voir _rappels.js)
    context.waitUntil(rappelDocs(context.env, url.origin).catch(() => {}));
    // Nouveaux NOTAM LFOB pour les admins qui l'ont choisi : au plus toutes les 10 min (voir _notam_veille.js)
    context.waitUntil(veilleNotam(context.env, url.origin, globalThis.caches?.default, context.waitUntil.bind(context)).catch(() => {}));
  } catch { /* jamais bloquant */ }
  return rep;
}

const DOMAINE = 'acbt60.fr';
// Pages de l'appli (membres, TV, API) : elles restent servies aussi sur acbt60.pages.dev, pour ne rien casser chez qui l'a installée là.
const APPLI = ['/membre', '/dashboard', '/api/', '/uploads/membre/', '/admin', '/statistiques', '/openaip'];

// www.acbt60.fr et acbt60.pages.dev renvoient définitivement (301) vers la même page sur acbt60.fr.
function deplacer(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const u = new URL(request.url);
  const www = u.hostname === 'www.' + DOMAINE;
  const pagesDev = u.hostname === 'acbt60.pages.dev';
  if (!www && !(pagesDev && !APPLI.some((p) => u.pathname.startsWith(p)))) return null;
  return Response.redirect(`https://${DOMAINE}${u.pathname}${u.search}`, 301);
}

async function garde({ request, env, next, waitUntil }) {
  const { pathname, search } = new URL(request.url);
  // Tableau de bord TV : son propre mot de passe et son propre cookie
  if ((pathname === '/dashboard' || pathname.startsWith('/dashboard/')) && !pathname.startsWith('/dashboard/connexion')) {
    if (egal(lireCookieDash(request), await jetonDash(motDePasseDash(env)))) {
      const rep = await next();
      const r = new Response(rep.body, rep);
      if (!r.headers.has('Cache-Control') || !pathname.startsWith('/dashboard/api/')) r.headers.set('Cache-Control', 'private, no-cache');
      r.headers.set('X-Robots-Tag', 'noindex');
      return r;
    }
    if (pathname.startsWith('/dashboard/api/')) return new Response('{"ok":false}', { status: 401, headers: { 'Content-Type': 'application/json' } });
    return Response.redirect(new URL(`/dashboard/connexion/?retour=${encodeURIComponent(pathname + search)}`, request.url).href, 302);
  }
  const protege = (pathname === '/membre' || pathname.startsWith('/membre/') || pathname.startsWith('/uploads/membre/'))
    && !LIBRES.some((p) => pathname.startsWith(p));
  if (!protege) return next();

  if (!env.MOT_DE_PASSE_MEMBRES && !env.DB) {
    return new Response("Espace membre fermé : ni mot de passe du club (MOT_DE_PASSE_MEMBRES) ni base de comptes (DB) dans Cloudflare.", { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  // Compte personnel, mot de passe commun du club (tant qu'il est accepté) ou mot de passe admin
  if (await session(request, env, waitUntil)) {
    const rep = await next();
    if (rep.status === 101) return rep; // WebSocket (partage entre tablettes) : la réponse passe telle quelle
    const r = new Response(rep.body, rep);
    r.headers.set('Cache-Control', 'private, no-cache');
    r.headers.set('X-Robots-Tag', 'noindex');
    return r;
  }
  if (pathname.startsWith('/membre/api/')) return new Response('{"ok":false,"erreur":"Session terminée : reconnectez-vous."}', { status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  // fin=1 : l'appli oublie qu'elle était connectée (compte désactivé, mot de passe changé…), sinon elle tournerait en rond
  const retour = encodeURIComponent(pathname + search);
  return Response.redirect(new URL(`/membre/connexion/?retour=${retour}&fin=1`, request.url).href, 302);
}
