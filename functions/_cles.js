// Clés d'accès (passkeys, WebAuthn) : se connecter avec Face ID, Touch ID ou l'empreinte du téléphone.
// Le téléphone garde la clé privée (protégée par la biométrie) ; le site ne garde que la clé publique (table cles_acces).
// Enregistrement : le navigateur donne directement la clé publique (getPublicKey) : pas besoin de lire l'attestation.
// Connexion : on vérifie la signature du téléphone sur le défi tiré au hasard par le site (usage unique, 5 minutes).

const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deB64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(s).length % 4)) % 4)), (c) => c.charCodeAt(0));

/** Domaine des clés : acbt60.fr (et www.acbt60.fr) partagent les mêmes clés ; ailleurs (pages.dev), le nom du site. */
export function rpId(request) {
  const h = new URL(request.url).hostname;
  return h === 'acbt60.fr' || h.endsWith('.acbt60.fr') ? 'acbt60.fr' : h;
}
const origineOk = (origine, rp) => {
  try { const u = new URL(origine); return u.protocol === 'https:' && (u.hostname === rp || u.hostname.endsWith('.' + rp)); } catch { return false; }
};

/** Nouveau défi (32 octets au hasard), gardé 5 minutes. */
export async function nouveauDefi(db, membre = null) {
  const defi = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const t = Date.now();
  await db.batch([
    db.prepare('DELETE FROM defis WHERE expire < ?1').bind(new Date(t).toISOString()),
    db.prepare('INSERT INTO defis (defi, membre, expire) VALUES (?1, ?2, ?3)').bind(defi, membre, new Date(t + 5 * 60e3).toISOString()),
  ]);
  return defi;
}
/** Consomme le défi (une seule fois). Renvoie la ligne ou null. */
async function prendreDefi(db, defi) {
  const r = await db.prepare('SELECT defi, membre, expire FROM defis WHERE defi = ?1').bind(String(defi || '')).first();
  if (!r) return null;
  await db.prepare('DELETE FROM defis WHERE defi = ?1').bind(r.defi).run();
  return r.expire >= new Date().toISOString() ? r : null;
}

/** Lit clientDataJSON et vérifie le type, le défi (pas encore utilisé) et l'origine. */
async function lireClient(db, request, clientData, type, membre) {
  let c;
  try { c = JSON.parse(new TextDecoder().decode(deB64u(clientData))); } catch { return null; }
  if (!c || c.type !== type || !origineOk(c.origin, rpId(request))) return null;
  const d = await prendreDefi(db, c.challenge);
  if (!d || (membre !== undefined && d.membre !== membre)) return null;
  return c;
}

/** Enregistrement d'une clé (membre connecté). */
export async function enregistrerCle(db, request, membre, { id, cle, alg, clientData, appareil }) {
  if (!/^[A-Za-z0-9_-]{16,1400}$/.test(String(id || '')) || !/^[A-Za-z0-9_-]{40,2000}$/.test(String(cle || ''))) return 'Clé illisible.';
  if (![-7, -257].includes(Number(alg))) return 'Type de clé non pris en charge par l\'appli.';
  if (!(await lireClient(db, request, clientData, 'webauthn.create', membre))) return 'Vérification refusée : recommencez.';
  try { await importer(cle, Number(alg)); } catch { return 'Clé illisible.'; }
  await db.prepare(`INSERT INTO cles_acces (id, membre, cle, alg, compteur, appareil, cree) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)
    ON CONFLICT(id) DO UPDATE SET membre = excluded.membre, cle = excluded.cle, alg = excluded.alg, appareil = excluded.appareil`)
    .bind(id, membre, cle, Number(alg), String(appareil || '').slice(0, 40), new Date().toISOString()).run();
  return '';
}

function importer(cle, alg) {
  const algo = alg === -7 ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  return crypto.subtle.importKey('spki', deB64u(cle), algo, false, ['verify']);
}

// Signature ECDSA au format DER (celui de WebAuthn) → r||s (celui de WebCrypto)
function derVersBrut(der) {
  let i = 2;
  if (der[1] & 0x80) i += der[1] & 0x7f;
  const lire = () => {
    if (der[i++] !== 0x02) throw new Error('DER');
    let n = der[i++];
    let v = der.slice(i, i + n); i += n;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  const r = lire(), s = lire();
  const brut = new Uint8Array(64); brut.set(r); brut.set(s, 32); return brut;
}

/** Connexion : renvoie l'id du membre si la signature est bonne, sinon null. */
export async function verifierConnexion(db, request, { id, clientData, authData, signature }) {
  const k = await db.prepare('SELECT id, membre, cle, alg, compteur FROM cles_acces WHERE id = ?1').bind(String(id || '')).first();
  if (!k) return { erreur: 'inconnue' };
  if (!(await lireClient(db, request, clientData, 'webauthn.get'))) return { erreur: 'refus' };
  const ad = deB64u(authData);
  if (ad.length < 37) return { erreur: 'refus' };
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(rpId(request))));
  if (!rpHash.every((b, j) => b === ad[j])) return { erreur: 'refus' };
  const drapeaux = ad[32];
  if (!(drapeaux & 0x01) || !(drapeaux & 0x04)) return { erreur: 'refus' }; // présence + vérification (Face ID, empreinte, code)
  const compteur = ((ad[33] << 24) >>> 0) + (ad[34] << 16) + (ad[35] << 8) + ad[36];
  const hashClient = new Uint8Array(await crypto.subtle.digest('SHA-256', deB64u(clientData)));
  const signe = new Uint8Array(ad.length + 32); signe.set(ad); signe.set(hashClient, ad.length);
  let sig = deB64u(signature);
  let bon = false;
  try {
    const cle = await importer(k.cle, k.alg);
    if (k.alg === -7) { sig = derVersBrut(sig); bon = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cle, sig, signe); }
    else bon = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, cle, sig, signe);
  } catch { bon = false; }
  if (!bon) return { erreur: 'refus' };
  // Compteur : une clé copiée se trahirait (Apple et Google le laissent à 0 : rien à vérifier alors)
  if (compteur && k.compteur && compteur <= k.compteur) return { erreur: 'refus' };
  await db.prepare('UPDATE cles_acces SET compteur = ?1, vu = ?2 WHERE id = ?3').bind(compteur, new Date().toISOString(), k.id).run();
  return { membre: k.membre };
}
