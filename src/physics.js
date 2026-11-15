// Deterministic fixed-step physics shared by gameplay, the trajectory guide and the CPU.
// Character physics never reads animation state; animation only reads physics.
(function (MB) {
  'use strict';
  const EPS = 0.01;
  const CROUCH_DROP = 22; // px the hitbox loses when fully crouched
  // Only the ground blocks movement sideways; floating platforms, movers and barrels are one-way
  // (pass through from below / the sides, land on top). Projectiles still hit everything.
  const blocks = (s) => !!s.col;

  const P = {
    maxRun: 3.5, groundAccel: 0.6, groundDecel: 0.7, airAccel: 0.38, airDecel: 0.06,
    jumpV: -11.8, jumpCut: 0.55, maxFall: 14, coyote: 6, jumpBuffer: 7, fastFall: 0.38
  };
  MB.PHYS = P;

  function overlaps(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
  function overlapsStrict(a, b) {
    return a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
  }

  // ---------------------------------------------------------------- characters
  // intent: {left,right,jumpPressed,jumpHeld,down,downPressed}; world: {solids, friction}
  function stepCharacter(p, intent, world) {
    const ev = { landed: false, jumped: false, bonked: false, landSpeed: 0 };
    const grounded = p.onGround;
    const fr = world.friction;
    // --- horizontal intent with acceleration / deceleration
    let dir = 0;
    if (intent.left) dir -= 1;
    if (intent.right) dir += 1;
    if (dir !== 0) p.facing = dir;
    // --- crouch: hold Down on solid ground. Feet stay planted; the hitbox shrinks.
    const wantCrouch = !!intent.crouch && grounded;
    p.crouchAmt = Math.max(0, Math.min(1, (p.crouchAmt || 0) + (wantCrouch ? 0.25 : -0.25)));
    const baseH = p.baseH || (p.baseH = p.h);
    const newH = baseH - CROUCH_DROP * p.crouchAmt;
    if (newH !== p.h) { p.y += p.h - newH; p.h = newH; }
    const target = dir * P.maxRun * (p.speedMul || 1) * (1 - 0.6 * p.crouchAmt);
    const accel = grounded ? P.groundAccel * Math.max(0.3, fr) : P.airAccel;
    const decel = grounded ? P.groundDecel * fr : P.airDecel;
    let rate = decel;
    if (dir !== 0) rate = (p.vx !== 0 && Math.sign(p.vx) !== dir) ? accel * 1.6 : accel; // snappy turnarounds
    if (p.vx < target) p.vx = Math.min(target, p.vx + rate);
    else if (p.vx > target) p.vx = Math.max(target, p.vx - rate);

    // --- knockback decays separately so input never cancels a blast instantly
    p.kvx *= grounded ? Math.pow(0.84, Math.max(0.3, fr)) : 0.985;
    if (Math.abs(p.kvx) < 0.05) p.kvx = 0;

    // --- jump (buffered + coyote time) and variable height
    p.coyote = grounded ? P.coyote : Math.max(0, p.coyote - 1);
    p.jumpBuf = intent.jumpPressed ? P.jumpBuffer : Math.max(0, p.jumpBuf - 1);
    if (p.jumpBuf > 0 && p.coyote > 0) {
      p.vy = P.jumpV * (p.jumpMul || 1); p.onGround = false; p.coyote = 0; p.jumpBuf = 0; ev.jumped = true; p.dropFrom = null;
      p.jumpedThisAir = true; p.jumpCutDone = false;
    }
    // Releasing jump early gives a shorter hop (applied once per jump).
    if (!intent.jumpHeld && p.jumpedThisAir && !p.jumpCutDone && p.vy < -3) { p.vy *= P.jumpCut; p.jumpCutDone = true; }

    // --- drop through a floating platform (Down while standing on it)
    if (intent.downPressed && grounded && p.standingOn && !p.standingOn.ground) {
      p.dropFrom = p.standingOn; p.dropTimer = 14; p.onGround = false; p.vy = Math.max(p.vy, 1.5);
    }
    if (p.dropTimer > 0) p.dropTimer--; else if (p.dropFrom && p.y > p.dropFrom.y + p.dropFrom.h) p.dropFrom = null;

    // --- move X and resolve
    const dx = p.vx + p.kvx;
    p.x += dx;
    if (p.x < 0) { p.x = 0; p.kvx = Math.abs(p.kvx) * 0.3; if (p.vx < 0) p.vx = 0; }
    if (p.x + p.w > MB.W) { p.x = MB.W - p.w; p.kvx = -Math.abs(p.kvx) * 0.3; if (p.vx > 0) p.vx = 0; }
    for (const s of world.solids) {
      if (s === p.dropFrom || !blocks(s)) continue;
      if (!overlapsStrict(p, s)) continue;
      // Small ledge: step up instead of stopping (keeps movement smooth on fragments).
      const stepUp = (p.y + p.h) - s.y;
      if (p.onGround && stepUp > 0 && stepUp <= 7 && !blockedAt(p, s.y - p.h, world)) { p.y = s.y - p.h; continue; }
      if (dx > 0) p.x = s.x - p.w; else if (dx < 0) p.x = s.x + s.w;
      else p.x = (p.x + p.w / 2 < s.x + s.w / 2) ? s.x - p.w : s.x + s.w;
      p.vx = 0; p.kvx *= -0.2;
    }

    // --- move Y and resolve
    p.vy += MB.GRAVITY + (intent.down && !grounded && p.vy > -2 ? P.fastFall : 0);
    if (p.vy > P.maxFall) p.vy = P.maxFall;
    const oldBottom = p.y + p.h, oldTop = p.y;
    p.y += p.vy;
    p.onGround = false; p.standingOn = null;
    for (const s of world.solids) {
      if (s === p.dropFrom) continue;
      if (!(p.x + p.w > s.x + EPS && p.x < s.x + s.w - EPS)) continue;
      if (p.vy >= 0 && oldBottom <= s.y + 0.6 + Math.abs(s.vym || 0) && p.y + p.h >= s.y) {
        ev.landSpeed = p.vy;
        p.y = s.y - p.h; p.vy = 0; p.onGround = true; p.standingOn = s; p.jumpedThisAir = false;
        if (!grounded) ev.landed = true;
      } else if (blocks(s) && p.vy < 0 && oldTop >= s.y + s.h - 0.6 && p.y <= s.y + s.h) {
        p.y = s.y + s.h; p.vy = 0.5; ev.bonked = true;
      }
    }
    // --- final depenetration so a character can never stay embedded in terrain
    for (let pass = 0; pass < 2; pass++) {
      for (const s of world.solids) {
        if (s === p.dropFrom || !blocks(s) || !overlapsStrict(p, s)) continue;
        const pushUp = (p.y + p.h) - s.y, pushDown = (s.y + s.h) - p.y;
        const pushL = (p.x + p.w) - s.x, pushR = (s.x + s.w) - p.x;
        const m = Math.min(pushUp, pushDown, pushL, pushR);
        if (m === pushUp) { p.y -= pushUp; p.vy = Math.min(0, p.vy); p.onGround = true; p.standingOn = s; }
        else if (m === pushDown) { p.y += pushDown; p.vy = Math.max(0, p.vy); }
        else if (m === pushL) p.x -= pushL; else p.x += pushR;
      }
    }
    // Walking down a slope: stick to the ground instead of hopping off every column.
    if (!p.onGround && grounded && !ev.jumped && p.vy >= 0 && p.vy < 3 && !p.dropFrom) {
      let best = null;
      const bottom = p.y + p.h;
      for (const s of world.solids) {
        if (!(p.x + p.w > s.x + EPS && p.x < s.x + s.w - EPS)) continue;
        if (s.y >= bottom - 0.5 && s.y - bottom <= 9 && (best === null || s.y < best.y)) best = s;
      }
      if (best) { p.y = best.y - p.h; p.vy = 0; p.onGround = true; p.standingOn = best; }
    }
    // Stay grounded when standing exactly on a surface (no flicker between states).
    if (!p.onGround && p.vy >= 0) {
      const s = supportAt(p, world);
      if (s) { p.onGround = true; p.standingOn = s; p.vy = 0; }
    }
    if (p.onGround && !grounded && !ev.landed) { ev.landed = true; }
    return ev;
  }

  function blockedAt(p, y, world) {
    const r = { x: p.x, y, w: p.w, h: p.h };
    return world.solids.some(s => blocks(s) && overlapsStrict(r, s));
  }
  function supportAt(p, world) {
    const bottom = p.y + p.h;
    for (const s of world.solids) {
      if (s === p.dropFrom) continue;
      if (p.x + p.w > s.x + EPS && p.x < s.x + s.w - EPS && Math.abs(bottom - s.y) < 0.75) return s;
    }
    return null;
  }

  // Highest solid surface at or below y for the column x (for shadows, spawns, AI).
  function surfaceBelow(x, y, solids) {
    let best = null;
    for (const s of solids) {
      if (x < s.x || x > s.x + s.w) continue;
      if (s.y >= y - 1 && (best === null || s.y < best)) best = s.y;
    }
    return best;
  }

  // ---------------------------------------------------------------- projectiles
  function circleRect(cx, cy, r, s) {
    const nx = Math.max(s.x, Math.min(cx, s.x + s.w));
    const ny = Math.max(s.y, Math.min(cy, s.y + s.h));
    const dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy <= r * r ? { nx, ny, dx, dy } : null;
  }

  // Advance one projectile by one fixed step. Returns an event or null.
  // targets: array of rects that can be hit directly (never the owner).
  // Thunder Stomp shockwave: rolls along whatever surface it is on, following slopes.
  function stepQuake(b, solids, targets) {
    b.age++;
    const nx = b.x + b.vx;
    let top = null;
    for (const s of solids) {
      if (s.barrel || nx < s.x || nx > s.x + s.w) continue;
      if (s.y >= b.y - 26 && s.y <= b.y + 40 && (top === null || s.y < top)) top = s.y;
    }
    if (top === null) return { type: 'impact', x: b.x, y: b.y - 12 }; // wall or edge
    b.x = nx; b.y = top;
    for (const t of targets) {
      if (t.dead) continue;
      if (b.x + 16 > t.x && b.x - 16 < t.x + t.w && b.y - 34 < t.y + t.h && b.y + 4 > t.y) return { type: 'hit', target: t, x: b.x, y: b.y - 14 };
    }
    if (b.x < 0 || b.x > MB.W) return { type: 'out', x: b.x, y: b.y };
    if (b.age >= b.life) return { type: 'impact', x: b.x, y: b.y - 12 };
    return null;
  }
  // Mega Boomerang: decelerates along its throw line, loops back, ignores terrain.
  function stepBoomerang(b, targets) {
    b.age++;
    if (!b.leg && (b.vx * b.ux + b.vy * b.uy) <= 0) b.leg = 1; // turned around: coming back
    if (!b.leg) { b.vx += -b.ux * b.dec + b.px * b.curve; b.vy += -b.uy * b.dec + b.py * b.curve; }
    else {
      // Home back toward the throw point, speeding up to a cap (retraces the outward line).
      const dx = b.ox - b.x, dy = b.oy - b.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(11, Math.hypot(b.vx, b.vy) + 0.25);
      b.vx += (dx / d * sp - b.vx) * 0.12; b.vy += (dy / d * sp - b.vy) * 0.12;
    }
    const sub = 3;
    for (let i = 0; i < sub; i++) {
      b.x += b.vx / sub; b.y += b.vy / sub;
      for (const t of targets) {
        if (t.dead || (b.skip && b.skip[t.id + ':' + b.leg])) continue;
        if (circleRect(b.x, b.y, b.r, t)) return { type: 'hit', target: t, x: b.x, y: b.y };
      }
    }
    b.spin = (b.spin || 0) + 0.45;
    if (b.leg && Math.hypot(b.x - b.ox, b.y - b.oy) < 28) return { type: 'out', x: b.x, y: b.y, caught: true };
    if (b.age >= b.life || b.y > MB.H + 60) return { type: 'out', x: b.x, y: b.y };
    return null;
  }

  function stepProjectile(b, solids, targets) {
    if (b.kind === 'quake') return stepQuake(b, solids, targets);
    if (b.kind === 'boomerang') return stepBoomerang(b, targets);
    const speed = Math.hypot(b.vx, b.vy + b.gravity);
    const sub = Math.max(1, Math.ceil(speed / 5));
    b.vy += b.gravity;
    if (MB.World && MB.World.wind) b.vx += MB.World.wind * (b.windK === undefined ? 1 : b.windK);
    let event = null;
    for (let i = 0; i < sub && !event; i++) {
      const px = b.x, py = b.y;
      b.x += b.vx / sub; b.y += b.vy / sub;
      for (const t of targets) {
        if (t.dead) continue;
        if (circleRect(b.x, b.y, b.r, t)) { event = { type: 'hit', target: t, x: b.x, y: b.y }; break; }
      }
      if (event) break;
      if (!b.pcd && MB.World && MB.World.portals.length) {
        for (const pr of MB.World.portals) {
          const ina = Math.hypot(b.x - pr.a.x, b.y - pr.a.y) < pr.r, inb = !ina && Math.hypot(b.x - pr.b.x, b.y - pr.b.y) < pr.r;
          if (ina || inb) { const to = ina ? pr.b : pr.a, from = ina ? pr.a : pr.b; b.x = to.x + (b.x - from.x); b.y = to.y + (b.y - from.y); b.pcd = 30; event = { type: 'portal', x: b.x, y: b.y }; break; }
        }
        if (event) { event = null; b.teleported = (b.teleported || 0) + 1; }
      }
      for (const s of solids) {
        if (b.x + b.r < s.x || b.x - b.r > s.x + s.w) continue;
        if (b.pierce && !s.col) continue; // Bamboo Lance flies through floating platforms
        const c = circleRect(b.x, b.y, b.r, s);
        if (!c) continue;
        if (!b.bounce) { event = { type: 'impact', solid: s, x: b.x, y: b.y }; break; }
        // Grenade bounce: reflect around the contact normal.
        let nx = c.dx, ny = c.dy, d = Math.hypot(nx, ny);
        if (d < 0.0001) {
          // Centre is inside the rect: use the side we came from.
          if (py <= s.y) { nx = 0; ny = -1; } else if (py >= s.y + s.h) { nx = 0; ny = 1; }
          else if (px <= s.x) { nx = -1; ny = 0; } else { nx = 1; ny = 0; }
          d = 1;
          b.x = px; b.y = py;
        } else { nx /= d; ny /= d; b.x = c.nx + nx * (b.r + 0.05); b.y = c.ny + ny * (b.r + 0.05); }
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty;
          const nvn = -vn * b.bounce, nvt = vt * b.friction;
          b.vx = nx * nvn + tx * nvt; b.vy = ny * nvn + ty * nvt;
          if (b.chaos) {
            // Crazy ball: every bounce kicks off at a random angle and speed (seeded per ball).
            b.rs = (b.rs * 1664525 + 1013904223) >>> 0; const r1 = b.rs / 4294967296;
            b.rs = (b.rs * 1664525 + 1013904223) >>> 0; const r2 = b.rs / 4294967296;
            const ang = Math.atan2(b.vy, b.vx) + (r1 - 0.5) * 2 * b.chaos;
            const sp = Math.min(11, Math.max(4, Math.hypot(b.vx, b.vy) * (0.8 + r2 * 0.55)));
            b.vx = Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp;
            if (b.vx * nx + b.vy * ny < 1) { b.vx += nx * 2.5; b.vy += ny * 2.5; } // always leave the surface
            b.bounces = (b.bounces || 0) + 1;
          }
          if (Math.abs(vn) > 1.2) event = { type: 'bounce', x: b.x, y: b.y, strength: Math.min(1, Math.abs(vn) / 6) };
          if (!b.chaos && ny < -0.7 && Math.abs(b.vy) < 1.1) { b.vy = 0; b.vx *= 0.9; b.resting = true; }
        }
      }
    }
    b.age++;
    if (b.pcd) b.pcd--;
    b.trail && b.trail.push(b.x, b.y);
    if (!event || event.type === 'bounce') {
      if (b.kind === 'banana' && !b.split && b.age > 10 && b.vy > 0.6) return { type: 'split', x: b.x, y: b.y };
      if (b.fuse && b.age >= b.fuse) return { type: 'fuse', x: b.x, y: b.y };
      if (b.x < -60 || b.x > MB.W + 60 || b.y > MB.H + 60) return { type: 'out', x: b.x, y: b.y };
      if (b.age > 900) return { type: 'out', x: b.x, y: b.y };
    }
    return event;
  }

  // Simulate a shot from its spawn state without touching the live game.
  // Used by the trajectory guide and the CPU so both match the real projectile exactly.
  function simulate(spawn, solids, targets, maxSteps = 600) {
    const b = Object.assign({ age: 0 }, spawn);
    const pts = [b.x, b.y];
    const movers = MB.World && MB.World.hasMovers && MB.World.hasMovers();
    const t0 = movers ? MB.World.time : 0;
    try {
    const bounces = [], breaks = [];
    let firstBounce = -1;
    for (let i = 0; i < maxSteps; i++) {
      if (movers) MB.World.setMoverTime(t0 + i);
      const tp = b.teleported || 0;
      const ev = stepProjectile(b, solids, targets);
      if ((b.teleported || 0) !== tp) breaks.push(pts.length); // path jumps through a portal here
      pts.push(b.x, b.y);
      if (!ev) continue;
      if (ev.type === 'bounce') { if (!bounces.length) firstBounce = pts.length; bounces.push(ev.x, ev.y); continue; }
      return { pts, bounces, end: ev, steps: i + 1, firstBounce, breaks, last: b };
    }
    return { pts, bounces, end: { type: 'timeout', x: b.x, y: b.y }, steps: maxSteps, firstBounce, breaks };
    } finally { if (movers) MB.World.setMoverTime(t0); }
  }

  // Blast damage falls off with distance from the blast to the nearest point of the hitbox.
  function blastFalloff(radius, x, y, rect) {
    const nx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(y, rect.y + rect.h));
    const d = Math.hypot(x - nx, y - ny);
    if (d >= radius) return 0;
    return 1 - d / radius;
  }
  function blastDamage(weapon, strength) {
    if (strength <= 0) return 0;
    return Math.max(2, Math.round(weapon.damage * (0.25 + 0.75 * strength)));
  }

  MB.Physics = { overlaps, stepCharacter, surfaceBelow, stepProjectile, simulate, blastFalloff, blastDamage, circleRect };
})(window.MB);
