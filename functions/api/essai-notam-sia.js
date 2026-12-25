// TEMPORAIRE : vérifie que le SIA (SOFIA-Briefing) répond bien aux serveurs de Cloudflare. À retirer ensuite.
// Un seul terrain, fixé ici, et la réponse est gardée 10 min : cette adresse ne peut pas servir à surcharger le SIA.
import { lireNotamSia } from '../_notam_sia.js';

export async function onRequestGet({ waitUntil }) {
  const debut = Date.now();
  let etat;
  try {
    const n = await lireNotamSia('LFAQ', globalThis.caches?.default, waitUntil);
    etat = { ok: n.ok, raison: n.raison, total: n.total, lu: n.lu };
  } catch (e) { etat = { ok: false, raison: String(e?.message || e) }; }
  return Response.json({ ...etat, ms: Date.now() - debut }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
