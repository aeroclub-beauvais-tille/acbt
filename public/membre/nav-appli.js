/* Appli installée sur iPhone (iOS 26) : chaque nouvelle page ajoutée à l'historique fait revenir le dégradé
   flou sous la barre d'état, jusqu'à la fermeture de l'appli. Entre les pages de l'appli (/membre/…, Perfs
   compris, hors documents et fichiers), on remplace donc la page au lieu d'en empiler une : l'historique ne
   grandit pas. Rien ne change ailleurs (Android, Safari, PC). */
(function () {
  if (navigator.standalone !== true) return;
  /* Les pages se remplaçant, l'appli tient sa propre liste des pages vues : les retours (flèche ‹, logo des
     pages, glisser depuis le bord) ramènent à la dernière page vue, et non à l'adresse fixe de leur lien. */
  var PILE = 'acbt-pages-vues';
  function pile() { try { return JSON.parse(sessionStorage.getItem(PILE) || '[]'); } catch (err) { return []; } }
  function ranger(l) { try { sessionStorage.setItem(PILE, JSON.stringify(l.slice(-20))); } catch (err) {} }
  function sansAncre(h) { return h.split('#')[0]; }
  /* Page actuelle : adresse avec l'onglet ouvert (l'adresse ne suit plus les onglets dans l'appli iPhone)
     et position dans la page, pour y revenir au même endroit. */
  function ici(lien) {
    var u = location.href.split('#')[0], ong = document.querySelector('.tabbar button[aria-selected="true"]');
    if (ong && ong.dataset.onglet) {
      var h = ong.dataset.onglet;
      if (h === 'compte' && lien && lien.closest('[data-admin]')) h = 'compte/admin';
      u += '#' + h;
    } else if (location.hash) u += location.hash;
    return { u: u, y: Math.round(scrollY) };
  }
  /* Arrivée par un retour : même position qu'en partant (après les « retour en haut » des pages) */
  try {
    var pos = JSON.parse(sessionStorage.getItem('acbt-position') || 'null');
    sessionStorage.removeItem('acbt-position');
    if (pos && pos.u === location.href) addEventListener('load', function () { setTimeout(function () { scrollTo(0, pos.y); }, 80); }, { once: true });
  } catch (err) {}
  /* Revenir à la dernière page vue ; faux s'il n'y en a pas (le lien de la page sert alors). */
  window.acbtRetour = function () {
    var l = pile(), here = sansAncre(location.href);
    while (l.length && sansAncre(l[l.length - 1].u) === here) l.pop();
    if (!l.length) { ranger(l); return false; }
    var c = l.pop(); ranger(l);
    try { sessionStorage.setItem('acbt-position', JSON.stringify(c)); } catch (err) {}
    location.replace(c.u); return true;
  };
  var RETOURS = ['#cp-retour', '[data-a="fermer"]', 'a.back', 'a.bm-marque[href]', 'a.brand-wrap[href]', 'a.perfs-retour[href]', 'a.retour[href]'];
  var LIENS_RETOUR = 'a.back, a.bm-marque, a.brand-wrap, a.perfs-retour, a.retour';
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
      if (a.matches(LIENS_RETOUR) && window.acbtRetour()) return;
      var l = pile(); l.push(ici(a)); ranger(l);
      location.replace(u.href);
    } catch (err) {}
  });

  /* Le glisser depuis le bord gauche d'iOS n'a plus de page où revenir : l'appli fait le geste elle-même,
     comme la flèche ‹ (ou le logo) de la page. */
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
