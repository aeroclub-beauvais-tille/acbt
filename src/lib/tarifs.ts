// Tarifs affichés sur le site : ceux de tarifs.json (back-office) et des fiches avions,
// complétés par les changements programmés par l'admin dans l'appli (onglet Admin > Tarifs) :
// heures de vol, formules baptême, adhésions, FFA, Infopilote, membre temporaire, divers, aides Objectif Pilote.
// Ces changements vivent sur Cloudflare (base D1, /api/tarifs) ; tarifs-planifies.json en est la copie
// faite juste avant chaque publication (scripts/tarifs-planifies.mjs). Le site se republie chaque nuit,
// et dans le quart d'heure qui suit une modification de l'admin : un nouveau prix s'affiche donc le jour prévu.
import base from '../data/tarifs.json';
import planifies from '../data/tarifs-planifies.json';

export type Changement = { id: string; cible: string; prix: number; prix2?: number | null; a_partir_du: string; note?: string | null };
/** Libellés renommés : un changement rangé sous l'ancienne clé s'applique à la nouvelle (même liste dans l'admin). */
export const ANCIENNES_CLES: Record<string, string> = {
  'formule:Pack initiation|4 × 30 min': 'formule:Pack initiation|2 h de vol', // 26/12/2026 : « en général 3 vols pour 2 h » (Fx)
};
const changements = ((planifies.changements || []) as Changement[]).map((c) => ({ ...c, cible: ANCIENNES_CLES[c.cible] ?? c.cible }));
// Date du jour à Beauvais (AAAA-MM-JJ) au moment de la publication
const aujourdhui = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

/** Clé d'une ligne de prix d'une formule (vol découverte, initiation…) : « formule:<titre>|<libellé> ». */
export const cleFormule = (titre: string, libelle: string) => `formule:${titre}|${libelle}`;

/** Dernier changement entré en vigueur pour cette clé (ou rien). */
function enVigueur(cible: string) {
  return changements.filter((c) => c.cible === cible && c.a_partir_du <= aujourdhui).sort((a, b) => a.a_partir_du.localeCompare(b.a_partir_du)).pop();
}

/** Prix d'un libellé « 49 € » (divers) ; rien si ce n'est pas un simple prix en euros. */
export const prixTexte = (t: string) => { const m = /^\s*(\d+(?:[.,]\d+)?)\s*€\s*$/.exec(t); return m ? Number(m[1].replace(',', '.')) : null; };
const euros = (x: number) => `${x.toLocaleString('fr-FR')} €`;

export type Champ = { cible: string; groupe: string; nom: string; prix: number };
/** Tous les autres prix de tarifs.json modifiables dans l'appli (Admin > Tarifs) : adhésions, FFA, Infopilote,
 *  membre temporaire, divers, aides Objectif Pilote. Clé : « tarif:<rubrique>:<nom> ». */
export function champsSimples(b: typeof base = base): Champ[] {
  const ad = b.adhesion;
  return [
    ...ad.colonnes.map((c) => ({ cible: `tarif:adhesion:${c.titre}`, groupe: 'Adhésion', nom: `Cotisation ACBT · ${c.titre}`, prix: c.cotisation_acbt })),
    { cible: 'tarif:adhesion:ffa', groupe: 'Adhésion', nom: 'Licence et assurance FFA', prix: ad.cotisation_ffa },
    { cible: 'tarif:adhesion:infopilote', groupe: 'Adhésion', nom: 'Infopilote (facultatif)', prix: ad.infopilote },
    { cible: 'tarif:temporaire', groupe: 'Adhésion', nom: `${b.temporaire.titre} (${b.temporaire.duree})`, prix: b.temporaire.prix },
    ...b.divers.flatMap((d) => { const p = prixTexte(d.prix); return p == null ? [] : [{ cible: `tarif:divers:${d.libelle}`, groupe: 'Divers', nom: d.libelle, prix: p }]; }),
    ...b.objectif_pilote.lignes.map((l) => ({ cible: `tarif:objectif:${l.etape}`, groupe: 'Aides Objectif Pilote FFA', nom: l.etape, prix: l.montant })),
  ];
}
const prixDe = (cible: string, defaut: number) => enVigueur(cible)?.prix ?? defaut;

/** tarifs.json avec tous les prix à jour (formules, adhésions, divers, aides). */
export const tarifs = {
  ...base,
  adhesion: {
    ...base.adhesion,
    colonnes: base.adhesion.colonnes.map((c) => ({ ...c, cotisation_acbt: prixDe(`tarif:adhesion:${c.titre}`, c.cotisation_acbt) })),
    cotisation_ffa: prixDe('tarif:adhesion:ffa', base.adhesion.cotisation_ffa),
    infopilote: prixDe('tarif:adhesion:infopilote', base.adhesion.infopilote),
  },
  temporaire: { ...base.temporaire, prix: prixDe('tarif:temporaire', base.temporaire.prix) },
  divers: base.divers.map((d) => { const v = prixTexte(d.prix) == null ? undefined : enVigueur(`tarif:divers:${d.libelle}`); return v ? { ...d, prix: euros(v.prix) } : d; }),
  objectif_pilote: {
    ...base.objectif_pilote,
    lignes: base.objectif_pilote.lignes.map((l) => ({ ...l, montant: prixDe(`tarif:objectif:${l.etape}`, l.montant) })),
  },
  formules: base.formules.map((f) => ({
    ...f,
    prix: f.prix.map((p) => ({ ...p, prix: prixDe(cleFormule(f.titre, p.libelle), p.prix) })),
  })),
};

type Tarif = { a_partir_du: Date; prix_heure: number; prix_instruction?: number; note?: string };
/** Tarifs d'un avion : ceux de sa fiche + ceux programmés dans l'appli (même forme, datés). */
export function tarifsAvion(im: string | undefined, fiche: Tarif[]): Tarif[] {
  if (!im) return fiche;
  const ajout = changements.filter((c) => c.cible === `avion:${im}`).map((c) => ({
    a_partir_du: new Date(`${c.a_partir_du}T00:00:00+01:00`),
    prix_heure: c.prix,
    prix_instruction: c.prix2 ?? undefined,
    note: c.note ?? undefined,
  }));
  return [...fiche, ...ajout];
}
