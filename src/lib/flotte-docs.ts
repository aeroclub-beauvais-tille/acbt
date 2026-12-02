// Rangement des documents du site dans la fiche de chaque avion (onglet Avions de l'espace membre).
// Partagé par la fiche (src/pages/membre/index.astro) et par l'admin « Documents des avions » (src/pages/membre/admin.astro),
// pour que l'admin montre exactement ce que voient les membres.
import { RUBRIQUES_AVION, TYPES_AVION } from '../content.config';
import { estOfficiel, type Doc } from './documents';

// Documents à emporter lors d'un vol (« le minimum exigé »), dans cet ordre.
export const REQUIS: { nom: string; place: string; types?: string[]; rubrique?: string; pesee?: boolean }[] = [
  { place: 'immat', nom: 'Certificat d’immatriculation', types: ["Certificat d'immatriculation"] },
  { place: 'cdn', nom: 'Certificat de navigabilité', types: ['Certificat de navigabilité (CDN)'] },
  { place: 'cen', nom: 'Certificat d’examen de navigabilité', types: ["Certificat d'examen de navigabilité (CEN)"] },
  { place: 'lsa', nom: 'Licence station radio (LSA)', types: ['Licence station radio', 'Autorisation radio'] },
  { place: 'acoustique', nom: 'Certificat de limitation de nuisance', types: ['Certificat acoustique'] },
  { place: 'assurance', nom: 'Attestation d’assurance RC', types: ['Assurance'] },
  { place: 'pesee', nom: 'Fiche de pesée et centrage', pesee: true },
  { place: 'mdv', nom: 'Manuel de vol', rubrique: 'Manuel de vol' },
];
// Type de document de l'appli (functions/_docs.js TYPES_VOL) qui prend chaque place
export const TYPE_DE_PLACE: Record<string, string> = {
  immat: "Certificat d'immatriculation", cdn: 'Certificat de navigabilité (CDN)', cen: "Certificat d'examen de navigabilité (CEN)",
  lsa: 'Licence station radio', acoustique: 'Certificat acoustique', assurance: 'Assurance', pesee: 'Fiche de pesée et centrage', mdv: 'Manuel de vol',
};
export const estPesee = (d: Doc) => d.type === 'Fiche de pesée et centrage' || /pes[ée]e/i.test(d.titre ?? '');
const rangType = (d: Doc) => { const i = TYPES_AVION.indexOf((d.type ?? '') as (typeof TYPES_AVION)[number]); return i < 0 ? 99 : i; };
const rangRub = (d: Doc) => RUBRIQUES_AVION.indexOf((d.rubrique ?? 'Autre') as (typeof RUBRIQUES_AVION)[number]);

/** Documents d'un avion : places des documents de vol, autres documents officiels, manuels du matériel, historique. */
export function rangerAvion(docsAvion: Doc[], im: string) {
  const mine = docsAvion.filter((d) => d.avions.includes(im));
  const vivants = mine.filter((d) => !d.archive);
  const pris = new Set<string>();
  const requis = REQUIS.map((r) => {
    const doc = vivants.find((d) => !pris.has(d.id) && (r.pesee ? estPesee(d) : r.types ? r.types.includes(d.type ?? '') : !estOfficiel(d) && d.rubrique === r.rubrique));
    if (doc) pris.add(doc.id);
    return { nom: r.nom, place: r.place, doc };
  });
  // Autres documents officiels de l'avion (type non listé ci-dessus) : à la suite, avec leur badge
  const autres = vivants.filter((d) => estOfficiel(d) && !pris.has(d.id)).sort((p, q) => rangType(p) - rangType(q));
  return {
    requis, autres,
    techniques: vivants.filter((d) => !estOfficiel(d) && !pris.has(d.id)).sort((p, q) => rangRub(p) - rangRub(q)),
    historique: mine.filter((d) => d.archive).sort((p, q) => rangType(p) - rangType(q)),
  };
}

/** Type de document de l'appli correspondant à un manuel du site (sert à « Remplacer » et à « Ajouter un avion »). */
export const typeManuel = (d: Doc) => (d.rubrique === 'Check-list' ? 'Checklist' : d.rubrique === 'Guide radio rapide' ? 'Guide' : 'Manuel');
