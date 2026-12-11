// Questions du jour de la TV (page admin /membre/questions-du-jour/).
//   GET                                          → liste complète + question d'aujourd'hui
//   POST   { theme, question, date, motDePasse } → ajoute en fin de liste (mot de passe admin)
//   PUT    { id, theme, question, actif, date, motDePasse } → modifie
//   PUT    { ordre: [id, id, …], motDePasse }   → range la liste dans cet ordre
//   PUT    { affichee: true|false, motDePasse } → affiche ou retire la question du jour de la TV
//   DELETE { id, motDePasse }                    → supprime
import { estAdmin, json } from '../../_alertes.js';
import { afficherQdj, listeQuestions, qdjAffichee, questionDuJour, tableQuestions } from '../../_questions.js';

async function lire(request) { try { return await request.json(); } catch { return null; } }
const propre = (d) => ({
  theme: String(d.theme || '').trim().slice(0, 40),
  question: String(d.question || '').trim().replace(/\s+/g, ' ').replace(/^\p{L}/u, (c) => c.toUpperCase()).slice(0, 160),
  date: /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : null,
});
async function verifier(request, env) {
  if (!env.DB) return [null, json({ ok: false, erreur: 'Base non reliée.' }, 503)];
  const d = await lire(request);
  if (!d) return [null, json({ ok: false, erreur: 'Demande illisible.' }, 400)];
  if (!(await estAdmin(env, d.motDePasse))) return [null, json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401)];
  await tableQuestions(env.DB);
  return [d, null];
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, questions: [] }, 503);
  return json({ ok: true, affichee: await qdjAffichee(env.DB), questions: await listeQuestions(env.DB), aujourdhui: await questionDuJour(env.DB, new Date(), { tv: false }) });
}

export async function onRequestPost({ request, env }) {
  const [d, err] = await verifier(request, env);
  if (err) return err;
  const q = propre(d);
  if (!q.question) return json({ ok: false, erreur: 'Écrivez la question.' }, 400);
  const max = await env.DB.prepare('SELECT COALESCE(MAX(ordre), 0) AS m FROM questions_jour').first();
  const r = await env.DB.prepare('INSERT INTO questions_jour (theme, question, ordre, date) VALUES (?1, ?2, ?3, ?4)')
    .bind(q.theme || null, q.question, (max?.m || 0) + 10, q.date).run();
  return json({ ok: true, id: r.meta.last_row_id });
}

export async function onRequestPut({ request, env }) {
  const [d, err] = await verifier(request, env);
  if (err) return err;
  if (typeof d.affichee === 'boolean') { await afficherQdj(env.DB, d.affichee); return json({ ok: true, affichee: d.affichee }); }
  if (Array.isArray(d.ordre)) {
    const ids = d.ordre.map(Number).filter((x) => x > 0);
    if (ids.length) await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE questions_jour SET ordre = ?2 WHERE id = ?1').bind(id, (i + 1) * 10)));
    return json({ ok: true });
  }
  const id = Number(d.id) || 0;
  const avant = await env.DB.prepare('SELECT id FROM questions_jour WHERE id = ?1').bind(id).first();
  if (!avant) return json({ ok: false, erreur: 'Question introuvable (déjà supprimée ?).' }, 404);
  const q = propre(d);
  if (!q.question) return json({ ok: false, erreur: 'Écrivez la question.' }, 400);
  await env.DB.prepare('UPDATE questions_jour SET theme = ?2, question = ?3, actif = ?4, date = ?5 WHERE id = ?1')
    .bind(id, q.theme || null, q.question, d.actif === false ? 0 : 1, q.date).run();
  return json({ ok: true, id });
}

export async function onRequestDelete({ request, env }) {
  const [d, err] = await verifier(request, env);
  if (err) return err;
  await env.DB.prepare('DELETE FROM questions_jour WHERE id = ?1').bind(Number(d.id) || 0).run();
  return json({ ok: true });
}
