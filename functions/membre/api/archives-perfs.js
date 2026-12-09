// Archives des fiches Perfs, vues depuis l'espace membre : réservées aux comptes Administrateur.
// Aucun mot de passe à saisir : la page envoie la clé admin du compte (cle.…, gardée sur l'appareil à la connexion).
// Les fiches sont rangées sur l'hébergement d'origine de Perfs (prepa-vols-acbt.pages.dev) : ce relais
// vérifie la clé ici, puis interroge cette archive avec le mot de passe admin du club (secret, jamais envoyé au téléphone).
import { estAdmin } from '../../_alertes.js';

const ARCHIVE = 'https://prepa-vols-acbt.pages.dev/api/fiches';
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  if (!['GET', 'DELETE'].includes(request.method)) return json({ ok: false, error: 'Méthode refusée.' }, 405);
  const cle = (request.headers.get('Authorization') || '').replace(/^Bearer /, '').trim();
  if (!cle || !(await estAdmin(env, cle))) return json({ ok: false, admin: false, error: 'Réservé aux comptes administrateur.' }, 403);
  const mdp = String(env.ARCHIVES_PERFS_MDP || env.MOT_DE_PASSE_ADMIN || '').trim();
  if (!mdp) return json({ ok: false, error: 'Mot de passe admin du club non configuré.' }, 503);
  const q = new URL(request.url).search;
  let r;
  try {
    r = await fetch(ARCHIVE + q, { method: request.method, headers: { Authorization: 'Bearer ' + mdp }, cf: { cacheTtl: 0 } });
  } catch {
    return json({ ok: false, error: 'Les archives ne répondent pas pour le moment.' }, 502);
  }
  if (r.status === 401) return json({ ok: false, error: 'Les archives (prepa-vols-acbt) refusent le mot de passe admin du club : le secret MOT_DE_PASSE_ADMIN doit être le même sur les deux sites Cloudflare.' }, 502);
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
