// Asset loading: every image is created exactly once and cached here.
(function (MB) {
  'use strict';
  const cache = Object.create(null);
  let pending = 0, loaded = 0;
  const waiters = [];

  function image(src) {
    if (cache[src]) return cache[src];
    const img = new Image();
    pending++;
    const done = () => { loaded++; if (loaded >= pending) waiters.splice(0).forEach(fn => fn()); };
    img.onload = done;
    img.onerror = () => { console.warn('Asset failed to load:', src); done(); };
    img.decoding = 'async';
    img.src = src;
    cache[src] = img;
    return img;
  }
  function ready(img) { return !!(img && img.complete && img.naturalWidth > 0); }
  function whenLoaded(fn) { if (loaded >= pending) fn(); else waiters.push(fn); }
  function progress() { return pending ? loaded / pending : 1; }

  function preloadAll() {
    for (const id of MB.CHARACTER_ORDER) {
      const c = MB.CHARACTERS[id];
      for (const layer of c.layers) image(c.art + layer + '.png');
      image(c.art + 'portrait.png');
    }
    for (const w of MB.WEAPONS) { image(w.icon); image(w.ammoIcon); image(w.held.src); }
    for (const id in MB.SPECIALS) image(MB.SPECIALS[id].held.src);
    image('assets/ui/round-score-frame.svg');
  }

  MB.Assets = { image, ready, whenLoaded, progress, preloadAll };
})(window.MB);
