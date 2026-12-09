// Rappels d'expiration des documents avion, envoyés en notification aux membres qui ont choisi « Documents avion ».
// Une fois par jour, à partir de 9h (heure de Paris), au premier passage sur le site (la TV du club en fait toute la journée) :
// un document qui expire dans 15 jours, ou aujourd'hui, déclenche une notification (une seule pour tous les documents du jour).
// Documents du site : /membre/api/echeances.json (fabriqué à la publication) ; documents déposés depuis l'appli : base D1.
import { alerter, pousser, tablesAlertes } from './_alertes.js';
import { tablesCompte, lirePrefs, lireEcheances, gabarit, mailerPlusieurs } from './_compte.js';
import { tableDocs } from './_docs.js';

const HEURE = 9;
const ETAPES = { 15: 'dans 15 jours', 0: "aujourd'hui" };
let faitLe = ''; // jour déjà traité par cette instance (évite d'interroger la base à chaque page)

function paris(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: Number(p.hour) };
}
const ecart = (de, a) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 86400000);
const fr = (iso) => iso.split('-').reverse().join('/');

/** Documents en vigueur avec une date d'expiration : [{ avion, titre, fin }]. */
export async function echeances(env, site) {
  const db = env.DB;
  await tableDocs(db);
  const [d1, masques] = await db.batch([
    db.prepare("SELECT avion, type, titre, fin FROM docs WHERE archive IS NULL AND fin IS NOT NULL AND fin != ''"),
    db.prepare('SELECT doc, avion FROM docs_site'),
  ]);
  const liste = (d1.results || []).map((r) => ({ avion: r.avion, type: r.type, titre: r.titre, fin: String(r.fin).slice(0, 10) }));
  // Un document du site retiré d'un avion, ou dont la place est prise par un document déposé du même type, ne compte plus
  const retire = new Set((masques.results || []).map((r) => `${r.doc}|${r.avion}`));
  const pris = new Set(liste.map((r) => `${r.avion}|${r.type}`));
  let site_ = [];
  try {
    const rep = env.ASSETS ? await env.ASSETS.fetch(new Request(new URL('/membre/api/echeances.json', site))) : null;
    if (rep && rep.ok) site_ = await rep.json();
  } catch { /* liste du site illisible : seuls les documents déposés comptent */ }
  for (const d of site_) {
    for (const avion of d.avions) {
      if (retire.has(`${d.id}|${avion}`) || (d.type && pris.has(`${avion}|${d.type}`))) continue;
      liste.push({ avion, type: d.type, titre: d.avions.length > 1 ? `${avion} - ${d.titre.replace(`${d.avions[0]} - `, '')}` : d.titre, fin: d.fin });
    }
  }
  return liste;
}

/** À appeler à chaque requête (sans attendre) : ne fait le travail qu'une fois par jour. */
export async function rappelDocs(env, site) {
  if (!env.DB) return;
  const { jour, heure } = paris();
  if (heure < HEURE || faitLe === jour) return;
  faitLe = jour;
  await tablesAlertes(env.DB);
  // Un seul envoi par jour, même si plusieurs requêtes arrivent en même temps
  const r = await env.DB.prepare(`INSERT INTO reglages (cle, valeur) VALUES ('rappel_docs', ?1)
    ON CONFLICT(cle) DO UPDATE SET valeur = ?1 WHERE valeur != ?1`).bind(jour).run();
  if (!r.meta.changes) return;
  try { await rappelEcheances(env, site, jour); } catch { /* les rappels des documents avion partent quand même */ }
  const vus = new Set();
  const dus = [];
  for (const d of await echeances(env, site)) {
    const j = ecart(jour, d.fin);
    const cle = `${d.titre}|${d.fin}`;
    if (!(j in ETAPES) || vus.has(cle)) continue;
    vus.add(cle);
    dus.push({ ...d, j });
  }
  if (!dus.length) return;
  dus.sort((a, b) => a.j - b.j || a.titre.localeCompare(b.titre));
  const contenu = dus.length === 1
    ? { titre: `${dus[0].titre} : expire ${ETAPES[dus[0].j]}`, texte: `Valable jusqu'au ${fr(dus[0].fin)}. À renouveler.` }
    : { titre: `${dus.length} documents avion à renouveler`, texte: dus.map((d) => `${d.titre} (expire ${ETAPES[d.j]})`).join(', ') + '.' };
  await alerter(env, site, { ...contenu, lien: '/membre/#avions' }, 'documents');
}

// Échéances personnelles des membres (Compte › Mes échéances : licence, médical, SEP, aide-mémoire) :
// rappel un mois avant (30 jours) et le jour même, dans l'appli (ses téléphones) et/ou par e-mail selon ses choix.
const ETAPES_PERSO = { 30: 'dans un mois', 0: "aujourd'hui" };
async function rappelEcheances(env, site, jour) {
  await tablesCompte(env.DB);
  const { results } = await env.DB.prepare("SELECT id, email, role, prefs, echeances FROM membres WHERE actif = 1 AND echeances IS NOT NULL AND echeances != '[]'").all();
  for (const m of results || []) {
    const dus = lireEcheances(m.echeances).filter((e) => e.fin && ecart(jour, e.fin) in ETAPES_PERSO);
    if (!dus.length) continue;
    const prefs = lirePrefs(m.prefs);
    const contenu = dus.length === 1
      ? { titre: `${dus[0].titre} : échéance ${ETAPES_PERSO[ecart(jour, dus[0].fin)]}`, texte: `Valable jusqu'au ${fr(dus[0].fin)}.` }
      : { titre: `${dus.length} échéances à surveiller`, texte: dus.map((e) => `${e.titre} : ${fr(e.fin)}`).join(', ') + '.' };
    const lien = '/membre/#compte';
    if (prefs.app.echeances) await pousser(env, site, `compte:${m.id}`, { ...contenu, lien, tag: 'acbt-echeances' }).catch(() => {});
    if (m.role === 'admin' && prefs.mail.echeances && m.email) await mailerPlusieurs(env, [m.email], gabarit({ ...contenu, lien: `${String(site).replace(/\/+$/, '')}${lien}` })).catch(() => {});
  }
}
