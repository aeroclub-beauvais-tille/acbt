// Durée d'affichage de chaque écran de la TV du club, réglée par les admins (/membre/ecrans-tv/).
// Gardée dans la table reglages (clé ecrans_tv) ; la TV la relit avec ses données, chaque minute : aucun redéploiement.
// 0 seconde = écran retiré de la rotation.

export const ECRANS_TV = [
  { nom: 'Accueil', detail: 'heure, soleil, messages du club, NOTAM', defaut: 40 },
  { nom: 'Flotte', detail: 'avions, potentiels, dernier vol', defaut: 25 },
  { nom: 'Réservations', detail: 'planning du jour, instructeurs', defaut: 20 },
  { nom: 'Météo', detail: 'METAR, TAF, MAA, vent sur les pistes', defaut: 25 },
  { nom: 'Cartes aéro', detail: 'fronts, vent et température, METAR voisins', defaut: 33 },
  { nom: 'Givrage carburateur', detail: 'terrain, 2000, 5000 et 10000 ft', defaut: 20 },
  { nom: 'Radar et satellite', detail: 'pluie observée et prévue, satellite', defaut: 20 },
];
export const DUREE_MIN = 5, DUREE_MAX = 600;

const defauts = () => ({ durees: ECRANS_TV.map((e) => e.defaut), tourNotam: true });

/** Nettoie un réglage reçu : une durée par écran (0, ou de 5 à 600 s), au moins un écran affiché. */
export function propreEcrans(d) {
  const base = defauts();
  const l = Array.isArray(d?.durees) ? d.durees : [];
  const durees = ECRANS_TV.map((e, i) => {
    const v = Math.round(Number(l[i]));
    if (!Number.isFinite(v)) return base.durees[i];
    return v <= 0 ? 0 : Math.min(DUREE_MAX, Math.max(DUREE_MIN, v));
  });
  return { durees, tourNotam: d?.tourNotam !== false };
}

export async function lireEcransTv(db) {
  if (!db) return defauts();
  await db.prepare('CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)').run();
  const r = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'ecrans_tv'").first();
  if (!r) return defauts();
  try { return propreEcrans(JSON.parse(r.valeur)); } catch { return defauts(); }
}

export async function enregistrerEcransTv(db, d) {
  await lireEcransTv(db);
  const v = propreEcrans(d);
  await db.prepare("INSERT INTO reglages (cle, valeur) VALUES ('ecrans_tv', ?1) ON CONFLICT(cle) DO UPDATE SET valeur = ?1").bind(JSON.stringify(v)).run();
  return v;
}
