// Messages du club côté membre :
//  - cloche dans la barre du haut : choisir les notifications reçues sur ce téléphone (alertes météo, documents avion, messages du club) ;
//  - à l'ouverture de l'appli, les messages « à valider » non encore lus s'affichent l'un après l'autre,
//    et il faut cliquer « J'ai lu » pour continuer. Tout le club partage un seul mot de passe :
//    la lecture est donc retenue sur ce téléphone (et personne ne peut voir qui a lu quoi).
import { url } from '../lib/utils';

interface Msg { id: number; titre: string; texte: string | null; auteur: string | null; date: string; valider: boolean }
const LUS = 'acbt-messages-lus';
const lus = (): number[] => { try { return JSON.parse(localStorage.getItem(LUS) || '[]'); } catch { return []; } };
const marquer = (id: number) => { try { localStorage.setItem(LUS, JSON.stringify([...new Set([...lus(), id])].slice(-200))); } catch { /* privé */ } };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const ABO = url('/membre/api/messages/abonnement');

function quand(iso: string) {
  const d = new Date(iso), n = new Date();
  const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const j = Math.round((new Date(n.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  return j === 0 ? `aujourd'hui ${h}` : j === 1 ? `hier ${h}` : `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à ${h}`;
}

async function abonnement() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration(url('/'));
  return reg ? { reg, sub: await reg.pushManager.getSubscription() } : null;
}

// Cloche : ouvre la feuille « Notifications », où chacun choisit ce qu'il reçoit sur ce téléphone
type Sujets = { meteo: boolean; documents: boolean; messages: boolean };
const CHOIX = 'acbt-notif-sujets';
const TOUS: Sujets = { meteo: true, documents: true, messages: true };
const choixLocaux = (): Sujets => { try { return { ...TOUS, ...JSON.parse(localStorage.getItem(CHOIX) || '{}') }; } catch { return { ...TOUS }; } };
const poster = (corps: object) => fetch(ABO, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

async function cloche(bouton: HTMLButtonElement) {
  const a = await abonnement().catch(() => null);
  if (!a) return; // navigateur sans notifications (iPhone : seulement dans l'appli installée)
  const dlg = document.getElementById('notif-choix') as HTMLDialogElement | null;
  if (!dlg) return;
  let actif = false;
  try { actif = !!a.sub && localStorage.getItem('acbt-notif-club') === a.sub.endpoint; } catch { /* privé */ }
  const maj = () => {
    bouton.classList.toggle('on', actif);
    bouton.setAttribute('aria-label', actif ? 'Notifications activées (toucher pour les régler)' : 'Recevoir des notifications');
    bouton.title = bouton.getAttribute('aria-label')!;
  };
  maj();
  bouton.hidden = false;
  // Téléphone déjà abonné : renvoie l'abonnement (avec ses clés de chiffrement, pour que le texte arrive dans la notification)
  // et reprend les choix enregistrés sur le serveur
  if (actif && a.sub) {
    poster({ abonnement: a.sub.toJSON() }).then((r) => r.json()).then((d) => {
      if (d && d.sujets) try { localStorage.setItem(CHOIX, JSON.stringify(d.sujets)); } catch { /* privé */ }
    }).catch(() => {});
  }

  const cases = () => [...dlg.querySelectorAll<HTMLInputElement>('input[data-sujet]')];
  const etat = dlg.querySelector<HTMLElement>('#nc-etat')!;
  const couper = dlg.querySelector<HTMLButtonElement>('#nc-couper')!;
  const ok = dlg.querySelector<HTMLButtonElement>('#nc-ok')!;
  const ouvrir = () => {
    const c = choixLocaux();
    cases().forEach((i) => { i.checked = actif ? !!c[i.dataset.sujet as keyof Sujets] : true; });
    etat.textContent = actif ? 'Les notifications sont activées sur ce téléphone.' : 'Les notifications ne sont pas activées sur ce téléphone.';
    couper.hidden = !actif;
    ok.textContent = actif ? 'Enregistrer' : 'Activer les notifications';
    dlg.showModal();
  };
  bouton.addEventListener('click', ouvrir);
  dlg.querySelector('#nc-fermer')!.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  const desactiver = async () => {
    const reg = (await navigator.serviceWorker.getRegistration(url('/'))) || (await navigator.serviceWorker.ready);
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
    const sujets = Object.fromEntries(cases().map((i) => [i.dataset.sujet, i.checked])) as Sujets;
    ok.disabled = true;
    try {
      if (!Object.values(sujets).some(Boolean)) {
        if (actif) await desactiver();
        dlg.close();
        bulle(bouton, 'Aucun choix coché : ce téléphone ne recevra pas de notifications.');
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') { dlg.close(); bulle(bouton, 'Notifications refusées : autorisez-les dans les réglages du téléphone.'); return; }
      const reg = (await navigator.serviceWorker.getRegistration(url('/'))) || (await navigator.serviceWorker.ready);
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

// Messages à valider : une feuille en bas de l'écran, à fermer seulement par « J'ai lu »
async function aValider(dlg: HTMLDialogElement) {
  let l: Msg[] = [];
  try {
    const d = await (await fetch(url('/membre/api/messages'), { credentials: 'same-origin', cache: 'no-store' })).json();
    const deja = new Set(lus());
    l = (d.messages || []).filter((m: Msg) => m.valider && !deja.has(m.id)).sort((a: Msg, b: Msg) => a.id - b.id);
  } catch { return; }
  if (!l.length) return;
  let i = 0;
  const corps = dlg.querySelector<HTMLElement>('.mc-corps')!;
  const montrer = () => {
    const m = l[i];
    corps.innerHTML = `<span class="mc-tag">Message du club</span><h3>${esc(majuscule(m.titre))}</h3>${m.texte ? `<p>${esc(majuscule(m.texte)).replace(/\n/g, '<br>')}</p>` : ''}`
      + `<small>${m.auteur ? esc(m.auteur) + ' · ' : ''}${quand(m.date)}</small>${l.length > 1 ? `<small class="mc-n">${i + 1} message${''} sur ${l.length}</small>` : ''}`;
  };
  dlg.addEventListener('cancel', (e) => e.preventDefault()); // pas de fermeture par la touche Échap / retour
  dlg.querySelector('#mc-lu')!.addEventListener('click', () => {
    marquer(l[i].id);
    if (++i < l.length) montrer(); else dlg.close();
  });
  montrer();
  dlg.showModal();
}

// Pastille sur l'icône de l'appli (nombre de notifications reçues) : effacée dès que l'appli est ouverte
function effacerPastille() {
  if (document.visibilityState !== 'visible') return;
  try { (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {}); } catch { /* sans pastille */ }
}

export function messagesClub() {
  effacerPastille();
  document.addEventListener('visibilitychange', effacerPastille);
  const b = document.getElementById('btn-notif') as HTMLButtonElement | null;
  if (b) cloche(b);
  const dlg = document.getElementById('msg-club') as HTMLDialogElement | null;
  if (dlg) aValider(dlg);
}

// Première lettre en majuscule (titre et texte)
function majuscule(t: string) { return t.replace(/^\s*\p{L}/u, (c) => c.toUpperCase()); }
