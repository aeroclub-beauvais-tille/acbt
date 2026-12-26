// Fichier d'un document à télécharger (public) : /api/documents-publics/inscription, …
// Les morceaux rangés dans D1 sont recollés. Toujours la dernière version déposée par l'admin.
import { tableDocsPublics, DOCS_PUBLICS } from '../../_docs_publics.js';

export async function onRequestGet({ params, env }) {
  if (!env.DB) return new Response('Base non reliée.', { status: 503 });
  const cle = String(params.cle || '');
  if (!DOCS_PUBLICS.includes(cle)) return new Response('Document introuvable.', { status: 404 });
  await tableDocsPublics(env.DB);
  const doc = await env.DB.prepare('SELECT version, fichier, mime, morceaux FROM docs_publics WHERE cle = ?1').bind(cle).first();
  if (!doc) return new Response('Ce document n\'est pas encore disponible. Demandez-le au club.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  let i = 0;
  const corps = new ReadableStream({
    async pull(ctl) {
      if (i >= doc.morceaux) { ctl.close(); return; }
      const m = await env.DB.prepare('SELECT data FROM docs_publics_morceaux WHERE version = ?1 AND n = ?2').bind(doc.version, i++).first();
      if (!m) { ctl.close(); return; }
      ctl.enqueue(new Uint8Array(m.data));
    },
  });
  return new Response(corps, {
    headers: {
      'Content-Type': doc.mime || 'application/pdf',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.fichier || 'document.pdf')}`,
      // Adresse fixe, fichier remplacé chaque année : on revérifie souvent
      'Cache-Control': 'public, max-age=300',
    },
  });
}
