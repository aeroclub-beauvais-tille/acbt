// Nouveaux NOTAM LFOB : prévient les admins qui l'ont choisi (Compte › Notifications › Nouveaux NOTAM LFOB, Hugo 30/12/2026),
// dans l'appli (notification + liste sous la cloche) et/ou par e-mail.
// Lancé depuis _middleware au plus toutes les 10 min (la TV du club passe sur le site toute la journée) : même liste que la TV
// et l'appli (lireNotam, en cache 10 min), comparée aux NOTAM déjà vus, gardés 45 jours dans reglages.notam_veille.
// Premier passage : la liste du moment est notée sans rien envoyer.
import { alerter, tablesAlertes } from './_alertes.js';
import { lireNotam } from './dashboard/api/donnees.js';

const LIEU = 'LFOB';
const PAS = 10 * 60e3;
const GARDE = 45 * 86400e3;
const MAX_SEULS = 3; // au-delà, une seule notification qui les regroupe
let prochain = 0; // prochaine vérification pour cette instance (évite d'interroger la base à chaque page)

/** Clé d'un NOTAM, identique quelle que soit la source (SIA ou FAA) : « A8019/26 », « SNOWTAM <date> ». */
export function cleNotam(n) {
  if (n.snow) return `SNOWTAM ${n.debut || n.numero}`;
  const m = String(n.numero || '').match(/([A-Z])0*(\d+)\/(\d\d)/);
  return m ? `${m[1]}${m[2]}/${m[3]}` : String(n.numero || '');
}

const lt = (iso) => {
  if (!/^\d{4}-/.test(iso || '')) return iso === 'PERM' ? 'permanent' : iso || '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date(iso)).replace(' ', ' | ') + ' LT';
};
const validite = (n) => (n.fin === 'PERM' ? `Depuis le ${lt(n.debut)}, permanent` : n.fin ? `Du ${lt(n.debut)} au ${lt(n.fin)}` : n.debut ? `Depuis le ${lt(n.debut)}` : '');
const genre = (n) => (n.snow ? 'SNOWTAM' : n.sup ? 'SUP AIP' : n.obstacle ? 'Obstacle' : /NOTAMC\b/.test(n.brut || '') ? 'Annulation' : /NOTAMR\b/.test(n.brut || '') ? 'Remplacement' : '');
const texte = (n) => String(n.texteFr || n.texte || '').replace(/\s+/g, ' ').trim();

export async function veilleNotam(env, site, cache, waitUntil) {
  if (!env.DB || Date.now() < prochain) return;
  prochain = Date.now() + PAS;
  const db = env.DB;
  const liste = await lireNotam(env, cache, waitUntil, false, LIEU);
  if (!liste?.ok || liste.secours) return; // source en panne : on attend une vraie liste
  const tous = [...(liste.notam || []), ...(liste.sup || []), ...(liste.obstacles || [])]
    .map((n) => ({ ...n, sup: (liste.sup || []).includes(n), obstacle: (liste.obstacles || []).includes(n) }));

  await tablesAlertes(db);
  const ligne = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'notam_veille'").first();
  let vus = {};
  try { vus = ligne ? JSON.parse(ligne.valeur).vus || {} : {}; } catch { vus = {}; }
  const premier = !ligne;
  const maintenant = Date.now();
  const nouveaux = tous.filter((n) => !vus[cleNotam(n)]);
  // Liste vide alors qu'on en connaissait : réponse douteuse, on ne touche à rien
  if (!tous.length && Object.keys(vus).length) return;
  for (const n of tous) vus[cleNotam(n)] = maintenant;
  for (const [k, t] of Object.entries(vus)) if (maintenant - t > GARDE) delete vus[k];
  const valeur = JSON.stringify({ lu: new Date(maintenant).toISOString(), vus });
  // Une seule instance envoie : la mise à jour n'est faite que si personne ne l'a faite entre-temps
  const r = premier
    ? await db.prepare("INSERT OR IGNORE INTO reglages (cle, valeur) VALUES ('notam_veille', ?1)").bind(valeur).run()
    : await db.prepare("UPDATE reglages SET valeur = ?1 WHERE cle = 'notam_veille' AND valeur = ?2").bind(valeur, ligne.valeur).run();
  if (premier || !r.meta?.changes || !nouveaux.length) return;

  const lien = '/membre/#notam';
  if (nouveaux.length <= MAX_SEULS) {
    for (const n of nouveaux) {
      const g = genre(n);
      await alerter(env, site, {
        titre: `Nouveau NOTAM ${LIEU} · ${n.snow ? 'SNOWTAM' : n.numero}${g && !n.snow ? ` (${g})` : ''}`,
        texte: [texte(n).slice(0, 600), validite(n)].filter(Boolean).join('\n'),
        lien, cle: `notam:${cleNotam(n)}`, tag: `acbt-notam-${cleNotam(n).replace(/\W/g, '')}`,
      }, 'notam').catch(() => {});
    }
  } else {
    await alerter(env, site, {
      titre: `${nouveaux.length} nouveaux NOTAM ${LIEU}`,
      texte: nouveaux.slice(0, 8).map((n) => `${n.snow ? 'SNOWTAM' : n.numero} : ${texte(n).slice(0, 90)}`).join('\n') + (nouveaux.length > 8 ? '\n…' : ''),
      lien, cle: 'notam:groupe', tag: 'acbt-notam',
    }, 'notam').catch(() => {});
  }
}
