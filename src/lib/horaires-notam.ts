// Horaires d'un NOTAM (champ D, en UTC) : lus groupe par groupe, traduits en heure locale, et comparés à l'heure qu'il est.
// Ex. « MON 1200-1700, TUE-THU 0630-1100 1200-1700 EXC NOV 11, FRI 0630-1100 EXC DEC 25 JAN 01 »
//   → LUN 13:00 → 18:00 | MAR-JEU 07:30 → 12:00, 13:00 → 18:00 (sauf 11/11) | VEN 07:30 → 12:00 (sauf 25/12, 01/01)
// Une forme non reconnue donne null : l'appli montre alors le texte d'origine et ne dit jamais « hors horaires ».
import { evenement } from './soleil';

type Lieu = { lat: number; lon: number };
type Jour = { t: 'semaine' | 'date' | 'mois'; a: number; b: number }; // jour de semaine (0 = dimanche), mois × 100 + jour, ou jour du mois
type Heure = { min: number } | { soleil: 'SR' | 'SS'; ecart: number };
interface Groupe { jours: Jour[]; sauf: Jour[]; plages: [Heure, Heure][]; continu?: [number, number, number, number] }

const J = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const JFR = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const M = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const jr = J.join('|'), ms = M.join('|');
const HEURE = '(?:\\d{4}|(?:SR|SS)(?: ?(?:PLUS|MINUS) ?\\d{1,3})?)';
const MOTIFS = {
  continu: new RegExp(`(${jr}) (\\d{4})-(${jr}) (\\d{4})(?!\\d)`, 'y'),
  plage: new RegExp(`(${HEURE})-(${HEURE})(?![\\dA-Z])`, 'y'),
  h24: /H24\b/y,
  tous: /(?:DAILY|DLY)\b/y,
  semaine: new RegExp(`(${jr})(?:-(${jr}))?\\b`, 'y'),
  date: new RegExp(`(${ms}) (\\d\\d)(?:-(?:(${ms}) )?(\\d\\d))?(?!\\d)`, 'y'),
  mois: /(\d\d)(?:-(\d\d))?(?!\d)/y,
  sauf: /EXC(?:EPT)?\b/y,
  et: /AND\b/y,
};
const minutes = (h: string) => +h.slice(0, 2) * 60 + +h.slice(2);
const heure = (t: string): Heure => (/^\d/.test(t) ? { min: minutes(t) } : { soleil: t.slice(0, 2) as 'SR' | 'SS', ecart: (t.includes('MINUS') ? -1 : 1) * Number(t.match(/\d+/)?.[0] ?? 0) });

export function lireHoraires(texte: string): Groupe[] | null {
  const groupes: Groupe[] = [];
  let attente: Jour[] = []; // « MON, WED 0600-0700 » : les jours sans heures vont avec le groupe suivant
  for (const brut of texte.toUpperCase().replace(/\s+/g, ' ').replace(/ ?- ?/g, '-').split(',')) {
    const s = brut.trim();
    if (!s) continue;
    const g: Groupe = { jours: [...attente], sauf: [], plages: [] };
    let i = 0, sauf = false, mois = 0;
    while (i < s.length) {
      if (s[i] === ' ') { i++; continue; }
      const essai = (r: RegExp) => { r.lastIndex = i; const m = r.exec(s); if (m) i = r.lastIndex; return m; };
      const ou = sauf ? g.sauf : g.jours;
      let m: RegExpExecArray | null;
      if ((m = essai(MOTIFS.continu))) { if (sauf || g.continu) return null; g.continu = [J.indexOf(m[1]), minutes(m[2]), J.indexOf(m[3]), minutes(m[4])]; }
      else if ((m = essai(MOTIFS.plage))) { if (sauf) return null; g.plages.push([heure(m[1]), heure(m[2])]); }
      else if (essai(MOTIFS.h24)) { if (sauf) return null; g.plages.push([{ min: 0 }, { min: 1440 }]); }
      else if (essai(MOTIFS.tous) || essai(MOTIFS.et)) { /* rien à retenir */ }
      else if ((m = essai(MOTIFS.semaine))) ou.push({ t: 'semaine', a: J.indexOf(m[1]), b: J.indexOf(m[2] ?? m[1]) });
      else if ((m = essai(MOTIFS.date))) { const a = M.indexOf(m[1]) + 1; mois = m[3] ? M.indexOf(m[3]) + 1 : a; ou.push({ t: 'date', a: a * 100 + +m[2], b: mois * 100 + +(m[4] ?? m[2]) }); }
      else if ((m = essai(MOTIFS.mois))) ou.push(mois ? { t: 'date', a: mois * 100 + +m[1], b: mois * 100 + +(m[2] ?? m[1]) } : { t: 'mois', a: +m[1], b: +(m[2] ?? m[1]) });
      else if (essai(MOTIFS.sauf)) { sauf = true; mois = 0; }
      else return null;
    }
    if (g.continu) { if (g.plages.length || g.jours.length || g.sauf.length) return null; }
    else if (!g.plages.length) {
      if (g.sauf.length && !g.jours.length && groupes.length) { for (const x of groupes) x.sauf.push(...g.sauf); continue; } // « …, EXC SAT »
      if (g.sauf.length || !g.jours.length) return null;
      attente = g.jours;
      continue;
    }
    // Jours de semaine et dates mélangés (« FRI DEC 25 ») : sens incertain
    if (new Set(g.jours.map((x) => x.t === 'semaine')).size > 1) return null;
    attente = [];
    groupes.push(g);
  }
  return groupes.length && !attente.length ? groupes : null;
}

const dans = (x: Jour, d: Date) => {
  const v = x.t === 'semaine' ? d.getUTCDay() : x.t === 'mois' ? d.getUTCDate() : (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  return x.a <= x.b ? v >= x.a && v <= x.b : v >= x.a || v <= x.b; // FRI-MON, DEC 28-JAN 01
};
const JOUR = 86400000;

/** Vrai si l'horaire couvre l'instant `t`, faux sinon, null si on ne peut pas le savoir (lever ou coucher du soleil sans position). */
export function dansHoraires(groupes: Groupe[], t: number, lieu: Lieu | null): boolean | null {
  let doute = false;
  const j0 = Math.floor(t / JOUR) * JOUR;
  for (const g of groupes) {
    if (g.continu) {
      const [ja, ha, jb, hb] = g.continu;
      const a = ja * 1440 + ha, b = jb * 1440 + hb + (hb === 1439 ? 1 : 0), n = new Date(t).getUTCDay() * 1440 + (t - j0) / 60000;
      if (a <= b ? n >= a && n < b : n >= a || n < b) return true;
      continue;
    }
    // La plage appartient au jour où elle commence : celles de la veille peuvent finir aujourd'hui
    for (const jour of [j0 - JOUR, j0, j0 + JOUR]) {
      const d = new Date(jour);
      if ((g.jours.length && !g.jours.some((x) => dans(x, d))) || g.sauf.some((x) => dans(x, d))) continue;
      for (const [a, b] of g.plages) {
        const inst = (h: Heure) => ('min' in h ? jour + (h.min === 1439 ? 1440 : h.min) * 60000 : lieu ? (evenement(d, lieu.lat, lieu.lon, h.soleil === 'SR')?.getTime() ?? NaN) + h.ecart * 60000 : NaN);
        const x = inst(a);
        let y = inst(b);
        if (Number.isNaN(x) || Number.isNaN(y)) { doute = true; continue; }
        if (y <= x) y += JOUR;
        if (t >= x && t < y) return true;
      }
    }
  }
  return doute ? null : false;
}

const p2 = (n: number) => String(n).padStart(2, '0');
const jjmm = (v: number) => `${p2(v % 100)}/${p2(Math.floor(v / 100))}`;

/** Groupes prêts à afficher en heure locale de Paris (`decalage` en minutes) ; `debut` et `fin` : validité, pour retrouver le mois des jours seuls. */
export function direHoraires(groupes: Groupe[], decalage: number, debut: Date | null, fin: Date | null) {
  const court = debut && fin && fin.getTime() - debut.getTime() <= 31 * JOUR;
  const jourDuMois = (n: number) => {
    if (!court) return p2(n);
    for (let i = 0; i <= 31; i++) { const d = new Date(debut!.getTime() + i * JOUR); if (d.getUTCDate() === n) return `${p2(n)}/${p2(d.getUTCMonth() + 1)}`; }
    return p2(n);
  };
  const nom = (x: Jour) => { const f = (v: number) => (x.t === 'semaine' ? JFR[v] : x.t === 'date' ? jjmm(v) : jourDuMois(v)); return x.a === x.b ? f(x.a) : `${f(x.a)}-${f(x.b)}`; };
  const hm = (min: number) => { const m = ((min + decalage) % 1440 + 1440) % 1440; return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; };
  const dire = (h: Heure) => ('min' in h ? hm(h.min) : `${h.soleil === 'SR' ? 'lever' : 'coucher'}${h.ecart ? ` ${h.ecart > 0 ? '+' : '−'} ${Math.abs(h.ecart)} min` : ''}`);
  return groupes.map((g) => {
    if (g.continu) {
      const [ja, ha, jb, hb] = g.continu;
      const jl = (j: number, h: number) => `${JFR[(j + (h + decalage >= 1440 ? 1 : 0)) % 7]} ${hm(h)}`;
      return { jours: 'chaque semaine', heures: [`${jl(ja, ha)} → ${jl(jb, hb)}`], sauf: '' };
    }
    const precis = g.jours.length > 0 || g.sauf.length > 0;
    return {
      jours: g.jours.map(nom).join(' ') || 'chaque jour',
      heures: g.plages.map(([a, b]) => {
        if ('min' in a && 'min' in b && a.min === 0 && b.min >= 1439) return '24 h/24';
        // 23:30 UTC le lundi = 00:30 à Paris le mardi
        return `${precis && 'min' in a && a.min + decalage >= 1440 ? 'lendemain ' : ''}${dire(a)} → ${dire(b)}`;
      }),
      sauf: g.sauf.map(nom).join(', '),
    };
  });
}
