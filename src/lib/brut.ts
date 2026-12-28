// METAR et TAF bruts de l'appli membres (onglet Météo) : un seul rendu pour LFOB et les terrains voisins.
// Rien n'est décodé (choix d'Hugo) : le message brut, découpé en une ligne par groupe d'évolution
// (TEMPO, BECMG, FM, PROB, INTER, en gras et en retrait), avec en orange les groupes qui mettent en VFR spécial
// (visibilité sous 5 km, plafond BKN/OVC/VV sous 1500 ft). Chaque bloc a un liseré à la couleur de sa catégorie.
import { categorie, vfrSpecial, pastilleVfrSpecial, RAPPEL_VFR_SPECIAL, type Voisin } from './aero';

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const MOTS = /^(TEMPO|BECMG|NOSIG|INTER|PROB\d{2}|FM\d{6})$/;

// Une ligne par groupe d'évolution ; « PROB30 TEMPO » reste sur la même ligne.
// Sans « lookbehind » (?<!…) dans l'expression : les iPad/iPhone avant iOS 16.4 refusent toute la page à cause de lui.
const DEBUT = /^(?:TEMPO|BECMG|INTER|FM\d{6}|PROB\d{2})\b/;
export const lignes = (raw: string) => {
  const out: string[] = [];
  for (const m of raw.trim().split(/\s+/)) {
    const prec = out[out.length - 1];
    if (prec !== undefined && (!DEBUT.test(m) || /(?:^|\s)PROB\d{2}$/.test(prec))) out[out.length - 1] = prec + ' ' + m;
    else out.push(m);
  }
  return out;
};

// VFR spécial d'une ligne (on retire le mot d'évolution pour lire visibilité et plafond)
const vfrLigne = (l: string) => vfrSpecial(l.replace(/^(PROB\d{2}\s+)?(TEMPO|BECMG|INTER)\s+/, '').replace(/^PROB\d{2}\s+/, ''));

function mot(t: string) {
  if (MOTS.test(t)) return `<b>${esc(t)}</b>`;
  if (/^\d{4}$/.test(t) && Number(t) < 5000) return `<em>${esc(t)}</em>`;
  const p = t.match(/^(?:BKN|OVC|VV)(\d{3})/);
  if (p && Number(p[1]) * 100 < 1500) return `<em>${esc(t)}</em>`;
  // « -SHRA », « +TSRA » : pas de retour à la ligne après le signe
  return /^[-+]/.test(t) ? `<span class="nw">${esc(t)}</span>` : esc(t);
}
const rendreLignes = (raw: string) => lignes(raw).map((l, i) => `<span class="ln${i ? ' suite' : ''}">${l.split(/\s+/).map(mot).join(' ')}</span>`).join('');

const pastilleCat = (c: string) => (c ? `<span class="pcat ${c}"><i></i>${c}</span>` : '');

// Un bloc : liseré + titre (METAR, TAF ou code du terrain) + pastilles + message brut
function bloc(o: { titre: string; nom?: string; raw: string; cat: string; svfr?: string; avant?: string; note?: string; grand?: boolean }) {
  return `<div class="sec ${o.cat}"><div class="lb"><span class="lbt">${esc(o.titre)}</span>${o.nom ? `<span class="nm">${esc(o.nom)}</span>` : ''}${o.note ?? ''}<span class="pp">${o.avant ?? ''}${o.svfr ?? ''}${pastilleCat(o.cat)}</span></div>`
    + `<div class="brut${o.grand ? ' grand' : ''}">${rendreLignes(o.raw)}</div></div>`;
}

// Catégorie du TAF : sa période de base (avant le premier TEMPO, BECMG, FM, PROB ou INTER)
const baseTaf = (raw: string) => lignes(raw)[0];

export function rendreLfob(metar: string | null, taf: string | null, vieux: string | null = null) {
  const lm = metar ? lignes(metar) : [];
  // METAR : « VFR spécial » si l'observation l'impose, « VFR spécial possible » si seulement la tendance (TEMPO, BECMG)
  const mNow = lm.length ? vfrSpecial(lm[0]) : '';
  const mPos = lm.slice(1).some((l) => vfrLigne(l));
  // TAF : plus de pastille « Possible VFR spécial » (Hugo, 2026-12-12)
  const avis = vieux ? `<span class="vieux">${esc(vieux)}</span>` : '';
  const m = metar
    ? bloc({ titre: 'METAR', raw: metar, cat: categorie(metar), svfr: mNow ? pastilleVfrSpecial('svfr') : mPos ? pastilleVfrSpecial('svfr', true) : '', note: avis, grand: true })
    : `<div class="sec"><div class="lb"><span class="lbt">METAR</span></div><p class="vide">Pas de METAR reçu. Consultez <a href="https://aeroweb.meteo.fr/#/login" target="_blank" rel="noopener">AEROWEB</a>.</p></div>`;
  const t = taf
    ? bloc({ titre: 'TAF', raw: taf, cat: categorie(baseTaf(taf)), })
    : `<div class="sec"><div class="lb"><span class="lbt">TAF</span></div><p class="vide">Pas de TAF reçu. Consultez <a href="https://aeroweb.meteo.fr/#/login" target="_blank" rel="noopener">AEROWEB</a>.</p></div>`;
  const cond = mNow || mPos ? `<p class="svfr-cond">${esc(RAPPEL_VFR_SPECIAL)}</p>` : '';
  return `<div class="secs">${m}${t}</div>${cond}`;
}

// Terrains voisins : même bloc que LFOB. Pastille VFR spécial (une au plus) seulement pour les terrains à CTR,
// sauf Roissy, Orly et Évreux (choix d'Hugo, 2026-12-12). L'encart des minimas reste propre à LFOB.
const CTR_SVFR = new Set(['LFAQ', 'LFAT', 'LFOP', 'LFPT']);
// Terrains militaires : badge « MIL » à côté de la pastille de catégorie (Hugo, 2026-12-12)
const MILITAIRES = new Set(['LFOE']);
export const rendreVoisinsBruts = (l: Voisin[]) => l.map((v) => {
  const r = v.raw.replace(/^(METAR|SPECI)\s+/, '');
  const [id, ...reste] = r.split(' ');
  const raw = reste.join(' ');
  let svfr = '';
  if (CTR_SVFR.has(id)) {
    const lm = lignes(raw);
    // Voisins : seulement « VFR spécial » sur l'observation, jamais « Possible » (Hugo, 2026-12-15)
    svfr = vfrSpecial(lm[0]) ? pastilleVfrSpecial('svfr') : '';
  }
  // Badge MIL avant la pastille de catégorie (Hugo)
  const avant = MILITAIRES.has(id) ? '<span class="mil">MIL</span>' : '';
  return bloc({ titre: id, nom: v.nom, raw, cat: categorie(r), svfr, avant });
}).join('');
