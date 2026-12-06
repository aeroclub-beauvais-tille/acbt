// Prévision Sunsethue (qualité du ciel au lever et au coucher du soleil) aux coordonnées de LFOB, pour l'onglet Météo de l'appli membres.
// La clé API reste chez Cloudflare (secret SUNSETHUE_KEY du projet acbt60), jamais dans la page.
// Offre gratuite : 1000 crédits par jour, 5 crédits par événement (2 jours = 4 événements = 20 crédits).
// Sunsethue recalcule 4 fois par jour (05h, 11h, 17h, 23h UTC) : on garde la réponse jusqu'à la mise à jour suivante
// annoncée (next_expected_update), entre 15 min et 6 h, et une copie de secours 24 h si l'API ne répond pas.
import { json } from '../../_maa.js';

const CACHE_CLE = 'https://cache.acbt60.local/membre/api/ciel';
const CACHE_SECOURS = 'https://cache.acbt60.local/membre/api/ciel-secours';
const LFOB = { lat: 49.4544, lon: 2.1128 };
const API = `https://api.sunsethue.com/forecast?latitude=${LFOB.lat}&longitude=${LFOB.lon}&days=2&timezone=Europe/Paris`;

const garder = (cache, cle, corps, secondes) =>
  cache.put(new Request(cle), new Response(JSON.stringify(corps), { headers: { 'Cache-Control': `public, max-age=${Math.round(secondes)}` } }));

export async function onRequestGet({ env, waitUntil }) {
  const cache = globalThis.caches?.default;
  if (cache) {
    const deja = await cache.match(new Request(CACHE_CLE));
    if (deja) return json(await deja.json());
  }
  if (!env.SUNSETHUE_KEY) return json({ ok: false, erreur: 'cle' }, 503);

  let r = null;
  try {
    r = await fetch(API, { headers: { 'x-api-key': env.SUNSETHUE_KEY, Accept: 'application/json' } }).then((x) => x.json());
  } catch { /* API injoignable */ }

  if (!Array.isArray(r?.data)) {
    const secours = cache ? await cache.match(new Request(CACHE_SECOURS)) : null;
    if (secours) return json({ ...(await secours.json()), secours: true });
    return json({ ok: false, erreur: r?.message || 'indisponible' }, 503);
  }

  const corps = {
    ok: true,
    run: r.run || null,
    maj: r.next_expected_update || null,
    evenements: r.data.map((e) => ({
      type: e.type === 'sunrise' ? 'lever' : 'coucher',
      heure: e.time,
      prevision: Boolean(e.model_data),
      qualite: typeof e.quality === 'number' ? e.quality : null,
      nuages: typeof e.cloud_cover === 'number' ? e.cloud_cover : null,
      doree: e.magics?.golden_hour || null,
      bleue: e.magics?.blue_hour || null,
    })),
  };
  if (cache) {
    const jusqua = corps.maj ? (Date.parse(corps.maj) - Date.now()) / 1000 + 600 : 6 * 3600;
    const duree = Math.min(6 * 3600, Math.max(15 * 60, jusqua || 0));
    waitUntil?.(garder(cache, CACHE_CLE, corps, duree));
    waitUntil?.(garder(cache, CACHE_SECOURS, corps, 24 * 3600));
  }
  return json(corps);
}
