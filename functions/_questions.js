// Question du jour de la TV du club (écran Accueil, sous Messages du club) : une question par jour, sans réponse,
// pour réviser procédures et réglementation. Liste gérée par les admins (/membre/questions-du-jour/).
// Rotation : questions actives dans l'ordre de la liste, une par jour (heure de Paris), puis la liste recommence.
// Une question fixée à une date ne passe que ce jour-là (hors rotation), avant la question prévue.

// Liste de départ (2026-12-11), chargée à la création de la table seulement
const DEPART = [
  ['Réglementation', 'Minimas du VFR spécial dans la CTR de Beauvais ?'],
  ['Urgence', 'Panne moteur en vol : actions et choix du champ ?'],
  ['Radio', 'Panne radio : que faire ?'],
  ['Réglementation', 'Minimas VMC en classe D (CTR de Beauvais) ?'],
  ['Procédure', 'Interruption volontaire du vol : comment reconnaître le champ ?'],
  ['Transpondeur', 'Codes transpondeur à connaître ?'],
  ['Règles de l’air', 'Priorités et règles d’évitement ?'],
  ['Urgence', 'Panne moteur au décollage : que faire selon la hauteur ?'],
  ['Réglementation', 'Minimas VMC en classe G sous 3 000 ft ?'],
  ['Signaux', 'Signaux lumineux de la tour, avion en vol ?'],
  ['Documents', 'Documents de bord de l’avion ?'],
  ['Météo', 'Givrage carburateur : conditions, signes, action ?'],
  ['Urgence', 'Feu moteur en vol ?'],
  ['Espaces', 'Classes d’espace : que faut-il en VFR ?'],
  ['Règles de l’air', 'Hauteurs minimales de survol ?'],
  ['Signaux', 'Signaux lumineux de la tour, avion au sol ?'],
  ['Pilotage', 'Vent de travers : comment estimer la composante ?'],
  ['Préparation', 'Réserve de carburant minimale en VFR ?'],
  ['Radio', 'Quels messages faut-il collationner ?'],
  ['Pilotage', 'Turbulence de sillage derrière un avion de ligne ?'],
  ['Documents', 'Documents du pilote ?'],
  ['Urgence', 'Fumée en vol ?'],
  ['Réglementation', 'Niveaux de croisière VFR ?'],
  ['Licence', 'Expérience récente pour emmener des passagers ?'],
  ['Pilotage', 'Décrochage : signes et sortie ?'],
  ['Préparation', 'Préparation d’un vol : que vérifier ?'],
  ['Licence', 'Prorogation de la qualification SEP ?'],
  ['Pilotage', 'Sortie de vrille ?'],
  ['Nuit', 'Nuit aéronautique : début et fin ?'],
  ['Sécurité', 'Interception par un avion militaire ?'],
  ['Urgence', 'Panne alternateur ?'],
  ['Sécurité', 'Briefing des passagers ?'],
];

export async function tableQuestions(db) {
  const existe = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'questions_jour'").first();
  if (existe) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS questions_jour (
    id INTEGER PRIMARY KEY AUTOINCREMENT, theme TEXT, question TEXT NOT NULL,
    ordre INTEGER NOT NULL DEFAULT 0, actif INTEGER NOT NULL DEFAULT 1, date TEXT)`).run();
  const n = await db.prepare('SELECT COUNT(*) AS n FROM questions_jour').first();
  if (n && n.n) return;
  await db.batch(DEPART.map(([t, q], i) => db.prepare('INSERT INTO questions_jour (theme, question, ordre) VALUES (?1, ?2, ?3)').bind(t, q, (i + 1) * 10)));
}

/** Interrupteur de l'admin : question du jour affichée ou non sur la TV (réglage qdj_tv, affichée par défaut). */
export async function qdjAffichee(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)').run();
  const r = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'qdj_tv'").first();
  return !r || r.valeur !== '0';
}
export async function afficherQdj(db, oui) {
  await qdjAffichee(db);
  await db.prepare("INSERT INTO reglages (cle, valeur) VALUES ('qdj_tv', ?1) ON CONFLICT(cle) DO UPDATE SET valeur = ?1").bind(oui ? '1' : '0').run();
}

/** Toutes les questions, dans l'ordre de la liste. */
export async function listeQuestions(db) {
  await tableQuestions(db);
  const { results } = await db.prepare('SELECT id, theme, question, ordre, actif, date FROM questions_jour ORDER BY ordre, id').all();
  return results.map((r) => ({ ...r, actif: !!r.actif }));
}

/** Jour à Paris (AAAA-MM-JJ). */
export const jourParis = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** Rang de la question du jour dans une liste de n questions (jours écoulés depuis le 11 décembre 2026, mise en service, heure de Paris). */
export const rangDuJour = (jour, n) => {
  const j = Math.round((Date.parse(jour + 'T12:00:00Z') - Date.parse('2026-12-11T12:00:00Z')) / 86400000);
  return ((j % n) + n) % n;
};

/** Question du jour (null si la liste est vide). tv : null aussi quand l'admin l'a désaffichée. */
export async function questionDuJour(db, d = new Date(), { tv = true } = {}) {
  if (tv && !(await qdjAffichee(db))) return null;
  const jour = jourParis(d);
  const l = (await listeQuestions(db)).filter((q) => q.actif);
  if (!l.length) return null;
  const q = l.find((x) => x.date === jour) ?? l.filter((x) => !x.date)[rangDuJour(jour, l.filter((x) => !x.date).length || 1)] ?? l[0];
  return { id: q.id, theme: q.theme || '', question: q.question, jour };
}
