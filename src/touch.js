// Mobile touch controls (mobile branch). They feed the same action system as the keyboard,
// so gameplay code does not know whether a press came from a key or a thumb.
//
//   Left thumb  : virtual joystick — left/right run, push down to crouch / drop through,
//                 flick up to jump.
//   Right thumb : drag anywhere on the right side to aim (up = higher, either facing),
//                 FIRE, JUMP, ◀ weapon ▶, ★ special, ☰ arsenal, II pause.
//
// Every control tracks its own pointerId with pointer capture, so several fingers can act at
// once (run + aim, run + jump, aim + fire) without stealing each other's touches.
(function (MB) {
  'use strict';
  const AIM_MIN = -10, AIM_MAX = 85;   // same limits the game step clamps to
  let root, enabled = false, active = false;
  let joy, knob, aimZone, dial, dialNeedle, dialText, aimHint, wpnName, specialBtn, fireBtn;
  const st = { joyId: null, jx: 0, jy: 0, held: { left: false, right: false, down: false }, upArmed: true, aimId: null, aimY: 0 };

  function el(tag, cls, html, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    (parent || root).appendChild(e);
    return e;
  }
  const thumbUnit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t')) || 1;

  // ------------------------------------------------------------------ buttons
  // Hold-style button: down/up map straight onto the input action.
  function button(cls, html, action, label) {
    const b = el('button', 'tb ' + cls, html);
    b.type = 'button'; b.setAttribute('aria-label', label || action);
    let pid = null;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (pid !== null) return;
      pid = e.pointerId; try { b.setPointerCapture(pid); } catch (err) { /* synthetic events */ }
      b.classList.add('down');
      if (navigator.vibrate && MB.Settings.get().haptics !== false) try { navigator.vibrate(8); } catch (err) { /* ignore */ }
      if (typeof action === 'function') action(); else MB.Input.setVirtual(action, true);
    };
    const up = (e) => {
      if (e.pointerId !== pid) return;
      pid = null; b.classList.remove('down');
      if (typeof action !== 'function') MB.Input.setVirtual(action, false);
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    return b;
  }

  // ------------------------------------------------------------------ joystick
  function setHeld(action, on) {
    if (st.held[action] === on) return;
    st.held[action] = on;
    MB.Input.setVirtual(action, on);
  }
  function joyApply() {
    const nx = st.jx, ny = st.jy, mag = Math.hypot(nx, ny);
    const dead = 0.26;
    setHeld('left', mag > dead && nx < -dead);
    setHeld('right', mag > dead && nx > dead);
    // Push mostly downward to crouch / drop through a floating island.
    setHeld('down', ny > 0.55 && Math.abs(nx) < ny * 1.2);
    // Flick up to jump (holding up keeps the jump high, like holding ↑).
    if (ny < -0.62 && st.upArmed) { st.upArmed = false; MB.Input.setVirtual('jump', true); }
    else if (ny > -0.42 && !st.upArmed) { st.upArmed = true; MB.Input.setVirtual('jump', false); }
  }
  function joyMove(e) {
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width * 0.36;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    st.jx = dx / R; st.jy = dy / R;
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    joyApply();
  }
  function joyRelease() {
    st.joyId = null; st.jx = st.jy = 0;
    knob.style.transform = 'translate(0px,0px)';
    joy.classList.remove('live');
    setHeld('left', false); setHeld('right', false); setHeld('down', false);
    if (!st.upArmed) { st.upArmed = true; MB.Input.setVirtual('jump', false); }
  }
  function buildJoystick() {
    const zone = el('div', 'joy-zone');
    joy = el('div', 'joy', '<span class="joy-arrow l">◀</span><span class="joy-arrow r">▶</span><span class="joy-arrow u">▲</span><span class="joy-arrow d">▼</span>', zone);
    knob = el('div', 'joy-knob', '', joy);
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (st.joyId !== null) return;
      st.joyId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      joy.classList.add('live'); joyMove(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === st.joyId) { e.preventDefault(); joyMove(e); } });
    const end = (e) => { if (e.pointerId === st.joyId) joyRelease(); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  }

  // ------------------------------------------------------------------ aim pad
  function buildAimPad() {
    aimZone = el('div', 'aim-zone');
    aimHint = el('div', 'aim-hint', '<b>↕</b> DRAG TO AIM', aimZone);
    dial = el('div', 'aim-dial',
      '<svg viewBox="-60 -60 120 120" aria-hidden="true">' +
      '<path class="arc" d="' + arcPath(48) + '"/>' +
      '<line class="zero" x1="0" y1="0" x2="54" y2="0"/>' +
      '<g class="needle"><line x1="0" y1="0" x2="50" y2="0"/><circle cx="50" cy="0" r="6"/></g>' +
      '<circle class="hub" cx="0" cy="0" r="5"/></svg><div class="aim-deg">25°</div>', aimZone);
    dialNeedle = dial.querySelector('.needle'); dialText = dial.querySelector('.aim-deg');
    aimZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (st.aimId !== null) return;
      st.aimId = e.pointerId; st.aimY = e.clientY;
      try { aimZone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      aimZone.classList.add('live'); placeDial(e);
    });
    aimZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== st.aimId) return;
      e.preventDefault();
      // Full aim range (95°) over ~55% of the screen height: fast sweeps, fine nudges.
      const degPerPx = (AIM_MAX - AIM_MIN) / (window.innerHeight * 0.55);
      const dy = st.aimY - e.clientY; st.aimY = e.clientY;
      if (dy) { MB.Input.addAim(dy * degPerPx); st.aimUsed = (st.aimUsed || 0) + Math.abs(dy); if (st.aimUsed > 300) aimZone.classList.add('learned'); }
      placeDial(e);
    });
    const end = (e) => { if (e.pointerId !== st.aimId) return; st.aimId = null; aimZone.classList.remove('live'); dial.style.left = dial.style.top = ''; };
    aimZone.addEventListener('pointerup', end); aimZone.addEventListener('pointercancel', end); aimZone.addEventListener('lostpointercapture', end);
  }
  // Arc from AIM_MIN to AIM_MAX (screen y is down, so angles are negated).
  function arcPath(r) {
    const a0 = -AIM_MIN * Math.PI / 180, a1 = -AIM_MAX * Math.PI / 180;
    return 'M' + (r * Math.cos(a0)).toFixed(1) + ' ' + (r * Math.sin(a0)).toFixed(1) + ' A' + r + ' ' + r + ' 0 0 0 ' + (r * Math.cos(a1)).toFixed(1) + ' ' + (r * Math.sin(a1)).toFixed(1);
  }
  // While dragging, the dial floats beside the finger (offset so the thumb never covers it).
  function placeDial(e) {
    const r = aimZone.getBoundingClientRect(), t = thumbUnit();
    const x = Math.max(70 * t, Math.min(r.width - 10 * t, e.clientX - r.left - 85 * t));
    const y = Math.max(60 * t, Math.min(r.height - 60 * t, e.clientY - r.top));
    dial.style.left = x + 'px'; dial.style.top = y + 'px';
  }

  // ------------------------------------------------------------------ build / state
  function build() {
    root = document.getElementById('touch');
    buildJoystick();
    buildAimPad();
    button('t-jump', '<span>▲</span><small>JUMP</small>', 'jump', 'jump');
    fireBtn = button('t-fire', '<span>FIRE</span>', 'fire', 'fire');
    const sw = el('div', 't-wpn');
    const prev = button('t-prev', '◀', 'prevWeapon', 'previous weapon'); sw.appendChild(prev);
    wpnName = el('div', 't-wpn-name', 'ROCKET', sw);
    wpnName.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); MB.Input.setVirtual('arsenal', true); });
    const next = button('t-next', '▶', 'nextWeapon', 'next weapon'); sw.appendChild(next);
    specialBtn = button('t-special', '<span>★</span>', 'special', 'special attack');
    button('t-arsenal', '☰', 'arsenal', 'weapon arsenal');
    button('t-pause', 'II', 'pause', 'pause');
    // Long-press on the canvas would otherwise open callouts / context menus.
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    refresh();
  }
  function isEnabled() {
    const mode = MB.Settings.get().touch;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return mode === 'on' || (mode === 'auto' && coarse);
  }
  function refresh() {
    if (!root) return;
    enabled = isEnabled();
    root.classList.toggle('enabled', enabled);
    document.body.classList.toggle('touchui', enabled);
  }
  // Called every frame: show controls in play, mirror the active fighter's state.
  let lastSig = '';
  function update() {
    if (!root) return;
    const G = MB.Game;
    const nowActive = enabled && MB.Input.getContext() === 'game' && G.mode !== 'demo';
    if (nowActive !== active) {
      active = nowActive; root.classList.toggle('active', active);
      if (!active) { if (st.joyId !== null) joyRelease(); st.aimId = null; aimZone.classList.remove('live'); }
    }
    if (!active) return;
    // Keep the aim pad below the weapon decks (logical y ≈ 215) so card taps still reach the canvas.
    const v = MB.view, padTop = Math.round(v.top + 215 * v.cssW / MB.VW);
    if (padTop !== st.padTop) { st.padTop = padTop; aimZone.style.top = padTop + 'px'; ghostEls = null; }
    ghosting(G);
    const p = G.active && G.active();
    const mine = !!(p && !p.isCPU && G.phase === 'turn' && p.hp > 0);
    const aim = p ? p.aim : 0, facing = p ? p.facing : 1;
    const w = p ? (p.specialArmed ? MB.SPECIALS[p.charId] : MB.WEAPONS[p.weaponIndex]) : null;
    const meter = p ? Math.min(1, p.meter / MB.SPECIAL_METER.max) : 0;
    const sig = [mine, Math.round(aim), facing, w && w.name, p && p.specialArmed, Math.round(meter * 50), p && p.id, p && p.ammo[p.weaponIndex]].join('|');
    if (sig === lastSig) return;
    lastSig = sig;
    root.classList.toggle('waiting', !mine);
    if (p) root.dataset.player = p.id;
    // Needle: up = higher aim; mirrored when the fighter faces left so it points the way they shoot.
    dialNeedle.setAttribute('transform', 'rotate(' + (-aim).toFixed(1) + ')');
    dial.querySelector('svg').style.transform = facing < 0 ? 'scaleX(-1)' : '';
    dialText.textContent = Math.round(aim) + '°';
    if (w) {
      const ammo = p.specialArmed ? '★' : '×' + p.ammo[p.weaponIndex];
      wpnName.innerHTML = '<span>' + (w.short || w.name).toUpperCase() + '</span><small>' + ammo + '</small>';
    }
    specialBtn.style.setProperty('--meter', (meter * 360).toFixed(0) + 'deg');
    specialBtn.classList.toggle('ready', meter >= 1);
    specialBtn.classList.toggle('armed', !!(p && p.specialArmed));
    fireBtn.classList.toggle('armed', !!(p && p.specialArmed));
  }
  // Controls turn see-through while a fighter stands behind them, so nobody is ever hidden
  // under a thumb button (fighters near the arena edges sit in the screen corners when the
  // camera is fully zoomed out).
  let ghostEls = null;
  function ghosting(G) {
    if (!ghostEls) ghostEls = [joy, fireBtn, specialBtn].concat(Array.from(root.querySelectorAll('.t-jump, .t-wpn, .t-arsenal, .t-pause')));
    const v = MB.view, k = v.cssW / MB.VW, pad = 6;
    const boxes = [];
    for (const q of G.players) {
      if (q.y > MB.H) continue;
      const a = MB.Camera.toScreen(q.x, q.y - 14), b = MB.Camera.toScreen(q.x + q.w, q.y + q.h);
      boxes.push([v.left + a.x * k - pad, v.top + a.y * k - pad, v.left + b.x * k + pad, v.top + b.y * k + pad]);
    }
    for (const e of ghostEls) {
      const r = e.getBoundingClientRect();
      let hit = false;
      for (const bx of boxes) if (bx[0] < r.right && bx[2] > r.left && bx[1] < r.bottom && bx[3] > r.top) { hit = true; break; }
      if (e.classList.contains('ghost') !== hit) e.classList.toggle('ghost', hit);
    }
  }
  // Logical screen px the camera should keep clear at the bottom for thumbs.
  function reserveBottom() { return active ? 56 : 0; }
  MB.Touch = { build, refresh, update, reserveBottom, enabled: () => enabled, active: () => active, _state: st };
})(window.MB);
