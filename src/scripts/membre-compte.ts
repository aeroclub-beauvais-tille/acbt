// Onglet « Compte » de l'espace membres (voir src/components/MembreCompte.astro).
// Données du compte : /membre/api/compte (copie gardée sur l'appareil pour l'affichage hors ligne).
// Ce qui est propre à l'appareil (notifications reçues, documents hors ligne, notes ATIS, thème, Face ID) est lu sur place.
import { url } from '../lib/utils';
import { etatAppareil, reglerAppareil } from './membre-messages';
import { listeHorsLigne, retirerHorsLigne } from './membre-hors-ligne';
import * as bio from './membre-bio';

type Echeance = { id: string; titre: string; fin: string; fixe?: boolean };
type Retour = { id: number; type: string; texte: string; statut: string; statutNom: string; reponse?: string; cree: string };
type Prefs = { mail: Record<string, boolean>; app: { echeances: boolean } };
interface Etat {
  ok: boolean; qui?: string; erreur?: string;
  compte: null | { identifiant: string; email: string; prenom: string; nom: string; role: string; telephone: string };
  appareils?: number; derniere?: { date: string; appareil: string; ici?: boolean } | null;
  prefs?: Prefs; echeances?: Echeance[]; retours?: Retour[]; cles?: { id: string; appareil: string }[]; mailPret?: boolean;
}

const GARDE = 'acbt-compte';
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lireLocal = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const ecrireLocal = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* privé */ } };
const CHEV = '<i class="cp-chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></i>';
const PLUS = '<i class="cp-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></i>';
const VISAGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M12 9v4h-1M9 16c1.6 1.2 4.4 1.2 6 0"/></svg>';

// Dates : « aujourd'hui | 18:42 », « hier | 08:10 », « 05/12 | 14:00 » (heure locale)
const jourIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function quand(iso: string, heure = true) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const auj = new Date(), hier = new Date(Date.now() - 86400e3);
  const j = jourIso(d) === jourIso(auj) ? 'aujourd\'hui' : jourIso(d) === jourIso(hier) ? 'hier' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  return heure ? `${j} | ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : j;
}
const dateFr = (iso: string) => iso ? iso.split('-').reverse().join('/') : '';
const joursAvant = (iso: string) => Math.round((Date.parse(iso + 'T12:00:00') - Date.parse(jourIso(new Date()) + 'T12:00:00')) / 86400e3);

/** Dernière coupure de la nuit (3h, heure de Paris) : au-delà, la session du serveur est fermée. */
function coupureNuit(maintenant = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(maintenant).map((x) => [x.type, Number(x.value)]));
  const decalage = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(maintenant.getTime() / 1000) * 1000;
  let t = Date.UTC(p.year, p.month - 1, p.day, 3, 0, 0) - decalage;
  if (t > maintenant.getTime()) t -= 86400e3;
  return t;
}

/* ---------- Fenêtre des réglages ---------- */
type Bouton = { txt: string; cls?: string; action: () => void | Promise<void | boolean> };
const dlg = () => $<HTMLDialogElement>('cp-feuille');
function erreurFeuille(t: string) { const e = $('cp-f-erreur'); e.textContent = t; e.hidden = !t; }
function feuille(titre: string, corps: string, boutons: Bouton[]) {
  const d = dlg();
  $('cp-f-titre').textContent = titre;
  $('cp-f-corps').innerHTML = corps;
  erreurFeuille('');
  const pied = $('cp-f-pied');
  pied.replaceChildren(...boutons.map((b, i) => {
    const el = document.createElement('button');
    el.type = i === 0 ? 'submit' : 'button';
    el.className = b.cls || (i === 0 ? 'cp-f-pri' : 'cp-f-sec');
    el.textContent = b.txt;
    el.addEventListener('click', async (ev) => {
      ev.preventDefault();
      el.disabled = true;
      try { const garder = await b.action(); if (garder !== true && d.open) d.close(); }
      catch (e) { erreurFeuille((e as Error).message || 'Impossible pour le moment.'); }
      finally { el.disabled = false; }
    });
    return el;
  }));
  if (!d.open) d.showModal();
  (d.querySelector<HTMLElement>('.cp-f-corps input:not([hidden]), .cp-f-corps textarea') || pied.querySelector<HTMLElement>('button'))?.focus();
}

export function compte() {
  const trouve = document.getElementById('compte');
  if (!trouve) return;
  const sec: HTMLElement = trouve;
  const API = sec.dataset.api!;
  const racine = document.documentElement;
  let E: Etat | null = null;
  try { E = JSON.parse(lireLocal(GARDE) || 'null'); } catch { E = null; }

  const poster = async (corps: object): Promise<Etat> => {
    const r = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok || !d.ok) throw new Error(d.erreur || 'Impossible pour le moment (pas de réseau ?).');
    return d;
  };
  const prendre = (d: Etat) => { if (d && 'compte' in d) { E = d; ecrireLocal(GARDE, JSON.stringify(d)); dessiner(); } };
  const charger = () => fetch(API, { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => d && d.ok && prendre(d)).catch(() => {});

  // Dernier onglet ouvert avant Compte : joint aux signalements de bug
  let page = location.hash.replace('#', '') || 'accueil';
  addEventListener('hashchange', () => { const h = location.hash.replace('#', ''); if (h && h !== 'compte') page = h; });

  /* ---------- Menu et rubriques (#compte/<rubrique> : le retour du téléphone revient au menu) ---------- */
  const TITRES: Record<string, string> = { infos: 'Mes infos', connexion: 'Connexion', notifications: 'Notifications', echeances: 'Mes échéances', atis: 'Mes notes ATIS', horsligne: 'Documents hors ligne', idee: 'Une idée, un problème ?', admin: 'Administration' };
  // Tablette / PC : l'Administration est une grille sous le menu, pas une rubrique à part.
  // « #compte/admin » (flèche ‹ d'une page d'admin) ouvre donc le menu, à hauteur de cette grille.
  const grandEcran = () => matchMedia('(min-width: 900px)').matches;
  const vueDe = () => { const v = location.hash.slice(1).split('/')[1] || ''; return TITRES[v] && !(v === 'admin' && grandEcran()) ? v : ''; };
  function afficherVue() {
    if (!location.hash.startsWith('#compte') && !location.hash.startsWith('#admin')) return;
    const v = vueDe();
    sec.classList.toggle('en-vue', !!v);
    $('cp-menu').hidden = !!v;
    $('cp-vue-tete').hidden = !v;
    $('cp-vue-titre').textContent = TITRES[v] || '';
    sec.querySelectorAll<HTMLElement>('.cp-bloc[data-vue]').forEach((b) => { b.hidden = b.dataset.vue !== v; });
    resumes();
    const grille = !v && location.hash.slice(1).split('/')[1] === 'admin' ? sec.querySelector<HTMLElement>('.cp-admin-pc') : null;
    if (grille) {
      // Après le « retour en haut » fait au chargement de la page (onglets)
      const aller = () => setTimeout(() => grille.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }), 0);
      if (document.readyState === 'complete') aller(); else addEventListener('load', aller, { once: true });
    }
    else scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }
  $('cp-menu').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-aller]');
    if (!b) return;
    history.pushState({ cpVue: 1 }, '', `#compte/${b.dataset.aller}`);
    afficherVue();
  });
  $('cp-retour').addEventListener('click', () => {
    if (history.state?.cpVue) history.back();
    else { history.replaceState(null, '', '#compte'); afficherVue(); }
  });
  addEventListener('popstate', afficherVue);
  // Toucher l'onglet Compte depuis une rubrique : retour au menu
  document.querySelector('[data-onglet="compte"]')?.addEventListener('click', () => setTimeout(afficherVue));

  function resumes() {
    const r = (k: string, t: string) => { const el = sec.querySelector<HTMLElement>(`[data-resume="${k}"]`); if (el) el.textContent = t; };
    const c = E?.compte;
    r('infos', c?.email || '');
    r('connexion', bio.cleBio() ? `${nomBio()} ${nomBio() === 'Empreinte' ? 'activée' : 'activé'}` : 'Mot de passe');
    const n = appareil?.actif ? Object.values(appareil.sujets).filter(Boolean).length : 0;
    r('notifications', appareil && !appareil.possible ? 'Installez l\'appli pour les recevoir' : n ? `${n} sujet${n > 1 ? 's' : ''} sur cet appareil` : 'Désactivées sur cet appareil');
    const ech = E?.echeances || [];
    const alerte = ech.filter((e) => e.fin && joursAvant(e.fin) <= 30).length;
    const vides = ech.filter((e) => !e.fin && e.fixe).length;
    r('echeances', alerte ? `${alerte} à renouveler` : vides ? `${vides} date${vides > 1 ? 's' : ''} à renseigner` : 'À jour');
    let na = 0; try { na = (JSON.parse(lireLocal('acbt-ql-atis-archive') || '[]') as unknown[]).length; } catch { na = 0; }
    r('atis', na ? `${na} note${na > 1 ? 's' : ''} enregistrée${na > 1 ? 's' : ''}` : 'Aucune note');
    const nh = listeHorsLigne().length;
    r('horsligne', nh ? `${nh} document${nh > 1 ? 's' : ''} sur cet appareil` : 'Aucun document');
    const ouverts = (E?.retours || []).filter((x) => x.statut !== 'regle').length;
    r('idee', ouverts ? `${ouverts} envoi${ouverts > 1 ? 's' : ''} en cours de suivi` : 'Signaler un bug, proposer une idée');
  }

  /* ---------- En-tête et infos ---------- */
  function dessiner() {
    const c = E?.compte || null;
    racine.classList.toggle('cp-sans-compte', !c);
    racine.classList.toggle('cp-mail', c?.role === 'admin');
    const club = $('cp-club');
    club.hidden = !!c || !E;
    if (E?.qui === 'admin') club.textContent = 'Vous êtes connecté avec le mot de passe admin du site. Connectez-vous avec votre compte personnel pour régler vos infos, vos échéances et Face ID.';
    $('cp-nom').textContent = c ? `${c.prenom} ${c.nom}`.trim() : 'Mon compte';
    $('cp-avatar').textContent = c ? (`${c.prenom[0] || ''}${c.nom[0] || ''}`.toUpperCase() || '··') : '··';
    $('cp-ident').textContent = c ? `${c.identifiant} · ${c.role === 'admin' ? 'Administrateur' : 'Membre'}` : '';
    const dc = E?.derniere;
    $('cp-derniere').textContent = c && dc ? `${dc.ici ? 'Connecté' : 'Dernière connexion'} : ${quand(dc.date)}${dc.appareil ? ` · ${dc.appareil}` : ''}` : '';
    if (c) {
      $('cp-i-nom').textContent = `${c.prenom} ${c.nom}`.trim();
      $('cp-i-ident').textContent = c.identifiant;
      const em = $<HTMLInputElement>('cp-email'), tel = $<HTMLInputElement>('cp-tel');
      if (document.activeElement !== em) em.value = c.email || '';
      if (document.activeElement !== tel) tel.value = c.telephone || '';
      const n = E?.appareils || 0;
      $('cp-appareils').textContent = n > 1 ? `${n} appareils connectés` : 'Seulement cet appareil';
    }
    dessinerEcheances();
    dessinerEnvois();
    dessinerNotifs();
    dessinerBio();
    resumes();
  }

  const infos = $<HTMLFormElement>('cp-infos');
  const save = $('cp-infos-save'), msg = $('cp-infos-msg');
  infos.addEventListener('input', () => { save.hidden = false; msg.textContent = ''; msg.className = 'cp-msg'; });
  infos.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = save.querySelector('button')!;
    b.disabled = true;
    try {
      prendre(await poster({ action: 'infos', email: $<HTMLInputElement>('cp-email').value, telephone: $<HTMLInputElement>('cp-tel').value }));
      msg.textContent = 'Enregistré.';
      setTimeout(() => { save.hidden = true; }, 1200);
    } catch (er) { msg.textContent = (er as Error).message; msg.className = 'cp-msg err'; }
    finally { b.disabled = false; }
  });

  /* ---------- Connexion ---------- */
  $('cp-mdp').addEventListener('click', () => feuille('Changer le mot de passe', `
    <input type="text" autocomplete="username" value="${esc(E?.compte?.identifiant)}" hidden>
    <label for="cp-m1">Mot de passe actuel</label><input id="cp-m1" type="password" autocomplete="current-password">
    <label for="cp-m2">Nouveau mot de passe</label><input id="cp-m2" type="password" autocomplete="new-password">
    <small>Au moins 6 caractères, dont au moins 1 symbole (ex. ! ? @ # - _ . *).</small>
    <label for="cp-m3">Confirmer</label><input id="cp-m3" type="password" autocomplete="new-password">
    <small>Vos autres appareils seront déconnectés.</small>`, [
    { txt: 'Enregistrer', action: async () => {
      const [a, n, c] = ['cp-m1', 'cp-m2', 'cp-m3'].map((i) => $<HTMLInputElement>(i).value);
      if (!a || !n) throw new Error('Remplissez les deux mots de passe.');
      if (n !== c) throw new Error('La confirmation ne correspond pas.');
      prendre(await poster({ action: 'mdp', ancien: a, nouveau: n }));
    } },
    { txt: 'Annuler', action: () => {} },
  ]));
  $('cp-deco-tous').addEventListener('click', () => feuille('Déconnecter mes autres appareils',
    `<p>Tous vos autres appareils seront déconnectés. Cet appareil reste connecté.</p>`, [
      { txt: 'Déconnecter les autres', action: async () => { prendre(await poster({ action: 'deconnecter' })); } },
      { txt: 'Annuler', action: () => {} },
    ]));

  // Face ID / empreinte
  let bioOk = false;
  bio.bioPossible().then((p) => { bioOk = p; dessinerBio(); });
  const nomBio = () => { const n = bio.nomBio(); return n.startsWith('l\'') ? 'Empreinte' : n; };
  function dessinerBio() {
    const l = $('cp-bio-l');
    l.hidden = !bioOk || !E?.compte;
    if (l.hidden) return;
    $('cp-bio-t').textContent = nomBio();
    const id = bio.cleBio();
    // Clé retirée ailleurs (autre appareil, admin) : cet appareil l'oublie
    if (id && E?.cles && !E.cles.some((k) => k.id === id)) bio.oublierBio();
    $<HTMLInputElement>('cp-bio').checked = !!bio.cleBio();
  }
  const activer = async () => { await bio.activerBio(); await charger(); };
  $<HTMLInputElement>('cp-bio').addEventListener('change', async (e) => {
    const c = e.target as HTMLInputElement;
    c.disabled = true;
    try {
      if (c.checked) await activer();
      else { await bio.retirerBio(); await charger(); }
    } catch (er) {
      c.checked = !c.checked;
      feuille(nomBio(), `<p>${esc((er as Error).message)}</p>`, [{ txt: 'OK', action: () => {} }]);
    } finally { c.disabled = false; dessinerBio(); }
  });

  // Après la 1re connexion avec un compte : proposer Face ID / empreinte une fois (choix retenu sur l'appareil)
  (async () => {
    if (lireLocal('acbt-compte-perso') !== '1' || bio.cleBio() || lireLocal(bio.PROPOSE_BIO) || !(await bio.bioPossible())) return;
    for (let i = 0; i < 40 && document.querySelector('dialog[open]'); i++) await new Promise((r) => setTimeout(r, 1000));
    if (document.querySelector('dialog[open]') || bio.cleBio()) return;
    const n = bio.nomBio();
    const titre = n.startsWith('l\'') ? 'Se connecter avec l’empreinte ?' : `Se connecter avec ${n} ?`;
    feuille(titre, `<div class="cp-f-bio">${VISAGE}</div><p class="cp-f-centre">L'appli se déconnecte chaque nuit à 3h. Avec ${esc(n)}, vous vous reconnectez en un geste, sans mot de passe.</p>
      <p class="cp-f-centre"><small>Vous pourrez changer d'avis dans Compte › Connexion.</small></p>`, [
      { txt: 'Activer', action: async () => {
        ecrireLocal(bio.PROPOSE_BIO, 'oui');
        try { await activer(); } catch (e) { erreurFeuille((e as Error).message); return true; }
      } },
      { txt: 'Non merci', action: () => { ecrireLocal(bio.PROPOSE_BIO, 'non'); } },
    ]);
  })();

  // Session fermée à 3h : si l'appli était restée ouverte, on recharge (le serveur renvoie vers la connexion)
  const verifierNuit = () => {
    const le = Date.parse(lireLocal('acbt-connecte-le') || '');
    if (le && le < coupureNuit() && navigator.onLine) location.reload();
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verifierNuit(); });
  setInterval(verifierNuit, 10 * 60e3);

  /* ---------- Notifications ---------- */
  let appareil: Awaited<ReturnType<typeof etatAppareil>> | null = null;
  const lignes = () => [...sec.querySelectorAll<HTMLElement>('.cp-notif')];
  async function lireAppareil() { appareil = await etatAppareil().catch(() => null); dessinerNotifs(); }
  function dessinerNotifs() {
    const p = E?.prefs;
    for (const l of lignes()) {
      const k = l.dataset.sujet!;
      const app = l.querySelector<HTMLInputElement>('[data-canal="app"]')!;
      const mail = l.querySelector<HTMLInputElement>('[data-canal="mail"]')!;
      if (k === 'echeances') app.checked = !!p?.app.echeances;
      else { app.checked = !!appareil?.actif && !!appareil.sujets[k as 'meteo']; app.disabled = !appareil?.possible; }
      mail.checked = !!p?.mail[k];
      mail.disabled = !E?.mailPret;
    }
    const notes: string[] = [];
    if (appareil && !appareil.possible) notes.push('Notifications dans l\'appli : sur iPhone, installez d\'abord l\'appli sur l\'écran d\'accueil.');
    if (E?.compte?.role === 'admin' && !E.mailPret) notes.push('E-mail : pas encore en service.');
    $('cp-notif-note').textContent = notes.join(' ');
    resumes();
  }
  sec.querySelector('#cp-notifs')!.addEventListener('change', async (e) => {
    const c = e.target as HTMLInputElement;
    const k = c.closest<HTMLElement>('.cp-notif')?.dataset.sujet;
    if (!k) return;
    const canal = c.dataset.canal;
    c.disabled = true;
    try {
      if (canal === 'app' && k !== 'echeances') {
        const sujets = Object.fromEntries(lignes().filter((l) => l.dataset.sujet !== 'echeances')
          .map((l) => [l.dataset.sujet, l.querySelector<HTMLInputElement>('[data-canal="app"]')!.checked])) as { meteo: boolean; documents: boolean; messages: boolean; signalements: boolean };
        const r = await reglerAppareil(sujets);
        if (r === 'refuse') throw new Error('Notifications refusées : autorisez-les dans les réglages du téléphone.');
        if (r === 'erreur') throw new Error('Impossible pour le moment (pas de réseau ?).');
        await lireAppareil();
      } else {
        const p: Prefs = structuredClone(E?.prefs || { mail: {}, app: { echeances: true } });
        if (canal === 'mail') p.mail[k] = c.checked; else p.app.echeances = c.checked;
        prendre(await poster({ action: 'prefs', prefs: p }));
        // Rappels d'échéances dans l'appli : il faut que les notifications soient activées sur ce téléphone
        if (canal === 'app' && c.checked && appareil?.possible && !appareil.actif) {
          const r = await reglerAppareil({ meteo: false, documents: false, messages: true, signalements: false });
          if (r === 'ok') await lireAppareil();
        }
      }
    } catch (er) {
      c.checked = !c.checked;
      feuille('Notifications', `<p>${esc((er as Error).message)}</p>`, [{ txt: 'OK', action: () => {} }]);
    } finally { c.disabled = false; dessinerNotifs(); }
  });

  /* ---------- Admins : notification de test (déplacée depuis la page Signalements, Hugo 10/12) ---------- */
  const ALERTES = url('/membre/api/alertes');
  const cleAdmin = () => lireLocal('acbt-admin-alertes') || '';
  const enreg = async () => ('serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistration(url('/'))) || (await navigator.serviceWorker.ready) : null);
  const SERVICES: Record<string, string> = { 'web.push.apple.com': 'Apple', 'fcm.googleapis.com': 'Google', 'updates.push.services.mozilla.com': 'Mozilla' };
  $('cp-test').addEventListener('click', async () => {
    const r0 = $('cp-test-r');
    const b = $<HTMLButtonElement>('cp-test');
    b.disabled = true;
    r0.textContent = 'Envoi…';
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') throw new Error('Les notifications sont coupées pour cette appli dans les réglages du téléphone.');
      const reg = await enreg();
      let local = '';
      try { await reg!.showNotification('Test 1 : affichage', { body: 'Le téléphone sait afficher les notifications de l\'appli.', tag: 'acbt-test-local', icon: url('/icones/acbt-192.png') }); } catch (e) { local = String((e as Error)?.message || e); }
      const sub = reg && await reg.pushManager.getSubscription();
      const nom = [E?.compte?.prenom, E?.compte?.nom].filter(Boolean).join(' ');
      const r = await fetch(ALERTES + '/test', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motDePasse: cleAdmin(), nom, abonnement: sub ? sub.toJSON() : null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erreur || 'Le test n\'a pas abouti.');
      const t = d.ceTelephone;
      const service = t ? (SERVICES[t.service] || t.service) : '';
      r0.textContent = (local ? `Test 1 refusé par le téléphone : ${local}. ` : 'Test 1 affiché. ') + (!t
        ? 'Cet appareil n\'est pas inscrit : cochez au moins une notification dans la colonne Appli.'
        : t.ok ? `Test 2 envoyé par le serveur (${service}), il arrive dans quelques secondes.` : `Test 2 refusé par ${service} : ${t.statut} ${t.message || ''}`.trim());
    } catch (er) {
      r0.textContent = (er as Error).message || 'Le test n\'a pas abouti (réseau ?).';
    } finally { b.disabled = false; }
  });

  $('cp-mail-test').addEventListener('click', async () => {
    const r0 = $('cp-mail-test-r');
    const b = $<HTMLButtonElement>('cp-mail-test');
    b.disabled = true;
    r0.textContent = 'Envoi…';
    try {
      const d = (await poster({ action: 'mailTest' })) as unknown as { ok: boolean; a?: string; erreur?: string };
      r0.textContent = d.ok ? `Envoyé à ${d.a} : regardez votre boîte (et les indésirables).` : (d.erreur || 'L\'envoi n\'a pas abouti.');
    } catch (er) { r0.textContent = (er as Error).message || 'L\'envoi n\'a pas abouti (réseau ?).'; } finally { b.disabled = false; }
  });

  /* ---------- Échéances ---------- */
  function badge(e: Echeance) {
    if (!e.fin) return '<span class="cp-pas cp-vide">À renseigner</span>';
    const j = joursAvant(e.fin);
    if (j < 0) return '<span class="cp-pas cp-bad">Expirée</span>';
    if (j <= 30) return `<span class="cp-pas cp-warn">J-${j}</span>`;
    return '<span class="cp-pas cp-ok">Valide</span>';
  }
  function dessinerEcheances() {
    const box = $('cp-echeances');
    const l = E?.echeances || [];
    box.innerHTML = l.map((e) => `<button type="button" class="cp-l cp-lien" data-ech="${esc(e.id)}"><span class="cp-x"><b>${esc(e.titre)}</b><small>${e.fin ? `jusqu'au ${dateFr(e.fin)}` : 'Date de fin à renseigner'}${e.fixe ? '' : ' · aide-mémoire'}</small></span>${badge(e)}${CHEV}</button>`).join('')
      + `<button type="button" class="cp-l cp-lien cp-ajout" data-ech="">${PLUS}<span class="cp-x"><b>Ajouter un aide-mémoire</b></span></button>`;
  }
  $('cp-echeances').addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-ech]');
    if (!b || !E) return;
    const liste = E.echeances || [];
    const e = liste.find((x) => x.id === b.dataset.ech);
    const nouveau = !e;
    const enregistrer = async (suite: Echeance[]) => { prendre(await poster({ action: 'echeances', echeances: suite })); };
    const lire = (): Echeance => ({ id: e?.id || '', titre: e?.fixe ? e.titre : $<HTMLInputElement>('cp-e-t').value.trim(), fin: $<HTMLInputElement>('cp-e-d').value, fixe: e?.fixe });
    const boutons: Bouton[] = [
      { txt: 'Enregistrer', action: async () => {
        const x = lire();
        if (!x.fixe && !x.titre) throw new Error('Donnez un nom à cet aide-mémoire.');
        await enregistrer(nouveau ? [...liste, x] : liste.map((y) => (y.id === x.id ? x : y)));
      } },
    ];
    if (e && !e.fixe) boutons.push({ txt: 'Supprimer', cls: 'cp-f-sec cp-f-danger', action: async () => { await enregistrer(liste.filter((y) => y.id !== e.id)); } });
    if (e?.fixe && e.fin) boutons.push({ txt: 'Effacer la date', cls: 'cp-f-sec', action: async () => { await enregistrer(liste.map((y) => (y.id === e.id ? { ...y, fin: '' } : y))); } });
    boutons.push({ txt: 'Annuler', action: () => {} });
    feuille(nouveau ? 'Nouvel aide-mémoire' : e!.titre, `
      ${e?.fixe ? '' : `<label for="cp-e-t">Nom</label><input id="cp-e-t" type="text" maxlength="60" placeholder="Ex. vol avec instructeur, passeport…" value="${esc(e?.titre)}">`}
      <label for="cp-e-d">Valable jusqu'au</label><input id="cp-e-d" type="date" value="${esc(e?.fin)}">
      <small>Rappel un mois avant et le jour même.</small>`, boutons);
  });

  /* ---------- Une idée, un problème ? ---------- */
  function dessinerEnvois() {
    const l = E?.retours || [];
    $('cp-envois-bloc').hidden = !l.length;
    $('cp-envois').innerHTML = l.map((r) => `<div class="cp-l cp-envoi"><span class="cp-x"><b>${esc(r.texte.split('\n')[0].slice(0, 70))}</b><small>${r.type === 'bug' ? 'Bug' : 'Suggestion'} · ${quand(r.cree, false)}</small>${r.reponse ? `<span class="cp-rep">${esc(r.reponse)}</span>` : ''}</span><span class="cp-st cp-st-${esc(r.statut)}">${esc(r.statutNom)}</span></div>`).join('');
  }
  const decrireAppareil = () => {
    const ua = navigator.userAgent;
    const appli = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    return `${ua} · écran ${screen.width}×${screen.height} (fenêtre ${innerWidth}×${innerHeight}) · ${appli ? 'appli installée' : 'navigateur'} · version ${racine.dataset.version?.slice(0, 7) || '?'} · thème ${racine.getAttribute('data-theme') || 'auto'}`;
  };
  sec.querySelectorAll<HTMLElement>('[data-retour]').forEach((b) => b.addEventListener('click', () => {
    const bug = b.dataset.retour === 'bug';
    const nomActuel = lireLocal('acbt-membre-nom');
    feuille(bug ? 'Un bug sur l\'appli' : 'Une suggestion', `
      ${E?.compte ? '' : `<label for="cp-r-n">Votre nom</label><input id="cp-r-n" type="text" maxlength="60" value="${esc(nomActuel)}" placeholder="Prénom NOM">`}
      <label for="cp-r-t">${bug ? 'Qu\'est-ce qui ne marche pas ?' : 'Votre idée'}</label>
      <textarea id="cp-r-t" rows="5" maxlength="4000" placeholder="${bug ? 'Ex. le METAR ne se met plus à jour depuis ce matin…' : 'Ex. ajouter la carte VAC de…'}"></textarea>
      ${bug ? '<small>La page ouverte et le modèle de l\'appareil sont joints automatiquement.</small>' : ''}
      <label>Captures d'écran <small>(facultatif, 3 au plus)</small></label>
      <div class="cp-caps" id="cp-caps"></div>
      <button type="button" class="cp-cap-aj" id="cp-cap-aj"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/></svg>Ajouter une capture</button>
      <input type="file" id="cp-cap-f" accept="image/*" multiple hidden>`, [
      { txt: 'Envoyer', action: async () => {
        const texte = $<HTMLTextAreaElement>('cp-r-t').value.trim();
        if (texte.length < 3) throw new Error('Écrivez quelques mots.');
        await poster({ action: 'retour', type: bug ? 'bug' : 'idee', texte, captures: captures.map((c) => ({ data: c.split(',')[1] })), nom: $<HTMLInputElement>('cp-r-n')?.value || '', page: bug ? `${page} (${location.pathname})` : '', appareil: bug ? decrireAppareil() : '' });
        await charger();
        feuille('Merci !', '<p class="cp-f-centre">C\'est envoyé. Vous suivrez la réponse dans « Mes envois ».</p>', [{ txt: 'Fermer', action: () => {} }]);
        return true;
      } },
      { txt: 'Annuler', action: () => {} },
    ]);
    // Captures d'écran : réduites (1600 px, JPEG) avant l'envoi
    const captures: string[] = [];
    const caps = $('cp-caps'), aj = $<HTMLButtonElement>('cp-cap-aj'), f = $<HTMLInputElement>('cp-cap-f');
    const montrer = () => {
      caps.innerHTML = captures.map((c, i) => `<span class="cp-cap"><img src="${c}" alt=""><button type="button" data-cap="${i}" aria-label="Retirer">✕</button></span>`).join('');
      aj.hidden = captures.length >= 3;
    };
    aj.addEventListener('click', () => f.click());
    caps.addEventListener('click', (e) => { const x = (e.target as HTMLElement).closest<HTMLElement>('[data-cap]'); if (x) { captures.splice(Number(x.dataset.cap), 1); montrer(); } });
    f.addEventListener('change', async () => {
      for (const fichier of [...(f.files || [])].slice(0, 3 - captures.length)) {
        try { captures.push(await reduire(fichier)); } catch { /* image illisible */ }
      }
      f.value = '';
      montrer();
    });
  }));
  async function reduire(fichier: File): Promise<string> {
    const img = await createImageBitmap(fichier);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }

  /* ---------- Notes ATIS (bloc-notes des checklists : rangées avec le compte, copie sur l'appareil pour le hors ligne) ---------- */
  // Les notes prises sur un autre appareil du même compte arrivent ici aussi (l'envoi des notes locales est fait par les Checklists)
  async function recupererAtis() {
    try {
      const g = await (await fetch(sec.dataset.notes!, { credentials: 'same-origin', cache: 'no-store' })).json();
      if (!g?.ok || !g.membre) return;
      const proprio = lireLocal('acbt-ql-atis-compte');
      let l: Atis[] = [];
      if (proprio && proprio !== g.membre) {
        l = g.notes; localStorage.setItem('acbt-ql-atis-compte', g.membre); localStorage.setItem('acbt-ql-atis-suppr', '[]');
      } else {
        let ici: Atis[] = []; try { ici = JSON.parse(lireLocal('acbt-ql-atis-archive') || '[]'); } catch { ici = []; }
        let suppr: number[] = []; try { suppr = JSON.parse(lireLocal('acbt-ql-atis-suppr') || '[]'); } catch { suppr = []; }
        // Supprimée sur un autre appareil : elle disparaît aussi d'ici
        const morts = new Set<number>([...suppr, ...((g.supprimes || []) as number[])]);
        const vus = new Set<number>();
        l = [...(Array.isArray(ici) ? ici : []), ...(g.notes as Atis[])].filter((x) => !morts.has(x.id) && !vus.has(x.id) && !!vus.add(x.id)).sort((a, b) => b.id - a.id).slice(0, 30);
      }
      localStorage.setItem('acbt-ql-atis-archive', JSON.stringify(l));
      dessinerAtis(); resumes();
    } catch { /* hors ligne : la copie de l'appareil suffit */ }
  }
  type Atis = { id: number; info?: string; heure?: string; p1?: string; p2?: string; wd?: string; wf?: string; wg?: string; qnh?: string };
  function dessinerAtis() {
    let l: Atis[] = [];
    try { l = JSON.parse(lireLocal('acbt-ql-atis-archive') || '[]'); } catch { l = []; }
    const base = sec.dataset.checklists!;
    const box = $('cp-atis');
    if (!Array.isArray(l) || !l.length) {
      box.innerHTML = `<a class="cp-l cp-lien" href="${esc(base)}"><span class="cp-x"><b>Aucune note enregistrée</b><small>Bloc-notes ATIS : onglet Avions › Checklists</small></span>${CHEV}</a>`;
      return;
    }
    const h = (x?: string) => (x && x.length === 4 ? `${x.slice(0, 2)}:${x.slice(2)}` : x || '');
    box.innerHTML = l.slice(0, 5).map((x) => {
      const pistes = [x.p1, x.p2].filter(Boolean).join(' et ');
      const vent = x.wd || x.wf ? `${x.wd || '---'}° ${x.wf || '--'} kt${x.wg ? ` G${x.wg}` : ''}` : '';
      const resume = [pistes && `Piste ${pistes}`, vent, x.qnh && `QNH ${x.qnh}`].filter(Boolean).join(' · ');
      return `<a class="cp-l cp-lien" href="${esc(`${base}?atis=${x.id}`)}"><span class="cp-lettre">${esc(x.info || '?')}</span><span class="cp-x"><b>ATIS ${esc(x.info || '')}${x.heure ? ` · ${esc(h(x.heure))} UTC` : ''}</b>${resume ? `<small>${esc(resume)}</small>` : ''}<small>Enregistré ${esc(quand(new Date(x.id).toISOString()))}</small></span>${CHEV}</a>`;
    }).join('') + (l.length > 5 ? `<a class="cp-l cp-lien" href="${esc(`${base}?atis=tout`)}"><span class="cp-x"><b>Voir les ${l.length - 5} autres</b></span>${CHEV}</a>` : '');
  }

  /* ---------- Hors ligne ---------- */
  let hlTout = false;
  function dessinerHorsLigne() {
    const l = listeHorsLigne().sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
    const box = $('cp-hl');
    if (!l.length) {
      box.innerHTML = '<div class="cp-l"><span class="cp-x"><b>Aucun document sur cet appareil</b><small>Touchez la flèche à droite d\'un document (onglets Avions et Préparer) pour le garder sans réseau.</small></span></div>';
      return;
    }
    const total = l.reduce((s, d) => s + (d.taille || 0), 0);
    const mo = total < 1e6 ? `${Math.max(1, Math.round(total / 1e3))} ko` : `${(total / 1e6).toFixed(total < 1e7 ? 1 : 0).replace('.', ',')} Mo`;
    const vus = hlTout ? l : l.slice(0, 5);
    box.innerHTML = `<div class="cp-l"><span class="cp-x"><b>${l.length} document${l.length > 1 ? 's' : ''} sur cet appareil</b><small>${total ? `${mo} utilisés` : ''}</small></span></div>`
      + vus.map((d) => `<div class="cp-l cp-doc"><span class="cp-x"><b>${esc(d.titre)}</b></span><button type="button" class="cp-retirer" data-hl-retirer="${esc(d.id)}">Retirer</button></div>`).join('')
      + (l.length > vus.length ? `<button type="button" class="cp-l cp-lien" data-hl-tout><span class="cp-x"><b>Voir les ${l.length - vus.length} autres</b></span>${CHEV}</button>` : '');
  }
  $('cp-hl').addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-hl-tout]')) { hlTout = true; dessinerHorsLigne(); return; }
    const b = t.closest<HTMLButtonElement>('[data-hl-retirer]');
    if (!b) return;
    b.disabled = true;
    await retirerHorsLigne(b.dataset.hlRetirer!);
    dessinerHorsLigne(); resumes();
  });

  /* ---------- Affichage ---------- */
  function dessinerTheme() {
    const t = racine.getAttribute('data-theme') || 'auto';
    sec.querySelectorAll<HTMLElement>('[data-theme-choix]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoix === t)));
  }
  sec.querySelectorAll<HTMLElement>('[data-theme-choix]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.themeChoix!;
    if (t === 'auto') { racine.removeAttribute('data-theme'); ecrireLocal('acbt-theme', null); }
    else { racine.setAttribute('data-theme', t); ecrireLocal('acbt-theme', t); }
    document.dispatchEvent(new Event('theme-maj'));
    dessinerTheme();
    resumes();
  }));
  document.getElementById('btn-theme')?.addEventListener('click', () => setTimeout(dessinerTheme));

  $('cp-version').textContent = racine.dataset.version ? `Version ${racine.dataset.version.slice(0, 7)}` : '';

  // Fermer la fenêtre
  dlg().addEventListener('click', (e) => { const t = e.target as HTMLElement; if (t === dlg() || t.closest('[data-fermer]')) dlg().close(); });

  // À chaque ouverture de l'onglet : on relit ce qui vit sur l'appareil, et le compte en ligne
  const rafraichir = () => { recupererAtis(); dessinerAtis(); dessinerHorsLigne(); dessinerTheme(); resumes(); lireAppareil(); charger(); };
  new MutationObserver(() => { if (!sec.hidden) rafraichir(); }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
  // Notes ATIS : à jour sans recharger la page (retour depuis les Checklists, appli rouverte, autre onglet, rubrique ouverte)
  const majAtis = () => { if (sec.hidden) return; dessinerAtis(); resumes(); recupererAtis(); };
  addEventListener('pageshow', majAtis);
  setInterval(() => { if (document.visibilityState === 'visible' && location.hash.startsWith('#compte/atis')) recupererAtis(); }, 30000);
  addEventListener('focus', majAtis);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') majAtis(); });
  addEventListener('storage', (e) => { if (!e.key || e.key.startsWith('acbt-ql-atis')) { if (!sec.hidden) { dessinerAtis(); resumes(); } } });
  addEventListener('hashchange', () => { if (location.hash.startsWith('#compte')) majAtis(); });
  dessiner();
  dessinerAtis(); dessinerHorsLigne(); dessinerTheme(); recupererAtis();
  afficherVue();
  lireAppareil();
  charger();
}
