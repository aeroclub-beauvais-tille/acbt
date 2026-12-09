// Connexion avec Face ID / empreinte (clé d'accès), depuis l'écran de connexion.
//   GET  → { defi, rpId } : défi à faire signer par le téléphone
//   POST { id, clientData, authData, signature } → ouvre la session du membre (comme /api/connexion avec le mot de passe)
import { poserCookie } from '../_session.js';
import { ouvrirSession, noterPassage, creerCleAdmin } from '../_comptes.js';
import { tablesCompte, nomAppareil } from '../_compte.js';
import { nouveauDefi, verifierConnexion, rpId } from '../_cles.js';

const json = (corps, status = 200, cookie) => new Response(JSON.stringify(corps), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) },
});

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  await tablesCompte(env.DB);
  return json({ ok: true, defi: await nouveauDefi(env.DB), rpId: rpId(request) });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  let d = null;
  try { d = await request.json(); } catch { /* illisible */ }
  if (!d) return json({ ok: false }, 400);
  await tablesCompte(env.DB);
  const r = await verifierConnexion(env.DB, request, d);
  if (!r.membre) {
    await new Promise((ok) => setTimeout(ok, 600));
    // inconnue : la clé a été retirée (Compte › Face ID coupé, ou compte supprimé) → l'appareil l'oublie
    return json({ ok: false, inconnue: r.erreur === 'inconnue' }, 401);
  }
  const m = await env.DB.prepare('SELECT id, prenom, nom, actif, role FROM membres WHERE id = ?1').bind(r.membre).first();
  if (!m) return json({ ok: false, inconnue: true }, 401);
  if (m.actif !== 1) return json({ ok: false, desactive: true }, 403);
  await noterPassage(env.DB, m.id);
  const admin = m.role === 'admin' ? { admin: true, cleAdmin: await creerCleAdmin(env, m.id) } : {};
  const cookie = poserCookie(await ouvrirSession(env, m.id, nomAppareil(request)));
  return json({ ok: true, compte: true, prenom: m.prenom || '', nom: m.nom || '', ...admin }, 200, cookie);
}
