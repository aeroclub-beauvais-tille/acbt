// Documents à télécharger sur le site public (formulaire d'inscription, autorisation parentale, questionnaire de santé, certificat médical),
// déposés et remplacés depuis l'appli (Admin > Documents à télécharger). Un fichier par document : le déposer
// remplace le précédent. Rangés dans la base D1, découpés en morceaux de 1 Mo comme les documents du club.
//   docs_publics          : un document par ligne (clé fixe, nom du fichier, type, taille, date)
//   docs_publics_morceaux : contenu du fichier
export { MORCEAU } from './_docs.js';

// Liste fixe (même liste que src/lib/docs-publics.ts)
export const DOCS_PUBLICS = ['inscription', 'autorisation-parentale', 'questionnaire-sante', 'certificat-medical'];

export async function tableDocsPublics(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS docs_publics (
      cle TEXT PRIMARY KEY, version TEXT NOT NULL, fichier TEXT NOT NULL, mime TEXT, taille INTEGER, morceaux INTEGER NOT NULL, maj TEXT NOT NULL)`),
    db.prepare('CREATE TABLE IF NOT EXISTS docs_publics_morceaux (version TEXT NOT NULL, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (version, n))'),
  ]);
}

export async function listeDocsPublics(db) {
  await tableDocsPublics(db);
  const { results } = await db.prepare('SELECT cle, version, fichier, taille, maj FROM docs_publics').all();
  return (results || []).filter((d) => DOCS_PUBLICS.includes(d.cle));
}
