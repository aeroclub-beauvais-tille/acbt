// Archives des fiches Perfs, vues depuis l'espace membre : réservées aux comptes Administrateur.
// Aucun mot de passe à saisir : la page envoie la clé admin du compte (cle.…, gardée sur l'appareil à la connexion).
// Les fiches sont rangées sur l'hébergement d'origine de Perfs (prepa-vols-acbt.pages.dev) : ce relais vérifie la clé
// ici, puis interroge cette archive avec le mot de passe admin du club (secret, jamais envoyé au téléphone).
// Si cette archive ne répond pas (ex. appel refusé entre deux sites du même compte Cloudflare), on lit la base
// des fiches de ce site (même code que /api/fiches) quand elle en contient ; sinon, message précis.
import { estAdmin } from '../../_alertes.js';
import { onRequest as fichesIci } from '../../api/fiches.js';

const ARCHIVE = 'https://prepa-vols-acbt.pages.dev/api/fiches';
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function lireIci(context, cle, search) {
  const req = new Request(new URL('/api/fiches' + search, context.request.url), { method: context.request.method, headers: { Authorization: 'Bearer ' + cle } });
  try {
    const r = await fichesIci({ ...context, request: req });
    const j = await r.clone().json();
    return { r, j };
  } catch { return null; }
}

export async function onRequest(context) {
  const { request, env } = context;
  try {
    if (!['GET', 'DELETE'].includes(request.method)) return json({ ok: false, error: 'Méthode refusée.' }, 405);
    const cle = (request.headers.get('Authorization') || '').replace(/^Bearer /, '').trim();
    if (!cle || !(await estAdmin(env, cle))) return json({ ok: false, admin: false, error: 'Réservé aux comptes administrateur.' }, 403);
    const search = new URL(request.url).search;
    const mdp = String(env.ARCHIVES_PERFS_MDP || env.MOT_DE_PASSE_ADMIN || '').trim();

    let souci = '';
    if (mdp) {
      try {
        const r = await fetch(ARCHIVE + search, { method: request.method, headers: { Authorization: 'Bearer ' + mdp, Accept: 'application/json' } });
        const texte = await r.text();
        let j = null;
        try { j = JSON.parse(texte); } catch { /* pas du JSON */ }
        if (j && r.status !== 401) return json(j, r.status);
        souci = r.status === 401
          ? 'l\'archive refuse le mot de passe admin du club (MOT_DE_PASSE_ADMIN différent sur prepa-vols-acbt)'
          : `réponse inattendue de l'archive (code ${r.status}${/error code: (\d+)/i.test(texte) ? ', Cloudflare ' + texte.match(/error code: (\d+)/i)[1] : ''})`;
      } catch (e) {
        souci = 'archive injoignable (' + String(e && e.message || e).slice(0, 80) + ')';
      }
    } else souci = 'mot de passe admin du club non configuré';

    // Repli : base des fiches de ce site
    const ici = await lireIci(context, cle, search);
    if (ici && ici.j && ici.j.ok && (ici.j.fiche || ici.j.total > 0 || request.method === 'DELETE')) return ici.r;
    return json({ ok: false, error: 'Archives indisponibles : ' + souci + '.' }, 502);
  } catch (e) {
    return json({ ok: false, error: 'Archives indisponibles (' + String(e && e.message || e).slice(0, 80) + ').' }, 500);
  }
}
