// Boot, canvas scaling, fixed-step loop, camera and scene composition.
(function (MB) {
  'use strict';
  const VW = MB.VW, VH = MB.VH;       // screen (canvas / HUD) size
  const W = MB.W, H = MB.H, TAU = Math.PI * 2; // world size
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const ui = document.getElementById('ui');
  MB.view = { scale: 1, cssW: VW, cssH: VH, left: 0, top: 0 };
  // Camera: world point at the screen centre + zoom (screen px per world unit).
  const cam = { cx: W / 2, cy: H / 2, zoom: VW / W };

  // Render at device resolution so artwork stays crisp at any window size.
  function resize() {
    // Fit inside the safe area (notches, rounded corners, home indicator) on phones.
    const ins = MB.Mobile ? MB.Mobile.insets() : { top: 0, right: 0, bottom: 0, left: 0 };
    const vw = window.innerWidth, vh = window.innerHeight;
    const aw = Math.max(100, vw - ins.left - ins.right), ah = Math.max(60, vh - ins.top - ins.bottom);
    const cssW = Math.min(aw, ah * VW / VH), cssH = cssW * VH / VW;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.max(0.5, cssW * dpr / VW);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    canvas.width = Math.round(VW * scale); canvas.height = Math.round(VH * scale);
    const left = ins.left + (aw - cssW) / 2, top = ins.top + (ah - cssH) / 2;
    canvas.style.left = left + 'px'; canvas.style.top = top + 'px';
    Object.assign(ui.style, { left: left + 'px', top: top + 'px', width: cssW + 'px', height: cssH + 'px' });
    ui.style.setProperty('--u', (cssW / VW) + 'px');
    MB.view = { scale, cssW, cssH, left, top };
    MB.World.invalidate();
  }
  window.addEventListener('resize', resize);
  // Moving the window to a screen with a different pixel density does not fire 'resize'.
  (function watchDpr() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    const on = () => { resize(); watchDpr(); };
    if (mq.addEventListener) mq.addEventListener('change', on, { once: true });
  })();

  // ------------------------------------------------------------------ pointer (HUD cards)
  function toLogical(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * VW / r.width, y: (e.clientY - r.top) * VH / r.height }; }
  canvas.addEventListener('pointermove', e => { const p = toLogical(e); const over = MB.HUD.pointer(p.x, p.y, false, MB.Game); canvas.style.cursor = over ? 'pointer' : 'default'; });
  canvas.addEventListener('pointerleave', () => { MB.HUD.pointer(-99, -99, false, MB.Game); canvas.style.cursor = 'default'; });
  canvas.addEventListener('pointerdown', e => {
    if (MB.Input.getContext() !== 'game') return;
    const p = toLogical(e); MB.HUD.pointer(p.x, p.y, true, MB.Game);
  });

  // ------------------------------------------------------------------ camera
  const Z_MIN = Math.max(VW / W, VH / H); // fully zoomed out = the whole arena
  const Z_MAX = 1.35;                      // closest zoom when fighters are side by side
  const HUD_TOP = 192;                     // screen px covered by health panels / weapon cards
  function clampCam(cx, cy, z) {
    const hw = VW / 2 / z, hh = VH / 2 / z;
    return [Math.max(hw, Math.min(W - hw, cx)), Math.max(hh, Math.min(H - hh, cy))];
  }
  function updateCamera(G, snap) {
    let tz, tcx, tcy;
    if (G.mode === 'demo') {
      // Menu backdrop: fixed framing of the idle fighters beside the menus.
      tz = 1; tcx = W / 2; tcy = (MB.World.map ? MB.World.map.groundY : H - 70) - 212;
    } else if (!MB.Settings.get().cameraMotion || G.phase === 'intro') {
      tz = Z_MIN; tcx = W / 2; tcy = H / 2;
    } else {
      // Frame both fighters (and any shot in flight); zoom in when they are close.
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
      for (const p of G.players) if (p.y < H) { add(p.x - 150, p.y - 60); add(p.x + p.w + 150, p.y + p.h + 70); }
      for (const b of MB.Combat.projectiles) if (b.y > -80 && b.y < H && b.x > -40 && b.x < W + 40) { add(b.x - 90, b.y - 70); add(b.x + 90, b.y + 70); }
      for (const w of MB.Hazards.warnings) { add(w.x - 60, w.y - 80); add(w.x + 60, w.y + 30); }
      if (!isFinite(x0)) { x0 = 0; x1 = W; y0 = 0; y1 = H; }
      // On phones, keep the fighters clear of the thumbs at the bottom of the screen.
      const BOT = 10 + (MB.Touch ? MB.Touch.reserveBottom() : 0);
      tz = Math.max(Z_MIN, Math.min(Z_MAX, VW / (x1 - x0), (VH - BOT - HUD_TOP) / (y1 - y0)));
      tcx = (x0 + x1) / 2;
      // Put the framed box in the screen area below the HUD.
      tcy = (y0 + y1) / 2 - ((HUD_TOP + VH - BOT) / 2 - VH / 2) / tz;
    }
    [tcx, tcy] = clampCam(tcx, tcy, tz);
    if (snap) { cam.zoom = tz; cam.cx = tcx; cam.cy = tcy; return; }
    // Smooth, with zoom eased in log space so in/out feel equally gentle.
    cam.zoom = Math.exp(Math.log(cam.zoom) + (Math.log(tz) - Math.log(cam.zoom)) * 0.045);
    cam.cx += (tcx - cam.cx) * 0.07; cam.cy += (tcy - cam.cy) * 0.07;
    [cam.cx, cam.cy] = clampCam(cam.cx, cam.cy, cam.zoom);
  }
  MB.Camera = {
    view() { const hw = VW / 2 / cam.zoom, hh = VH / 2 / cam.zoom; return { x0: cam.cx - hw, x1: cam.cx + hw, y0: cam.cy - hh, y1: cam.cy + hh, zoom: cam.zoom }; },
    toScreen(x, y) { return { x: (x - cam.cx) * cam.zoom + VW / 2, y: (y - cam.cy) * cam.zoom + VH / 2 }; },
    snap() { updateCamera(MB.Game, true); }
  };

  // Arrow at the screen edge pointing at shots that are outside the view.
  function offscreenMarkers() {
    for (const b of MB.Combat.projectiles) {
      const sp = MB.Camera.toScreen(b.x, b.y);
      if (sp.x >= 0 && sp.x <= VW && sp.y >= HUD_TOP * 0.2 && sp.y <= VH) continue;
      const x = Math.max(16, Math.min(VW - 16, sp.x)), y = Math.max(16, Math.min(VH - 16, sp.y));
      const a = Math.atan2(sp.y - y, sp.x - x) || -Math.PI / 2;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ scene pieces
  function contactShadow(p) {
    if (p.y > H) return;
    const cx = p.x + p.w / 2, feet = p.y + p.h;
    const top = MB.Physics.surfaceBelow(cx, feet - 2, MB.World.solids);
    if (top === null) return;
    const hgt = Math.max(0, top - feet), k = Math.max(0.25, 1 - hgt / 160);
    ctx.save(); ctx.globalAlpha = 0.3 * k; ctx.fillStyle = '#14263a';
    ctx.beginPath(); ctx.ellipse(cx, top + 1, 22 * k, 4.6 * k, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.18 * k; ctx.beginPath(); ctx.ellipse(cx, top + 1, 12 * k, 2.6 * k, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawPickup(it) {
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2 + Math.sin(it.bob) * 2.5;
    const pop = Math.min(1, it.born / 14);
    ctx.save(); ctx.translate(cx, cy); ctx.scale(pop, pop);
    ctx.globalAlpha = 0.22; ctx.fillStyle = MB.PICKUP_TYPES[it.type].color;
    ctx.beginPath(); ctx.arc(0, 0, 15 + Math.sin(it.bob * 2) * 1.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';
    if (it.type === 'health') {
      ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 9); ctx.bezierCurveTo(-4, 5, -13, -1, -10, -7); ctx.bezierCurveTo(-8, -12, -2, -11, 0, -6); ctx.bezierCurveTo(4, -12, 10, -11, 11, -6); ctx.bezierCurveTo(13, -1, 4, 6, 0, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff1f2'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-4.5, -1.5); ctx.lineTo(4.5, -1.5); ctx.moveTo(0, -6); ctx.lineTo(0, 3); ctx.stroke();
    } else if (it.type === 'ammo') {
      ctx.fillStyle = '#d99a25'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.roundRect(-11, -6, 22, 15, 2.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f6c453'; ctx.beginPath(); ctx.roundRect(-12, -10, 24, 5, 2); ctx.fill(); ctx.stroke();
      for (const bx of [-5.5, 0, 5.5]) { ctx.fillStyle = '#e8edf3'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx - 2, -2); ctx.lineTo(bx - 2, 5); ctx.lineTo(bx + 2, 5); ctx.lineTo(bx + 2, -2); ctx.lineTo(bx, -5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#38bdf8'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, -8); ctx.lineTo(8, 3); ctx.quadraticCurveTo(5, 9, 0, 12); ctx.quadraticCurveTo(-5, 9, -8, 3); ctx.lineTo(-10, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#e0f7ff'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-1, 4); ctx.lineTo(5, -4); ctx.stroke();
    }
    ctx.globalAlpha = 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-4, -6, 3, 1.6, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawProjectile(b) {
    ctx.save(); ctx.translate(b.x, b.y);
    if (b.kind === 'banana' || b.kind === 'bananalet') {
      ctx.rotate((b.spin || 0) + b.age * 0.25);
      const s = b.kind === 'banana' ? 1.5 : 1;
      ctx.scale(s, s);
      ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#142238'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, -3); ctx.quadraticCurveTo(0, 6, 8, -3); ctx.quadraticCurveTo(0, 2, -8, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7a5530'; ctx.fillRect(7, -5, 3, 3);
      if (b.kind === 'banana') { ctx.rotate(1.2); ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.moveTo(-7, -2); ctx.quadraticCurveTo(0, 6, 7, -2); ctx.quadraticCurveTo(0, 2, -7, -2); ctx.fill(); ctx.stroke(); }
    } else if (b.kind === 'bamboo') {
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = '#6cbf2c'; ctx.strokeStyle = '#142238'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(-30, -2.5, 30, 5, 2.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8eef6'; ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(10, 0); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#2e6a14'; ctx.beginPath(); ctx.moveTo(-20, -2.5); ctx.lineTo(-20, 2.5); ctx.moveTo(-10, -2.5); ctx.lineTo(-10, 2.5); ctx.stroke();
    } else if (b.kind === 'shell') {
      ctx.rotate(b.age * 0.2);
      const g = ctx.createRadialGradient(-3, -3, 2, 0, 0, 11); g.addColorStop(0, '#f0c27a'); g.addColorStop(1, '#7a4a1c');
      ctx.fillStyle = g; ctx.strokeStyle = '#3a2008'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6e4318'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4); ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); } ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.stroke();
    } else if (b.kind === 'quake') {
      // Rolling shockwave: a dust wall with rocks and a bright crack line.
      const dir = Math.sign(b.vx) || 1, t = b.age;
      ctx.translate(0, 0);
      for (let k = 0; k < 4; k++) { ctx.fillStyle = ['rgba(201,167,122,.85)', 'rgba(170,135,95,.8)', 'rgba(230,205,160,.75)', 'rgba(140,110,80,.8)'][k]; ctx.beginPath(); ctx.arc(-dir * k * 7, -10 - k * 4 - Math.sin(t * 0.5 + k) * 3, 12 - k * 1.5, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#7a5a40'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(dir * 4 - k * dir * 6, -26 - ((t * 3 + k * 9) % 18), 2.5, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = '#ffe36e'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-dir * 34, 0); ctx.lineTo(-dir * 24, -3); ctx.lineTo(-dir * 14, 1); ctx.lineTo(0, -2); ctx.stroke();
    } else if (b.kind === 'feather') {
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = ['#c79bff', '#f2eef8', '#ff9ad5', '#9fe8ff'][Math.abs(b.rs) % 4]; ctx.strokeStyle = '#142238'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.quadraticCurveTo(0, -4, -9, 0); ctx.quadraticCurveTo(0, 4, 8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-11, 0); ctx.stroke();
    } else if (b.kind === 'boomerang') {
      const img = MB.Assets.image(b.weapon.held.src);
      ctx.rotate(b.spin || 0);
      if (MB.Assets.ready(img)) ctx.drawImage(img, -12, -12, 24, 24);
    } else if (b.kind === 'meteor') {
      ctx.rotate(performance.now() / 120);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 16); g.addColorStop(0, 'rgba(255,220,120,.9)'); g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a3236'; ctx.strokeStyle = '#1a0c0e'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-3, -8); ctx.lineTo(6, -6); ctx.lineTo(9, 2); ctx.lineTo(3, 8); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ff7a1f'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-4, -1); ctx.lineTo(1, 2); ctx.lineTo(5, -2); ctx.stroke();
    } else if (b.kind === 'rocket') {
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.lineJoin = 'round'; ctx.strokeStyle = '#13213a'; ctx.lineWidth = 1.8;
      ctx.fillStyle = '#e94b3c'; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-12, -7); ctx.lineTo(-5, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(-12, 7); ctx.lineTo(-5, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2f5fa'; ctx.beginPath(); ctx.roundRect(-10, -3.6, 15, 7.2, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ef3b33'; ctx.beginPath(); ctx.moveTo(4, -3.6); ctx.quadraticCurveTo(11, -2, 12, 0); ctx.quadraticCurveTo(11, 2, 4, 3.6); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (b.kind === 'grenade') {
      const img = MB.Assets.image(MB.WEAPONS[1].held.src);
      ctx.rotate(b.spin || 0);
      if (MB.Assets.ready(img)) ctx.drawImage(img, -8, -10, 16, 17.6);
      // Fuse blink speeds up near detonation.
      const left = b.fuse - b.age, blink = left < 50 ? (Math.floor(b.age / 3) % 2) : (Math.floor(b.age / 10) % 2);
      if (blink) { ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(0, -8, 2.2, 0, TAU); ctx.fill(); }
    } else if (b.kind !== 'burst') {
      // Thrown specials: their held art, spinning (crazy ball squashes on bounces).
      const w = MB.WEAPONS[b.weaponIndex], img = MB.Assets.image(w.held.src);
      if (b.kind === 'crazy') { const a = Math.atan2(b.vy, b.vx), q = b.squash || 0; ctx.rotate(a); ctx.scale(1 + q * 0.35, 1 - q * 0.3); ctx.rotate(-a); }
      ctx.rotate(b.spin || 0);
      const s = b.kind === 'crazy' ? 16 : 17;
      if (MB.Assets.ready(img)) ctx.drawImage(img, -s / 2, -s * w.held.vb[1] / w.held.vb[0] * 0.55, s, s * w.held.vb[1] / w.held.vb[0]);
      if (b.kind === 'crazy' && b.fuse) { const left = b.fuse - b.age; if (left < 60 && Math.floor(b.age / 4) % 2) { ctx.fillStyle = 'rgba(255,60,60,.55)'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill(); } }
    } else {
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(-16, 0, 4, 0); g.addColorStop(0, 'rgba(255,200,60,0)'); g.addColorStop(1, 'rgba(255,240,150,1)');
      ctx.fillStyle = g; ctx.fillRect(-16, -1.6, 20, 3.2);
      ctx.fillStyle = '#fff6c4'; ctx.beginPath(); ctx.arc(3, 0, 2.4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawShield(p) {
    if (p.shieldHits <= 0 || p.hp <= 0) return;
    const t = performance.now() / 1000, cx = p.x + p.w / 2, cy = p.y + p.h / 2 - 4;
    ctx.save(); ctx.globalAlpha = 0.22 + Math.sin(t * 3) * 0.06;
    const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, 46); g.addColorStop(0, 'rgba(120,220,255,0)'); g.addColorStop(1, 'rgba(120,220,255,.9)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 40, 48, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.55; ctx.strokeStyle = '#bff1ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, cy, 40, 48, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawScene(G, realDt) {
    const sc = MB.view.scale;
    ctx.setTransform(sc, 0, 0, sc, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    // Camera: shake + gentle zoom/pan around the action.
    const sh = MB.FX.shakeOffset(performance.now());
    ctx.save();
    ctx.translate(VW / 2 + sh.x, VH / 2 + sh.y); ctx.rotate(sh.r); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.cx, -cam.cy);
    MB.World.drawBack(ctx, { x: cam.cx - W / 2, y: cam.cy - H / 2 });
    MB.World.drawTerrain(ctx);
    MB.World.drawProps(ctx);
    for (const it of G.pickups) drawPickup(it);
    MB.Hazards.drawFires(ctx);
    MB.Hazards.drawWarnings(ctx);
    for (const p of G.players) contactShadow(p);
    // Inactive player first, so the active fighter is always on top.
    const order = G.players.slice().sort((a, b) => (a.id === G.activeId) - (b.id === G.activeId));
    for (const p of order) {
      if (p.y > H + 60) continue;
      MB.Rig.animate(p, realDt);
      if ((p.specialArmed || p.meter >= MB.SPECIAL_METER.max) && p.hp > 0 && G.mode !== 'demo') {
        const t = performance.now() / 1000, cx = p.x + p.w / 2, cy = p.y + p.h / 2 - 6, k = p.specialArmed ? 1 : 0.45;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 52); g.addColorStop(0, 'rgba(255,220,90,' + (0.35 * k) + ')'); g.addColorStop(1, 'rgba(255,120,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 52 + Math.sin(t * 6) * 4, 0, TAU); ctx.fill();
        ctx.restore();
        if (Math.random() < 0.25 * k) MB.FX.burst(cx + (Math.random() - 0.5) * p.w, p.y + Math.random() * p.h, { kind: 'star', count: 1, colors: ['#ffe36e', '#ffffff', '#ff9ad5'], speed: 0.6, life: 26, size: 2.5, gravity: -0.03 });
      }
      const blink = p.invuln > 0 && Math.floor(p.invuln / 90) % 2 === 0;
      MB.Rig.drawCharacter(ctx, p, blink ? { alpha: 0.45 } : {});
      if (p.flash > 0) MB.Rig.drawFlash(ctx, p, Math.min(1, p.flash) * 0.85);
      drawShield(p);
      MB.Hazards.drawStatus(ctx, p);
    }
    for (const b of MB.Combat.projectiles) drawProjectile(b);
    MB.Hazards.drawSwarms(ctx);
    MB.FX.draw(ctx);
    MB.World.drawFront(ctx);
    if (G.mode !== 'demo') { MB.HUD.trajectory(ctx, G); MB.HUD.worldOverlays(ctx, G); }
    MB.FX.drawTexts(ctx);
    ctx.restore();
    // Screen-space HUD
    if (G.mode !== 'demo') offscreenMarkers();
    MB.HUD.draw(ctx, G);
    if (G.paused) { ctx.fillStyle = 'rgba(8,14,28,.35)'; ctx.fillRect(0, 0, VW, VH); }
  }

  // ------------------------------------------------------------------ loop
  let last = 0, acc = 0;
  function frame(t) {
    const dt = last ? Math.min(100, t - last) : 16.7;
    last = t;
    const G = MB.Game;
    if (!G.paused) {
      acc += dt;
      let steps = 0;
      while (acc >= MB.STEP_MS && steps < 5) {
        acc -= MB.STEP_MS; steps++;
        if (MB.FX.consumeHitstop()) continue; // brief freeze on big hits
        if (G.mode === 'demo') G.stepDemo(); else G.step();
        MB.FX.update(MB.World.solids);
        MB.World.update();
      }
      if (steps >= 5) acc = 0;
    }
    updateCamera(G);
    MB.Arsenal.update();
    MB.Touch.update();
    drawScene(G, G.paused ? 0 : dt);
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    MB.Assets.preloadAll();
    MB.Arsenal.build(); MB.Screens.build(); MB.Touch.build(); MB.Mobile.build();
    MB.Game.startDemo('meadow');
    resize();
    MB.Screens.go('title');
    MB.Camera.snap();
    requestAnimationFrame(frame);
    const loading = document.getElementById('loading');
    MB.Assets.whenLoaded(() => { if (loading) loading.classList.add('done'); });
    // Fonts may arrive after the first paint; rebuild cached text-free layers is unnecessary.
  }
  boot();
  MB.debug = { cam, canvas, updateCamera, drawScene: (dt) => { updateCamera(MB.Game); drawScene(MB.Game, dt || 16.7); } };
})(window.MB);
