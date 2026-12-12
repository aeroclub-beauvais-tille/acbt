// Durée des écrans de la TV (page admin /membre/ecrans-tv/).
//   GET                                          → écrans, durées réglées et durées d'origine
//   PUT { durees: [s, s, …], tourNotam, motDePasse } → enregistre (mot de passe admin)
//   PUT { origine: true, motDePasse }            → remet les durées d'origine
import { estAdmin, json } from '../../_alertes.js';
import { DUREE_MAX, DUREE_MIN, ECRANS_TV, enregistrerEcransTv, lireEcransTv } from '../../_ecrans-tv.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false }, 503);
  return json({ ok: true, ecrans: ECRANS_TV, min: DUREE_MIN, max: DUREE_MAX, ...(await lireEcransTv(env.DB)) });
}

export async function onRequestPut({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  const d = await request.json().catch(() => null);
  if (!d) return json({ ok: false, erreur: 'Demande illisible.' }, 400);
  if (!(await estAdmin(env, d.motDePasse))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
  const v = d.origine ? { durees: ECRANS_TV.map((e) => e.defaut), tourNotam: true } : d;
  if (Array.isArray(v.durees) && v.durees.every((x) => !(Number(x) > 0))) return json({ ok: false, erreur: 'Gardez au moins un écran affiché.' }, 400);
  return json({ ok: true, ...(await enregistrerEcransTv(env.DB, v)) });
}
