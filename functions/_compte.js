// « Compte » de l'espace membres (onglet du bas) : ce que chaque membre règle lui-même.
//   - membres.telephone, membres.prefs (notifications par e-mail, rappels d'échéances), membres.echeances (licence, médical, SEP, aide-mémoire)
//   - sessions.appareil : nom de l'appareil (iPhone, Android, PC…) pour « Dernière connexion » et « Mes appareils »
//   - retours   : « Une idée, un problème ? » (bug ou suggestion), avec leur statut (reçu, en cours, réglé)
//   - cles_acces : clés d'accès (Face ID, empreinte) enregistrées par les membres ; defis : défis WebAuthn à usage unique (5 min)
import { tablesComptes, envoyerMail, mailPret, maintenant } from './_comptes.js';

let pret = false; // tables déjà vérifiées par cette instance
export async function tablesCompte(db) {
  await tablesComptes(db);
  if (pret) return;
  const colonnes = async (t) => new Set(((await db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all()).results || []).map((r) => r.name));
  const m = await colonnes('membres');
  for (const c of ['telephone', 'prefs', 'echeances']) {
    if (!m.has(c)) { try { await db.prepare(`ALTER TABLE membres ADD COLUMN ${c} TEXT`).run(); } catch { /* ajoutée entre-temps */ } }
  }
  if (!(await colonnes('sessions')).has('appareil')) { try { await db.prepare('ALTER TABLE sessions ADD COLUMN appareil TEXT').run(); } catch { /* idem */ } }
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS retours (
      id INTEGER PRIMARY KEY AUTOINCREMENT, membre TEXT, nom TEXT, email TEXT, type TEXT NOT NULL, texte TEXT NOT NULL,
      page TEXT, appareil TEXT, statut TEXT NOT NULL DEFAULT 'recu', reponse TEXT, cree TEXT NOT NULL, maj TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS cles_acces (
      id TEXT PRIMARY KEY, membre TEXT NOT NULL, cle TEXT NOT NULL, alg INTEGER NOT NULL, compteur INTEGER NOT NULL DEFAULT 0,
      appareil TEXT, cree TEXT NOT NULL, vu TEXT)`),
    db.prepare('CREATE INDEX IF NOT EXISTS cles_acces_membre ON cles_acces (membre)'),
    db.prepare('CREATE TABLE IF NOT EXISTS defis (defi TEXT PRIMARY KEY, membre TEXT, expire TEXT NOT NULL)'),
  ]);
  pret = true;
}

/** « iPhone », « iPad », « Android », « Mac », « PC Windows »… à partir du navigateur. */
export function nomAppareil(request) {
  const ua = request.headers.get('User-Agent') || '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android' : 'Tablette Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Linux/.test(ua)) return 'PC Linux';
  return 'Appareil';
}

// --- Préférences : notifications par e-mail (sujet par sujet) et rappels d'échéances dans l'appli
export const SUJETS_MAIL = ['meteo', 'messages', 'documents', 'echeances', 'signalements'];
export const PREFS0 = { mail: { meteo: false, messages: false, documents: false, echeances: true, signalements: false }, app: { echeances: true } };
export function lirePrefs(texte) {
  let p = {};
  try { p = JSON.parse(texte || '{}') || {}; } catch { /* illisible */ }
  return { mail: { ...PREFS0.mail, ...(p.mail || {}) }, app: { ...PREFS0.app, ...(p.app || {}) } };
}

// --- Échéances : licence, visite médicale, SEP (toujours présentes), et aide-mémoire du membre
export const ECHEANCES0 = [
  { id: 'licence', titre: 'Licence FFA', fin: '', fixe: true },
  { id: 'medical', titre: 'Visite médicale', fin: '', fixe: true },
  { id: 'sep', titre: 'SEP (prorogation)', fin: '', fixe: true },
];
export function lireEcheances(texte) {
  let l = [];
  try { l = JSON.parse(texte || '[]'); } catch { /* illisible */ }
  if (!Array.isArray(l)) l = [];
  const parId = new Map(l.map((e) => [e.id, e]));
  const fixes = ECHEANCES0.map((e) => ({ ...e, ...(parId.get(e.id) || {}), fixe: true, titre: e.titre }));
  const perso = l.filter((e) => !ECHEANCES0.some((f) => f.id === e.id)).map((e) => ({ ...e, fixe: false }));
  return [...fixes, ...perso];
}
export const dateValide = (v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(String(v));

// --- Mails envoyés aux membres qui l'ont demandé (alertes météo, messages du club, documents avion, échéances)
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ESC[c]);
export function gabarit({ titre, texte, lien, bouton = 'Ouvrir l\'appli' }) {
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f2f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f1d33">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0b2a5b;color:#ffffff;padding:18px 22px;font-weight:bold;font-size:17px">Espace membres · ACBT</td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.5">
<p style="margin:0 0 12px;font-size:18px;font-weight:bold">${esc(titre)}</p>
${texte ? `<p style="margin:0 0 18px;white-space:pre-line">${esc(texte)}</p>` : ''}
${lien ? `<p style="margin:0 0 18px"><a href="${esc(lien)}" style="display:inline-block;background:#0b2a5b;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${esc(bouton)}</a></p>` : ''}
<p style="margin:0;color:#5b6b82;font-size:12px">Vous recevez ce mail parce que vous l'avez choisi dans l'appli (Compte › Notifications).</p>
</td></tr></table></td></tr></table></body></html>`;
  return { sujet: titre, texte: `${titre}\n\n${texte || ''}${lien ? `\n\n${lien}` : ''}\n\nAéroclub de Beauvais-Tillé`, html };
}

/** Envoie le même mail à plusieurs adresses (une par membre), sans jamais bloquer l'appelant. */
export async function mailerPlusieurs(env, adresses, contenu) {
  if (!mailPret(env) || !adresses.length) return 0;
  const de = String(env.MAIL_EXPEDITEUR || 'Aéroclub de Beauvais-Tillé <espace-membres@acbt60.fr>');
  const repondre = String(env.MAIL_REPONSE || 'acbt60@gmail.com');
  let n = 0;
  if (env.RESEND_API_KEY) {
    for (let i = 0; i < adresses.length; i += 100) {
      const lot = adresses.slice(i, i + 100).map((a) => ({ from: de, to: [a], reply_to: repondre, subject: contenu.sujet, text: contenu.texte, html: contenu.html }));
      try {
        const r = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(lot) });
        if (r.ok) n += lot.length;
      } catch { /* lot perdu */ }
    }
    return n;
  }
  for (const a of adresses) if ((await envoyerMail(env, { a, ...contenu })).ok) n++;
  return n;
}

/** Mail aux membres qui ont coché « E-mail » pour ce sujet (meteo, messages, documents). */
export async function mailerAbonnes(env, site, sujet, { titre, texte = '', lien = '/membre/' }) {
  if (!env.DB || !mailPret(env) || !SUJETS_MAIL.includes(sujet)) return 0;
  try {
    await tablesCompte(env.DB);
    // E-mail réservé aux administrateurs (Hugo, 09/12/2026 : garder les 100 mails/jour de Resend pour les MAA et LVP)
    const { results } = await env.DB.prepare("SELECT email, prefs FROM membres WHERE actif = 1 AND role = 'admin' AND prefs LIKE '%\"mail\"%'").all();
    const adresses = (results || []).filter((m) => m.email && lirePrefs(m.prefs).mail[sujet]).map((m) => m.email);
    return mailerPlusieurs(env, adresses, gabarit({ titre, texte, lien: `${String(site).replace(/\/+$/, '')}${lien}` }));
  } catch { return 0; }
}

// --- « Une idée, un problème ? » : envoyé à Hugo, acbt60@gmail.com en copie (demande d'Hugo, 09/12/2026)
export const TYPES_RETOUR = { bug: 'Bug sur l\'appli', idee: 'Suggestion' };
export const STATUTS = { recu: 'Reçu', cours: 'En cours', regle: 'Réglé' };
export async function mailRetour(env, r, pieces = []) {
  const a = String(env.MAIL_RETOURS || 'hugoderuelle@hotmail.fr');
  const cc = String(env.MAIL_RETOURS_COPIE || 'acbt60@gmail.com');
  const lignes = [
    `${TYPES_RETOUR[r.type] || r.type} n°${r.id}`,
    `De : ${r.nom || 'membre'}${r.email ? ` <${r.email}>` : ''}`,
    r.type === 'bug' && r.page ? `Page : ${r.page}` : '',
    r.type === 'bug' && r.appareil ? `Appareil : ${r.appareil}` : '',
    pieces.length ? `Captures jointes : ${pieces.length}` : '',
  ].filter(Boolean).concat(['', r.texte]);
  const sujet = `[Appli ACBT] ${TYPES_RETOUR[r.type] || 'Retour'} : ${r.texte.replace(/\s+/g, ' ').slice(0, 60)}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f1d33">${lignes.map((l) => `<div>${esc(l) || '&nbsp;'}</div>`).join('')}</div>`;
  return envoyerMail(env, { a, cc, repondre: r.email || undefined, sujet, texte: lignes.join('\n'), html, pieces });
}

export { maintenant };
