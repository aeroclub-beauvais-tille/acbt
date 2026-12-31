// Liste des NOTAM : même rendu sur le tableau de bord TV et dans l'espace membre.
// Données : API /dashboard/api/donnees (TV) ou /membre/api/notam (appli), toutes deux via lireNotam() (SIA, ou FAA s'il ne répond pas ou en donne moins).

import { dansHoraires, direHoraires, lireHoraires } from './horaires-notam';

export interface Notam { numero: string; snow?: boolean; sujet: string | null; debut: string | null; fin: string | null; texte: string; texteFr?: string | null; horaires?: string | null; brut?: string | null }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const p2 = (n: number) => String(n).padStart(2, '0');
const utc = (iso: string | null) => (iso ? new Date(iso) : null);
const hUtc = (d: Date) => `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
const jmUtc = (d: Date) => `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}`;

// Badge carré par catégorie (2 premières lettres du code Q) : lettre + nom, façon ForeFlight
const ANTENNE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 11v10"/><circle cx="12" cy="9" r="1.6" fill="currentColor"/><path d="M8.5 5.5a5 5 0 0 0 0 7M15.5 5.5a5 5 0 0 1 0 7M5.5 3a9 9 0 0 0 0 12.5M18.5 3a9 9 0 0 1 0 12.5"/></svg>';
const CATS: [RegExp, string, string, string][] = [
  [/^M[XY]/, 'TWY', 'Taxiway', 'jaune'], [/^M[KNP]/, 'APN', 'Aire de trafic', 'jaune'], [/^M/, 'RWY', 'Piste', 'rouge'],
  [/^L/, 'LGT', 'Balisage', 'jaune'], [/^[NI]/, ANTENNE, 'Radionav', 'gris'], [/^G/, 'GNSS', 'GNSS', 'bleu'],
  [/^C/, 'COM', 'Comm', 'bleu'], [/^[AR]/, 'AIR', 'Espace', 'violet'], [/^P/, 'PROC', 'Procédure', 'violet'],
  [/^O[BL]/, 'OBST', 'Obstacle', 'gris'],
  [/^W/, 'ACT', 'Activité', 'violet'], [/^S/, 'SVC', 'Service', 'gris'], [/^F/, 'AD', 'Aérodrome', 'gris'],
];
// Ordre d'affichage des NOTAM par badge (après « actif / hors horaires / à venir ») : pistes d'abord
const ORDRE = ['RWY', 'TWY', 'APN', 'LGT', ANTENNE, 'GNSS', 'COM', 'AIR', 'PROC', 'ACT', 'SVC', 'AD', 'INFO'];
const cat = (q: string | null) => CATS.find(([re]) => re.test(q || '')) ?? [null, 'INFO', 'Divers', 'gris'] as const;
// Mots d'indisponibilité en rouge (abréviations développées comme ForeFlight)
const ROUGES = /\b(CLSD|CLOSED|U\/S|UNSERVICEABLE|OUT OF ORDER|OUT OF SERVICE|NOT AVBL|NOT AVAILABLE|SUSPENDED|PROHIBITED|FORBIDDEN|UNUSABLE|INUTILISABLES?|HORS SERVICE|FERMEE?S?|INTERDITE?S?|SUSPENDUE?S?|INDISPONIBLES?|WITHDRAWN)\b/g;
// Retours à la ligne du NOTAM gardés (tirets, horaires), comme sur SOFIA-Briefing
const texteNotam = (t: string) => esc(t).replace(/\n/g, '<br>').replace(ROUGES, (m) => `<em>${m === 'CLSD' ? 'CLOSED' : m === 'U/S' ? 'UNSERVICEABLE' : m === 'NOT AVBL' ? 'NOT AVAILABLE' : m}</em>`);
export const actif = (debut: string | null) => { const d = utc(debut); return !!d && d.getTime() <= Date.now(); };
function validite(debut: string | null, fin: string | null) {
  const d = utc(debut), f = fin && /^\d{4}-/.test(fin) ? new Date(fin) : null;
  const t = (x: Date) => `${jmUtc(x)} · ${hUtc(x)}`;
  if (!d) return '';
  if (fin === 'PERM') return `Depuis le ${t(d)} · permanent`;
  return d.getTime() <= Date.now() ? (f ? `Jusqu’au ${t(f)} UTC` : '') : `${t(d)} → ${f ? t(f) : '…'} UTC`;
}

// Procédures (SID, STAR, approches) à part : elles concernent surtout les vols IFR.
// La source renvoie parfois le même NOTAM deux fois : un seul par numéro.
// Tri : SNOWTAM, puis actifs, hors horaires et à venir, puis par catégorie (pistes d'abord), puis les plus récents.
export const trierNotam = (liste: Notam[] = []) => trier(liste, false);
export const proceduresNotam = (liste: Notam[] = []) => trier(liste, true);
function trier(liste: Notam[], procedures: boolean) {
  const vus = new Set<string>();
  const rang = new Map(liste.map((x) => [x, !actif(x.debut) ? 2 : horsHoraires(x) ? 1 : 0]));
  return [...liste].filter((x) => { const k = x.numero || x.texte; if (vus.has(k)) return false; vus.add(k); return true; })
    .filter((x) => (!x.snow && cat(x.sujet)[1] === 'PROC') === procedures)
    .sort((a, b) => Number(b.snow) - Number(a.snow) || rang.get(a)! - rang.get(b)! || ORDRE.indexOf(cat(a.sujet)[1]) - ORDRE.indexOf(cat(b.sujet)[1]) || String(b.debut).localeCompare(String(a.debut)));
}

export function ligneNotam(x: Notam, sup = false) {
  const [, l, nom, coul] = sup ? [null, 'SUP', 'SUP AIP', 'gris'] : x.snow ? [null, 'SNOW', 'SNOWTAM · état des pistes', 'neige'] : cat(x.sujet);
  return `<div class="n"><span class="ic ${coul}${l.length > 2 && !l.startsWith('<') ? ' l' + l.length : ''}" title="${nom}">${l}</span><div><b>${texteNotam(x.texteFr || x.texte)} <span class="no">${esc(x.numero || '')}</span></b><small>${etatNotam(x)}</small></div></div>`;
}

export const NOTAM_INFO = 'hors obstacles et procédures IFR';
/** Provenance d'une liste : « Source SIA · lue à 09:49 LT » ; date ajoutée et mention de la panne si c'est une ancienne liste. */
export interface Provenance { source?: string; lu?: string; secours?: boolean; complement?: number }
export function sourceNotam({ source, lu, secours, complement }: Provenance) {
  const nom = source === 'SIA' ? `SIA (SOFIA-Briefing)${complement ? ', FAA au-delà de 4 jours' : ''}` : 'FAA';
  if (!lu) return `Source ${nom}`;
  const h = new Date(lu).toLocaleString('fr-FR', { ...(secours ? { day: '2-digit', month: '2-digit' } : {}), hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  return secours ? `Sources en panne : liste du ${h.replace(/,? /, ' à ')} LT` : `Source ${nom} · lue à ${h} LT`;
}
export const NOTAM_VIDE = 'Aucun NOTAM en vigueur (hors obstacles et procédures IFR).';
export const notamIndispo = (raison?: string) => raison === 'cle' ? 'En attente de la clé de l’API NOTAM (FAA) dans Cloudflare.' : raison === 'inconnu' ? 'Terrain inconnu du SIA.' : 'NOTAM indisponibles pour le moment.';

// Position du terrain, lue dans la ligne Q (« 4927N00207E005 ») : pour les horaires liés au lever et au coucher du soleil
function position(brut?: string | null) {
  const m = String(brut || '').match(/\b(\d\d)(\d\d)([NS])(\d{3})(\d\d)([EW])/);
  return m ? { lat: (+m[1] + +m[2] / 60) * (m[3] === 'S' ? -1 : 1), lon: (+m[4] + +m[5] / 60) * (m[6] === 'W' ? -1 : 1) } : null;
}
const decalageParis = (t: number) => { const h = (tz: string) => new Date(new Date(t).toLocaleString('en-US', { timeZone: tz })).getTime(); return Math.round((h('Europe/Paris') - h('UTC')) / 60000); };
/** NOTAM en vigueur, mais en dehors de ses jours ou de ses heures. Horaire non reconnu : false. */
function horsHoraires(x: Notam) {
  const g = x.horaires ? lireHoraires(x.horaires) : null;
  return !!g && dansHoraires(g, Date.now(), position(x.brut)) === false;
}
/** Badge, horaires (champ D) et validité. Plusieurs groupes ou une exception : une ligne par groupe, « Sauf… » en dessous. */
function etatNotam(x: Notam) {
  const valide = esc(validite(x.debut, x.fin));
  const badge = (hors: boolean) => (!actif(x.debut) ? '' : hors ? '<span class="actif hors">HORS HORAIRES</span>' : '<span class="actif">ACTIF</span>');
  if (!x.horaires) return badge(false) + valide;
  const g = lireHoraires(x.horaires);
  if (!g) return `${badge(false)}<span class="cren"><span class="h">${esc(x.horaires)} UTC</span></span>${valide}`;
  const debut = utc(x.debut), fin = x.fin && /^\d{4}-/.test(x.fin) ? new Date(x.fin) : null;
  const l = direHoraires(g, decalageParis(Math.max(Date.now(), debut?.getTime() ?? 0)), debut, fin);
  const ligne = (c: (typeof l)[number]) => `<span class="j">${esc(c.jours)}</span><span class="h">${c.heures.map((h, i) => `<span>${esc(h)}${i < c.heures.length - 1 ? ',' : h === '24 h/24' ? '' : ' LT'}</span>`).join(' ')}${c.sauf ? `<span class="sauf">Sauf ${esc(c.sauf)}</span>` : ''}</span>`;
  const b = badge(horsHoraires(x));
  if (l.length === 1 && !l[0].sauf) return `${b}<span class="cren">${ligne(l[0])}</span>${valide}`;
  // Plusieurs groupes ou une exception : un seul bloc, une ligne par groupe, l'exception sous ses heures
  return `${b}${valide}<br><span class="cren tab">${l.map(ligne).join('')}</span>`;
}
export function detailNotam(x: Notam) {
  // Uniquement le NOTAM brut, en anglais officiel (les autres infos sont déjà sur la ligne : choix du club, 25/11 ;
  // la liste montre le texte français du SIA, la fiche garde l'anglais : choix d'Hugo, 30/12)
  return `<pre class="nd-brut">${esc(x.brut || `${x.numero || ''}\n${x.texte}`)}</pre>`;
}
