// Historique affiché sous la cloche de l'appli (réservé aux membres connectés, comme tout /membre/) :
// les messages du club et les notifications envoyées aux membres (alertes météo, documents avion) des 60 derniers jours.
//   GET → { notifs: [{ ref, sujet, titre, texte, auteur, lien, date }] }, les plus récentes d'abord
//   ref = « m<id> » (message du club) ou « n<id> » (notification) : c'est le ?notif= de l'adresse ouverte par la notification.
import { json, tableNotifs } from '../../_alertes.js';
import { tableMessages } from '../../_messages.js';
import { etatLvp, finAuto } from '../../_lvp.js';
import { tableMaa, MAA_VISIBLES } from '../../_maa.js';
import { session } from '../../_comptes.js';

/**
 * Alertes météo terminées : LVP désactivées, arrêtées par l'admin ou finies à 03h00 (seule la dernière activation peut être en cours),
 * MAA annulé, remplacé, retiré ou dont la validité est passée. Les messages de fin d'alerte comptent comme terminés.
 */
async function terminees(db, lignes) {
  const meteo = lignes.filter((r) => r.cle);
  if (!meteo.length) return new Set();
  const fini = new Set();
  const lvp = meteo.filter((r) => r.cle === 'lvp');
  if (lvp.length) {
    const etat = await etatLvp(db);
    const derniere = Math.max(...lvp.map((r) => r.id));
    for (const r of lvp) if (!etat || !etat.actif || r.id !== derniere) fini.add(r.id);
  }
  const maa = meteo.filter((r) => r.cle.startsWith('maa:'));
  if (maa.length) {
    await tableMaa(db);
    const { results } = await db.prepare(`SELECT numero FROM maa WHERE ${MAA_VISIBLES} AND fin > ?1`).bind(new Date().toISOString()).all();
    const enCours = new Set((results || []).map((r) => String(r.numero)));
    for (const r of maa) if (!enCours.has(r.cle.slice(4))) fini.add(r.id);
  }
  for (const r of meteo) if (r.cle === 'fin') fini.add(r.id);
  return fini;
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, notifs: [] }, 503);
  // Nouveaux NOTAM : montrés aux admins seulement
  const s = await session(request, env).catch(() => null);
  const admin = !!s && (s.qui === 'admin' || s.membre?.role === 'admin');
  await Promise.all([tableNotifs(env.DB), tableMessages(env.DB)]);
  const depuis = new Date(Date.now() - 60 * 86400000).toISOString();
  const [n, m] = await env.DB.batch([
    env.DB.prepare('SELECT id, sujet, titre, texte, lien, date, cle FROM notifications WHERE date >= ?1 ORDER BY id DESC LIMIT 60').bind(depuis),
    env.DB.prepare('SELECT id, titre, texte, auteur, date, important FROM messages_club WHERE date >= ?1 ORDER BY id DESC LIMIT 60').bind(depuis),
  ]);
  // Notifications météo d'avant la colonne cle (avant le 05/12 21h) : cle retrouvée d'après le titre et le texte
  for (const r of n.results || []) {
    if (r.cle || r.sujet !== 'meteo') continue;
    const t = r.titre || '', m = String(r.texte || '').match(/^MAA (\d+)/);
    r.cle = /^(Pré-)?LVP\b/.test(t) ? 'lvp' : /^Fin (des|d'alerte)/.test(t) ? 'fin' : m ? `maa:${m[1]}` : null;
  }
  // Messages LVP / Pré-LVP (en vigueur ou fin) de la veille ou plus anciens : retirés de la liste (demande d'Hugo)
  const jour = (d) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
  const aujourdhui = jour(Date.now());
  const estLvp = (r) => r.cle === 'lvp' || (r.cle === 'fin' && /^Fin des (Pré-)?LVP/.test(r.titre || ''));
  n.results = (n.results || []).filter((r) => !(estLvp(r) && jour(r.date) < aujourdhui) && (admin || r.sujet !== 'notam'));
  // MAA : retirés le lendemain de leur fin de validité à 03h00 (heure de Paris) ; message « MAA annulé » : le lendemain de son envoi à 03h00
  const maa = (n.results || []).filter((r) => r.cle && r.cle.startsWith('maa:'));
  if (maa.length) {
    await tableMaa(env.DB);
    const { results: lus } = await env.DB.prepare('SELECT numero, fin, recu FROM maa WHERE recu >= ?1').bind(new Date(Date.now() - 62 * 86400000).toISOString()).all().catch(() => ({ results: [] }));
    const finDe = (r) => {
      // le MAA de même numéro reçu juste avant la notification (les numéros repartent chaque jour)
      const c = (lus || []).filter((m) => String(m.numero) === r.cle.slice(4) && m.recu <= new Date(Date.parse(r.date) + 3600000).toISOString())
        .sort((a, b) => (a.recu < b.recu ? 1 : -1))[0];
      return c ? c.fin : null;
    };
    const passe = new Set(maa.filter((r) => { const f = finDe(r); return f && finAuto(f) < Date.now(); }).map((r) => r.id));
    n.results = n.results.filter((r) => !passe.has(r.id));
  }
  n.results = (n.results || []).filter((r) => !(r.cle === 'fin' && /^Fin d'alerte météo : MAA/.test(r.titre || '') && finAuto(r.date) < Date.now()));
  const fini = await terminees(env.DB, n.results || []).catch(() => new Set());
  // Signalement technique traité (ou supprimé) : plus de fenêtre à l'ouverture de l'appli, notification retirée du téléphone (demande d'Hugo)
  const sigs = (n.results || []).map((r) => [r.id, r.sujet === 'signalements' && /#s(\d+)$/.exec(r.lien || '')]).filter(([, m]) => m);
  if (sigs.length) {
    try {
      const ids = [...new Set(sigs.map(([, m]) => Number(m[1])))];
      const { results: ouv } = await env.DB.prepare(`SELECT id FROM signalements WHERE statut != 'traite' AND id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
      const ouverts = new Set((ouv || []).map((r) => r.id));
      for (const [id, m] of sigs) if (!ouverts.has(Number(m[1]))) fini.add(id);
    } catch { /* table absente : rien à retirer */ }
  }
  // termine : alerte météo finie (pas de fenêtre à l'ouverture, notification retirée du téléphone) ; fin : message de fin d'alerte
  const notifs = [
    ...(n.results || []).map((r) => ({ ref: `n${r.id}`, sujet: r.sujet, titre: r.titre, texte: r.texte || '', auteur: '', lien: r.lien || '', date: r.date,
      termine: fini.has(r.id), fin: r.cle === 'fin' })),
    ...(m.results || []).map((r) => ({ ref: `m${r.id}`, sujet: 'messages', titre: r.titre, texte: r.texte || '', auteur: r.auteur || '', lien: '', date: r.date, important: !!r.important })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80);
  return json({ ok: true, notifs });
}
