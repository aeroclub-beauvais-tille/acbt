// Signalements techniques des avions (réservé aux membres connectés, comme tout /membre/).
//   GET   → les 100 derniers signalements, du plus récent au plus ancien
//   POST  multipart : avion, probleme, nom, photos (jusqu'à 6 images, déjà réduites par l'appli)
//         → enregistre le signalement puis prévient les admins par notification.
//   PATCH { id, statut: 'ouvert' | 'traite', motDePasse } → change le statut (mot de passe admin)
//   PATCH { supprimer: id, motDePasse } → supprime définitivement un signalement traité
import { alerter, estAdmin, json, pousser } from '../../_alertes.js';
import { session } from '../../_comptes.js';

const MAX_PHOTO = 1_500_000; // la base D1 accepte au plus 2 Mo par ligne
const MAX_PHOTOS = 6;

async function tables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS signalements (
      id INTEGER PRIMARY KEY AUTOINCREMENT, avion TEXT NOT NULL, probleme TEXT NOT NULL, nom TEXT,
      date TEXT NOT NULL, statut TEXT NOT NULL DEFAULT 'ouvert')`),
    db.prepare(`CREATE TABLE IF NOT EXISTS signalement_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, signalement INTEGER NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL)`),
    // Réponses des admins, visibles par tous (Hugo 10/12)
    db.prepare(`CREATE TABLE IF NOT EXISTS signalement_reponses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, signalement INTEGER NOT NULL, texte TEXT NOT NULL, auteur TEXT, date TEXT NOT NULL)`),
  ]);
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, signalements: [] }, 503);
  await tables(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.avion, s.probleme, s.nom, s.date, s.statut,
            (SELECT group_concat(p.id) FROM signalement_photos p WHERE p.signalement = s.id) AS photos
       FROM signalements s ORDER BY s.id DESC LIMIT 100`).all();
  const ids = results.map((r) => r.id);
  const rep = {};
  if (ids.length) {
    const { results: rs } = await env.DB.prepare(`SELECT id, signalement, texte, auteur, date FROM signalement_reponses
      WHERE signalement IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all();
    for (const r of rs) (rep[r.signalement] ||= []).push({ id: r.id, texte: r.texte, auteur: r.auteur, date: r.date });
  }
  return json({ ok: true, signalements: results.map((r) => ({ ...r, photos: r.photos ? String(r.photos).split(',').map(Number) : [], reponses: rep[r.id] || [] })) });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  let f;
  try { f = await request.formData(); } catch { return json({ ok: false, erreur: 'Demande illisible.' }, 400); }
  const avion = String(f.get('avion') || '').trim().slice(0, 20);
  const probleme = String(f.get('probleme') || '').trim().slice(0, 4000);
  let nom = String(f.get('nom') || '').trim().slice(0, 60);
  // Compte personnel : le nom vient du compte, pas du formulaire (Hugo 10/12)
  try { const s = await session(request, env); if (s && s.qui === 'membre') nom = `${s.membre.prenom || ''} ${s.membre.nom || ''}`.trim().slice(0, 60) || nom; } catch { /* sans session : nom saisi */ }
  if (!avion || !probleme) return json({ ok: false, erreur: "Indiquez l'avion et le problème." }, 400);

  const db = env.DB;
  await tables(db);
  const date = new Date().toISOString();
  const res = await db.prepare('INSERT INTO signalements (avion, probleme, nom, date) VALUES (?1, ?2, ?3, ?4)')
    .bind(avion, probleme, nom, date).run();
  const id = res.meta.last_row_id;

  const photos = f.getAll('photos').filter((p) => typeof p === 'object' && p && /^image\//.test(p.type)).slice(0, MAX_PHOTOS);
  let gardees = 0;
  for (const p of photos) {
    if (p.size > MAX_PHOTO) continue;
    await db.prepare('INSERT INTO signalement_photos (signalement, type, data) VALUES (?1, ?2, ?3)')
      .bind(id, p.type, new Uint8Array(await p.arrayBuffer())).run();
    gardees++;
  }

  const site = new URL(request.url).origin;
  const resume = probleme.length > 140 ? probleme.slice(0, 137) + '…' : probleme;
  // Tous les membres qui l'ont choisi (Compte › Notifications › Signalements techniques), + anciens téléphones admins
  const alerte = { titre: `Signalement technique ${avion}`, texte: (nom ? `${nom} : ` : '') + resume, lien: `/membre/signalements/#s${id}` };
  context.waitUntil((async () => {
    await alerter(env, site, alerte, 'signalements').catch(() => {});
    await pousser(env, site, 'admin-seul', alerte).catch(() => {});
  })());

  return json({ ok: true, id, photos: gardees, ignorees: photos.length - gardees });
}

export async function onRequestPatch({ request, env }) {
  if (!env.DB) return json({ ok: false }, 503);
  let d;
  try { d = await request.json(); } catch { return json({ ok: false, erreur: 'Demande illisible.' }, 400); }
  if (!(await estAdmin(env, d.motDePasse))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
  await tables(env.DB);
  // Réponse d'un admin (visible par tous), ou retrait d'une réponse
  if (typeof d.reponse === 'string') {
    const texte = d.reponse.trim().slice(0, 2000);
    if (!texte) return json({ ok: false, erreur: 'Écrivez la réponse.' }, 400);
    let auteur = '';
    try { const s = await session(request, env); if (s && s.qui === 'membre') auteur = `${s.membre.prenom || ''} ${s.membre.nom || ''}`.trim(); } catch { /* sans nom */ }
    await env.DB.prepare('INSERT INTO signalement_reponses (signalement, texte, auteur, date) VALUES (?1, ?2, ?3, ?4)')
      .bind(Number(d.id) || 0, texte, auteur || 'Responsable', new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (d.retirerReponse) {
    await env.DB.prepare('DELETE FROM signalement_reponses WHERE id = ?1').bind(Number(d.retirerReponse) || 0).run();
    return json({ ok: true });
  }
  // Suppression définitive d'un signalement TRAITÉ (photos et réponses comprises) : demande d'Hugo
  if (d.supprimer) {
    const id = Number(d.supprimer) || 0;
    const r = await env.DB.prepare("SELECT statut FROM signalements WHERE id = ?1").bind(id).first();
    if (!r) return json({ ok: true });
    if (r.statut !== 'traite') return json({ ok: false, erreur: 'Seul un signalement traité peut être supprimé.' }, 400);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM signalement_photos WHERE signalement = ?1').bind(id),
      env.DB.prepare('DELETE FROM signalement_reponses WHERE signalement = ?1').bind(id),
      env.DB.prepare('DELETE FROM signalements WHERE id = ?1').bind(id),
    ]);
    return json({ ok: true });
  }
  const statut = d.statut === 'traite' ? 'traite' : 'ouvert';
  await env.DB.prepare('UPDATE signalements SET statut = ?1 WHERE id = ?2').bind(statut, Number(d.id) || 0).run();
  return json({ ok: true, statut });
}
