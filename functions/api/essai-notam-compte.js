// TEMPORAIRE : compare les numéros des NOTAM de quelques terrains reçus du SIA et de la FAA, pour vérifier la règle de choix
// avec les vraies listes (les clés de la FAA ne sont que dans Cloudflare). NOTAM publics, réponses en cache 10 min. À retirer ensuite.
import { lireNotamSia, compter } from '../_notam_sia.js';
import { lireNotamFaa } from '../dashboard/api/donnees.js';

export async function onRequestGet({ env, request, waitUntil }) {
  const cache = globalThis.caches?.default;
  const lieu = new URL(request.url).searchParams.get('lieu') || 'LFOB';
  if (!['LFOB', 'LFAQ', 'LFPN', 'LFEH'].includes(lieu)) return Response.json({ ok: false }, { status: 400 });
  const resume = async (p) => {
    try {
      const n = await p;
      if (!n.ok) return { ok: false, raison: n.raison };
      const l = (g) => (g || []).map((x) => [x.numero, String(x.brut || '').split('\n')[0].slice(0, 60), x.sujet, x.debut, x.fin].join(' | '));
      return { ok: true, compte: compter(n), total: n.total, notam: l(n.notam), sup: l(n.sup), obstacles: l(n.obstacles) };
    } catch (e) { return { ok: false, raison: String(e?.message || e).slice(0, 80) }; }
  };
  const [sia, faa] = await Promise.all([resume(lireNotamSia(lieu, cache, waitUntil)), resume(lireNotamFaa(env, cache, waitUntil, false, lieu))]);
  return Response.json({ lieu, sia, faa }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
