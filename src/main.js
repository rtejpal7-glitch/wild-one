// Boot, canvas scaling, fixed-step loop, camera and scene composition.
(function (MB) {
  'use strict';
  const W = MB.W, H = MB.H, TAU = Math.PI * 2;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const ui = document.getElementById('ui');
  MB.view = { scale: 1, cssW: W, cssH: H, left: 0, top: 0 };
  const cam = { x: 0, y: 0, zoom: 1, tx: 0, ty: 0, tz: 1 };

  // Render at device resolution so artwork stays crisp at any window size.
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const cssW = Math.min(vw, vh * W / H), cssH = cssW * H / W;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.max(0.5, cssW * dpr / W);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    const left = (vw - cssW) / 2, top = (vh - cssH) / 2;
    canvas.style.left = left + 'px'; canvas.style.top = top + 'px';
    Object.assign(ui.style, { left: left + 'px', top: top + 'px', width: cssW + 'px', height: cssH + 'px' });
    ui.style.setProperty('--u', (cssW / W) + 'px');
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
  function toLogical(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; }
  canvas.addEventListener('pointermove', e => { const p = toLogical(e); const over = MB.HUD.pointer(p.x, p.y, false, MB.Game); canvas.style.cursor = over ? 'pointer' : 'default'; });
  canvas.addEventListener('pointerleave', () => { MB.HUD.pointer(-99, -99, false, MB.Game); canvas.style.cursor = 'default'; });
  canvas.addEventListener('pointerdown', e => {
    if (MB.Input.getContext() !== 'game') return;
    const p = toLogical(e); MB.HUD.pointer(p.x, p.y, true, MB.Game);
  });

  // ------------------------------------------------------------------ camera
  function updateCamera(G) {
    const motion = MB.Settings.get().cameraMotion && G.mode !== 'demo';
    let fx = W / 2, fy = H / 2, z = 1;
    if (motion) {
      z = 1.045;
      const act = G.active();
      const proj = MB.Combat.projectiles[0];
      if (proj && proj.y > -40) { fx = proj.x; fy = proj.y; }
      else if (act && (G.phase === 'turn' || G.phase === 'intro')) { fx = act.x + act.w / 2; fy = act.y; }
      if (G.phase === 'roundOver' || G.phase === 'matchOver') z = 1.0;
    }
    // Only a small drift toward the focus, clamped so the view never leaves the arena.
    const halfW = W / 2 / z, halfH = H / 2 / z;
    cam.tx = Math.max(halfW, Math.min(W - halfW, W / 2 + (fx - W / 2) * 0.35)) - W / 2;
    cam.ty = Math.max(halfH, Math.min(H - halfH, H / 2 + (fy - H / 2) * 0.25)) - H / 2;
    cam.tz = z;
    cam.x += (cam.tx - cam.x) * 0.06; cam.y += (cam.ty - cam.y) * 0.06; cam.zoom += (cam.tz - cam.zoom) * 0.05;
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
    if (b.kind === 'meteor') {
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
    ctx.translate(W / 2 + sh.x, H / 2 + sh.y); ctx.rotate(sh.r); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-W / 2 - cam.x, -H / 2 - cam.y);
    MB.World.drawBack(ctx, { x: cam.x, y: cam.y });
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
    MB.HUD.draw(ctx, G);
    if (G.paused) { ctx.fillStyle = 'rgba(8,14,28,.35)'; ctx.fillRect(0, 0, W, H); }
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
    MB.Arsenal.build(); MB.Screens.build(); MB.Touch.build();
    MB.Game.startDemo('meadow');
    resize();
    MB.Screens.go('title');
    requestAnimationFrame(frame);
    const loading = document.getElementById('loading');
    MB.Assets.whenLoaded(() => { if (loading) loading.classList.add('done'); });
    // Fonts may arrive after the first paint; rebuild cached text-free layers is unnecessary.
  }
  boot();
  MB.debug = { cam, canvas, drawScene: (dt) => { updateCamera(MB.Game); drawScene(MB.Game, dt || 16.7); } };
})(window.MB);
