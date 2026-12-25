// NOTAM lus sur SOFIA-Briefing, le site de préparation des vols du SIA (DGAC), sans compte ni clé.
// Même requête que son formulaire « Recherche par aérodrome » : il n'y a pas d'API officielle, le SIA peut donc
// la changer sans prévenir. Données sous Licence Ouverte 2.0 : textes non modifiés, source et date affichées.
// Gardé 10 min en cache par terrain, pour ne pas solliciter le SIA inutilement.
const SOFIA = 'https://sofia-briefing.aviation-civile.gouv.fr';
const FORMULAIRE = `${SOFIA}/sofia/pages/notamsearchaero.html`;
const AGENT = 'ACBT-espace-membre/1.0';
const DELAI = 12_000;
const cleSia = (lieu) => new Request(`https://cache.acbt60.local/membre/api/notam-sia-v2/${lieu}`);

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
      duration: '2400', // HHMM : les NOTAM en vigueur dans les 24 h qui viennent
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
  return { numero, sujet: q.code23 || null, etat: q.code45 || null, debut: n.startValidity || null, fin: n.endValidity || null, texte: net(n.itemE), horaires: net(n.itemD) || null, brut: brut.slice(0, 4000), snow: false };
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
