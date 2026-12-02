// Partage entre tablettes : relaie la connexion WebSocket d'une tablette vers le Worker Cloudflare « acbt-partage »
// (workers/partage), après la vérification de la session membre faite par _middleware.js.
// L'adresse du Worker peut être changée sans toucher au code avec la variable PARTAGE_URL du projet Pages.
const PARTAGE = 'https://acbt-partage.acbt60.workers.dev';

export async function onRequest({ request, params, env }) {
  const code = String(params.code || '').toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) return new Response('Code invalide', { status: 400 });
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
  return fetch(new Request(`${env.PARTAGE_URL || PARTAGE}/s/${code}`, request));
}
