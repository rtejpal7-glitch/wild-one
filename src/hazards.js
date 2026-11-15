// Lasting battlefield effects and character status effects.
//  - Fire patches (Napalm): burn anyone standing in them; last a number of turns.
//  - Bee swarms (Beehive): chase the NEAREST living fighter (thrower included) and sting.
//  - Status: burning (damage at the start of each of your turns), frozen (slow next turn).
// Everything here can hurt both fighters.
(function (MB) {
  'use strict';
  const TAU = Math.PI * 2;
  let fires = [], swarms = [], warnings = [];
  const METEOR = { id: 'meteor', name: 'Meteor', type: 'rocket', radius: 52, damage: 22, color: '#ff7a1f', shake: 0.5 };
  const rnd = (a, b) => a + Math.random() * (b - a);

  function reset() { fires = []; swarms = []; warnings = []; }

  // Volcano: lava rocks fall at random spots after a short warning marker.
  function meteorShower(game, n) {
    for (let k = 0; k < n; k++) {
      for (let tries = 0; tries < 10; tries++) {
        const x = 40 + Math.random() * (MB.W - 80);
        const top = MB.Physics.surfaceBelow(x, 0, MB.World.solids.filter(o => !o.mover));
        if (top === null || top > MB.World.map.groundY + 60) continue;
        warnings.push({ x, y: top, t: 100 + k * 55, max: 100 + k * 55 });
        break;
      }
    }
    MB.HUD.toast('METEOR SHOWER!', '#ff8a1f');
    MB.Audio.play('ignite');
  }

  function status(p) { return p.status || (p.status = { burn: 0, frozen: 0 }); }

  // ---------------------------------------------------------------- statuses
  function ignite(p, weapon, ownerId, game) {
    if (p.hp <= 0) return;
    const st = status(p);
    const was = st.burn;
    st.burn = Math.max(st.burn, weapon.burnTurns);
    st.burnDamage = weapon.burnDamage; st.burnOwner = ownerId;
    if (!was) { MB.FX.floatText(p.x + p.w / 2, p.y - 20, 'ON FIRE!', '#ff8a1f', 15); MB.Audio.play('ignite'); }
  }
  function freeze(p, weapon) {
    if (p.hp <= 0) return;
    const st = status(p);
    st.frozen = Math.max(st.frozen, weapon.freezeTurns);
    st.speedMul = weapon.speedMul; st.jumpMul = weapon.jumpMul;
    st.burn = 0; // ice puts the fire out
    MB.FX.floatText(p.x + p.w / 2, p.y - 20, 'FROZEN!', '#9fe8ff', 15);
  }

  // Called when p's turn starts: burning hurts, freezing slows this turn.
  function onTurnStart(p, game) {
    const st = status(p);
    for (const q of game.players) { q.speedMul = 1; q.jumpMul = 1; }
    if (st.frozen > 0 && p.hp > 0) {
      p.speedMul = st.speedMul; p.jumpMul = st.jumpMul; st.frozen--;
      p.notice = 'FROZEN — MOVING SLOWLY'; p.noticeTimer = 2200;
      st.frozenActive = true;
    } else st.frozenActive = false;
    if (st.burn > 0 && p.hp > 0) {
      st.burn--;
      hurt(p, st.burnDamage || 6, st.burnOwner, game, '#ff8a1f');
      MB.FX.burst(p.x + p.w / 2, p.y + p.h / 2, { kind: 'fire', count: 10, colors: ['#ffcf3f', '#ff8a1f', '#ff5a1f'], speed: 2, life: 26, size: 7, gravity: -0.06 });
      MB.Audio.play('ignite');
    }
    // Fire patches burn down one turn at a time.
    for (let i = fires.length - 1; i >= 0; i--) { if (--fires[i].turns <= 0) { MB.FX.burst(fires[i].x + fires[i].w / 2, fires[i].y, { kind: 'smoke', count: 8, colors: ['#8d8f92', '#6f7477'], speed: 1.2, life: 50, size: 8, gravity: -0.03, grow: 0.15 }); fires.splice(i, 1); } }
  }

  function hurt(p, dmg, ownerId, game, color) {
    if (p.hp <= 0 || p.invuln > 0 || dmg <= 0) return;
    const before = p.hp;
    MB.Combat.applyDamage(p, dmg, game, { color });
    if (ownerId && ownerId !== p.id) { const o = game.playerById(ownerId); if (o) { o.stats.damage += before - p.hp; MB.Game.addMeter(o, (before - p.hp) * MB.SPECIAL_METER.perDamage); } }
    if (ownerId !== p.id) MB.Game.addMeter(p, (before - p.hp) * MB.SPECIAL_METER.perDamageTaken);
  }

  // ---------------------------------------------------------------- fire patches
  function addFire(x, y, weapon, ownerId, game) {
    // Spread along the surface under the impact, following slopes; stop at gaps and walls.
    const solidsNoBarrel = () => MB.World.solids.filter(o => !o.barrel);
    const sol = solidsNoBarrel();
    const top0 = MB.Physics.surfaceBelow(x, y - 6, sol);
    if (top0 === null || top0 - y > 160) return; // splashed into the void
    const pts = [[x, top0]];
    for (const dir of [-1, 1]) {
      let prev = top0;
      for (let d = 6; d <= weapon.patchW / 2; d += 6) {
        const xx = x + dir * d, t = MB.Physics.surfaceBelow(xx, prev - 12, sol);
        if (t === null || Math.abs(t - prev) > 10) break;
        prev = t; if (dir < 0) pts.unshift([xx, t]); else pts.push([xx, t]);
      }
    }
    fires.push({ pts, x: pts[0][0], w: Math.max(12, pts[pts.length - 1][0] - pts[0][0]), y: top0, turns: weapon.patchTurns, weapon, owner: ownerId, tick: {}, seed: Math.random() * 100 });
    MB.FX.burst(x, top0, { kind: 'fire', count: 22, colors: ['#ffe36e', '#ffb020', '#ff7a1a'], speed: 4, life: 30, size: 8, gravity: 0.05, angle: -Math.PI / 2, spread: 1.3 });
  }
  function fireTopAt(f, x) {
    let best = null, bd = Infinity;
    for (const [px, py] of f.pts) { const d = Math.abs(px - x); if (d < bd) { bd = d; best = py; } }
    return bd <= 8 ? best : null;
  }

  // ---------------------------------------------------------------- swarms
  function addSwarm(x, y, weapon, ownerId) {
    const bees = [];
    for (let i = 0; i < weapon.bees; i++) bees.push({ ox: rnd(-14, 14), oy: rnd(-14, 14), ph: rnd(0, TAU), sp: rnd(2.5, 4.5) });
    swarms.push({ x, y: y - 6, vx: 0, vy: -1.5, life: weapon.swarmMs, max: weapon.swarmMs, weapon, owner: ownerId, bees, stingCd: 30, target: null });
    MB.FX.burst(x, y, { kind: 'debris', count: 10, colors: ['#ffbe2e', '#c77a0a', '#ffe9a0'], speed: 4, life: 50, size: 4, gravity: 0.3 });
    MB.Audio.play('hive');
  }

  function nearestAlive(x, y, game) {
    let best = null, bd = Infinity;
    for (const p of game.players) {
      if (p.hp <= 0 || p.y > MB.H) continue;
      const d = Math.hypot(p.x + p.w / 2 - x, p.y + p.h / 2 - y);
      if (d < bd) { bd = d; best = p; }
    }
    return { p: best, d: bd };
  }

  function step(game) {
    const S = MB.STEP_MS;
    for (let i = warnings.length - 1; i >= 0; i--) {
      const w = warnings[i];
      if (--w.t > 0) continue;
      warnings.splice(i, 1);
      MB.Combat.addRaw({ x: w.x - 40, y: -30, vx: 1.2, vy: 4, gravity: 0.22, r: 8, kind: 'meteor', weapon: METEOR, owner: 0, age: 0, windK: 0, fuse: 0, bounce: 0, friction: 0, chaos: 0, rs: 1 });
    }
    const live = game.phase !== 'roundOver' && game.phase !== 'matchOver' && game.phase !== 'intro';
    // Fire patches: contact damage + set on fire.
    for (const f of fires) {
      // Drop flames whose ground was blasted away.
      if (game.stepCount % 15 === 0) {
        const sol = MB.World.solids;
        f.pts = f.pts.filter(([px, py]) => MB.Physics.surfaceBelow(px, py - 4, sol) === py);
        if (!f.pts.length) { f.turns = 0; continue; }
        f.x = f.pts[0][0]; f.w = Math.max(12, f.pts[f.pts.length - 1][0] - f.x);
      }
      if (!live) continue;
      for (const p of game.players) {
        if (p.hp <= 0) continue;
        const cx = p.x + p.w / 2, top = fireTopAt(f, Math.max(f.x, Math.min(f.x + f.w, cx)));
        const inside = top !== null && p.x + p.w > f.x + 2 && p.x < f.x + f.w - 2 && p.y + p.h >= top - 6 && p.y + p.h <= top + 10;
        if (!inside) continue;
        f.tick[p.id] = (f.tick[p.id] || 0) - 1;
        if (f.tick[p.id] <= 0) { f.tick[p.id] = 24; hurt(p, f.weapon.contactDamage, f.owner, game, '#ff8a1f'); ignite(p, f.weapon, f.owner, game); }
      }
    }
    fires = fires.filter(f => f.turns > 0);
    // Swarms: steer toward the nearest fighter, sting on contact.
    for (let i = swarms.length - 1; i >= 0; i--) {
      const sw = swarms[i];
      if (!live) continue;
      sw.life -= S;
      if (sw.life <= 0) { swarms.splice(i, 1); continue; }
      const n = nearestAlive(sw.x, sw.y, game);
      sw.target = n.p;
      if (n.p) {
        const tx = n.p.x + n.p.w / 2, ty = n.p.y + n.p.h * 0.35;
        const dx = tx - sw.x, dy = ty - sw.y, d = Math.hypot(dx, dy) || 1;
        const sp = sw.weapon.beeSpeed;
        sw.vx += (dx / d * sp - sw.vx) * 0.06 + Math.sin(sw.life / 130) * 0.08;
        sw.vy += (dy / d * sp - sw.vy) * 0.06 + Math.cos(sw.life / 170) * 0.08;
        sw.x += sw.vx; sw.y += sw.vy;
        sw.stingCd--;
        if (d < 30 && sw.stingCd <= 0) {
          sw.stingCd = sw.weapon.stingEvery;
          hurt(n.p, sw.weapon.sting, sw.owner, game, '#ffd23f');
          MB.Audio.play('sting');
        }
      }
      if (game.stepCount % 20 === 0) MB.Audio.play('buzz');
    }
  }

  // ---------------------------------------------------------------- drawing
  function drawFires(ctx) {
    const t = performance.now() / 1000;
    for (const f of fires) {
      ctx.save();
      // scorch + glow
      ctx.strokeStyle = 'rgba(40,20,10,.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); f.pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py + 1) : ctx.moveTo(px, py + 1)); ctx.stroke();
      const g = ctx.createRadialGradient(f.x + f.w / 2, f.y, 4, f.x + f.w / 2, f.y, f.w * 0.7);
      g.addColorStop(0, 'rgba(255,170,60,.45)'); g.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(f.x - f.w * 0.2, f.y - f.w * 0.6, f.w * 1.4, f.w * 0.7); ctx.globalCompositeOperation = 'source-over';
      const n = Math.max(3, Math.round(f.w / 13)), fade = Math.min(1, f.turns / 2 + 0.35);
      for (let k = 0; k < n; k++) {
        const fx = f.x + (k + 0.5) * f.w / n, ph = f.seed + k * 1.7, fy = fireTopAt(f, fx) ?? f.y;
        const h = (22 + 10 * Math.sin(t * 7 + ph) + 6 * Math.sin(t * 13 + ph * 2)) * fade, w = f.w / n * 1.25;
        const sway = Math.sin(t * 5 + ph) * 3;
        for (const [col, sc] of [['rgba(255,70,20,.95)', 1], ['rgba(255,160,30,.95)', 0.7], ['rgba(255,245,170,.95)', 0.38]]) {
          ctx.fillStyle = col; ctx.beginPath();
          ctx.moveTo(fx - w * sc / 2, fy);
          ctx.quadraticCurveTo(fx - w * sc / 2, fy - h * sc * 0.6, fx + sway * sc, fy - h * sc);
          ctx.quadraticCurveTo(fx + w * sc / 2, fy - h * sc * 0.6, fx + w * sc / 2, fy);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.restore();
      if (Math.random() < 0.25) MB.FX.burst(f.x + Math.random() * f.w, f.y - 6, { kind: 'smoke', count: 1, colors: ['#7d7a75', '#9a9690'], speed: 0.5, life: 50, size: 4, gravity: -0.04, grow: 0.12 });
      // turns-left badge
      ctx.save(); ctx.font = '900 9px "Lilita One", "Arial Black", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,10,5,.6)'; ctx.beginPath(); ctx.arc(f.x + f.w / 2, f.y + 12, 6.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd34d'; ctx.fillText(String(f.turns), f.x + f.w / 2, f.y + 15.5); ctx.restore();
    }
  }
  function drawWarnings(ctx) {
    const t = performance.now() / 1000;
    for (const w of warnings) {
      const k = 1 - w.t / w.max, pulse = 0.5 + 0.5 * Math.sin(t * 12);
      ctx.save(); ctx.globalAlpha = 0.35 + 0.4 * pulse; ctx.strokeStyle = '#ff5a1f'; ctx.lineWidth = 2.5; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.ellipse(w.x, w.y, 42, 9, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,90,31,' + (0.12 + 0.2 * k) + ')'; ctx.beginPath(); ctx.ellipse(w.x, w.y, 42 * k, 9 * k, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.font = '900 16px "Lilita One", "Arial Black", sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#13213a';
      ctx.strokeText('!', w.x, w.y - 16); ctx.fillStyle = '#ffd34d'; ctx.fillText('!', w.x, w.y - 16);
      ctx.restore();
    }
  }
  function drawSwarms(ctx) {
    const t = performance.now() / 1000;
    for (const sw of swarms) {
      const alive = Math.max(1, Math.round(sw.bees.length * Math.min(1, sw.life / 1500 + 0.2)));
      for (let k = 0; k < alive; k++) {
        const b = sw.bees[k];
        const bx = sw.x + b.ox + Math.cos(t * b.sp + b.ph) * 10, by = sw.y + b.oy + Math.sin(t * b.sp * 1.3 + b.ph) * 7;
        const dir = Math.cos(t * b.sp + b.ph) < 0 ? 1 : -1;
        ctx.save(); ctx.translate(bx, by); ctx.scale(dir * 1.6, 1.6);
        const flap = Math.abs(Math.sin(t * 60 + k)) * 2.6 + 0.8;
        ctx.fillStyle = 'rgba(235,248,255,.85)'; ctx.strokeStyle = '#142238'; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.ellipse(-0.5, -2.6, 1.8, flap, -0.4, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffd23f'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.ellipse(0, 0, 3.4, 2.4, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#142238'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-0.6, -2.1); ctx.lineTo(-0.6, 2.1); ctx.moveTo(1.3, -2); ctx.lineTo(1.3, 2); ctx.stroke();
        ctx.restore();
      }
    }
  }
  // Status visuals on a character (flames / frost), drawn in world space after the rig.
  function drawStatus(ctx, p) {
    const st = p.status;
    if (!st || p.hp <= 0) return;
    const cx = p.x + p.w / 2;
    if (st.burn > 0 && Math.random() < 0.6) MB.FX.burst(cx + rnd(-p.w / 2, p.w / 2), p.y + rnd(p.h * 0.2, p.h * 0.9), { kind: 'fire', count: 1, colors: ['#ffcf3f', '#ff8a1f', '#ff5a1f'], speed: 0.6, life: 20, size: 5, gravity: -0.08 });
    if (st.frozen > 0 || st.frozenActive) {
      ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = '#9fe8ff';
      ctx.beginPath(); ctx.ellipse(cx, p.y + p.h * 0.45, p.w * 0.8, p.h * 0.65, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.fillStyle = '#e8fbff'; ctx.strokeStyle = '#3a8fd1'; ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) { const a = k * 1.7 + performance.now() / 900, x = cx + Math.cos(a) * p.w * 0.6, y = p.y + p.h * 0.5 + Math.sin(a * 1.3) * p.h * 0.35; ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 2.4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 2.4, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }
  }

  MB.Hazards = {
    reset, ignite, freeze, onTurnStart, meteorShower, drawWarnings, addFire, addSwarm, step, drawFires, drawSwarms, drawStatus,
    get fires() { return fires; }, get swarms() { return swarms; }, get warnings() { return warnings; }
  };
})(window.MB);
