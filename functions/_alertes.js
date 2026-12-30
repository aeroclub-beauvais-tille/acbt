// Alertes des responsables : notifications push (Web Push, norme VAPID) vers les téléphones des admins.
// Tout est rangé dans la base D1 du site (liaison DB) :
//   - reglages      : la paire de clés VAPID, créée toute seule au premier besoin (aucun réglage à faire) ;
//   - abonnements   : l'adresse de notification de chaque téléphone (admin = alertes des responsables,
//                     messages = messages du club envoyés à tous les membres) ;
//   - alertes       : le texte de chaque alerte, que le téléphone vient lire quand il est réveillé.
// Le titre et le texte partent DANS la notification, chiffrés (norme Web Push, RFC 8291) : seul le téléphone abonné
// peut les lire, Google et Apple ne voient qu'un paquet illisible. Le téléphone affiche donc le bon texte même si
// sa connexion à l'appli a expiré, et deux envois rapprochés gardent chacun le leur.
// Secours : un téléphone abonné avant ce chiffrement (clés inconnues) reçoit une notification vide
// et vient lire la dernière alerte lui-même (/membre/api/alertes/derniere), comme avant.
import { egal } from './_session.js';
import { cleAdminValide } from './_comptes.js';

import { mailerAbonnes } from './_compte.js';

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

const b64dec = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(s).length % 4)) % 4)), (c) => c.charCodeAt(0));
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function tablesAlertes(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS abonnements (
      endpoint TEXT PRIMARY KEY, nom TEXT, cree TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS alertes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, titre TEXT NOT NULL, texte TEXT, lien TEXT, date TEXT NOT NULL)`),
  ]);
  // Colonnes ajoutées pour les messages du club (les téléphones déjà abonnés sont ceux des admins)
  const { results } = await db.prepare("SELECT name FROM pragma_table_info('abonnements')").all();
  const deja = new Set((results || []).map((r) => r.name));
  for (const [c, def] of [['admin', 1], ['messages', 0]]) {
    if (!deja.has(c)) { try { await db.prepare(`ALTER TABLE abonnements ADD COLUMN ${c} INTEGER NOT NULL DEFAULT ${def}`).run(); } catch { /* ajoutée entre-temps */ } }
  }
  // Clés de chiffrement du téléphone (p256dh et auth), pour mettre le texte dans la notification
  if (!deja.has('cles')) { try { await db.prepare('ALTER TABLE abonnements ADD COLUMN cles TEXT').run(); } catch { /* ajoutée entre-temps */ } }
  // Choix de chaque membre (2026-12-05) : membre = la cloche est activée sur ce téléphone ;
  // meteo, documents, messages = ce qu'il veut recevoir. Les téléphones déjà abonnés reçoivent tout.
  if (!deja.has('membre')) {
    try {
      await db.prepare('ALTER TABLE abonnements ADD COLUMN membre INTEGER NOT NULL DEFAULT 0').run();
      await db.prepare('UPDATE abonnements SET membre = messages').run();
    } catch { /* ajoutée entre-temps */ }
  }
  for (const c of SUJETS.filter((x) => x !== 'messages')) {
    // Signalements techniques (2026-12-10) : à choisir, pas envoyés aux téléphones déjà abonnés
    const def = A_CHOISIR.includes(c) ? 0 : 1;
    if (!deja.has(c)) { try { await db.prepare(`ALTER TABLE abonnements ADD COLUMN ${c} INTEGER NOT NULL DEFAULT ${def}`).run(); } catch { /* ajoutée entre-temps */ } }
  }
  // Compte du membre qui a activé les notifications sur ce téléphone (rappels de SES échéances, suivi de SES envois)
  if (!deja.has('compte')) { try { await db.prepare('ALTER TABLE abonnements ADD COLUMN compte TEXT').run(); } catch { /* ajoutée entre-temps */ } }
}

/** Ce qu'un membre peut choisir de recevoir sur son téléphone. */
// notam : nouveaux NOTAM LFOB, réservé aux admins (Hugo 30/12), à choisir comme les signalements
export const SUJETS = ['meteo', 'documents', 'messages', 'signalements', 'notam'];
/** Sujets à choisir (pas reçus par les téléphones déjà abonnés) ; notam : admins seulement. */
export const A_CHOISIR = ['signalements', 'notam'];

/** Clés de chiffrement d'un abonnement envoyé par le téléphone (sub.toJSON()), en texte pour la base, ou null. */
export function clesAbonnement(abonnement) {
  const k = abonnement && abonnement.keys;
  if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string') return null;
  try {
    if (b64dec(k.p256dh).length !== 65 || b64dec(k.auth).length !== 16) return null;
  } catch { return null; }
  return JSON.stringify({ p256dh: k.p256dh, auth: k.auth });
}

const concat = (...parts) => {
  const r = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { r.set(p, i); i += p.length; }
  return r;
};
async function hmac(cle, donnees) {
  const k = await crypto.subtle.importKey('raw', cle, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, donnees));
}
const txt = (t) => new TextEncoder().encode(t);

/** Chiffre le contenu pour un téléphone (RFC 8291, codage aes128gcm, RFC 8188). */
export async function chiffrer(clesTexte, contenu) {
  const { p256dh, auth } = JSON.parse(clesTexte);
  const uaPub = b64dec(p256dh), secret = b64dec(auth);
  const paire = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', paire.publicKey));
  const uaCle = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const partage = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaCle }, paire.privateKey, 256));
  const prkCle = await hmac(secret, partage);
  const ikm = await hmac(prkCle, concat(txt('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])));
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(sel, ikm);
  const cek = (await hmac(prk, concat(txt('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(txt('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const clair = concat(txt(JSON.stringify(contenu)), new Uint8Array([2])); // 2 = dernier (et seul) bloc
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, clair));
  const entete = new Uint8Array(21);
  entete.set(sel, 0);
  new DataView(entete.buffer).setUint32(16, 4096);
  entete[20] = 65;
  return concat(entete, asPub, chiffre);
}

/** Ce que le téléphone réveillé doit afficher : la dernière alerte admin ou le dernier message du club. */
export async function noterEnvoi(db, quoi) {
  await db.prepare("INSERT OR REPLACE INTO reglages (cle, valeur) VALUES ('dernier_push', ?1)").bind(JSON.stringify({ ...quoi, date: new Date().toISOString() })).run();
}

/**
 * Droits admin : le mot de passe admin du site (MOT_DE_PASSE_ADMIN ; l'ancien ARCHIVE_PASSWORD reste accepté tant qu'il n'est pas défini),
 * ou la clé admin remise à la connexion d'un compte au rôle « Administrateur » (voir _comptes.js).
 */
export async function estAdmin(env, motDePasse) {
  const v = String(motDePasse || '').trim();
  if (v.startsWith('cle.')) return cleAdminValide(env, v);
  const attendu = String(env.MOT_DE_PASSE_ADMIN || env.ARCHIVE_PASSWORD || '').trim();
  return !!attendu && egal(v, attendu);
}

/** Paire de clés VAPID du site, créée et gardée dans la base au premier appel. */
export async function clesVapid(db) {
  await tablesAlertes(db);
  const row = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'vapid'").first();
  if (row) return JSON.parse(row.valeur);
  const paire = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const cles = {
    privee: await crypto.subtle.exportKey('jwk', paire.privateKey),
    publique: b64url(await crypto.subtle.exportKey('raw', paire.publicKey)),
  };
  // INSERT OR IGNORE : si deux appels arrivent en même temps, la première paire gagne
  await db.prepare("INSERT OR IGNORE INTO reglages (cle, valeur) VALUES ('vapid', ?1)").bind(JSON.stringify(cles)).run();
  const fin = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'vapid'").first();
  return JSON.parse(fin.valeur);
}

async function enteteVapid(cles, endpoint, site) {
  const aud = new URL(endpoint).origin;
  const enTete = b64url(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corps = b64url(new TextEncoder().encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 3600, sub: site.replace(/\/+$/, '') })));
  const cle = await crypto.subtle.importKey('jwk', cles.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, new TextEncoder().encode(`${enTete}.${corps}`));
  return `vapid t=${enTete}.${corps}.${b64url(sig)}, k=${cles.publique}`;
}

/**
 * Envoie une notification vide à chaque téléphone abonné et renvoie le détail par téléphone.
 * Les abonnements refusés pour de bon (404/410 : appli désinstallée, notifications coupées) sont retirés.
 */
export async function pousser(env, site, qui = 'admin', contenu = null) {
  const db = env.DB;
  const cles = await clesVapid(db);
  // qui : « admin » (alertes des responsables) ou un sujet choisi par les membres (meteo, documents, messages)
  // « compte:<id> » : les téléphones d'un seul membre (ses échéances, la réponse à son envoi)
  const compte = String(qui).startsWith('compte:') ? String(qui).slice(7) : '';
  // « admin-seul » : téléphones admins inscrits avant les choix par sujet (sans notifications membre)
  const filtre = compte ? 'membre = 1 AND compte = ?1' : SUJETS.includes(qui) ? `membre = 1 AND ${qui} = 1` : qui === 'admin-seul' ? 'admin = 1 AND membre = 0' : 'admin = 1';
  const requete = db.prepare(`SELECT endpoint, nom, cles FROM abonnements WHERE ${filtre}`);
  const { results } = await (compte ? requete.bind(compte) : requete).all();
  const details = await Promise.all(results.map(async ({ endpoint, nom, cles: clesTel }) => {
    const service = new URL(endpoint).host;
    try {
      const headers = { Authorization: await enteteVapid(cles, endpoint, site), TTL: '86400', Urgency: 'high' };
      let body = '';
      if (contenu && clesTel) {
        body = await chiffrer(clesTel, { ...contenu, date: new Date().toISOString() });
        headers['Content-Encoding'] = 'aes128gcm';
        headers['Content-Type'] = 'application/octet-stream';
      }
      const rep = await fetch(endpoint, { method: 'POST', headers, body });
      const message = rep.ok ? '' : (await rep.text().catch(() => '')).slice(0, 200);
      if (rep.status === 404 || rep.status === 410) await db.prepare('DELETE FROM abonnements WHERE endpoint = ?1').bind(endpoint).run();
      return { endpoint, nom, service, statut: rep.status, ok: rep.ok, chiffre: !!body.length, message };
    } catch (e) {
      return { endpoint, nom, service, statut: 0, ok: false, message: String((e && e.message) || e).slice(0, 200) };
    }
  }));
  // Garde une trace du dernier envoi, pour comprendre une notification qui n'arrive pas.
  const trace = { date: new Date().toISOString(), details: details.map(({ endpoint, ...d }) => d) };
  await db.prepare("INSERT OR REPLACE INTO reglages (cle, valeur) VALUES ('dernier_envoi', ?1)").bind(JSON.stringify(trace)).run();
  return details;
}

/** Historique des notifications envoyées aux membres (alertes météo, documents), affiché sous la cloche de l'appli. */
export async function tableNotifs(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, sujet TEXT NOT NULL, titre TEXT NOT NULL, texte TEXT, lien TEXT, date TEXT NOT NULL)`).run();
  // cle : alerte météo suivie (« lvp », « maa:<numéro> ») ou « fin » (message de fin d'alerte), pour savoir si elle est terminée
  const { results } = await db.prepare("SELECT name FROM pragma_table_info('notifications')").all();
  if (!(results || []).some((r) => r.name === 'cle')) { try { await db.prepare('ALTER TABLE notifications ADD COLUMN cle TEXT').run(); } catch { /* ajoutée entre-temps */ } }
}

/** Enregistre une alerte et l'envoie aux téléphones admins abonnés (qui = 'admin') ou aux membres qui ont choisi ce sujet. */
export async function alerter(env, site, { titre, texte = '', lien = '/membre/', cle = null, tag = null }, qui = 'admin') {
  if (!env.DB) return { envoyes: 0, details: [] };
  await tablesAlertes(env.DB);
  // Notification pour les membres : gardée dans l'historique ; la toucher ouvre l'appli sur elle
  if (SUJETS.includes(qui)) {
    await tableNotifs(env.DB);
    const r = await env.DB.prepare('INSERT INTO notifications (sujet, titre, texte, lien, date, cle) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(qui, titre, texte, lien, new Date().toISOString(), cle).run();
    lien = `/membre/?notif=n${r.meta.last_row_id}`;
  }
  await env.DB.prepare('INSERT INTO alertes (titre, texte, lien, date) VALUES (?1, ?2, ?3, ?4)')
    .bind(titre, texte, lien, new Date().toISOString()).run();
  await noterEnvoi(env.DB, { type: 'alerte' });
  // tag : une notification de même tag remplace la précédente sur le téléphone (ex. « Fin des LVP » remplace « LVP en vigueur »)
  const details = await pousser(env, site, qui, { titre, texte, lien, ...(tag ? { tag } : {}) });
  // Et par e-mail, pour les membres qui l'ont choisi (Compte › Notifications)
  if (SUJETS.includes(qui)) await mailerAbonnes(env, site, qui, { titre, texte, lien }).catch(() => 0);
  return { envoyes: details.filter((d) => d.ok).length, details };
}
