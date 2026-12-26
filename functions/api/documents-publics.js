// Documents à télécharger du site public (voir _docs_publics.js).
//   GET (public) → { documents: [{ cle, version, fichier, taille, maj }] } : seuls ceux déposés par l'admin
//   Dépôt et retrait : /membre/api/documents-publics (admin)
import { json } from '../_alertes.js';
import { listeDocsPublics } from '../_docs_publics.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, documents: [] }, 503);
  const documents = await listeDocsPublics(env.DB);
  return new Response(JSON.stringify({ ok: true, documents }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
}
