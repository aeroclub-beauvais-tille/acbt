// Historique affiché sous la cloche de l'appli (réservé aux membres connectés, comme tout /membre/) :
// les messages du club et les notifications envoyées aux membres (alertes météo, documents avion) des 60 derniers jours.
//   GET → { notifs: [{ ref, sujet, titre, texte, auteur, lien, date }] }, les plus récentes d'abord
//   ref = « m<id> » (message du club) ou « n<id> » (notification) : c'est le ?notif= de l'adresse ouverte par la notification.
import { json, tableNotifs } from '../../_alertes.js';
import { tableMessages } from '../../_messages.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, notifs: [] }, 503);
  await Promise.all([tableNotifs(env.DB), tableMessages(env.DB)]);
  const depuis = new Date(Date.now() - 60 * 86400000).toISOString();
  const [n, m] = await env.DB.batch([
    env.DB.prepare('SELECT id, sujet, titre, texte, lien, date FROM notifications WHERE date >= ?1 ORDER BY id DESC LIMIT 60').bind(depuis),
    env.DB.prepare('SELECT id, titre, texte, auteur, date FROM messages_club WHERE date >= ?1 ORDER BY id DESC LIMIT 60').bind(depuis),
  ]);
  const notifs = [
    ...(n.results || []).map((r) => ({ ref: `n${r.id}`, sujet: r.sujet, titre: r.titre, texte: r.texte || '', auteur: '', lien: r.lien || '', date: r.date })),
    ...(m.results || []).map((r) => ({ ref: `m${r.id}`, sujet: 'messages', titre: r.titre, texte: r.texte || '', auteur: r.auteur || '', lien: '', date: r.date })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80);
  return json({ ok: true, notifs });
}
