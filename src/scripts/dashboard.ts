// Tableau de bord TV du club : quatre écrans en alternance (Accueil, Réservations, Météo, Radar et satellite).
// La scène est dessinée en 1920 × 1080 puis mise à l'échelle de l'écran. Données : /dashboard/api/donnees (chaque minute).
import { simulation, maaSimules, lvpSimule, etiquetteSimulation } from '../lib/simulation-alertes';
import { ephemeride, heureLocale, type Ephemeride } from '../lib/soleil';
import { rendreVent, lireMesure, ligneTemperature, type Obs } from '../lib/vent';
import { trierNotam, ligneNotam, notamIndispo, sourceNotam, NOTAM_INFO, NOTAM_VIDE, type Notam, type Provenance } from '../lib/notam';
import { rendreGivrage, diagrammeGivrage, legendeGivrage, type Givrage } from '../lib/givrage';
import { rendreAltitude, categorie, vfrSpecial, pastilleVfrSpecial, RAPPEL_VFR_SPECIAL } from '../lib/aero';
import { wintem, fronts, heureFronts, heureEch, NIVEAUX, CSS_CARTES, type Cartes } from '../lib/cartes';
import { VentAnime, legendeVent, CSS_VENT } from '../lib/vent-anime';
import { rendreVoisinsBruts } from '../lib/brut';
import { court, nomCourt, quiResa as quiResaNoms, typeVol } from '../lib/noms-resa';

/* ------------------------------------------------------------------ */
/* Types des données renvoyées par /dashboard/api/donnees              */
/* ------------------------------------------------------------------ */
interface Resa { id?: number; debut: string; fin: string; pilote: string | null; instructeur: string | null; type: string | null; duree?: number | null }
interface Indispo { debut: string; fin: string; motif: string }
interface Avion {
  immat: string; potentiel: number | null; tolerance: number; dernierVol: string | null;
  occupe?: { debut: string; fin: string }[];
  dernier?: { debut: string; fin: string; temps: string | null; pilote?: string | null; instructeur?: string | null } | null;
  enCours: Resa | null; prochaine: Resa | null; indispo: Indispo | null; jour?: Resa[]; indispos?: Indispo[];
  enVol?: { depuis: string } | null; volsJour?: { debut: string; fin: string | null; temps: string | null }[];
}
interface Creneau { debut: string; fin: string; texte: string | null; type: string | null; pilote: string | null; avion: string | null; flottant: boolean; indispo?: boolean }
interface Instructeur { nom: string; code?: string | null; fe?: boolean; creneaux: Creneau[] }
interface Nuage { type: string; hauteur: number | null; cb: string | null }
interface Cond { regles: string | null; ventDir: number | 'VRB' | null; ventForce: number | null; rafales: number | null; ventVar?: [number, number] | null; visibilite: number | 'CAVOK' | null; nuages: Nuage[]; temps: { code: string; texte: string }[] }
interface Metar extends Cond { raw: string; heure: string | null; temperature: number | null; rosee: number | null; qnh: number | null }
interface Periode extends Cond { type: string; probabilite: number | null; debut: string | null; fin: string | null; raw: string }
interface Taf { raw: string; heure: string | null; periodes: Periode[] }
interface Maa { id: string; numero: string | null; motif: string | null; debut: string | null; fin: string | null; phen?: string | null }
interface Histo { t: string; vent: number | null; rafales: number | null; dir: number | null; plafond: number | null }
interface Donnees {
  ok: boolean; maj: string;
  flotte: { ok: boolean; avions: Avion[]; instructeurs?: Instructeur[] } | null;
  maa: Maa[] | null; lvp?: { actif: boolean; type?: string; depuis?: string } | null; metar: Metar | null; taf: Taf | null;
  notam: ({ ok: boolean; raison?: string; notam?: Notam[]; sup?: Notam[] } & Provenance) | null;
  historique: Histo[] | null;
  vigilance?: { maj: string | null; departements: { id: string; nom: string; couleur: number; phenomenes: { phenomene: string; couleur: number; debut: string; fin: string }[] }[] } | null;
  meteofrance?: boolean; meteofranceExpire?: string | null;
  messages?: { id: number; titre: string; texte?: string; auteur?: string; date: string; important?: boolean }[] | null;
  qdj?: { id: number; theme: string; question: string; jour: string } | null;
  ecransTv?: { durees: number[]; tourNotam: boolean } | null; // réglés dans l'admin (/membre/ecrans-tv/)
  voisins?: { id: string; nom: string; raw: string; obs?: string }[] | null;
  altitude?: { heures: string[]; niveaux: { nom: string; dir: number[]; ff: number[]; t: number[] }[] } | null;
  givrage?: Givrage | null;
  cartes?: Cartes | null;
}

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const L = (cls: string, t: string) => `<span class="l ${cls}">${esc(t)}</span>`;
const p2 = (n: number) => String(n).padStart(2, '0');
const hm = (m: number) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
const hhmm = (min: number) => { const a = Math.abs(min); return `${min < 0 ? '-' : ''}${p2(Math.floor(a / 60))}:${p2(a % 60)}`; };
const duree = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${p2(min % 60)}`);
const jourParis = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).replace(/-/g, '');
const minutesParis = (d: Date) => { const [h, m] = heureLocale(d).split(':').map(Number); return h * 60 + m; };
// « AAAAMMJJHHmm » (heure de Paris, format Aerogest)
const agH = (s: string) => `${s.slice(8, 10)}:${s.slice(10, 12)}`;
const jm = (s: string): [string, number] => [s.slice(0, 8), +s.slice(8, 10) * 60 + +s.slice(10, 12)];
const dateJ = (j: string) => new Date(Date.UTC(+j.slice(0, 4), +j.slice(4, 6) - 1, +j.slice(6, 8), 12));
function jourTxt(j: string) {
  if (j === jourParis(new Date())) return 'Aujourd’hui';
  if (j === jourParis(new Date(Date.now() + 86400000))) return 'Demain';
  const t = dateJ(j).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const INS = () => D?.flotte?.instructeurs ?? [];
const courtQ = (n: string | null | undefined) => nomCourt(n, INS());
const quiResa = (r: { pilote?: string | null; instructeur?: string | null; type?: string | null }) => quiResaNoms(r, INS(), false);
const utc = (iso: string | null) => (iso ? new Date(iso) : null);
const hUtc = (d: Date) => `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
const jmLoc = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Paris' });
const hLoc = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const jmUtc = (d: Date) => `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}`;
const nb = (n: number) => n.toLocaleString('fr-FR').replace(/\u202f|\u00a0|\s/g, '\u00a0');

let D: Donnees | null = null;
let modeles: Record<string, string> = {};

/* ------------------------------------------------------------------ */
/* Horloge, soleil                                                     */
/* ------------------------------------------------------------------ */
function horloge() {
  const n = new Date();
  const local = heureLocale(n);
  const u = `${p2(n.getUTCHours())}:${p2(n.getUTCMinutes())}`;
  document.querySelectorAll('[data-h="local"]').forEach((e) => { e.textContent = local; });
  document.querySelectorAll('[data-h="utc"]').forEach((e) => { e.textContent = u; });
  const date = n.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  document.querySelectorAll('[data-h="date"]').forEach((e) => { e.textContent = date.charAt(0).toUpperCase() + date.slice(1); });
}

// Frise du soleil sur 24 h (heure locale), avec la barre du direct
function soleil() {
  const n = new Date();
  const e = ephemeride(n);
  if (!e) return;
  const mn = (d: Date | null) => (d ? minutesParis(d) : null);
  const aube = mn(e.aubeCivile) ?? mn(e.jourAero)! - 30;
  const crep = mn(e.crepuscule) ?? mn(e.nuitAero)! + 30;
  const P = (m: number) => Math.max(0, Math.min(100, (m / 1440) * 100));
  const seg = (a: number, b: number, c: string) => `<span class="seg ${c}" style="left:${P(a).toFixed(2)}%;width:${(P(b) - P(a)).toFixed(2)}%"></span>`;
  const lever = mn(e.lever)!, coucher = mn(e.coucher)!, ja = mn(e.jourAero)!, na = mn(e.nuitAero)!;
  const now = minutesParis(n);
  const barre = `<div class="sfw"><span class="nowl" style="left:${P(now).toFixed(2)}%">${heureLocale(n)}</span><div class="sf"><span class="nn" style="left:0;width:${P(aube).toFixed(2)}%"></span><span class="nn" style="left:${P(crep).toFixed(2)}%;right:0"></span>`
    + seg(aube, lever, 'civ') + seg(lever, coucher, 'day') + seg(coucher, crep, 'civ2')
    + `<span class="past" style="width:${P(now).toFixed(2)}%"></span><span class="ae" style="left:${P(ja).toFixed(2)}%;width:${(P(na) - P(ja)).toFixed(2)}%"></span>`
    + `<span class="now" style="left:${P(now).toFixed(2)}%"></span></div></div>`;
  let ax = '<div class="sx">';
  for (let h = 0; h <= 24; h += 2) ax += `<i style="left:${P(h * 60).toFixed(2)}%${h === 0 ? ';transform:none' : h === 24 ? ';transform:translateX(-100%)' : ''}">${p2(h)}h</i>`;
  ax += '</div>';
  const t = (d: Date | null) => (d ? heureLocale(d) : '—');
  const sv = `<div class="sv"><div class="ac"><small>Aube civile</small><b>${t(e.aubeCivile)}</b></div><div class="ae"><small>Jour aéro.</small><b>${t(e.jourAero)}</b></div><div><small>Lever</small><b>${t(e.lever)}</b></div>`
    + `<div><small>Coucher</small><b>${t(e.coucher)}</b></div><div class="ae"><small>Nuit aéro.</small><b>${t(e.nuitAero)}</b></div><div class="ac"><small>Crépusc. civil</small><b>${t(e.crepuscule)}</b></div></div>`;
  const lg = '<span class="r lg2"><span><i style="background:#3d6fc4"></i>Jour</span><span><i style="background:linear-gradient(90deg,var(--civ1),var(--civ2))"></i>Crépuscule civil</span><span><i style="border:2px solid var(--cren)"></i>Jour aéronautique</span><span><i style="background:repeating-linear-gradient(135deg,rgba(143,166,255,.6) 0 3px,transparent 3px 6px)"></i>Nuit</span></span>';
  $('soleil').innerHTML = `<h2>Jour et nuit civils et aéro ${lg}</h2>${barre}${ax}${sv}`;
}

// Thème clair pendant le jour civil, sombre la nuit. Forçage : ?theme=clair|sombre dans l'adresse,
// ou le petit bouton en bas (auto → jour → nuit), mémorisé sur cet écran
const themeUrl = new URLSearchParams(location.search).get('theme');
const MODES = ['auto', 'clair', 'sombre'] as const;
const NOMS_MODE = { auto: 'automatique (jour / nuit selon le soleil)', clair: 'jour forcé', sombre: 'nuit forcée' };
let modeTheme: (typeof MODES)[number] = (() => { try { const m = localStorage.getItem('tv-theme'); return MODES.includes(m as never) ? (m as never) : 'auto'; } catch { return 'auto'; } })();
function theme() {
  const n = new Date();
  const e = ephemeride(n);
  const force = themeUrl || (modeTheme !== 'auto' ? modeTheme : null);
  const clair = force ? force === 'clair' : !!(e?.aubeCivile && e?.crepuscule && n >= e.aubeCivile && n < e.crepuscule);
  document.documentElement.dataset.theme = clair ? 'clair' : 'sombre';
  const b = document.getElementById('mode-theme');
  if (b) { b.dataset.mode = modeTheme; b.title = `Thème : ${NOMS_MODE[modeTheme]}`; b.setAttribute("aria-label", b.title); }
}
function changerTheme() {
  modeTheme = MODES[(MODES.indexOf(modeTheme) + 1) % MODES.length];
  try { localStorage.setItem('tv-theme', modeTheme); } catch { /* stockage indisponible : le choix vaut jusqu'au rechargement */ }
  theme();
}

/* ------------------------------------------------------------------ */
/* 1. Accueil : cartes de la flotte, NOTAM, SUP AIP                    */
/* ------------------------------------------------------------------ */
function triAvions(l: Avion[]) {
  return [...l].sort((x, y) => (x.indispo ? 1 : 0) - (y.indispo ? 1 : 0) || (x.indispo && y.indispo ? x.indispo.fin.localeCompare(y.indispo.fin) : 0));
}

// Prochain créneau libre d'au moins 30 min dans le jour aéronautique, sur 7 jours : [jour, début, fin] en minutes
function dispo(occupe: { debut: string; fin: string }[]): [string, number, number] | null {
  const maint = new Date();
  const [aujJ, aujM] = [jourParis(maint), minutesParis(maint)];
  for (let i = 0; i < 7; i++) {
    const d = new Date(maint.getTime() + i * 86400000);
    const e = ephemeride(d);
    if (!e) continue;
    const j = jourParis(d);
    let debut = Math.max(minutesParis(e.jourAero), j === aujJ ? aujM : 0);
    const fin = minutesParis(e.nuitAero);
    const pris = occupe.map((o) => {
      const [dj, dm] = jm(o.debut); const [fj, fm] = jm(o.fin);
      if (fj < j || dj > j) return null;
      return [dj < j ? 0 : dm, fj > j ? 1440 : fm] as [number, number];
    }).filter(Boolean).sort((x, y) => x![0] - y![0]) as [number, number][];
    for (const [pd, pf] of pris) {
      if (pd - debut >= 30 && debut < fin) return [j, debut, Math.min(pd, fin)];
      debut = Math.max(debut, pf);
    }
    if (fin - debut >= 30) return [j, debut, fin];
  }
  return null;
}

// Carte compacte : immatriculation, potentiel, état. Même structure pour tous les avions (cartes alignées).
function carte(a: Avion) {
  const hs = a.indispo;
  const pot = a.potentiel;
  const niv = hs ? 'off' : pot == null ? 'off' : pot < 120 ? 'bad' : pot <= 300 ? 'warn' : 'ok';
  const part = pot == null ? 0 : pot <= 0 ? 1 : Math.min(1, pot / 3000);
  const ring = `<div class="ring ${niv}"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17"/><circle class="arc" cx="20" cy="20" r="17" stroke-dasharray="${(part * 106.8).toFixed(1)} 107"/></svg><div><b>${pot == null ? '—' : hhmm(pot)}</b><small>${pot != null && pot <= 0 ? 'visite dépassée' : 'avant visite'}</small></div></div>`;
  let etat: [string, string], sous = '';
  if (hs) {
    const motif = hs.motif.trim().replace(/^./, (c) => c.toUpperCase());
    etat = ['p-bad', motif && motif.length <= 18 ? motif : 'Maintenance'];
  } else if (a.enVol) {
    etat = ['p-vol', 'En vol'];
    sous = `depuis ${agH(a.enVol.depuis)}`;
  } else if (a.enCours) {
    etat = ['p-busy', 'Réservé'];
    sous = `jusqu’à ${agH(a.enCours.fin)}`;
  } else etat = ['p-ok', 'Disponible'];
  return `<article class="av${hs ? ' hs' : ''}"><div class="av-t"><b>${esc(a.immat)}</b><small>${esc(modeles[a.immat] || '\u00a0')}</small></div>${ring}`
    + `<span class="pill ${etat[0]}">${esc(etat[1])}</span><span class="av-n">${esc(sous)}</span></article>`;
}

// Tableau d'activité : réservation en cours ou prochaine, prochaine dispo de plus de 30 min, dernier vol
// Tableau d'activité : une ligne par avion, l'état actuel en pastille, puis la prochaine réservation et le dernier vol.
// Le jour (« demain », « ven. 27/11 ») passe AVANT l'heure, dans une petite étiquette, pour se lire d'un coup d'œil.
// Mini calendrier : en-tête bleu aujourd'hui, bleu clair demain, gris ensuite ; le mois toujours en petit sous le chiffre
function cal(j: string) {
  const d = dateJ(j), auj = jourParis(new Date()), dem = jourParis(new Date(Date.now() + 86400000)), hier = jourParis(new Date(Date.now() - 86400000));
  const kj = j === auj ? 'j0' : j === dem ? 'j1' : 'j2';
  const wd = j === auj ? 'Auj.' : j === dem ? 'Demain' : j === hier ? 'Hier' : d.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  const mois = `<em>${d.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' })}</em>`;
  return `<span class="cal ${kj}"><i>${esc(wd)}</i><b>${d.getUTCDate()}</b>${mois}</span>`;
}
function activite(l: Avion[]) {
  const quiC = quiResa;
  const cell = (cls: string, t: string, sous = '') => `<div class="ac ${cls}"><b>${t}</b>${sous ? `<small>${esc(sous)}</small>` : ''}</div>`;
  let h = '<div class="act"><div class="ar th"><span>Avion</span><span>Prochaine réservation</span><span>Dernier vol</span></div>';
  for (const a of l) {
    const [k, etat] = a.indispo ? ['m', 'Maintenance'] : a.enVol ? ['v', 'En vol'] : a.enCours ? ['r', 'Réservé'] : ['l', 'Disponible'];
    let resa: string;
    if (a.indispo) resa = `<div class="ac mt vb">${cal(a.indispo.fin.slice(0, 8))}<div><b>Retour prévu</b><small>Maintenance</small></div></div>`;
    else if (a.enCours) { const qui = ['En cours', quiC(a.enCours)].filter(Boolean).join(' · '); resa = `<div class="ac rs vb">${cal(a.enCours.debut.slice(0, 8))}<div><b>${agH(a.enCours.debut)} → ${agH(a.enCours.fin)}</b><small>${esc(qui)}</small></div></div>`; }
    else if (a.prochaine) {
      const qui = quiC(a.prochaine);
      resa = `<div class="ac rs vb">${cal(a.prochaine.debut.slice(0, 8))}<div><b>${agH(a.prochaine.debut)} → ${agH(a.prochaine.fin)}</b>${qui ? `<small>${esc(qui)}</small>` : ''}</div></div>`;
    }
    else resa = cell('rs vide', 'Aucune sur 7 jours');
    let der: string;
    // Dernier vol : même mini calendrier que les réservations
    if (a.dernier) { const sous = [quiC(a.dernier), a.dernier.temps].filter(Boolean).join(' · '); der = `<div class="ac dv vb">${cal(a.dernier.fin.slice(0, 8))}<div><b>${agH(a.dernier.debut)} → ${agH(a.dernier.fin)}</b>${sous ? `<small>${esc(sous)}</small>` : ''}</div></div>`; }
    else if (a.dernierVol) { const m = a.dernierVol.match(/^(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d:\d\d)/); der = m ? `<div class="ac dv vb">${cal(`${m[3]}${m[2]}${m[1]}`)}<div><b>${m[4]}</b></div></div>` : cell('dv', esc(a.dernierVol)); }
    else der = cell('dv vide', '—');
    h += `<div class="ar k-${k}"><div class="ai"><span class="im">${esc(a.immat)}</span><span class="et">${etat}</span></div>${resa}${der}</div>`;
  }
  return h + '</div>';
}

function notams() {
  const n = D?.notam;
  const vide = (t: string) => `<p class="vide">${t}</p>`;
  if (!n || !n.ok) {
    $('notam').innerHTML = vide(notamIndispo(n?.raison)); $('notam-info').textContent = '';
    return;
  }
  const l = trierNotam(n.notam);
  $('notam-info').textContent = `${l.length} en vigueur · ${n.secours ? sourceNotam(n) : NOTAM_INFO}`;
  // Liste complète ; si elle dépasse le cadre, elle défile en boucle (copie à la suite, environ 25 px par seconde)
  const html = l.map((x) => ligneNotam(x)).join('');
  const boite = $('notam');
  if (!l.length) { boite.innerHTML = vide(NOTAM_VIDE); return; }
  if (boite.dataset.html === html && boite.dataset.ok) return;
  boite.dataset.html = html;
  defileNotam();
}
// À faire quand l'écran est visible (sinon la hauteur mesurée est nulle)
function defileNotam() { defiler($('notam'), false); }
function defiler(boite: HTMLElement, repere = true) {
  const html = boite.dataset.html;
  if (!html || !boite.offsetParent) { delete boite.dataset.ok; return; }
  boite.innerHTML = `<div>${html}</div>`;
  const liste = boite.firstElementChild as HTMLElement;
  const h = liste.offsetHeight;
  // NOTAM : hauteur occupée par les NOTAM actifs (en tête de liste), pour les relire une 2e fois avant de changer d'écran
  const actifs = [...liste.querySelectorAll<HTMLElement>('.n')].filter((e) => e.querySelector('.actif:not(.hors)'));
  const hActifs = actifs.length ? actifs[actifs.length - 1].offsetTop + actifs[actifs.length - 1].offsetHeight - liste.offsetTop : 0;
  // Liste en boucle : un repère « retour au début » marque la jonction entre la fin et le début (NOTAM : le trait sous le dernier NOTAM suffit)
  const fin = repere ? '<div class="boucle"><span>retour au début</span></div>' : '';
  // Défile seulement si la liste dépasse vraiment la hauteur du cadre
  if (h > boite.clientHeight + 2) {
    boite.innerHTML = `<div class="def" style="--duree:${Math.round(h / 25)}s"><div>${html}${fin}</div><div>${html}${fin}</div></div>`;
    // Durée d'un tour complet (pour laisser l'écran d'accueil le temps de tout faire défiler)
    boite.dataset.tour = String(Math.round(h / 25));
    boite.dataset.actifs = String(Math.round(hActifs / 25));
  } else { delete boite.dataset.tour; delete boite.dataset.actifs; }
  boite.dataset.ok = '1';
}

function accueil() {
  soleil();
  messagesClub();
  questionJour();
  notams();
}

// Question du jour : sans réponse, en bas de la colonne des messages (liste gérée dans /membre/questions-du-jour/).
// Espace insécable devant « ? », « : » (typographie française) pour ne jamais laisser la ponctuation seule en début de ligne.
function questionJour() {
  const q = D?.qdj;
  const b = $('qdj');
  b.hidden = !q;
  if (!q) return;
  const ins = (t: string) => esc(t).replace(/ ([?:!;])/g, '\u00a0$1').replace(/(\d) (\d{3})/g, '$1\u00a0$2');
  const html = `<div class="qd-t">Question du jour</div><div class="qd-q">${ins(q.question)}</div>${q.theme ? `<div class="qd-th">${esc(q.theme)}</div>` : ''}`;
  if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; }
}

// Messages du club : publiés depuis l'espace membre (admin), les plus récents d'abord, « important » en jaune
// Première lettre en majuscule (titre et texte des messages du club)
const majuscule = (t: string) => t.replace(/^\s*\p{L}/u, (c) => c.toUpperCase());
function messagesClub() {
  const l = D?.messages ?? [];
  $('msg-info').textContent = l.length ? `${l.length} message${l.length > 1 ? 's' : ''}` : '';
  // Sans message, le cadre disparaît et les NOTAM prennent toute la largeur
  const r3 = $('messages').closest('.r3') as HTMLElement;
  if (r3.classList.contains('sans-msg') !== !l.length) { r3.classList.toggle('sans-msg', !l.length); delete $('notam').dataset.ok; if (ecran === 0) defileNotam(); }
  if (!l.length) { $('messages').innerHTML = ''; return; }
  const quand = (iso: string) => { const d = new Date(iso); const j = jourParis(d); return `${j === jourParis(new Date()) ? 'Aujourd’hui' : jourTxt(j)} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`; };
  $('messages').innerHTML = l.map((m) => `<div class="mc${m.important ? ' imp' : ''}"><b>${esc(majuscule(m.titre))}</b>${m.texte ? `<p>${esc(majuscule(m.texte))}</p>` : ''}<small>${[m.auteur, quand(m.date)].filter(Boolean).map(esc).join(' · ')}</small></div>`).join('');
}

function flotteEcran() {
  const av = D?.flotte?.avions;
  const c = $('cartes');
  if (!av?.length) { c.innerHTML = '<p class="vide">Données Aerogest indisponibles pour le moment.</p>'; $('activite').innerHTML = ''; }
  else {
    const l = triAvions(av);
    // Jusqu'à 7 cartes sur une ligne ; avec moins d'avions, les cartes s'élargissent
    c.style.gridTemplateColumns = `repeat(${Math.min(l.length, 7)}, minmax(0, 1fr))`;
    c.innerHTML = l.map(carte).join('');
    $('activite').innerHTML = activite(l);
    const act = $('activite').firstElementChild as HTMLElement | null;
    if (act) act.style.gridTemplateRows = `auto repeat(${l.length}, minmax(0, 1fr))`;
  }
}

/* ------------------------------------------------------------------ */
/* 5. Cartes aéro : fronts (DWD), WINTEM du club, vents en altitude, METAR voisins */
/* ------------------------------------------------------------------ */
const CARTE_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/></svg>';
// WINTEM animée : heure par heure (de maintenant à +8 h), puis niveau suivant (FL020, FL050, FL100).
// Une image toutes les 1,1 s, la dernière heure tenue une image de plus ; l'écran dure le temps des trois niveaux.
const PAS_ANIM = 1100;
// WINTEM : rond jaune seul au centre (comme satellite et radar)
const LFOB_REPERE = '<div class="lfob"><i></i></div>';
let animFl = 0, animH = 0, animMinuterie = 0, frontsAffiches = '';
let va: VentAnime | null = null;
function cartesAero() {
  const c = D?.cartes;
  const vide = (t: string) => `<div class="ca-vide">${CARTE_IC}${t}</div>`;
  const indispo = 'Carte indisponible pour le moment';
  // Panneau de gauche : carte des fronts du DWD (isobares et fronts au sol), rechargée seulement à une nouvelle analyse
  if (c?.fronts) {
    if (frontsAffiches !== c.fronts) { $('temsi').innerHTML = fronts('/dashboard/api/fronts', c.fronts); /* pas de repère LFOB : la carte des fronts n'est pas toujours cadrée pareil */ frontsAffiches = c.fronts; }
    $('temsi-h').textContent = `analyse ${heureFronts(c.fronts)} · DWD`;
  } else { $('temsi').innerHTML = vide(indispo); $('temsi-h').textContent = ''; frontsAffiches = ''; }
  imageWintem();
  altitude();
  voisins();
}
function imageWintem() {
  const g = D?.cartes?.grille;
  if (!g?.heures?.length) { va?.arreter(); va = null; $('wintem').innerHTML = `<div class="ca-vide">${CARTE_IC}Carte indisponible pour le moment</div>`; $('wintem-h').textContent = 'vent et température · FL020 à FL100'; return; }
  const h = Math.min(animH, g.heures.length - 1), n = animFl % NIVEAUX.length;
  const repere = `<div class="ca-rep"><div class="ca-fl">${NIVEAUX.map((y, i) => `<span class="${i === n ? 'on' : ''}">${y}</span>`).join('')}</div>`
    + `<div class="ca-h">${g.heures.map((t, i) => `<i class="${i === h ? 'on' : i < h ? 'fait' : ''}">${i === h ? `${t.slice(11, 13)} h` : ''}</i>`).join('')}</div></div>`;
  // Carte animée façon Windy (src/lib/vent-anime.ts) : fond coloré + traits qui suivent le vent, barbules par-dessus.
  // Le cadre est construit une fois ; ensuite seuls le repère, le fond et les barbules changent (l'animation continue).
  if (!va || !$('wintem').contains(va.el)) {
    va?.arreter();
    $('wintem').innerHTML = '<div class="ca-rep"></div><div></div>' + LFOB_REPERE;
    va = new VentAnime($('wintem').children[1] as HTMLElement);
    if (animMinuterie) va.demarrer();
  }
  const theme = document.documentElement.dataset.theme === 'clair' ? 'jour' : 'nuit';
  ($('wintem').firstElementChild as HTMLElement).outerHTML = repere;
  va.montrer(g, h, n, (e, k) => wintem(g, e, k), theme);
  if ($('wintem-lg').dataset.theme !== theme) { $('wintem-lg').innerHTML = legendeVent(theme) + '<span>AROME via Open-Meteo</span>'; $('wintem-lg').dataset.theme = theme; }
  $('wintem-h').textContent = `${NIVEAUX[n]} · prévision ${heureEch(g, h)} · kt`;
}
function animerWintem(depart: boolean) {
  clearInterval(animMinuterie);
  animMinuterie = 0;
  if (!depart) { va?.arreter(); return; } // traits arrêtés hors de l'écran des cartes : rien ne tourne pour rien
  animFl = 0; animH = 0;
  imageWintem();
  va?.demarrer();
  animMinuterie = window.setInterval(() => {
    const nb = D?.cartes?.grille?.heures?.length ?? 1;
    if (++animH > nb) { animH = 0; animFl = (animFl + 1) % NIVEAUX.length; } // la dernière heure reste une image de plus
    imageWintem();
  }, PAS_ANIM);
}
{ const st = document.createElement('style'); st.textContent = CSS_CARTES + CSS_VENT; document.head.append(st); }

function altitude() {
  const a = D?.altitude;
  $('altitude').innerHTML = a?.niveaux?.length ? rendreAltitude(a) : '<p class="vide">Prévision indisponible pour le moment.</p>';
}

// 6. Givrage carburateur : tableau heure par heure (terrain, 2000, 5000, 10000 ft) et diagramme du moment
function givrage() {
  const g = D?.givrage;
  if (!g?.heures?.length) { $('givrage').innerHTML = '<p class="vide">Prévision indisponible pour le moment.</p>'; $('giv-diag').innerHTML = ''; return; }
  $('givrage').innerHTML = rendreGivrage(g, D?.metar);
  $('giv-diag').innerHTML = diagrammeGivrage(g, D?.metar, 0);
  if (!$('giv-lg').innerHTML) $('giv-lg').innerHTML = legendeGivrage();
  const m = D?.metar?.heure ? new Date(D.metar.heure) : null;
  $('gd-h').textContent = m ? `maintenant · METAR ${p2(m.getUTCHours())}${p2(m.getUTCMinutes())} UTC` : 'maintenant';
}

function voisins() {
  const l = D?.voisins ?? [];
  if (!l.length) { $('voisins').innerHTML = '<p class="vide">METAR indisponibles pour le moment.</p>'; return; }
  // Si la liste dépasse le cadre, elle défile en boucle comme les NOTAM
  const html = rendreVoisinsBruts(l);
  const boite = $('voisins');
  if (boite.dataset.html === html && boite.dataset.ok) return;
  boite.dataset.html = html;
  if (ecran === 4) defiler(boite); else boite.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* 2. Réservations : frise de la journée, instructeurs, listes         */
/* ------------------------------------------------------------------ */
const classeType = (t: string | null) => (/instr|double|école|ecole|lâcher|lacher|formation/i.test(t || '') ? 'ins' : /bapt|découv|decouv|club|initiation/i.test(t || '') ? 'clu' : '');

function reservations() {
  const n = new Date();
  const auj = jourParis(n);
  const now = minutesParis(n);
  const e = ephemeride(n) as Ephemeride;
  const ja = minutesParis(e.jourAero), na = minutesParis(e.nuitAero);
  const avions = triAvions(D?.flotte?.avions ?? []);
  // Instructeurs : seulement ceux qui ont un vol ou une présence aujourd'hui sur Aerogest
  const instr = (D?.flotte?.instructeurs ?? []).map((i) => ({ ...i, creneaux: i.creneaux.filter((c) => String(c.debut).slice(0, 8) <= auj && String(c.fin).slice(0, 8) >= auj) })).filter((i) => i.creneaux.some((c) => !c.indispo)); // indisponible toute la journée (aucune dispo ni vol) : ligne masquée
  const duJour = (j: string) => avions.flatMap((a) => (a.jour ?? []).filter((r) => r.debut.slice(0, 8) === j).map((r) => ({ ...r, immat: a.immat })))
    .sort((x, y) => x.debut.localeCompare(y.debut));
  const jour = duJour(auj);
  // Bornes de la frise : jour aéronautique, élargi aux réservations
  const mins = (s: string, j: string) => { const [dj, m] = jm(s); return dj < j ? 0 : dj > j ? 1440 : m; };
  let d0 = Math.floor(ja / 60) * 60, d1 = Math.ceil(na / 60) * 60;
  for (const r of jour) { d0 = Math.min(d0, Math.floor(mins(r.debut, auj) / 60) * 60); d1 = Math.max(d1, Math.ceil(mins(r.fin, auj) / 60) * 60); }
  const P = (m: number) => Math.max(0, Math.min(100, ((m - d0) / (d1 - d0)) * 100));
  const fond = () => {
    let g = '';
    // Traits tous les quarts d'heure (comme Aerogest) : heure > demi-heure > quart
    for (let m = d0 + 15; m < d1; m += 15) g += `<span class="g${m % 60 === 0 ? ' h' : m % 30 === 0 ? ' d' : ''}" style="left:${P(m)}%"></span>`;
    g += `<span class="nuit" style="left:0;width:${P(ja)}%"></span><span class="nuit" style="left:${P(na)}%;right:0"></span>`;
    g += `<span class="lim" style="left:${P(ja)}%"></span><span class="lim" style="left:${P(na)}%"></span>`;
    if (now > d0) g += `<span class="passe" style="width:${P(now)}%"></span>`;
    if (now >= d0 && now <= d1) g += `<span class="now" style="left:${P(now)}%"></span>`;
    return g;
  };
  const barre = (a: number, b: number, cls: string, t: string, ...s: string[]) => `<div class="rz ${cls}" style="left:${P(a)}%;width:${Math.max(0.6, P(b) - P(a))}%"><b>${esc(t)}</b>${s.filter(Boolean).map((x) => `<small>${esc(x)}</small>`).join('')}</div>`;
  const nbI = instr.length;
  const hA = Math.max(46, Math.min(130, Math.floor((750 - (nbI ? nbI * 74 + 20 : 0)) / Math.max(1, avions.length)) - 10));
  let html = '<div class="tl"><span></span><div class="hrs">';
  for (let h = d0; h <= d1; h += 60) html += `<i style="left:${P(h)}%">${p2(h / 60)}h</i>`;
  html += '</div><span></span><div class="lims">'
    + `<em style="left:${P(ja)}%">Jour aéro. ${heureLocale(e.jourAero)}</em><em class="fin" style="left:${P(na)}%">Nuit aéro. ${heureLocale(e.nuitAero)}</em></div>`;
  for (const a of avions) {
    let b = '';
    for (const x of (a.indispos ?? []).filter((x) => x.debut.slice(0, 8) <= auj && x.fin.slice(0, 8) >= auj)) {
      const motif = (x.motif || 'Maintenance').trim().replace(/^./, (c) => c.toUpperCase());
      b += barre(mins(x.debut, auj), mins(x.fin, auj), 'mnt', motif, x.fin.slice(0, 8) > auj ? `jusqu’au ${x.fin.slice(6, 8)}/${x.fin.slice(4, 6)}` : `jusqu’à ${agH(x.fin)}`);
    }
    for (const r of (a.jour ?? []).filter((r) => r.debut.slice(0, 8) === auj)) {
      const pil = courtQ(r.pilote), ins = courtQ(r.instructeur);
      const typ = typeVol(r.type);
      b += barre(mins(r.debut, auj), mins(r.fin, auj), classeType(r.type), pil || r.type || 'Réservé', `${agH(r.debut)} – ${agH(r.fin)}`, ins && ins !== pil ? `avec ${ins}` : typ);
    }
    // Temps réellement volé (départ → arrivée enregistrés dans Aerogest) : bande verte en bas de la ligne
    for (const v of a.volsJour ?? []) {
      const fin = v.fin ? mins(v.fin, auj) : now;
      const dur = Math.max(0, fin - mins(v.debut, auj));
      const t = v.fin ? (dur < 60 ? `${dur} min` : `${Math.floor(dur / 60)} h ${p2(dur % 60)}`) : 'en vol';
      b += `<div class="reel${v.fin ? '' : ' ouvert'}" style="left:${P(mins(v.debut, auj))}%;width:${Math.max(0.4, P(fin) - P(mins(v.debut, auj)))}%"><span>${t}</span></div>`;
    }
    html += `<div class="lab"><b>${esc(a.immat)}</b><small>${esc(modeles[a.immat] || '')}</small></div><div class="trk" style="height:${hA}px">${fond()}${b}</div>`;
  }
  if (nbI) {
    html += '<div class="sep"></div>';
    for (const i of instr) {
      let b = '';
      // Fonds d'abord (indisponible gris, disponible vert), puis les vols par-dessus.
      // Un vol réservé pendant une indisponibilité (Aerogest le hachure) : le gris est coupé à cet endroit
      // et le vol est marqué « pendant une indispo ».
      const vols = i.creneaux.filter((c) => !c.flottant && !c.indispo).map((c) => ({ c, a: mins(c.debut, auj), z: mins(c.fin, auj) }));
      const morceaux = (a: number, z: number) => vols.reduce((r, v) => r.flatMap(([x, y]) => (v.z <= x || v.a >= y ? [[x, y]] : [...(v.a > x ? [[x, v.a]] : []), ...(v.z < y ? [[v.z, y]] : [])])), [[a, z]] as number[][]);
      const ind = i.creneaux.filter((c) => c.indispo).map((c) => [mins(c.debut, auj), mins(c.fin, auj)]);
      for (const c of i.creneaux.filter((x) => x.flottant)) b += barre(mins(c.debut, auj), mins(c.fin, auj), 'pres', 'Disponible', `${agH(c.debut)} – ${agH(c.fin)}`);
      for (const [a0, z0] of ind) {
        for (const [a, z] of morceaux(a0, z0)) {
          if (Math.min(z, d1) - Math.max(a, d0) < 15) continue; // morceau trop court ou hors de la fenêtre affichée
          const h = (m: number) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
          b += z - a < 60 ? barre(a, z, 'ind', '') : barre(a, z, 'ind', 'Indisponible', a < d0 ? `jusqu’à ${h(z)}` : z > d1 ? `dès ${h(a)}` : `${h(a)} – ${h(z)}`);
        }
      }
      for (const { c, a, z } of vols) {
        const conflit = ind.some(([x, y]) => a < y && z > x);
        b += barre(a, z, classeType(c.type) + (conflit ? ' conflit' : ''), court(c.pilote) || c.texte || 'Vol', `${agH(c.debut)} – ${agH(c.fin)}`);
      }
      html += `<div class="lab ins"><b>${esc(court(i.nom))}</b></div><div class="trk ins">${fond()}${b}</div>`;
    }
  }
  html += '</div><div class="leg"><span><i style="background:var(--r1)"></i>Vol</span><span><i style="background:var(--r2)"></i>Instruction</span><span><i style="background:var(--r3)"></i>Club / baptême</span><span><i style="background:#6d7c92"></i>Indisponible</span><span><i style="background:var(--ok)"></i>Temps volé (Aerogest)</span>'
    + (instr.some((i) => i.creneaux.some((c) => c.indispo)) ? '<span><i style="background:color-mix(in srgb,var(--muted) 24%,var(--panel));border:1px solid var(--muted)"></i>Instructeur indisponible</span><span><i style="background:var(--r2);outline:2px solid var(--bad)"></i>Vol pendant une indispo</span>' : '') + (instr.some((i) => i.creneaux.some((c) => c.flottant)) ? '<span><i style="background:rgba(64,201,127,.4)"></i>Instructeur disponible</span>' : '') + '<span><i style="background:repeating-linear-gradient(135deg,rgba(143,166,255,.5) 0 3px,transparent 3px 6px)"></i>Nuit aéronautique</span><span><i style="width:3px;background:var(--warn)"></i>Limite jour / nuit aéro.</span></div>';
  $('timeline').innerHTML = avions.length ? html : '<p class="vide">Données Aerogest indisponibles pour le moment.</p>';
  const enCours = jour.filter((r) => mins(r.debut, auj) <= now && mins(r.fin, auj) > now).length;
  // Vols effectués aujourd'hui (temps volé Aerogest, la bande verte) et leur durée totale, vol en cours compris
  const vols = avions.flatMap((a) => a.volsJour ?? []);
  const total = vols.reduce((t, v) => t + Math.max(0, (v.fin ? mins(v.fin, auj) : now) - mins(v.debut, auj)), 0);
  $('tl-info').textContent = `${vols.length} vol${vols.length > 1 ? 's' : ''} effectué${vols.length > 1 ? 's' : ''} (${Math.floor(total / 60)}:${p2(total % 60)})${enCours ? ` · ${enCours} en cours` : ''} · LT`;

}

/* ------------------------------------------------------------------ */
/* 3. Météo : METAR, vent sur les pistes, TAF, MAA                     */
/* ------------------------------------------------------------------ */
// Décodage aligné sur le Guide aviation Météo-France (METAR / SPECI, TAF, MAA)
const NUAGES: Record<string, string> = { FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuages fragmentés', OVC: 'ciel couvert', VV: 'ciel invisible' };
const PHENO: Record<string, string> = {
  DZ: 'bruine', RA: 'pluie', SN: 'neige', SG: 'neige en grains', PL: 'granules de glace', GR: 'grêle', GS: 'grésil ou neige roulée', UP: 'précipitations inconnues',
  BR: 'brume', FG: 'brouillard', FU: 'fumée', VA: 'cendres volcaniques', DU: 'poussières généralisées', SA: 'sable', HZ: 'brume sèche',
  PO: 'tourbillons de poussière ou de sable', SQ: 'grains', FC: 'nuages en entonnoir (trombe)', SS: 'tempête de sable', DS: 'tempête de poussière', TS: 'orage',
};
const CHASSE: Record<string, string> = { SN: 'chasse-neige', SA: 'chasse-sable', DU: 'chasse-poussière' };
function pheno(code: string) {
  let c = code, suf = '';
  if (/^\/+$/.test(c)) return 'temps présent indisponible';
  if (c === 'NSW') return 'fin des phénomènes significatifs';
  let int = '';
  if (c.startsWith('-')) { int = '-'; c = c.slice(1); } else if (c.startsWith('+')) { int = '+'; c = c.slice(1); }
  if (c.startsWith('VC')) { suf = ' au voisinage'; c = c.slice(2); }
  // Accord de « faible / fort » : averses (pluriel), orage / brouillard / grésil / grains (masculin), sinon féminin
  const pl = /^SH/.test(c), masc = /^(TS|FG|GS|SQ|FC)/.test(c.replace(/^(MI|PR|BC|FZ)/, ''));
  if (int) suf = (int === '-' ? ' faible' : masc ? ' fort' : ' forte') + (pl ? 's' : '') + suf;
  // Chasse-neige / sable / poussière : basse (DR) ou élevée (BL)
  const ch = c.match(/^(DR|BL)(SN|SA|DU)$/);
  if (ch) return `${CHASSE[ch[2]]} ${ch[1] === 'DR' ? 'basse' : 'élevée'}` + suf;
  if (c === 'BCFG') return 'bancs de brouillard' + suf;
  const desc: string[] = [];
  for (const [k, v] of [['MI', 'mince'], ['PR', 'partiel'], ['BC', 'en bancs']] as const) if (c.startsWith(k)) { desc.push(v); c = c.slice(2); }
  // FZFG = brouillard givrant ; FZRA / FZDZ = pluie / bruine se congelant
  if (c.startsWith('FZ')) { c = c.slice(2); desc.push(c.startsWith('FG') ? 'givrant' : 'se congelant'); }
  let pre = '';
  if (c.startsWith('SH')) { pre = 'averses de '; c = c.slice(2); }
  let ts = false;
  if (c.startsWith('TS')) { ts = true; c = c.slice(2); }
  const ph: string[] = [];
  for (let i = 0; i < c.length; i += 2) ph.push(PHENO[c.slice(i, i + 2)] ?? c.slice(i, i + 2));
  const t = (ts ? 'orage' + (ph.length ? ' avec ' : '') : '') + (pre && ph.length ? pre : pre ? 'averses' : '') + ph.join(' et ') + (desc.length ? ' ' + desc.join(' ') : '');
  return (t || code) + suf;
}
const POINTS: Record<string, string> = { N: 'nord', NE: 'nord-est', E: 'est', SE: 'sud-est', S: 'sud', SW: 'sud-ouest', W: 'ouest', NW: 'nord-ouest' };
// Un nuage : « ciel couvert à 500 ft (CB) » ; VV = ciel invisible, avec la visibilité verticale si elle est donnée
const unNuage = (x: Nuage) => (x.type === 'VV'
  ? (x.hauteur != null ? `ciel invisible, visibilité verticale ${nb(x.hauteur)}\u00a0ft` : 'ciel invisible, visibilité verticale non mesurée')
  : `${NUAGES[x.type] ?? x.type}${x.hauteur != null ? ` à ${nb(x.hauteur)}\u00a0ft` : ''}${x.cb ? ` (${x.cb})` : ''}`);
// Ce qui manque à la lecture AVWX, lu directement dans le message brut
function extras(raw: string) {
  const r = ` ${raw} `;
  const vmin = r.match(/\s\d{4}(?:NDV)?\s(\d{4})(N|NE|E|SE|S|SW|W|NW)\s/);
  const rvr = [...r.matchAll(/\sR(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?\/?([UDN])?(?=\s)/g)].map((m) => {
    const val = (pm: string | undefined, v: string) => `${pm === 'P' ? 'plus de ' : pm === 'M' ? 'moins de ' : ''}${nb(Number(v))} ${m[6] ? 'ft' : 'm'}`;
    return `piste ${m[1]} : ${val(m[2], m[3])}${m[5] ? ` à ${val(m[4], m[5])}` : ''}${m[7] === 'U' ? ', en hausse' : m[7] === 'D' ? ', en baisse' : m[7] === 'N' ? ', sans changement' : ''}`;
  });
  const recent = [...r.matchAll(/\sRE([A-Z]{2,8})(?=\s)/g)].map((m) => pheno(m[1]));
  const ws = [...r.matchAll(/\sWS\s(R\d{2}[LCR]?|ALL RWY)(?=\s)/g)].map((m) => (m[1] === 'ALL RWY' ? 'toutes les pistes' : `piste ${m[1].slice(1)}`));
  return {
    vmin: vmin ? `${nb(Number(vmin[1]))}\u00a0m vers le ${POINTS[vmin[2]]}` : null,
    rvr, recent, ws,
    nsc: /\sNSC\s/.test(r), ncd: /\sNCD\s/.test(r), auto: /\sAUTO\s/.test(r), cor: /\sCOR\s/.test(r), amd: /\sAMD\s/.test(r),
  };
}
// Groupe de tendance (METAR) ou groupe d'évolution (TAF) en clair, à partir de ses mots codés
function groupe(code: string) {
  const out: string[] = [];
  const hh = (t: string) => `${t.slice(0, 2)}h${t.slice(2) !== '00' ? t.slice(2) : ''}`;
  for (const w of code.trim().split(/\s+/)) {
    let m;
    if (w === 'NOSIG') out.push('pas de changement significatif prévu dans les 2 h');
    else if (w === 'TEMPO') out.push('temporairement');
    else if (w === 'BECMG') out.push('devenant');
    else if ((m = w.match(/^FM(\d{4})$/))) out.push(`à partir de ${hh(m[1])} UTC`);
    else if ((m = w.match(/^TL(\d{4})$/))) out.push(`jusqu’à ${hh(m[1])} UTC`);
    else if ((m = w.match(/^AT(\d{4})$/))) out.push(`à ${hh(m[1])} UTC`);
    else if ((m = w.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT$/))) out.push(Number(m[2]) === 0 ? 'vent calme' : `vent ${m[1] === 'VRB' ? 'variable' : m[1] + '°'} ${Number(m[2])}\u00a0kt${m[3] ? `, rafales ${Number(m[3])}\u00a0kt` : ''}`);
    else if (/^\d{4}$/.test(w)) out.push(w === '9999' ? 'visibilité ≥\u00a010\u00a0km' : `visibilité ${nb(Number(w))}\u00a0m`);
    else if ((m = w.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/))) out.push(unNuage({ type: m[1], hauteur: /\d/.test(m[2]) ? Number(m[2]) * 100 : null, cb: m[3] || null }));
    else if (w === 'CAVOK') out.push('CAVOK');
    else if (w === 'NSC') out.push('pas de nuage significatif');
    else if (w === 'NSW') out.push('fin des phénomènes significatifs');
    else if (/^[-+]?(VC)?[A-Z]{2,8}$/.test(w)) out.push(pheno(w));
  }
  return out.join(' · ');
}
const vent = (c: Cond) => (c.ventForce == null ? '' : c.ventForce === 0 ? 'Vent calme' : `${c.ventDir === 'VRB' ? 'Vent variable' : `Vent ${p2(Math.round(Number(c.ventDir) / 10) * 10).padStart(3, '0')}°`} ${c.ventForce}\u00a0kt${c.rafales ? `, rafales ${c.rafales}\u00a0kt` : ''}`);
const visi = (v: Cond['visibilite']) => (v == null ? '' : v === 'CAVOK' ? 'CAVOK' : v >= 9999 ? 'visibilité ≥\u00a010\u00a0km' : `visibilité ${nb(v)}\u00a0m`);
const nuages = (n: Nuage[]) => n.map(unNuage).join(', ');
const decrire = (c: Cond) => {
  const raw = ` ${(c as Periode).raw ?? ''} `;
  const t = [vent(c), visi(c.visibilite), c.temps.map((w) => pheno(w.code)).join(', '), / NSW /.test(raw) && !c.temps.some((w) => w.code === 'NSW') ? 'fin des phénomènes significatifs' : '',
    nuages(c.nuages) || (/ NSC /.test(raw) ? 'pas de nuage significatif' : '')].filter(Boolean).join(' · ');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Sans changement significatif';
};

const fr = (r: string | null, cls = '') => (r ? `<span class="fr ${esc(r)}${cls ? ' ' + cls : ''}">${esc(r)}</span>` : '');

function metarBloc() {
  const m = D?.metar;
  if (!m) { delete $('metar').dataset.tete; $('metar').innerHTML = '<h2>METAR LFOB</h2><p class="vide">METAR indisponible pour le moment.</p>'; return; }
  const h = utc(m.heure);
  const age = h ? Math.round((Date.now() - h.getTime()) / 60000) : null;
  const plafs = m.nuages.filter((x) => /BKN|OVC|VV/.test(x.type) && x.hauteur != null).map((x) => x.hauteur!);
  const v = m.visibilite === 'CAVOK' ? 'CAVOK' : m.visibilite == null ? '—' : m.visibilite >= 9999 ? '10\u00a0km ou plus' : m.visibilite >= 5000 ? `${Math.round(m.visibilite / 1000)}\u00a0km` : `${nb(m.visibilite)}\u00a0m`;
  const x = extras(m.raw);
  // Le METAR seul, sans son groupe de tendance (TEMPO / BECMG / NOSIG, valable 2 h)
  const iTend = m.raw.search(/\s(TEMPO|BECMG|NOSIG)\b/);
  const tend = iTend >= 0 ? groupe(m.raw.slice(iTend)) : '';
  const tps = m.temps.map((w) => pheno(w.code)).join(', ');
  const maj = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
  const nu = m.nuages.length ? m.nuages.map((n) => esc(maj(unNuage(n)))).join('<br>') : m.visibilite === 'CAVOK' ? 'Aucun (CAVOK)'
    : x.nsc ? 'Pas de nuage significatif (NSC)' : x.ncd ? 'Aucun nuage détecté par la station (NCD)' : 'Aucun signalé';
  const ligne = (k: string, val: string) => `<div><span>${k}</span><b>${val}</b></div>`;
  // Même calcul que les METAR voisins (visibilité et plafond, sans la tendance)
  const cat = m.raw ? categorie(m.raw) : m.regles ?? '';
  // En-tête, catégorie et METAR brut fixes ; en dessous, le détail et les minimas défilent s'ils ne tiennent pas dans le cadre
  // (choix d'Hugo, 12/12 : avec LVP, MAA ou un long METAR, les minimas étaient coupés)
  // (l'âge du METAR est mis à jour à part, sans relancer le défilement chaque minute)
  const tete = `<h2>METAR LFOB <span class="r" id="metar-age"></span></h2>`
    + `<div class="mt-h">${fr(cat, 'gd')}${x.cor ? '<span>Message corrigé</span>' : ''}${m.raw ? pastilleVfrSpecial(vfrSpecial(m.raw)) : ''}</div>`
    + `<div class="raw">${esc(m.raw)}</div>`;
  const per = `<div class="rows${[x.vmin, x.rvr.length, x.recent.length, x.ws.length, tend].filter(Boolean).length > 1 ? ' dense' : ''}">`
    + ligne('Vent', esc(vent(m).replace(/^Vent /, '') || '—'))
    + ligne('Visibilité', esc(v + (x.vmin ? ` · minimale ${x.vmin}` : '')))
    + (x.rvr.length ? ligne('Portée piste', esc(maj(x.rvr.join(' · ')))) : '')
    + ligne('Temps présent', esc(tps ? maj(tps) : 'Pas de phénomène significatif'))
    + ligne('Nuages', nu)
    + ligne('Plafond', plafs.length ? `${nb(Math.min(...plafs))}\u00a0ft` : 'Aucun')
    + ligne('Température', `${m.temperature ?? '—'}\u00a0°C · rosée ${m.rosee ?? '—'}\u00a0°C`)
    + ligne('QNH', `${m.qnh ?? '—'}\u00a0hPa`)
    + (x.recent.length ? ligne('Temps récent', esc(maj(x.recent.join(', ')))) : '')
    + (x.ws.length ? ligne('Cisaillement', esc(maj(x.ws.join(', ')))) : '')
    + (tend ? ligne('Tendance 2 h', esc(maj(tend)) + pastilleVfrSpecial(vfrSpecial(m.raw.slice(iTend).replace(/^\s*(TEMPO|BECMG)\s+/, '')), true)) : '') + '</div>'
    // Rappel des conditions du VFR spécial dès qu'une pastille apparaît (METAR ou tendance ; plus sur le TAF, Hugo 12/12)
    + (m.raw && (vfrSpecial(m.raw) || (iTend >= 0 && vfrSpecial(m.raw.slice(iTend).replace(/^\s*(TEMPO|BECMG)\s+/, '')))) ? `<p class="svfr-rappel">${esc(RAPPEL_VFR_SPECIAL)}</p>` : '');
  const boite = $('metar');
  if (boite.dataset.tete !== tete || !boite.querySelector('#metar-per')) { boite.innerHTML = tete + '<div id="metar-per"></div>'; boite.dataset.tete = tete; }
  $('metar-age').innerHTML = h ? `<span class="dot${age != null && age > 70 ? ' ko' : ''}"></span>&nbsp;${hUtc(h)} UTC · il y a ${age} min` : '';
  const liste = $('metar-per');
  if (liste.dataset.html === per && liste.dataset.ok) return;
  liste.dataset.html = per;
  defiler(liste);
}

// Vent mesuré par la station Météo-France de Beauvais-Tillé (60639001), une mesure toutes les 6 min (API Observation v2).
// Repli sur le METAR (toutes les 30 min) si la station ne répond pas ou si rien de neuf depuis 18 min.
let OBS: Obs | null = null;
let obsLu = 0;
let obsRecu = 0; // dernière fois qu'une NOUVELLE mesure est arrivée
async function lireObs() {
  if (Date.now() - obsLu < 110000) return;
  obsLu = Date.now();
  try {
    const r = await fetch(`/dashboard/api/mf?chemin=${encodeURIComponent('/public/DPObs/v2/station/infrahoraire-6m?id_station=60639001&format=json')}`, { cache: 'no-store', credentials: 'same-origin' });
    const l = await r.json();
    const o = lireMesure(l);
    if (!o) return;
    const t = o.t;
    if (!OBS || t > OBS.t) obsRecu = Date.now();
    OBS = o;
  } catch { /* on garde la dernière mesure ou le METAR */ }
}

function ventBloc() {
  const metar = D?.metar;
  // Secours METAR si la station n'a rien envoyé de neuf depuis 18 min (3 mesures manquées) ou si sa mesure a plus de 40 min
  const st = OBS && Date.now() - obsRecu <= 18 * 60000 && Date.now() - OBS.t < 40 * 60000 ? OBS : null;
  // La station ne donne pas de secteur de variation : « variable » seulement quand on affiche le METAR
  const m = st ? { ventDir: st.dir ?? (st.f ? 'VRB' : null), ventForce: st.f, rafales: st.g, ventVar: null as [number, number] | null } : metar;
  // Point vert : la station envoie bien ses mesures ; rouge : rien de neuf depuis 18 min (3 mesures de 6 min manquées) ou repli sur le METAR
  const capte = !!st;
  $('vent-info').innerHTML = st ? `<span class="dot${capte ? '' : ' ko'}"></span>&nbsp;Station LFOB (seuil 30) · ${hUtc(new Date(st.t))} UTC`
    : metar ? `<span class="dot ko"></span>&nbsp;Secours METAR (station muette) ${metar.heure ? hUtc(new Date(metar.heure)) + ' UTC' : ''}` : '';
  const { svg: s, gauche, droite, sous, qfus } = rendreVent(m, !!st, coneAng);
  const avant = $('vent').querySelector('.qfus')?.innerHTML;
  $('vent').innerHTML = `<div class="vd"><div class="t"><span>${gauche}</span>${droite}</div>${sous}${ligneTemperature(st)}${s}</div><div class="qfus">${qfus}</div>`;
  const g2 = $('vent').querySelector<SVGGElement>('.cone');
  if (g2) {
    const v = Number(g2.dataset.vers);
    if (coneAng != null && v !== coneAng) { g2.getBoundingClientRect(); requestAnimationFrame(() => { g2.style.transform = `rotate(${v}deg)`; }); }
    coneAng = v;
  } else coneAng = null;
  // Valeurs et cartes des pistes : fondu léger quand elles changent
  if (avant != null && avant !== qfus) $('vent').classList.add('maj'), setTimeout(() => $('vent').classList.remove('maj'), 900);
}
let coneAng: number | null = null;

function tafBloc() {
  const t = D?.taf;
  if (!t) { delete $('taf').dataset.tete; $('taf').innerHTML = '<h2>TAF LFOB</h2><p class="vide">TAF indisponible pour le moment.</p>'; return; }
  const n = new Date();
  const j0 = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  const jr = (d: Date) => { const k = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - j0) / 86400000); return k === 0 ? 'Auj.' : k === 1 ? 'Dem.' : k === -1 ? 'Hier' : jmUtc(d); };
  const lbl = (d: Date) => `${jr(d)} ${p2(d.getUTCHours())}h${d.getUTCMinutes() ? p2(d.getUTCMinutes()) : ''}`;
  const TYPES: Record<string, string> = { FROM: 'À partir de (FM)', BECMG: 'Évolution (BECMG)', TEMPO: 'Temporaire (TEMPO)', INTER: 'Intermittent (INTER)', PROB: 'Probabilité' };
  const h = utc(t.heure);
  // Heures écrites dans le message (« 2309/2312 ») : AVWX décale celles des BECMG (fin de transition → changement suivant)
  const jjhh = (j: number, hh: number) => {
    let best: Date | null = null;
    for (const dm of [-1, 0, 1]) {
      const x = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + dm, j, hh));
      if (x.getUTCDate() !== j && hh !== 24) continue;
      if (!best || Math.abs(x.getTime() - n.getTime()) < Math.abs(best.getTime() - n.getTime())) best = x;
    }
    return best;
  };
  const fen = (p: Periode): [Date | null, Date | null] => {
    const m = p.raw.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/);
    return m ? [jjhh(+m[1], +m[2]), jjhh(+m[3], +m[4])] : [utc(p.debut), utc(p.fin)];
  };
  const on = (p: Periode) => { let d = utc(p.debut), f = utc(p.fin); if (!(d && f && f > d)) [d, f] = fen(p); return !!(d && f && d <= n && n < f); };
  const carte = (p: Periode, i: number) => {
    const [d, f] = i === 0 ? [utc(p.debut), utc(p.fin)] : fen(p);
    const actif = on(p);
    let ty = i === 0 ? 'Période de base' : TYPES[p.type] ?? p.type;
    if (p.probabilite) ty = `Probabilité ${p.probabilite} %${p.type === 'TEMPO' ? ' · temporaire' : ''}`;
    const code = i === 0 ? '' : p.raw;
    return `<div class="per${actif ? ' on' : ''}"><div class="q"><b>${d ? lbl(d) : ''} → ${f ? lbl(f).replace(/^(Auj\.|Dem\.)/, (x) => x.toLowerCase()) : ''}</b><small>${esc(ty)}${actif ? ' · en cours' : ''}</small></div>${fr(p.regles)}<div class="d">${esc(decrire(p))}${code ? `<code>${esc(code)}</code>` : ''}</div></div>`;
  };
  // Les périodes en cours restent fixes en haut ; les autres (à venir) défilent en dessous si besoin
  const enCours = t.periodes.map((p, i) => (on(p) ? carte(p, i) : '')).join('');
  // À venir : dans l'ordre chronologique de début (le TAF les donne par type, pas toujours dans l'ordre des heures)
  const per = t.periodes.map((p, i) => ({ p, i })).filter(({ p }) => !on(p))
    .sort((x, y) => (fen(x.p)[0]?.getTime() ?? 0) - (fen(y.p)[0]?.getTime() ?? 0) || x.i - y.i).map(({ p, i }) => carte(p, i)).join('');
  // Températures maximale et minimale prévues (TX / TN)
  const tx = [...t.raw.matchAll(/\b(TX|TN)(M?)(\d{2})\/(\d{2})(\d{2})Z\b/g)].map((m) => `${m[1] === 'TX' ? 'Max.' : 'Min.'} ${m[2] ? '-' : ''}${Number(m[3])}\u00a0°C le ${Number(m[4])} à ${m[5]}h UTC`);
  const amd = /^(TAF\s+)?AMD\b/.test(t.raw) || /\bTAF AMD\b/.test(t.raw);
  // Les périodes défilent si elles ne tiennent pas dans le cadre (comme les MAA)
  const tete = `<h2>TAF LFOB${amd ? ' amendé' : ''} <span class="r">${h ? `émis ${hUtc(h)} UTC · ` : ''}heures UTC</span></h2><div class="raw">${esc(t.raw)}</div>${tx.length ? `<p class="tx">${esc(tx.join(' · '))}</p>` : ''}${enCours ? `<div class="taf-on">${enCours}</div>` : ''}`;
  const boite = $('taf');
  if (boite.dataset.tete !== tete || !boite.querySelector('#taf-per')) { boite.innerHTML = tete + '<div id="taf-per"></div>'; boite.dataset.tete = tete; }
  const liste = $('taf-per');
  if (liste.dataset.html === per && liste.dataset.ok) return;
  liste.dataset.html = per;
  defiler(liste);
}

// MAA (guide Météo-France) : phénomène codé en clair, si le PDF n'a pas de texte, et son évolution
const MAA_PHEN: [RegExp, string][] = [
  [/\bTC\s+(\w+)/, 'Cyclone tropical $1'], [/\bHVY TS\b/, 'Orages forts'], [/\bTS\b/, 'Orage'], [/\bGR\b/, 'Grêle'],
  [/\bSN\s*(\d+)?\s*CM\b/, 'Neige ($1 cm)'], [/\bSN\b/, 'Neige'], [/\bFROST\s+WITHOUT\b/, 'Gel sans dépôt de glace'],
  [/\bFROST\s+WITH\b(?:\s+\w+)*?\s+ICE\b/, 'Gel avec dépôt de glace au sol'], [/\bFROST\b/, 'Gel'], [/\bFZ(RA|DZ)\b/, 'Précipitations se congelant'], [/\bRIME\b/, 'Gelée blanche ou givre'],
  [/\bFZFG\b/, 'Brouillard givrant'], [/\b(SS|DS)\b/, 'Tempête de sable ou de poussière'], [/\b(SA|DU)\b/, 'Vent de sable ou de poussière'],
  [/\bSFC WSPD MAX (\d+) ?KT\b/, 'Rafales jusqu’à $1 kt'], [/\bSFC WSPD (\d+) ?KT\b/, 'Vent moyen fort, $1 kt'], [/\bSQ\b/, 'Grains'],
  [/\bVA\b/, 'Cendres volcaniques'], [/\bTSUNAMI\b/, 'Tsunami'], [/\bTOX CHEM\b/, 'Produits chimiques toxiques'],
];
// Code non reconnu : rien ici, on reprend alors le motif en français du PDF (jamais l'anglais brut)
const maaPhen = (p?: string | null) => { if (!p) return ''; const u = p.toUpperCase().replace(/\s+/g, ' '); for (const [re, t] of MAA_PHEN) { const m = u.match(re); if (m) return t.replace(/\$(\d)/g, (_, i) => m[+i] ?? ''); } return ''; };
// Motif du PDF sans la fin rituelle « durant la période de validité »
const maaMotif = (m?: string | null) => (m || '').replace(/\s*(?:durant|pendant) la p[ée]riode de validit[ée]\.?\s*$/i, '').replace(/\.\s*$/, '').trim();
const maaEvolution = (p?: string | null) => [/\bOBS\b/.test(p || '') ? 'observé' : /\bFCST\b/.test(p || '') ? 'prévu' : '',
  /\bINTSF\b/.test(p || '') ? 's’intensifiant' : /\bWKN\b/.test(p || '') ? 'faiblissant' : /\bNC\b/.test(p || '') ? 'sans changement' : ''].filter(Boolean).join(', ');
function maaBloc() {
  const l = (D?.maa ?? []).slice(0, 10);
  const n = Date.now();
  $('maa-info').textContent = D?.maa == null ? '' : l.length ? `${l.length} en vigueur ou à venir · LT` : '';
  const t = (iso: string | null) => { const d = utc(iso); return d ? `${jmLoc(d)} · ${hLoc(d)}` : '…'; };
  const boite = $('maa');
  boite.classList.toggle('liste', l.length > 0);
  if (D?.maa == null || !l.length) {
    delete boite.dataset.html; delete boite.dataset.ok;
    boite.innerHTML = D?.maa == null ? '<p class="vide">MAA indisponibles pour le moment.</p>' : '<p class="vide">Aucun MAA en vigueur pour LFOB.</p>';
    return;
  }
  // Une ligne par MAA (fin à l'heure seule si même jour) ; la liste défile si elle dépasse le cadre
  const html = l.map((m) => {
    const on = m.debut && Date.parse(m.debut) <= n;
    const d = utc(m.debut), f = utc(m.fin);
    const fin = f && d && jmLoc(f) === jmLoc(d) ? hLoc(f) : t(m.fin);
    const ev = maaEvolution(m.phen);
    return `<div class="m${on ? ' on' : ''}"><span class="no">${esc((m.numero || '').split('/')[0])}</span><b>${esc(maaPhen(m.phen) || maaMotif(m.motif) || 'Alerte météo')}${ev ? `<small class="ev">${esc(ev)}</small>` : ''}</b><span class="v"><small>${on ? 'EN COURS' : 'À VENIR'}</small>${t(m.debut)} → ${fin}</span></div>`;
  }).join('');
  if (boite.dataset.html === html && boite.dataset.ok) return;
  boite.dataset.html = html;
  defiler(boite);
}

// Vigilance Météo-France : l'Oise et ses départements voisins (heure de Paris)
function vigilanceBloc() {
  const v = D?.vigilance;
  const boite = $('vigi');
  const panneau = boite.closest<HTMLElement>('.vigi-p')!;
  panneau.hidden = !v;
  if (!v) return;
  // Une pastille par département (couleur de vigilance) ; le détail reste sur le site de Météo-France
  // Dessous, la place laissée par les MAA : chaque phénomène une seule fois, avec ses départements et ses heures
  const ph = new Map<string, { phenomene: string; couleur: number; deps: string[]; debut: string; fin: string }>();
  for (const d of v.departements) for (const p of d.phenomenes || []) {
    if (p.couleur < 2) continue;
    const k = `${p.phenomene}|${p.couleur}`;
    const x = ph.get(k) || ph.set(k, { phenomene: p.phenomene, couleur: p.couleur, deps: [], debut: p.debut, fin: p.fin }).get(k)!;
    if (!x.deps.includes(d.nom)) x.deps.push(d.nom);
    if (p.debut && p.debut < x.debut) x.debut = p.debut;
    if (p.fin && p.fin > x.fin) x.fin = p.fin;
  }
  const quand = (iso: string) => { const d = utc(iso); return d ? (jmLoc(d) === jmLoc(new Date()) ? hLoc(d) : `${jmLoc(d)} ${hLoc(d)}`) : '…'; };
  const NIV = ['', '', 'jaune', 'orange', 'rouge'];
  const det = [...ph.values()].sort((a, b) => b.couleur - a.couleur).map((x) =>
    `<div class="vgd"><i class="c${x.couleur}"></i><div><b>${esc(x.phenomene.charAt(0).toUpperCase() + x.phenomene.slice(1))} <small>${NIV[x.couleur]}</small></b><span>${esc(x.deps.join(', '))} · ${quand(x.debut)} → ${quand(x.fin)} LT</span></div></div>`).join('');
  boite.innerHTML = `<div class="vg-pills">${v.departements.map((d) => `<span class="vgp"><i class="c${d.couleur}"></i>${esc(d.nom)}</span>`).join('')}</div>${det ? `<div class="vg-det">${det}</div>` : ''}`;
}

// Nouvelle version du site publiée : la page se recharge toute seule (les fichiers /_astro/ changent de nom à chaque version)
const versionDe = (html: string) => [...new Set(html.match(/\/_astro\/[\w.-]+\.(?:js|css)/g) || [])].sort().join(' ');
const maVersion = versionDe(document.documentElement.outerHTML);
async function nouvelleVersion() {
  try {
    const r = await fetch(location.pathname + location.search, { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok || r.redirected) return;
    const v = versionDe(await r.text());
    if (v && maVersion && v !== maVersion) location.reload();
  } catch { /* réseau coupé : on réessaiera dans une minute */ }
}

function meteo() { metarBloc(); ventBloc(); tafBloc(); maaBloc(); vigilanceBloc(); }

/* ------------------------------------------------------------------ */
/* 4. Satellite (EUMETView) et radar (RainViewer), animés sur 2 h      */
/* ------------------------------------------------------------------ */
const LFOB = { lat: 49.4544, lon: 2.1128 };
const ZOOM = 7;
const merc = (lat: number, lon: number) => [lon * 20037508.34 / 180, Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 6378137];
const [CX, CY] = merc(LFOB.lat, LFOB.lon);
const DEMI = (256 * 156543.034) / 2 ** ZOOM; // demi-largeur (m) d'une image de 512 px au zoom 7
const BBOX = [CX - DEMI, CY - DEMI, CX + DEMI, CY + DEMI].map((v) => v.toFixed(0)).join(',');
const TAILLE_IMG = 1060;
// Villes posées PAR-DESSUS la pluie. Le fond de carte est demandé SANS ses propres noms (sinon chaque ville apparaissait
// deux fois, et les noms du fond disparaissaient sous la pluie) : toutes les villes utiles sont donc dans cette liste.
const VILLES: [string, number, number][] = [['Paris', 48.857, 2.352], ['Rouen', 49.443, 1.1], ['Amiens', 49.894, 2.296], ['Lille', 50.629, 3.057], ['Reims', 49.258, 4.032], ['Le Havre', 49.494, 0.108], ['Caen', 49.183, -0.37], ['Orléans', 47.903, 1.909], ['Calais', 50.951, 1.858], ['Évreux', 49.024, 1.151], ['Cergy', 49.036, 2.063], ['Compiègne', 49.418, 2.826], ['Chartres', 48.446, 1.489], ['Arras', 50.291, 2.778], ['Laon', 49.564, 3.62], ['Dieppe', 49.923, 1.078]];
const wms = (layers: string, fmt: string, extra = '', taille = 1024) => `https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0&request=GetMap&layers=${layers}&styles=&crs=EPSG:3857&bbox=${BBOX}&width=${taille}&height=${taille}&format=${fmt}${extra}`;

interface Anim { cadres: { t: number; img: HTMLImageElement; ok: boolean }[]; i: number; minuteur?: number }
const anims: Record<string, Anim> = {};
const jetons: Record<string, number> = {}; // dernière actualisation demandée, par animation

function decor(id: string, avecVilles: boolean) {
  const k = TAILLE_IMG / (2 * DEMI);
  const villes = avecVilles ? VILLES.map(([n, la, lo]) => { const [x, y] = merc(la, lo); return `<span class="pt" style="left:calc(50% + ${((x - CX) * k).toFixed(0)}px);top:calc(50% - ${((y - CY) * k).toFixed(0)}px)">${n}</span>`; }).join('') : '';
  return `${villes}<div class="lfob"><i></i></div><div class="msg" id="${id}-msg"></div>`;
}

// Fond de carte : version sombre (nuit) et claire (jour), l'une ou l'autre affichée selon le thème
const fonds = (f: (ton: 'dark' | 'light') => string) => `<img class="fond fond-s" src="${f('dark')}" alt=""><img class="fond fond-c" src="${f('light')}" alt="">`;
function preparer(id: string, fond: ((ton: 'dark' | 'light') => string) | null, dessus: string, villes: boolean) {
  const c = $(id);
  c.innerHTML = (fond ? fonds(fond) : '') + `<div class="cadres"></div>` + (dessus ? `<img src="${dessus}" alt="" style="z-index:2">` : '') + decor(id, villes);
}

// Images préchargées (demande d'Hugo, 12/12) : chaque image est téléchargée ET décodée en arrière-plan avant d'être montrée,
// même quand la TV affiche un autre écran. À chaque actualisation (toutes les 5 ou 15 min), les images déjà là sont gardées,
// seules les nouvelles sont chargées, et l'animation continue sur l'ancienne série jusqu'à ce que la nouvelle soit prête :
// plus d'écran « Chargement… » ni d'images qui arrivent une à une.
function animer(id: string, cadres: { t: number; src: string }[], regler?: (img: HTMLImageElement) => void) {
  const boite = $(id).querySelector('.cadres')!;
  const a = anims[id], jeton = (jetons[id] = (jetons[id] ?? 0) + 1);
  const deja = new Map((a?.cadres ?? []).map((c) => [c.img.src, c]));
  const suivants = cadres.map((c) => {
    const vieux = deja.get(new URL(c.src, location.href).href);
    if (vieux?.ok) return { ...vieux, t: c.t };
    const img = new Image();
    img.className = 'f'; img.alt = ''; img.style.zIndex = '1'; img.decoding = 'async';
    regler?.(img);
    const x = { t: c.t, img, ok: false };
    img.src = c.src;
    return x;
  });
  const nouveaux = suivants.filter((c) => !c.ok);
  // Prêt = toutes les images nouvelles chargées et décodées (ou en échec), au plus tard après 90 s
  const prets = nouveaux.map((c) => c.img.decode().then(() => { c.ok = true; }, () => { /* image absente : ignorée */ }));
  const basculer = () => {
    if (jetons[id] !== jeton || anims[id] !== a) return; // une actualisation plus récente a pris la main
    const garde = new Set(suivants.map((c) => c.img));
    for (const c of a?.cadres ?? []) if (!garde.has(c.img)) c.img.remove();
    for (const c of suivants) if (c.img.parentNode !== boite) boite.appendChild(c.img);
    if (a?.minuteur) clearTimeout(a.minuteur);
    lancer(id, { cadres: suivants, i: a ? Math.min(a.i, suivants.length - 1) : 0 });
  };
  if (!a?.cadres.some((c) => c.ok)) { // premier affichage : on montre les images au fur et à mesure
    for (const c of suivants) boite.appendChild(c.img);
    if (a?.minuteur) clearTimeout(a.minuteur);
    lancer(id, { cadres: suivants, i: 0 });
    return;
  }
  Promise.race([Promise.all(prets), new Promise((r) => setTimeout(r, 90000))]).then(basculer);
}

function lancer(id: string, n: Anim) {
  anims[id] = n;
  const pas = () => {
    if (anims[id] !== n) return;
    const ok = n.cadres.filter((c) => c.ok);
    const msg = document.getElementById(`${id}-msg`);
    if (msg) msg.textContent = ok.length ? '' : 'Chargement des images…';
    if (ok.length) {
      n.i = (n.i + 1) % ok.length;
      n.cadres.forEach((c) => c.img.classList.toggle('on', c === ok[n.i]));
      const d = new Date(ok[n.i].t);
      // Échéance « +2 h 30 » arrondie à 10 min ; la fin de la barre = la dernière image vraiment disponible
      const ech = (t: number) => { const m = Math.max(0, Math.round((t - Date.now()) / 600000) * 10); return m < 60 ? `+${m} min` : `+${Math.floor(m / 60)} h${m % 60 ? ` ${p2(m % 60)}` : ''}`; };
      $(`${id}-h`).textContent = id === 'aro' ? `${ech(ok[n.i].t)} · ${hUtc(d)} UTC` : `${hUtc(d)} UTC`;
      if (id === 'aro') { const f = document.getElementById('aro-fin'); if (f) f.textContent = ech(ok[ok.length - 1].t); }
      ($(`${id}-b`) as HTMLElement).style.width = `${ok.length > 1 ? (n.i / (ok.length - 1)) * 100 : 100}%`;
    }
    n.minuteur = window.setTimeout(pas, ok.length && n.i === ok.length - 1 ? 2500 : 450);
  };
  pas();
}

function satellite() {
  // Une image toutes les 10 min ; la dernière est en général disponible 20 à 30 min après l'heure de prise de vue
  const pas = 600000;
  const fin = Math.floor((Date.now() - 25 * 60000) / pas) * pas;
  const cadres = [];
  for (let t = fin - 12 * pas; t <= fin; t += pas) cadres.push({ t, src: wms('mtg_fd:rgb_geocolour', 'image/jpeg', `&time=${new Date(t).toISOString().replace('.000', '')}`) });
  animer('sat', cadres);
}

async function radar() {
  try {
    const j = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' }).then((r) => r.json());
    const past: { time: number; path: string }[] = j?.radar?.past ?? [];
    animer('rad', past.slice(-13).map((p) => ({ t: p.time * 1000, src: `${j.host}${p.path}/512/${ZOOM}/${LFOB.lat}/${LFOB.lon}/2/1_1.png` })));
  } catch {
    const m = document.getElementById('rad-msg');
    if (m) m.textContent = 'Radar indisponible pour le moment.';
  }
}

// Prévision AROME-PI de Météo-France, animée de +30 min à +6 h par pas de 30 min (WMS en EPSG:4326, via /dashboard/api/mf).
// Cadre presque carré au sol autour de LFOB (1° de longitude ≈ 0,65° de latitude à 49° N).
const AR = { dLat: 1.6, dLon: 2.45 };
// Le serveur WMS de Météo-France perd une bande de pluie en haut de chaque image demandée (bug constaté le 02/12/2026 :
// tout était coupé juste au-dessus d'Amiens). On demande donc une zone prolongée jusqu'à 54° N et on n'affiche que le bas,
// qui correspond exactement au carré autour de LFOB ; la bande perdue tombe en mer du Nord, hors du cadre.
const AR_NORD = 54;
const AR_RATIO = (AR_NORD - (LFOB.lat - AR.dLat)) / (2 * AR.dLat); // hauteur de l'image demandée / hauteur du cadre
const AR_BBOX = [LFOB.lat - AR.dLat, LFOB.lon - AR.dLon, AR_NORD, LFOB.lon + AR.dLon].map((v) => v.toFixed(4)).join(',');
// Fond de carte : le carré LFOB seul (sans le prolongement nord)
const AR_CADRE = [LFOB.lat - AR.dLat, LFOB.lon - AR.dLon, LFOB.lat + AR.dLat, LFOB.lon + AR.dLon].map((v) => v.toFixed(4)).join(',');
let aromePret = false;
function arome() {
  if (!D?.meteofrance) return;
  $('aro-p').hidden = false;
  document.querySelector('.e4')!.classList.add('trois');
  if (!aromePret) {
    const fond = (ton: string) => `https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0&request=GetMap&layers=osmgray:${ton}&styles=&crs=EPSG:4326&bbox=${AR_CADRE}&width=1024&height=1024&format=image/png`;
    const c = $('aro');
    const k = TAILLE_IMG / 2;
    const villes = VILLES.map(([nm, la, lo]) => `<span class="pt" style="left:calc(50% + ${(((lo - LFOB.lon) / AR.dLon) * k).toFixed(0)}px);top:calc(50% - ${(((la - LFOB.lat) / AR.dLat) * k).toFixed(0)}px)">${nm}</span>`).join('');
    c.innerHTML = `${fonds(fond)}<div class="cadres"></div>${villes}<div class="lfob"><i></i></div><div class="msg" id="aro-msg"></div>`;
    aromePret = true;
  }
  const base = Math.floor(Date.now() / 1800000) * 1800000;
  const cadres = [];
  for (let k = 1; k <= 12; k++) {
    const t = base + k * 1800000;
    cadres.push({ t, src: `/dashboard/api/mf?chemin=${encodeURIComponent(`/public/aromepi/1.0/wms/MF-NWP-HIGHRES-AROMEPI-001-FRANCE-WMS/GetMap?service=WMS&version=1.3.0&request=GetMap&layers=REFLECTIVITY_MAX_DBZ__GROUND_OR_WATER_SURFACE&styles=&crs=EPSG:4326&bbox=${AR_BBOX}&width=800&height=${Math.round(800 * AR_RATIO)}&format=image/png&transparent=true&time=${new Date(t).toISOString().replace('.000', '')}`)}` });
  }
  // Image plus haute que le cadre : son bas est calé sur le bas du carré LFOB, le surplus nord sort du cadre (masqué)
  animer('aro', cadres, (img) => {
    img.style.height = `${(TAILLE_IMG * AR_RATIO).toFixed(0)}px`;
    img.style.transform = `translate(-50%, calc(-100% + ${TAILLE_IMG / 2}px))`;
  });
}

function imagesInit() {
  preparer('sat', null, wms('backgrounds:ne_10m_coastline,osmgray:ne_10m_admin_0_boundary_lines_land', 'image/png', '&transparent=true'), true);
  preparer('rad', (ton) => wms(`osmgray:${ton}`, 'image/png'), '', true);
  satellite();
  radar();
  arome();
}

/* ------------------------------------------------------------------ */
/* Chargement, rotation des écrans, mise à l'échelle                   */
/* ------------------------------------------------------------------ */
let derniere = 0;
let aromeLance = false;
// Une source qui rate un appel (Aerogest, AVWX, FAA…) ne vide pas son écran : on garde sa dernière valeur reçue
// pendant 30 min au plus. Ex. NOTAM « indisponibles » pendant une minute → la liste précédente reste affichée.
const RECU: Record<string, number> = {};
const GARDE = 30 * 60000;
function garderDernieres(d: Donnees): Donnees {
  const n = Date.now();
  const nouv = d as unknown as Record<string, unknown>, avant = (D ?? {}) as unknown as Record<string, unknown>;
  for (const k of Object.keys({ ...avant, ...nouv })) {
    const v = nouv[k];
    const rate = v == null || (typeof v === 'object' && (v as { ok?: boolean }).ok === false);
    if (!rate) RECU[k] = n;
    else if (avant[k] != null && n - (RECU[k] ?? 0) < GARDE) nouv[k] = avant[k];
  }
  return d;
}
// Dernières données gardées sur la télé : après un rechargement (nouvelle version du site), l'écran se remplit
// tout de suite au lieu d'afficher « Connexion aux données… » le temps du premier appel.
const MEMO = 'acbt-dashboard-donnees';
function memoriser() { try { localStorage.setItem(MEMO, JSON.stringify({ t: derniere, recu: RECU, d: D })); } catch { /* stockage plein ou bloqué */ } }
function relire() {
  try {
    const m = JSON.parse(localStorage.getItem(MEMO) || 'null');
    if (!m?.d?.ok || Date.now() - m.t > GARDE) return;
    D = m.d; derniere = m.t; Object.assign(RECU, m.recu || {});
  } catch { /* rien de gardé */ }
}
async function charger() {
  try {
    const r = await fetch('/dashboard/api/donnees', { cache: 'no-store', credentials: 'same-origin' });
    if (r.status === 401) { location.href = `/dashboard/connexion/?retour=${encodeURIComponent(location.pathname + location.search)}`; return; }
    const d = (await r.json()) as Donnees;
    if (!d?.ok) throw new Error('données');
    const premier = !aromeLance;
    aromeLance = true;
    D = garderDernieres(d);
    derniere = Date.now();
    if (simulation) { D = { ...D, maa: maaSimules(), lvp: lvpSimule() }; etiquetteSimulation(); } // ?simulation : alertes fictives
    else memoriser();
    if (premier) arome();
    await lireObs();
    $('etat').classList.remove('ko');
  } catch {
    $('etat').classList.add('ko');
  }
  dessiner();
}

// Fermetures par NOTAM affichées en bandeau sous l'en-tête, sur tous les écrans :
// aire de trafic nord, celle de l'aéroclub (« NORTH APRON », « ACB APRON », « NORTH AVIATION APRON » CLSD) et pistes (« RWY 04/22 CLSD »).
// « LIGHT AVIATION APRON » ne concerne pas l'aéroclub : pas d'alerte.
const AAL = /\b(?:NORTH(?:\s+AVIATION)?|ACB)\s+APRON\b[^.]*\b(CLSD|CLOSED)\b/;
const RWY = /\b(?:RWY|RUNWAY)\s+(\d{2}[LRC]?(?:\s*\/\s*\d{2}[LRC]?)?)\b[^.]{0,60}?\b(?:CLSD|CLOSED)\b/g;
type Fermeture = { ref: string; enCours: boolean; debut: string; fin: string; aal: boolean; piste?: string; t: string };
function fermetures(): Fermeture[] {
  const n = Date.now();
  const jl = (iso: string | null) => { if (!iso || !/^\d{4}-/.test(iso)) return 'nouvel ordre'; const d = new Date(iso); return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'Europe/Paris' }).replace('.', '')} · ${heureLocale(d).replace(':', 'h')}`; };
  const out: Fermeture[] = [];
  for (const x of D?.notam?.notam ?? []) {
    if (x.fin && /^\d{4}-/.test(x.fin) && Date.parse(x.fin) <= n) continue;
    const base = { ref: x.numero, enCours: !x.debut || Date.parse(x.debut) <= n, debut: jl(x.debut), fin: jl(x.fin), t: String(x.debut ?? '') };
    if (AAL.test(x.texte)) out.push({ ...base, aal: true });
    const pistes = new Set<string>();
    for (const m of String(x.texte).matchAll(RWY)) pistes.add(m[1].replace(/\s+/g, ''));
    for (const piste of pistes) out.push({ ...base, aal: false, piste });
  }
  // L'aire de trafic nord d'abord, puis les fermetures en cours, puis par date de début
  return out.sort((a, b) => Number(b.aal) - Number(a.aal) || Number(b.enCours) - Number(a.enCours) || a.t.localeCompare(b.t));
}
const PANNEAU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M5.3 5.3l13.4 13.4"/></svg>';
// Rouge si la fermeture est en cours, orange tant qu'elle est seulement prévue (au plus 2 bandeaux)
// rien : texte « Aucun MAA… » à mettre dans le bandeau LVP (version B choisie par Hugo, 12/12), vide s'il y a une alerte
function alerteAAL(rien = '') {
  const l = fermetures().slice(0, 2);
  const sc = $('scene'), band = $('aal');
  // LVP : bandeau rouge toujours en premier, au-dessus des fermetures
  const lvp = D?.lvp?.actif ? `<div class="fz on lvp"><i class="lvp-logo"><svg viewBox="0 0 74 38" aria-label="LVP"><rect width="74" height="38" rx="8" fill="#fff"/><text x="37" y="27" text-anchor="middle" fill="#d33434">LVP</text></svg></i><div><b>${D.lvp.type === 'Pré-LVP' ? 'Pré-LVP' : 'Procédures par faible visibilité'} activées${D.lvp.depuis ? ` depuis ${hLoc(utc(D.lvp.depuis)!)} LT` : ''}</b>${rien ? `<span class="lvp-rien">${rien}</span>` : ''}</div></div>` : '';
  if (!l.length && !lvp) { band.hidden = true; band.innerHTML = ''; sc.classList.remove('avec-aal'); return; }
  band.innerHTML = lvp + l.map((f) => {
    const titre = f.aal ? (f.enCours ? 'Aire de trafic nord fermée' : 'Fermeture prévue de l’aire de trafic nord')
      : (f.enCours ? `Piste ${f.piste} fermée` : `Fermeture prévue de la piste ${f.piste}`);
    const quand = f.enCours ? `jusqu’au ${f.fin}` : `du ${f.debut} au ${f.fin}`;
    return `<div class="fz ${f.enCours ? 'on' : 'prevu'}"><i>${PANNEAU}</i><div><b>${esc(titre)}</b><span>${quand} LT</span></div><em>NOTAM ${esc(f.ref)}</em></div>`;
  }).join('');
  band.hidden = false; sc.classList.add('avec-aal');
}

// Bandeau du haut : alertes météo (MAA) et SNOWTAM, en cours ou à venir ; sinon « aucune alerte »
// Défilement vertical du texte des MAA dans la pastille du haut (toutes les 5 s) ; la pastille et son titre restent fixes
let maaNb = 0;
let maaRang = 0;
function tournerMaa() {
  const piste = document.querySelector<HTMLElement>('#al-maa .al-piste');
  if (!piste || maaNb < 2) return;
  maaRang++;
  piste.style.transition = 'transform .6s ease';
  piste.style.transform = `translateY(${-maaRang * 1.35}em)`;
  const n = document.querySelector<HTMLElement>('#al-maa .al-n');
  if (n) n.textContent = `${(maaRang % maaNb) + 1}/${maaNb}`;
  // Arrivé sur la copie du premier : on revient au début sans animation
  if (maaRang === maaNb) setTimeout(() => { piste.style.transition = 'none'; piste.style.transform = 'translateY(0)'; maaRang = 0; }, 700);
}
setInterval(tournerMaa, 5000);

function alertes() {
  const b = $('alertes');
  if (!D || D.maa == null) { b.innerHTML = ''; return; }
  const n = Date.now();
  const t = (iso: string | null) => { const d = utc(iso); return d ? (jmLoc(d) === jmLoc(new Date()) ? hLoc(d) : `${jmLoc(d)} · ${hLoc(d)}`) : '…'; };
  const enCours = D.maa.filter((m) => m.debut && Date.parse(m.debut) <= n);
  const aVenir = D.maa.filter((m) => !(m.debut && Date.parse(m.debut) <= n));
  // SNOWTAM seulement en saison hivernale, du 1er novembre au 31 mars inclus
  const mois = Number(new Date().toLocaleString('en-US', { month: 'numeric', timeZone: 'Europe/Paris' }));
  const hiver = mois >= 11 || mois <= 3;
  const snow = hiver ? (D.notam?.notam ?? []).filter((x) => x.snow) : [];
  // « jusqu’au 24/11 · 09:00 » devant une date, « jusqu’à 09:00 » devant une heure seule
  const jusqu = (x: string) => (x.includes('/') ? `jusqu’au ${x}` : `jusqu’à ${x}`);
  const h: string[] = [];
  if (snow.length) h.push(`<div class="al a-on"><b>SNOWTAM en vigueur</b><span>état des pistes publié · voir NOTAM</span></div>`);
  // Plusieurs MAA : la pastille (couleur et titre du plus urgent) reste fixe, seul le texte défile verticalement
  const raison = (m: Maa) => esc(maaPhen(m.phen) || maaMotif(m.motif) || 'MAA');
  const textes = [
    ...enCours.map((m) => `${raison(m)}${m.fin ? ` ${jusqu(t(m.fin))} LT` : ''}`),
    ...aVenir.map((m) => { const x = t(m.debut); return `${raison(m)} dès ${x.includes('/') ? 'le ' : ''}${x} LT`; }),
  ];
  maaNb = textes.length;
  if (maaNb) {
    if (maaRang >= maaNb) maaRang = 0;
    const lignes = (maaNb > 1 ? [...textes, textes[0]] : textes).map((x) => `<span>${x}</span>`).join('');
    const cls = enCours.length ? 'a-on' : 'a-av';
    h.push(`<div class="al ${cls}" id="al-maa"><b>Alerte météo ${enCours.length ? 'en cours' : 'à venir'}</b><span class="al-defil"><span class="al-piste" style="transform:translateY(${-maaRang * 1.35}em)">${lignes}</span></span>${maaNb > 1 ? `<em class="al-n">${maaRang + 1}/${maaNb}</em>` : ''}</div>`);
  }
  // Pendant les LVP, pas de pastille verte « Aucune alerte météo » (contredisait le rouge) : la phrase passe dans le bandeau LVP
  const lvpActif = !!D.lvp?.actif;
  alerteAAL(!h.length && lvpActif ? (hiver ? 'Aucun MAA ni SNOWTAM, en cours ou à venir' : 'Aucun MAA, en cours ou à venir') : '');
  if (!h.length && !lvpActif) h.push(hiver ? `<div class="al a-ok"><b>Aucune alerte météo</b><span>ni MAA ni SNOWTAM, en cours ou à venir</span></div>` : `<div class="al a-ok"><b>Aucun MAA</b><span>en cours ou à venir</span></div>`);
  b.innerHTML = h.join('');
}

function dessiner() {
  for (const f of [alertes, accueil, flotteEcran, reservations, meteo, cartesAero, givrage]) { try { f(); } catch (e) { console.error(e); } }
  majPied();
}

function majPied() {
  if (!derniere) { $('maj').textContent = 'Connexion aux données…'; return; }
  const s = Math.round((Date.now() - derniere) / 1000);
  const t = new Date(derniere).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  const exp = D?.meteofranceExpire ? Date.parse(D.meteofranceExpire) : NaN;
  const jours = Math.floor((exp - Date.now()) / 86400000);
  const alerte = Number.isFinite(jours) && jours <= 30 ? (jours < 0 ? ' · CLÉ MÉTÉO-FRANCE EXPIRÉE : à renouveler' : ` · Clé Météo-France à renouveler dans ${jours} j`) : '';
  $('maj').classList.toggle('alerte', !!alerte);
  $('maj').textContent = (s > 180 ? `Hors ligne · dernières données de ${t}` : `Actualisé il y a ${s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`} · Aerogest, AVWX, Météo-France, ${D?.notam?.source === 'FAA' ? 'FAA' : 'SIA'} (NOTAM), Open-Meteo`) + alerte;
}

// Durées d'origine, en secondes (accueil plus long pour lire les NOTAM ; cartes : 3 niveaux × 10 images de WINTEM).
// Les admins les règlent dans /membre/ecrans-tv/ (relues avec les données, chaque minute) ; 0 = écran retiré de la rotation.
const DUREES = [40, 25, 20, 25, 33, 20, 20];
const NB = DUREES.length;
const dureesReglees = () => {
  const l = D?.ecransTv?.durees;
  const ok = Array.isArray(l) && l.length === NB && l.some((x) => x > 0);
  return ok ? l.map((x) => Math.max(0, Number(x) || 0)) : DUREES;
};
// Prochain écran affiché après i (saute ceux réglés à 0)
function suivant(i: number) {
  const d = dureesReglees();
  for (let k = 1; k <= NB; k++) { const j = (i + k) % NB; if (d[j] > 0) return j; }
  return (i + 1) % NB;
}
// Pastilles du bas : seulement les écrans de la rotation
function majPoints() {
  const d = dureesReglees();
  document.querySelectorAll<HTMLElement>('#points button').forEach((b) => { b.hidden = fige == null && !(d[Number(b.dataset.e)] > 0); });
}
let ecran = 0, debutEcran = Date.now(), pauseJusqua = 0;
const fige = (() => { const e = Number(new URLSearchParams(location.search).get('ecran')); return e >= 1 && e <= NB ? e - 1 : null; })();

function montrer(i: number) {
  ecran = i;
  debutEcran = Date.now();
  document.querySelectorAll<HTMLElement>('.ecran').forEach((e) => e.classList.toggle('on', Number(e.dataset.e) === i));
  document.querySelectorAll<HTMLElement>('#points button').forEach((b) => b.classList.toggle('on', Number(b.dataset.e) === i));
  const s = $('scene');
  // Ne remplace que la classe d'écran (s0…s5) : garder « avec-aal » (bandeau NOTAM)
  for (let k = 0; k < NB; k++) s.classList.toggle(`s${k}`, k === i);
  // NOTAM : la liste repart du début à chaque affichage de l'accueil
  if (i === 0) defileNotam();
  if (i === 3 && !$('maa').dataset.ok) defiler($('maa'));
  // TAF : mesuré à chaque affichage de l'écran, pour ne défiler que s'il ne tient pas
  if (i === 3 && document.getElementById('taf-per')) defiler($('taf-per'));
  if (i === 3 && document.getElementById('metar-per')) defiler($('metar-per'));
  animerWintem(i === 4);
  if (i === 4) { cartesAero(); defiler($('voisins'), false); } // METAR voisins : repart du début (pause 3 s) à chaque affichage
}

// Accueil : si les NOTAM défilent, l'écran reste le temps d'un tour complet (3 s de pause au début + défilement) puis des actifs une 2e fois ; sinon durée standard
const PAUSE_NOTAM = 3;
function dureeEcran(i: number) {
  const d = dureesReglees();
  if (i !== 0 || D?.ecransTv?.tourNotam === false) return d[i];
  const nt = document.getElementById('notam');
  const tour = Number(nt?.dataset.tour || 0), actifs = Number(nt?.dataset.actifs || 0);
  // Un tour complet de la liste, puis encore les NOTAM actifs une 2e fois (+ 2 s de marge)
  return tour ? Math.max(20, PAUSE_NOTAM + tour + (actifs ? actifs + 2 : 0)) : d[0];
}

function tic() {
  horloge();
  const auto = fige == null && Date.now() > pauseJusqua;
  const ecoule = (Date.now() - debutEcran) / 1000;
  const b = document.querySelector<HTMLElement>('#points button.on');
  const duree = dureeEcran(ecran);
  if (b) b.style.setProperty('--p', auto ? String(Math.min(1, ecoule / duree)) : '1');
  majPoints();
  if (auto && (ecoule >= duree || !(dureesReglees()[ecran] > 0))) montrer(suivant(ecran));
  majPied();
}

// La scène est dessinée en 1920 × 1080 puis mise à l'échelle de l'écran (TV, navigateur, Fully Kiosk…)
function echelle() {
  const s = $('scene');
  const v = window.visualViewport;
  const w = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth, v?.width ?? innerWidth);
  const h = Math.min(innerHeight, document.documentElement.clientHeight || innerHeight, v?.height ?? innerHeight);
  const k = Math.min(w / 1920, h / 1080);
  s.style.transform = `translate(${(w - 1920 * k) / 2}px, ${(h - 1080 * k) / 2}px) scale(${k})`;
  // Diagnostic d'affichage : ajouter ?diag=1 à l'adresse
  if (new URLSearchParams(location.search).has('diag')) {
    let d = document.getElementById('diag');
    if (!d) { d = document.createElement('div'); d.id = 'diag'; document.body.appendChild(d); }
    d.textContent = `fenêtre ${innerWidth}×${innerHeight} · visible ${Math.round(v?.width ?? 0)}×${Math.round(v?.height ?? 0)} (zoom ${v?.scale ?? '?'}) · écran ${screen.width}×${screen.height} · densité ${devicePixelRatio} · échelle ${k.toFixed(3)}`;
  }
}

export function demarrer() {
  modeles = JSON.parse($('scene').dataset.modeles || '{}');
  theme();
  echelle();
  addEventListener('resize', echelle);
  window.visualViewport?.addEventListener('resize', echelle);
  document.addEventListener('fullscreenchange', () => setTimeout(echelle, 200));
  // Bouton discret plein écran / sortie (en bas à gauche)
  document.getElementById('mode-theme')?.addEventListener('click', changerTheme);
  const pe = document.getElementById('plein-ecran');
  pe?.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => { /* refusé par le navigateur */ });
  });
  document.addEventListener('fullscreenchange', () => { pe?.setAttribute('aria-label', document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'); pe?.setAttribute('title', document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran'); });
  document.querySelectorAll<HTMLElement>('#points button').forEach((b) => b.addEventListener('click', () => { pauseJusqua = Date.now() + 120000; montrer(Number(b.dataset.e)); }));
  montrer(fige ?? 0);
  horloge();
  relire();
  dessiner();
  charger();
  imagesInit();
  setInterval(tic, 1000);
  // Actualisation calée sur la minute pile (hh:mm:00), même si la page a été ouverte en cours de minute
  const aLaMinute = () => setTimeout(() => { charger(); soleil(); theme(); nouvelleVersion(); aLaMinute(); }, 60000 - (Date.now() % 60000) + 150);
  aLaMinute();
  setInterval(() => { satellite(); radar(); }, 5 * 60000);
  setInterval(arome, 15 * 60000);
  // Rechargement complet chaque nuit (nouvelle version du site, mémoire du navigateur de la télé)
  setTimeout(() => location.reload(), (() => { const n = new Date(); const t = new Date(n); t.setHours(4, 0, 0, 0); if (t <= n) t.setDate(t.getDate() + 1); return t.getTime() - n.getTime(); })());
}
