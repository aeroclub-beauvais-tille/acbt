// Avions visibles dans Aerogest (public, sans mot de passe : juste les immatriculations).
//   GET /api/avions → { ok: true, avions: ['F-GCAL', 'F-BTBS', …], maj }
// Lu par Perfs (acbt60.fr/membre/perfs/ et prepa-vols-acbt.pages.dev) pour ne proposer que les avions
// visibles dans Aerogest : un avion masqué dans Aerogest disparaît de Perfs, un avion ré-affiché revient.
// Même source que l'onglet Flotte (functions/membre/api/flotte.js). Gardé 10 minutes en cache.
import { lireFlotte } from '../membre/api/flotte.js';

const CACHE_CLE = 'https://cache.acbt60.local/api/avions';
const DUREE_CACHE = 600; // secondes

export async function onRequestGet({ env, waitUntil }) {
  if (!env.AEROGEST_PLANNING_URL) return reponse({ ok: false, avions: [] }, 503, 0);
  const cache = globalThis.caches?.default;
  const cle = new Request(CACHE_CLE);
  if (cache) {
    const deja = await cache.match(cle);
    if (deja) return deja;
  }
  let avions;
  try {
    const flotte = await lireFlotte(env.AEROGEST_PLANNING_URL);
    avions = [...new Set((flotte.avions || []).map((a) => String(a.immat || '').trim().toUpperCase()).filter((v) => /^[A-Z]-[A-Z0-9]{3,5}$/.test(v)))];
  } catch {
    return reponse({ ok: false, avions: [] }, 502, 0);
  }
  // Liste vide = Aerogest a mal répondu : on ne la garde pas (Perfs garderait alors sa dernière liste connue)
  if (!avions.length) return reponse({ ok: false, avions: [] }, 502, 0);
  const rep = reponse({ ok: true, avions, maj: new Date().toISOString() }, 200, DUREE_CACHE);
  if (cache) waitUntil?.(cache.put(cle, rep.clone()));
  return rep;
}

export function onRequestOptions() {
  return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET' } });
}

function reponse(corps, status, cache) {
  return new Response(JSON.stringify(corps), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache ? `public, max-age=${cache}` : 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
