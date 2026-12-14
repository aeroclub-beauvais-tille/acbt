/* Appli installée sur iPhone (iOS 26) : chaque nouvelle page ajoutée à l'historique fait revenir le dégradé
   flou sous la barre d'état, jusqu'à la fermeture de l'appli. Entre les pages de l'appli (/membre/…, Perfs
   compris, hors documents et fichiers), on remplace donc la page au lieu d'en empiler une : l'historique ne
   grandit pas, et chaque flèche ‹ ramène à sa page par son lien. Rien ne change ailleurs (Android, Safari, PC). */
(function () {
  if (navigator.standalone !== true) return;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    try {
      var u = new URL(a.href, location.href);
      var p = u.pathname;
      if (u.origin !== location.origin || p.indexOf('/membre/') !== 0 || p.indexOf('/membre/api/') === 0) return;
      if (!/\/$/.test(p) && !/\.html$/.test(p)) return; /* documents, fichiers */
      if (p === location.pathname && u.search === location.search && u.hash) return; /* ancre dans la même page */
      e.preventDefault();
      location.replace(u.href);
    } catch (err) {}
  });
})();
