// NOTAM pour l'onglet NOTAM de l'appli membres (protégée comme tout /membre/).
//   GET /membre/api/notam            → LFOB : mêmes données que la TV
//   GET /membre/api/notam?lieu=LFAQ  → un autre terrain
// Source : SIA, ou FAA s'il ne répond pas ou en donne moins (voir lireNotam).
// Obstacles à part (champ « obstacles »), 10 min en cache.
import { lireNotam } from '../../dashboard/api/donnees.js';
import { json } from '../../_maa.js';

export async function onRequestGet({ env, request, waitUntil }) {
  const cache = globalThis.caches?.default;
  const lieu = (new URL(request.url).searchParams.get('lieu') || 'LFOB').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(lieu)) return json({ ok: false, raison: 'inconnu' }, 400);
  try {
    const n = await lireNotam(env, cache, waitUntil, false, lieu);
    return json(n, n.ok ? 200 : n.raison === 'inconnu' ? 404 : 503);
  } catch (e) {
    return json({ ok: false, raison: 'erreur' }, 502);
  }
}
