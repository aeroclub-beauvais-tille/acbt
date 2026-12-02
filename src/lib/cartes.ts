// Cartes météo du tableau de bord TV (/dashboard, écran 5), à la place de la WINTEM d'Aéroweb :
// - WINTEM du club : vent (barbules) et température à FL020, FL050, FL100 sur le nord de la France ;
// - carte des fronts du DWD, recadrée sur la France.
// Données préparées par functions/_cartes.js (Open-Meteo, modèles Météo-France ; DWD).
// Couleurs réglables par page : --cm-mer, --cm-terre, --cm-voisin, --cm-trait, --cm-encre, --cm-barbule, --cm-halo (liseré), --cm-chaud, --cm-froid.
import { FOND, FRANCE, VOISINS } from './fond-carte';

export type Grille = {
  grille: { lat0: number; dlat: number; nlat: number; lon0: number; dlon: number; nlon: number };
  heures: string[];
  v: (number | null)[][][];
};
export type Cartes = { grille: Grille | null; fronts: string | null };

export const NIVEAUX = ['FL020', 'FL050', 'FL100'];
const { w: W, h: H } = FOND;
const P = (lon: number, lat: number): [number, number] => [
  ((lon - FOND.lon0) / (FOND.lon1 - FOND.lon0)) * W,
  ((FOND.lat1 - lat) / (FOND.lat1 - FOND.lat0)) * H,
];
const f1 = (x: number) => x.toFixed(1);

const VILLES: [string, number, number][] = [
  ['Paris', 2.35, 48.86], ['Lille', 3.06, 50.63], ['Rouen', 1.1, 49.44], ['Caen', -0.37, 49.18], ['Reims', 4.03, 49.26],
  ['Orléans', 1.9, 47.9], ['Rennes', -1.68, 48.11], ['Tours', 0.69, 47.39], ['Cherbourg', -1.62, 49.64],
];

const STYLE = `<style>
.cm-mer{fill:var(--cm-mer,#cfdcec)}.cm-fr{fill:var(--cm-terre,#f6f8fb);stroke:var(--cm-trait,#8f9bb0);stroke-width:1.3}
.cm-vo{fill:var(--cm-voisin,#e4e8ef);stroke:var(--cm-trait,#8f9bb0);stroke-width:.8}
.cm-v{fill:var(--cm-encre,#55607a);font-size:13px;font-weight:600}.cm-vp{fill:var(--cm-encre,#55607a)}
.cm-b{stroke:var(--cm-barbule,#0b2a5b);fill:var(--cm-barbule,#0b2a5b);stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}
.cm-bh{stroke:var(--cm-halo,#ffffff);fill:var(--cm-halo,#ffffff);stroke-width:6.9;stroke-linecap:round;stroke-linejoin:round}
.cm-tc,.cm-tf{font-weight:800;font-size:22px;paint-order:stroke;stroke:var(--cm-halo,#ffffff);stroke-width:5px;stroke-linejoin:round}.cm-tc{fill:var(--cm-chaud,#c0141f)}.cm-tf{fill:var(--cm-froid,#1f4fd1)}
</style>`;

const DEFS = `<defs>
<clipPath id="cm-cadre"><rect width="${W}" height="${H}"/></clipPath></defs>`;

function fond() {
  return `<rect class="cm-mer" width="${W}" height="${H}"/><path class="cm-vo" d="${VOISINS}"/><path class="cm-fr" d="${FRANCE}"/>`;
}

function villes() {
  let s = '';
  for (const [n, lo, la] of VILLES) {
    const [x, y] = P(lo, la);
    if (x < 10 || x > W - 40 || y < 10 || y > H - 10) continue;
    s += `<circle class="cm-vp" cx="${f1(x)}" cy="${f1(y)}" r="2.4"/><text class="cm-v" x="${f1(x + 5)}" y="${f1(y + 12)}">${n}</text>`;
  }
  return s; // LFOB : repère au centre posé par la page, identique aux cartes satellite et radar
}

const svg = (contenu: string, titre: string) =>
  `<svg class="cm" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${titre}" xmlns="http://www.w3.org/2000/svg" font-family="inherit">${STYLE}${DEFS}<g clip-path="url(#cm-cadre)">${contenu}</g></svg>`;

// Points de la grille : [lon, lat, valeurs]
function points(g: Grille, ech: number) {
  const { lat0, dlat, nlat, lon0, dlon, nlon } = g.grille;
  const l: { i: number; j: number; lon: number; lat: number; v: (number | null)[] }[] = [];
  for (let i = 0; i < nlat; i++) for (let j = 0; j < nlon; j++) l.push({ i, j, lat: lat0 + i * dlat, lon: lon0 + j * dlon, v: g.v[ech]?.[i * nlon + j] ?? [] });
  return l;
}

// Barbule de vent : hampe vers la direction d'où vient le vent, barbe = 10 kt, demi-barbe = 5 kt, fanion = 50 kt
// Dessinée deux fois : liseré (cm-bh, couleur du fond) puis trait (cm-b), pour rester lisible sur la mer comme sur la terre.
const L = 44; // longueur de la hampe (choix C d'Hugo, 02/12 : symboles environ 1,5 fois plus grands)
function barbule(x: number, y: number, dir: number, kt: number, cls: string) {
  const k0 = Math.round(kt / 5) * 5;
  if (k0 < 5) return `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="7" fill="none"/>`;
  const a = (dir * Math.PI) / 180, b = L * 0.43, e = L / 5.6;
  const ux = Math.sin(a), uy = -Math.cos(a), px = -uy, py = ux;
  const ex = x + ux * L, ey = y + uy * L;
  const pt = (t: number) => [ex - ux * t, ey - uy * t];
  let s = `<line class="${cls}" x1="${f1(x)}" y1="${f1(y)}" x2="${f1(ex)}" y2="${f1(ey)}"/><circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(L / 12)}"/>`;
  let k = k0, pos = 0;
  while (k >= 50) {
    const [x1, y1] = pt(pos), [x2, y2] = pt(pos + e * 1.4);
    s += `<polygon class="${cls}" points="${f1(x1)},${f1(y1)} ${f1(x1 + px * b)},${f1(y1 + py * b)} ${f1(x2)},${f1(y2)}"/>`;
    k -= 50; pos += e * 1.8;
  }
  while (k >= 10) {
    const [x1, y1] = pt(pos);
    s += `<line class="${cls}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x1 + px * b + (ux * b) / 3)}" y2="${f1(y1 + py * b + (uy * b) / 3)}"/>`;
    k -= 10; pos += e;
  }
  if (k >= 5) {
    if (pos === 0) pos = e;
    const [x1, y1] = pt(pos);
    s += `<line class="${cls}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x1 + (px * b) / 2 + (ux * b) / 6)}" y2="${f1(y1 + (py * b) / 2 + (uy * b) / 6)}"/>`;
  }
  return s;
}

/** WINTEM du club : niveau 0 = FL020 (950 hPa), 1 = FL050 (850 hPa), 2 = FL100 (700 hPa) */
export function wintem(g: Grille, ech: number, niveau: number) {
  let s = fond() + villes(), liseres = '', traits = '', temps = '';
  for (const p of points(g, ech)) {
    // Un point sur deux, en damier (choix C d'Hugo, 02/12) : moins chargé, lisible de loin
    if ((p.i + p.j) % 2) continue;
    const [d, ff, t] = [p.v[niveau * 3], p.v[niveau * 3 + 1], p.v[niveau * 3 + 2]];
    if (d == null || ff == null || t == null) continue;
    const [x, y] = P(p.lon, p.lat);
    liseres += barbule(x, y, d, ff, 'cm-bh');
    traits += barbule(x, y, d, ff, 'cm-b');
    // Température du côté opposé à la hampe (sous le vent), pour ne jamais chevaucher la barbule ; jamais coupée au bord
    const tt = Math.round(t), a = (d * Math.PI) / 180, k = ff < 2.5 ? 0 : 1;
    const tx = Math.max(29, Math.min(W - 29, x - Math.sin(a) * 30 * k)), ty = y + Math.cos(a) * 30 * k + (k ? 0 : 30);
    temps += `<text class="${tt < 0 ? 'cm-tf' : 'cm-tc'}" x="${f1(tx)}" y="${f1(ty)}" text-anchor="middle" dominant-baseline="central">${tt > 0 ? '+' : ''}${tt}°</text>`;
  }
  return svg(s + liseres + traits + temps, `Vent et température ${NIVEAUX[niveau]}`);
}

// Carte des fronts du DWD, recadrée sur LFOB aux proportions de la case de la TV (608 × 830)
// (fractions de l'image d'origine, qui fait environ 4389 × 3114 px)
const CADRE = { x0: 0.4442, x1: 0.6864, y0: 0.3497, y1: 0.8154 }; // centré sur LFOB (≈ 2481 × 1814 px)
export function fronts(adresse: string, t: string | null) {
  const lx = CADRE.x1 - CADRE.x0;
  // translate(%) se rapporte à l'image elle-même : le recadrage ne dépend pas de la taille du cadre
  const style = `width:${f1(100 / lx)}%;transform:translate(${(-CADRE.x0 * 100).toFixed(2)}%,${(-CADRE.y0 * 100).toFixed(2)}%)`;
  return `<div class="cm-fronts"><img src="${adresse}?t=${t ?? ''}" alt="Carte des fronts" style="${style}" decoding="async"></div>`;
}

/** « 25/11 00 h UTC » à partir de AAAAMMJJHHMM */
export const heureFronts = (t: string | null) => (t ? `${t.slice(6, 8)}/${t.slice(4, 6)} ${t.slice(8, 10)} h UTC` : '');
/** « 12 h UTC » pour une échéance de la grille */
export const heureEch = (g: Grille, ech: number) => (g.heures[ech] ? `${g.heures[ech].slice(11, 13)} h UTC` : '');

/** Styles communs (à mettre une fois dans la page) */
export const CSS_CARTES = `.cm{display:block;width:100%;height:auto}
.cm-fronts{position:relative;overflow:hidden;width:100%;height:100%;background:#8a97ab}
.cm-fronts img{position:absolute;left:0;top:0;max-width:none;height:auto}
`;
