// Notes ATIS (fiches enregistrées toutes seules, gardées 30 jours, 100 au plus) (bloc-notes des Checklists) rangées avec le compte du membre : les mêmes sur tous ses appareils (Hugo, 10/12/2026).
// L'appareil garde sa copie pour le hors ligne et renvoie ce qu'il a dès qu'il retrouve le réseau.
//   GET                          → { ok, membre, notes: [fiche…], supprimes: [id…] } (notes : les plus récentes d'abord, 100 au plus)
//   POST { notes, supprimes }    → ajoute ou met à jour ses notes, retire celles supprimées, puis répond comme GET
// Une note supprimée reste marquée (supprime = 1) : un appareil resté hors ligne ne peut pas la faire revenir.
// Connecté avec le mot de passe commun du club : pas de compte, { ok: true, membre: null } et rien n'est rangé.
import { json } from '../../_alertes.js';
import { session } from '../../_comptes.js';

const MAX = 100;
const GARDE = 30 * 86400e3; // fiches gardées 30 jours (Hugo, 30/12/2026), puis supprimées partout
let pret = false;
async function table(db) {
  if (pret) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS notes_atis (
    membre TEXT NOT NULL, id INTEGER NOT NULL, fiche TEXT, supprime INTEGER NOT NULL DEFAULT 0, maj TEXT NOT NULL,
    PRIMARY KEY (membre, id))`).run();
  pret = true;
}

async function liste(db, membre) {
  const r = await db.prepare('SELECT fiche FROM notes_atis WHERE membre = ?1 AND supprime = 0 ORDER BY id DESC LIMIT ?2').bind(membre, MAX).all();
  return (r.results || []).map((x) => { try { return JSON.parse(x.fiche); } catch { return null; } }).filter(Boolean);
}
// Notes supprimées (sur n'importe quel appareil) : chaque appareil les retire de sa copie
async function supprimees(db, membre) {
  const r = await db.prepare('SELECT id FROM notes_atis WHERE membre = ?1 AND supprime = 1 ORDER BY maj DESC LIMIT 200').bind(membre).all();
  return (r.results || []).map((x) => x.id);
}

async function commun(request, env) {
  if (!env.DB) return { r: json({ ok: false, erreur: 'Base non reliée.' }, 503) };
  await table(env.DB);
  const s = await session(request, env);
  if (!s) return { r: json({ ok: false, erreur: 'Session terminée : reconnectez-vous.' }, 401) };
  if (s.qui !== 'membre') return { r: json({ ok: true, membre: null, notes: [] }) };
  return { s };
}

export async function onRequestGet({ request, env }) {
  const { r, s } = await commun(request, env);
  if (r) return r;
  return json({ ok: true, membre: s.membre.id, notes: await liste(env.DB, s.membre.id), supprimes: await supprimees(env.DB, s.membre.id) });
}

export async function onRequestPost({ request, env }) {
  let d = null;
  try { d = await request.json(); } catch { /* illisible */ }
  if (!d) return json({ ok: false, erreur: 'Demande illisible.' }, 400);
  const { r, s } = await commun(request, env);
  if (r) return r;
  const db = env.DB;
  const membre = s.membre.id;
  const t = new Date().toISOString();
  const ordres = [];
  const ids = (v) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 200);
  for (const id of ids(d.supprimes)) {
    ordres.push(db.prepare(`INSERT INTO notes_atis (membre, id, fiche, supprime, maj) VALUES (?1, ?2, NULL, 1, ?3)
      ON CONFLICT (membre, id) DO UPDATE SET fiche = NULL, supprime = 1, maj = ?3`).bind(membre, id, t));
  }
  for (const f of (Array.isArray(d.notes) ? d.notes : []).slice(0, MAX)) {
    if (!f || typeof f !== 'object') continue;
    const id = Number(f.id);
    if (!Number.isSafeInteger(id) || id <= 0 || id < Date.now() - GARDE) continue;
    const texte = JSON.stringify(f);
    if (texte.length > 6000) continue;
    // Une note déjà supprimée (sur un autre appareil) ne revient pas
    ordres.push(db.prepare(`INSERT INTO notes_atis (membre, id, fiche, supprime, maj) VALUES (?1, ?2, ?3, 0, ?4)
      ON CONFLICT (membre, id) DO UPDATE SET fiche = ?3, maj = ?4 WHERE supprime = 0`).bind(membre, id, texte, t));
  }
  // Fiches de plus de 30 jours : marquées supprimées (elles disparaissent aussi des appareils)
  ordres.push(db.prepare('UPDATE notes_atis SET fiche = NULL, supprime = 1, maj = ?2 WHERE membre = ?1 AND supprime = 0 AND id < ?3').bind(membre, t, Date.now() - GARDE));
  await db.batch(ordres);
  // Au-delà de 30 notes, les plus anciennes sont retirées (comme sur l'appareil)
  await db.prepare(`DELETE FROM notes_atis WHERE membre = ?1 AND supprime = 0 AND id NOT IN
    (SELECT id FROM notes_atis WHERE membre = ?1 AND supprime = 0 ORDER BY id DESC LIMIT ?2)`).bind(membre, MAX).run();
  return json({ ok: true, membre, notes: await liste(db, membre), supprimes: await supprimees(db, membre) });
}
