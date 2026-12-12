// Carte « Vent et température » animée de la TV (façon Windy), demandée par Hugo le 02/12 :
// - fond coloré selon la force du vent, aux couleurs de Windy (choix B d'Hugo le 11/12, exception assumée aux couleurs du logo),
//   lissé entre les points de grille, calculé une seule fois par heure et par niveau
//   dès que la prévision arrive (27 fonds préchargés), puis simplement recopié ;
// - traits fins qui suivent le vent ;
// - par-dessus, les barbules et températures de src/lib/cartes.ts (un point sur deux), pour lire les valeurs.
// Même grille AROME que les barbules : aucune donnée en plus.
import { FOND } from './fond-carte';
import type { Grille } from './cartes';

const { w: W, h: H } = FOND;
const R = 4; // fond calculé au quart de la taille, agrandi en douceur par le navigateur
type Palette = [number, number[]][];
// Échelle de Windy pour le vent, en kt (légende Windy : 0-5-10-20-30-40-60). La nuit, mêmes teintes un peu assombries.
const WINDY: Palette = [
  [0, [98, 113, 183]], [2, [57, 97, 159]], [6, [74, 148, 169]], [10, [77, 141, 123]], [14, [83, 165, 83]], [17, [53, 159, 53]],
  [21, [167, 157, 81]], [25, [159, 127, 63]], [29, [161, 108, 92]], [33, [129, 58, 78]], [37, [175, 80, 136]], [41, [117, 74, 147]],
  [47, [109, 97, 163]], [52, [68, 105, 141]], [56, [92, 144, 152]], [70, [125, 68, 165]], [89, [231, 215, 215]],
];
const SOMBRE = { nuit: 0.78, jour: 1 };
const TRAITS = { nuit: 'rgba(255,255,255,.55)', jour: 'rgba(255,255,255,.75)' };
const NB_TRAITS = 750, VIE = 80, VITESSE = 0.2, EFFACE = 0.86, PAS_MS = 32; // environ 30 images par seconde
// Passage d'une heure à la suivante (Hugo, 12/12 : « ça fait un saut ») : le fond se fond dans le suivant
// et les traits changent de direction en douceur, au lieu de basculer d'un coup.
const FONDU_MS = 800;
const doux = (t: number) => t * t * (3 - 2 * t);

/** Légende des couleurs (sous la carte) : barre dégradée comme Windy */
export function legendeVent(theme: 'nuit' | 'jour') {
  const f = SOMBRE[theme], max = 60;
  const grad = WINDY.filter(([k]) => k <= max).map(([k, c]) => `rgb(${c.map((x) => Math.round(x * f)).join(',')}) ${((k / max) * 100).toFixed(1)}%`).join(',');
  return `<span class="va-lg"><span>kt</span><span class="va-bar" style="background:linear-gradient(90deg,${grad})">${[0, 5, 10, 20, 30, 40, 60].map((k) => `<i style="left:${((k / max) * 100).toFixed(1)}%">${k}</i>`).join('')}</span></span>`;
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

// Même chose, lissée (Catmull-Rom) : pour le fond coloré, sans les marches de l'interpolation linéaire
const cr = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function ventLisse(g: Grille, c: { u: Float32Array; v: Float32Array }, x: number, y: number): [number, number] {
  const { lat0, dlat, nlat, lon0, dlon, nlon } = g.grille;
  const lon = FOND.lon0 + (x / W) * (FOND.lon1 - FOND.lon0), lat = FOND.lat1 - (y / H) * (FOND.lat1 - FOND.lat0);
  const fi = Math.max(0, Math.min(nlat - 1.0001, (lat - lat0) / dlat)), fj = Math.max(0, Math.min(nlon - 1.0001, (lon - lon0) / dlon));
  const i = Math.floor(fi), j = Math.floor(fj), di = fi - i, dj = fj - j;
  const b = (t: Float32Array) => {
    const at = (a: number, bb: number) => t[Math.max(0, Math.min(nlat - 1, a)) * nlon + Math.max(0, Math.min(nlon - 1, bb))];
    const r = [-1, 0, 1, 2].map((m) => cr(at(i + m, j - 1), at(i + m, j), at(i + m, j + 1), at(i + m, j + 2), dj));
    return cr(r[0], r[1], r[2], r[3], di);
  };
  return [b(c.u), b(c.v)];
}

type Trait = { x: number; y: number; age: number };
type Champ = { u: Float32Array; v: Float32Array };
// Signature d'une prévision : la TV recharge ses données chaque minute (nouvel objet), mais la grille AROME
// ne change qu'une fois par heure. On ne recalcule donc rien tant que les valeurs sont les mêmes.
const signature = (g: Grille) => `${g.heures.join(',')}|${JSON.stringify(g.v)}`;

export class VentAnime {
  readonly el: HTMLElement;
  private fond: HTMLCanvasElement;
  private fond2: HTMLCanvasElement;
  private part: HTMLCanvasElement;
  private dessus: HTMLElement;
  private g: Grille | null = null;
  private sig = '';
  private cle = '';
  private champ: Champ | null = null;
  private ancien: Champ | null = null; // champ de l'heure précédente, pendant le fondu
  private debutFondu = 0;
  private attente: [number, number][] = []; // images encore à préparer (fond + barbules), une à la fois
  private prepa = 0;
  private dessin: ((e: number, n: number) => string) | null = null;
  private calques = new Map<string, HTMLElement>(); // barbules et températures déjà construites, par heure et niveau
  private calque: HTMLElement | null = null;
  private champs = new Map<string, Champ>();
  private fonds = new Map<string, HTMLCanvasElement>();
  private theme: 'nuit' | 'jour' = 'nuit';
  private traits: Trait[] = [];
  private rafId = 0;
  private dernier = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    el.classList.add('va');
    el.innerHTML = `<canvas class="va-fond" width="${Math.ceil(W / R)}" height="${Math.ceil(H / R)}"></canvas><canvas class="va-fond" width="${Math.ceil(W / R)}" height="${Math.ceil(H / R)}"></canvas><canvas class="va-part" width="${W}" height="${H}"></canvas><div class="va-dessus"></div>`;
    [this.fond, this.fond2] = [...el.querySelectorAll<HTMLCanvasElement>('.va-fond')];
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
    const g = this.g!, ch = this.champDe(ech, niv), w = Math.ceil(W / R), h = Math.ceil(H / R), f = SOMBRE[this.theme];
    c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d')!, img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [u, v] = ventLisse(g, ch, (x + 0.5) * R, (y + 0.5) * R), col = couleur(WINDY, Math.hypot(u, v)), o = (y * w + x) * 4;
      img.data[o] = col[0] * f; img.data[o + 1] = col[1] * f; img.data[o + 2] = col[2] * f; img.data[o + 3] = 255;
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

  /**
   * Affiche une heure et un niveau. dessus(e, n) = barbules et températures (SVG de cartes.ts).
   * Appelée aussi quand la TV montre un autre écran (données rechargées chaque minute) : toutes les images
   * (27 fonds + 27 calques de barbules) sont alors préparées en arrière-plan, pour que la carte soit fluide dès son arrivée.
   */
  montrer(g: Grille, ech: number, niv: number, dessus: (e: number, n: number) => string, theme: 'nuit' | 'jour') {
    const sig = signature(g), nouvelle = sig !== this.sig;
    this.g = g; this.dessin = dessus;
    if (nouvelle || theme !== this.theme) {
      this.sig = sig; this.theme = theme; this.fonds.clear();
      if (nouvelle) {
        this.champs.clear(); this.ancien = null; this.cle = '';
        this.calques.clear(); this.calque = null; this.dessus.textContent = '';
      }
      this.attente = [];
      for (let n = 0; n < 3; n++) for (let e = 0; e < g.v.length; e++) this.attente.push([e, n]);
      this.part.getContext('2d')!.strokeStyle = TRAITS[theme];
      this.preparer();
    }
    const cle = `${ech}-${niv}`, change = cle !== this.cle;
    if (change || nouvelle) {
      const suivant = this.champDe(ech, niv);
      if (this.champ && this.cle && change) {
        // Fondu : l'ancien fond reste dessous, le nouveau apparaît par-dessus ; les traits passent d'un vent à l'autre
        this.ancien = this.champ; this.debutFondu = performance.now();
        [this.fond, this.fond2] = [this.fond2, this.fond];
        this.fond.style.transition = 'none'; this.fond.style.opacity = '0'; this.fond.style.zIndex = '1'; this.fond2.style.zIndex = '0';
        this.peindre(this.fond, ech, niv);
        void this.fond.offsetWidth; // le navigateur prend en compte l'opacité 0 avant le fondu
        this.fond.style.transition = `opacity ${FONDU_MS}ms ease-in-out`; this.fond.style.opacity = '1';
      } else {
        this.peindre(this.fond, ech, niv); this.fond.style.opacity = '1';
      }
      this.champ = suivant; this.cle = cle;
      const c = this.calqueDe(ech, niv);
      if (c !== this.calque) { if (this.calque) this.calque.style.display = 'none'; c.style.display = ''; this.calque = c; }
    } else if (theme !== this.fond.dataset.theme) this.peindre(this.fond, ech, niv);
  }

  // Calque de barbules d'une heure et d'un niveau : construit une fois, ensuite seulement montré ou caché
  private calqueDe(ech: number, niv: number) {
    const cle = `${ech}-${niv}`;
    let c = this.calques.get(cle);
    if (!c) {
      c = document.createElement('div'); c.className = 'va-d'; c.style.display = 'none';
      c.innerHTML = this.dessin!(ech, niv);
      this.dessus.append(c); this.calques.set(cle, c);
    }
    return c;
  }

  // Préparation en arrière-plan : une image toutes les 60 ms, que la carte soit affichée ou non
  private preparer() {
    if (this.prepa) return;
    const tour = () => {
      this.prepa = 0;
      const a = this.attente.shift();
      if (!a || !this.g) return;
      this.fondDe(a[0], a[1]); this.calqueDe(a[0], a[1]);
      this.prepa = window.setTimeout(tour, 60);
    };
    this.prepa = window.setTimeout(tour, 60);
  }

  private peindre(c: HTMLCanvasElement, ech: number, niv: number) {
    const f = c.getContext('2d')!;
    f.drawImage(this.fondDe(ech, niv), 0, 0); // même taille réduite : c'est le navigateur (carte graphique) qui l'agrandit
    c.dataset.theme = this.theme;
  }

  // Vent vu par les traits : pendant le fondu, mélange de l'heure précédente et de la nouvelle
  private vent(x: number, y: number, t: number): [number, number] {
    const g = this.g!, [u, v] = ventEn(g, this.champ!, x, y);
    if (!this.ancien) return [u, v];
    const [u0, v0] = ventEn(g, this.ancien, x, y);
    return [u0 + (u - u0) * t, v0 + (v - v0) * t];
  }

  demarrer() {
    if (this.rafId) return;
    const ctx = this.part.getContext('2d')!;
    ctx.lineWidth = 1.4; ctx.strokeStyle = TRAITS[this.theme];
    const pas = (t: number) => {
      this.rafId = requestAnimationFrame(pas);
      if (t - this.dernier < PAS_MS || !this.g || !this.champ) return;
      this.dernier = t;
      let m = 1;
      if (this.ancien) { m = doux(Math.min(1, (t - this.debutFondu) / FONDU_MS)); if (m >= 1) this.ancien = null; }
      // Les traits s'effacent peu à peu : traînées
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = `rgba(0,0,0,${EFFACE})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      for (const a of this.traits) {
        const [u, v] = this.vent(a.x, a.y, m), nx = a.x + u * VITESSE, ny = a.y - v * VITESSE;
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
export const CSS_VENT = `.va{position:absolute;inset:0;isolation:isolate}
.va-part{z-index:2}.va-dessus{z-index:3}
.va>canvas,.va>.va-dessus,.va-d,.va-d>.cm{position:absolute;inset:0;width:100%;height:100%}
.va>canvas{object-fit:cover}
.va-dessus{--cm-mer:transparent;--cm-terre:transparent;--cm-voisin:transparent;--cm-trait:rgba(0,0,0,.55);--cm-encre:#fff;--cm-barbule:#fff;--cm-halo:rgba(0,0,0,.55);--cm-chaud:#fff;--cm-froid:#bfe0ff}
.va-dessus .cm-fr,.va-dessus .cm-vo{stroke-width:1.6}
.va-dessus .cm-v{paint-order:stroke;stroke:rgba(0,0,0,.65);stroke-width:3px;stroke-linejoin:round}
.va-dessus .cm-tc,.va-dessus .cm-tf{stroke:rgba(0,0,0,.6)}
.va-lg{display:flex;align-items:center;gap:10px;flex:1;min-width:300px}
.va-bar{position:relative;flex:1;height:18px;border-radius:4px}
.va-bar i{position:absolute;top:0;transform:translateX(-50%);font-style:normal;font-size:12px;line-height:18px;color:#fff;text-shadow:0 0 2px #000}
.va-bar i:first-child{transform:none;left:4px!important}.va-bar i:last-child{transform:translateX(-100%);margin-left:-4px}
`;
