// Fiches de « Préparation des vols » (Perfs) rangées avec le compte du membre : préparées sur PC, retrouvées sur la tablette
// (Hugo, 10/12/2026). L'appareil garde sa copie (hors ligne) et envoie ses nouvelles fiches dès qu'il a le réseau.
// L'envoi aux archives du club (prepa-vols-acbt) reste fait à part, par l'appli elle-même.
//   GET                → { ok, membre, fiches: [{ id, created, hash, data }] } (les plus récentes d'abord)
//   POST { fiches }    → ajoute celles qui manquent (jamais de doublon), puis répond comme GET
// Connecté avec le mot de passe commun du club : pas de compte, { ok: true, membre: null } et rien n'est rangé.
import { json } from '../../_alertes.js';
import { session } from '../../_comptes.js';

const MAX = 60; // fiches renvoyées à l'appareil
const MAX_OCTETS = 300000; // comme l'archive du club
const ID = /^ACBT-\d{8}-\d{4}-[A-Z0-9]{4}$/;
const CONSERVATION_MOIS = 6; // comme l'archive du club

let pret = false;
async function table(db) {
  if (pret) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS fiches_perfs (
    membre TEXT NOT NULL, id TEXT NOT NULL, cree TEXT NOT NULL, fiche TEXT NOT NULL, recu TEXT NOT NULL,
    PRIMARY KEY (membre, id))`).run();
  pret = true;
}

async function liste(db, membre) {
  const limite = new Date(); limite.setMonth(limite.getMonth() - CONSERVATION_MOIS);
  await db.prepare('DELETE FROM fiches_perfs WHERE membre = ?1 AND cree < ?2').bind(membre, limite.toISOString()).run();
  const r = await db.prepare('SELECT fiche FROM fiches_perfs WHERE membre = ?1 ORDER BY cree DESC LIMIT ?2').bind(membre, MAX).all();
  return (r.results || []).map((x) => { try { return JSON.parse(x.fiche); } catch { return null; } }).filter(Boolean);
}

async function commun(request, env) {
  if (!env.DB) return { r: json({ ok: false, erreur: 'Base non reliée.' }, 503) };
  await table(env.DB);
  const s = await session(request, env);
  if (!s) return { r: json({ ok: false, erreur: 'Session terminée : reconnectez-vous.' }, 401) };
  if (s.qui !== 'membre') return { r: json({ ok: true, membre: null, fiches: [] }) };
  return { s };
}

export async function onRequestGet({ request, env }) {
  const { r, s } = await commun(request, env);
  if (r) return r;
  return json({ ok: true, membre: s.membre.id, fiches: await liste(env.DB, s.membre.id) });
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
  for (const f of (Array.isArray(d.fiches) ? d.fiches : []).slice(0, 30)) {
    if (!f || typeof f !== 'object' || !ID.test(String(f.id)) || !f.data || typeof f.data !== 'object') continue;
    const cree = String(f.created || f.data.created || '');
    if (!/^\d{4}-\d{2}-\d{2}T/.test(cree)) continue;
    const texte = JSON.stringify({ id: f.id, created: cree, hash: String(f.hash || ''), data: f.data });
    if (texte.length > MAX_OCTETS) continue;
    ordres.push(db.prepare('INSERT OR IGNORE INTO fiches_perfs (membre, id, cree, fiche, recu) VALUES (?1, ?2, ?3, ?4, ?5)').bind(membre, f.id, cree, texte, t));
  }
  if (ordres.length) await db.batch(ordres);
  return json({ ok: true, membre, fiches: await liste(db, membre) });
}
