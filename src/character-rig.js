// Layered character rig: tail, legs, far arm, torso, head, weapon, far-hand fingers, near arm.
// Layers come from the original illustrations (cut by tools/build_layers.py). Arms are
// procedural rubber-hose limbs whose hands are solved onto the weapon's grip points
// every frame, so hands, arms and weapon always move as one unit.
// The rig only READS gameplay state (position, velocity, aim, facing); it never changes it.
(function (MB) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function k(c) { return c.height / c.origH; }
  function conv(c, pt) { const s = k(c); return [(pt[0] - c.anchor[0]) * s, (pt[1] - c.anchor[1]) * s]; }
  function rot(x, y, a) { const cs = Math.cos(a), sn = Math.sin(a); return [x * cs - y * sn, x * sn + y * cs]; }
  function armLen(c) { return 12.5 * (c.height / 80); }

  // ------------------------------------------------------------------ hold solver
  // Returns weapon pivot, grip and muzzle positions in the character's local space
  // (origin at the feet, facing right, y down). angle is the weapon angle in that space.
  function solveHold(c, weapon, angle, kick = 0) {
    const h = weapon.held, chest = conv(c, c.chest);
    const sb = conv(c, c.shoulderBack), sf = conv(c, c.shoulderFront);
    const dir = [Math.cos(angle), Math.sin(angle)];
    if (c.mount) {
      // Harness-mounted weapon (four-legged fighters): pivot fixed on the body, no hands.
      const m = conv(c, c.mount);
      const pivot = [m[0] - dir[0] * kick, m[1] - dir[1] * kick];
      if (!h.twoHanded) return { pivot, rear: pivot, front: null, muzzle: [m[0] + dir[0] * h.holdOut, m[1] + dir[1] * h.holdOut], back: null, angle, sb, sf };
      const T = (p) => { const r = rot((p[0] - h.pivot[0]) * h.scale, (p[1] - h.pivot[1]) * h.scale, angle); return [pivot[0] + r[0], pivot[1] + r[1]]; };
      return { pivot, rear: T(h.rear), front: h.front ? T(h.front) : null, muzzle: T(h.muzzle), back: h.back ? T(h.back) : null, angle, sb, sf };
    }
    if (!h.twoHanded) {
      // One-handed throwables: held low at the hip on the near side, released in front of the chest.
      const held = [sb[0] - 4.5, sb[1] + 12.5];
      const release = [chest[0] + dir[0] * h.holdOut, chest[1] + dir[1] * h.holdOut];
      return { pivot: held, rear: [held[0], held[1] + 0.5], front: null, muzzle: release, back: null, angle, sb, sf };
    }
    const pivot = [chest[0] + 2, chest[1] + 1];
    pivot[0] -= dir[0] * kick; pivot[1] -= dir[1] * kick;
    const T = (p) => { const r = rot((p[0] - h.pivot[0]) * h.scale, (p[1] - h.pivot[1]) * h.scale, angle); return [pivot[0] + r[0], pivot[1] + r[1]]; };
    let rear = T(h.rear), front = h.front ? T(h.front) : null;
    // Keep both grips within arm reach: if a grip is too far, pull the whole weapon in.
    const maxReach = armLen(c) * 1.3;
    for (let pass = 0; pass < 3; pass++) {
      let mx = 0, my = 0;
      const pull = (S, G) => { const dx = G[0] - S[0], dy = G[1] - S[1], d = Math.hypot(dx, dy); if (d > maxReach) { const e = (d - maxReach) / d; mx -= dx * e; my -= dy * e; } };
      pull(sb, rear);
      if (front) pull(sf, front);
      if (!mx && !my) break;
      pivot[0] += mx; pivot[1] += my;
      rear = T(h.rear); if (front) front = T(h.front);
    }
    return { pivot, rear, front, muzzle: T(h.muzzle), back: h.back ? T(h.back) : null, angle, sb, sf };
  }

  // World-space muzzle used by gameplay (no animation offsets, so it is deterministic).
  // Crouching squashes the whole drawing about the feet; gameplay uses the same factors.
  function crouchScale(p) { const k = p.crouchAmt || 0; return [1 + 0.08 * k, 1 - 0.3 * k]; }
  function muzzleWorld(p, weapon, aimDeg, facing) {
    const c = MB.CHARACTERS[p.charId];
    const s = solveHold(c, weapon, -aimDeg * Math.PI / 180, 0);
    const [kx, ky] = crouchScale(p);
    return { x: p.x + p.w / 2 + facing * s.muzzle[0] * kx, y: p.y + p.h + s.muzzle[1] * ky };
  }

  // ------------------------------------------------------------------ animation
  function ensureAnim(p) {
    if (!p.anim) p.anim = { phase: 0, kick: 0, kickRot: 0, land: 0, hurt: 0, throwT: 1, turn: 0, lastFacing: p.facing, bodyRot: 0, headRot: 0, tumble: 0, ko: 0, time: Math.random() * 10, burstShake: 0, aimVis: p.aim, victoryT: 0, stepAcc: 0 };
    return p.anim;
  }

  // Advance animation timers (called once per rendered frame with real dt in ms).
  function animate(p, dt) {
    const a = ensureAnim(p);
    const s = dt / 16.667;
    a.time += dt / 1000;
    if (p.facing !== a.lastFacing) { a.turn = 1; a.lastFacing = p.facing; }
    a.turn = Math.max(0, a.turn - 0.14 * s);
    a.kick = Math.max(0, a.kick - 0.11 * s);
    a.kickRot = Math.max(0, a.kickRot - 0.09 * s);
    a.land = Math.max(0, a.land - 0.09 * s);
    a.hurt = Math.max(0, a.hurt - 0.045 * s);
    a.burstShake = Math.max(0, a.burstShake - 0.08 * s);
    if (a.throwT < 1) a.throwT = Math.min(1, a.throwT + 0.06 * s);
    const speed = Math.abs(p.vx);
    if (p.onGround && speed > 0.25) {
      a.phase += speed * 0.16 * s;
      a.stepAcc += speed * s;
      if (a.stepAcc > 34) { a.stepAcc = 0; MB.Audio.play('step'); }
    } else a.phase = lerp(a.phase, Math.round(a.phase / Math.PI) * Math.PI, 0.2);
    // Smooth the visual aim slightly so key presses look fluid but never lag far behind.
    a.aimVis = lerp(a.aimVis, p.aim, Math.min(1, 0.5 * s));
    // Airborne knockback tumbles; landing resets.
    if (!p.onGround && Math.abs(p.kvx) > 3.2 && p.hp > 0) a.tumble += p.kvx * 0.035 * s;
    else a.tumble = lerp(a.tumble, Math.round(a.tumble / TAU) * TAU, 0.25);
    if (p.hp <= 0) a.ko = Math.min(1, a.ko + 0.05 * s); else a.ko = Math.max(0, a.ko - 0.1 * s);
    if (p.victory) a.victoryT += dt / 1000; else a.victoryT = 0;
  }

  // Event hooks from gameplay
  function onFire(p, weapon) {
    const a = ensureAnim(p);
    if (!weapon.held.twoHanded) a.throwT = 0;
    else { a.kick = 1; a.kickRot = 1; if (weapon.type === 'burst') a.burstShake = 1; }
  }
  function onLand(p, speed) { ensureAnim(p).land = clamp(speed / 10, 0.35, 1); }
  function onHurt(p) { ensureAnim(p).hurt = 1; }

  // ------------------------------------------------------------------ drawing helpers
  const layerImgs = {};
  function layer(c, name) {
    const key = c.id + name;
    if (!layerImgs[key]) layerImgs[key] = MB.Assets.image(c.art + name + '.png');
    return layerImgs[key];
  }
  function drawLayer(ctx, c, name) {
    const img = layer(c, name);
    if (!MB.Assets.ready(img)) return;
    const s = k(c);
    ctx.drawImage(img, -c.anchor[0] * s, -c.anchor[1] * s, c.origW * s, c.origH * s);
  }
  function withPivot(ctx, pivot, angle, fn) {
    ctx.save(); ctx.translate(pivot[0], pivot[1]); ctx.rotate(angle); ctx.translate(-pivot[0], -pivot[1]); fn(); ctx.restore();
  }

  // Rubber-hose arm: a curved limb from shoulder S to hand H that tapers toward the wrist.
  function drawArm(ctx, c, S, Hn, bend = 1) {
    const col = c.arm, L = armLen(c);
    const dx = Hn[0] - S[0], dy = Hn[1] - S[1], d = Math.hypot(dx, dy) || 0.001;
    const sag = d < L ? Math.sqrt(L * L - d * d) * 0.55 : 0;
    const px = -dy / d, py = dx / d;
    const mx = (S[0] + Hn[0]) / 2 + px * sag * bend, my = (S[1] + Hn[1]) / 2 + py * sag * bend;
    const cx = 2 * mx - (S[0] + Hn[0]) / 2, cy = 2 * my - (S[1] + Hn[1]) / 2;
    const N = 10, left = [], right = [], mid = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const x = u * u * S[0] + 2 * u * t * cx + t * t * Hn[0], y = u * u * S[1] + 2 * u * t * cy + t * t * Hn[1];
      let tx = 2 * u * (cx - S[0]) + 2 * t * (Hn[0] - cx), ty = 2 * u * (cy - S[1]) + 2 * t * (Hn[1] - cy);
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = col.thick * (1.08 - 0.3 * t) / 2;
      left.push([x - ty * w, y + tx * w]); right.push([x + ty * w, y - tx * w]); mid.push([x, y, tx, ty, w]);
    }
    ctx.beginPath(); ctx.moveTo(left[0][0], left[0][1]);
    for (const q of left) ctx.lineTo(q[0], q[1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = col.outline; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = col.fur; ctx.fill();
    // Rim highlight along the upper edge for a rounded, glossy cartoon limb.
    ctx.beginPath();
    for (let i = 1; i < N; i++) { const m = mid[i]; const hx = m[0] + m[3] * m[4] * 0.45, hy = m[1] - m[2] * m[4] * 0.45; if (i === 1) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy); }
    ctx.strokeStyle = col.furLight; ctx.globalAlpha = 0.6; ctx.lineWidth = col.thick * 0.28; ctx.stroke(); ctx.globalAlpha = 1;
  }

  // Near hand: a closed fist wrapped around a vertical grip (in front of the weapon).
  function drawFist(ctx, c, G, angle) {
    const col = c.arm, r = 5.0 * (c.height / 80);
    ctx.save(); ctx.translate(G[0], G[1]); ctx.rotate(angle);
    ctx.lineWidth = 1.5; ctx.strokeStyle = col.outline;
    // Thumb wraps over the top of the grip toward the muzzle side.
    ctx.fillStyle = col.paw;
    ctx.beginPath(); ctx.ellipse(r * 0.55, -r * 0.95, r * 0.62, r * 0.42, -0.25, 0, TAU); ctx.fill(); ctx.stroke();
    // Fist body
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 1.0, 0, 0, TAU); ctx.fill(); ctx.stroke();
    // Shading + finger creases facing the viewer
    ctx.fillStyle = col.pawShade; ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.ellipse(-r * 0.25, r * 0.4, r * 0.75, r * 0.5, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = col.pawLine; ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) { const y = -r * 0.45 + i * r * 0.45; ctx.moveTo(r * 0.15, y); ctx.quadraticCurveTo(r * 0.75, y + r * 0.08, r * 0.95, y + r * 0.18); }
    ctx.stroke();
    ctx.restore();
  }
  // Far hand, part 1: palm and wrist behind the weapon (drawn before the weapon).
  function drawPalmBack(ctx, c, G, angle) {
    const col = c.arm, r = 4.7 * (c.height / 80);
    ctx.save(); ctx.translate(G[0], G[1]); ctx.rotate(angle);
    ctx.fillStyle = col.pawShade; ctx.strokeStyle = col.outline; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(-r * 0.15, -r * 0.1, r * 1.05, r * 1.0, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // Far hand, part 2: fingers curling around the front of the grip (foreground layer).
  function drawFingersFront(ctx, c, G, angle) {
    const col = c.arm, r = 4.7 * (c.height / 80);
    ctx.save(); ctx.translate(G[0], G[1]); ctx.rotate(angle);
    ctx.fillStyle = col.paw; ctx.strokeStyle = col.outline; ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const y = -r * 0.62 + i * r * 0.6;
      ctx.beginPath(); ctx.ellipse(r * 0.18, y, r * 0.78, r * 0.36, 0.08, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  // Free (open) paw used by the non-throwing hand.
  function drawOpenPaw(ctx, c, P, angle) {
    const col = c.arm, r = 4.6 * (c.height / 80);
    ctx.save(); ctx.translate(P[0], P[1]); ctx.rotate(angle);
    ctx.fillStyle = col.paw; ctx.strokeStyle = col.outline; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(r * 0.3, 0, r * 1.1, r * 0.85, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = col.pawLine; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(r * 0.8, -r * 0.35); ctx.lineTo(r * 1.25, -r * 0.4); ctx.moveTo(r * 0.85, r * 0.15); ctx.lineTo(r * 1.3, r * 0.15); ctx.stroke();
    ctx.restore();
  }

  // Leather harness saddle + clamp that holds a weapon on four-legged fighters.
  function drawMount(ctx, c, weapon, hold, showItem) {
    const s = c.height / 80, m = conv(c, c.mount);
    ctx.save();
    ctx.lineJoin = 'round';
    // strap wrapping the body
    ctx.strokeStyle = '#120a06'; ctx.lineWidth = 6.5 * s; ctx.beginPath(); ctx.moveTo(m[0] - 9 * s, m[1] - 6 * s); ctx.quadraticCurveTo(m[0] - 2 * s, m[1] + 10 * s, m[0] + 8 * s, m[1] + 12 * s); ctx.stroke();
    ctx.strokeStyle = '#7a4520'; ctx.lineWidth = 4 * s; ctx.stroke();
    // saddle block on a swivel
    ctx.fillStyle = '#8a5228'; ctx.strokeStyle = '#120a06'; ctx.lineWidth = 1.8 * s;
    ctx.beginPath(); ctx.roundRect(m[0] - 6 * s, m[1] - 2 * s, 12 * s, 8 * s, 2.5 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2b03a'; ctx.beginPath(); ctx.arc(m[0], m[1] + 2 * s, 2.2 * s, 0, TAU); ctx.fill(); ctx.stroke();
    if (showItem) {
      if (weapon.held.twoHanded) {
        drawWeapon(ctx, weapon, hold);
        // clamp band around the weapon at the pivot
        ctx.translate(hold.pivot[0], hold.pivot[1]); ctx.rotate(hold.angle);
        ctx.fillStyle = '#6b3a18'; ctx.strokeStyle = '#120a06'; ctx.lineWidth = 1.6 * s;
        ctx.beginPath(); ctx.roundRect(-3 * s, -5.5 * s, 6 * s, 11 * s, 1.5 * s); ctx.fill(); ctx.stroke();
      } else drawWeapon(ctx, weapon, { pivot: [m[0], m[1] - 4 * s], angle: 0 });
    }
    ctx.restore();
  }

  function drawWeapon(ctx, weapon, hold) {
    const h = weapon.held, img = MB.Assets.image(h.src);
    if (!MB.Assets.ready(img)) return;
    ctx.save();
    ctx.translate(hold.pivot[0], hold.pivot[1]); ctx.rotate(hold.angle);
    ctx.drawImage(img, -h.pivot[0] * h.scale, -h.pivot[1] * h.scale, h.vb[0] * h.scale, h.vb[1] * h.scale);
    ctx.restore();
  }

  // ------------------------------------------------------------------ main draw
  // opts: {weaponIndex override, noWeapon, alpha}
  function drawCharacter(ctx, p, opts = {}) {
    const c = MB.CHARACTERS[p.charId];
    const a = ensureAnim(p);
    const weapon = opts.weapon || (p.specialArmed && opts.weaponIndex === undefined ? MB.SPECIALS[p.charId] : MB.WEAPONS[opts.weaponIndex !== undefined ? opts.weaponIndex : p.weaponIndex]);
    const t = a.time;
    const running = p.onGround && Math.abs(p.vx) > 0.25;
    const airborne = !p.onGround;
    const hpScale = c.height / 80;

    // ---- pose parameters
    let bodyY = 0, bodyRot = 0, sx = 1, sy = 1, headRot = 0, tailRot = Math.sin(t * 3.1) * 0.12;
    let legB = { r: 0, dx: 0, dy: 0 }, legF = { r: 0, dx: 0, dy: 0 };
    let aimVis = a.aimVis;
    if (running) {
      const ph = a.phase;
      legB.r = Math.sin(ph) * 0.55; legF.r = -Math.sin(ph) * 0.55;
      legB.dy = -Math.max(0, Math.cos(ph)) * 2.6; legF.dy = -Math.max(0, -Math.cos(ph)) * 2.6;
      bodyY = -Math.abs(Math.sin(ph)) * 2.6;
      bodyRot = 0.07 * Math.min(1, Math.abs(p.vx) / 3);
      headRot = Math.sin(ph * 2) * 0.03;
      tailRot += Math.sin(ph) * 0.2;
    } else if (airborne) {
      if (p.vy < 0) { legB.r = 0.45; legF.r = -0.55; legB.dy = -2.5; legF.dy = -3; sy = 1.06; sx = 0.95; tailRot -= 0.3; }
      else { const f = Math.sin(t * 13); legB.r = 0.2 + f * 0.25; legF.r = -0.2 - f * 0.25; sy = 1.03; sx = 0.98; tailRot += 0.35 + f * 0.1; headRot = -0.05; }
    } else {
      // Idle breathing
      sy = 1 + Math.sin(t * 3) * 0.013; sx = 1 - Math.sin(t * 3) * 0.008;
      headRot = Math.sin(t * 1.7) * 0.025;
    }
    // Aim posture: lean back a little and tilt the head toward the aim.
    const aimRad = aimVis * Math.PI / 180;
    bodyRot += -clamp(aimRad, -0.2, 1.4) * 0.07;
    headRot += -clamp(aimRad, -0.2, 1.2) * 0.12;
    // Landing squash
    if (a.land > 0) { const l = Math.sin(a.land * Math.PI * 0.5); sy *= 1 - 0.13 * l; sx *= 1 + 0.11 * l; bodyY += 1.5 * l; }
    // Firing recoil and hurt flinch
    bodyRot -= a.kick * 0.09 * (weapon.recoil / 4.5 || 0.5);
    headRot -= a.kick * 0.06;
    if (a.hurt > 0) { bodyRot -= a.hurt * 0.22; headRot += Math.sin(t * 45) * 0.12 * a.hurt; sx *= 1 + a.hurt * 0.06; sy *= 1 - a.hurt * 0.06; }
    // Facing-change squash
    const turnSx = 1 - a.turn * 0.38;
    // Victory hop with weapon raised
    if (p.victory) {
      const v = a.victoryT, hop = Math.max(0, Math.sin(v * 7));
      bodyY -= hop * 9; aimVis = 62 + Math.sin(v * 7) * 10; headRot = -0.12 + Math.sin(v * 7) * 0.06; legB.r = hop * 0.4; legF.r = -hop * 0.4;
      sy *= 1 + hop * 0.04;
    }

    let weaponAngle = -aimVis * Math.PI / 180 - bodyRot;
    weaponAngle -= a.kickRot * 0.16 * (weapon.type === 'burst' ? 0.5 : 1);
    if (a.burstShake > 0) weaponAngle += Math.sin(t * 90) * 0.05 * a.burstShake;
    const kickBack = a.kick * (weapon.recoil || 0);

    // ---- transform: feet origin, facing mirror
    ctx.save();
    ctx.translate(p.x + p.w / 2, p.y + p.h);
    if (a.ko > 0) {
      // Knocked out: topple backwards onto the ground.
      const e = 1 - Math.pow(1 - a.ko, 3);
      ctx.translate(-p.facing * 16 * e, -4 * e);
      ctx.rotate(-p.facing * 1.45 * e);
    }
    if (a.tumble) { ctx.translate(0, -p.h / 2); ctx.rotate(a.tumble); ctx.translate(0, p.h / 2); }
    ctx.scale(p.facing * turnSx, 1);
    if (p.crouchAmt) { const [kx, ky] = crouchScale(p); ctx.scale(kx, ky); legB.r += 0.55 * p.crouchAmt; legF.r -= 0.45 * p.crouchAmt; }
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

    // Lower body (legs, tail) is not affected by upper-body lean.
    ctx.save();
    ctx.translate(0, bodyY * 0.3);
    if (c.tailPivot) withPivot(ctx, conv(c, c.tailPivot), tailRot, () => drawLayer(ctx, c, 'tail'));
    const hb = conv(c, c.hipBack), hf = conv(c, c.hipFront);
    ctx.save(); ctx.translate(legB.dx, legB.dy); withPivot(ctx, hb, legB.r, () => drawLayer(ctx, c, 'legBack')); ctx.restore();
    ctx.save(); ctx.translate(legF.dx, legF.dy); withPivot(ctx, hf, legF.r, () => drawLayer(ctx, c, 'legFront')); ctx.restore();
    ctx.restore();

    // Upper-body space: bob, squash (about the feet) and lean (about the hips).
    ctx.save();
    ctx.translate(0, bodyY);
    ctx.scale(sx, sy);
    const hip = [0, -14 * hpScale];
    ctx.translate(hip[0], hip[1]); ctx.rotate(bodyRot); ctx.translate(-hip[0], -hip[1]);

    const showWeapon = !opts.noWeapon && a.ko < 0.5;
    const hold = solveHold(c, weapon, weaponAngle, kickBack);
    const sb = hold.sb, sf = hold.sf;
    const twoHanded = weapon.held.twoHanded;

    // Grenade: throwing animation moves the near hand along an overhead arc.
    let nearHand = hold.rear, grenadeVisible = true;
    if (!twoHanded && a.throwT < 1) {
      const tt = a.throwT;
      const back = [sb[0] - 7, sb[1] - 9], fwd = [sb[0] + 13 * Math.cos(weaponAngle), sb[1] + 13 * Math.sin(weaponAngle)];
      const e = tt < 0.35 ? tt / 0.35 : 1;
      const sw = tt < 0.35 ? 0 : (tt - 0.35) / 0.65;
      nearHand = tt < 0.35 ? [lerp(hold.rear[0], back[0], e), lerp(hold.rear[1], back[1], e)] : [lerp(back[0], fwd[0], Math.min(1, sw * 1.6)), lerp(back[1], fwd[1] + 4, Math.min(1, sw * 1.6))];
      grenadeVisible = tt < 0.42;
    }
    if (!twoHanded && !p.specialArmed && p.ammo && p.ammo[p.weaponIndex] <= 0 && a.throwT >= 1) grenadeVisible = false;

    if (c.mount) {
      // Tail/legs already drawn; body, head, then the harness mount and weapon in front.
      drawLayer(ctx, c, 'torso');
      withPivot(ctx, conv(c, c.neck), headRot, () => drawLayer(ctx, c, 'head'));
      if (showWeapon) drawMount(ctx, c, weapon, hold, twoHanded ? true : (a.throwT >= 0.42 && (p.specialArmed || !(p.ammo && p.ammo[p.weaponIndex] <= 0))));
      ctx.restore();
      if (a.ko > 0.6) { const hc = conv(c, c.neck); for (let i = 0; i < 3; i++) { const an = t * 4 + i * TAU / 3; MB.FX.drawStar(ctx, hc[0] + Math.cos(an) * 14, hc[1] - 24 + Math.sin(an) * 4, 3.4, '#ffe36e', an); } }
      ctx.restore();
      return;
    }
    // 1) far arm behind the torso
    if (showWeapon) {
      if (twoHanded) { drawArm(ctx, c, sf, hold.front, 1); drawPalmBack(ctx, c, hold.front, hold.angle); }
      else { const P = [sf[0] + Math.cos(weaponAngle) * 11, sf[1] + Math.sin(weaponAngle) * 11 + 2]; drawArm(ctx, c, sf, P, 1); drawOpenPaw(ctx, c, P, weaponAngle); }
    } else {
      const P = [sf[0] + 6, sf[1] + 10]; drawArm(ctx, c, sf, P, -1); drawOpenPaw(ctx, c, P, 1.2);
    }
    // 2) torso and head
    drawLayer(ctx, c, 'torso');
    withPivot(ctx, conv(c, c.neck), headRot, () => drawLayer(ctx, c, 'head'));
    // 3) weapon, far-hand fingers, near arm + fist
    if (showWeapon) {
      if (twoHanded) {
        drawWeapon(ctx, weapon, hold);
        drawFingersFront(ctx, c, hold.front, hold.angle);
        drawArm(ctx, c, sb, hold.rear, 1);
        drawFist(ctx, c, hold.rear, hold.angle);
      } else {
        drawArm(ctx, c, sb, nearHand, 1);
        if (grenadeVisible) {
          const gh = { pivot: !twoHanded && a.throwT < 1 ? [nearHand[0], nearHand[1] - 1] : hold.pivot, angle: 0 };
          drawWeapon(ctx, weapon, gh);
          drawFingersFront(ctx, c, [gh.pivot[0] - 1, gh.pivot[1] + 2.5], 0);
        } else drawOpenPaw(ctx, c, nearHand, weaponAngle);
      }
    } else {
      const P = [sb[0] + 3, sb[1] + 11]; drawArm(ctx, c, sb, P, -1); drawOpenPaw(ctx, c, P, 1.4);
    }
    ctx.restore(); // upper body

    // Knock-out dizzy stars orbit the head.
    if (a.ko > 0.6) {
      const hc = conv(c, c.neck);
      for (let i = 0; i < 3; i++) {
        const an = t * 4 + i * TAU / 3;
        MB.FX.drawStar(ctx, hc[0] + Math.cos(an) * 14, hc[1] - 24 + Math.sin(an) * 4, 3.4, '#ffe36e', an);
      }
    }
    ctx.restore();
  }

  // White silhouette flash via an offscreen buffer (works in every browser, no ctx.filter).
  let flashCanvas = null, flashCtx = null;
  function drawFlash(ctx, p, amount) {
    const sc = MB.view.scale, size = 170;
    if (!flashCanvas || flashCanvas._sc !== sc) {
      flashCanvas = document.createElement('canvas');
      flashCanvas.width = flashCanvas.height = Math.ceil(size * sc);
      flashCanvas._sc = sc; flashCtx = flashCanvas.getContext('2d');
    }
    const fc = flashCtx;
    fc.setTransform(1, 0, 0, 1, 0, 0); fc.clearRect(0, 0, flashCanvas.width, flashCanvas.height);
    const ox = p.x + p.w / 2 - size / 2, oy = p.y + p.h - size + 30;
    fc.setTransform(sc, 0, 0, sc, -ox * sc, -oy * sc);
    drawCharacter(fc, p);
    fc.setTransform(1, 0, 0, 1, 0, 0);
    fc.globalCompositeOperation = 'source-atop';
    fc.fillStyle = '#ffffff'; fc.fillRect(0, 0, flashCanvas.width, flashCanvas.height);
    fc.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.globalAlpha = amount;
    ctx.drawImage(flashCanvas, ox, oy, size, size);
    ctx.restore();
  }

  function drawPortrait(ctx, charId, cx, cy, r, opts = {}) {
    const c = MB.CHARACTERS[charId], img = MB.Assets.image(c.art + 'portrait.png');
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.closePath();
    ctx.fillStyle = opts.bg || c.portraitBg; ctx.fill();
    ctx.clip();
    if (MB.Assets.ready(img)) ctx.drawImage(img, cx - r * 1.12, cy - r * 1.02, r * 2.24, r * 2.24);
    if (opts.dim) { ctx.fillStyle = 'rgba(10,20,40,' + opts.dim + ')'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
    ctx.restore();
  }

  MB.Rig = { solveHold, muzzleWorld, crouchScale, animate, onFire, onLand, onHurt, drawCharacter, drawFlash, drawPortrait, conv };
})(window.MB);
