// Protection de la connexion à l'espace membre contre les robots.
//
// 1. Turnstile, l'anti-robot de Cloudflare (gratuit) : la page de connexion obtient un jeton du navigateur,
//    vérifié ici auprès de Cloudflare. Il ne s'allume que si les deux réglages sont posés dans Cloudflare Pages :
//      TURNSTILE_SITE_KEY  (clé du site, publique)
//      TURNSTILE_SECRET    (clé secrète)
//    Sans eux, la connexion marche comme avant.
// 2. Limite du nombre d'essais (table D1 `essais`) : trop de mauvais mots de passe depuis la même adresse
//    ou pour le même identifiant, et la connexion est refusée quelques minutes.

const VERIF = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const cleSiteTurnstile = (env) => (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? String(env.TURNSTILE_SITE_KEY).trim() : '');

export const adresseIp = (request) => request.headers.get('CF-Connecting-IP') || '';

/** true si le navigateur a passé Turnstile (ou si Turnstile n'est pas en service). */
export async function passeTurnstile(request, env, jeton) {
  if (!cleSiteTurnstile(env)) return true;
  if (!jeton || typeof jeton !== 'string' || jeton.length > 2048) return false;
  const corps = new FormData();
  corps.append('secret', String(env.TURNSTILE_SECRET).trim());
  corps.append('response', jeton);
  const ip = adresseIp(request);
  if (ip) corps.append('remoteip', ip);
  try {
    const r = await fetch(VERIF, { method: 'POST', body: corps });
    const d = await r.json();
    if (!d.success) console.log('Turnstile refusé', JSON.stringify(d['error-codes'] || []));
    return !!d.success;
  } catch (e) {
    // Cloudflare injoignable : on ne bloque pas les membres pour autant (la limite d'essais reste active)
    console.log('Turnstile injoignable', String(e));
    return true;
  }
}

// ——— Limite du nombre d'essais ———

let tablePrete = false;
async function table(db) {
  if (tablePrete) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS essais (cle TEXT NOT NULL, quand INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS essais_cle ON essais (cle, quand)'),
  ]);
  tablePrete = true;
}

export const cleIp = (prefixe, request) => `${prefixe}:ip:${adresseIp(request) || 'inconnue'}`;
export const cleIdentifiant = (prefixe, saisie) => `${prefixe}:id:${String(saisie || '').trim().toLowerCase().slice(0, 200)}`;

/**
 * Minutes d'attente si l'une des clés a dépassé son plafond sur la période, sinon 0.
 * regles : [{ cle, max }], minutes : durée de la période.
 */
export async function attente(db, regles, minutes) {
  if (!db) return 0;
  try {
    await table(db);
    const depuis = Date.now() - minutes * 60e3;
    let plusTard = 0;
    for (const { cle, max } of regles) {
      const r = await db.prepare('SELECT COUNT(*) AS n, MIN(quand) AS premier FROM (SELECT quand FROM essais WHERE cle = ?1 AND quand > ?2 ORDER BY quand DESC LIMIT ?3)')
        .bind(cle, depuis, max).first();
      if (r && r.n >= max) plusTard = Math.max(plusTard, r.premier + minutes * 60e3);
    }
    return plusTard ? Math.max(1, Math.ceil((plusTard - Date.now()) / 60e3)) : 0;
  } catch { return 0; } // base indisponible : jamais bloquant
}

/** Note un essai (mauvais mot de passe, demande de lien…) pour chaque clé, et fait le ménage. */
export async function noterEssai(db, cles) {
  if (!db) return;
  try {
    await table(db);
    const t = Date.now();
    await db.batch([
      ...cles.map((c) => db.prepare('INSERT INTO essais (cle, quand) VALUES (?1, ?2)').bind(c, t)),
      db.prepare('DELETE FROM essais WHERE quand < ?1').bind(t - 24 * 3600e3),
    ]);
  } catch { /* jamais bloquant */ }
}

/** Connexion réussie : les essais ratés pour cet identifiant sont oubliés. */
export async function oublierEssais(db, cle) {
  if (!db) return;
  try { await table(db); await db.prepare('DELETE FROM essais WHERE cle = ?1').bind(cle).run(); } catch { /* jamais bloquant */ }
}
