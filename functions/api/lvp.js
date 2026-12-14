// État des LVP / Pré-LVP de Beauvais (LFOB), public et en lecture seule (sans mot de passe).
//   GET /api/lvp → { ok: true, actif: true,  type: 'LVP' | 'Pré-LVP', depuis, finPrevue }
//                → { ok: true, actif: false, type, depuis }   (type et heure de la dernière fin connue, sinon null)
// Lu par le widget d'écran d'accueil d'Hugo. Même règle que l'appli et la TV (functions/_lvp.js, etatLvp) :
// seul compte le dernier mail reçu ; sans désactivation, fin automatique le lendemain à 03h00 (heure de Paris).
import { tableLvp, finAuto } from '../_lvp.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return reponse({ ok: false }, 503);
  try {
    await tableLvp(env.DB);
    const { results } = await env.DB.prepare('SELECT cle, actif, depuis, maj, vu FROM lvp').all();
    const dernier = (results || []).reduce((a, r) => (!a || String(r.maj) > String(a.maj) ? r : a), null);
    if (!dernier) return reponse({ ok: true, actif: false, type: null, depuis: null });
    const type = dernier.cle === 'lvp' ? 'LVP' : 'Pré-LVP';
    const depuis = dernier.maj || dernier.depuis;
    if (dernier.actif) {
      const fin = finAuto(dernier.vu || dernier.depuis);
      if (Date.now() < fin) return reponse({ ok: true, actif: true, type, depuis, finPrevue: new Date(fin).toISOString() });
      return reponse({ ok: true, actif: false, type, depuis: new Date(fin).toISOString() }); // arrêt automatique
    }
    return reponse({ ok: true, actif: false, type, depuis });
  } catch {
    return reponse({ ok: false }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET' } });
}

function reponse(corps, status = 200) {
  return new Response(JSON.stringify(corps), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
