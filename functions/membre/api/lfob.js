// METAR et TAF bruts de LFOB pour l'onglet Météo de l'appli membres (protégée comme tout /membre/).
// AVWX d'abord ; aviationweather.gov en secours s'il ne répond pas, ou si son METAR a plus de 40 min (le plus récent des deux
// est gardé). Ce secours n'est possible que d'ici : aviationweather.gov refuse les lectures faites par un navigateur (CORS).
// Gardé 1 min en cache chez Cloudflare. « lu » = heure de lecture : l'appli reconnaît ainsi une vieille copie gardée hors ligne.
import { avwx } from '../../dashboard/api/donnees.js';
import { json } from '../../_maa.js';

const CACHE_CLE = 'https://cache.acbt60.local/membre/api/lfob';
const DELAI = 5000;

const secours = async (quoi) => {
  const r = await fetch(`https://aviationweather.gov/api/data/${quoi}?ids=LFOB&format=json`, {
    headers: { 'User-Agent': 'ACBT tableau de bord' }, signal: AbortSignal.timeout(DELAI),
  });
  return r.ok ? (await r.json())?.[0] ?? null : null;
};

const age = (m) => Date.now() - Date.parse(m?.heure ?? '');

export async function lireMetar(env) {
  const a = await avwx(env, 'metar', AbortSignal.timeout(DELAI)).catch(() => null);
  const m = a?.heure ? { raw: a.raw, heure: a.heure } : null;
  if (m && age(m) < 40 * 60000) return m;
  const s = await secours('metar').catch(() => null);
  const b = s?.rawOb && s.obsTime ? { raw: String(s.rawOb).replace(/^(METAR|SPECI)\s+/, ''), heure: new Date(s.obsTime * 1000).toISOString() } : null;
  if (!m || !b) return m ?? b;
  return age(b) < age(m) ? b : m;
}

export async function lireTaf(env) {
  const a = await avwx(env, 'taf', AbortSignal.timeout(DELAI)).catch(() => null);
  if (a) return a.raw;
  const s = await secours('taf').catch(() => null);
  return s?.rawTAF ? String(s.rawTAF).replace(/^TAF\s+((AMD|COR)\s+)?/, '') : null;
}

export async function onRequestGet({ env, waitUntil }) {
  const cache = globalThis.caches?.default;
  if (cache) {
    const deja = await cache.match(new Request(CACHE_CLE));
    if (deja) return json(await deja.json());
  }
  const [metar, taf] = await Promise.all([lireMetar(env), lireTaf(env)]);
  const corps = { ok: Boolean(metar), lu: new Date().toISOString(), metar, taf };
  if (cache && metar && taf) waitUntil?.(cache.put(new Request(CACHE_CLE), new Response(JSON.stringify(corps), { headers: { 'Cache-Control': 'public, max-age=60' } })));
  return json(corps, corps.ok ? 200 : 503);
}
