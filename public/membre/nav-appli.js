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

  /* Le glisser depuis le bord gauche d'iOS n'a plus de page où revenir : l'appli fait le geste elle-même,
     comme la flèche ‹ (ou le logo) de la page. */
  var RETOURS = ['#cp-retour', '[data-a="fermer"]', 'a.back', 'a.bm-marque[href]', 'a.brand-wrap[href]', 'a.retour[href]'];
  function cibleRetour() {
    for (var i = 0; i < RETOURS.length; i++) {
      var els = document.querySelectorAll(RETOURS[i]);
      for (var j = 0; j < els.length; j++) if (els[j].getClientRects().length) return els[j];
    }
    return null;
  }
  var x0 = -1, y0 = 0, t0 = 0;
  document.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    x0 = e.touches.length === 1 && t.clientX < 28 ? t.clientX : -1; y0 = t.clientY; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (x0 < 0) return;
    var t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
    x0 = -1;
    if (dx > 70 && dy < dx * 0.6 && Date.now() - t0 < 800) { var c = cibleRetour(); if (c) c.click(); }
  }, { passive: true });
  document.addEventListener('touchcancel', function () { x0 = -1; }, { passive: true });
})();
