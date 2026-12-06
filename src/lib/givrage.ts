// Givrage carburateur : diagramme de la CAA britannique (Safety Sense Leaflet 14, repris par la DGAC et l'AAIB),
// qui croise la température de l'air (T) et le point de rosée (Td).
// Contours repris des tracés vectoriels du diagramme (PDF de l'AAIB, bulletin 11/2009, figure 1), convertis en °C
// grâce au quadrillage du diagramme : pour chaque niveau, le polygone de tout ce qui est AU MOINS à ce niveau,
// en points [T, Td] (°C), fermé par la ligne des 100 % d'humidité. Hors des polygones : risque faible.
// Indicateur seulement : ne remplace pas l'usage du réchauffage carburateur.
const ZONES: Record<1 | 2 | 3 | 4, [number, number][]> = {
  1: [[29.85, 29.9], [31.16, 29.29], [32.34, 28.57], [33.39, 27.75], [33.87, 27.31], [34.72, 26.36], [35.44, 25.33], [36.02, 24.23], [36.47, 23.08], [36.64, 22.48], [36.89, 21.26], [37, 20.01], [36.98, 18.66], [36.91, 17.98], [36.69, 16.62], [36.32, 15.25], [35.82, 13.9], [35.51, 13.23], [34.8, 11.92], [33.95, 10.64], [33.47, 10.01], [32.96, 9.46], [31.83, 8.39], [29.44, 6.47], [26.87, 4.51], [24.32, 2.68], [22.6, 1.52], [19.95, -0.15], [17.02, -1.85], [14.95, -2.95], [12.78, -4.04], [7.03, -6.75], [4.56, -7.85], [0.52, -9.55], [-5.89, -11.91], [-15.28, -15.15]],
  2: [[27.02, 27], [28.49, 25.68], [29.37, 24.75], [30.03, 23.89], [30.61, 22.89], [31.06, 21.73], [31.29, 20.74], [31.39, 19.63], [31.35, 18.35], [31.15, 16.94], [30.72, 15.25], [30.31, 14.09], [29.54, 12.41], [28.63, 10.81], [27.96, 9.81], [26.86, 8.47], [25.3, 6.83], [24.1, 5.7], [22.9, 4.67], [21.36, 3.46], [19.96, 2.45], [17.62, 0.99], [16.32, 0.31], [14.1, -0.75], [11.6, -1.81], [8.17, -3.17], [3.06, -5.03], [0.59, -5.85], [-1.82, -6.58], [-8.6, -8.46]],
  3: [[22.63, 22.65], [24.18, 20.7], [24.54, 20.11], [24.85, 19.41], [25.1, 18.61], [25.27, 17.69], [25.34, 16.65], [25.28, 15.48], [25.07, 14.16], [24.69, 12.69], [24.29, 11.54], [23.81, 10.43], [23.44, 9.73], [22.81, 8.77], [22.08, 7.83], [21.24, 6.91], [20.28, 6.01], [19.56, 5.42], [18.33, 4.55], [16.97, 3.68], [15.46, 2.83], [13.8, 1.97], [10.4, 0.43], [8.06, -0.31], [5.52, -0.91], [1.59, -1.67], [-2.38, -2.27]],
  4: [[-1.32, -1.17], [0.55, -1.1], [2.29, -0.87], [3.99, -0.47], [6.04, 0.26], [7.61, 1.01], [9.12, 1.95], [10.99, 3.39], [12.1, 4.41], [13.16, 5.54], [14.3, 6.98], [14.74, 7.76], [15.05, 8.59], [15.33, 9.9], [15.43, 11.37], [15.4, 13.02], [15.22, 15.24]],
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
  // Sursaturation (brouillard, nuage) : point de rosée = température, pris juste sous la ligne des 100 % qui ferme les zones
  td = Math.min(td, t - 0.1);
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
  const T0 = -15, T1 = 40, D0 = -25, D1 = 30;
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
