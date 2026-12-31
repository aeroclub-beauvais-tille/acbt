// Bloc « Vent et pistes » de LFOB : même rendu sur le tableau de bord TV et dans l'espace membre.
// Couronne façon station météo, les deux pistes à leur orientation réelle (QFU 122°/302° et 040°/220°,
// la petite piste au nord de la grande), cône bleu d'où vient le vent, puis les composantes pour chaque sens de piste.

// Mesure de la station Météo-France de Beauvais-Tillé (60639001), une toutes les 6 min
export interface Obs { dir: number | null; f: number; g: number | null; t: number; tc?: number | null; hr?: number | null; vkmh?: number | null }

// Température ressentie (°C) : refroidissement éolien (formule JAG/TI, celle de Météo-France et d'Environnement Canada)
// par temps froid et venté, indice de chaleur (Rothfusz, NOAA) par forte chaleur ; sinon la température mesurée
export function ressentie(tc: number, vkmh: number, hr: number | null) {
  if (tc <= 10 && vkmh >= 4.8) { const v = vkmh ** 0.16; return 13.12 + 0.6215 * tc - 11.37 * v + 0.3965 * tc * v; }
  if (tc >= 27 && hr != null && hr >= 40) {
    const T = tc * 9 / 5 + 32, R = hr;
    const hi = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
    return Math.max(tc, (hi - 32) * 5 / 9);
  }
  return tc;
}
const fr1 = (x: number) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Ligne « Température 6,4 °C · ressentie 4 °C » sous le vent (mesure de la station seulement)
export function ligneTemperature(st: Obs | null | undefined) {
  if (!st || st.tc == null) return '';
  const r = Math.round(ressentie(st.tc, st.vkmh ?? 0, st.hr ?? null));
  return `<div class="vtemp">Température <b>${fr1(st.tc)} °C</b><i></i>ressentie <b>${r} °C</b></div>`;
}
// Vent à afficher (station ou METAR)
export interface Vent { ventDir: number | 'VRB' | string | null; ventForce: number | null; rafales: number | null; ventVar?: [number, number] | null }

// Cap magnétique exact sur 3 chiffres (040°)
const p3 = (c: number) => String(c).padStart(3, '0');
// La 04/22 est posée sur le rayon 040° du cercle, pour qu'elle pointe visuellement vers la bonne graduation
const PISTES = [
  { a: ['12', 122], b: ['30', 302], cap: 122, cx: -2.5, cy: 3, l: 58 },
  { a: ['04', 40], b: ['22', 220], cap: 40, cx: 15, cy: -17.9, l: 24 },
] as const;
export const TRAVERS_MAX = 22; // kt, limite de vent de travers du DR400

// Station → vent affichable (la station ne donne pas de secteur de variation)
export const ventStation = (st: Obs): Vent => ({ ventDir: st.dir ?? (st.f ? 'VRB' : null), ventForce: st.f, rafales: st.g, ventVar: null });

// m : vent à afficher ; station : vrai si la mesure vient de la station (pas de « variable ») ;
// coneAng : angle actuel du cône, pour qu'il pivote en douceur à chaque nouvelle mesure
export function rendreVent(m: Vent | null | undefined, station: boolean, coneAng: number | null) {
  const dir = typeof m?.ventDir === 'number' ? m.ventDir : null;
  const f = m?.ventForce ?? null;
  const g = m?.rafales ?? null;
  const R = 54;
  const pt = (deg: number, r: number, x0 = 0, y0 = 0) => [x0 + r * Math.sin((deg * Math.PI) / 180), y0 - r * Math.cos((deg * Math.PI) / 180)];
  let s = '<svg viewBox="-70 -70 140 140" aria-hidden="true">';
  for (let d = 0; d < 360; d += 10) {
    const [x1, y1] = pt(d, R), [x2, y2] = pt(d, R - 6);
    s += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${d === 0 ? 'var(--bad)' : 'var(--muted)'}" stroke-width="2.6" stroke-linecap="round"/>`;
  }
  for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['O', 270]] as const) {
    const [x, y] = pt(d, R + 9);
    s += `<text x="${x.toFixed(1)}" y="${(y + 3.2).toFixed(1)}" fill="var(--muted)" font-size="9" font-weight="800" text-anchor="middle">${t}</text>`;
  }
  if (dir != null && f) {
    const [a, b] = m!.ventVar ?? [dir - 15, dir + 15];
    const ouv = ((b - a) % 360 + 360) % 360;
    const r2 = R - 7;
    // Cône dessiné vers le nord puis tourné : à chaque nouvelle mesure il pivote en douceur (par le plus court chemin)
    const [ax, ay] = pt(a - dir, r2), [bx, by] = pt(b - dir, r2);
    const vers = coneAng == null ? dir : coneAng + ((((dir - coneAng) % 360) + 540) % 360) - 180;
    s += `<g class="cone" data-vers="${vers}" style="transform:rotate(${coneAng ?? vers}deg)"><path d="M0 0 L${ax.toFixed(2)} ${ay.toFixed(2)} A${r2} ${r2} 0 ${ouv > 180 ? 1 : 0} 1 ${bx.toFixed(2)} ${by.toFixed(2)} Z" fill="#1e9bff" opacity=".5"/></g>`;
  }
  // Pistes : bande grise, axe en pointillés, numéros aux seuils (le 12 au nord-ouest, le 04 au sud-ouest)
  for (const p of PISTES) {
    const [x1, y1] = pt(p.cap + 180, p.l / 2, p.cx, p.cy), [x2, y2] = pt(p.cap, p.l / 2, p.cx, p.cy);
    s += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="var(--ink2, var(--ink-2))" stroke-width="6.5" stroke-linecap="butt" opacity=".9"/>`
      + `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="var(--panel, var(--surface))" stroke-width=".7" stroke-dasharray="2.5 2"/>`;
    const [lx1, ly1] = pt(p.cap + 180, p.l / 2 + 6, p.cx, p.cy), [lx2, ly2] = pt(p.cap, p.l / 2 + 6, p.cx, p.cy);
    s += `<text x="${lx1.toFixed(1)}" y="${(ly1 + 2.3).toFixed(1)}" fill="var(--ink)" font-size="6.5" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">${p.a[0]}</text>`
      + `<text x="${lx2.toFixed(1)}" y="${(ly2 + 2.3).toFixed(1)}" fill="var(--ink)" font-size="6.5" font-weight="800" text-anchor="middle" font-family="JetBrains Mono, monospace">${p.b[0]}</text>`;
  }
  s += '</svg>';
  const gauche = !m ? '—' : f === 0 ? 'Calme' : m.ventDir === 'VRB' ? 'VRB' : dir != null ? `${String(dir).padStart(3, '0')}°` : '—';
  const sous = (g && f ? `<div class="vraf">rafales ${g} kt</div>` : '') + (station ? '' : m?.ventVar ? `<div class="vsous">variable ${String(m.ventVar[0]).padStart(3, '0')}° à ${String(m.ventVar[1]).padStart(3, '0')}°</div>` : m?.ventDir === 'VRB' && f ? '<div class="vsous">direction variable</div>' : '');
  const droite = f == null || f === 0 ? '' : `<i class="sep"></i><span>${f} kt</span>`;
  // Composantes pour chaque sens de piste. Piste préférentielle sur CHAQUE piste = le sens qui a le vent de face ;
  // par vent plein travers (à moins de 10° de la perpendiculaire) ou sans composante de face, les deux sens sont mis en avant
  const comp = (cap: number, v: number) => { const a = ((dir! - cap) * Math.PI) / 180; return { face: rnd(v * Math.cos(a)), trav: rnd(v * Math.sin(a)) }; };
  // Arrondi symétrique (3,5 → 4 et −3,5 → −4) : les deux sens d'une même piste donnent toujours la même valeur (Hugo, 30/12)
  function rnd(x: number) { return Math.sign(x) * Math.round(Math.abs(x) + 1e-9) + 0; } // 1e-9 : sin(30°) vaut 0,49999… en machine
  // Pistes mises en avant (Hugo, 30/12) : le sens qui a le plus de vent de face, toutes pistes confondues, est la
  // piste conseillée (case pleine, .top) ; l'autre piste n'est verte (.co) que si elle a vraiment du vent de face
  // (vent à plus de 10° de sa perpendiculaire) ; par vent plein travers, ses deux sens restent neutres.
  const conseilles = new Set<string>();
  let top: string | null = null;
  // Piste interdite (Hugo, 31/12) : travers (rafales comprises) au-delà de 22 kt, limite DR400 (22 kt pile = autorisé) → piste en rouge, jamais conseillée
  const tropTravers = (cap: number) => dir != null && f != null && Math.max(Math.abs(comp(cap, f).trav), g ? Math.abs(comp(cap, g).trav) : 0) > TRAVERS_MAX;
  if (dir != null && f) {
    let meilleur = 0;
    for (const p of PISTES) for (const [n, cap] of [p.a, p.b]) {
      const face = f * Math.cos(((dir - cap) * Math.PI) / 180);
      if (!tropTravers(cap as number) && Math.round(face) >= 1 && face > meilleur) { meilleur = face; top = n as string; }
    }
    for (const p of PISTES) {
      const cosA = Math.cos(((dir - p.a[1]) * Math.PI) / 180);
      if (!tropTravers(p.a[1] as number) && Math.abs(cosA) >= Math.sin((10 * Math.PI) / 180) && Math.round(Math.abs(f * cosA)) >= 1) conseilles.add(cosA > 0 ? p.a[0] : p.b[0]);
    }
  }
  const qfus = PISTES.flatMap((p) => [p.a, p.b]).map(([n, cap]) => {
    if (dir == null || f == null) return `<div class="qfu"><span class="n">${n}<i>${p3(cap)}<span class="dg">°</span></i></span><div><b>${f === 0 ? 'Vent calme' : 'Vent variable'}</b><small>pas de composante</small></div></div>`;
    const c = comp(cap, f), cg = g ? comp(cap, g) : null;
    // Rafales : la valeur utile de CHAQUE composante (face/arrière et travers), à côté d'elle, seulement si elle est plus forte
    // Rafales dans une colonne à droite de la case, alignées d'une ligne et d'une case à l'autre ; dès que la station
    // annonce des rafales, elles sont sur les deux lignes des quatre pistes, même si l'écart est faible (Hugo, 30/12)
    const raf = (v: number, vg: number | undefined, ko = false) => `<em class="qraf${ko ? ' ko-v' : ''}">${vg != null ? `rafales ${Math.abs(vg)} kt` : ''}</em>`;
    const t1 = c.face >= 0 ? `${c.face} kt de face` : `${-c.face} kt arrière`, r1 = raf(c.face, cg?.face);
    const cote = (v: number) => (v > 0 ? ' droite' : v < 0 ? ' gauche' : '');
    const tMax = Math.max(Math.abs(c.trav), cg ? Math.abs(cg.trav) : 0);
    const trop = tMax > TRAVERS_MAX;
    // En rouge, seulement la valeur qui dépasse la limite : le travers moyen et/ou sa rafale (Hugo, 31/12)
    const t2 = `${Math.abs(c.trav)} kt travers${cote(c.trav)}`, r2 = raf(c.trav, cg?.trav, cg != null && Math.abs(cg.trav) > TRAVERS_MAX);
    const t2ko = Math.abs(c.trav) > TRAVERS_MAX;
    const cl = trop ? ` ko${c.face < 0 && Math.round(-c.face) >= 3 ? ' arr' : ''}` : n === top ? ' qtop co' : conseilles.has(n) ? ' co' : c.face < 0 && Math.round(-c.face) >= 3 ? ' arr' : '';
    return `<div class="qfu${cl}${g ? '' : ' nr'}"><span class="n"${trop ? ` title="Vent de travers > ${TRAVERS_MAX} kt : limite DR400 dépassée"` : ''}>${n}<i>${p3(cap)}<span class="dg">°</span></i></span><div class="ql"><b>${t1}</b>${r1}<small${t2ko ? ' class="ko-v"' : ''}>${t2}</small>${r2}</div></div>`;
  }).join('');
  return { svg: s, gauche, droite, sous, qfus };
}

// Lecture d'une réponse de l'API Observation v2 (infrahoraire-6m) : dernière mesure, en nœuds, direction arrondie à 10°
export function lireMesure(l: unknown): Obs | null {
  const o = Array.isArray(l) ? l.filter((x) => x && typeof x.ff === 'number').sort((a, b) => Date.parse(b.validity_time) - Date.parse(a.validity_time))[0] : null;
  if (!o) return null;
  const kt = (ms: number) => Math.round(ms * 1.94384);
  const f = kt(o.ff), g = typeof o.raf10 === 'number' ? kt(o.raf10) : null;
  // t : kelvins ; u : humidité relative (%) ; ff : m/s (vent moyen à 10 m, pour la température ressentie)
  const tc = typeof o.t === 'number' && o.t > 150 ? Math.round((o.t - 273.15) * 10) / 10 : null;
  return { dir: f > 0 && typeof o.dd === 'number' ? Math.round(o.dd / 10) * 10 % 360 || 360 : null, f, g: g != null && g - f >= 5 && g >= 10 ? g : null, t: Date.parse(o.validity_time),
    tc, hr: typeof o.u === 'number' ? o.u : null, vkmh: o.ff * 3.6 };
}
