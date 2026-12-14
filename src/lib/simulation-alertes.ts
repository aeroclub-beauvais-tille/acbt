// Simulation d'alertes météo (demande d'Hugo, 14/12) : ajouter « ?simulation » à l'adresse de la TV
// (/dashboard/?simulation) ou de l'appli membres (/membre/?simulation) affiche 4 MAA en cours, 2 MAA à venir
// et des LVP en cours depuis 08h00 (heure de Paris). Rien n'est écrit sur le serveur : aucune notification,
// les autres écrans et les membres ne voient rien. Les heures suivent l'heure actuelle, la simulation reste donc
// valable à tout moment de la journée.

export const simulation = (() => {
  try { return new URLSearchParams(location.search).has('simulation'); } catch { return false; }
})();

export type MaaSimule = { id: string; numero: string; motif: string; debut: string; fin: string; phen: string };

/** Aujourd'hui à hh:00, heure de Paris (hiver ou été). */
function heureParis(h: number) {
  const now = new Date();
  const jour = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }); // 2026-12-14
  const essai = new Date(`${jour}T${String(h).padStart(2, '0')}:00:00Z`);
  const lu = Number(essai.toLocaleTimeString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }));
  return new Date(+essai - (lu - h) * 3600e3);
}

export function maaSimules(): MaaSimule[] {
  const H = Math.floor(Date.now() / 3600e3) * 3600e3; // début de l'heure en cours
  const iso = (h: number) => new Date(H + h * 3600e3).toISOString();
  const m = (n: string, motif: string, phen: string, d: number, f: number): MaaSimule =>
    ({ id: `simulation-${n}`, numero: n, motif, phen, debut: iso(d), fin: iso(f) });
  return [
    // en cours
    m('7', 'Brouillard givrant observé', 'FZFG OBS NC', -4, 3),
    m('8', 'Gel avec dépôt de glace au sol', 'FROST WITH ICE DEPOSIT FCST', -3, 5),
    m('9', 'Bruine se congelant prévue', 'FZDZ FCST', -2, 2),
    m('10', 'Rafales jusqu’à 35 kt', 'SFC WSPD MAX 35KT FCST', -1, 6),
    // à venir
    m('11', 'Neige, 3 cm', 'SN 3CM FCST', 3, 9),
    m('12', 'Vent moyen fort, 25 kt', 'SFC WSPD 25KT FCST', 5, 11),
  ];
}

export const lvpSimule = () => ({ actif: true, type: 'LVP', depuis: heureParis(8).toISOString() });

/** Petite étiquette « SIMULATION » en bas de l'écran, pour que personne ne la prenne pour une vraie alerte. */
export function etiquetteSimulation(bas = '10px') {
  if (!simulation || document.getElementById('etiquette-simulation')) return;
  const e = document.createElement('div');
  e.id = 'etiquette-simulation';
  e.textContent = 'SIMULATION · alertes fictives';
  e.style.cssText = `position:fixed;left:50%;bottom:${bas};white-space:nowrap;transform:translateX(-50%);z-index:99999;background:#7c3aed;color:#fff;font:700 13px/1 system-ui,sans-serif;letter-spacing:.06em;padding:7px 14px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.35);pointer-events:none`;
  document.body.append(e);
}
