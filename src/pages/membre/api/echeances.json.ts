// Échéances des documents avion écrits dans le site (src/content/documents), pour les rappels d'expiration
// envoyés en notification (functions/_rappels.js). Les documents déposés depuis l'appli sont lus dans la base.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { marquerHistorique, titreDoc, type Doc } from '../../../lib/documents';

export const GET: APIRoute = async () => {
  const docs = marquerHistorique((await getCollection('documents')).map((d) => ({ id: d.id, ...d.data } as Doc)))
    .filter((d) => d.categorie === 'Documentation avion' && d.fin && !d.archive && d.avions.length);
  const liste = docs.map((d) => ({ id: d.id, avions: d.avions, type: d.type || '', titre: titreDoc(d), fin: d.fin!.toISOString().slice(0, 10) }));
  return new Response(JSON.stringify(liste), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
