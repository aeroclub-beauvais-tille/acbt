// Messages du club côté membre :
//  - cloche dans la barre du haut : historique des messages et alertes, et choix des notifications reçues sur ce téléphone ;
//  - toucher une notification ouvre l'appli sur ce message (/membre/?notif=<ref>) ;
//  - à l'ouverture de l'appli, le dernier message ou la dernière alerte (encore en cours) pas encore vus s'affichent en plein écran
//    (ce qui est vu est retenu sur ce téléphone) ; « Effacer » vide la liste sur ce téléphone.
import { url } from '../lib/utils';

const LUS = 'acbt-messages-lus';
const lus = (): number[] => { try { return JSON.parse(localStorage.getItem(LUS) || '[]'); } catch { return []; } };
const marquer = (id: number) => { try { localStorage.setItem(LUS, JSON.stringify([...new Set([...lus(), id])].slice(-200))); } catch { /* privé */ } };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const ABO = url('/membre/api/messages/abonnement');

// Carte « modèle B » (liste et plein écran) : bande du haut (type + heure d'émission), titre, précision,
// puis la validité « Du → Au » en gros chiffres. Toutes les heures sont en heure locale (LT).
const sep = '<i class="dh-sep" aria-hidden="true"></i>';
const lt = (h: string) => `<span class="dh-h">${esc(h)}<small>LT</small></span>`;
const dh = (j: string, h: string) => `<span class="dh"><span class="dh-j">${esc(j)}</span>${sep}${lt(h)}</span>`;
function emission(iso?: string) {
  const d = iso ? new Date(iso) : new Date(), n = new Date();
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const j = Math.round((new Date(n.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  return dh(j === 0 ? "aujourd'hui" : j === 1 ? 'hier' : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }), h);
}
// « dim. 6 déc. 23h00 » (heure de Paris, écrite par le serveur) → { j: 'dim. 6 déc.', h: '23:00' }
const DATE_H = /(\p{L}+\.? \d{1,2} \p{L}+\.?) (\d{1,2})h(\d{2})/u;
const lireDH = (t = '') => { const m = t.match(DATE_H); return m ? { j: m[1], h: `${m[2].padStart(2, '0')}:${m[3]}` } : null; };
interface Lu { badge: string; titre: string; note: string; texte: string; du?: { j: string; h: string } | null; au?: { j: string; h: string } | null; depuis?: { j: string; h: string } | null; depuisNom?: string }
function lire(n: Partial<Notif>, ref = ''): Lu {
  const titre = n.titre || '', texte = n.texte || '';
  const sujet = n.sujet || (ref.startsWith('m') ? 'messages' : '');
  let m: RegExpMatchArray | null;
  if (sujet === 'meteo') {
    // MAA : « Alerte météo LFOB : <motif>. Commentaire: TN -1 DEG C » / « MAA 2 (remplace le MAA 1), du … au … »
    if ((m = titre.match(/^Alerte météo (\w{4}) : ([\s\S]*)$/))) {
      const t = texte.match(/^MAA (\d+)(?: \(([^)]*)\))?, du (.+?) au (.+?)\.?$/);
      let motif = m[2], note = '';
      const c = motif.match(/^([\s\S]*?)\.?\s*Commentaire\s*:\s*([\s\S]*)$/i);
      if (c) { motif = c[1]; note = c[2].replace(/(-?\d+)\s*DEG\s*C\b/gi, (_x, v) => `${String(v).replace('-', '−')} °C`).replace(/\.$/, ''); }
      motif = motif.trim(); // phrase complète de Météo-France (« … sont prévues durant la période de validité. »)
      if (t?.[2]) note = [note, majuscule(t[2])].filter(Boolean).join(' · ');
      return { badge: t ? `MAA ${t[1]} · ${m[1]}` : `Alerte météo · ${m[1]}`, titre: majuscule(motif), note, texte: t ? '' : texte, du: t ? lireDH(t[3]) : null, au: t ? lireDH(t[4]) : null };
    }
    if ((m = titre.match(/^Fin d'alerte météo : (MAA \d+) (.*)$/))) return { badge: `Fin · ${m[1]} · LFOB`, titre: `${m[1]} ${m[2]}`, note: '', texte: '' };
    // LVP : « Pré-LVP LFOB » (avant : « Pré-LVP en vigueur à Beauvais ») ; fin : « Fin des Pré-LVP LFOB »
    if ((m = titre.match(/^((?:Pré-)?LVP)(?: LFOB| en vigueur)/))) {
      const d = lireDH(texte);
      return { badge: `${m[1]} · LFOB`, titre: 'Procédures par faible visibilité', note: '', texte: d ? '' : texte, depuis: d, depuisNom: 'Depuis' };
    }
    if ((m = titre.match(/^Fin des ((?:Pré-)?LVP)/))) {
      const d = lireDH(texte);
      return { badge: `Fin · ${m[1]} · LFOB`, titre: 'Procédures par faible visibilité levées', note: '', texte: d ? '' : texte, depuis: d, depuisNom: 'Désactivées' };
    }
  }
  return { badge: NOMS[sujet] || 'Notification', titre: majuscule(titre), note: '', texte: majuscule(texte) };
}
// Fin des LVP / Pré-LVP en plein écran (version C choisie par Hugo, 12/12/2026) : un écran à part, sans rouge,
// grosse coche verte et heure de fin en grand, pour qu'on ne le confonde pas avec une alerte en cours
const finLvp = (n: Partial<Notif>) => n.sujet === 'meteo' && /^Fin des (?:Pré-)?LVP/.test(n.titre || '');
const COCHE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function carteFinLvp(n: Partial<Notif>) {
  const nom = (n.titre || '').match(/^Fin des ((?:Pré-)?LVP)/)?.[1] || 'LVP';
  const d = lireDH(n.texte || '');
  return `<div class="fl-rond">${COCHE}</div><h2 id="nu-titre">Fin des ${esc(nom)}</h2>`
    + '<p class="fl-sous">Beauvais (LFOB)<br>Retour aux procédures normales</p>'
    + (d ? `<div class="fl-lab">Levées à</div><div class="fl-heure">${esc(d.h)}<small>LT</small></div><div class="fl-jour">${esc(d.j)}</div>` : '')
    + `<div class="fl-emis">Message émis ${emission(n.date)}</div>`;
}
function carte(n: Partial<Notif>, ref = '', grand = false) {
  if (grand && finLvp(n)) return carteFinLvp(n);
  const l = lire(n, ref);
  const sujet = n.sujet || (ref.startsWith('m') ? 'messages' : '');
  const fin = /^Fin/.test(l.badge);
  const tags = `<span class="nh-tag nh-${esc(sujet)}${fin ? ' nh-fin' : ''}">${esc(l.badge)}</span>`
    + (n.important ? '<span class="nh-tag nh-imp">Important</span>' : '')
    + (n.termine && !n.fin ? `<span class="nh-tag nh-fini">${n.sujet === 'signalements' ? 'Traité' : 'Terminée'}</span>` : '');
  const val = l.du && l.au
    ? `<div class="nb-val"><div><small>Du</small><span>${esc(l.du.j)}</span><em>${lt(l.du.h)}</em></div><div class="nb-fl" aria-hidden="true"><b>→</b></div><div><small>Au</small><span>${esc(l.au.j)}</span><em>${lt(l.au.h)}</em></div></div>`
    : l.depuis ? `<div class="nb-val nb-seul"><div><small>${esc(l.depuisNom || 'Depuis')}</small><span class="nb-ligne"><span>${esc(l.depuis.j)}</span>${sep}<em>${lt(l.depuis.h)}</em></span></div></div>` : '';
  const voir = !grand && n.lien && n.lien !== '/membre/' ? `<a class="nh-voir" href="${esc(url(n.lien))}">Voir</a>` : '';
  return `<div class="nb-bande"><span class="nb-tags">${tags}</span><span class="nb-em">Émis ${emission(n.date)}</span></div>`
    + `<div class="nb-corps">${grand ? `<h2 id="nu-titre">${esc(l.titre)}</h2>` : `<b>${esc(l.titre)}</b>`}`
    + (l.note ? `<p class="nb-note">${esc(l.note)}</p>` : '')
    + (l.texte ? `<p>${esc(l.texte).replace(/\n/g, '<br>')}</p>` : '')
    + val + (n.auteur ? `<small class="nb-signe">${esc(n.auteur)}</small>` : '') + voir + '</div>';
}

/**
 * Service worker « appli » (portée /membre/), celui qui reçoit les notifications.
 * Android range les notifications dans l'appli installée (son nom et son logo, et non « Chrome »)
 * seulement si leur service worker a la même portée que l'appli : /membre/ (voir manifest.webmanifest).
 * Le service worker de la racine reste à côté, pour ouvrir les documents gardés hors ligne (/uploads/membre/).
 */
export async function regAppli(): Promise<ServiceWorkerRegistration> {
  const sw = navigator.serviceWorker;
  const portee = new URL(url('/membre/'), location.href).href;
  let reg = await sw.getRegistration(url('/membre/'));
  if (!reg || reg.scope !== portee) reg = await sw.register(url('/sw-membre.js'), { scope: url('/membre/'), updateViaCache: 'none' });
  // S'abonner demande un service worker actif : on attend la fin de son installation
  if (!reg.active) {
    const w = reg.installing || reg.waiting;
    if (w) await new Promise<void>((ok) => {
      const fini = () => { if (w.state === 'activated' || w.state === 'redundant') ok(); };
      w.addEventListener('statechange', fini);
      fini();
      setTimeout(ok, 15000);
    });
  }
  return reg;
}

/**
 * Téléphones abonnés avant ce changement : l'abonnement tenu par le service worker de la racine
 * est remplacé une fois par un abonnement de l'appli (mêmes choix), puis l'ancien est supprimé.
 */
async function migrerAbonnement() {
  const racine = new URL(url('/'), location.href).href;
  const vieille = (await navigator.serviceWorker.getRegistrations()).find((r) => r.scope === racine);
  const ancien = await vieille?.pushManager.getSubscription();
  if (!ancien) return;
  let suivi = false;
  try { suivi = localStorage.getItem('acbt-notif-club') === ancien.endpoint; } catch { /* privé */ }
  if (suivi && Notification.permission === 'granted') {
    const reg = await regAppli();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { cle } = await (await fetch(ABO, { credentials: 'same-origin', cache: 'no-store' })).json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
    }
    const r = await poster({ abonnement: sub.toJSON(), sujets: choixLocaux() });
    if (!r.ok) return; // on réessaiera au prochain lancement
    try { localStorage.setItem('acbt-notif-club', sub.endpoint); } catch { /* privé */ }
  }
  await fetch(ABO, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: ancien.endpoint }) }).catch(() => {});
  await ancien.unsubscribe().catch(() => {});
}

async function abonnement() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  // Tout premier lancement : le service worker peut être encore en cours d'installation, on l'attend un peu
  await migrerAbonnement().catch(() => {});
  const reg = await Promise.race([regAppli(), new Promise<undefined>((r) => setTimeout(() => r(undefined), 5000))]);
  return reg ? { reg, sub: await reg.pushManager.getSubscription() } : null;
}

// Cloche : ouvre l'historique (messages du club, alertes météo, documents avion des 60 derniers jours) ;
// les sujets se choisissent dans Compte › Notifications.
type Sujets = { meteo: boolean; documents: boolean; messages: boolean; signalements: boolean; notam: boolean };
interface Notif { ref: string; sujet: string; titre: string; texte: string; auteur: string; lien: string; date: string; termine?: boolean; fin?: boolean; important?: boolean }
const CHOIX = 'acbt-notif-sujets';
const VU = 'acbt-notif-vu';
const EFFACE = 'acbt-notif-efface'; // date de la dernière notification effacée sur ce téléphone
// « Tout coché » proposé au premier lancement : sans les nouveaux NOTAM (admins, à choisir dans Compte)
const TOUS: Sujets = { meteo: true, documents: true, messages: true, signalements: true, notam: false };
const NOMS: Record<string, string> = { meteo: 'Alerte météo', documents: 'Documents avion', messages: 'Message club', signalements: 'Signalement technique', notam: 'NOTAM LFOB' };
// Choix enregistrés avant l'ajout des signalements (10/12) : signalements non choisis, comme sur le serveur
const choixLocaux = (): Sujets => { try { const c = localStorage.getItem(CHOIX); return c ? { ...TOUS, signalements: false, notam: false, ...JSON.parse(c) } : { ...TOUS }; } catch { return { ...TOUS }; } };
const poster = (corps: object) => fetch(ABO, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
const lireVu = () => { try { return localStorage.getItem(VU) || ''; } catch { return ''; } };
const lireEfface = () => { try { return localStorage.getItem(EFFACE) || ''; } catch { return ''; } };

async function cloche(bouton: HTMLButtonElement) {
  const hist = document.getElementById('notif-hist') as HTMLDialogElement | null;
  const dlg = document.getElementById('notif-choix') as HTMLDialogElement | null;
  if (!hist || !dlg) return;
  bouton.hidden = false;
  const a = await abonnement().catch(() => null); // null : navigateur sans notifications (iPhone : seulement dans l'appli installée)
  let actif = false;
  try { actif = !!a?.sub && localStorage.getItem('acbt-notif-club') === a.sub.endpoint; } catch { /* privé */ }
  const maj = () => {
    bouton.classList.toggle('on', actif);
    bouton.setAttribute('aria-label', 'Notifications et messages du club');
    bouton.title = bouton.getAttribute('aria-label')!;
  };
  maj();
  // Réglages changés depuis l'onglet Compte : la cloche suit
  document.addEventListener('notif-maj', async () => {
    const b = await abonnement().catch(() => null);
    try { actif = !!b?.sub && localStorage.getItem('acbt-notif-club') === b.sub.endpoint; } catch { /* privé */ }
    maj();
  });
  // Téléphone déjà abonné : renvoie l'abonnement (avec ses clés de chiffrement, pour que le texte arrive dans la notification)
  // et reprend les choix enregistrés sur le serveur
  if (actif && a?.sub) {
    poster({ abonnement: a.sub.toJSON() }).then((r) => r.json()).then((d) => {
      if (d && d.sujets) try { localStorage.setItem(CHOIX, JSON.stringify(d.sujets)); } catch { /* privé */ }
    }).catch(() => {});
  }

  // Historique
  const liste = hist.querySelector<HTMLElement>('#nh-liste')!;
  // « Choisir mes notifications » retiré de la cloche (doublon avec Compte › Notifications, Hugo 09/12)
  const pasPush = hist.querySelector<HTMLElement>('#nh-pas-push')!;
  const effacerBtn = hist.querySelector<HTMLButtonElement>('#nh-effacer')!;
  pasPush.hidden = !!a;
  let notifs: Notif[] = [];
  const charger = async () => {
    try {
      const d = await (await fetch(url('/membre/api/notifications'), { credentials: 'same-origin', cache: 'no-store' })).json();
      notifs = d.notifs || [];
    } catch { /* hors ligne : on garde la dernière liste */ }
    bouton.classList.toggle('nouveau', !!notifs[0] && notifs[0].date > lireVu());
    retirerTerminees();
  };
  // Alerte météo terminée (LVP levées, MAA fini ou annulé) : sa notification est retirée du téléphone
  const retirerTerminees = async () => {
    const finies = new Set(notifs.filter((n) => n.termine).map((n) => n.ref));
    // Notification plus dans la liste (ex. LVP de la veille, retirées par le serveur) : retirée aussi du téléphone
    const presentes = new Set(notifs.map((n) => n.ref));
    const absente = (r: string) => notifs.length > 0 && r.startsWith('n') && !presentes.has(r);
    try {
      const reg = 'serviceWorker' in navigator ? await regAppli() : undefined;
      for (const n of (await reg?.getNotifications()) || []) {
        const r = (String(n.data?.lien || '').match(/[?&]notif=([mn]\d+)/) || [])[1];
        if (r && (finies.has(r) || absente(r))) n.close();
      }
    } catch { /* navigateur sans notifications */ }
  };
  const afficher = (ref = '') => {
    const efface = lireEfface();
    const visibles = notifs.filter((n) => n.date > efface || n.ref === ref);
    effacerBtn.hidden = !visibles.length;
    liste.innerHTML = visibles.length ? visibles.map((n) => {
      return `<li class="nh-n${n.important ? ' imp' : ''}${n.ref === ref ? ' choisi' : ''}${n.date > lireVu() ? ' neuf' : ''}${n.termine ? ' fini' : ''}" data-ref="${esc(n.ref)}">${carte(n, n.ref)}</li>`;
    }).join('') : '<li class="nh-vide">Aucune notification.</li>';
  };
  const ouvrirHist = async (ref = '') => {
    afficher(ref);
    if (!hist.open) hist.showModal();
    await charger();
    afficher(ref);
    if (notifs[0]) try { localStorage.setItem(VU, notifs[0].date); } catch { /* privé */ }
    bouton.classList.remove('nouveau');
    const el = ref ? liste.querySelector<HTMLElement>(`[data-ref="${CSS.escape(ref)}"]`) : null;
    if (el) { el.scrollIntoView({ block: 'center' }); if (el.dataset.ref?.startsWith('m')) marquer(Number(el.dataset.ref.slice(1))); }
  };
  bouton.addEventListener('click', () => ouvrirHist());
  hist.querySelector('#nh-fermer')!.addEventListener('click', () => hist.close());
  // Effacer : vide la liste sur ce téléphone (les messages restent pour les autres membres) et retire les notifications affichées
  effacerBtn.addEventListener('click', async () => {
    if (notifs[0]) try { localStorage.setItem(EFFACE, notifs[0].date); localStorage.setItem(VU, notifs[0].date); } catch { /* privé */ }
    afficher();
    try {
      const reg = 'serviceWorker' in navigator ? await regAppli() : undefined;
      (await reg?.getNotifications())?.forEach((n) => n.close());
      (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
    } catch { /* rien à retirer */ }
  });
  hist.addEventListener('click', (e) => { if (e.target === hist) hist.close(); });
  liste.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.nh-voir')) hist.close(); });

  // Un message seul, en plein écran : ouvert en touchant sa notification, ou arrivé pendant que l'appli est ouverte
  const un = document.getElementById('notif-un') as HTMLDialogElement | null;
  const ouvrirUn = async (ref: string, provisoire?: Partial<Notif>) => {
    if (!un) { ouvrirHist(ref); return; }
    const remplir = (n: Partial<Notif>) => {
      un.classList.toggle('imp', !!n.important);
      un.classList.toggle('fin-lvp', finLvp(n));
      un.querySelector<HTMLElement>('#nu-carte')!.innerHTML = carte(n, ref, true);
      const voir = un.querySelector<HTMLAnchorElement>('#nu-voir')!;
      voir.hidden = !n.lien || n.lien === '/membre/' || n.lien.includes('notif=');
      if (!voir.hidden) voir.href = url(n.lien!);
    };
    if (provisoire) remplir(provisoire);
    if (!un.open) { if (hist.open) hist.close(); un.showModal(); }
    await charger();
    const n = notifs.find((x) => x.ref === ref);
    if (n) remplir(n);
    else if (!provisoire) { un.close(); ouvrirHist(ref); return; }
    if (ref.startsWith('m')) marquer(Number(ref.slice(1)));
    if (notifs[0]) try { localStorage.setItem(VU, notifs[0].date); } catch { /* privé */ }
    bouton.classList.remove('nouveau');
  };
  if (un) {
    un.querySelector('#nu-fermer')!.addEventListener('click', () => un.close());
    un.querySelector('#nu-tous')!.addEventListener('click', () => { un.close(); ouvrirHist(); });
    un.querySelector('#nu-voir')!.addEventListener('click', () => un.close());
  }
  const refDe = (lien = '') => (lien.match(/[?&]notif=([mn]\d+)/) || [])[1] || '';
  navigator.serviceWorker?.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'acbt-notif' || !d.notif) return;
    const r = refDe(d.notif.lien);
    if (r) ouvrirUn(r, d.notif);
    else charger();
  });

  const ref = new URLSearchParams(location.search).get('notif');
  if (ref) {
    const u = new URL(location.href);
    u.searchParams.delete('notif');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    ouvrirUn(ref);
  } else {
    // À l'ouverture de l'appli : le dernier message ou la dernière alerte pas encore vus s'affichent en plein écran
    const vu = lireVu();
    await charger();
    // (une alerte météo déjà terminée, ou un message de fin d'alerte, ne s'ouvre pas)
    // (les nouveaux NOTAM restent dans la liste, sans s'ouvrir d'eux-mêmes)
    const n = notifs.find((x) => x.date > vu && x.date > lireEfface() && !x.termine && x.sujet !== 'notam');
    if (n && !un?.open && !hist.open) ouvrirUn(n.ref, n);
  }

  // Réglages de ce téléphone
  const cases = () => [...dlg.querySelectorAll<HTMLInputElement>('input[data-sujet]')];
  const etat = dlg.querySelector<HTMLElement>('#nc-etat')!;
  const couper = dlg.querySelector<HTMLButtonElement>('#nc-couper')!;
  const ok = dlg.querySelector<HTMLButtonElement>('#nc-ok')!;
  const fermerBtn = dlg.querySelector<HTMLButtonElement>('#nc-fermer')!;
  const ouvrirChoix = (premier = false) => {
    if (hist.open) hist.close();
    const c = choixLocaux();
    cases().forEach((i) => { i.checked = actif ? !!c[i.dataset.sujet as keyof Sujets] : true; });
    etat.textContent = premier ? 'Tout est coché : vous pourrez changer vos choix à tout moment avec la cloche.'
      : actif ? 'Les notifications sont activées sur ce téléphone.' : 'Les notifications ne sont pas activées sur ce téléphone.';
    couper.hidden = !actif;
    ok.textContent = actif ? 'Enregistrer' : 'Activer les notifications';
    fermerBtn.textContent = premier ? 'Plus tard' : 'Fermer';
    dlg.showModal();
  };
  fermerBtn.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const desactiver = async () => {
    const reg = await regAppli();
    const sub = await reg.pushManager.getSubscription();
    if (sub) await fetch(ABO, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    try { localStorage.removeItem('acbt-notif-club'); } catch { /* privé */ }
    actif = false;
  };

  couper.addEventListener('click', async () => {
    couper.disabled = true;
    try { await desactiver(); dlg.close(); bulle(bouton, 'Ce téléphone ne recevra plus de notifications.'); }
    catch { bulle(bouton, 'Impossible pour le moment (pas de réseau ?).'); }
    finally { couper.disabled = false; maj(); }
  });

  ok.addEventListener('click', async () => {
    const sujets = { ...choixLocaux(), ...Object.fromEntries(cases().map((i) => [i.dataset.sujet, i.checked])) } as Sujets;
    ok.disabled = true;
    try {
      if (!Object.values(sujets).some(Boolean)) {
        if (actif) await desactiver();
        dlg.close();
        bulle(bouton, 'Aucun choix coché : ce téléphone ne recevra pas de notifications.');
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') { dlg.close(); bulle(bouton, 'Notifications refusées : autorisez-les dans les réglages du téléphone.'); return; }
      const reg = await regAppli();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { cle } = await (await fetch(ABO, { credentials: 'same-origin', cache: 'no-store' })).json();
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
      }
      const r = await poster({ abonnement: sub.toJSON(), sujets });
      if (!r.ok) throw new Error('serveur');
      try { localStorage.setItem('acbt-notif-club', sub.endpoint); localStorage.setItem(CHOIX, JSON.stringify(sujets)); } catch { /* privé */ }
      actif = true;
      dlg.close();
      bulle(bouton, 'C’est enregistré pour ce téléphone.');
    } catch { bulle(bouton, 'Impossible pour le moment (pas de réseau ?).'); }
    finally { ok.disabled = false; maj(); }
  });

  // Premier lancement (ou 30 jours après « Plus tard ») : on propose d'activer les notifications, tout coché.
  // Jamais si le téléphone les a refusées, ni sur iPhone hors appli installée (a = null), ni par-dessus un message ouvert.
  const PROPOSE = 'acbt-notif-propose';
  let propose = '';
  try { propose = localStorage.getItem(PROPOSE) || ''; } catch { /* privé */ }
  const relancer = !propose || Date.now() - Date.parse(propose) > 30 * 86400000;
  if (a && !actif && 'Notification' in window && Notification.permission !== 'denied' && relancer && !un?.open && !hist.open && !dlg.open) {
    try { localStorage.setItem(PROPOSE, new Date().toISOString()); } catch { /* privé */ }
    ouvrirChoix(true);
  }
}

// Petite bulle d'information sous la barre du haut
function bulle(pres: HTMLElement, texte: string) {
  document.querySelector('.bulle-notif')?.remove();
  const b = document.createElement('div');
  b.className = 'bulle-notif';
  b.setAttribute('role', 'status');
  b.textContent = texte;
  document.body.append(b);
  const r = pres.getBoundingClientRect();
  b.style.top = `${r.bottom + 8}px`;
  setTimeout(() => b.remove(), 3500);
}

// Pastille sur l'icône de l'appli (nombre de notifications reçues) : effacée dès que l'appli est ouverte
function effacerPastille() {
  if (document.visibilityState !== 'visible') return;
  try { (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {}); } catch { /* sans pastille */ }
}

// Fenêtre qui monte du bas (téléphone) : la croix ferme, et on peut la faire glisser vers le bas pour la fermer
// (depuis l'en-tête, ou n'importe où quand la liste est tout en haut).
function glisserPourFermer(dlg: HTMLDialogElement) {
  dlg.querySelector('.fn-x')?.addEventListener('click', () => dlg.close());
  const telephone = matchMedia('(max-width: 699px)');
  let y0 = 0, dy = 0, actif = false;
  dlg.addEventListener('touchstart', (e) => {
    if (!telephone.matches || e.touches.length !== 1) return;
    const tete = (e.target as HTMLElement).closest('.fn-tete');
    if (!tete && dlg.scrollTop > 0) return;
    y0 = e.touches[0].clientY; dy = 0; actif = true;
    dlg.classList.remove('retour');
  }, { passive: true });
  dlg.addEventListener('touchmove', (e) => {
    if (!actif) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 0) { dlg.classList.add('glisse'); dlg.style.transform = `translateY(${dy}px)`; if (e.cancelable) e.preventDefault(); }
  }, { passive: false });
  const fin = () => {
    if (!actif) return;
    actif = false;
    dlg.classList.remove('glisse');
    if (dy > 90) { dlg.close(); dlg.style.transform = ''; return; }
    dlg.classList.add('retour');
    dlg.style.transform = '';
  };
  dlg.addEventListener('touchend', fin);
  dlg.addEventListener('touchcancel', fin);
}

export function messagesClub() {
  document.querySelectorAll<HTMLDialogElement>('dialog.feuille-notif').forEach(glisserPourFermer);
  effacerPastille();
  document.addEventListener('visibilitychange', effacerPastille);
  // Message ouvert depuis sa notification : il est lu, inutile de le redemander par « J'ai lu »
  const ref = new URLSearchParams(location.search).get('notif');
  if (ref && /^m\d+$/.test(ref)) marquer(Number(ref.slice(1)));
  const b = document.getElementById('btn-notif') as HTMLButtonElement | null;
  if (b) cloche(b);
}

// Première lettre en majuscule (titre et texte)
function majuscule(t: string) { return t.replace(/^\s*\p{L}/u, (c) => c.toUpperCase()); }

/** Notifications de cet appareil, pour l'onglet Compte : possibles ? activées ? quels sujets ? */
export async function etatAppareil(): Promise<{ possible: boolean; actif: boolean; sujets: Sujets }> {
  const a = await abonnement().catch(() => null);
  let actif = false;
  try { actif = !!a?.sub && localStorage.getItem('acbt-notif-club') === a.sub.endpoint; } catch { /* privé */ }
  return { possible: !!a && 'Notification' in window, actif, sujets: actif ? choixLocaux() : { meteo: false, documents: false, messages: false, signalements: false, notam: false } };
}

/** Enregistre les sujets reçus sur cet appareil (tout décoché = notifications coupées sur cet appareil). */
export async function reglerAppareil(sujets: Sujets): Promise<'ok' | 'coupe' | 'refuse' | 'erreur'> {
  try {
    const reg = await regAppli();
    let sub = await reg.pushManager.getSubscription();
    if (!Object.values(sujets).some(Boolean)) {
      if (sub) await fetch(ABO, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      try { localStorage.removeItem('acbt-notif-club'); localStorage.setItem(CHOIX, JSON.stringify(sujets)); } catch { /* privé */ }
      return 'coupe';
    }
    if ((await Notification.requestPermission()) !== 'granted') return 'refuse';
    if (!sub) {
      const { cle } = await (await fetch(ABO, { credentials: 'same-origin', cache: 'no-store' })).json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
    }
    const r = await poster({ abonnement: sub.toJSON(), sujets });
    if (!r.ok) return 'erreur';
    try { localStorage.setItem('acbt-notif-club', sub.endpoint); localStorage.setItem(CHOIX, JSON.stringify(sujets)); } catch { /* privé */ }
    return 'ok';
  } catch { return 'erreur'; } finally { document.dispatchEvent(new Event('notif-maj')); }
}
