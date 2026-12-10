// Onglet « Compte » de l'appli membres : ce que le membre connecté règle lui-même.
//   GET  → { compte, appareils, derniere, prefs, echeances, retours, cles, mailPret } (compte = null avec le mot de passe commun du club)
//   POST { action, ... } :
//     infos      { email, telephone }          (nom, prénom et identifiant : seulement par l'admin)
//     mdp        { ancien, nouveau }           → les autres appareils sont déconnectés
//     deconnecter                              → déconnecte tous les AUTRES appareils du membre
//     prefs      { prefs }                     → { mail: { meteo, messages, documents, echeances }, app: { echeances } }
//     echeances  { echeances }                 → [{ id, titre, fin }]
//     retour     { type: bug|idee, texte, page, appareil, nom? } → envoyé par mail (Hugo, copie acbt60@gmail.com)
//     cleDebut                                 → défi pour enregistrer Face ID / empreinte
//     cleFin     { id, cle, alg, clientData, appareil }
//     cleRetirer { id }
import { json } from '../../_alertes.js';
import { egal } from '../../_session.js';
import { session, hacher, nouveauHash, mdpAcceptable, MDP_REGLE, normEmail, emailValide, maintenant } from '../../_comptes.js';
import { tablesCompte, lirePrefs, lireEcheances, dateValide, ECHEANCES0, SUJETS_MAIL, TYPES_RETOUR, STATUTS, mailRetour, gabarit } from '../../_compte.js';
import { mailPret, envoyerMail } from '../../_comptes.js';
import { nouveauDefi, enregistrerCle, rpId } from '../../_cles.js';

const propre = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

async function etat(env, s) {
  const db = env.DB;
  if (s.qui !== 'membre') return { ok: true, compte: null, qui: s.qui, mailPret: mailPret(env) };
  const id = s.membre.id;
  const [m, sess, ret, cles] = await db.batch([
    db.prepare('SELECT id, identifiant, email, prenom, nom, role, telephone, prefs, echeances FROM membres WHERE id = ?1').bind(id),
    db.prepare('SELECT jeton, cree, vu, appareil FROM sessions WHERE membre = ?1 ORDER BY cree DESC').bind(id),
    db.prepare('SELECT id, type, texte, statut, reponse, cree, maj FROM retours WHERE membre = ?1 ORDER BY id DESC LIMIT 20').bind(id),
    db.prepare('SELECT id, appareil, cree, vu FROM cles_acces WHERE membre = ?1 ORDER BY cree').bind(id),
  ]);
  const fiche = (m.results || [])[0];
  if (!fiche) return { ok: false, erreur: 'Compte introuvable.' };
  const sessions = sess.results || [];
  // « Dernière connexion » : la connexion précédente (autre que celle-ci), sinon celle-ci
  const autre = sessions.find((x) => x.jeton !== s.jeton) || null;
  const ici = sessions.find((x) => x.jeton === s.jeton) || null;
  return {
    ok: true,
    compte: { identifiant: fiche.identifiant, email: fiche.email, prenom: fiche.prenom, nom: fiche.nom, role: fiche.role, telephone: fiche.telephone || '' },
    appareils: sessions.length,
    derniere: autre ? { date: autre.cree, appareil: autre.appareil || '' } : ici ? { date: ici.cree, appareil: ici.appareil || '', ici: true } : null,
    prefs: lirePrefs(fiche.prefs),
    echeances: lireEcheances(fiche.echeances),
    retours: (ret.results || []).map((r) => ({ ...r, statutNom: STATUTS[r.statut] || r.statut })),
    cles: cles.results || [],
    rpId: null,
    mailPret: mailPret(env),
  };
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  await tablesCompte(env.DB);
  const s = await session(request, env);
  if (!s) return json({ ok: false, erreur: 'Session terminée : reconnectez-vous.' }, 401);
  return json(await etat(env, s));
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DB) return json({ ok: false, erreur: 'Base non reliée.' }, 503);
  let d = null;
  try { d = await request.json(); } catch { /* illisible */ }
  if (!d) return json({ ok: false, erreur: 'Demande illisible.' }, 400);
  const db = env.DB;
  await tablesCompte(db);
  const s = await session(request, env);
  if (!s) return json({ ok: false, erreur: 'Session terminée : reconnectez-vous.' }, 401);

  // « Une idée, un problème ? » : ouvert à tous, même connecté avec le mot de passe du club
  if (d.action === 'retour') {
    const type = TYPES_RETOUR[d.type] ? d.type : '';
    const texte = String(d.texte || '').trim().slice(0, 4000);
    if (!type) return json({ ok: false, erreur: 'Choisissez : bug ou suggestion.' }, 400);
    if (texte.length < 3) return json({ ok: false, erreur: 'Écrivez quelques mots.' }, 400);
    const m = s.qui === 'membre' ? s.membre : null;
    const nom = m ? `${m.prenom || ''} ${m.nom || ''}`.trim() : propre(d.nom, 60);
    const t = maintenant();
    const r = await db.prepare(`INSERT INTO retours (membre, nom, email, type, texte, page, appareil, statut, cree, maj)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'recu', ?8, ?8)`)
      .bind(m ? m.id : null, nom, m ? m.email : null, type, texte, propre(d.page, 200), propre(d.appareil, 300), t).run();
    const retour = { id: r.meta.last_row_id, type, texte, nom, email: m ? m.email : '', page: propre(d.page, 200), appareil: propre(d.appareil, 300) };
    // Captures d'écran : 3 au plus, déjà réduites en JPEG par l'appli ; envoyées en pièces jointes du mail (pas gardées)
    const captures = (Array.isArray(d.captures) ? d.captures : []).slice(0, 3)
      .filter((c) => c && /^[A-Za-z0-9+/=]+$/.test(String(c.data || '')) && String(c.data).length < 2_000_000)
      .map((c, i) => ({ nom: `capture-${retour.id}-${i + 1}.jpg`, data: String(c.data) }));
    const envoi = await mailRetour(env, retour, captures);
    return json({ ok: true, id: retour.id, mail: envoi.ok });
  }

  if (s.qui !== 'membre') return json({ ok: false, erreur: 'Réservé aux comptes personnels.' }, 403);
  const id = s.membre.id;

  switch (d.action) {
    // Admins : e-mail de test envoyé à leur propre adresse (Compte › Notifications, Hugo 10/12)
    case 'mailTest': {
      if (s.membre.role !== 'admin') return json({ ok: false, erreur: 'Réservé aux administrateurs.' }, 403);
      if (!mailPret(env)) return json({ ok: false, erreur: 'Le service d\'e-mail n\'est pas en service.' }, 503);
      if (!s.membre.email) return json({ ok: false, erreur: 'Aucune adresse e-mail sur votre compte (Mes infos).' }, 400);
      const g = gabarit({ titre: 'E-mail de test', texte: 'Si vous lisez ce message, les e-mails de l\'espace membres arrivent bien sur cette adresse.', lien: new URL('/membre/#compte/notifications', request.url).href });
      const r = await envoyerMail(env, { a: s.membre.email, sujet: g.sujet, texte: g.texte, html: g.html });
      return r.ok ? json({ ok: true, a: s.membre.email }) : json({ ok: false, erreur: 'Envoi refusé : ' + (r.raison || 'erreur inconnue') }, 502);
    }
    case 'infos': {
      const email = normEmail(d.email);
      const telephone = propre(d.telephone, 30);
      if (!emailValide(email)) return json({ ok: false, erreur: 'Adresse e-mail invalide.' }, 400);
      if (telephone && !/^[+0-9 ().-]{6,30}$/.test(telephone)) return json({ ok: false, erreur: 'Numéro de téléphone invalide.' }, 400);
      if (await db.prepare('SELECT 1 FROM membres WHERE email = ?1 AND id != ?2').bind(email, id).first()) return json({ ok: false, erreur: 'Cette adresse est déjà utilisée par un autre compte.' }, 409);
      await db.prepare('UPDATE membres SET email = ?1, telephone = ?2, maj = ?3 WHERE id = ?4').bind(email, telephone, maintenant(), id).run();
      break;
    }
    case 'mdp': {
      const m = await db.prepare('SELECT hash, sel FROM membres WHERE id = ?1').bind(id).first();
      if (!m || !m.hash || !egal(await hacher(String(d.ancien || ''), m.sel), m.hash)) {
        await new Promise((ok) => setTimeout(ok, 800));
        return json({ ok: false, erreur: 'Mot de passe actuel incorrect.' }, 401);
      }
      if (!mdpAcceptable(d.nouveau)) return json({ ok: false, erreur: MDP_REGLE }, 400);
      const { sel, hash } = await nouveauHash(String(d.nouveau));
      await db.batch([
        db.prepare('UPDATE membres SET hash = ?1, sel = ?2, maj = ?3 WHERE id = ?4').bind(hash, sel, maintenant(), id),
        db.prepare('DELETE FROM sessions WHERE membre = ?1 AND jeton != ?2').bind(id, s.jeton),
      ]);
      break;
    }
    case 'deconnecter':
      await db.prepare('DELETE FROM sessions WHERE membre = ?1 AND jeton != ?2').bind(id, s.jeton).run();
      break;
    case 'prefs': {
      const p = d.prefs || {};
      const prefs = { mail: Object.fromEntries(SUJETS_MAIL.map((k) => [k, !!p.mail?.[k]])), app: { echeances: !!p.app?.echeances } };
      await db.prepare('UPDATE membres SET prefs = ?1 WHERE id = ?2').bind(JSON.stringify(prefs), id).run();
      break;
    }
    case 'echeances': {
      const liste = Array.isArray(d.echeances) ? d.echeances.slice(0, 30) : [];
      const propres = [];
      for (const e of liste) {
        const fixe = ECHEANCES0.some((f) => f.id === e.id);
        const titre = propre(e.titre, 60);
        const fin = String(e.fin || '');
        if (!dateValide(fin)) return json({ ok: false, erreur: 'Date invalide.' }, 400);
        if (!fixe && !titre) continue;
        propres.push({ id: fixe ? e.id : (/^[a-z0-9]{4,16}$/.test(e.id) ? e.id : crypto.randomUUID().slice(0, 8)), titre: titre || ECHEANCES0.find((f) => f.id === e.id)?.titre, fin });
      }
      await db.prepare('UPDATE membres SET echeances = ?1 WHERE id = ?2').bind(JSON.stringify(propres), id).run();
      break;
    }
    case 'cleDebut': {
      const m = await db.prepare('SELECT identifiant, prenom, nom FROM membres WHERE id = ?1').bind(id).first();
      const { results } = await db.prepare('SELECT id FROM cles_acces WHERE membre = ?1').bind(id).all();
      return json({
        ok: true, defi: await nouveauDefi(db, id), rpId: rpId(request),
        user: { id, name: m?.identifiant || id, displayName: `${m?.prenom || ''} ${m?.nom || ''}`.trim() || m?.identifiant || 'Membre' },
        exclure: (results || []).map((r) => r.id),
      });
    }
    case 'cleFin': {
      const erreur = await enregistrerCle(db, request, id, d);
      if (erreur) return json({ ok: false, erreur }, 400);
      break;
    }
    case 'cleRetirer':
      await db.prepare('DELETE FROM cles_acces WHERE id = ?1 AND membre = ?2').bind(String(d.id || ''), id).run();
      break;
    default:
      return json({ ok: false, erreur: 'Action inconnue.' }, 400);
  }
  return json(await etat(env, s));
}
