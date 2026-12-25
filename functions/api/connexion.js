// Écran de connexion de l'espace membre.
//   GET  → { comptes, mdpCommun } : l'écran sait s'il doit encore parler du mot de passe commun du club
//   GET renvoie aussi turnstile : la clé du site Turnstile (anti-robot), vide tant qu'il n'est pas en service.
//   POST { identifiant?, motDePasse, robot? } (robot = jeton Turnstile) :
//     - identifiant (nom d'utilisateur ou adresse e-mail) + mot de passe personnel → compte du membre ;
//     - sans identifiant : mot de passe admin (fait apparaître l'onglet Admin sur l'appareil)
//       ou mot de passe commun du club, tant que l'admin ne l'a pas coupé.
// La session est rangée dans la base (cookie valable un an) : désactiver un membre le déconnecte partout.
import { jeton, poserCookie, egal } from '../_session.js';
import { estAdmin } from '../_alertes.js';
import { tablesCompte, nomAppareil } from '../_compte.js';
import { tablesComptes, mdpCommunActif, ouvrirSession, hacher, chercherMembre, noterPassage, creerCleAdmin } from '../_comptes.js';
import { cleSiteTurnstile, passeTurnstile, attente, noterEssai, oublierEssais, cleIp, cleIdentifiant } from '../_robots.js';

// Limite d'essais : sur 15 minutes, 8 mauvais mots de passe pour un même identifiant, 20 depuis une même adresse
const PERIODE = 15;
const MAX_IDENTIFIANT = 8;
const MAX_IP = 20;

const json = (corps, status = 200, cookie) => new Response(JSON.stringify(corps), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
});
const freiner = () => new Promise((r) => setTimeout(r, 800)); // freine les essais en série

export async function onRequestGet({ env }) {
  let comptes = false;
  if (env.DB) {
    try { await tablesComptes(env.DB); comptes = !!(await env.DB.prepare('SELECT 1 FROM membres LIMIT 1').first()); } catch { /* base indisponible */ }
  }
  return json({ ok: true, comptes, mdpCommun: await mdpCommunActif(env), turnstile: cleSiteTurnstile(env) });
}

export async function onRequestPost({ request, env }) {
  if (!env.MOT_DE_PASSE_MEMBRES && !env.DB) return json({ ok: false, raison: 'mot de passe non réglé' }, 503);
  let identifiant = '', motDePasse = '', robot = '';
  try { ({ identifiant = '', motDePasse = '', robot = '' } = await request.json()); } catch { /* formulaire vide */ }
  motDePasse = String(motDePasse);
  const saisie = String(identifiant || '').trim();

  // Trop d'essais ratés récemment : on ne regarde même pas le mot de passe
  const ip = cleIp('connexion', request);
  const id = saisie ? cleIdentifiant('connexion', saisie) : '';
  const regles = [{ cle: ip, max: MAX_IP }, ...(id ? [{ cle: id, max: MAX_IDENTIFIANT }] : [])];
  const minutes = await attente(env.DB, regles, PERIODE);
  if (minutes) return json({ ok: false, trop: true, minutes }, 429);
  // Anti-robot Cloudflare (s'il est en service)
  if (!(await passeTurnstile(request, env, robot))) return json({ ok: false, robot: true }, 403);
  const rate = async () => { await noterEssai(env.DB, id ? [ip, id] : [ip]); await freiner(); };

  if (env.DB) await tablesCompte(env.DB);

  // Sans base (cas de secours) : l'ancien fonctionnement, cookie = empreinte du mot de passe commun
  const ouvrir = async (membre) => (env.DB ? ouvrirSession(env, membre, nomAppareil(request)) : jeton(env.MOT_DE_PASSE_MEMBRES));

  if (saisie) {
    if (!env.DB) return json({ ok: false }, 401);
    const m = await chercherMembre(env.DB, saisie, 'id, prenom, nom, hash, sel, actif, role');
    const bon = m && m.hash && m.sel && egal(await hacher(motDePasse, m.sel), m.hash);
    if (!bon) { await rate(); return json({ ok: false }, 401); }
    if (m.actif !== 1) return json({ ok: false, desactive: true }, 403);
    await oublierEssais(env.DB, id);
    await noterPassage(env.DB, m.id);
    // Compte « Administrateur » : l'onglet Admin apparaît, avec une clé propre au compte à la place du mot de passe admin
    const admin = m.role === 'admin' ? { admin: true, cleAdmin: await creerCleAdmin(env, m.id) } : {};
    return json({ ok: true, compte: true, prenom: m.prenom || '', nom: m.nom || '', ...admin }, 200, poserCookie(await ouvrir(m.id)));
  }
  // Le mot de passe admin ouvre aussi l'espace membre, et fait apparaître l'onglet Admin sur l'appareil
  if (await estAdmin(env, motDePasse)) {
    if (!env.DB && !env.MOT_DE_PASSE_MEMBRES) return json({ ok: false }, 503);
    return json({ ok: true, admin: true }, 200, poserCookie(await ouvrir('admin')));
  }
  if (await mdpCommunActif(env)) {
    if (egal(await jeton(motDePasse), await jeton(env.MOT_DE_PASSE_MEMBRES))) return json({ ok: true, club: true }, 200, poserCookie(await ouvrir('club')));
  }
  await rate();
  return json({ ok: false, identifiantRequis: !(await mdpCommunActif(env)) }, 401);
}
