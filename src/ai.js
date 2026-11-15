// CPU opponent. It drives the same intents a human would (move, jump, aim, switch, fire)
// and plans shots with the exact projectile simulation used by the game.
(function (MB) {
  'use strict';
  const LEVELS = {
    easy: { error: 9, think: 1100, minScore: 4, aimRate: 1 },
    normal: { error: 4, think: 750, minScore: 8, aimRate: 1 },
    hard: { error: 1.4, think: 500, minScore: 12, aimRate: 1 }
  };
  let plan = null;

  function level() { return LEVELS[(MB.Game.setup && MB.Game.setup.cpuLevel) || 'normal'] || LEVELS.normal; }

  function centre(q) { return [q.x + q.w / 2, q.y + q.h / 2]; }
  function estimateOne(p, enemy, weapon, aim, facing, seed) {
    const spawn = MB.Combat.spawnFor(p, weapon, aim, facing, 0, seed);
    const sim = MB.Physics.simulate(spawn, MB.World.solids, [enemy], 520);
    const e = sim.end;
    if (e.type === 'split' && sim.last) {
      // Banana Barrage: add up the five bananas.
      let tot = 0, dm = 0, self = 0;
      for (const ch of MB.Combat.splitChildren(sim.last)) {
        const r = MB.Physics.simulate(ch, MB.World.solids, [enemy], 300).end;
        if (r.type === 'out' || r.type === 'timeout') continue;
        const w = ch.weapon;
        dm += r.type === 'hit' ? w.damage : MB.Physics.blastDamage(w, MB.Physics.blastFalloff(w.radius, r.x, r.y, enemy));
        self += Math.round(MB.Physics.blastDamage(w, MB.Physics.blastFalloff(w.radius, r.x, r.y, p)) * 0.5);
      }
      tot = dm + (dm >= enemy.hp ? 25 : 0) - self * 1.8 - (self >= p.hp ? 200 : 0);
      return { score: tot, sim, dmgE: dm };
    }
    if (e.type === 'out' || e.type === 'timeout') return { score: -10, sim, dmgE: 0 };
    const fall = (q) => MB.Physics.blastFalloff(weapon.radius, e.x, e.y, q);
    let dmgE = e.type === 'hit' ? weapon.damage : Math.round(MB.Physics.blastDamage(weapon, fall(enemy)) * (weapon.blastMul || 1));
    let dmgS = Math.round(MB.Physics.blastDamage(weapon, fall(p)) * 0.5);
    const [ex, ey] = centre(enemy), [sx, sy] = centre(p);
    const dE = Math.hypot(ex - e.x, ey - e.y), dS = Math.hypot(sx - e.x, sy - e.y);
    if (weapon.type === 'burst') { dmgE *= weapon.burst * 0.7; dmgS *= weapon.burst * 0.7; }
    if (weapon.kind === 'feather') { dmgE *= weapon.count * Math.max(0.25, 0.8 - dE / 900); dmgS = 0; }
    if (weapon.kind === 'boomerang' && e.type === 'hit') dmgE *= 1.6; // likely to hit again on the way back
    if (weapon.type === 'hive') {
      // The swarm goes for whoever is nearest when it is released.
      dmgE = dE < dS ? Math.max(0, 16 - dE / 25) : 0; dmgS = dS <= dE ? 14 : 0;
    }
    if (weapon.type === 'napalm') {
      const onPatch = (q) => Math.abs(q.x + q.w / 2 - e.x) < weapon.patchW / 2 + 20 && Math.abs(q.y + q.h - e.y) < 40;
      if (onPatch(enemy) || e.type === 'hit') dmgE += weapon.burnDamage * weapon.burnTurns + 6;
      if (onPatch(p)) dmgS += weapon.burnDamage * weapon.burnTurns + 6;
    }
    if (weapon.type === 'frost' && dmgE > 0) dmgE += 7; // being slowed is worth something
    const lethalSelf = dmgS >= p.hp ? 200 : 0;
    const kill = dmgE >= enemy.hp ? 25 : 0;
    const near = dmgE > 0 ? 0 : -Math.min(8, dE / 60);
    return { score: dmgE + kill - dmgS * 1.8 - lethalSelf + near, sim, dmgE };
  }
  function estimate(p, enemy, wi, aim, facing) {
    const weapon = wi === 'S' ? MB.SPECIALS[p.charId] : MB.WEAPONS[wi];
    const scarcity = wi === 'S' ? -6 : (p.ammo[wi] <= 1 ? 2 : 0); // a ready special is worth using
    if (weapon.type !== 'crazy') { const r = estimateOne(p, enemy, weapon, aim, facing); r.score -= scarcity; return r; }
    // Crazy ball: average a few possible bounce sequences (it is a gamble).
    let tot = 0, dm = 0, last = null;
    for (const seed of [11, 222, 3333, 44444]) { last = estimateOne(p, enemy, weapon, aim, facing, seed); tot += last.score; dm += last.dmgE; }
    return { score: tot / 4 - scarcity - 3, sim: last.sim, dmgE: dm / 4 };
  }

  function bestShot(p, enemy) {
    let best = null;
    const keys = MB.WEAPONS.map((w, i) => i);
    if (p.meter >= MB.SPECIAL_METER.max) keys.push('S');
    for (const wi of keys) {
      if (wi !== 'S' && p.ammo[wi] <= 0) continue;
      const wdef = wi === 'S' ? MB.SPECIALS[p.charId] : MB.WEAPONS[wi];
      for (const facing of [1, -1]) {
        for (let aim = -10; aim <= 85; aim += (wdef.type === 'crazy' ? 7.5 : wdef.kind === 'quake' ? 200 : 2.5)) {
          const r = estimate(p, enemy, wi, aim, facing);
          if (!best || r.score > best.score) best = { score: r.score, wi, aim, facing, dmg: r.dmgE };
        }
      }
    }
    return best;
  }

  function beginTurn(p, G) {
    plan = { state: 'think', t: 0, moves: 0, moveDir: 0, moveT: 0, shot: null, selected: false, fired: false, jumpT: 0 };
  }
  function reset() { plan = null; }

  function nearestPickup(p, G) {
    let best = null, bd = 1e9;
    for (const it of G.pickups) {
      const want = it.type === 'ammo' ? (MB.Game.totalAmmo(p) <= 2 ? 3 : 1) : it.type === 'health' ? (p.hp < 60 ? 3 : 0.5) : 1;
      const d = Math.abs(it.x - p.x) + Math.abs(it.y - p.y) * 1.5;
      const v = d / want;
      if (v < bd && d < 320) { bd = v; best = it; }
    }
    return best;
  }

  function intent(p, G) {
    const out = { left: false, right: false, jumpPressed: false, jumpHeld: false, down: false, downPressed: false, aimUp: false, aimDown: false };
    if (!plan) beginTurn(p, G);
    const L = level();
    const enemy = MB.Game.other(p);
    plan.t += MB.STEP_MS;
    if (plan.state === 'think') {
      if (plan.t < L.think) return out;
      const out0 = MB.Game.totalAmmo(p) === 0;
      const pick = nearestPickup(p, G);
      const best = out0 ? null : bestShot(p, enemy);
      const timeLeft = G.turnTime;
      if (best && (best.score >= L.minScore || plan.moves >= 2 || timeLeft < 4500)) {
        const err = (Math.random() * 2 - 1) * L.error;
        plan.shot = { wi: best.wi, aim: Math.max(-10, Math.min(85, best.aim + err)), facing: best.facing };
        plan.state = 'aim'; plan.t = 0;
      } else {
        // Reposition: chase a useful pickup, otherwise close the distance.
        const tx = pick && (out0 || Math.random() < 0.6) ? pick.x : enemy.x;
        plan.moveDir = Math.sign(tx - p.x) || 1;
        plan.moveT = 700 + Math.random() * 900;
        plan.state = 'move'; plan.t = 0; plan.moves++;
      }
      return out;
    }
    if (plan.state === 'move') {
      const dir = plan.moveDir;
      // Avoid walking off into water / long drops.
      const ahead = MB.Physics.surfaceBelow(p.x + p.w / 2 + dir * 34, p.y + p.h - 2, MB.World.solids);
      const unsafe = ahead === null || ahead - (p.y + p.h) > 180;
      if (!p.onGround) { out[dir < 0 ? 'left' : 'right'] = true; out.jumpHeld = p.vy < 0; return out; } // keep momentum mid-jump
      if (unsafe && p.onGround) {
        // Is there solid ground within jumping distance on the far side of the gap?
        const feet = p.y + p.h, far = [70, 95, 120, 140].map(d => MB.Physics.surfaceBelow(p.x + p.w / 2 + dir * d, feet - 60, MB.World.solids));
        const landing = far.some(y => y !== null && Math.abs(y - feet) < 70);
        if (landing && Math.abs(p.vx) > 2.4) { out[dir < 0 ? 'left' : 'right'] = true; out.jumpPressed = true; out.jumpHeld = true; return out; }
        if (landing) { out[dir < 0 ? 'left' : 'right'] = true; return out; } // build run-up speed
        plan.state = 'think'; plan.t = L.think * 0.6; return out;
      }
      if (dir < 0) out.left = true; else out.right = true;
      // Jump over obstacles or when stuck.
      plan.jumpT -= MB.STEP_MS;
      if (p.onGround && Math.abs(p.vx) < 0.4 && plan.t > 200 && plan.jumpT <= 0) { out.jumpPressed = true; out.jumpHeld = true; plan.jumpT = 400; }
      if (!p.onGround && p.vy < 0) out.jumpHeld = true;
      if (plan.t > plan.moveT || Math.abs(enemy.x - p.x) < 90) { plan.state = 'think'; plan.t = L.think * 0.4; }
      return out;
    }
    if (plan.state === 'done') {
      // Shot is away: step back from the blast zone while the turn timer runs out.
      if (plan.t < 900 && p.onGround) { if (Math.sign(enemy.x - p.x) > 0) out.left = true; else out.right = true; }
      return out;
    }
    if (plan.state === 'aim') {
      const s = plan.shot;
      if (p.facing !== s.facing) { if (s.facing < 0) out.left = true; else out.right = true; return out; }
      const d = s.aim - p.aim;
      if (Math.abs(d) > 0.8) { if (d > 0) out.aimUp = true; else out.aimDown = true; }
      else if (plan.t > 250 && p.onGround && Math.abs(p.vx) < 0.05 && Math.abs(p.kvx) < 0.05) plan.state = 'fire';
      return out;
    }
    return out;
  }

  function actions(p, G) {
    if (!plan) return;
    if (plan.state === 'aim' && !plan.selected && plan.shot) {
      if (plan.shot.wi === 'S') { if (!p.specialArmed) MB.Game.toggleSpecial(p); }
      else { if (p.specialArmed) MB.Game.toggleSpecial(p); if (p.weaponIndex !== plan.shot.wi) MB.Game.selectWeapon(p, plan.shot.wi); }
      plan.selected = true;
    }
    if (plan.state === 'fire' && !plan.fired) {
      plan.fired = true; plan.state = 'done'; plan.t = 0;
      if (!MB.Combat.fire(p, G)) { plan.fired = false; plan.selected = false; plan.state = 'think'; plan.t = 0; }
    }
  }

  MB.AI = { beginTurn, intent, actions, reset, bestShot };
})(window.MB);
