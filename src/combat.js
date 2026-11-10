// Combat: firing rules, projectile simulation, explosions, damage, knockback and the
// trajectory guide. The guide and the CPU use the same simulate() as live projectiles.
(function (MB) {
  'use strict';
  let projectiles = [];
  let bursts = [];
  let lastShotStats = null;
  let pending = []; // delayed chain explosions (barrels)
  const BARREL = { id: 'barrel', name: 'Barrel', type: 'rocket', radius: 68, damage: 30, color: '#ff7a1a', shake: 0.6 };

  function weaponOf(p) { return MB.WEAPONS[p.weaponIndex]; }

  // Spawn state for a projectile fired by p right now (deterministic, no animation input).
  function spawnFor(p, weapon, aimDeg, facing, spreadDeg = 0, seed) {
    const m = MB.Rig.muzzleWorld(p, weapon, aimDeg, facing);
    const rad = (aimDeg + spreadDeg) * Math.PI / 180;
    return {
      x: m.x, y: m.y, vx: Math.cos(rad) * weapon.speed * facing, vy: -Math.sin(rad) * weapon.speed,
      gravity: weapon.gravity, r: weapon.projectileR, kind: weapon.type,
      fuse: weapon.fuse ? Math.round(weapon.fuse / MB.STEP_MS) : 0,
      bounce: weapon.bounce || 0, friction: weapon.friction || 0, chaos: weapon.chaos || 0,
      windK: weapon.windK !== undefined ? weapon.windK : (weapon.type === 'burst' ? 0.2 : weapon.type === 'rocket' ? 0.6 : 1),
      rs: (seed === undefined ? (Math.random() * 4294967296) >>> 0 : seed),
      owner: p.id, weaponIndex: MB.WEAPONS.indexOf(weapon), age: 0
    };
  }

  // Returns a reason string when the shot is refused, otherwise null.
  function canFire(p, game) {
    if (game.phase !== 'turn') return 'not-turn';
    if (p.id !== game.activeId) return 'not-active';
    if (p.hp <= 0) return 'dead';
    if (p.firedThisTurn) return 'already-fired';
    if (p.cooldown > 0) return 'cooldown';
    if (p.ammo[p.weaponIndex] <= 0) return 'empty';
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
    p.ammo[p.weaponIndex]--;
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
      const n = bu.weapon.burst - bu.left;
      const spread = n === 0 ? 0 : (Math.random() * 2 - 1) * bu.weapon.spread;
      launch(bu.owner, bu.weapon, bu.aim, bu.facing, spread, bu.shot);
      const m = MB.Rig.muzzleWorld(bu.owner, bu.weapon, bu.aim, bu.facing);
      MB.FX.muzzle(m.x, m.y, Math.atan2(-Math.sin(bu.aim * Math.PI / 180), Math.cos(bu.aim * Math.PI / 180) * bu.facing), bu.weapon);
      MB.FX.casing(bu.owner.x + bu.owner.w / 2, bu.owner.y + 30, bu.facing);
      MB.Rig.onFire(bu.owner, bu.weapon);
      MB.Audio.play('minigun');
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
      if (b.kind === 'rocket' || b.kind === 'meteor') MB.FX.rocketTrail(b.x, b.y, b.vx, b.vy);
      else if (b.kind !== 'burst') { MB.FX.grenadeTrail(b.x, b.y); b.spin += b.vx * 0.12; }
      if (b.kind === 'napalm' && Math.random() < 0.7) MB.FX.burst(b.x, b.y - 4, { kind: 'fire', count: 1, colors: ['#ffcf3f', '#ff8a1f'], speed: 0.4, life: 14, size: 4, gravity: -0.05 });
      if (b.kind === 'frost' && Math.random() < 0.5) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#e8fbff', '#9fe8ff'], speed: 0.6, life: 18, size: 2, gravity: 0.02 });
      if (b.kind === 'crazy') { b.squash = Math.max(0, (b.squash || 0) - 0.12); if (Math.random() < 0.5) MB.FX.burst(b.x, b.y, { count: 1, colors: ['#ff4fa3', '#ffd23f', '#3ddc97', '#39b6ff'], speed: 0.5, life: 16, size: 2.2, gravity: 0 }); }
      if (!ev) continue;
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
      let dmg = MB.Physics.blastDamage(weapon, strength);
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
      // Knockback away from the blast centre.
      const cx = pl.x + pl.w / 2, cy = pl.y + pl.h / 2;
      const dir = Math.sign(cx - x) || (ownerId === 1 ? 1 : -1);
      const kb = (big ? 1 : 0.25) * (2.2 + 5.2 * strength);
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
    fire, canFire, step, preview, resolve, addRaw(b) { projectiles.push(b); }, spawnFor, applyDamage, explode,
    idle() { return projectiles.length === 0 && bursts.length === 0 && pending.length === 0; },
    reset() { projectiles = []; bursts = []; pending = []; MB.Hazards.reset(); },
    get projectiles() { return projectiles; }
  };
})(window.MB);
