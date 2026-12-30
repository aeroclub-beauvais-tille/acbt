// Outil plein écran « Checklists et ATIS » de l'espace membre (page /membre/checklists/).
// Les coches et le bloc-notes ATIS sont enregistrés sur l'appareil (localStorage) à chaque toucher :
// rien ne se perd si l'appli se ferme, même sans réseau.
import { EN } from '../data/checklists-en';
import { ephemeride } from '../lib/soleil';
import type { Famille, Checklist, Element, Ligne, Bloc, Note, Groupe, Tableau } from '../data/checklists';

type Avion = { im: string; type: string; f: string };
type Donnees = { avions: Avion[]; familles: Record<string, Famille>; retour: string; partage: string; notes: string };
type Onglet = 'abn' | 'prevol' | 'ops' | 'cl' | 'atis';

const ONGLETS: [Onglet, string][] = [['abn', 'ABN'], ['prevol', 'PRÉVOL'], ['ops', 'OPS'], ['cl', 'C/L'], ['atis', 'ATIS']];
const CLE_ETAT = 'acbt-ql';
const cleCoches = (im: string) => 'acbt-ql-coches-' + im;
// Relevé de l'horamètre (facultatif) : valeur au départ (Vérification poste) et à l'arrivée (Au parking), photo possible
const cleHoro = (im: string) => 'acbt-ql-horo-' + im;
type Horo = { dep: string; arr: string; pdep: string; parr: string };
const HORO0: Horo = { dep: '', arr: '', pdep: '', parr: '' };
const CLE_ATIS = 'acbt-ql-atis';
const CLE_ARCHIVE = 'acbt-ql-atis-archive'; // ATIS enregistrés (feuilles papier rangées) : copie de l'appareil, synchronisée avec le compte
const CLE_SUPPR = 'acbt-ql-atis-suppr'; // notes supprimées ici, pas encore annoncées au serveur (hors ligne)
const CLE_PROPRIO = 'acbt-ql-atis-compte'; // compte à qui appartient la copie de l'appareil (tablette du club partagée)

const lire = <T>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? { ...def, ...JSON.parse(v) } : def; } catch { return def; } };
const ecrire = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou privé */ } };
// ABN : procédures jaunes sur la check-list papier (anormales, non urgentes) ; les autres sont rouges/orange (urgentes)
const ABN_JAUNE = new Set(['moteur-noye-au-demarrage', 'panne-alternateur', 'panne-radio']);
// Retour à la ligne voulu dans une ligne de checklist : \n dans le texte
const br = (s: string) => esc(s).replace(/\n/g, '<br>').replace(/\[\[([^|\]]+)\|([a-z0-9-]+)\]\]/g, '<span class="ql-lien" role="link" data-a="aller-abn" data-v="$2">$1</span>');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const ICO: Record<string, string> = {
  prev: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', gomme: '<path d="M7 21h13"/><path d="M3.6 14.6l9.9-9.9a2 2 0 0 1 2.8 0l3 3a2 2 0 0 1 0 2.8L11 18.8l-2.2 2.2H7l-3.4-3.4a2 2 0 0 1 0-2.8z"/><path d="M9 9l7 7"/>', bas: '<path d="M6 9l6 6 6-6"/>', suivant: '<path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>',
  photo: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  corbeille: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M9 7V4h6v3"/>',
  lien: '<rect x="2" y="6" width="8" height="13" rx="1.5"/><rect x="14" y="6" width="8" height="13" rx="1.5"/><path d="M10 12.5h4"/>',
  soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', lune: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
};
const svg = (n: string, w = '') => `<svg viewBox="0 0 24 24" ${w}>${ICO[n]}</svg>`;

const estLigne = (e: Element): e is Ligne => Array.isArray(e);
const estBloc = (e: Element): e is Bloc => !Array.isArray(e) && 'si' in e;
/** Nombre de lignes cochables d'une checklist (lignes des blocs comprises). */
const nbLignes = (c: Checklist) => c.e.reduce((n, e) => n + (estLigne(e) ? 1 : estBloc(e) ? e.l.length : 0), 0);

export function demarrer() {
  const racine = document.getElementById('ql');
  const brut = document.getElementById('ql-donnees')?.textContent;
  if (!racine || !brut) return;
  const D: Donnees = JSON.parse(brut);
  const q = new URLSearchParams(location.search);

  const etat = lire(CLE_ETAT, { av: '', onglet: 'cl' as Onglet, sel: {} as Record<string, string>, clair: false });
  const demande = q.get('avion');
  if (demande && D.avions.some((a) => a.im === demande)) etat.av = demande;
  if (!D.avions.some((a) => a.im === etat.av)) etat.av = D.avions[0]?.im || '';
  let menuOuvert = false;
  let abnDetail = false;
  // PC (souris) : ABN garde la liste à gauche comme les autres C/L ; le menu plein écran reste pour tablette et téléphone
  const pc = () => matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1000px)').matches;
  // Téléphone / tablette en portrait : liste des checklists en plein écran (comme l'appli e-QRH), ouverte par le titre
  let menuCl = false;
  // Téléphone (menu plein écran) : une checklist terminée ramène au menu, comme l'e-QRH
  const telephone = () => matchMedia('(max-width: 999px)').matches;
  // Blocs « Si … » : repliés par défaut dans les checklists, dépliés dans ABN (urgences) et dans les briefings ; un appui inverse
  const replie = (o: string, cle: string, ouvertDefaut = false) => (o === 'abn' || ouvertDefaut) === ouverts.has(cle);
  let verifFin = false; // après une coche : si plus aucune ligne visible à cocher, retour au menu
  const finie = (o: string, _c: Checklist, _s: Set<number>) => { verifFin = o !== 'abn' && telephone(); };
  const ouverts = new Set<string>(); // blocs « Si … » dépliés (flèche bleue) ; repliés par défaut
  let confirmer: null | { txt: string; ok: () => void; bouton?: string } = null;
  let vueAtis = 0; // ATIS enregistré affiché en grand (son numéro), 0 = aucun
  // Ouvert depuis Compte › Mes notes ATIS : ?atis=<numéro> (cet ATIS en grand) ou ?atis=tout (le bloc-notes)
  const atisDemande = q.get('atis');
  if (atisDemande) { etat.onglet = 'atis' as Onglet; if (/^\d+$/.test(atisDemande)) vueAtis = Number(atisDemande); }
  // À chaque ouverture, l'avion est redemandé (aucun choisi d'avance) : on ne part pas sur la checklist d'un autre avion
  let choixAvion = !atisDemande && D.avions.length > 1;
  let choixMenu = false; // fenêtre ouverte par le bouton avion du bandeau : « Annuler » la referme simplement
  let choixAnim = true; // la feuille ne glisse qu'à son ouverture (pas à chaque rafraîchissement de l'écran)
  // Sélecteur d'avion : feuille qui monte du bas (choix Hugo, 14/12/2026). Ouverte par le bandeau : avion en cours coché,
  // on la ferme par « Annuler », en touchant le fond ou en la tirant vers le bas.
  const AVION = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
  function feuilleAvion() {
    const anim = choixAnim ? ' anim' : ''; choixAnim = false;
    const lignes = D.avions.map((x) => {
      const on = choixMenu && x.im === etat.av;
      return `<button class="ql-fr${on ? ' on' : ''}" data-a="avion-choix" data-v="${x.im}"><span class="ic">${AVION}</span><span class="t"><b>${esc(x.im)}</b><small>${esc(x.type)}</small></span><span class="x">${on ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : svg('next', 'width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"')}</span></button>`;
    }).join('');
    const bouton = choixMenu ? `<button class="ql-fx" data-a="choix-annuler">${T('Annuler', 'Cancel')}</button>` : `<button class="ql-fx" data-a="fermer">${T('Fermer', 'Close')}</button>`;
    return `<div class="ql-fvoile${anim}"${choixMenu ? ' data-a="choix-annuler"' : ''}></div><div class="ql-feuille${anim}" role="dialog" aria-label="${T('Quel avion ?', 'Which aircraft?')}"><div class="ql-grip"></div><div class="ql-fh"><b>${T('Quel avion ?', 'Which aircraft?')}</b>${bouton}</div><div class="ql-fl">${lignes}</div></div>`;
  }

  const avion = () => D.avions.find((a) => a.im === etat.av)!;
  const fam = () => D.familles[avion().f];
  let coches: Record<string, number[]> = lire(cleCoches(etat.av), {});
  let horo: Horo = lire(cleHoro(etat.av), HORO0);
  const sauver = () => { ecrire(CLE_ETAT, etat); ecrire(cleCoches(etat.av), coches); ecrireHoro(); };
  // La photo peut ne pas tenir dans la mémoire de l'appareil : on garde alors au moins les chiffres
  function ecrireHoro() { try { localStorage.setItem(cleHoro(etat.av), JSON.stringify(horo)); } catch { try { localStorage.setItem(cleHoro(etat.av), JSON.stringify({ ...horo, pdep: '', parr: '' })); } catch { /* */ } } }
  let saisieHoro: null | { k: 'dep' | 'arr'; cle: string; n: number } = null; // pavé de l'horamètre ouvert
  let tampon = '';
  let photoHoro: '' | 'dep' | 'arr' = ''; // photo de l'horamètre affichée en grand
  const nombre = (x: string) => x ? parseFloat(x.replace(',', '.')) : NaN;
  // Temps de vol à l'horamètre (arrivée − départ), avec autant de décimales que le relevé
  function tempsVol() {
    const a = nombre(horo.arr), d = nombre(horo.dep);
    if (!(a > d) || a - d > 24) return '';
    const dec = Math.max((horo.arr.split(',')[1] || '').length, (horo.dep.split(',')[1] || '').length);
    const h = a - d, m = Math.round(h * 60);
    return `${h.toFixed(dec).replace('.', ',')} h <small>(${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')})</small>`;
  }

  // OPS : « Vitesses et données » (les tableaux) puis les briefings à cocher
  const DONNEES: Checklist = { id: 'donnees', t: 'Vitesses et données', e: [] };
  const groupesDe = (o: Onglet): Groupe[] => o === 'abn' ? fam().abn : o === 'prevol' ? fam().prevol : o === 'cl' ? fam().normales
    : o === 'ops' ? [{ g: 'Données', cl: [DONNEES] }, ...(fam().briefings || [])] : [];
  const toutes = (o: Onglet) => groupesDe(o).flatMap((g) => g.cl);
  const choisie = (o: Onglet) => {
    const l = toutes(o);
    if (!l.length) return null;
    let c = l.find((x) => x.id === etat.sel[o]);
    // Sans choix : la première checklist pas encore terminée
    if (!c && o !== 'abn' && o !== 'ops') c = l.find((x) => (coches[o + ':' + x.id]?.length || 0) < nbLignes(x)) || l[0];
    return c || l[0];
  };
  const faites = (o: Onglet, c: Checklist) => new Set(coches[o + ':' + c.id] || []);
  // Téléphone : un onglet dont la checklist n'est pas commencée s'ouvre sur la liste des checklists
  const pasCommencee = (o: Onglet) => { if (o === 'abn' || o === 'atis' || !telephone()) return false; const c = choisie(o); return !c || !faites(o, c).size; };

  /* ---------- Rendu ---------- */
  function rendre() {
    const o = etat.onglet;
    const a = avion();
    const enAtis = o === 'atis';
    const nav = o !== 'atis';
    // On garde la position de défilement de chaque zone (sinon l'écran remonte en haut à chaque toucher)
    const ZONES = ['.qa-g', '.ql-items', '.ql-phases', '.ql-ops', '.ql-puces'];
    const garde = ZONES.map((z) => { const el = racine!.querySelector(z); return el ? [el.scrollTop, el.scrollLeft] : null; });
    racine!.classList.toggle('clair', !!etat.clair);
    racine!.innerHTML = `
    <div class="ql-haut">
      <div class="ql-avw"><button class="ql-avion" data-a="menu" aria-haspopup="listbox"><b>${esc(a.im)}</b><small>${esc(a.type)} ${svg('bas', 'width="12" height="12" fill="none" stroke="#fff" stroke-width="3"')}</small></button>
        ${menuOuvert ? `<div class="ql-menu" role="listbox">${D.avions.map((x) => `<button data-a="avion" data-v="${x.im}" class="${x.im === a.im ? 'on' : ''}"><span>${x.im}</span><small>${esc(x.type)}</small></button>`).join('')}</div>` : ''}
      </div>
      <span class="ql-sp"></span>
      ${`<div class="ql-lang"><button data-a="lang" data-v="fr" class="${A.lang === 'fr' ? 'on' : ''}">FR</button><button data-a="lang" data-v="en" class="${A.lang === 'en' ? 'on' : ''}">EN</button></div>`}
      <button class="ql-ic ql-part ${P.code ? (enLigne ? (nb > 1 ? 'vert' : 'bleu') : 'orange') : ''}" data-a="partage" aria-label="Partager entre tablettes">${svg('lien')}${P.code ? `<b>${nb > 1 ? nb : ''}</b>` : ''}</button>
      <button class="ql-ic" data-a="theme" aria-label="${etat.clair ? 'Mode sombre' : 'Mode clair'}">${svg(etat.clair ? 'lune' : 'soleil')}</button>
      ${enAtis ? '' : `<button class="ql-ic" data-a="raz" aria-label="Nouveau vol : tout décocher">${svg('reset')}</button>`}
      ${nav ? `<button class="ql-ic ql-nav" data-a="prec" aria-label="Checklist précédente">${svg('prev')}</button><button class="ql-ic ql-nav" data-a="suiv" aria-label="Checklist suivante">${svg('next')}</button>` : ''}
      <button class="ql-ic x" data-a="fermer" aria-label="Fermer">${svg('x')}</button>
    </div>
    <div class="ql-onglets" role="tablist">${ONGLETS.map(([k, l]) => `<button role="tab" data-a="onglet" data-v="${k}" class="${k === 'abn' ? 'abn ' : ''}${k === o ? 'on' : ''}">${tr(l)}</button>`).join('')}</div>
    <div class="ql-bande ${o === 'abn' ? 'r' : ''}"></div>
    <div class="ql-corps ${o === 'abn' ? 'ql-abn' + (abnDetail ? ' detail' : '') + (pc() ? ' pc' : '') : o === 'atis' ? '' : 'ql-lm' + (menuCl ? ' menu' : '')}">${o === 'atis' ? atis() : liste(o) + (o === 'ops' && choisie(o) === DONNEES ? `<div class="ql-col"><div class="ql-clh ql-tel"><button class="ql-btn ql-menu-btn" data-a="liste-cl" aria-label="Toutes les checklists">${svg('prev')}</button><h2>${esc(tr(DONNEES.t))}</h2></div>${ops()}</div>` : checklist(o))}</div>
    <div class="ql-bas">${ONGLETS.map(([k, l]) => `<button data-a="onglet" data-v="${k}" class="${k === 'abn' ? 'abn ' : ''}${k === o ? 'on' : ''}"><i></i>${tr(l)}</button>`).join('')}</div>
    ${fenetrePartage ? fenetre() : ''}
    ${vueAtis && enAtis ? fiche() : ''}
    ${choixAvion ? feuilleAvion() : ''}
    ${saisieHoro ? paveHoro() : ''}
    ${photoHoro ? vuePhoto() : ''}
    ${confirmer ? `<div class="ql-voile"><div class="ql-dlg" role="dialog"><p>${esc(confirmer.txt)}</p><div><button data-a="non">${T('Annuler', 'Cancel')}</button><button class="go" data-a="oui">${esc(confirmer.bouton || T('Effacer', 'Clear'))}</button></div></div></div>` : ''}`;
    ZONES.forEach((z, k) => { const el = racine!.querySelector(z), g = garde[k]; if (el && g) { el.scrollTop = g[0]; el.scrollLeft = g[1]; } });
    const cur = racine!.querySelector('.ql-it.cur');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
    // ATIS : la case en cours reste visible au-dessus du pavé (elle suit la saisie)
    const act = racine!.querySelector('.qa-g .act');
    if (act) act.scrollIntoView({ block: 'nearest' });
    racine!.querySelector('.ql-puce.cur')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function liste(o: Onglet) {
    const c = choisie(o);
    const l = groupesDe(o);
    if (!l.length) return '';
    return `<nav class="ql-phases ${o === 'abn' ? '' : 'cl-liste'}">${l.map((g) => `<div class="ql-grp">${esc(tr(g.g))}</div>` + g.cl.map((x) => {
      const n = nbLignes(x), f = faites(o, x).size;
      if (x === DONNEES) return `<button class="ql-ph ${x === c ? 'cur' : ''}" data-a="cl" data-v="${x.id}"><span class="st"></span>${esc(tr(x.t))}<span class="n"></span></button>`;
      if (o === 'abn') return `<button class="ql-ph abn-ph ${ABN_JAUNE.has(x.id) ? 'jaune' : 'urg'} ${x === c && (abnDetail || pc()) ? 'cur' : ''}" data-a="cl" data-v="${x.id}">${esc(tr(x.t))}<span class="n">›</span></button>`;
      const cls = f >= n ? 'ok' : f > 0 ? 'en' : '';
      return `<button class="ql-ph ${cls} ${x === c ? 'cur' : ''}" style="--p:${Math.round(f / n * 100)}%" data-a="cl" data-v="${x.id}"><span class="st"></span>${esc(tr(x.t))}<span class="n">${f}/${n}</span></button>`;
    }).join('')).join('')}</nav>`;
  }
  function puces(o: Onglet) {
    const c = choisie(o);
    return `<div class="ql-puces">${toutes(o).map((x) => {
      const ok = x !== DONNEES && faites(o, x).size >= nbLignes(x);
      return `<button class="ql-puce ${ok ? 'ok' : ''} ${x === c ? 'cur' : ''}" data-a="cl" data-v="${x.id}">${ok ? '✓ ' : ''}${esc(tr(x.t))}</button>`;
    }).join('')}</div>`;
  }
  // Ligne en cours (première non cochée) : le bouton « Suiv. » la valide
  let ligneCourante = -1;
  function checklist(o: Onglet) {
    const c = choisie(o);
    if (!c) return `<div class="ql-vide">${o === 'prevol' ? 'La check-list papier de cet avion n’a pas de visite pré-vol.' : 'Rien à afficher.'}</div>`;
    const f = faites(o, c);
    let i = 0, premier = -1;
    const total = nbLignes(c);
    // Lignes cachées dans un bloc replié : la ligne en cours saute par-dessus
    const cachees = new Set<number>();
    { let n = 0; c.e.forEach((e, b) => { if (estLigne(e)) n++; else if (estBloc(e)) { for (const _ of e.l) { if (replie(o, c.id + ':' + b, /^briefing/i.test(c.t))) cachees.add(n); n++; } } }); }
    for (let k = 0; k < total; k++) if (!f.has(k) && !cachees.has(k)) { premier = k; break; }
    ligneCourante = premier;
    // Horamètre : case du relevé (facultative) sous la ligne, départ en Vérification poste, arrivée Au parking
    const sens = /parking/.test(c.id) ? 'arr' : /poste/.test(c.id) ? 'dep' : '';
    const horometre = (n: number) => {
      const k = sens as 'dep' | 'arr', val = horo[k], ph = horo[k === 'dep' ? 'pdep' : 'parr'], tv = k === 'arr' ? tempsVol() : '';
      return `<div class="ql-horo">
        <button class="ql-hval ${val ? 'rempli' : ''}" data-a="horo" data-v="${k}:${o}:${c.id}:${n}"><small>${k === 'dep' ? T('Départ', 'Start') : T('Arrivée', 'End')}</small><b>${val ? esc(val) : T('Relevé facultatif', 'Optional')}</b></button>
        ${ph ? `<button class="ql-hmini" data-a="horo-voir" data-v="${k}" aria-label="${T('Voir la photo', 'View photo')}"><img src="${ph}" alt=""></button>`
          : `<label class="ql-hph" aria-label="${T('Photographier l’horamètre', 'Take a photo')}"><input type="file" accept="image/*" capture="environment" data-horo-photo="${k}">${svg('photo')}</label>`}
        ${tv ? `<span class="ql-htv"><small>${T('Temps de vol', 'Flight time')}</small><b>${tv}</b></span>` : ''}
      </div>`;
    };
    const VAR = (() => { try { return localStorage.getItem('acbt-ql-horo-v') || 'C'; } catch { return 'C'; } })();
    const camera = (k: 'dep' | 'arr', ph: string) => ph
      ? `<button class="ql-hcam on" data-a="horo-voir" data-v="${k}" aria-label="${T('Voir la photo', 'View photo')}">${svg('photo')}</button>`
      : `<label class="ql-hcam" aria-label="${T('Photographier l’horamètre', 'Take a photo')}"><input type="file" accept="image/*" capture="environment" data-horo-photo="${k}">${svg('photo')}</label>`;
    // Version A : une seule case (libellé, valeur, appareil photo) ; version B : tout dans la ligne de la checklist
    const horoA = (n: number) => {
      const k = sens as 'dep' | 'arr', val = horo[k], ph = horo[k === 'dep' ? 'pdep' : 'parr'], tv = k === 'arr' ? tempsVol() : '';
      return `<div class="ql-horo"><div class="ql-hbox ${val ? 'rempli' : ''}">
        <button class="ql-hsaisie" data-a="horo" data-v="${k}:${o}:${c.id}:${n}"><small>${k === 'dep' ? T('Départ', 'Start') : T('Arrivée', 'End')}</small><b>${val ? esc(val) + '<i> h</i>' : T('Relevé facultatif', 'Optional')}</b></button>
        ${tv ? `<span class="ql-htv"><small>${T('Temps de vol', 'Flight time')}</small><b>${tv}</b></span>` : ''}
        <span class="sep"></span>${camera(k, ph)}</div></div>`;
    };
    const horoB = (n: number, k0: string, v0?: string) => {
      const k = sens as 'dep' | 'arr', val = horo[k], ph = horo[k === 'dep' ? 'pdep' : 'parr'], tv = k === 'arr' ? tempsVol() : '';
      const clavier = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h2M11 9h2M15 9h2M7 13h2M11 13h2M15 13h2M8 17h8"/></svg>';
      return `<div class="ql-hligne">${ligneSimple(n, k0, val ? val + ' h' : v0, val ? 'chiffre' : '')}
        <button class="ql-hcam ${val ? 'on' : ''}" data-a="horo" data-v="${k}:${o}:${c.id}:${n}" aria-label="${T('Saisir le relevé', 'Enter reading')}">${clavier}</button>${camera(k, ph)}</div>
        ${tv ? `<div class="ql-htv2">${T('Temps de vol', 'Flight time')} <b>${tv}</b></div>` : ''}`;
    };
    // Version C : une pastille à droite de la ligne (le relevé), la photo se prend depuis le pavé
    const horoC = (n: number, k0: string, v0?: string) => {
      const k = sens as 'dep' | 'arr', val = horo[k], ph = horo[k === 'dep' ? 'pdep' : 'parr'], tv = k === 'arr' ? tempsVol() : '';
      return `<div class="ql-hligne">${ligneSimple(n, k0, v0)}
        <button class="ql-hchip ${val ? 'rempli' : ''}" data-a="horo" data-v="${k}:${o}:${c.id}:${n}">${val ? esc(val) : '<i>—</i>'}<small>h</small>${ph ? `<span class="ph">${svg('photo')}</span>` : ''}</button></div>
        ${tv ? `<div class="ql-htv2">${T('Temps de vol', 'Flight time')} <b>${tv}</b></div>` : ''}`;
    };
    const ligne = ([k, v]: Ligne) => {
      const n = i++;
      if (sens && /^Horamètre$/.test(k)) return VAR === 'C' ? horoC(n, k, v) : VAR === 'B' ? horoB(n, k, v) : ligneSimple(n, k, v) + horoA(n);
      return ligneSimple(n, k, v);
    };
    const ligneSimple = (n: number, k: string, v?: string, plus = '') => {
      // Ligne validée (en vert) : titre sans sa 2e ligne et valeurs à la suite, pour tenir sur une ligne (ex. Essais magnétos)
      return `<button class="ql-it ${plus} ${f.has(n) ? 'ok' : ''} ${n === premier ? 'cur' : ''} ${v ? '' : 'seul'}" data-a="coche" data-v="${n}"><span class="l"><span class="d"></span><span class="k"><span>${br(f.has(n) ? tr(k).split('\n')[0] : tr(k))}</span></span>${v ? `<span class="v"><span>${br(f.has(n) ? tr(v).replace(/\n/g, ' / ') : tr(v))}</span></span>` : ''}</span></button>`;
    };
    const corps = c.e.map((e, b) => estLigne(e) ? ligne(e)
      : estBloc(e) ? (() => { const r = replie(o, c.id + ':' + b, /^briefing/i.test(c.t)); const l = e.l.map(ligne).join(''); return `<button class="ql-si ${r ? 'replie' : ''}" data-a="replier" data-v="${c.id}:${b}" aria-expanded="${!r}"><i>▾</i>${esc(tr(e.si))}${T(' :', ':')}</button>${r ? '' : `<div class="ql-bloc">${l}</div>`}`; })()
      : `<div class="ql-note ${(e as Note).fort ? 'fort' : ''}">${esc(tr((e as Note).note)).replace(/\[\[([^|\]]+)\|([a-z0-9-]+)\]\]/g, '<button class="ql-lien" data-a="aller-abn" data-v="$2">$1</button>')}</div>`).join('');
    const fini = f.size >= total;
    return `<section class="ql-cl">
      <div class="ql-clh ${o === 'abn' ? 'r' + (ABN_JAUNE.has(c.id) ? ' j' : '') : ''}">${o === 'abn' ? `<button class="ql-btn" data-a="retour-abn" style="border-color:currentColor!important">${svg('prev')}</button>` : `<button class="ql-btn ql-menu-btn" data-a="liste-cl" aria-label="Toutes les checklists">${svg('prev')}</button>`}<h2>${esc(tr(c.t))}</h2><button class="ql-btn" data-a="raz-cl">${svg('reset')}<span>Reset</span></button></div>
      <div class="ql-items">${corps}<div class="ql-fin">${T('// FIN', '// END')}</div></div>
      <div class="ql-actions"><button class="ql-termine ${fini ? 'fait' : ''}" data-a="termine">${fini ? T('C/L TERMINÉE ✓', 'C/L COMPLETE ✓') : T('C/L TERMINÉE', 'C/L COMPLETE')}</button><button class="ql-suiv" data-a="item-suiv" ${premier < 0 ? 'disabled' : ''}>${T('SUIV.', 'NEXT')}</button></div>
    </section>`;
  }
  function paveHoro() {
    const k = saisieHoro!.k;
    const t = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'eff'];
    return `<div class="ql-fvoile" data-a="horo-annuler"></div><div class="ql-feuille ql-hpave" role="dialog">
      <div class="ql-grip"></div>
      <h3>${T('Horamètre', 'Hour meter')} · ${k === 'dep' ? T('départ', 'start') : T('arrivée', 'end')}</h3>
      <div class="ql-haff">${tampon ? esc(tampon) : '<i>0000,00</i>'}<span>h</span></div>
      <div class="qa-touches">${t.map((x) => `<button data-a="horo-t" data-v="${x}" class="${x === 'eff' ? 'eff' : ''}">${x === 'eff' ? '⌫' : x}</button>`).join('')}</div>
      ${(() => { try { return (localStorage.getItem('acbt-ql-horo-v') || 'C') === 'C'; } catch { return true; } })() ? (horo[k === 'dep' ? 'pdep' : 'parr']
        ? `<button class="ql-hphoto on" data-a="horo-voir" data-v="${k}">${svg('photo')}${T('Voir la photo', 'View photo')}</button>`
        : `<label class="ql-hphoto">${svg('photo')}${T('Prendre une photo', 'Take a photo')}<input type="file" accept="image/*" capture="environment" data-horo-photo="${k}"></label>`) : ''}
      <div class="ql-hact"><button data-a="horo-annuler">${T('Annuler', 'Cancel')}</button>${horo[k] ? `<button data-a="horo-vider">${T('Effacer', 'Clear')}</button>` : ''}<button class="go" data-a="horo-ok">OK</button></div>
    </div>`;
  }
  function vuePhoto() {
    const k = photoHoro as 'dep' | 'arr';
    return `<div class="ql-voile ql-hvue" data-a="horo-voir-fermer"><img src="${horo[k === 'dep' ? 'pdep' : 'parr']}" alt="${T('Photo de l’horamètre', 'Hour meter photo')}">
      <div class="ql-hact"><button data-a="horo-photo-suppr" data-v="${k}">${T('Supprimer', 'Delete')}</button><label class="ql-hrep">${T('Reprendre', 'Retake')}<input type="file" accept="image/*" capture="environment" data-horo-photo="${k}"></label><button class="go" data-a="horo-voir-fermer">${T('Fermer', 'Close')}</button></div></div>`;
  }
  function ops() {
    const t = (x: Tableau) => `<div class="ql-carte"><h3>${esc(tr(x.t))}</h3><table class="${Math.max(x.tete?.length || 0, ...x.l.map((r) => r.length)) >= 4 ? 'large' : ''}">${x.tete ? `<tr>${x.tete.map((h) => `<th>${esc(tr(h))}</th>`).join('')}</tr>` : ''}${x.l.map((r) => {
      // Tableau à 3 colonnes « nom / précision / valeur » : la précision en petit gris
      const trois = !x.tete && r.length === 3;
      return `<tr class="${r[0] === 'Vne' ? 'rouge' : ''}">${r.map((c, k) => `<td class="${trois && k === 1 ? 'f' : ''} ${k > 0 && tr(c).length > 8 ? 'w' : ''}">${esc(tr(c))}</td>`).join('')}</tr>`;
    }).join('')}</table>${x.note ? `<p>${esc(tr(x.note))}</p>` : ''}</div>`;
    return `<div class="ql-ops"><div class="ql-ops-in">${fam().ops.map(t).join('')}</div></div>`;
  }

  /* ---------- ATIS ---------- */
  type Couche = { t: string; h: string };
  const ATIS0 = {
    lang: 'fr', act: 'info', id: 0, info: '', heure: '', p1: '', p2: '', tl: '', rcc: '', wd: '', wf: '', wg: '', vrb: false, vf: '', vt: '', pz: '',
    visi10: false, visi: '', cavok: false, nsc: false, couches: [{ t: '', h: '' }] as Couche[], t: '', td: '', qnh: '',
    mer: false, cqnh: '', xpdr: '', pa: '',
  };
  const A = lire(CLE_ATIS, structuredClone(ATIS0)); // copie : ATIS0 reste la feuille vierge
  if (!Array.isArray(A.couches) || !A.couches.length) A.couches = [{ t: '', h: '' }];
  const sauverAtis = () => ecrire(CLE_ATIS, A);
  type Fiche = typeof ATIS0 & { id: number };
  let archive: Fiche[] = (() => { try { const v = JSON.parse(localStorage.getItem(CLE_ARCHIVE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })();
  const sauverArchive = () => { ecrire(CLE_ARCHIVE, archive); synchroNotes(); };
  let supprimes: number[] = (() => { try { const v = JSON.parse(localStorage.getItem(CLE_SUPPR) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })();
  const oublier = (id: number) => { archive = archive.filter((y) => y.id !== id); if (!supprimes.includes(id)) supprimes.push(id); ecrire(CLE_SUPPR, supprimes); sauverArchive(); };
  // Notes ATIS rangées avec le compte du membre : les mêmes sur tous ses appareils ; la copie locale sert hors ligne
  let synchroEnCours = false, synchroEncore = false;
  async function synchroNotes() {
    if (!navigator.onLine || !D.notes) return;
    if (synchroEnCours) { synchroEncore = true; return; }
    synchroEnCours = true;
    try {
      const g = await (await fetch(D.notes, { credentials: 'same-origin', cache: 'no-store' })).json();
      if (!g?.ok || !g.membre) return; // mot de passe commun du club ou session finie : on garde la copie de l'appareil
      const proprio = localStorage.getItem(CLE_PROPRIO);
      // Supprimées sur un autre appareil : retirées d'ici tout de suite (et jamais renvoyées)
      const morts = new Set<number>((g.supprimes || []) as number[]);
      if (morts.size) archive = archive.filter((x) => !morts.has(x.id));
      let rep = g;
      if (!proprio || proprio === g.membre) {
        const envoi = { notes: archive, supprimes };
        rep = await (await fetch(D.notes, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envoi) })).json();
        if (!rep?.ok) return;
        const envoyes = new Set(envoi.notes.map((x) => x.id)), annonces = new Set(envoi.supprimes);
        // Pendant l'envoi, une note a pu être ajoutée ou supprimée ici : on la garde pour le prochain envoi
        const nouvelles = archive.filter((x) => !envoyes.has(x.id));
        supprimes = supprimes.filter((id) => !annonces.has(id));
        const vus = new Set<number>();
        archive = [...nouvelles, ...(rep.notes as Fiche[])].filter((x) => !supprimes.includes(x.id) && !vus.has(x.id) && vus.add(x.id)).sort((a, b) => b.id - a.id).slice(0, 30);
        if (nouvelles.length || supprimes.length) synchroEncore = true;
      } else {
        // Autre compte connecté sur cet appareil : on affiche ses notes à lui, sans y mêler celles du compte précédent
        archive = (g.notes as Fiche[]).slice(0, 30); supprimes = [];
      }
      localStorage.setItem(CLE_PROPRIO, g.membre);
      ecrire(CLE_ARCHIVE, archive); ecrire(CLE_SUPPR, supprimes);
      if (!vueAtis || archive.some((x) => x.id === vueAtis)) rendre(); else { vueAtis = 0; rendre(); }
    } catch { /* hors ligne : on réessaiera */ } finally {
      synchroEnCours = false;
      if (synchroEncore) { synchroEncore = false; setTimeout(synchroNotes, 500); }
    }
  }
  const remplie = (x: Fiche) => !!(x.info || x.heure || x.qnh || x.wd || x.t);
  const copie = (): Fiche => { const x = structuredClone(A) as Fiche; delete (x as Record<string, unknown>).act; delete (x as Record<string, unknown>).lang; return x; };
  // Ranger la feuille en cours (la plus récente en premier, 30 au plus)
  function ranger() {
    const x = copie(); if (!remplie(x)) return false;
    x.id = A.id || Date.now();
    archive = [x, ...archive.filter((y) => y.id !== x.id)].slice(0, 30); sauverArchive(); return true;
  }
  const nouvelleFeuille = () => { Object.assign(A, structuredClone(ATIS0), { lang: A.lang }); };
  const T = (fr: string, en: string) => A.lang === 'en' ? en : fr;
  // Checklists en anglais : traduction tirée de src/data/checklists-en.ts (un texte absent reste en français)
  const tr = (s: string) => A.lang === 'en' ? (EN[s] ?? s) : s;
  const NUAGES: [string, string][] = [['FEW', 'Peu'], ['SCT', 'Épars'], ['BKN', 'Fragm.'], ['OVC', 'Couvert']];
  const PA = ['P', 'A', 'N1', 'H', 'H04'];
  const ALPHA = 'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
  // Champs remplis au pavé : nombre de chiffres qui fait passer tout seul à la case suivante (0 = bouton Suivant)
  const LONG: Record<string, number> = { t: 2, td: 2, pz: 2, heure: 4, rcc: 3, wd: 3, wf: 2, wg: 2, vf: 3, vt: 3, qnh: 4, cqnh: 4, xpdr: 4, info: 1, pa: 1 };
  const LETTRES = new Set(['info', 'pa']);
  // Chiffres possibles à cette position (heure : 00:00 à 23:59 ; RWYCC : 0 à 6)
  const permis = (k: string, w: string, t: string) => {
    const n = +t;
    if (k === 'rcc') return n <= 6;
    if (k === 't' || k === 'td') return w.length > 0 || n <= 4; // −49 à +49 °C (signe avec le bouton « − »)
    if (k === 'qnh') return w.length > 0 || [0, 1, 9].includes(n); // 1013, 0998 ou 998
    if (k !== 'heure') return true;
    return w.length === 0 ? n <= 2 : w.length === 1 ? (w[0] !== '2' || n <= 3) : w.length === 2 ? n <= 5 : true;
  };
  // Ce que la prochaine touche complète (case vide si on vient d'y revenir ou si elle est pleine)
  // QNH commençant par 9 : 3 chiffres (998) ; sinon 4 (1013, 0998)
  const longueur = (k: string, w: string) => k === 'qnh' && w.startsWith('9') ? 3 : LONG[k] || 0;
  const saisie = (k: string) => { const w = neuf ? '' : val(k).replace('-', ''); return w.length >= (longueur(k, w) || 5) ? '' : w; };
  // Bloc « Clairance tour » (transpondeur, point d'attente) masqué à la demande d'Hugo (2026-12-03) : passer à true pour le réafficher
  const CLAIRANCE = false;
  const ordre = () => ['info', 'heure', 'rcc', 'wd', 'wf', 'wg', ...(A.vrb ? ['vf', 'vt'] : []), 'visi', ...A.couches.map((_, k) => 'h' + k), 't', 'td', 'qnh', ...(CLAIRANCE ? ['xpdr', 'pa'] : [])];
  const val = (k: string): string => k.startsWith('h') && /^h\d$/.test(k) ? (A.couches[+k.slice(1)]?.h || '') : String((A as Record<string, unknown>)[k] ?? '');
  const poser = (k: string, v: string) => { if (/^h\d$/.test(k)) { const c = A.couches[+k.slice(1)]; if (c) c.h = v; } else (A as Record<string, unknown>)[k] = v; };
  const NOMS: Record<string, [string, string]> = {
    info: ['Information', 'Information'], heure: ['Enregistrée à', 'Recorded at'], tl: ['Niveau de transition', 'Transition level'], rcc: ['RWYCC', 'RWYCC'],
    wd: ['Vent', 'Wind'], wf: ['Force', 'Speed'], wg: ['Rafales', 'Gusts'], vf: ['Variable de', 'Varying from'], vt: ['Variable à', 'Varying to'],
    visi: ['Visibilité (m)', 'Visibility (m)'], t: ['Température', 'Temperature'], td: ['Point de rosée', 'Dew point'], qnh: ['QNH', 'QNH'],
    cqnh: ['QNH clairance', 'Clearance QNH'], xpdr: ['Transpondeur', 'Squawk'], pz: ['Autre piste', 'Other runway'], pa: ['Point d’attente', 'Holding point'],
  };
  const nom = (k: string) => /^h\d$/.test(k) ? T('Base nuages', 'Cloud base') + (A.couches.length > 1 ? ' ' + (+k.slice(1) + 1) : '') : T(...NOMS[k]);
  const montre = (k: string, v = val(k)): string => {
    if (!v) return '';
    if (k === 'heure') return v.length > 2 ? v.slice(0, 2) + ':' + v.slice(2) : v;
    if (k === 'rcc') return v.split('').join('/');
    if (k === 't' || k === 'td') return v.startsWith('-') ? '−' + v.slice(1) : '+' + v;
    return v;
  };
  const unite: Record<string, string> = { heure: 'UTC', tl: 'FL', wd: '°', wf: 'kt', wg: 'kt', vf: '°', vt: '°', visi: 'm', t: '°C', td: '°C', qnh: 'hPa', cqnh: 'hPa' };
  const box = (k: string, extra = '', dis = false) => {
    const v = k === 't' || k === 'td' ? val(k).replace('-', '') : montre(k), act = A.act === k; // T° : le signe est sur le bouton devant
    return `<button class="qa-box ${act ? 'act' : ''}" data-a="champ" data-v="${k}" ${dis ? 'disabled' : ''} ${extra}>${v ? esc(v) : act ? '' : '<span class="vide">–</span>'}${act ? '<span class="cur"></span>' : ''}${/^h\d$/.test(k) ? '<span class="u">ft</span>' : unite[k] && !/^(vf|vt|rcc)$/.test(k) ? `<span class="u">${unite[k]}</span>` : ''}</button>`;
  };
  // Température : bouton « − » à côté de la case pour une valeur négative (plus de touche ± sur le pavé)
  // Signe devant la case : « + » par défaut, un appui passe à « − » (et inversement)
  const signe = (k: string) => { const n = val(k).startsWith('-'); return `<div class="qa-sg"><button class="qa-c qa-neg ${n ? 'on' : ''}" data-a="neg" data-v="${k}" aria-label="${T('Changer le signe', 'Toggle sign')}">${n ? '−' : '+'}</button>${box(k)}</div>`; };
  const F = (lab: string, inner: string, style = '') => `<div class="qa-f" ${style ? `style="${style}"` : ''}><label>${lab}</label>${inner}</div>`;
  const chip = (txt: string, on: boolean, a: string, v = '', cls = '', sous = '') => `<button class="qa-c ${cls} ${on ? 'on' : ''}" data-a="${a}" data-v="${v}">${txt}${sous ? `<small>${sous}</small>` : ''}</button>`;

  // Nuit aéronautique à Beauvais (coucher + 30 min) et décompte hh:mm jusqu'à elle, mis à jour chaque minute
  const hhmm = (d: Date, tz: string) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  const duree = (ms: number) => { const m = Math.floor(Math.abs(ms) / 60000); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  function nuitAero() {
    const e = ephemeride();
    if (!e) return '';
    const n = e.nuitAero, reste = n.getTime() - Date.now(), passee = reste <= 0;
    return `<div class="qa-nuit ${passee ? 'passee' : ''}" data-nuit><span>${T('Nuit aéro LFOB à', 'Night (aero) LFOB at')}</span><b>${hhmm(n, 'Europe/Paris')}<small>LT</small></b><strong><small>${passee ? T('depuis', 'since') : T('dans', 'in')}</small> ${duree(reste)}</strong></div>`;
  }
  setInterval(() => {
    const el = racine?.querySelector('[data-nuit]');
    if (el) el.outerHTML = nuitAero();
  }, 20000);

  function atis() {
    const lettre = A.info || '?';
    const paire = (k: 'p1' | 'p2', a: string, b: string) => `<div class="qa-paire">${chip(a, A[k] === a, 'piste', k + ':' + a)}${chip(b, A[k] === b, 'piste', k + ':' + b)}</div>`;
    const rcc = A.rcc.padEnd(3, ' ').split('').map((c, k) => {
      const act = A.act === 'rcc' && k === A.rcc.length;
      return `<button class="qa-box ${act || (A.act === 'rcc' && A.rcc.length === 3 && k === 2) ? 'act' : ''}" data-a="champ" data-v="rcc">${c.trim() || (act ? '<span class="cur"></span>' : '<span class="vide">–</span>')}</button>`;
    }).join('<em>/</em>');
    const couches = A.couches.map((c, k) => `<div class="qa-couche ${k > 0 ? 'plus' : ''}">${NUAGES.map(([en, fr]) => chip(en, c.t === en, 'nuage', k + ':' + en, '', fr)).join('')}${box('h' + k)}${k === A.couches.length - 1 && A.couches.length < 4 ? `<button class="qa-c qa-plus" data-a="plus-couche" aria-label="${T('Ajouter une couche', 'Add a layer')}">+</button>` : `<button class="qa-c qa-x" data-a="moins-couche" data-v="${k}" aria-label="${T('Retirer la couche', 'Remove layer')}">×</button>`}</div>`).join('');
    // Case libre façon « AUTRE » (autre piste, autre terrain) remplie au pavé
    const bouton = (k: 'pz') => {
      const v = A[k];
      return `<button class="qa-c ${A.act === k ? 'act' : ''}" data-a="champ" data-v="${k}">${v ? esc(v) : A.act === k ? '' : `<span class="ph">${T('AUTRE', 'OTHER')}</span>`}${A.act === k ? '<span class="cur"></span>' : ''}</button>`;
    };
    const libre = (k: 'pz') => `<div class="qa-paire qa-pz">${bouton(k)}</div>`;
    const rangees = archive.length ? `<div class="qa-arch"><span>${T('Enregistrés', 'Saved')}</span>${archive.map((x) => `<button class="qa-c" data-a="atis-voir" data-v="${x.id}"><b>${esc(x.info || '?')}</b><small>${x.heure ? montre('heure', x.heure) + ' UTC' : '–'}</small></button>`).join('')}</div>` : '';
    const gauche = `${nuitAero()}${rangees}<section class="qa-pan">
      <h3><span>ATIS Beauvais · 118.380</span><button class="qa-enr" data-a="atis-enr" ${remplie(copie()) ? '' : 'disabled'}>${T('Enregistrer', 'Save')}</button><button class="qa-suppr" data-a="raz" aria-label="${T('Effacer l’ATIS', 'Clear ATIS')}">${svg('corbeille', 'width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"')}</button></h3>
      <div class="qa-rang qa-col3 qa-r1">
        <div class="qa-lh"><button class="qa-lettre ${A.info ? '' : 'vide'} ${A.act === 'info' ? 'act' : ''}" data-a="champ" data-v="info">${lettre}</button>
        ${F(T('Enregistrée à', 'Recorded at'), box('heure'))}</div>
        ${F(T('Pistes en service', 'Runways in use'), `<div class="qa-rang qa-pistes" style="gap:8px">${paire('p2', '12', '30')}${paire('p1', '04', '22')}${libre('pz')}</div>`)}
      </div>
      <div class="qa-rang qa-col3">
        ${F(T('Niv. transition', 'Trans. level'), `<div class="qa-paire">${['060', '070'].map((x) => chip('FL' + x, A.tl === x, 'tl', x)).join('')}</div>`)}
        ${F('RWYCC', `<div class="qa-rcc">${rcc}</div>`)}
      </div>
      <div class="qa-g3">${F(T('Vent °', 'Wind °'), box('wd'))}${F(T('Force', 'Speed'), box('wf'))}${F(T('Rafales', 'Gusts'), box('wg'))}</div>
      <div class="qa-g4">
        ${F(T('Vent variable', 'Variable wind'), `<button class="qa-tick ${A.vrb ? 'on' : ''}" data-a="vrb"><i></i>VRB</button>`)}
        ${F(T('Secteur variable', 'Variable sector'), `<div class="qa-vrb ${A.vrb ? '' : 'off'}">${box('vf', '', !A.vrb)}<span class="v">V</span>${box('vt', '', !A.vrb)}</div>`)}
        ${F(T('Visibilité', 'Visibility'), `<div class="qa-ch qa-visi">${chip('≥10 km', A.visi10, 'visi10', '', '', '')}${A.visi10 ? '' : box('visi')}</div>`)}
      </div>
      ${F(T('Nuages', 'Clouds'), `<div class="qa-nuages"><div class="qa-ch qa-nh">${chip('CAVOK', A.cavok, 'cavok', '', 'cav')}${chip('NSC', A.nsc, 'nsc')}</div>${A.cavok ? '' : couches}</div>`)}
      <div class="qa-g3">${F('T°', signe('t'))}${F(T('Point de rosée', 'Dew point'), signe('td'))}${F('QNH', box('qnh'))}</div>
    </section>
    ${CLAIRANCE ? `<section class="qa-pan"><h3><span>${T('Clairance tour · 121.400', 'Tower clearance · 121.400')}</span></h3>
      <div class="qa-clr">
        ${F(T('Transpondeur', 'Squawk'), `<div style="display:flex;gap:6px">${box('xpdr')}${['3430', '7040'].map((x) => chip(x, A.xpdr === x, 'xpdr-pre', x, 'qa-pre')).join('')}</div>`)}
        ${F(T('Point d’attente', 'Holding point'), `<div class="qa-ch">${PA.map((x) => chip(x, A.pa === x, 'pa', x)).join('')}${chip(A.pa && !PA.includes(A.pa) ? A.pa : T('Autre', 'Other'), !!A.pa && !PA.includes(A.pa), 'pa-autre')}</div>`)}
      </div>
    </section>` : ''}`;
    const k = A.act;
    const lettres = LETTRES.has(k);
    const touches = lettres
      ? `<div class="qa-touches abc">${ALPHA.map((_, n) => { const l = String.fromCharCode(65 + n); return `<button data-a="t" data-v="${l}" class="${val(k) === l ? 'on' : ''}">${l}</button>`; }).join('')}<button class="eff" data-a="t" data-v="eff" aria-label="${T('Effacer', 'Delete')}">${svg('gomme', 'width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"')}</button><button class="ok" data-a="t" data-v="ok" aria-label="${T('Suivant', 'Next')}">${svg('suivant', 'width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"')}</button></div>`
      : `<div class="qa-touches">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<button data-a="t" data-v="${n}">${n}</button>`).join('')}<button class="eff" data-a="t" data-v="eff" aria-label="${T('Effacer', 'Delete')}">${svg('gomme', 'width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"')}</button><button class="ok" data-a="t" data-v="ok" aria-label="${T('Suivant', 'Next')}">${svg('suivant', 'width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"')}</button></div>`;
    return `<div class="qa"><div class="qa-g">${gauche}</div><section class="qa-pave">${touches}</section></div>`;
  }

  // ATIS enregistré, relu en grand (comme la feuille papier)
  function fiche() {
    const x = archive.find((y) => y.id === vueAtis);
    if (!x) return '';
    const m = (k: string, v: string) => montre(k, v);
    const pistes = [x.p2, x.p1, x.pz].filter(Boolean).join(' / ');
    const nuages = x.cavok ? 'CAVOK' : [...x.couches.filter((c) => c.t || c.h).map((c) => `${c.t || '?'} ${c.h ? c.h + ' ft' : ''}`.trim()), x.nsc ? 'NSC' : ''].filter(Boolean).join(' · ');
    const vent = x.wd || x.wf ? `${x.wd || '---'}° ${x.wf || '--'} kt${x.wg ? ' G' + x.wg : ''}${x.vrb ? ` (${x.vf || '?'}V${x.vt || '?'})` : ''}` : '';
    const L: [string, string][] = [
      [T('Pistes', 'Runway'), pistes], [T('Niv. transition', 'Trans. level'), x.tl ? 'FL' + x.tl : ''], ['RWYCC', m('rcc', x.rcc)],
      [T('Vent', 'Wind'), vent], [T('Visibilité', 'Visibility'), x.cavok ? '' : x.visi10 ? '≥ 10 km' : x.visi ? x.visi + ' m' : ''], [T('Nuages', 'Clouds'), nuages],
      [T('T° / Point de rosée', 'Temp / Dew point'), x.t || x.td ? `${m('t', x.t) || '?'} / ${m('td', x.td) || '?'} °C` : ''], ['QNH', x.qnh ? x.qnh + ' hPa' : ''],
      [T('Transpondeur', 'Squawk'), x.xpdr], [T('Point d’attente', 'Holding point'), x.pa],
    ];
    const d = new Date(x.id);
    const quand = d.toLocaleString(A.lang === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `<div class="ql-voile"><div class="ql-dlg qa-fiche" role="dialog">
      <div class="qa-fh"><span class="qa-lettre">${esc(x.info || '?')}</span><div><b>ATIS Beauvais</b><small>${x.heure ? m('heure', x.heure) + ' UTC' : ''}${T(' · enregistré le ', ' · saved ')}${quand}</small></div></div>
      <dl>${L.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div><button data-a="atis-suppr">${T('Supprimer', 'Delete')}</button><button data-a="atis-rouvrir">${T('Rouvrir', 'Reopen')}</button><button class="bleu" data-a="atis-fermer">${T('Fermer', 'Close')}</button></div>
    </div></div>`;
  }

  function suivant() {
    const l = ordre();
    if (A.act === 'pz') { A.act = 'rcc'; neuf = true; return; }
    const i = l.indexOf(A.act);
    A.act = l[(i + 1) % l.length];
    neuf = true;
  }
  // Revenir sur une case déjà remplie : la première touche remplace l'ancienne valeur au lieu de s'ajouter derrière
  let neuf = true;
  function touche(t: string) {
    const k = A.act;
    let v = val(k);
    if (t === 'ok') { suivant(); return; }
    if (/^\d$/.test(t) && !permis(k, saisie(k), t)) return;
    if (t === 'pm' || t === 'eff') neuf = false;
    else if (neuf) { v = ''; neuf = false; }
    if (t === 'eff') { poser(k, v.slice(0, -1).replace(/^-$/, '')); return; }
    if (t === 'pm') { if (k === 't' || k === 'td') poser(k, v.startsWith('-') ? v.slice(1) : '-' + v); return; }
    if (LETTRES.has(k)) { poser(k, t); suivant(); return; }
    const max = longueur(k, v.replace('-', '')) || 5;
    const chiffres = v.replace('-', '');
    if (chiffres.length >= max) v = v.startsWith('-') ? '-' : ''; // case pleine : on recommence la saisie
    v += t;
    if (k === 'visi') A.visi10 = false;
    poser(k, v);
    if (longueur(k, v.replace('-', '')) && v.replace('-', '').length >= longueur(k, v.replace('-', ''))) suivant();
  }

  /* ---------- Actions ---------- */
  function action(a: string, v: string) {
    const o = etat.onglet;
    const avant = A.act;
    switch (a) {
      case 'partage': fenetrePartage = !fenetrePartage; saisieCode = ''; break;
      case 'p-fermer': fenetrePartage = false; break;
      case 'p-creer': partager(nouveauCode(), true); break;
      case 'p-rejoindre': {
        const c = (racine!.querySelector<HTMLInputElement>('#ql-code')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (c.length < 4) { saisieCode = c; erreurCode = 'Code trop court'; break; }
        erreurCode = ''; partager(c, false); break;
      }
      case 'p-arreter': arreter(); break;
      case 'theme': etat.clair = !etat.clair; break;
      case 'menu': choixAvion = true; choixMenu = true; choixAnim = true; menuOuvert = false; break;
      case 'choix-annuler': choixAvion = false; choixMenu = false; break;
      case 'avion-choix':
      case 'avion':
        choixAvion = false; choixMenu = false;
        etat.av = v; menuOuvert = false; coches = lire(cleCoches(v), {}); horo = lire(cleHoro(v), HORO0); etat.sel = {};
        history.replaceState(null, '', location.pathname + '?avion=' + encodeURIComponent(v));
        break;
      case 'onglet': etat.onglet = v as Onglet; abnDetail = false; menuCl = pasCommencee(v as Onglet); break;
      case 'cl': etat.sel[o] = v; if (o === 'abn') abnDetail = true; menuCl = false; break;
      case 'liste-cl': menuCl = true; break;
      case 'replier': ouverts.has(v) ? ouverts.delete(v) : ouverts.add(v); break;
      case 'retour-abn': abnDetail = false; break;
      // Lien dans une note (ex. « voir procédure d’urgence ») : ouvre la procédure dans l'onglet ABN
      case 'aller-abn': etat.onglet = 'abn'; etat.sel.abn = v; abnDetail = true; menuCl = false; break;
      case 'coche': {
        const c = choisie(o)!; const cle = o + ':' + c.id; const s = new Set(coches[cle] || []); const n = +v;
        s.has(n) ? s.delete(n) : s.add(n);
        coches[cle] = [...s];
        finie(o, c, s);
        break;
      }
      case 'item-suiv': {
        const c = choisie(o); if (!c || ligneCourante < 0) break;
        const cle = o + ':' + c.id; const s = new Set(coches[cle] || []); s.add(ligneCourante); coches[cle] = [...s];
        finie(o, c, s);
        break;
      }
      // Horamètre (facultatif) : pavé, OK coche la ligne ; la checklist se valide aussi sans relevé
      case 'horo': { const [k, oo, cid, n] = v.split(':'); saisieHoro = { k: k as 'dep' | 'arr', cle: oo + ':' + cid, n: +n }; tampon = horo[k as 'dep' | 'arr']; break; }
      case 'horo-t': {
        if (v === 'eff') tampon = tampon.slice(0, -1);
        else if (v === ',') { if (tampon && !tampon.includes(',')) tampon += ','; }
        else { const [e, d] = tampon.split(','); if (d !== undefined ? d.length < 2 : e.length < 6) tampon += v; }
        break;
      }
      case 'horo-annuler': saisieHoro = null; break;
      case 'horo-vider': if (saisieHoro) horo[saisieHoro.k] = ''; saisieHoro = null; break;
      case 'horo-ok': {
        if (!saisieHoro) break;
        const x = tampon.replace(/,$/, '');
        horo[saisieHoro.k] = x;
        if (x) { const s = new Set(coches[saisieHoro.cle] || []); s.add(saisieHoro.n); coches[saisieHoro.cle] = [...s]; }
        saisieHoro = null; break;
      }
      case 'horo-voir': photoHoro = v as 'dep' | 'arr'; break;
      case 'horo-voir-fermer': photoHoro = ''; break;
      case 'horo-photo-suppr': horo[v === 'dep' ? 'pdep' : 'parr'] = ''; photoHoro = ''; break;
      case 'raz-cl': { const c = choisie(o); if (c) delete coches[o + ':' + c.id]; break; }
      case 'termine': {
        const c = choisie(o)!; coches[o + ':' + c.id] = Array.from({ length: nbLignes(c) }, (_, k) => k);
        const l = toutes(o); const i = l.indexOf(c);
        if (o !== 'abn' && i < l.length - 1) etat.sel[o] = l[i + 1].id;
        if (o !== 'abn' && telephone()) menuCl = true;
        if (o === 'abn') abnDetail = false; // ABN : retour au menu des procédures
        break;
      }
      case 'prec': case 'suiv': {
        const l = toutes(o); const c = choisie(o); if (!c) break;
        const i = l.indexOf(c) + (a === 'prec' ? -1 : 1);
        if (i >= 0 && i < l.length) { etat.sel[o] = l[i].id; if (o === 'abn') abnDetail = true; }
        break;
      }
      case 'raz':
        confirmer = o === 'atis'
          ? { txt: T('Effacer tout le bloc-notes ATIS ?', 'Clear the whole ATIS notepad?'), ok: () => { Object.assign(A, structuredClone(ATIS0), { lang: A.lang }); sauverAtis(); } }
          : { txt: T(`Nouveau vol : décocher toutes les checklists de ${etat.av} ?`, `New flight: uncheck all ${etat.av} checklists?`), ok: () => { coches = {}; horo = { ...HORO0 }; etat.sel = {}; } };
        break;
      case 'non': confirmer = null; break;
      case 'oui': confirmer?.ok(); confirmer = null; break;
      case 'fermer': {
        try {
          const r = document.referrer ? new URL(document.referrer) : null;
          // Appli iPhone : les pages se remplacent (flou d'iOS 26, voir nav-appli.js), pas de retour arrière
          const ios = (navigator as unknown as { standalone?: boolean }).standalone === true;
          if (!ios && r && r.origin === location.origin && r.pathname.includes('/membre/') && history.length > 1) { history.back(); return; }
          if (ios) { const w = window as unknown as { acbtRetour?: () => boolean }; if (!w.acbtRetour?.()) location.replace(D.retour); return; }
        } catch { /* */ }
        location.href = D.retour; return;
      }
      // ATIS
      case 'lang': A.lang = v; break;
      case 'champ': A.act = v; neuf = true; break;
      case 't': touche(v); break;
      case 'piste': { const [k, p] = v.split(':') as ['p1' | 'p2', string]; A[k] = A[k] === p ? '' : p; break; }
      case 'vrb': A.vrb = !A.vrb; if (A.vrb) A.act = 'vf'; else { A.vf = ''; A.vt = ''; if (A.act === 'vf' || A.act === 'vt') A.act = 'visi'; } break;
      case 'visi10': A.visi10 = !A.visi10; if (A.visi10) { A.visi = ''; if (A.act === 'visi') suivant(); } break;
      case 'cavok': A.cavok = !A.cavok; if (A.cavok) { A.visi10 = true; A.visi = ''; A.nsc = false; A.couches = [{ t: '', h: '' }]; A.act = 't'; } break;
      case 'nsc': A.nsc = !A.nsc; if (A.nsc) A.cavok = false; break;
      case 'nuage': { const [k, t] = v.split(':'); const c = A.couches[+k]; if (c) { c.t = c.t === t ? '' : t; A.cavok = false; A.nsc = false; A.act = 'h' + k; } break; }
      case 'plus-couche': A.couches.push({ t: '', h: '' }); A.act = 'h' + (A.couches.length - 1); break;
      case 'moins-couche': A.couches.splice(+v, 1); if (/^h\d$/.test(A.act)) A.act = 't'; break;
      case 'tl': A.tl = A.tl === v ? '' : v; break;
      // Enregistrer : la feuille est rangée (en réduit, en haut) et une nouvelle feuille vierge s'ouvre, comme sur papier
      case 'atis-enr': if (ranger()) nouvelleFeuille(); break;
      case 'atis-voir': vueAtis = +v; break;
      case 'atis-fermer': vueAtis = 0; break;
      case 'atis-rouvrir': {
        const x = archive.find((y) => y.id === vueAtis); vueAtis = 0; if (!x) break;
        ranger(); // la feuille en cours n'est pas perdue
        oublier(x.id);
        // Rouverte, elle sera enregistrée sous un nouveau numéro (l'ancien reste supprimé sur tous les appareils)
        Object.assign(A, structuredClone(ATIS0), structuredClone(x), { lang: A.lang, act: 'info', id: 0 });
        break;
      }
      case 'atis-suppr': {
        const id = vueAtis;
        confirmer = { txt: T('Supprimer cet ATIS enregistré ?', 'Delete this saved ATIS?'), bouton: T('Supprimer', 'Delete'), ok: () => { oublier(id); vueAtis = 0; } };
        break;
      }
      case 'neg': A.act = v; neuf = false; touche('pm'); break;
      case 'xpdr-pre': A.xpdr = A.xpdr === v ? '' : v; break;
      // « Autre » : un appui ouvre les lettres, un second appui efface le point d'attente choisi
      case 'pa-autre': if (A.pa && !PA.includes(A.pa)) A.pa = ''; else A.act = 'pa'; break;
      case 'pa': A.pa = A.pa === v ? '' : v; break;
    }
    if (a !== 't' && a !== 'neg' && A.act !== avant) neuf = true;
    sauver(); sauverAtis(); envoyer(); rendre();
    if (verifFin) {
      verifFin = false;
      const c = choisie(o);
      if (c && ligneCourante < 0) {
        coches[o + ':' + c.id] = Array.from({ length: nbLignes(c) }, (_, k) => k); // blocs « Si … » repliés compris
        const l = toutes(o); const i = l.indexOf(c);
        if (i < l.length - 1) etat.sel[o] = l[i + 1].id;
        menuCl = true; sauver(); rendre();
      }
    }
  }

  // Pavé ATIS : la touche agit dès l'appui du doigt (comme le clavier du téléphone), pas au relâcher.
  // Le « click » qui suit l'appui est toujours ignoré, pour ne pas taper deux fois.
  let appuiPave = 0;
  racine.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('.qa-touches [data-a="t"]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    e.preventDefault();
    appuiPave = Date.now();
    action('t', b.dataset.v || '');
  });
  racine.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    // Touches du pavé : déjà traitées à l'appui (un « click » souris/doigt n'est jamais rejoué, même en tapant vite)
    if (e.detail > 0 && b && b.dataset.a === 't' && b.closest('.qa-touches')) return;
    if (!b && Date.now() - appuiPave < 800) return;
    if (!b || !racine.contains(b)) { if (menuOuvert) { menuOuvert = false; rendre(); } return; }
    e.stopPropagation();
    action(b.dataset.a!, b.dataset.v || '');
  });
  // Photo de l'horamètre : appareil photo du téléphone, image réduite (1280 px) et gardée sur l'appareil seulement
  racine.addEventListener('change', async (e) => {
    const inp = e.target as HTMLInputElement;
    const k = inp.dataset?.horoPhoto as 'dep' | 'arr' | undefined;
    const f = inp.files?.[0];
    if (!k || !f) return;
    try {
      const img = new Image(); const u = URL.createObjectURL(f);
      await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = u; });
      const r = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * r); cv.height = Math.round(img.naturalHeight * r);
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
      horo[k === 'dep' ? 'pdep' : 'parr'] = cv.toDataURL('image/jpeg', 0.72);
      sauver(); rendre();
    } catch { /* image illisible */ }
  });
  // Clavier physique (ordinateur) : pavé de l'horamètre
  addEventListener('keydown', (e) => {
    if (!saisieHoro) return;
    const k = e.key;
    if (/^[0-9]$/.test(k)) action('horo-t', k);
    else if (k === ',' || k === '.') action('horo-t', ',');
    else if (k === 'Backspace') action('horo-t', 'eff');
    else if (k === 'Enter') action('horo-ok', '');
    else if (k === 'Escape') action('horo-annuler', '');
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  // Clavier physique (ordinateur) dans l'onglet ATIS
  addEventListener('keydown', (e) => {
    if (etat.onglet !== 'atis' || choixAvion || confirmer || fenetrePartage || vueAtis) return;
    const k = e.key;
    if (/^[0-9]$/.test(k) && !LETTRES.has(A.act)) touche(k);
    else if (/^[a-z]$/i.test(k) && LETTRES.has(A.act)) touche(k.toUpperCase());
    else if (k === 'Backspace') touche('eff');
    else if (k === 'Enter' || k === 'Tab') { e.preventDefault(); touche('ok'); }
    else if (k === '-') touche('pm');
    else return;
    sauverAtis(); envoyer(); rendre();
  });

  /* ---------- Partage entre tablettes (même code = mêmes coches et même ATIS, en direct) ----------
     Chaque valeur partagée a une clé (« c:F-GCAL:cl:roulage » pour les coches, « a:qnh » pour l'ATIS) et l'heure
     de sa dernière modification : la plus récente gagne. Sans réseau, chaque tablette continue seule et
     renvoie ses changements à la reconnexion. Le serveur est le Worker Cloudflare « acbt-partage » (workers/partage). */
  const CLE_PARTAGE = 'acbt-ql-partage';
  const P = lire(CLE_PARTAGE, { code: '', ts: {} as Record<string, number> });
  const sauverP = () => ecrire(CLE_PARTAGE, P);
  const LOCAUX = new Set(['act', 'lang']); // ce qui reste propre à chaque tablette
  const CHAMPS = Object.keys(ATIS0).filter((k) => !LOCAUX.has(k));
  let ws: WebSocket | null = null, enLigne = false, nb = 0, essai = 0, minuterie = 0, rejoindre = false, creer = false;
  let fenetrePartage = false, saisieCode = '', erreurCode = '';

  function plat(): Record<string, string> {
    const o: Record<string, string> = {};
    for (const [k, v] of Object.entries(coches)) if (v?.length) o[`c:${etat.av}:${k}`] = JSON.stringify([...v].sort((x, y) => x - y));
    for (const k of CHAMPS) o['a:' + k] = JSON.stringify((A as Record<string, unknown>)[k]);
    return o;
  }
  let base = plat(), baseAv = etat.av;
  function envoyer() {
    if (baseAv !== etat.av) { base = plat(); baseAv = etat.av; return; } // changement d'avion : rien à envoyer
    const n = plat(), now = Date.now(), e: [string, unknown, number][] = [];
    for (const k of new Set([...Object.keys(base), ...Object.keys(n)])) {
      if (base[k] === n[k]) continue;
      P.ts[k] = now; e.push([k, n[k] === undefined ? null : JSON.parse(n[k]), now]);
    }
    base = n;
    if (!e.length || !P.code) return;
    sauverP();
    if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'set', e }));
  }
  function valeurLocale(k: string): unknown {
    if (k.startsWith('a:')) return (A as Record<string, unknown>)[k.slice(2)] ?? null;
    const [, im, ...r] = k.split(':'); const cle = r.join(':');
    const m = im === etat.av ? coches : lire<Record<string, number[]>>(cleCoches(im), {});
    return m[cle]?.length ? m[cle] : null;
  }
  function poserValeur(k: string, v: unknown) {
    if (k.startsWith('a:')) {
      const f = k.slice(2);
      if (CHAMPS.includes(f)) (A as Record<string, unknown>)[f] = v ?? structuredClone((ATIS0 as Record<string, unknown>)[f]);
      return;
    }
    const [, im, ...r] = k.split(':'); const cle = r.join(':');
    if (!im || !cle) return;
    if (im === etat.av) { if (Array.isArray(v) && v.length) coches[cle] = v; else delete coches[cle]; return; }
    const m = lire<Record<string, number[]>>(cleCoches(im), {});
    if (Array.isArray(v) && v.length) m[cle] = v as number[]; else delete m[cle];
    ecrire(cleCoches(im), m);
  }
  function recevoir(m: { t: string; e?: [string, unknown, number][]; n?: number }) {
    if (typeof m.n === 'number') nb = m.n;
    if (m.t === 'tout' && m.e) {
      const serveur = new Map(m.e.map(([k, , ts]) => [k, ts]));
      for (const [k, v, ts] of m.e) if ((P.ts[k] || 0) < ts || rejoindre) { poserValeur(k, v); P.ts[k] = ts; }
      if (rejoindre) {
        // Nouvelle tablette dans le partage : elle prend l'état des autres (ATIS et coches de l'avion affiché)
        for (const k of Object.keys(plat())) if (!serveur.has(k)) poserValeur(k, null);
      }
      // Ce que cette tablette a de plus récent (fait hors ligne, ou tout si elle vient de créer le code) part vers les autres
      const now = Date.now(), e: [string, unknown, number][] = [];
      if (creer) for (const k of Object.keys(plat())) P.ts[k] = Math.max(P.ts[k] || 0, now);
      for (const [k, ts] of Object.entries(P.ts)) if (ts > (serveur.get(k) || 0)) e.push([k, valeurLocale(k), ts]);
      if (e.length) ws?.send(JSON.stringify({ t: 'set', e }));
      rejoindre = false; creer = false;
    } else if (m.t === 'set' && m.e) {
      for (const [k, v, ts] of m.e) if ((P.ts[k] || 0) <= ts) { poserValeur(k, v); P.ts[k] = ts; }
    }
    sauverP(); sauver(); sauverAtis(); base = plat(); baseAv = etat.av;
    if (fenetrePartage) { const el = racine!.querySelector('#ql-petat'); if (el) el.textContent = texteEtat(); } else rendre();
  }
  function connecter() {
    clearTimeout(minuterie);
    if (!P.code || ws) return;
    const u = new URL(D.partage + P.code, location.href); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    let s: WebSocket;
    try { s = new WebSocket(u.href); } catch { return relancer(); }
    ws = s;
    s.onopen = () => { enLigne = true; essai = 0; rendreSiPossible(); };
    s.onmessage = (ev) => { try { recevoir(JSON.parse(ev.data)); } catch { /* message illisible */ } };
    s.onclose = () => { if (ws === s) { ws = null; enLigne = false; nb = 0; rendreSiPossible(); relancer(); } };
    s.onerror = () => { try { s.close(); } catch { /* */ } };
  }
  function relancer() { clearTimeout(minuterie); if (P.code) minuterie = window.setTimeout(connecter, Math.min(10000, 1000 * 2 ** essai++)); }
  function rendreSiPossible() {
    if (fenetrePartage) { const el = racine!.querySelector('#ql-petat'); if (el) el.textContent = texteEtat(); }
    const b = racine!.querySelector('.ql-part');
    if (b) { b.className = `ql-ic ql-part ${P.code ? (enLigne ? (nb > 1 ? 'vert' : 'bleu') : 'orange') : ''}`; const n = b.querySelector('b'); if (n) n.textContent = nb > 1 ? String(nb) : ''; }
  }
  function partager(code: string, nouveau: boolean) {
    arreter(false);
    P.code = code; P.ts = {}; sauverP();
    creer = nouveau; rejoindre = !nouveau; essai = 0;
    connecter();
  }
  function arreter(effacer = true) {
    const s = ws; ws = null; enLigne = false; nb = 0; clearTimeout(minuterie);
    try { s?.close(); } catch { /* */ }
    if (effacer) { P.code = ''; P.ts = {}; sauverP(); }
  }
  function nouveauCode() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = new Uint32Array(6);
    crypto.getRandomValues(r);
    return Array.from(r, (x) => L[x % L.length]).join('');
  }
  const texteEtat = () => !P.code ? '' : !enLigne ? (navigator.onLine ? 'Connexion en cours…' : 'Hors connexion : reprise automatique dès que le réseau revient')
    : nb > 1 ? `Connecté · ${nb} tablettes reliées` : 'Connecté · en attente d’une autre tablette';
  function fenetre() {
    if (P.code) return `<div class="ql-voile"><div class="ql-dlg ql-pdlg" role="dialog">
      <p>Partage entre tablettes</p>
      <div class="ql-code">${P.code}</div>
      <small class="ql-pinfo">Tapez ce code sur l’autre tablette (bouton Partager › Rejoindre). Les coches et l’ATIS s’affichent en direct sur toutes.</small>
      <small class="ql-petat" id="ql-petat">${texteEtat()}</small>
      <div><button data-a="p-creer">Nouveau code</button><button class="go" data-a="p-arreter">Arrêter</button></div>
      <div><button data-a="p-fermer">Fermer</button></div></div></div>`;
    return `<div class="ql-voile"><div class="ql-dlg ql-pdlg" role="dialog">
      <p>Partage entre tablettes</p>
      <small class="ql-pinfo">Reliez 2 tablettes ou plus : chaque coche et chaque case ATIS apparaît aussitôt sur les autres (Internet nécessaire).</small>
      <div><button class="bleu" data-a="p-creer">Créer un code</button></div>
      <label class="ql-plab" for="ql-code">Ou rejoindre avec le code d’une autre tablette</label>
      <input id="ql-code" class="ql-pin" maxlength="10" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="EX. HSLD14" value="${esc(saisieCode)}">
      ${erreurCode ? `<small class="ql-perr">${esc(erreurCode)}</small>` : ''}
      <div><button data-a="p-fermer">Annuler</button><button class="bleu" data-a="p-rejoindre">Rejoindre</button></div></div></div>`;
  }
  racine.addEventListener('keydown', (e) => { if ((e.target as HTMLElement).id === 'ql-code' && e.key === 'Enter') action('p-rejoindre', ''); });
  addEventListener('online', () => { essai = 0; if (!ws) connecter(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && P.code && !ws) { essai = 0; connecter(); } });
  setInterval(() => { if (ws?.readyState === 1) ws.send('{"t":"ping"}'); }, 25000);
  connecter();

  /* ---------- Remise à zéro quotidienne : tous les jours à 3h (heure de Paris), toutes les checklists sont décochées ----------
     Marche hors ligne : chaque appareil compare la « journée » (qui commence à 3h) à celle de sa dernière remise à zéro,
     à l'ouverture, au retour sur l'appli et chaque minute. L'ATIS et les ATIS enregistrés ne sont pas touchés. */
  const CLE_JOUR = 'acbt-ql-jour';
  const journee = () => new Date(Date.now() - 3 * 3600e3).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' }); // ex. 2026-12-06
  function nouveauJour(init = false) {
    const j = journee();
    let avant = ''; try { avant = localStorage.getItem(CLE_JOUR) || ''; } catch { /* */ }
    if (avant === j) return false;
    try { localStorage.setItem(CLE_JOUR, j); } catch { /* */ }
    if (!avant && init) return false; // premier passage après la mise en ligne : on ne touche à rien
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('acbt-ql-coches-') || k.startsWith('acbt-ql-horo-')) localStorage.removeItem(k); } catch { /* */ }
    coches = {}; horo = { ...HORO0 }; etat.sel = {}; ouverts.clear(); abnDetail = false;
    sauver(); envoyer();
    return true;
  }
  nouveauJour(true);
  const verifierJour = () => { if (nouveauJour()) { menuCl = pasCommencee(etat.onglet); rendre(); } };
  setInterval(verifierJour, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { verifierJour(); synchroNotes(); } });
  addEventListener('online', () => synchroNotes());
  // Deux appareils ouverts en même temps : les changements de l'autre arrivent dans les 30 s
  setInterval(() => { if (document.visibilityState === 'visible') synchroNotes(); }, 30000);
  synchroNotes();
  // Retour sur la page par « précédent » (page gardée en mémoire) : on redemande aussi l'avion
  addEventListener('pageshow', (e) => { if (e.persisted && D.avions.length > 1 && !atisDemande) { choixAvion = true; choixMenu = false; choixAnim = true; menuOuvert = false; rendre(); } });
  // Feuille avion tirée vers le bas (ouverte par le bandeau) : elle se referme
  let tire: null | { y: number; el: HTMLElement } = null;
  racine.addEventListener('pointerdown', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('.ql-feuille');
    if (!f || !choixMenu || (e.target as HTMLElement).closest('.ql-fl') && f.querySelector('.ql-fl')!.scrollTop > 0) return;
    tire = { y: e.clientY, el: f };
  });
  addEventListener('pointermove', (e) => { if (!tire) return; const d = Math.max(0, e.clientY - tire.y); tire.el.style.transition = 'none'; tire.el.style.transform = `translateY(${d}px)`; });
  addEventListener('pointerup', (e) => {
    if (!tire) return;
    const d = e.clientY - tire.y, el = tire.el; tire = null;
    el.style.transition = ''; el.style.transform = '';
    if (d > 90) { choixAvion = false; choixMenu = false; rendre(); }
  });
  addEventListener('pointercancel', () => { if (tire) { tire.el.style.transition = ''; tire.el.style.transform = ''; tire = null; } });

  menuCl = pasCommencee(etat.onglet);
  rendre();
}
