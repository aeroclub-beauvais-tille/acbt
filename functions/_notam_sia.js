// NOTAM lus sur SOFIA-Briefing, le site de préparation des vols du SIA (DGAC), sans compte ni clé.
// Même requête que son formulaire « Recherche par aérodrome » : il n'y a pas d'API officielle, le SIA peut donc
// la changer sans prévenir. Données sous Licence Ouverte 2.0 : textes non modifiés, source et date affichées.
// Gardé 10 min en cache par terrain, pour ne pas solliciter le SIA inutilement.
const SOFIA = 'https://sofia-briefing.aviation-civile.gouv.fr';
const FORMULAIRE = `${SOFIA}/sofia/pages/notamsearchaero.html`;
const AGENT = 'ACBT-espace-membre/1.0';
const DELAI = 12_000;
const PERIODE_H = 96; // NOTAM en vigueur dans les 4 jours qui viennent : le maximum accepté par SOFIA
const cleSia = (lieu) => new Request(`https://cache.acbt60.local/membre/api/notam-sia-v4/${lieu}`);

/** NOTAM et SNOWTAM d'un terrain (code OACI) : même forme que lireNotam() (functions/dashboard/api/donnees.js). */
export async function lireNotamSia(lieu, cache, waitUntil) {
  const cle = cleSia(lieu);
  const deja = await cache?.match(cle);
  if (deja) return deja.json();

  // La recherche n'est acceptée qu'avec le cookie de session donné par la page du formulaire
  const page = await fetch(FORMULAIRE, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(DELAI) });
  const session = (page.headers.get('set-cookie') || '').match(/JSESSIONID=[^;,\s]+/)?.[0];
  await page.body?.cancel();
  if (!page.ok || !session) return { ok: false, raison: `SIA session ${page.status}` };

  const r = await fetch(`${SOFIA}/sofia`, {
    method: 'POST',
    headers: { Cookie: session, Referer: FORMULAIRE, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json', 'User-Agent': AGENT },
    body: new URLSearchParams({
      ':operation': 'postAeroPibRequest',
      valid_from: `${new Date().toISOString().slice(0, 19)}Z`,
      duration: `${PERIODE_H}00`, // HHMM
      traffic: 'VI',
      'aero[]': lieu,
      uuid: crypto.randomUUID(),
      isFromSofia: 'true',
    }),
    signal: AbortSignal.timeout(DELAI),
  });
  const j = await r.json().catch(() => null);
  if (r.status === 400 || lieu === 'ZZZZ') return { ok: false, raison: 'inconnu' }; // « Aucun aérodrome trouvé. »
  if (!r.ok || !j) return { ok: false, raison: `SIA ${r.status}` };
  const d = JSON.parse(j['status.message']);
  const ad = d.listnotams?.AD?.find((a) => a.code === lieu);
  if (!ad) return { ok: false, raison: 'SIA réponse inattendue' };

  // Les NOTAM sont rangés par rubrique (aire de mouvement, balisage, procédures…) : une seule liste
  const lus = Object.values(ad).filter(Array.isArray).flat().map(lireUn);
  const neige = (d.snowtams || []).filter((s) => s.taMloc === lieu).map(lireSnowtam);
  const corps = { ok: true, source: 'SIA', lieu, nom: ad.name, lu: new Date().toISOString(), total: lus.length + neige.length, ...ranger([...neige, ...lus]) };
  if (cache) waitUntil?.(cache.put(cle, new Response(JSON.stringify(corps), { headers: { 'Cache-Control': 'public, max-age=600' } })));
  return corps;
}

/**
 * Choix de la source (demande du club, 25/12) : le SIA, sauf s'il ne répond pas ou s'il donne moins de NOTAM que la FAA.
 * Les deux listes sont comptées sur la même base, voir compter().
 */
export function choisir(sia, faa) {
  if (!sia?.ok) return faa?.ok ? { ...faa, raisonPanne: sia?.raison } : sia;
  if (!faa?.ok) return sia;
  const compte = { sia: compter(sia), faa: compter(faa) };
  if (compte.faa > compte.sia) return { ...faa, nom: sia.nom, compte };
  // Le SIA s'arrête à 4 jours : les NOTAM qui commencent plus tard viennent de la FAA
  const limite = Date.now() + PERIODE_H * 3600_000;
  const connus = new Set([...sia.notam, ...sia.sup, ...sia.obstacles].map((x) => x.numero));
  const plusTard = (l) => (l || []).filter((x) => !x.snow && Date.parse(x.debut) > limite && !connus.has(x.numero));
  const [notam, sup, obstacles] = [faa.notam, faa.sup, faa.obstacles].map(plusTard);
  return {
    ...sia, compte, complement: notam.length + sup.length + obstacles.length,
    notam: [...sia.notam, ...notam], sup: [...sia.sup, ...sup], obstacles: [...sia.obstacles, ...obstacles],
  };
}

/** NOTAM en vigueur dans la période du SIA, sans doublon, ni annulé ou remplacé par un autre de la liste. Des SNOWTAM comptent pour un. */
export function compter(n) {
  const limite = Date.now() + PERIODE_H * 3600_000;
  const l = [...n.notam, ...(n.sup || []), ...(n.obstacles || [])].filter((x) => !(Date.parse(x.debut) > limite));
  const id = (t) => { const m = String(t || '').match(/([A-Z])0*(\d+)\/(\d\d)/); return m ? `${m[1]}${m[2]}/${m[3]}` : null; };
  const remplaces = new Set(), vus = new Set();
  for (const x of l) if (!x.snow) {
    const m = String(x.brut || '').match(/NOTAM([RC])\s+([A-Z]\d+\/\d\d)/);
    if (m) remplaces.add(id(m[2]));
    if (m?.[1] !== 'C') vus.add(id(x.brut) || x.numero);
  }
  return [...vus].filter((x) => !remplaces.has(x)).length + (l.some((x) => x.snow) ? 1 : 0);
}

/** Règles d'affichage du club, communes à la FAA et au SIA : ni NOTAM périmés, ni doublons ; obstacles et SUP AIP à part. */
export function ranger(liste) {
  const maintenant = Date.now();
  const l = liste.map((n) => ({
    ...n,
    sup: /\bSUP\s*(?:AIP\s*)?\d+\/\d+/i.test(n.texte),
    obstacle: !n.snow && n.sujet === 'OB' || n.sujet === 'OL' || /\b(OBST|CRANE|GRUE)/i.test(n.texte),
  })).filter((n, i, t) => !(n.fin && /^\d{4}-/.test(n.fin) && Date.parse(n.fin) < maintenant) && t.findIndex((x) => x.numero === n.numero) === i)
    .sort((a, b) => Number(b.snow) - Number(a.snow) || String(b.debut).localeCompare(String(a.debut)));
  return { notam: l.filter((n) => !n.obstacle && !n.sup), sup: l.filter((n) => !n.obstacle && n.sup), obstacles: l.filter((n) => n.obstacle) };
}

const p = (n, l = 2) => String(n).padStart(l, '0');
const groupe = (iso) => (/^\d{4}-/.test(iso || '') ? iso.slice(2, 16).replace(/[-T:]/g, '') : iso || ''); // 2026-12-01T12:00 → 2612011200
const net = (t) => String(t || '').replace(/\s+/g, ' ').trim();

function lireUn(n) {
  const numero = `${n.series}${p(n.number, 4)}/${p(n.year)}`;
  const q = n.qLine || {};
  const ref = n.referredNumber ? ` ${n.referredSeries}${p(n.referredNumber, 4)}/${p(n.referredYear)}` : '';
  // Message OACI remis en forme à partir des champs du SIA
  const brut = [
    `${numero} NOTAM${n.type || ''}${ref}`,
    `Q) ${q.fir}/Q${q.code23}${q.code45}/${q.traffic}/${q.purpose}/${q.scope}/${p(q.lower ?? 0, 3)}/${p(q.upper ?? 999, 3)}/${n.coordinates || ''}${n.radius == null ? '' : p(n.radius, 3)}`,
    `A) ${n.itemA} B) ${groupe(n.startValidity)} C) ${groupe(n.endValidity)}`,
    n.itemD && `D) ${n.itemD}`,
    `E) ${n.itemE}`,
  ].filter(Boolean).join('\n');
  return { numero, sujet: q.code23 || null, etat: q.code45 || null, debut: n.startValidity || null, fin: n.endValidity || null, texte: net(n.itemE), texteFr: net(n.multiLanguage?.itemE) || null, horaires: net(n.itemD) || null, brut: brut.slice(0, 4000), snow: false };
}

function lireSnowtam(s) {
  const b = s.tamItemB || {};
  const lignes = s.tamItemList?.tamItem || [];
  return {
    numero: `SNOWTAM ${s.tamMessageAIXMType || 'SW'}${s.tamNationalLetter || ''}`, sujet: null, etat: null,
    debut: b.year ? new Date(Date.UTC(b.year, b.month - 1, b.day, b.hour, b.minute)).toISOString() : null, fin: null,
    texte: net(lignes.join(' ')), horaires: null, brut: lignes.join('\n').slice(0, 4000), snow: true,
  };
}
