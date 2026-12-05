// Secours du « Partager » .gpx (voir sw-membre.js) : si le service worker n'a pas pris la main,
// on ouvre simplement Préparation des vols au lieu d'une page d'erreur.
export const onRequest = ({ request }) => Response.redirect(new URL('/membre/perfs/', request.url).href, 303);
