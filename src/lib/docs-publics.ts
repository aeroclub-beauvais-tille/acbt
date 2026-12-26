// Documents à télécharger sur le site public, déposés et remplacés par l'admin dans l'appli
// (Admin > Documents à télécharger). Même liste que functions/_docs_publics.js.
// Le site n'affiche le lien d'un document qu'une fois son fichier déposé (lu dans /api/documents-publics).
export const DOCS_PUBLICS = [
  { cle: 'inscription', titre: "Formulaire d'inscription au club", descr: 'À remplir pour adhérer au club.' },
  { cle: 'autorisation-parentale', titre: 'Autorisation parentale de vol', descr: 'Pour les pilotes mineurs, signée par un parent.' },
  { cle: 'certificat-medical', titre: 'Certificat médical', descr: 'Le modèle à faire remplir par le médecin.' },
];
