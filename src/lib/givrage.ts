// Givrage carburateur : diagramme de la CAA britannique (Safety Sense Leaflet 14, repris par la DGAC et l'AAIB),
// qui croise la température de l'air (T) et le point de rosée (Td).
// Contours relevés sur le diagramme d'origine (image nettoyée des traits, contours lissés ~0,5 °C) et vérifiés en
// superposition : pour chaque niveau, le polygone de tout ce qui est AU MOINS à ce niveau, en points [T, Td] (°C).
// Ils débordent un peu au-dessus de la ligne des 100 % d'humidité pour que l'air saturé (brouillard, nuage) soit pris.
// Hors des polygones : risque faible. Indicateur seulement : ne remplace pas l'usage du réchauffage carburateur.
const ZONES: Record<1 | 2 | 3 | 4, [number, number][]> = {
  1: [[-11.8, -14.2], [-11.9, -14.1], [-11.9, -13.9], [-11.9, -13.8], [-11.8, -13.6], [-11.7, -13.2], [-11.2, -12.2], [-11, -11.7], [-10.8, -11.3], [-10.7, -10.5], [-10.6, -10.2], [-10.4, -9.9], [-10.3, -9.7], [-10.1, -9.4], [-9.8, -9.1], [-9, -8.3], [-7.9, -7.3], [-6.1, -5.4], [28.3, 29], [29.2, 29.9], [29.5, 30.1], [29.8, 30.3], [30, 30.3], [30.1, 30.3], [30.3, 30.3], [30.5, 30.1], [31.1, 29.6], [32.3, 28.7], [33, 28.2], [33.7, 27.6], [34.3, 27], [34.6, 26.6], [35, 26.1], [35.3, 25.6], [35.6, 25.1], [35.9, 24.6], [36.1, 24.1], [36.4, 23.5], [36.6, 22.9], [36.7, 22.3], [36.8, 21.8], [36.9, 21.3], [37.1, 19.5], [37.1, 19.1], [37, 18.2], [36.9, 17.5], [36.8, 16.8], [36.6, 16.1], [36.4, 15.4], [36.2, 14.9], [36, 14.2], [35.6, 13.4], [35.3, 12.7], [35, 12.2], [34.7, 11.6], [34.2, 10.9], [33.8, 10.4], [33.4, 9.9], [33, 9.4], [32.6, 9], [32.1, 8.6], [31.2, 7.8], [29.3, 6.3], [27.8, 5.2], [26.1, 3.9], [23.6, 2.2], [21.5, 0.8], [19.8, -0.2], [18.4, -1.1], [17.1, -1.8], [14.5, -3.2], [12.3, -4.3], [10.1, -5.3], [7.8, -6.5], [3.7, -8.3], [2, -8.9], [0.9, -9.4], [0.2, -9.8], [-0.3, -9.9], [-1.4, -10.3], [-3.8, -11.2], [-5.2, -11.7], [-6.6, -12.3], [-8.1, -12.7], [-9.4, -13.2], [-9.8, -13.4], [-10.1, -13.5], [-11, -14.1], [-11.3, -14.2], [-11.5, -14.3], [-11.6, -14.3], [-11.8, -14.2]],
  2: [[-7.3, -7.7], [-7.4, -7.5], [-7.4, -7.4], [-7.4, -7.2], [-7.3, -6.9], [-7.2, -6.7], [-7, -6.4], [-6.5, -5.8], [-3.2, -2.5], [-1.8, -1.3], [-0.8, -0.1], [-0.1, 0.6], [20.9, 21.6], [22.6, 23.2], [23.9, 24.6], [25.9, 26.6], [26.3, 26.9], [26.6, 27.1], [26.8, 27.1], [26.9, 27.1], [27.1, 27], [27.2, 26.9], [27.4, 26.8], [29.2, 24.9], [29.5, 24.5], [29.8, 24.1], [30.5, 22.8], [30.7, 22.4], [30.9, 22], [31, 21.6], [31.1, 21.2], [31.2, 20.6], [31.3, 20], [31.3, 19.5], [31.3, 18.9], [31.3, 18.4], [31.2, 17.9], [31.1, 16.8], [31, 16.3], [30.9, 15.9], [30.2, 14.4], [29.8, 13.1], [29.6, 12.7], [29.4, 12.3], [29.1, 11.8], [28.4, 10.6], [28, 10], [27.4, 9.3], [26.9, 8.7], [26.3, 8], [25.4, 7], [23.8, 5.5], [23.2, 5], [22.4, 4.4], [20.6, 3], [19.2, 2.1], [18.3, 1.5], [17.5, 1.1], [16.3, 0.4], [15, -0.2], [13.6, -0.9], [12.8, -1.2], [11.6, -1.7], [11.2, -1.8], [10.8, -2], [10, -2.4], [9.6, -2.6], [3.6, -4.8], [2.2, -5.3], [0.8, -5.7], [-0.3, -6.2], [-0.6, -6.3], [-0.9, -6.3], [-1.9, -6.5], [-3.1, -6.9], [-4.4, -7.2], [-5.6, -7.6], [-6.2, -7.8], [-6.6, -7.8], [-6.9, -7.8], [-7.1, -7.8], [-7.3, -7.7]],
  3: [[-1.2, -1.6], [-1.3, -1.5], [-1.3, -1.4], [-1.3, -1.3], [-1.3, -1.1], [-1.2, -0.8], [-1.1, -0.6], [-0.9, -0.3], [-0.7, 0], [-0.2, 0.5], [21.2, 21.9], [21.7, 22.3], [21.9, 22.4], [22.1, 22.5], [22.3, 22.6], [22.5, 22.5], [22.6, 22.4], [22.8, 22.2], [24, 20.5], [24.3, 19.9], [24.6, 19.3], [24.8, 18.5], [25, 17.7], [25.1, 17.2], [25.1, 16.8], [25.1, 16], [25, 15.5], [24.9, 14.8], [24.7, 13.7], [24.4, 12.5], [24, 11.4], [23.7, 10.8], [23.5, 10.3], [22.6, 8.8], [22.2, 8.2], [22, 7.9], [21.7, 7.6], [20.5, 6.5], [19.5, 5.7], [18, 4.5], [17.4, 4.1], [16.9, 3.8], [16.2, 3.4], [12.9, 1.7], [11.3, 1], [10.2, 0.5], [9.8, 0.4], [9.4, 0.2], [8.2, -0], [6.8, -0.4], [5.6, -0.7], [4.6, -1], [4.2, -1.1], [1.2, -1.6], [0.2, -1.8], [-0.2, -1.9], [-0.5, -1.9], [-0.8, -1.8], [-1, -1.7]],
  4: [[-0.3, -0.8], [-0.5, -0.6], [-0.5, -0.5], [-0.5, -0.3], [-0.4, 0], [-0.3, 0.2], [-0.1, 0.5], [0.4, 1.1], [13.6, 14.3], [14, 14.7], [14.2, 14.8], [14.4, 14.9], [14.6, 15], [14.8, 14.9], [14.9, 14.9], [15, 14.7], [15.1, 14.6], [15.1, 14.2], [15.3, 13.1], [15.3, 12.4], [15.3, 11.3], [15.3, 10.7], [15.1, 9.5], [15, 8.8], [14.8, 8.4], [14.7, 8], [13.5, 6.2], [13.3, 5.9], [13, 5.5], [12.2, 4.6], [11.6, 4], [11, 3.5], [10, 2.7], [9.3, 2.2], [8.7, 1.8], [7.5, 1.1], [6.5, 0.5], [6, 0.2], [5.6, 0.1], [4.6, -0.2], [3.2, -0.6], [2.7, -0.7], [1, -1], [0.6, -1.1], [0.2, -1.1], [-0.1, -1]],
};

// Niveaux : 4 sévère à tous régimes · 3 modéré en croisière, sévère en descente · 2 sévère en descente · 1 léger · 0 faible
export type NiveauGivrage = 0 | 1 | 2 | 3 | 4;
export const GIVRAGE = [
  { court: 'Faible', detail: '', long: 'Risque faible' },
  { court: 'Léger', detail: 'croisière ou descente', long: 'Givrage léger en croisière ou en descente' },
  { court: 'Sévère', detail: 'en descente', long: 'Givrage sévère en descente' },
  { court: 'Modéré', detail: 'sévère en descente', long: 'Givrage modéré en croisière, sévère en descente' },
  { court: 'Sévère', detail: 'tous régimes', long: 'Givrage sévère à tous les régimes' },
] as const;

// Point dans un polygone (règle du nombre de croisements)
function dedans(p: [number, number][], t: number, td: number) {
  let ok = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > td) !== (yj > td) && t < ((xj - xi) * (td - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

export function niveauGivrage(t: number | null | undefined, td: number | null | undefined): NiveauGivrage | null {
  if (t == null || td == null || !Number.isFinite(t) || !Number.isFinite(td)) return null;
  td = Math.min(td, t); // sursaturation (brouillard, nuage) : point de rosée = température
  for (const n of [4, 3, 2, 1] as const) if (dedans(ZONES[n], t, td)) return n;
  return 0;
}

// Point de rosée à partir de la température et de l'humidité relative (formule de Magnus)
export function pointDeRosee(t: number, hr: number) {
  const g = Math.log(Math.max(1, Math.min(100, hr)) / 100) + (17.62 * t) / (243.12 + t);
  return (243.12 * g) / (17.62 - g);
}

// Contours des zones pour le dessin : du plus large (léger) au plus fort, les plus forts posés par-dessus
export const zonesGivrage = () => ([1, 2, 3, 4] as const).map((n) => ({ niveau: n as NiveauGivrage, points: ZONES[n] }));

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
  for (const z of zonesGivrage()) s += `<polygon class="gz g${z.niveau}" points="${z.points.map(([t, d]) => `${X(t).toFixed(1)},${Y(d).toFixed(1)}`).join(' ')}"/>`;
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
