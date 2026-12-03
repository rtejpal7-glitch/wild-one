// Mobile shell (mobile branch): everything phone-specific that is not a game control.
// - Safe-area insets (notch, home indicator) exposed to the canvas fit in main.js.
// - Thumb-size unit (--t) so controls stay comfortable from small phones to tablets.
// - Landscape is the supported orientation; portrait shows a "rotate" card and pauses play.
// - Blocks browser gestures that fight the game: pinch / double-tap zoom, pull-to-refresh,
//   long-press callouts and context menus.
// - Best-effort fullscreen + landscape lock on the first tap (Android; iOS ignores it).
(function (MB) {
  'use strict';
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.documentElement.appendChild(probe);

  function insets() {
    const cs = getComputedStyle(probe);
    return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
  }
  const isTouch = () => !!(MB.Touch && MB.Touch.enabled());
  const portrait = () => window.innerHeight > window.innerWidth * 1.05;

  function layout() {
    const short = Math.min(window.innerWidth, window.innerHeight);
    // 1 thumb unit = 1 CSS px on a 390 px-tall landscape phone; scaled for small phones and tablets.
    const t = Math.max(0.78, Math.min(1.3, short / 390));
    document.documentElement.style.setProperty('--t', t.toFixed(3));
    document.body.classList.toggle('portrait', portrait());
    checkOrientation();
  }

  // ------------------------------------------------------------------ orientation
  let rotate;
  function checkOrientation() {
    if (!rotate) return;
    const show = isTouch() && portrait();
    rotate.classList.toggle('show', show);
    // Pause a running match while the phone is held upright.
    if (show && MB.Game && MB.Game.mode !== 'demo' && MB.Input.getContext() === 'game' && MB.Screens) MB.Screens.pause();
  }

  // ------------------------------------------------------------------ gestures
  function blockGestures() {
    const stop = (e) => e.preventDefault();
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(n => document.addEventListener(n, stop, { passive: false }));
    document.addEventListener('dblclick', stop, { passive: false });
    document.addEventListener('contextmenu', (e) => { if (isTouch()) e.preventDefault(); });
    // Allow native scrolling only inside panels that really scroll (help, arsenal list).
    document.addEventListener('touchmove', (e) => {
      if (e.touches.length > 1) { e.preventDefault(); return; }
      const sc = e.target.closest && e.target.closest('.panel, #arsenalGrid, .scroll');
      if (!sc || sc.scrollHeight <= sc.clientHeight + 1) e.preventDefault();
    }, { passive: false });
  }

  // ------------------------------------------------------------------ fullscreen
  let triedFs = false;
  function tryFullscreen() {
    if (triedFs || !isTouch()) return;
    triedFs = true;
    const d = document.documentElement;
    const req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!req || document.fullscreenElement) return;
    try {
      const pr = req.call(d, { navigationUI: 'hide' });
      const lock = () => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); };
      if (pr && pr.then) pr.then(lock).catch(() => {}); else lock();
    } catch (e) { /* not allowed here (iOS Safari, embedded frames) */ }
  }

  function build() {
    rotate = document.createElement('div');
    rotate.id = 'rotate';
    rotate.innerHTML = '<div class="rot-card"><div class="rot-phone"><div class="rot-screen"></div></div>' +
      '<h2>ROTATE YOUR PHONE</h2><p>Milo &amp; Bao plays in landscape.</p></div>';
    document.body.appendChild(rotate);
    blockGestures();
    window.addEventListener('pointerup', tryFullscreen, true);
    window.addEventListener('resize', layout);
    window.addEventListener('orientationchange', () => setTimeout(() => { layout(); window.dispatchEvent(new Event('resize')); }, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
    layout();
  }

  MB.Mobile = { build, insets, layout, isPortrait: portrait };
})(window.MB);
