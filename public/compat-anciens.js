/* Anciens iPad / iPhone (iOS 12 à 15) : quelques fonctions récentes du navigateur que nos pages utilisent,
   ajoutées seulement quand elles manquent. Écrit en JavaScript ancien exprès (ce fichier n'est pas recompilé). */
(function () {
  if (typeof window.structuredClone !== 'function') {
    window.structuredClone = function (v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
  }
  if (!Object.fromEntries) {
    Object.fromEntries = function (it) {
      var o = {};
      Array.from(it, function (p) { o[p[0]] = p[1]; });
      return o;
    };
  }
  var remplacer = function () {
    while (this.lastChild) this.removeChild(this.lastChild);
    if (arguments.length) this.append.apply(this, arguments);
  };
  [window.Element, window.Document, window.DocumentFragment].forEach(function (C) {
    if (C && C.prototype && !C.prototype.replaceChildren) C.prototype.replaceChildren = remplacer;
  });
  if (!String.prototype.matchAll) {
    String.prototype.matchAll = function (re) {
      var r = new RegExp(re, re.flags.indexOf('g') < 0 ? re.flags + 'g' : re.flags), out = [], m;
      while ((m = r.exec(this)) !== null) { out.push(m); if (m[0] === '') r.lastIndex++; }
      return out[Symbol.iterator]();
    };
  }
  if (typeof window.queueMicrotask !== 'function') {
    window.queueMicrotask = function (f) { Promise.resolve().then(f); };
  }
  if (typeof window.globalThis === 'undefined') window.globalThis = window;
})();
