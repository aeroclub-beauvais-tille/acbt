// Anti-robot Cloudflare (Turnstile) sur l'écran de connexion de l'espace membre.
// La clé du site vient du serveur (GET /api/connexion) : tant qu'elle n'est pas posée dans Cloudflare,
// rien n'est chargé et la connexion marche comme avant. La plupart des membres ne voient rien ;
// en cas de doute, Cloudflare affiche une simple case à cocher dans le cadre prévu.

type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  getResponse: (id: string) => string | undefined;
};
declare global { interface Window { turnstile?: Turnstile } }

let script: Promise<Turnstile | null> | null = null;
function charger(): Promise<Turnstile | null> {
  if (!script) {
    script = new Promise((ok) => {
      if (window.turnstile) { ok(window.turnstile); return; }
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => ok(window.turnstile || null);
      s.onerror = () => { script = null; ok(null); };
      document.head.appendChild(s);
    });
  }
  return script;
}

export type Garde = {
  /** Jeton à envoyer au serveur ('' si l'anti-robot n'est pas en service). Attend la vérification si besoin. */
  jeton: () => Promise<string>;
  /** Un jeton ne sert qu'une fois : à rappeler après chaque envoi. */
  relancer: () => void;
};

const SANS: Garde = { jeton: async () => '', relancer: () => {} };

/** Prépare l'anti-robot dans le cadre `cadre` (sans place prise tant que Cloudflare n'a rien à montrer). */
export async function garde(cleSite: string, cadre: HTMLElement): Promise<Garde> {
  if (!cleSite) return SANS;
  const ts = await charger();
  if (!ts) return { jeton: async () => 'indisponible', relancer: () => {} };
  let valeur = '';
  let attentes: ((t: string) => void)[] = [];
  const donner = (t: string) => { valeur = t; const a = attentes; attentes = []; a.forEach((f) => f(t)); };
  const id = ts.render(cadre, {
    sitekey: cleSite,
    appearance: 'interaction-only',
    language: 'fr',
    theme: ({ dark: 'dark', light: 'light' } as Record<string, string>)[document.documentElement.dataset.theme || ''] || 'auto',
    'before-interactive-callback': () => { cadre.classList.add('visible'); },
    'after-interactive-callback': () => { cadre.classList.remove('visible'); },
    callback: (t: string) => donner(t),
    'expired-callback': () => { valeur = ''; ts.reset(id); },
    // Échec (navigateur refusé par Cloudflare…) : on n'attend pas, le message d'erreur s'affiche tout de suite
    'error-callback': () => { donner(''); return false; },
  });
  return {
    jeton: () => {
      const t = valeur || ts.getResponse(id) || '';
      if (t) return Promise.resolve(t);
      // Vérification en cours (ou case à cocher affichée) : on attend, 60 s au plus
      return new Promise((ok) => {
        attentes.push(ok);
        setTimeout(() => { attentes = attentes.filter((f) => f !== ok); ok(''); }, 60000);
      });
    },
    relancer: () => { valeur = ''; try { ts.reset(id); } catch { /* déjà relancé */ } },
  };
}
