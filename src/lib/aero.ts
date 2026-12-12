// Vents en altitude (AROME) et METAR des terrains voisins : rendu partagé par la TV et l'appli membres.
export type Altitude = { heures: string[]; niveaux: { nom: string; dir: number[]; ff: number[]; t: number[] }[] };
export type Voisin = { id: string; nom: string; raw: string; obs?: string };

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function rendreAltitude(a: Altitude) {
  const fleche = (d: number) => `<svg class="fl" viewBox="0 0 24 24" style="transform:rotate(${d}deg)"><path d="M12 3v16M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const h = a.heures.map((t) => `${t.slice(11, 13)} h UTC`);
  let o = `<table class="alt"><tr><th>Niveau</th>${h.map((x) => `<th>${x}</th>`).join('')}</tr>`;
  for (const n of a.niveaux) o += `<tr><td>${esc(n.nom)}</td>${n.dir.map((d, i) => `<td>${fleche(d)}${String(Math.round(d / 10) * 10).padStart(3, '0')}/${Math.round(n.ff[i])} <span class="t">${n.t[i] > 0 ? '+' : ''}${Math.round(n.t[i])}°</span></td>`).join('')}</tr>`;
  return o + '</table>';
}

// Catégorie de vol à partir du METAR brut : visibilité et plafond (BKN/OVC/VV).
// Seule l'observation compte : la tendance (TEMPO, BECMG, NOSIG) et les remarques (RMK) sont ignorées.
export function categorie(brut: string) {
  const raw = ` ${brut} `.split(/\s(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0] + ' ';
  const cavok = /\bCAVOK\b/.test(raw);
  const v = cavok ? 9999 : Number(raw.match(/\s(\d{4})(?:NDV)?\s/)?.[1] ?? 9999);
  const pl = [...raw.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)].map((m) => Number(m[1]) * 100);
  const c = pl.length ? Math.min(...pl) : 99999;
  return c < 500 || v < 1500 ? 'LIFR' : c < 1000 || v < 5000 ? 'IFR' : c <= 3000 || v <= 8000 ? 'MVFR' : 'VFR';
}

// VFR spécial (SERA.5005 b et SERA.5010) à partir d'un message brut ou d'un groupe (TEMPO, période de TAF) :
// « svfr » = visibilité < 5 km ou plafond < 1500 ft (clairance VFR spécial nécessaire en CTR).
// Comme categorie(), on ne lit que la partie avant TEMPO / BECMG / NOSIG / RMK.
export function vfrSpecial(brut: string): '' | 'svfr' {
  const raw = ` ${brut} `.split(/\s(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0] + ' ';
  if (/\bCAVOK\b/.test(raw)) return '';
  const vis = [...raw.matchAll(/\s(\d{4})(?:NDV)?(?=\s)/g)].map((m) => Number(m[1]));
  const v = vis.length ? Math.min(...vis) : 9999;
  const pl = [...raw.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)].map((m) => Number(m[1]) * 100);
  const c = pl.length ? Math.min(...pl) : 99999;
  return v < 5000 || c < 1500 ? 'svfr' : '';
}
// Pastille : « VFR spécial » pour l'observation, « Possible VFR spécial » pour une prévision (TEMPO, PROB, TAF)
export const pastilleVfrSpecial = (k: '' | 'svfr', possible = false) => !k ? '' : `<span class="svfr">${possible ? 'Possible VFR spécial' : 'VFR spécial'}</span>`;

// Rappel affiché seulement quand une pastille VFR spécial apparaît (SERA.5010)
export const RAPPEL_VFR_SPECIAL = 'Minimas VFR spécial\nVisi\u00a0≥\u00a01500\u00a0m · plafond\u00a0≥\u00a0600\u00a0ft\u00a0AAL\nHors des nuages et en vue du\u00a0sol\nDéclenché sous les minimas VMC\u00a0: visi\u00a0<\u00a05000\u00a0m ou plafond\u00a0<\u00a01500\u00a0ft';

export const nomCategorie = (c: string) => (c === 'VFR' ? 'Conditions VFR' : c === 'MVFR' ? 'VFR marginal' : c === 'IFR' ? 'Conditions IFR' : c === 'LIFR' ? 'IFR bas' : '');

