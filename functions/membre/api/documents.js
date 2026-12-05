// Documents des avions déposés depuis l'appli.
//   GET → { docs: [...], site: [...] } (membres) : documents déposés (une ligne par avion) et documents du site retirés d'un avion
//   POST multipart (admin) : fichier, avions (un ou plusieurs), type, titre?, debut?, fin?, remplace?, remplaceAvions?, motDePasse
//        → enregistre le document sur chaque avion choisi (un seul fichier gardé) ;
//          un document de vol du même type sur le même avion passe en historique ;
//          « remplace » (d1:<lot> ou site:<id>) : l'ancien document passe en historique sur ses avions
//   POST JSON (admin) { action, ref, avions, motDePasse, ... }
//        ref = « d1:<lot> » (document déposé) ou « site:<id> » (document du site)
//        archiver  : retiré des avions donnés (il reste dans l'historique)
//        restaurer : remis en ligne sur les avions donnés (places : { avion: place } pour un document du site)
//        ajouter   : ajouté à d'autres avions (pour un document du site : type, titre, url, debut, fin)
//        supprimer : effacé des avions donnés (document déposé seulement) ; le fichier part quand plus aucun avion ne l'utilise
//   Ancien format { action, id } (une seule ligne) toujours compris.
import { alerter, estAdmin, json } from '../../_alertes.js';
import { tableDocs, nommer, TYPES_VOL, TYPES_MANUEL, TYPES_DATES, MORCEAU, PLACE } from '../../_docs.js';

const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
const IM = /^[A-Z]-[A-Z0-9]{4}$/;
const listeAvions = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(','))
  .map((a) => String(a).trim().toUpperCase()).filter((a) => IM.test(a)))];
const colonneDe = (t) => (TYPES_VOL.includes(t) ? 'vol' : TYPES_MANUEL.includes(t) ? 'manuel' : null);
// Un document de vol (sauf « Autre document de vol ») prend la place de celui du même type
const prendPlace = (colonne, type) => colonne === 'vol' && type !== 'Autre document de vol';

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, docs: [], site: [] }, 503);
  await tableDocs(env.DB);
  const [d, s] = await env.DB.batch([
    env.DB.prepare('SELECT id, avion, type, colonne, titre, debut, fin, fichier, mime, taille, cree, archive, source, lot, site, url FROM docs ORDER BY cree DESC LIMIT 1000'),
    env.DB.prepare('SELECT doc, avion, archive FROM docs_site'),
  ]);
  return json({ ok: true, docs: d.results || [], site: s.results || [] });
}

/** Met dans l'historique, sur un avion, le document en ligne qui occupe cette place (déposé depuis l'appli). */
function libererPlace(db, avion, place, maintenant, sauf = '') {
  const types = Object.keys(PLACE).filter((t) => PLACE[t] === place);
  if (!types.length) return [];
  return [db.prepare(`UPDATE docs SET archive = ?2 WHERE avion = ?1 AND archive IS NULL AND id != ?3 AND type IN (${types.map((_, i) => `?${i + 4}`).join(', ')})`)
    .bind(avion, maintenant, sauf, ...types)];
}

/** Retire un document (déposé ou du site) des avions donnés : il passe dans leur historique. */
async function archiver(db, ref, avions, maintenant) {
  const lots = [];
  if (ref.startsWith('d1:')) {
    const lot = ref.slice(3);
    for (const a of avions) lots.push(db.prepare('UPDATE docs SET archive = ?3 WHERE COALESCE(lot, id) = ?1 AND avion = ?2 AND archive IS NULL').bind(lot, a, maintenant));
  } else if (ref.startsWith('site:')) {
    const id = ref.slice(5);
    for (const a of avions) {
      // Avion ajouté depuis l'appli : sa ligne passe en historique ; avion d'origine : le document du site est masqué
      const ajoute = await db.prepare('SELECT id FROM docs WHERE site = ?1 AND avion = ?2 LIMIT 1').bind(id, a).first();
      if (ajoute) lots.push(db.prepare('UPDATE docs SET archive = ?3 WHERE site = ?1 AND avion = ?2 AND archive IS NULL').bind(id, a, maintenant));
      else lots.push(db.prepare('INSERT OR REPLACE INTO docs_site (doc, avion, archive) VALUES (?1, ?2, ?3)').bind(id, a, maintenant));
    }
  }
  if (lots.length) await db.batch(lots);
}

/** Efface les morceaux d'un fichier quand plus aucune ligne ne s'en sert. */
async function nettoyer(db, sources) {
  for (const s of new Set(sources)) {
    if (!s) continue;
    const reste = await db.prepare('SELECT 1 FROM docs WHERE COALESCE(source, id) = ?1 LIMIT 1').bind(s).first();
    if (!reste) await db.prepare('DELETE FROM docs_morceaux WHERE doc = ?1').bind(s).run();
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  await tableDocs(env.DB);
  const db = env.DB;
  const ct = request.headers.get('content-type') || '';

  if (ct.includes('application/json')) {
    let d = null;
    try { d = await request.json(); } catch { /* illisible */ }
    if (!d || !(await estAdmin(env, d.motDePasse))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
    const maintenant = new Date().toISOString();

    // Ancien format : une seule ligne désignée par son id
    if (d.id && !d.ref) {
      const l = await db.prepare('SELECT avion, lot FROM docs WHERE id = ?1').bind(String(d.id)).first();
      if (!l) return json({ ok: false, erreur: 'Document introuvable.' }, 404);
      d.ref = 'd1:' + (l.lot || String(d.id));
      d.avions = [l.avion];
    }
    const ref = String(d.ref || '');
    const avions = listeAvions(d.avions);
    if (!/^(d1|site):./.test(ref)) return json({ ok: false, erreur: 'Document inconnu.' }, 400);
    if (!avions.length) return json({ ok: false, erreur: 'Choisissez au moins un avion.' }, 400);

    if (d.action === 'archiver') {
      await archiver(db, ref, avions, maintenant);
      return json({ ok: true });
    }

    if (d.action === 'restaurer' || d.action === 'ajouter') {
      const lots = [];
      if (ref.startsWith('d1:')) {
        const lot = ref.slice(3);
        const { results } = await db.prepare('SELECT * FROM docs WHERE COALESCE(lot, id) = ?1 ORDER BY cree DESC').bind(lot).all();
        const modele = (results || [])[0];
        if (!modele) return json({ ok: false, erreur: 'Document introuvable.' }, 404);
        for (const a of avions) {
          const ici = results.find((r) => r.avion === a);
          if (ici && !ici.archive) continue;
          if (prendPlace(modele.colonne, modele.type)) lots.push(...libererPlace(db, a, PLACE[modele.type], maintenant, ici?.id));
          if (ici) {
            lots.push(db.prepare('UPDATE docs SET archive = NULL, cree = ?2 WHERE id = ?1').bind(ici.id, maintenant));
          } else {
            const titre = modele.colonne === 'manuel' ? modele.titre
              : modele.type === 'Autre document de vol' ? `${a} - ${modele.titre.replace(`${modele.avion} - `, '')}` : nommer(a, modele.type, '');
            lots.push(db.prepare(`INSERT INTO docs (id, avion, type, colonne, titre, debut, fin, fichier, mime, taille, morceaux, cree, archive, source, lot, site, url)
              VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, ?13, ?14, ?15, ?16)`).bind(
              crypto.randomUUID(), a, modele.type, modele.colonne, titre, modele.debut, modele.fin,
              titre + ((modele.fichier.match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0]), modele.mime, modele.taille, modele.morceaux, maintenant,
              modele.source || modele.id, lot, modele.site, modele.url));
          }
        }
      } else {
        const id = ref.slice(5);
        const places = d.places && typeof d.places === 'object' ? d.places : {};
        for (const a of avions) {
          const masque = await db.prepare('SELECT 1 FROM docs_site WHERE doc = ?1 AND avion = ?2').bind(id, a).first();
          const ajoute = await db.prepare('SELECT id, archive, type, colonne FROM docs WHERE site = ?1 AND avion = ?2 ORDER BY cree DESC LIMIT 1').bind(id, a).first();
          const place = String(places[a] || '');
          if (masque || (d.action === 'restaurer' && place && !ajoute)) {
            // Avion d'origine : le document du site revient ; un document déposé qui avait pris sa place passe en historique
            if (place) lots.push(...libererPlace(db, a, place, maintenant));
            lots.push(db.prepare('DELETE FROM docs_site WHERE doc = ?1 AND avion = ?2').bind(id, a));
          } else if (ajoute) {
            if (!ajoute.archive) continue;
            if (prendPlace(ajoute.colonne, ajoute.type)) lots.push(...libererPlace(db, a, PLACE[ajoute.type], maintenant, ajoute.id));
            lots.push(db.prepare('UPDATE docs SET archive = NULL, cree = ?2 WHERE id = ?1').bind(ajoute.id, maintenant));
          } else if (d.action === 'ajouter') {
            // Nouvel avion pour un document du site : une ligne qui pointe vers son adresse
            const t = String(d.type || '');
            const colonne = colonneDe(t);
            const lien = String(d.url || '');
            if (!colonne || !lien) return json({ ok: false, erreur: 'Document du site incomplet.' }, 400);
            const titre = colonne === 'manuel' ? `${t} - ${String(d.titre || '').trim() || 'Document'}`
              : t === 'Autre document de vol' ? `${a} - ${String(d.titre || '').trim() || 'Document'}` : nommer(a, t, '');
            if (prendPlace(colonne, t)) lots.push(...libererPlace(db, a, PLACE[t], maintenant));
            lots.push(db.prepare(`INSERT INTO docs (id, avion, type, colonne, titre, debut, fin, fichier, mime, taille, morceaux, cree, archive, source, lot, site, url)
              VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, NULL, 0, ?9, NULL, NULL, ?10, ?11, ?12)`).bind(
              crypto.randomUUID(), a, t, colonne, titre, date(d.debut), date(d.fin), lien.split('/').pop() || titre, maintenant, 'site:' + id, id, lien));
          }
        }
      }
      if (lots.length) await db.batch(lots);
      return json({ ok: true });
    }

    if (d.action === 'supprimer') {
      if (!ref.startsWith('d1:')) return json({ ok: false, erreur: 'Un document du site ne peut pas être effacé d’ici : retirez-le.' }, 400);
      const lot = ref.slice(3);
      const { results } = await db.prepare(`SELECT id, avion, type, colonne, archive, COALESCE(source, id) AS src FROM docs WHERE COALESCE(lot, id) = ?1 AND avion IN (${avions.map((_, i) => `?${i + 2}`).join(', ')})`).bind(lot, ...avions).all();
      const lignes = results || [];
      if (lignes.length) await db.batch(lignes.map((l) => db.prepare('DELETE FROM docs WHERE id = ?1').bind(l.id)));
      // Le document en vigueur est effacé : le plus récent de son historique reprend sa place
      for (const l of lignes.filter((x) => !x.archive && prendPlace(x.colonne, x.type))) {
        await db.prepare('UPDATE docs SET archive = NULL WHERE id = (SELECT id FROM docs WHERE avion = ?1 AND type = ?2 ORDER BY cree DESC LIMIT 1)').bind(l.avion, l.type).run();
      }
      await nettoyer(db, lignes.map((l) => l.src));
      return json({ ok: true });
    }
    return json({ ok: false, erreur: 'Action inconnue.' }, 400);
  }

  let f = null;
  try { f = await request.formData(); } catch { /* pas un formulaire */ }
  if (!f) return json({ ok: false, erreur: 'Envoi illisible.' }, 400);
  if (!(await estAdmin(env, f.get('motDePasse')))) return json({ ok: false, erreur: 'Mot de passe admin incorrect.' }, 401);
  const fichier = f.get('fichier');
  const avions = listeAvions([...f.getAll('avions'), ...f.getAll('avion')]);
  const t = String(f.get('type') || '');
  const titre = String(f.get('titre') || '').trim().slice(0, 120);
  if (!fichier || typeof fichier === 'string' || !fichier.size) return json({ ok: false, erreur: 'Aucun fichier.' }, 400);
  if (fichier.size > 40_000_000) return json({ ok: false, erreur: 'Fichier trop lourd (40 Mo au plus).' }, 413);
  if (!avions.length) return json({ ok: false, erreur: 'Choisissez au moins un avion.' }, 400);
  const colonne = colonneDe(t);
  if (!colonne) return json({ ok: false, erreur: 'Type de document inconnu.' }, 400);
  const avecDates = TYPES_DATES.includes(t);
  if (avecDates && (!date(f.get('debut')) || !date(f.get('fin')))) return json({ ok: false, erreur: 'Indiquez la date de début de validité et la date d’expiration.' }, 400);
  if (avecDates && date(f.get('fin')) < date(f.get('debut'))) return json({ ok: false, erreur: 'La date d’expiration est avant la date de début.' }, 400);
  if ((colonne === 'manuel' || t === 'Autre document de vol') && !titre) return json({ ok: false, erreur: 'Indiquez le nom du document.' }, 400);

  const maintenant = new Date().toISOString();
  // Remplacement : l'ancien document passe dans l'historique de ses avions
  const remplace = String(f.get('remplace') || '');
  if (/^(d1|site):./.test(remplace)) {
    const anciens = listeAvions(String(f.get('remplaceAvions') || ''));
    if (anciens.length) await archiver(db, remplace, anciens, maintenant);
  }

  const ids = avions.map(() => crypto.randomUUID());
  const id = ids[0];
  const ext = (fichier.name.match(/\.[A-Za-z0-9]{1,5}$/) || ['.pdf'])[0].toLowerCase();
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const n = Math.max(1, Math.ceil(octets.length / MORCEAU));
  // Un seul morceau par requête : une requête D1 reste sous sa taille limite. Le fichier n'est gardé qu'une fois.
  for (let i = 0; i < n; i++) await db.prepare('INSERT INTO docs_morceaux (doc, n, data) VALUES (?1, ?2, ?3)').bind(id, i, octets.buffer.slice(i * MORCEAU, (i + 1) * MORCEAU)).run();
  const lots = [];
  const noms = [];
  avions.forEach((avion, i) => {
    const nom = nommer(avion, t, titre);
    noms.push(nom);
    if (prendPlace(colonne, t)) lots.push(db.prepare('UPDATE docs SET archive = ?3 WHERE avion = ?1 AND type = ?2 AND archive IS NULL').bind(avion, t, maintenant));
    lots.push(db.prepare(`INSERT INTO docs (id, avion, type, colonne, titre, debut, fin, fichier, mime, taille, morceaux, cree, archive, source, lot, site, url)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, ?13, ?14, NULL, NULL)`).bind(
      ids[i], avion, t, colonne, nom, avecDates ? date(f.get('debut')) : null, avecDates ? date(f.get('fin')) : null, nom + ext,
      fichier.type || 'application/octet-stream', octets.length, n, maintenant, i ? id : null, id));
  });
  await db.batch(lots);
  // « Prévenir les membres » : notification aux téléphones qui ont choisi « Documents avion »
  if (f.get('prevenir') === '1') {
    const texte = noms.length > 1 ? `${noms.join(', ')}.` : `${noms[0]}${avecDates ? `, valable jusqu'au ${date(f.get('fin')).split('-').reverse().join('/')}` : ''}.`;
    context.waitUntil(alerter(env, new URL(request.url).origin, {
      titre: remplace || prendPlace(colonne, t) ? 'Document avion mis à jour' : 'Nouveau document avion', texte, lien: '/membre/#avions',
    }, 'documents').catch(() => {}));
  }
  return json({ ok: true, id, titre: noms[0], avions });
}
