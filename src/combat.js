// Combat: firing rules, projectile simulation, explosions, damage, knockback and the
// trajectory guide. The guide and the CPU use the same simulate() as live projectiles.
(function (MB) {
  'use strict';
  let projectiles = [];
  let bursts = [];
  let lastShotStats = null;
  let pending = []; // delayed chain explosions (barrels)
  const BARREL = { id: 'barrel', name: 'Barrel', type: 'rocket', radius: 68, damage: 30, color: '#ff7a1a', shake: 0.6 };

  // The weapon the fighter will fire right now (their special once armed).
  function weaponOf(p) { return p.specialArmed ? MB.SPECIALS[p.charId] : MB.WEAPONS[p.weaponIndex]; }

  // Spawn state for a projectile fired by p right now (deterministic, no animation input).
  function spawnFor(p, weapon, aimDeg, facing, spreadDeg = 0, seed) {
    const m = MB.Rig.muzzleWorld(p, weapon, aimDeg, facing);
    const rad = (aimDeg + spreadDeg) * Math.PI / 180;
    const b = {
      x: m.x, y: m.y, vx: Math.cos(rad) * weapon.speed * facing, vy: -Math.sin(rad) * weapon.speed,
      gravity: weapon.gravity, r: weapon.projectileR, kind: weapon.type,
      fuse: weapon.fuse ? Math.round(weapon.fuse / MB.STEP_MS) : 0,
      bounce: weapon.bounce || 0, friction: weapon.friction || 0, chaos: weapon.chaos || 0,
      windK: weapon.windK !== undefined ? weapon.windK : (weapon.type === 'burst' ? 0.2 : weapon.type === 'rocket' ? 0.6 : 1),
      rs: (seed === undefined ? (Math.random() * 4294967296) >>> 0 : seed),
      owner: p.id, weaponIndex: MB.WEAPONS.indexOf(weapon), age: 0
    };
    if (weapon.special) {
      b.weapon = weapon; b.kind = weapon.kind;
      if (weapon.pierce) b.pierce = true;
      if (weapon.kind === 'quake') { // starts at the fighter's feet and rolls along the ground
        b.x = p.x + p.w / 2 + facing * 22; b.y = p.y + p.h; b.vx = facing * weapon.speed; b.vy = 0; b.life = weapon.life;
      }
      if (weapon.kind === 'boomerang') {
        const sp = Math.hypot(b.vx, b.vy) || 1;
        b.ux = b.vx / sp; b.uy = b.vy / sp; b.dec = weapon.dec; b.curve = weapon.curve; b.life = weapon.life;
        b.px = -b.uy; b.py = b.ux; if (b.py > 0) { b.px = -b.px; b.py = -b.py; } // curve upward
        b.ox = b.x; b.oy = b.y; b.skip = {}; b.leg = 0;
      }
    }
    return b;
  }
  // Banana Barrage: the bunch splits into 5 bananas fanning out from its current motion.
  const BANANA = { id: 'banana', name: 'Banana', type: 'rocket', special: true, radius: 46, damage: 22, color: '#ffd23f', shake: 0.35 };
  function splitChildren(b) {
    const out = [];
    for (let k = -2; k <= 2; k++) out.push({ x: b.x, y: b.y, vx: b.vx + k * 1.5, vy: b.vy - 1.6 - Math.abs(k) * 0.35, gravity: 0.3, r: 5, kind: 'bananalet', weapon: BANANA, fuse: 0, bounce: 0, friction: 0, chaos: 0, windK: 0.6, rs: 1, owner: b.owner, weaponIndex: -1, age: 0, shot: b.shot, spin: k });
    return out;
  }

  // Returns a reason string when the shot is refused, otherwise null.
  function canFire(p, game) {
    if (game.phase !== 'turn') return 'not-turn';
    if (p.id !== game.activeId) return 'not-active';
    if (p.hp <= 0) return 'dead';
    if (p.firedThisTurn) return 'already-fired';
    if (p.cooldown > 0) return 'cooldown';
    if (!p.specialArmed && p.ammo[p.weaponIndex] <= 0) return 'empty';
    return null;
  }

  function fire(p, game) {
    const why = canFire(p, game);
    const weapon = weaponOf(p);
    if (why === 'empty') {
      MB.Audio.play('empty');
      p.notice = 'OUT OF AMMO — SWITCH WEAPON'; p.noticeTimer = 1500;
      return false;
    }
    if (why) return false;
    if (p.specialArmed) return fireSpecial(p, game, weapon);
    p.ammo[p.weaponIndex]--;
    MB.Game.addMeter(p, MB.SPECIAL_METER.perShot);
    p.firedThisTurn = true;
    p.cooldown = weapon.cooldown;
    p.stats.shots++;
    lastShotStats = { owner: p.id, hit: false };
    MB.Game.recordRecent(p, p.weaponIndex);
    MB.Rig.onFire(p, weapon);
    p.notice = weapon.short.toUpperCase() + ': ' + p.ammo[p.weaponIndex] + ' LEFT'; p.noticeTimer = 1000;
    const aim = p.aim, facing = p.facing;
    if (weapon.type === 'burst') {
      bursts.push({ owner: p, weapon, aim, facing, left: weapon.burst, timer: 0, shot: lastShotStats });
      MB.Audio.play('spinUp');
    } else {
      launch(p, weapon, aim, facing, 0, lastShotStats);
      if (weapon.type === 'rocket') {
        MB.Audio.play('rocket');
        const back = backWorld(p, weapon, aim, facing);
        if (back) MB.FX.backblast(back.x, back.y, Math.atan2(-Math.sin(-aim * Math.PI / 180), -Math.cos(aim * Math.PI / 180) * facing));
        const m = MB.Rig.muzzleWorld(p, weapon, aim, facing);
        MB.FX.muzzle(m.x, m.y, Math.atan2(-Math.sin(aim * Math.PI / 180), Math.cos(aim * Math.PI / 180) * facing), weapon);
      } else MB.Audio.play('grenadeThrow');
    }
    game.onShotFired(p);
    return true;
  }

  function fireSpecial(p, game, weapon) {
    p.specialArmed = false; p.meter = 0;
    p.firedThisTurn = true; p.cooldown = 900; p.stats.shots++;
    lastShotStats = { owner: p.id, hit: false };
    MB.Rig.onFire(p, weapon);
    const aim = p.aim, facing = p.facing;
    p.notice = weapon.name.toUpperCase() + '!'; p.noticeTimer = 1400;
    MB.HUD.toast(MB.CHARACTERS[p.charId].name + ': ' + weapon.name.toUpperCase() + '!', '#ffd34d');
    MB.Audio.play('specialFire');
    MB.FX.shake(0.25);
    MB.FX.burst(p.x + p.w / 2, p.y + p.h / 2, { kind: 'star', count: 10, colors: ['#ffe36e', '#ffffff', weapon.color], speed: 3.5, life: 30, size: 4, gravity: 0 });
    if (weapon.kind === 'feather') {
      bursts.push({ owner: p, weapon, aim, facing, left: weapon.count, timer: 0, shot: lastShotStats, fan: true });
    } else {
      launch(p, weapon, aim, facing, 0, lastShotStats);
      if (weapon.kind === 'quake') { MB.FX.dust(p.x + p.w / 2, p.y + p.h, 1.6); MB.FX.shake(0.5); MB.Audio.play('explosion', 0.7); }
      else if (weapon.held.twoHanded) { const m = MB.Rig.muzzleWorld(p, weapon, aim, facing); MB.FX.muzzle(m.x, m.y, Math.atan2(-Math.sin(aim * Math.PI / 180), Math.cos(aim * Math.PI / 180) * facing), { type: 'rocket' }); }
    }
    game.onShotFired(p);
    return true;
  }

  function backWorld(p, weapon, aim, facing) {
    const c = MB.CHARACTERS[p.charId];
    const s = MB.Rig.solveHold(c, weapon, -aim * Math.PI / 180, 0);
    if (!s.back) return null;
    const [kx, ky] = MB.Rig.crouchScale(p);
    return { x: p.x + p.w / 2 + facing * s.back[0] * kx, y: p.y + p.h + s.back[1] * ky };
  }

  function launch(p, weapon, aim, facing, spread, shot) {
    const b = spawnFor(p, weapon, aim, facing, spread);
    b.shot = shot;
    b.spin = 0;
    projectiles.push(b);
    return b;
  }

  function targetsFor(ownerId, players) {
    return players.filter(pl => pl.id !== ownerId && pl.hp > 0);
  }

  function step(game) {
    const players = game.players;
    // Rapid-fire bursts spawn rounds over several steps.
    for (let i = bursts.length - 1; i >= 0; i--) {
      const bu = bursts[i];
      if (bu.timer-- > 0) continue;
      const n = (bu.weapon.burst || bu.weapon.count) - bu.left;
      const spread = bu.fan ? -bu.weapon.fanDeg + 2 * bu.weapon.fanDeg * n / (bu.weapon.count - 1) : (n === 0 ? 0 : (Math.random() * 2 - 1) * bu.weapon.spread);
      launch(bu.owner, bu.weapon, bu.aim, bu.facing, spread, bu.shot);
      const m = MB.Rig.muzzleWorld(bu.owner, bu.weapon, bu.aim, bu.facing);
      MB.FX.muzzle(m.x, m.y, Math.atan2(-Math.sin(bu.aim * Math.PI / 180), Math.cos(bu.aim * Math.PI / 180) * bu.facing), bu.weapon);
      if (!bu.fan) MB.FX.casing(bu.owner.x + bu.owner.w / 2, bu.owner.y + 30, bu.facing);
      MB.Rig.onFire(bu.owner, bu.weapon);
      MB.Audio.play(bu.fan ? 'whoosh' : 'minigun');
      MB.FX.shake(0.05);
      bu.left--; bu.timer = bu.weapon.burstInterval - 1;
      if (bu.left <= 0) bursts.splice(i, 1);
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      if (--pending[i].t > 0) continue;
      const pb = pending.splice(i, 1)[0];
      explode(pb.x, pb.y, BARREL, pb.owner, null, null, game);
    }
    const solids = MB.World.solids;
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const b = projectiles[i];
      const ev = MB.Physics.stepProjectile(b, solids, targetsFor(b.owner, players));
      if (b.kind === 'rocket' || b.kind === 'meteor' || b.kind === 'shell') MB.FX.rocketTrail(b.x, b.y, b.vx, b.vy);
      else if (b.kind === 'quake') { if (b.age % 2 === 0) { MB.FX.dust(b.x, b.y, 0.8); MB.FX.debris(b.x, b.y - 2, MB.World.theme.debris, 1); } if (b.age % 8 === 0) MB.FX.shake(0.06); }
      else if (b.kind === 'bamboo') { if (Math.random() < 0.6) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#c8f27a', '#9be05a'], speed: 0.4, life: 14, size: 2, gravity: 0 }); }
      else if (b.kind === 'boomerang') { if (Math.random() < 0.5) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#ffc56a', '#ff8a1f'], speed: 0.3, life: 12, size: 2, gravity: 0 }); }
      else if (b.kind !== 'burst') { MB.FX.grenadeTrail(b.x, b.y); b.spin += b.vx * 0.12; }
      if (b.kind === 'napalm' && Math.random() < 0.7) MB.FX.burst(b.x, b.y - 4, { kind: 'fire', count: 1, colors: ['#ffcf3f', '#ff8a1f'], speed: 0.4, life: 14, size: 4, gravity: -0.05 });
      if (b.kind === 'frost' && Math.random() < 0.5) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#e8fbff', '#9fe8ff'], speed: 0.6, life: 18, size: 2, gravity: 0.02 });
      if (b.kind === 'crazy') { b.squash = Math.max(0, (b.squash || 0) - 0.12); if (Math.random() < 0.5) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#ff4fa3', '#ffd23f', '#3ddc97', '#39b6ff'], speed: 0.5, life: 16, size: 2.2, gravity: 0 }); }
      if (!ev) continue;
      if (ev.type === 'split') {
        projectiles.splice(i, 1);
        projectiles.push(...splitChildren(b));
        MB.Audio.play('boing', 1); MB.FX.burst(ev.x, ev.y, { kind: 'star', count: 8, colors: ['#ffe36e', '#fff'], speed: 3, life: 20, size: 3, gravity: 0 });
        continue;
      }
      if (b.kind === 'boomerang' && ev.type === 'hit') {
        // Each fighter can be hit once on the way out and once on the way back.
        b.skip[ev.target.id + ':' + b.leg] = true;
        const pl = ev.target, w = b.weapon, before = pl.hp;
        if (pl.invuln <= 0 && game.phase !== 'roundOver' && game.phase !== 'matchOver') {
          const dmg = pl.id === b.owner ? Math.round(w.damage * 0.5) : w.damage;
          applyDamage(pl, dmg, game);
          const shooter = game.playerById(b.owner);
          if (shooter && pl.id !== b.owner) { shooter.stats.damage += before - pl.hp; if (b.shot && !b.shot.hit) { b.shot.hit = true; shooter.stats.hits++; } }
          MB.Game.addMeter(pl, (before - pl.hp) * MB.SPECIAL_METER.perDamageTaken);
          pl.kvx += Math.sign(b.vx || 1) * w.knock;
          MB.FX.impactPuff(ev.x, ev.y); MB.FX.shake(0.3); MB.FX.addHitstop(3); MB.Audio.play('hit');
        }
        continue;
      }
      if (ev.type === 'bounce') {
        if (b.kind === 'crazy') { MB.Audio.play('boing', ev.strength); b.squash = 1; MB.FX.burst(ev.x, ev.y, { kind: 'star', count: 2, colors: ['#ffe36e', '#ff9ad5'], speed: 2, life: 18, size: 3, gravity: 0 }); }
        else MB.Audio.play('bounce', ev.strength);
        MB.FX.dust(ev.x, ev.y + b.r, 0.5); continue;
      }
      projectiles.splice(i, 1);
      if (ev.type === 'out') continue;
      if (b.kind === 'meteor') { explode(ev.x, ev.y, b.weapon, 0, ev.type === 'hit' ? ev.target : null, null, game); continue; }
      resolve(b, ev, game);
    }
  }

  // What happens when a projectile ends (impact, direct hit or fuse).
  function resolve(b, ev, game) {
    const weapon = b.weapon || MB.WEAPONS[b.weaponIndex];
    const direct = ev.type === 'hit' ? ev.target : null;
    if (weapon.type === 'hive') {
      MB.Hazards.addSwarm(ev.x, ev.y, weapon, b.owner);
      if (b.shot && direct && direct.id !== b.owner) { b.shot.hit = true; game.playerById(b.owner).stats.hits++; }
      game.onExplosion(ev.x, ev.y, weapon);
      return;
    }
    explode(ev.x, ev.y, weapon, b.owner, direct, b.shot, game);
    if (weapon.type === 'napalm') {
      MB.Hazards.addFire(ev.x, ev.y, weapon, b.owner, game);
      for (const pl of game.players) if (pl.hp > 0 && MB.Physics.blastFalloff(weapon.radius * 1.8, ev.x, ev.y, pl) > 0) MB.Hazards.ignite(pl, weapon, b.owner, game);
      MB.Audio.play('ignite');
    }
  }

  function explode(x, y, weapon, ownerId, direct, shot, game) {
    const big = weapon.radius > 40;
    const carved = weapon.type === 'frost' || weapon.type === 'napalm' ? false : MB.World.carve(x, y, weapon.radius);
    let hitPlayer = false;
    const decided = game.phase === 'roundOver' || game.phase === 'matchOver';
    for (const pl of game.players) {
      if (decided || pl.hp <= 0 || pl.invuln > 0) continue;
      let strength = pl === direct ? 1 : MB.Physics.blastFalloff(weapon.radius, x, y, pl);
      if (strength <= 0) continue;
      let dmg = pl === direct ? weapon.damage : Math.round(MB.Physics.blastDamage(weapon, strength) * (weapon.blastMul || 1));
      if (ownerId && pl.id === ownerId) dmg = Math.max(1, Math.round(dmg * 0.5)); // self-damage is halved
      if (pl.shieldHits > 0) {
        dmg = Math.ceil(dmg * 0.5); pl.shieldHits--;
        MB.FX.floatText(pl.x + pl.w / 2, pl.y - 18, 'SHIELD!', '#7de3ff', 15); MB.Audio.play('shield');
      }
      const before = pl.hp;
      applyDamage(pl, dmg, game);
      if (weapon.freezeTurns) MB.Hazards.freeze(pl, weapon);
      hitPlayer = hitPlayer || pl.id !== ownerId;
      const shooter = game.playerById(ownerId);
      if (shooter && pl.id !== ownerId && shot && !shot.hit) { shot.hit = true; shooter.stats.hits++; }
      if (shooter && pl.id !== ownerId) shooter.stats.damage += before - pl.hp; // effective damage only
      // Special meter: dealing damage charges it most (not from specials), taking hits charges a bit.
      if (shooter && pl.id !== ownerId && !weapon.special) MB.Game.addMeter(shooter, (before - pl.hp) * MB.SPECIAL_METER.perDamage);
      if (ownerId !== pl.id) MB.Game.addMeter(pl, (before - pl.hp) * MB.SPECIAL_METER.perDamageTaken);
      // Knockback away from the blast centre.
      const cx = pl.x + pl.w / 2, cy = pl.y + pl.h / 2;
      const dir = Math.sign(cx - x) || (ownerId === 1 ? 1 : -1);
      const kb = (big ? 1 : 0.25) * (2.2 + 5.2 * strength) * (weapon.knock || 1);
      pl.kvx += dir * kb;
      pl.vy = Math.min(pl.vy, -(big ? 2.2 + 4.8 * strength : 0.8 * strength));
      pl.onGround = false; pl.standingOn = null;
      if (cy < y && big) pl.vy -= 1;
    }
    // Explosive barrels caught in the blast go off a moment later (chain reactions!).
    const sol = MB.World.solids;
    for (let i = sol.length - 1; i >= 0; i--) {
      const br = sol[i];
      if (!br.barrel || MB.Physics.blastFalloff(Math.max(weapon.radius, 18), x, y, br) <= 0) continue;
      sol.splice(i, 1);
      pending.push({ t: 9, x: br.x + br.w / 2, y: br.y + br.h / 2, owner: ownerId });
    }
    if (direct) MB.FX.impactPuff(x, y);
    if (weapon.type === 'frost') MB.FX.frostBlast(x, y, weapon.radius);
    else MB.FX.explosion(x, y, weapon.radius, weapon, { debris: carved || y > MB.World.map.groundY - 12 ? MB.World.theme.debris : null, hitPlayer });
    MB.Audio.play(weapon.type === 'frost' ? 'frost' : big ? 'explosion' : 'smallPop', big ? weapon.radius / 70 : 0.4);
    if (hitPlayer && big) { MB.FX.addHitstop(4); MB.Audio.play('hit'); }
    game.onExplosion(x, y, weapon);
  }

  function applyDamage(pl, dmg, game, opts) {
    if (dmg <= 0) return;
    pl.hp = Math.max(0, pl.hp - dmg);
    pl.flash = 1;
    pl.lastHitAt = performance.now();
    MB.Rig.onHurt(pl);
    MB.FX.damageNumber(pl.x + pl.w / 2, pl.y - 6, dmg, opts && opts.color ? { color: opts.color, size: 15 } : undefined);
    MB.Audio.play('hurt');
    if (pl.hp <= 0) game.onKnockout(pl);
  }

  // Trajectory guide for the active player's current weapon/aim.
  function preview(p, game) {
    const weapon = weaponOf(p);
    const spawn = spawnFor(p, weapon, p.aim, p.facing, 0);
    const sim = MB.Physics.simulate(spawn, MB.World.solids, targetsFor(p.id, game.players), 600);
    return { sim, weapon, spawn };
  }

  MB.Combat = {
    fire, canFire, step, preview, resolve, weaponOf, splitChildren, addRaw(b) { projectiles.push(b); }, spawnFor, applyDamage, explode,
    idle() { return projectiles.length === 0 && bursts.length === 0 && pending.length === 0; },
    reset() { projectiles = []; bursts = []; pending = []; MB.Hazards.reset(); },
    get projectiles() { return projectiles; }
  };
})(window.MB);
