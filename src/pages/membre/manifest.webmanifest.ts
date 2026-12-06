// Fiche d'identité de l'appli « Espace membre » : nom, icône et couleurs affichés quand un pilote l'installe sur son téléphone.
import type { APIRoute } from 'astro';
import { url } from '../../lib/utils';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      id: url('/membre/'),
      name: 'ACBT · Espace membres',
      short_name: 'ACBT Membres',
      description: "Outils et documents des pilotes de l'aéroclub de Beauvais-Tillé, même sans réseau.",
      lang: 'fr',
      start_url: url('/membre/'),
      scope: url('/membre/'),
      display: 'standalone',
      orientation: 'any',
      background_color: '#eef1f4',
      // Android : la barre système du bas (gestes) prend la couleur du manifeste → blanc, comme la barre d'onglets.
      // La barre du haut reste marine grâce aux balises theme-color de la page.
      theme_color: '#ffffff',
      icons: [
        { src: url('/icones/acbt-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: url('/icones/acbt-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: url('/icones/acbt-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      // Route .gpx venue d'une autre appli (SDVFR, SkyDemon…) → ouverte dans Préparation des vols (/membre/perfs/).
      // « Partager » : Android (le fichier passe par le service worker, voir sw-membre.js).
      share_target: {
        action: url('/membre/perfs/partage-gpx'),
        method: 'POST',
        enctype: 'multipart/form-data',
        params: {
          title: 'title',
          text: 'text',
          files: [{ name: 'gpx', accept: ['application/gpx+xml', '.gpx', 'application/xml', 'text/xml', 'application/octet-stream'] }],
        },
      },
      // « Ouvrir avec » : ordinateur (Chrome, Edge), une fois l'appli installée.
      file_handlers: [{ action: url('/membre/perfs/'), accept: { 'application/gpx+xml': ['.gpx'] } }],
    }),
    { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' } },
  );
