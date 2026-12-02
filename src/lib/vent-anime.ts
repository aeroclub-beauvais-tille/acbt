// Carte « Vent et température » animée de la TV (façon Windy), demandée par Hugo le 02/12 :
// - fond coloré selon la force du vent (bleus du logo, rouge au-delà de 40 kt), calculé une seule fois par heure et par niveau
//   dès que la prévision arrive (27 fonds préchargés), puis simplement recopié ;
// - traits fins qui suivent le vent ;
// - par-dessus, les barbules et températures de src/lib/cartes.ts (un point sur deux), pour lire les valeurs.
// Même grille AROME que les barbules : aucune donnée en plus.
import { FOND } from './fond-carte';
import type { Grille } from './cartes';

const { w: W, h: H } = FOND;
const R = 4; // fond calculé au quart de la taille, agrandi en douceur par le navigateur
type Palette = [number, [number, number, number]][];
const PALETTES: Record<'nuit' | 'jour', Palette> = {
  nuit: [[0, [10, 22, 52]], [10, [18, 44, 100]], [20, [30, 78, 165]], [30, [58, 120, 216]], [38, [70, 110, 200]], [46, [192, 32, 43]]],
  jour: [[0, [240, 245, 252]], [10, [205, 222, 245]], [20, [158, 190, 235]], [30, [100, 145, 222]], [38, [120, 140, 210]], [46, [228, 98, 108]]],
};
const TRAITS = { nuit: 'rgba(235,242,255,.5)', jour: 'rgba(8,43,80,.32)' };
const NB_TRAITS = 850, VIE = 80, VITESSE = 0.2, EFFACE = 0.88, PAS_MS = 32; // environ 30 images par seconde

/** Légende des couleurs (sous la carte) */
export function legendeVent(theme: 'nuit' | 'jour') {
  const p = PALETTES[theme];
  return ['< 10', '10-20', '20-30', '30-40', '≥ 40']
    .map((t, i) => `<span class="va-lg"><b style="background:rgb(${p[i === 4 ? 5 : i][1].join(',')})"></b>${t} kt</span>`).join('');
}

function couleur(p: Palette, k: number) {
  for (let n = 1; n < p.length; n++) {
    if (k <= p[n][0] || n === p.length - 1) {
      const [a, ca] = p[n - 1], [b, cb] = p[n], t = Math.max(0, Math.min(1, (k - a) / (b - a)));
      return ca.map((c, m) => Math.round(c + (cb[m] - c) * t));
    }
  }
  return p[0][1];
}

// Composantes du vent (vers où va l'air, en kt) à chaque point de la grille
function composantes(g: Grille, ech: number, niv: number) {
  const n = g.grille.nlat * g.grille.nlon, u = new Float32Array(n), v = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const p = g.v[ech]?.[k] ?? [], d = p[niv * 3], ff = p[niv * 3 + 1];
    if (d == null || ff == null) continue;
    const a = (d * Math.PI) / 180;
    u[k] = -ff * Math.sin(a); v[k] = -ff * Math.cos(a);
  }
  return { u, v };
}

// Vent en un pixel de la carte (interpolation entre les 4 points de grille voisins ; au-delà de la grille, le bord)
function ventEn(g: Grille, c: { u: Float32Array; v: Float32Array }, x: number, y: number): [number, number] {
  const { lat0, dlat, nlat, lon0, dlon, nlon } = g.grille;
  const lon = FOND.lon0 + (x / W) * (FOND.lon1 - FOND.lon0), lat = FOND.lat1 - (y / H) * (FOND.lat1 - FOND.lat0);
  const fi = Math.max(0, Math.min(nlat - 1.0001, (lat - lat0) / dlat)), fj = Math.max(0, Math.min(nlon - 1.0001, (lon - lon0) / dlon));
  const i = Math.floor(fi), j = Math.floor(fj), di = fi - i, dj = fj - j;
  const k = i * nlon + j, k2 = k + nlon;
  const b = (t: Float32Array) => t[k] * (1 - di) * (1 - dj) + t[k2] * di * (1 - dj) + t[k + 1] * (1 - di) * dj + t[k2 + 1] * di * dj;
  return [b(c.u), b(c.v)];
}

type Trait = { x: number; y: number; age: number };

export class VentAnime {
  readonly el: HTMLElement;
  private fond: HTMLCanvasElement;
  private part: HTMLCanvasElement;
  private dessus: HTMLElement;
  private g: Grille | null = null;
  private champ: { u: Float32Array; v: Float32Array } | null = null;
  private champs = new Map<string, { u: Float32Array; v: Float32Array }>();
  private fonds = new Map<string, HTMLCanvasElement>();
  private theme: 'nuit' | 'jour' = 'nuit';
  private traits: Trait[] = [];
  private rafId = 0;
  private dernier = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    el.classList.add('va');
    el.innerHTML = `<canvas class="va-fond" width="${W}" height="${H}"></canvas><canvas class="va-part" width="${W}" height="${H}"></canvas><div class="va-dessus"></div>`;
    this.fond = el.querySelector('.va-fond')!;
    this.part = el.querySelector('.va-part')!;
    this.dessus = el.querySelector('.va-dessus')!;
    for (let k = 0; k < NB_TRAITS; k++) this.traits.push(this.neuf(Math.random() * VIE));
  }

  private neuf(age = 0): Trait { return { x: Math.random() * W, y: Math.random() * H, age }; }

  // Fond d'une heure et d'un niveau, calculé une fois puis gardé
  private fondDe(ech: number, niv: number) {
    const cle = `${ech}-${niv}-${this.theme}`;
    let c = this.fonds.get(cle);
    if (c) return c;
    const g = this.g!, ch = this.champDe(ech, niv), w = Math.ceil(W / R), h = Math.ceil(H / R), p = PALETTES[this.theme];
    c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [u, v] = ventEn(g, ch, (x + 0.5) * R, (y + 0.5) * R), col = couleur(p, Math.hypot(u, v)), o = (y * w + x) * 4;
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.fonds.set(cle, c);
    return c;
  }

  private champDe(ech: number, niv: number) {
    const cle = `${ech}-${niv}`;
    let c = this.champs.get(cle);
    if (!c) { c = composantes(this.g!, ech, niv); this.champs.set(cle, c); }
    return c;
  }

  /** Affiche une heure et un niveau ; dessus = barbules et températures (SVG de cartes.ts) */
  montrer(g: Grille, ech: number, niv: number, dessus: string, theme: 'nuit' | 'jour') {
    if (g !== this.g || theme !== this.theme) {
      const nouvelle = g !== this.g;
      this.g = g; this.theme = theme; this.fonds.clear();
      if (nouvelle) this.champs.clear();
      // Préchargement : tous les fonds (heures × niveaux) d'un coup, pour une animation sans à-coup
      for (let n = 0; n < 3; n++) for (let e = 0; e < g.v.length; e++) this.fondDe(e, n);
      const ctx = this.part.getContext('2d')!;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = TRAITS[theme];
    }
    this.champ = this.champDe(ech, niv);
    const f = this.fond.getContext('2d')!;
    f.imageSmoothingEnabled = true;
    f.drawImage(this.fondDe(ech, niv), 0, 0, W, H);
    if (this.dessus.dataset.cle !== `${ech}-${niv}-${g.heures[0]}`) { this.dessus.innerHTML = dessus; this.dessus.dataset.cle = `${ech}-${niv}-${g.heures[0]}`; }
  }

  demarrer() {
    if (this.rafId) return;
    const ctx = this.part.getContext('2d')!;
    ctx.lineWidth = 1.6; ctx.strokeStyle = TRAITS[this.theme];
    const pas = (t: number) => {
      this.rafId = requestAnimationFrame(pas);
      if (t - this.dernier < PAS_MS || !this.g || !this.champ) return;
      this.dernier = t;
      // Les traits s'effacent peu à peu : traînées
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = `rgba(0,0,0,${EFFACE})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      for (const a of this.traits) {
        const [u, v] = ventEn(this.g, this.champ, a.x, a.y), nx = a.x + u * VITESSE, ny = a.y - v * VITESSE;
        ctx.moveTo(a.x, a.y); ctx.lineTo(nx, ny);
        a.x = nx; a.y = ny;
        if (++a.age > VIE || nx < 0 || nx > W || ny < 0 || ny > H) Object.assign(a, this.neuf());
      }
      ctx.stroke();
    };
    this.rafId = requestAnimationFrame(pas);
  }

  arreter() {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }
}

/** Styles (à mettre une fois dans la page) */
export const CSS_VENT = `.va{position:absolute;inset:0}
.va>canvas,.va>.va-dessus,.va-dessus>.cm{position:absolute;inset:0;width:100%;height:100%}
.va>canvas{object-fit:cover}
.va-dessus{--cm-mer:transparent;--cm-terre:transparent;--cm-voisin:transparent;--cm-trait:rgba(220,230,255,.9);--cm-encre:#e4eaf7}
:root[data-theme="clair"] .va-dessus{--cm-trait:rgba(8,43,80,.7);--cm-encre:#1d2840}
.va-dessus .cm-fr,.va-dessus .cm-vo{stroke-width:2.2}
.va-lg b{display:inline-block;width:13px;height:13px;border-radius:3px;margin-right:5px;vertical-align:-2px}
`;
