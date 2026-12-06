// Givrage carburateur : diagramme de la CAA britannique (Safety Sense Leaflet 14, repris par la DGAC et l'AAIB),
// qui croise la température de l'air et le point de rosée. Bornes relevées sur le diagramme, rangée par rangée
// de point de rosée (de -14,75 °C à +29,25 °C, pas de 0,5 °C) : pour chaque rangée, température à laquelle
// se termine chaque zone en allant vers l'air plus sec (sévère tous régimes, modéré, sévère en descente, léger).
// Bornes lissées (moyenne glissante) pour gommer les petites irrégularités du relevé.
// Au-delà de la dernière borne : risque faible. Indicateur seulement : ne remplace pas l'usage du réchauffage carburateur.
const TD0 = -14.75, PAS = 0.5;
const BORNES: [number, number, number, number][] = [
  [-14.8, -14.8, -14.8, -14.8],
  [-14.2, -14.2, -14.2, -11.1],
  [-13.8, -13.8, -13.8, -10.3],
  [-13.2, -13.2, -13.2, -9.3],
  [-12.8, -12.8, -12.8, -8.2],
  [-12.2, -12.2, -12.2, -7.0],
  [-11.8, -11.8, -11.8, -5.7],
  [-11.2, -11.2, -11.2, -4.4],
  [-10.8, -10.8, -10.8, -3.0],
  [-10.2, -10.2, -10.2, -1.6],
  [-9.8, -9.8, -9.8, -0.2],
  [-9.2, -9.2, -9.2, 1.3],
  [-8.8, -8.8, -8.8, 2.7],
  [-8.2, -8.2, -8.2, 4.2],
  [-7.8, -7.8, -6.0, 5.5],
  [-7.2, -7.2, -4.7, 6.6],
  [-6.8, -6.8, -3.2, 7.6],
  [-6.2, -6.2, -1.6, 8.5],
  [-5.8, -5.8, -0.0, 9.3],
  [-5.2, -5.2, 1.6, 10.2],
  [-4.8, -4.8, 3.2, 11.1],
  [-4.2, -4.2, 4.7, 12.0],
  [-3.8, -3.8, 6.1, 13.0],
  [-3.2, -3.2, 7.4, 14.0],
  [-2.8, -2.8, 8.7, 14.9],
  [-2.2, -2.2, 9.9, 15.8],
  [-1.8, 1.1, 11.2, 16.7],
  [0.4, 2.9, 12.3, 17.6],
  [1.8, 4.9, 13.5, 18.4],
  [3.3, 6.9, 14.6, 19.3],
  [4.7, 8.7, 15.7, 20.1],
  [5.9, 10.2, 16.6, 20.9],
  [7.0, 11.6, 17.5, 21.8],
  [7.9, 12.8, 18.4, 22.5],
  [8.7, 13.9, 19.1, 23.3],
  [9.4, 14.9, 19.9, 24.1],
  [10.1, 15.8, 20.6, 24.8],
  [10.8, 16.6, 21.3, 25.5],
  [11.4, 17.4, 22.0, 26.2],
  [11.9, 18.2, 22.6, 26.9],
  [12.3, 18.8, 23.3, 27.6],
  [12.7, 19.5, 23.8, 28.2],
  [13.1, 20.0, 24.4, 28.9],
  [13.5, 20.6, 24.9, 29.5],
  [13.8, 21.1, 25.5, 30.1],
  [14.2, 21.6, 25.9, 30.7],
  [14.5, 22.0, 26.4, 31.3],
  [14.7, 22.4, 26.8, 31.9],
  [14.9, 22.8, 27.3, 32.4],
  [15.0, 23.1, 27.6, 32.9],
  [15.0, 23.4, 28.0, 33.4],
  [15.1, 23.6, 28.3, 33.8],
  [15.1, 23.9, 28.6, 34.1],
  [15.1, 24.1, 28.9, 34.5],
  [15.1, 24.3, 29.1, 34.8],
  [15.1, 24.4, 29.3, 35.1],
  [15.1, 24.6, 29.5, 35.3],
  [15.1, 24.7, 29.7, 35.5],
  [15.2, 24.8, 29.8, 35.8],
  [14.8, 24.9, 30.0, 36.0],
  [15.2, 24.9, 30.2, 36.1],
  [15.8, 25.0, 30.4, 36.3],
  [16.2, 25.0, 30.6, 36.4],
  [16.8, 24.9, 30.8, 36.5],
  [17.2, 24.9, 31.0, 36.6],
  [17.8, 24.8, 31.1, 36.7],
  [18.2, 24.7, 31.1, 36.8],
  [18.8, 24.6, 31.2, 36.8],
  [19.2, 24.4, 31.2, 36.8],
  [19.8, 24.2, 31.1, 36.8],
  [20.2, 24.0, 31.1, 36.8],
  [20.8, 23.7, 31.0, 36.7],
  [21.2, 23.4, 30.9, 36.7],
  [21.8, 23.2, 30.7, 36.6],
  [22.2, 22.2, 30.4, 36.5],
  [22.8, 22.8, 30.2, 36.3],
  [23.2, 23.2, 29.9, 36.2],
  [23.8, 23.8, 29.7, 36.0],
  [24.2, 24.2, 29.4, 35.8],
  [24.8, 24.8, 29.0, 35.6],
  [25.2, 25.2, 28.7, 35.3],
  [25.8, 25.8, 28.3, 34.9],
  [26.2, 26.2, 28.0, 34.6],
  [26.8, 26.8, 26.8, 34.1],
  [27.2, 27.2, 27.2, 33.7],
  [27.8, 27.8, 27.8, 33.3],
  [28.2, 28.2, 28.2, 32.9],
  [28.8, 28.8, 28.8, 32.6],
  [29.2, 29.2, 29.2, 32.4],
];

// Niveaux : 4 sévère à tous régimes · 3 modéré en croisière, sévère en descente · 2 sévère en descente · 1 léger · 0 faible
export type NiveauGivrage = 0 | 1 | 2 | 3 | 4;
export const GIVRAGE = [
  { court: 'Faible', detail: '', long: 'Risque faible' },
  { court: 'Léger', detail: 'croisière ou descente', long: 'Givrage léger en croisière ou en descente' },
  { court: 'Sévère', detail: 'en descente', long: 'Givrage sévère en descente' },
  { court: 'Modéré', detail: 'sévère en descente', long: 'Givrage modéré en croisière, sévère en descente' },
  { court: 'Sévère', detail: 'tous régimes', long: 'Givrage sévère à tous les régimes' },
] as const;

// Bornes interpolées pour un point de rosée donné (null hors du diagramme)
function bornes(td: number) {
  const k = (td - TD0) / PAS;
  if (k < 0 || k > BORNES.length - 1) return null;
  const i = Math.min(Math.floor(k), BORNES.length - 2), f = k - i;
  return BORNES[i].map((b, j) => b + (BORNES[i + 1][j] - b) * f);
}

export function niveauGivrage(t: number | null | undefined, td: number | null | undefined): NiveauGivrage | null {
  if (t == null || td == null || !Number.isFinite(t) || !Number.isFinite(td)) return null;
  td = Math.min(td, t); // sursaturation (brouillard, nuage) : point de rosée = température
  const b = bornes(td);
  if (!b) return 0;
  return (t < b[0] ? 4 : t < b[1] ? 3 : t < b[2] ? 2 : t < b[3] ? 1 : 0) as NiveauGivrage;
}

// Point de rosée à partir de la température et de l'humidité relative (formule de Magnus)
export function pointDeRosee(t: number, hr: number) {
  const g = Math.log(Math.max(1, Math.min(100, hr)) / 100) + (17.62 * t) / (243.12 + t);
  return (243.12 * g) / (17.62 - g);
}

// Contours des zones (pour le dessin du diagramme) : chaque niveau est dessiné de la ligne des 100 % d'humidité
// jusqu'à sa borne droite, du plus large (léger) au plus fort ; les zones plus fortes se posent par-dessus (pas de jour entre elles)
export function zonesGivrage() {
  const td = BORNES.map((_, i) => TD0 + i * PAS);
  return [1, 2, 3, 4].map((n) => {
    const j = 4 - n; // colonne de la borne droite
    const ok = td.map((y, i) => BORNES[i][j] - y > 0.05);
    const idx = td.map((_, i) => i).filter((i) => ok[i] || ok[i - 1] || ok[i + 1]);
    const gauche = idx.map((i) => [td[i], td[i]] as [number, number]);
    const droite = idx.map((i) => [BORNES[i][j], td[i]] as [number, number]);
    return { niveau: n as NiveauGivrage, points: [...gauche, ...droite.reverse()] };
  });
}

/* ------------------------------------------------------------------ */
/* Rendu partagé (écran TV « Givrage carburateur »)                    */
/* ------------------------------------------------------------------ */
export interface Givrage {
  heures: string[];
  terrain: { t: (number | null)[]; td: (number | null)[] };
  niveaux: { nom: string; hpa: number; t: (number | null)[]; hr: (number | null)[] }[];
}
export interface PointGivrage { cle: string; nom: string; t: number; td: number; n: NiveauGivrage }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const deg = (v: number) => `${Math.round(v) > 0 ? '+' : ''}${Math.round(v)}°`;

// Lignes du tableau : terrain (METAR pour « maintenant », AROME ensuite) puis 2000, 5000 et 10000 ft
export function lignesGivrage(g: Givrage, metar?: { temperature: number | null; rosee: number | null } | null) {
  const td = (t: number | null, hr: number | null) => (t == null || hr == null ? null : pointDeRosee(t, hr));
  const ter = g.heures.map((_, i) => (i === 0 && metar?.temperature != null && metar?.rosee != null ? [metar.temperature, metar.rosee] : [g.terrain.t[i], g.terrain.td[i]]) as [number | null, number | null]);
  return [
    { cle: 'T', nom: 'Terrain', sous: i0(metar) ? 'METAR puis AROME' : 'AROME · 2 m', val: ter },
    ...g.niveaux.map((n) => ({ cle: n.nom.replace(/\D.*$/, '').replace(/000$/, ''), nom: n.nom, sous: `${n.hpa} hPa`, val: g.heures.map((_, i) => [n.t[i], td(n.t[i], n.hr[i])] as [number | null, number | null]) })),
  ];
}
const i0 = (m?: { temperature: number | null; rosee: number | null } | null) => m?.temperature != null && m?.rosee != null;

export function rendreGivrage(g: Givrage, metar?: { temperature: number | null; rosee: number | null } | null) {
  const lignes = lignesGivrage(g, metar);
  let o = `<table class="giv"><tr><th></th>${g.heures.map((h, i) => `<th>${i === 0 ? 'maint.' : `${h.slice(11, 13)} h`}</th>`).join('')}</tr>`;
  for (const l of lignes) {
    o += `<tr><td class="gn"><b>${esc(l.nom)}</b><small>${esc(l.sous)}</small></td>`;
    for (const [t, td] of l.val) {
      const n = niveauGivrage(t, td);
      if (n == null) { o += '<td><div class="gc gx">–</div></td>'; continue; }
      const z = GIVRAGE[n];
      o += `<td><div class="gc g${n}"><b>${z.court}</b>${z.detail ? `<small>${z.detail}</small>` : ''}<em>${deg(t!)} / ${deg(td!)}</em></div></td>`;
    }
    o += '</tr>';
  }
  return o + '</table>';
}

export const legendeGivrage = () => [4, 3, 2, 1, 0].map((n) => `<span class="gl"><i class="g${n}"></i>${GIVRAGE[n].long}</span>`).join('');

// Contour fermé lissé (Catmull-Rom en courbes de Bézier) : bords arrondis comme sur le diagramme d'origine
function courbe(p: number[][]) {
  p = p.filter((q, i) => i === 0 || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.5); // points confondus retirés
  const n = p.length, f = (v: number) => v.toFixed(1);
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], e = p[(i + 2) % n];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)},${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)},${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])},${f(c[1])}`;
  }
  return d + 'Z';
}

// Diagramme température / point de rosée avec les zones, et le point de chaque niveau à l'heure choisie
export function diagrammeGivrage(g: Givrage, metar?: { temperature: number | null; rosee: number | null } | null, h = 0) {
  const W = 600, H = 720, m = { g: 52, d: 16, h: 14, b: 44 };
  const T0 = -15, T1 = 35, D0 = -25, D1 = 30;
  const X = (t: number) => m.g + ((t - T0) / (T1 - T0)) * (W - m.g - m.d);
  const Y = (d: number) => H - m.b - ((d - D0) / (D1 - D0)) * (H - m.h - m.b);
  const clip = `<clipPath id="gv-clip"><rect x="${m.g}" y="${m.h}" width="${W - m.g - m.d}" height="${H - m.h - m.b}"/></clipPath>`;
  let s = `<svg class="gd" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><defs>${clip}</defs>`;
  // Quadrillage tous les 5 °C
  for (let t = T0; t <= T1; t += 5) s += `<line class="gq${t === 0 ? ' z' : ''}" x1="${X(t)}" y1="${Y(D0)}" x2="${X(t)}" y2="${Y(D1)}"/><text class="ga" x="${X(t)}" y="${H - m.b + 22}" text-anchor="middle">${t > 0 ? '+' : ''}${t}</text>`;
  for (let d = D0; d <= D1; d += 5) s += `<line class="gq${d === 0 ? ' z' : ''}" x1="${X(T0)}" y1="${Y(d)}" x2="${X(T1)}" y2="${Y(d)}"/><text class="ga" x="${m.g - 10}" y="${Y(d) + 5}" text-anchor="end">${d > 0 ? '+' : ''}${d}</text>`;
  s += `<g clip-path="url(#gv-clip)">`;
  // Zones, de la plus large (légère) à la plus forte
  for (const z of zonesGivrage()) s += `<path class="gz g${z.niveau}" d="${courbe(z.points.map(([t, d]) => [X(t), Y(d)]))}"/>`;
  // Air saturé (100 % d'humidité) : au-dessus, brouillard ou nuage
  s += `<polygon class="gsat" points="${X(T0)},${Y(T0)} ${X(D1)},${Y(D1)} ${X(T0)},${Y(D1)}"/><line class="g100" x1="${X(T0)}" y1="${Y(T0)}" x2="${X(D1)}" y2="${Y(D1)}"/>`;
  s += `<text class="gt" transform="translate(${X(2)},${Y(9)}) rotate(-42)">100 % d’humidité</text><text class="gt f" x="${X(-12)}" y="${Y(24)}">brouillard / nuage</text>`;
  // Points du jour
  const pts = lignesGivrage(g, metar).map((l) => ({ cle: l.cle, t: l.val[h]?.[0], td: l.val[h]?.[1] })).filter((p) => p.t != null && p.td != null) as { cle: string; t: number; td: number }[];
  for (const p of pts) {
    const n = niveauGivrage(p.t, p.td) ?? 0;
    const x = X(Math.max(T0, Math.min(T1, p.t))), y = Y(Math.max(D0, Math.min(D1, Math.min(p.td, p.t))));
    s += `<g class="gp g${n}"><circle cx="${x}" cy="${y}" r="17"/><text x="${x}" y="${y + 6}" text-anchor="middle">${p.cle}</text></g>`;
  }
  s += '</g>';
  s += `<text class="ga t" x="${W - m.d}" y="${H - 2}" text-anchor="end">température °C</text><text class="ga t" x="${m.g + 8}" y="${m.h + 18}">point de rosée °C</text>`;
  return s + '</svg>';
}
