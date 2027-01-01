// Données du tableau de bord TV (/dashboard, protégé par son mot de passe dans le middleware).
// Un seul appel par minute depuis la télé : flotte et réservations (Aerogest), instructeurs, MAA, METAR, TAF, NOTAM.
// Chaque source est facultative : si l'une ne répond pas, les autres s'affichent quand même.
import { lireFlotte } from '../../membre/api/flotte.js';
import { tableMaa, MAA_VISIBLES } from '../../_maa.js';
import { etatLvp } from '../../_lvp.js';
import { lireMessages } from '../../_messages.js';
import { questionDuJour } from '../../_questions.js';
import { lireCartes } from '../../_cartes.js';
import { lireEcransTv } from '../../_ecrans-tv.js';
import { lireNotamSia, choisir, ranger, francaisPlusTard, enLignes } from '../../_notam_sia.js';

const AVWX_CLE = 'v1k-d7EgXdAiRybNQZ6gij20qSs0n9DEPki8lQD0jjo'; // clé publique déjà utilisée par le site
const CACHE = 'https://cache.acbt60.local/dashboard/api/donnees';
const CACHE_NOTAM = 'https://cache.acbt60.local/dashboard/api/notam-v6'; // v6 : retours à la ligne gardés

export async function onRequestGet({ env, request, waitUntil }) {
  const debug = new URL(request.url).searchParams.get('debug');
  const cache = globalThis.caches?.default;
  if (cache && !debug) {
    const deja = await cache.match(new Request(CACHE));
    if (deja) return deja;
  }
  const [flotte, maa, metar, taf, notam, historique, vigilance, messages, voisins, altitude, lvp, cartes, qdj, ecransTv] = await Promise.all([
    env.AEROGEST_PLANNING_URL
      ? lireFlotte(env.AEROGEST_PLANNING_URL, new Date(), fetch, { jour: true, instructeurs: true, brut: debug === 'instructeurs' }).catch(() => null)
      : null,
    lireMaa(env).catch(() => null),
    avwx(env, 'metar').catch(() => null),
    avwx(env, 'taf').catch(() => null),
    lireNotam(env, cache, waitUntil, debug === 'notam', (new URL(request.url).searchParams.get('lieu') || 'LFOB').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)).catch((e) => ({ ok: false, raison: String(e.message || e) })),
    lireHistorique().catch(() => null),
    lireVigilance(env, cache, waitUntil).catch(() => null),
    env.DB ? lireMessages(env.DB).catch(() => null) : null,
    lireVoisins().catch(() => null),
    lireAltitude().catch(() => null),
    env.DB ? etatLvp(env.DB) : null,
    lireCartes(cache, waitUntil).catch(() => null),
    env.DB ? questionDuJour(env.DB).catch(() => null) : null,
    env.DB ? lireEcransTv(env.DB).catch(() => null) : null,
  ]);
  const givrage = altitude?.givrage ?? null;
  if (altitude) delete altitude.givrage;
  const corps = { ok: true, maj: new Date().toISOString(), flotte, maa, lvp, metar, taf, notam, historique, vigilance, messages, qdj, ecransTv, voisins, altitude, givrage, cartes, meteofrance: Boolean(env.METEOFRANCE_BASIC || env.METEOFRANCE_APIKEY), meteofranceExpire: expiration(env.METEOFRANCE_APIKEY) };
  const rep = (portee) => new Response(JSON.stringify(corps), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `${portee}, max-age=50` },
  });
  if (cache && !debug) waitUntil?.(cache.put(new Request(CACHE), rep('public')));
  return rep('private');
}

// Date d'expiration d'une clé d'API Météo-France (jeton JWT : champ « exp » de la partie centrale)
function expiration(cle) {
  try {
    const p = String(cle || '').trim().split('.')[1];
    if (!p) return null;
    const { exp } = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(p.length / 4) * 4, '=')));
    return exp ? new Date(exp * 1000).toISOString() : null;
  } catch { return null; }
}

async function lireMaa(env) {
  if (!env.DB) return null;
  await tableMaa(env.DB);
  const depuis = new Date().toISOString();
  const { results } = await env.DB.prepare(
    `SELECT id, numero, motif, debut, fin, recu, phen FROM maa WHERE (fin IS NULL OR fin >= ?1) AND ${MAA_VISIBLES} ORDER BY debut, numero LIMIT 20`,
  ).bind(depuis).all();
  return results;
}

// METAR et TAF de LFOB (AVWX), réduits à ce que l'écran affiche
export async function avwx(env, quoi, signal) {
  const r = await fetch(`https://avwx.rest/api/${quoi}/LFOB?options=&format=json&onfail=cache`, {
    headers: { Authorization: `BEARER ${env.AVWX_TOKEN || AVWX_CLE}` },
    signal,
  });
  if (!r.ok) return null;
  const m = await r.json();
  if (!m?.raw) return null;
  if (quoi === 'metar') return { raw: m.raw, heure: m.time?.dt ?? null, ...conditions(m), temperature: m.temperature?.value ?? null, rosee: m.dewpoint?.value ?? null, qnh: m.altimeter?.value ?? null };
  return {
    raw: m.raw,
    heure: m.time?.dt ?? null,
    periodes: (m.forecast || []).map((p) => ({
      type: p.type, // FROM, BECMG, TEMPO, PROB, INTER
      probabilite: p.probability?.value ?? null,
      debut: p.start_time?.dt ?? null,
      fin: p.end_time?.dt ?? null,
      raw: p.raw ?? '',
      ...conditions(p),
    })),
  };
}

function conditions(m) {
  return {
    regles: m.flight_rules || null,
    ventDir: m.wind_direction?.repr === 'VRB' ? 'VRB' : m.wind_direction?.value ?? null,
    ventForce: m.wind_speed?.value ?? null,
    rafales: m.wind_gust?.value ?? null,
    ventVar: (m.wind_variable_direction || []).length === 2 ? m.wind_variable_direction.map((x) => x.value) : null,
    visibilite: /CAVOK/.test(m.raw || '') ? 'CAVOK' : m.visibility?.value ?? null,
    nuages: (m.clouds || []).map((c) => ({ type: c.type, hauteur: c.altitude != null ? c.altitude * 100 : null, cb: c.modifier || null })),
    temps: (m.wx_codes || []).map((w) => ({ code: w.repr, texte: w.value })),
  };
}

// METAR des 12 dernières heures (aviationweather.gov, service public de la NOAA, sans clé) pour la courbe d'évolution
async function lireHistorique() {
  const r = await fetch('https://aviationweather.gov/api/data/metar?ids=LFOB&hours=12&format=json', { headers: { 'User-Agent': 'ACBT tableau de bord' } });
  if (!r.ok) return null;
  const l = await r.json();
  return (Array.isArray(l) ? l : []).map((m) => {
    const plafond = (m.clouds || []).filter((c) => /BKN|OVC|VV/.test(c.cover) && c.base != null).map((c) => c.base);
    return { t: new Date(m.obsTime * 1000).toISOString(), vent: m.wspd ?? null, rafales: m.wgst ?? null, dir: typeof m.wdir === 'number' ? m.wdir : null, plafond: plafond.length ? Math.min(...plafond) : null };
  }).sort((a, b) => a.t.localeCompare(b.t));
}

// METAR bruts des terrains voisins (aviationweather.gov, sans clé), le plus récent de chacun, dans l'ordre ci-dessous
const VOISINS = [['LFAQ', 'Albert-Bray'], ['LFAT', 'Le Touquet'], ['LFOP', 'Rouen'], ['LFOE', 'Évreux'], ['LFPT', 'Pontoise'], ['LFPG', 'Roissy-CDG'], ['LFPO', 'Orly']];
export async function lireVoisins() {
  const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${VOISINS.map((v) => v[0]).join(',')}&hours=2&format=json`, { headers: { 'User-Agent': 'ACBT tableau de bord' } });
  if (!r.ok) return null;
  const l = await r.json();
  const dernier = {};
  for (const m of Array.isArray(l) ? l : []) if (m.rawOb && (!dernier[m.icaoId] || m.obsTime > dernier[m.icaoId].obsTime)) dernier[m.icaoId] = m;
  return VOISINS.filter(([id]) => dernier[id]).map(([id, nom]) => ({ id, nom, raw: dernier[id].rawOb, obs: new Date(dernier[id].obsTime * 1000).toISOString() }));
}

// Vents et températures en altitude au-dessus de LFOB (Open-Meteo, modèle Météo-France AROME, sans clé) :
// 950 hPa = FL020, 850 hPa = FL050, 700 hPa = FL100 (niveaux de la WINTEM officielle ; modèle AROME comme la WINTEM du club) ; maintenant, +3 h et +6 h.
// La même demande sert l'écran « Givrage carburateur » : température et point de rosée au sol (2 m) et humidité
// à 2000, 5000 et 10000 ft, heure par heure de maintenant à +8 h (le point de rosée en altitude est calculé par la page).
export async function lireAltitude() {
  const niv = [['FL020', 950], ['FL050', 850], ['FL100', 700]];
  const champs = ['temperature_2m', 'dew_point_2m', ...niv.flatMap(([, p]) => [`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `temperature_${p}hPa`, `relative_humidity_${p}hPa`])].join(',');
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=49.4544&longitude=2.1128&hourly=${champs}&wind_speed_unit=kn&forecast_hours=9&models=meteofrance_arome_france&timezone=GMT`);
  if (!r.ok) return null;
  const h = (await r.json()).hourly;
  if (!h?.time?.length) return null;
  const idx = [0, 3, 6].filter((i) => i < h.time.length);
  const givrage = {
    heures: h.time.map((t) => `${t}:00Z`),
    terrain: { t: h.temperature_2m ?? [], td: h.dew_point_2m ?? [] },
    niveaux: [['2000 ft', 950], ['5000 ft', 850], ['10000 ft', 700]].map(([nom, p]) => ({ nom, hpa: p, t: h[`temperature_${p}hPa`] ?? [], hr: h[`relative_humidity_${p}hPa`] ?? [] })),
  };
  return {
    heures: idx.map((i) => `${h.time[i]}:00Z`),
    niveaux: niv.map(([nom, p]) => ({ nom, dir: idx.map((i) => h[`wind_direction_${p}hPa`][i]), ff: idx.map((i) => h[`wind_speed_${p}hPa`][i]), t: idx.map((i) => h[`temperature_${p}hPa`][i]) })),
    givrage,
  };
}

// NOTAM d'un terrain par l'API NMS de la FAA (NOTAM Management System, relais de l'échange international OACI).
// Secrets Cloudflare : FAA_CLIENT_ID (« key ») et FAA_CLIENT_SECRET (« secret »), FAA_NMS_HOST facultatif
// (environnement de test par défaut, tant que la FAA n'a pas ouvert la production). Jeton OAuth valable 30 min.
// Gardé 10 min en cache. Les NOTAM d'obstacles (codes Q OB / OL, grues) sont rangés à part : l'appli ne les montre que sur demande.
const NMS_HOTE = 'https://api-staging.cgifederal-aim.com';
const CACHE_NMS_JETON = 'https://cache.acbt60.local/dashboard/api/nms-jeton';
async function jetonNms(env, cache, waitUntil, hote) {
  if (cache) {
    const deja = await cache.match(new Request(CACHE_NMS_JETON));
    if (deja) return deja.text();
  }
  const r = await fetch(`${hote}/v1/auth/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${String(env.FAA_CLIENT_ID).trim()}:${String(env.FAA_CLIENT_SECRET).trim()}`)}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'ACBT-tableau-de-bord/1.0' },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  });
  const brut = await r.text();
  let j = null;
  try { j = JSON.parse(brut); } catch { /* pas du JSON */ }
  if (!r.ok || !j?.access_token) throw new Error(`jeton FAA ${r.status} (${r.headers.get('server') || ''} ${r.headers.get('via') || ''}) ${brut.replace(/\s+/g, ' ').slice(0, 160)}`);
  const duree = Math.max(60, Number(j.expires_in || 1799) - 300);
  if (cache) waitUntil?.(cache.put(new Request(CACHE_NMS_JETON), new Response(j.access_token, { headers: { 'Cache-Control': `public, max-age=${duree}` } })));
  return j.access_token;
}

// NOTAM affichés (TV et appli) : ceux du SIA, sauf s'il ne répond pas ou s'il en donne moins que la FAA (voir choisir()).
// Si aucune source ne répond, la dernière liste reçue pour ce terrain (gardée 24 h, « secours »).
const CACHE_NOTAM_SECOURS = 'https://cache.acbt60.local/dashboard/api/notam-secours';
// Liste PARTAGÉE par tous (comptes, TV, veille des admins), gardée dans la base D1 (Hugo 31/12) : une seule actualisation
// toutes les 10 min par terrain, quel que soit le centre Cloudflare. Pendant qu'une instance actualise, les autres servent la
// liste précédente. SIA en panne : on ne le redemande pas avant 15 min ; plafond du jour atteint : pas avant minuit UTC.
const FRAIS = 10 * 60e3;
async function tableNotamCache(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS notam_cache (lieu TEXT PRIMARY KEY, valeur TEXT, lu INTEGER NOT NULL DEFAULT 0, essai INTEGER NOT NULL DEFAULT 0, sia_pause INTEGER NOT NULL DEFAULT 0)').run();
}
export async function lireNotam(env, cache, waitUntil, debug, lieu = 'LFOB') {
  if (debug || !env.DB) return actualiserNotam(env, cache, waitUntil, debug, lieu, 0);
  const db = env.DB;
  let ligne;
  try { await tableNotamCache(db); ligne = await db.prepare('SELECT valeur, lu, essai, sia_pause FROM notam_cache WHERE lieu = ?1').bind(lieu).first(); }
  catch { return actualiserNotam(env, cache, waitUntil, false, lieu, 0); }
  const maintenant = Date.now();
  const garde = () => { try { return ligne?.valeur ? JSON.parse(ligne.valeur) : null; } catch { return null; } };
  if (ligne && maintenant - ligne.lu < FRAIS && garde()) return garde();
  // Une seule instance actualise (prise de tour pour 60 s) ; les autres rendent la liste gardée
  await db.prepare('INSERT OR IGNORE INTO notam_cache (lieu, lu, essai) VALUES (?1, 0, 0)').bind(lieu).run();
  const pris = await db.prepare('UPDATE notam_cache SET essai = ?1 WHERE lieu = ?2 AND essai < ?3').bind(maintenant, lieu, maintenant - 60e3).run();
  if (!pris.meta?.changes && garde()) return garde();
  const n = await actualiserNotam(env, cache, waitUntil, false, lieu, ligne?.sia_pause || 0);
  const pause = n.siaRaison === 'SIA plafond du jour' ? new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime() + 86400e3
    : n.siaRaison && n.siaRaison !== 'pause' && n.siaRaison !== 'inconnu' ? maintenant + 15 * 60e3 : (n.siaRaison === 'pause' ? ligne?.sia_pause || 0 : 0);
  const { siaRaison, ...corps } = n;
  if (corps.ok && !corps.secours) {
    await db.prepare('UPDATE notam_cache SET valeur = ?1, lu = ?2, essai = 0, sia_pause = ?3 WHERE lieu = ?4').bind(JSON.stringify(corps), maintenant, pause, lieu).run();
    return corps;
  }
  // Aucune source : nouvel essai dans 2 min au plus tôt, la liste gardée reste servie
  await db.prepare('UPDATE notam_cache SET essai = ?1, sia_pause = ?2 WHERE lieu = ?3').bind(maintenant + 60e3, pause, lieu).run();
  const vieux = garde();
  return vieux?.ok ? { ...vieux, secours: true, raisonPanne: corps.raison } : corps;
}

async function actualiserNotam(env, cache, waitUntil, debug, lieu, siaPause) {
  if (debug) return lireNotamFaa(env, cache, waitUntil, debug, lieu);
  const panne = (e) => ({ ok: false, raison: String(e?.message || e) });
  const [sia, faa] = await Promise.all([
    siaPause > Date.now() ? { ok: false, raison: 'pause' } : lireNotamSia(lieu, cache, waitUntil).catch(panne),
    lireNotamFaa(env, cache, waitUntil, false, lieu).catch(panne),
  ]);
  const siaRaison = sia.ok ? null : sia.raison;
  if (sia.raison === 'inconnu' && !faa.total) return { ...sia, siaRaison };
  let n = choisir(sia, faa);
  // NOTAM venus de la FAA (au-delà des 4 jours du SIA, ou liste FAA plus complète) : texte français demandé au SIA
  if (n.ok && sia.ok) n = await francaisPlusTard(n, lieu, cache, waitUntil).catch(() => n);
  if (!cache) return { ...n, siaRaison };
  const cle = new Request(`${CACHE_NOTAM_SECOURS}/${lieu}`);
  if (n.ok) {
    waitUntil?.(cache.put(cle, new Response(JSON.stringify(n), { headers: { 'Cache-Control': 'public, max-age=86400' } })));
    return { ...n, siaRaison };
  }
  const vieux = await cache.match(cle).then((r) => (r ? r.json() : null)).catch(() => null);
  return vieux?.ok ? { ...vieux, secours: true, raisonPanne: n.raison, siaRaison } : { ...n, siaRaison };
}

async function lireNotamFaa(env, cache, waitUntil, debug, lieu = 'LFOB') {
  if (!env.FAA_CLIENT_ID || !env.FAA_CLIENT_SECRET) return { ok: false, raison: 'cle' };
  if (cache && !debug) {
    const deja = await cache.match(new Request(`${CACHE_NOTAM}/${lieu}`));
    if (deja) return deja.json();
  }
  const hote = String(env.FAA_NMS_HOST || NMS_HOTE).replace(/\/+$/, '');
  const u = `${hote}/nmsapi/v1/notams?location=${lieu}`;
  const appel = async (t) => fetch(u, { headers: { Authorization: `Bearer ${t}`, nmsResponseFormat: 'GEOJSON', Accept: 'application/json', 'User-Agent': 'ACBT-tableau-de-bord/1.0' }, signal: AbortSignal.timeout(10_000) });
  let r = await appel(await jetonNms(env, cache, waitUntil, hote));
  if (r.status === 401 && cache) { await cache.delete(new Request(CACHE_NMS_JETON)); r = await appel(await jetonNms(env, cache, waitUntil, hote)); }
  if (!r.ok) return { ok: false, raison: `FAA ${r.status}`, detail: (await r.text()).replace(/\s+/g, ' ').slice(0, 200) };
  const j = await r.json();
  const items = j.data?.geojson || j.items || [];
  const liste = items.map((it) => {
    const core = it.properties?.coreNOTAMData || {};
    const n = core.notam || {};
    const icao = (core.notamTranslation || []).find((t) => t.type === 'ICAO')?.formattedText || '';
    const q = (icao.match(/Q\)\s*[A-Z]{4}\/Q([A-Z]{2})([A-Z]{2})/) || String(n.selectionCode || '').match(/^Q([A-Z]{2})([A-Z]{2})/) || []);
    const e = (icao.match(/E\)\s*([\s\S]*?)(?:\n[FG]\)|$)/) || [])[1] || n.text || '';
    const texteNet = enLignes(e);
    // Champ D) : créneaux horaires dans la période de validité (ex. « 1500-1545 », heures UTC)
    const horaires = String(n.schedule || (icao.match(/(?:^|\s)D\)\s*([\s\S]*?)(?=\s+[EFG]\)|$)/) || [])[1] || '').replace(/\s+/g, ' ').trim() || null;
    // SNOWTAM (état de surface des pistes, format OACI propre) : affiché en tête, avec un badge dédié
    const snow = /^SW/i.test(n.series || '') || /SNOWTAM/i.test(`${n.text || ''} ${icao} ${n.type || ''} ${n.number || ''}`);
    return {
      // La FAA met souvent déjà la série dans le numéro (« A8019/26 »)
      numero: n.number ? (/^[A-Z]/.test(n.number) ? n.number : `${n.series || ''}${n.number}`) : n.id || '',
      sujet: q[1] || null,
      etat: q[2] || null,
      debut: n.effectiveStart || null,
      fin: n.effectiveEnd || null,
      texte: texteNet,
      horaires,
      brut: String(icao || n.text || '').trim().slice(0, 4000) || null,
      snow,
    };
  });
  const range = ranger(liste);
  if (debug && lieu !== 'LFOB') return { ok: true, lieu, total: items.length, snowtam: range.notam.filter((n) => n.snow), exemples: items.filter((it) => /SNOW/i.test(JSON.stringify(it))).slice(0, 2) };
  const corps = { ok: true, source: 'FAA', serveur: hote.includes('staging') ? 'test' : 'prod', lu: new Date().toISOString(), total: items.length, ...range };
  if (cache) waitUntil?.(cache.put(new Request(`${CACHE_NOTAM}/${lieu}`), new Response(JSON.stringify(corps), { headers: { 'Cache-Control': 'public, max-age=600' } })));
  return corps;
}

// Vigilance météo de Météo-France (API DPVigilance, abonnement « Vigilance ») : l'Oise et ses 6 départements voisins.
// Gardée 10 min en cache. Pour chaque département : les phénomènes jaune, orange ou rouge d'aujourd'hui et de demain,
// avec le début et la fin de la vigilance (les zones littorales « 7610 » sont rattachées à la Seine-Maritime).
const DEPARTEMENTS = [['60', 'Oise'], ['80', 'Somme'], ['95', 'Val-d’Oise'], ['76', 'Seine-Maritime'], ['27', 'Eure']]; // choisis par le club
const PHENOMENES = { 1: 'vent violent', 2: 'pluie-inondation', 3: 'orages', 4: 'crues', 5: 'neige-verglas', 6: 'canicule', 7: 'grand froid', 8: 'avalanches', 9: 'vagues-submersion' };
const CACHE_VIGILANCE = 'https://cache.acbt60.local/dashboard/api/vigilance';
async function lireVigilance(env, cache, waitUntil) {
  if (!env.METEOFRANCE_APIKEY) return null;
  if (cache) {
    const deja = await cache.match(new Request(CACHE_VIGILANCE));
    if (deja) return deja.json();
  }
  const r = await fetch('https://public-api.meteofrance.fr/public/DPVigilance/v1/cartevigilance/encours', { headers: { apikey: String(env.METEOFRANCE_APIKEY).trim(), Accept: 'application/json' } });
  if (!r.ok) return null;
  const j = await r.json();
  const periodes = j?.product?.periods || [];
  const departements = DEPARTEMENTS.map(([id, nom]) => {
    const ph = {};
    for (const p of periodes) {
      for (const d of p.timelaps?.domain_ids || []) {
        if (d.domain_id !== id && d.domain_id !== `${id}10`) continue;
        for (const it of d.phenomenon_items || []) {
          for (const t of it.timelaps_items || []) {
            if (Number(t.color_id) < 2) continue;
            const x = (ph[it.phenomenon_id] ||= { phenomene: PHENOMENES[it.phenomenon_id] || 'phénomène', couleur: 0, debut: t.begin_time, fin: t.end_time });
            x.couleur = Math.max(x.couleur, Number(t.color_id));
            if (t.begin_time < x.debut) x.debut = t.begin_time;
            if (t.end_time > x.fin) x.fin = t.end_time;
          }
        }
      }
    }
    const liste = Object.values(ph).sort((a, b) => b.couleur - a.couleur || a.debut.localeCompare(b.debut));
    return { id, nom, couleur: liste.length ? liste[0].couleur : 1, phenomenes: liste };
  });
  const corps = { maj: j?.product?.update_time || null, departements };
  if (cache) waitUntil?.(cache.put(new Request(CACHE_VIGILANCE), new Response(JSON.stringify(corps), { headers: { 'Cache-Control': 'public, max-age=600' } })));
  return corps;
}
