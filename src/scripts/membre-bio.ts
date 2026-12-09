// Face ID / Touch ID / empreinte pour se connecter à l'espace membres (clés d'accès, WebAuthn).
// L'appareil garde l'identifiant de sa clé (acbt-cle-acces) : l'écran de connexion propose alors le bouton.
// Le choix fait à la proposition qui suit la 1re connexion est retenu (acbt-bio-propose).
import { url } from '../lib/utils';
import { retenirConnexion } from './membre-app';

export const CLE_BIO = 'acbt-cle-acces';
export const PROPOSE_BIO = 'acbt-bio-propose';
const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const lireLocal = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const ecrireLocal = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* privé */ } };

export const cleBio = () => lireLocal(CLE_BIO);
export const oublierBio = () => ecrireLocal(CLE_BIO, null);

/** Face ID, Touch ID ou empreinte disponible sur cet appareil ? */
export async function bioPossible(): Promise<boolean> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

/** Nom de la méthode pour les textes : « Face ID » sur iPhone/iPad, « l'empreinte » ailleurs. */
export const nomBio = () => (/iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'Face ID' : /Macintosh/.test(navigator.userAgent) ? 'Touch ID' : /Windows/.test(navigator.userAgent) ? 'Windows Hello' : 'l\'empreinte');

const appareil = () => {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'PC Windows' : 'Appareil';
};

const API = () => url('/membre/api/compte');
const poster = async (corps: object) => {
  const r = await fetch(API(), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.erreur || 'Impossible pour le moment (pas de réseau ?).');
  return d;
};

/** Active Face ID / empreinte sur cet appareil (membre connecté avec son compte). */
export async function activerBio(): Promise<void> {
  const o = await poster({ action: 'cleDebut' });
  let cred: PublicKeyCredential | null;
  try {
    cred = await navigator.credentials.create({
      publicKey: {
        challenge: deB64u(o.defi),
        rp: { id: o.rpId, name: 'ACBT Membres' },
        user: { id: new TextEncoder().encode(o.user.id), name: o.user.name, displayName: o.user.displayName },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        excludeCredentials: (o.exclure as string[]).map((id) => ({ type: 'public-key' as const, id: deB64u(id) })),
        attestation: 'none',
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;
  } catch (e) {
    const nom = (e as DOMException)?.name;
    if (nom === 'InvalidStateError') throw new Error('Déjà activé sur cet appareil.');
    throw new Error('Activation annulée.');
  }
  if (!cred) throw new Error('Activation annulée.');
  const rep = cred.response as AuthenticatorAttestationResponse;
  const cle = rep.getPublicKey?.();
  const alg = rep.getPublicKeyAlgorithm?.();
  if (!cle || alg === undefined) throw new Error('Ce navigateur est trop ancien pour Face ID / empreinte.');
  await poster({ action: 'cleFin', id: cred.id, cle: b64u(cle), alg, clientData: b64u(rep.clientDataJSON), appareil: appareil() });
  ecrireLocal(CLE_BIO, cred.id);
  ecrireLocal(PROPOSE_BIO, 'oui');
}

/** Coupe Face ID / empreinte sur cet appareil (la clé est retirée côté club : elle ne sert plus à rien). */
export async function retirerBio(): Promise<void> {
  const id = cleBio();
  if (id) await poster({ action: 'cleRetirer', id });
  oublierBio();
  ecrireLocal(PROPOSE_BIO, 'non');
}

/** Connexion avec Face ID / empreinte. */
export async function connexionBio(): Promise<'ok' | 'annule' | 'inconnue' | 'desactive' | 'erreur'> {
  let o: { defi: string; rpId: string };
  try { o = await (await fetch(url('/api/cle-acces'), { cache: 'no-store', credentials: 'same-origin' })).json(); } catch { return 'erreur'; }
  let cred: PublicKeyCredential | null;
  try {
    const id = cleBio();
    cred = await navigator.credentials.get({
      publicKey: {
        challenge: deB64u(o.defi), rpId: o.rpId, userVerification: 'required', timeout: 60000,
        ...(id ? { allowCredentials: [{ type: 'public-key' as const, id: deB64u(id), transports: ['internal' as AuthenticatorTransport, 'hybrid' as AuthenticatorTransport] }] } : {}),
      },
    }) as PublicKeyCredential | null;
  } catch { return 'annule'; }
  if (!cred) return 'annule';
  const rep = cred.response as AuthenticatorAssertionResponse;
  try {
    const r = await fetch(url('/api/cle-acces'), {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: cred.id, clientData: b64u(rep.clientDataJSON), authData: b64u(rep.authenticatorData), signature: b64u(rep.signature) }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) { retenirConnexion(d, 'cle'); ecrireLocal(CLE_BIO, cred.id); return 'ok'; }
    if (d.desactive) return 'desactive';
    if (d.inconnue) { oublierBio(); return 'inconnue'; }
    return 'erreur';
  } catch { return 'erreur'; }
}
