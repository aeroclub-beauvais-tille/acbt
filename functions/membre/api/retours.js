// « Idées et problèmes » envoyés par les membres (Compte › Une idée, un problème ?), côté admin.
//   POST { motDePasse, action: 'liste' }                         → { retours }
//   POST { motDePasse, action: 'statut', id, statut, reponse? }  → statut : recu | cours | regle ; le membre est prévenu sur ses téléphones
//   POST { motDePasse, action: 'supprimer', id }
import { estAdmin, json, pousser } from '../../_alertes.js';
import { tablesCompte, STATUTS, TYPES_RETOUR, maintenant } from '../../_compte.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  let d = null;
  try { d = await request.json(); } catch { /* illisible */ }
  if (!d) return json({ ok: false, erreur: 'Demande illisible.' }, 400);
  if (!(await estAdmin(env, d.motDePasse))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
  const db = env.DB;
  await tablesCompte(db);
  const id = Number(d.id) || 0;
  if (d.action === 'statut') {
    if (!STATUTS[d.statut]) return json({ ok: false, erreur: 'Statut inconnu.' }, 400);
    const r = await db.prepare('SELECT membre, type, texte, statut FROM retours WHERE id = ?1').bind(id).first();
    if (!r) return json({ ok: false, erreur: 'Envoi introuvable.' }, 404);
    const reponse = String(d.reponse ?? '').trim().slice(0, 1000);
    await db.prepare('UPDATE retours SET statut = ?1, reponse = ?2, maj = ?3 WHERE id = ?4').bind(d.statut, reponse || null, maintenant(), id).run();
    if (r.membre && r.statut !== d.statut && d.statut !== 'recu') {
      const quoi = r.type === 'bug' ? 'Votre signalement' : 'Votre suggestion';
      await pousser(env, new URL(request.url).origin, `compte:${r.membre}`, {
        titre: `${quoi} : ${STATUTS[d.statut].toLowerCase()}`, texte: reponse || r.texte.slice(0, 120), lien: '/membre/#compte', tag: `acbt-retour-${id}`,
      }).catch(() => {});
    }
  } else if (d.action === 'supprimer') {
    await db.prepare('DELETE FROM retours WHERE id = ?1').bind(id).run();
  } else if (d.action !== 'liste') return json({ ok: false, erreur: 'Action inconnue.' }, 400);
  const { results } = await db.prepare('SELECT id, nom, email, type, texte, page, appareil, statut, reponse, cree, maj FROM retours ORDER BY id DESC LIMIT 300').all();
  return json({ ok: true, retours: (results || []).map((r) => ({ ...r, typeNom: TYPES_RETOUR[r.type] || r.type, statutNom: STATUTS[r.statut] || r.statut })) });
}
