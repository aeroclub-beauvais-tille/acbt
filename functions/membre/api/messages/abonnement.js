// Notifications d'un téléphone de membre (réservé aux membres connectés, comme tout /membre/).
// Chaque membre choisit ce qu'il reçoit : alertes météo (MAA, LVP), documents avion, messages du club.
//   GET     [?endpoint=…]                → clé publique VAPID (et les choix de ce téléphone s'il est abonné)
//   POST    { abonnement, sujets? }      → active les notifications sur ce téléphone ;
//                                           sujets = { meteo, documents, messages, signalements, notam } (sinon : choix gardés, tout pour un nouveau)
//   DELETE  { endpoint }                 → coupe les notifications de ce téléphone
import { session } from '../../../_comptes.js';
import { clesAbonnement, clesVapid, tablesAlertes, json, SUJETS, A_CHOISIR } from '../../../_alertes.js';

const estAdminSession = (s) => !!s && (s.qui === 'admin' || s.membre?.role === 'admin');

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  const { publique } = await clesVapid(env.DB);
  const endpoint = new URL(request.url).searchParams.get('endpoint');
  let sujets = null;
  if (endpoint) {
    const r = await env.DB.prepare(`SELECT ${SUJETS.join(', ')} FROM abonnements WHERE endpoint = ?1 AND membre = 1`).bind(endpoint).first();
    if (r) sujets = Object.fromEntries(SUJETS.map((s) => [s, !!r[s]]));
  }
  return json({ ok: true, cle: publique, sujets });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  let d;
  try { d = await request.json(); } catch { return json({ ok: false, erreur: 'Demande illisible.' }, 400); }
  const endpoint = d.abonnement && d.abonnement.endpoint;
  if (!endpoint || !/^https:\/\//.test(endpoint) || endpoint.length > 1000) return json({ ok: false, erreur: 'Abonnement invalide.' }, 400);
  await tablesAlertes(env.DB);
  const cles = clesAbonnement(d.abonnement);
  const qui = await session(request, env).catch(() => null);
  let choix = null;
  if (d.sujets && typeof d.sujets === 'object') {
    // Sujet absent de la demande (ex. NOTAM, réglé seulement dans Compte) : le choix déjà enregistré est gardé
    const avant = await env.DB.prepare(`SELECT ${SUJETS.join(', ')} FROM abonnements WHERE endpoint = ?1`).bind(endpoint).first();
    choix = SUJETS.map((s) => (s in d.sujets ? (d.sujets[s] ? 1 : 0) : avant ? (avant[s] ? 1 : 0) : 0));
    // Nouveaux NOTAM : réservé aux admins
    if (!estAdminSession(qui)) choix[SUJETS.indexOf('notam')] = 0;
  }
  const maintenant = new Date().toISOString();
  if (choix) {
    await env.DB.prepare(`INSERT INTO abonnements (endpoint, nom, cree, admin, membre, cles, ${SUJETS.join(', ')}) VALUES (?1, '', ?2, 0, 1, ?3, ${SUJETS.map((_, i) => '?' + (i + 4)).join(', ')})
      ON CONFLICT(endpoint) DO UPDATE SET membre = 1, cles = COALESCE(excluded.cles, abonnements.cles),
      ${SUJETS.map((s) => `${s} = excluded.${s}`).join(', ')}`).bind(endpoint, maintenant, cles, ...choix).run();
  } else {
    await env.DB.prepare(`INSERT INTO abonnements (endpoint, nom, cree, admin, membre, cles, ${SUJETS.join(', ')}) VALUES (?1, '', ?2, 0, 1, ?3, ${SUJETS.map((x) => (A_CHOISIR.includes(x) ? 0 : 1)).join(', ')})
      ON CONFLICT(endpoint) DO UPDATE SET membre = 1, cles = COALESCE(excluded.cles, abonnements.cles)`).bind(endpoint, maintenant, cles).run();
  }
  // Le téléphone est rattaché au compte connecté (rappels de ses échéances, réponse à ses envois)
  try {
    if (qui && qui.qui === 'membre') await env.DB.prepare('UPDATE abonnements SET compte = ?1 WHERE endpoint = ?2').bind(qui.membre.id, endpoint).run();
  } catch { /* sans gravité */ }
  const r = await env.DB.prepare(`SELECT ${SUJETS.join(', ')} FROM abonnements WHERE endpoint = ?1`).bind(endpoint).first();
  return json({ ok: true, sujets: Object.fromEntries(SUJETS.map((s) => [s, !!(r && r[s])])) });
}

export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  let d;
  try { d = await request.json(); } catch { return json({ ok: false }, 400); }
  await tablesAlertes(env.DB);
  const e = String(d.endpoint || '');
  await env.DB.prepare('UPDATE abonnements SET membre = 0 WHERE endpoint = ?1').bind(e).run();
  await env.DB.prepare('DELETE FROM abonnements WHERE endpoint = ?1 AND admin = 0 AND membre = 0').bind(e).run();
  return json({ ok: true });
}
