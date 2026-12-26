// Dépôt des documents à télécharger du site public (admin, voir _docs_publics.js).
//   GET  → { documents } (comme /api/documents-publics)
//   POST multipart (admin) : motDePasse, cle, fichier → remplace le fichier de ce document
//   POST JSON (admin) { action: 'retirer', motDePasse, cle } → le document n'est plus proposé sur le site
import { estAdmin, json } from '../../_alertes.js';
import { tableDocsPublics, listeDocsPublics, DOCS_PUBLICS, MORCEAU } from '../../_docs_publics.js';

const NOMS = { inscription: 'ACBT - Formulaire d\'inscription', 'autorisation-parentale': 'ACBT - Autorisation parentale de vol', 'questionnaire-sante': 'ACBT - Questionnaire de sante', 'certificat-medical': 'ACBT - Certificat medical' };

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, documents: [] }, 503);
  return json({ ok: true, documents: await listeDocsPublics(env.DB) });
}

async function effacerVersion(db, version) {
  if (version) await db.prepare('DELETE FROM docs_publics_morceaux WHERE version = ?1').bind(version).run();
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  const db = env.DB;
  await tableDocsPublics(db);
  const maintenant = new Date().toISOString();

  if ((request.headers.get('content-type') || '').includes('application/json')) {
    let d = null;
    try { d = await request.json(); } catch { /* illisible */ }
    if (!d || !(await estAdmin(env, d.motDePasse))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
    if (d.action !== 'retirer' || !DOCS_PUBLICS.includes(String(d.cle))) return json({ ok: false, erreur: 'Action inconnue.' }, 400);
    const avant = await db.prepare('SELECT version FROM docs_publics WHERE cle = ?1').bind(String(d.cle)).first();
    await db.prepare('DELETE FROM docs_publics WHERE cle = ?1').bind(String(d.cle)).run();
    await effacerVersion(db, avant?.version);
    return json({ ok: true });
  }

  let f = null;
  try { f = await request.formData(); } catch { /* pas un formulaire */ }
  if (!f) return json({ ok: false, erreur: 'Envoi illisible.' }, 400);
  if (!(await estAdmin(env, f.get('motDePasse')))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
  const cle = String(f.get('cle') || '');
  if (!DOCS_PUBLICS.includes(cle)) return json({ ok: false, erreur: 'Document inconnu.' }, 400);
  const fichier = f.get('fichier');
  if (!fichier || typeof fichier === 'string' || !fichier.size) return json({ ok: false, erreur: 'Choisissez un fichier.' }, 400);
  if (fichier.size > 20_000_000) return json({ ok: false, erreur: 'Fichier trop lourd (20 Mo au plus).' }, 413);

  const ext = (fichier.name.match(/\.[A-Za-z0-9]{1,5}$/) || ['.pdf'])[0].toLowerCase();
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const n = Math.max(1, Math.ceil(octets.length / MORCEAU));
  const version = crypto.randomUUID();
  // Un morceau par requête : chaque requête D1 reste sous sa taille limite
  for (let i = 0; i < n; i++) await db.prepare('INSERT INTO docs_publics_morceaux (version, n, data) VALUES (?1, ?2, ?3)').bind(version, i, octets.buffer.slice(i * MORCEAU, (i + 1) * MORCEAU)).run();
  const avant = await db.prepare('SELECT version FROM docs_publics WHERE cle = ?1').bind(cle).first();
  await db.prepare(`INSERT INTO docs_publics (cle, version, fichier, mime, taille, morceaux, maj) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (cle) DO UPDATE SET version = ?2, fichier = ?3, mime = ?4, taille = ?5, morceaux = ?6, maj = ?7`)
    .bind(cle, version, NOMS[cle] + ext, fichier.type || 'application/pdf', octets.length, n, maintenant).run();
  await effacerVersion(db, avant?.version);
  return json({ ok: true, version });
}
