// Combat: firing rules, projectile simulation, explosions, damage, knockback and the
// trajectory guide. The guide and the CPU use the same simulate() as live projectiles.
(function (MB) {
  'use strict';
  let projectiles = [];
  let bursts = [];
  let lastShotStats = null;

  function weaponOf(p) { return MB.WEAPONS[p.weaponIndex]; }

  // Spawn state for a projectile fired by p right now (deterministic, no animation input).
  function spawnFor(p, weapon, aimDeg, facing, spreadDeg = 0) {
    const m = MB.Rig.muzzleWorld(p, weapon, aimDeg, facing);
    const rad = (aimDeg + spreadDeg) * Math.PI / 180;
    return {
      x: m.x, y: m.y, vx: Math.cos(rad) * weapon.speed * facing, vy: -Math.sin(rad) * weapon.speed,
      gravity: weapon.gravity, r: weapon.projectileR, kind: weapon.type,
      fuse: weapon.type === 'grenade' ? Math.round(weapon.fuse / MB.STEP_MS) : 0,
      bounce: weapon.bounce || 0, friction: weapon.friction || 0, owner: p.id, weaponIndex: MB.WEAPONS.indexOf(weapon), age: 0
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
    return { x: p.x + p.w / 2 + facing * s.back[0], y: p.y + p.h + s.back[1] };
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
    const solids = MB.World.solids;
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const b = projectiles[i];
      const ev = MB.Physics.stepProjectile(b, solids, targetsFor(b.owner, players));
      if (b.kind === 'rocket') MB.FX.rocketTrail(b.x, b.y, b.vx, b.vy);
      else if (b.kind === 'grenade') { MB.FX.grenadeTrail(b.x, b.y); b.spin += b.vx * 0.12; }
      if (!ev) continue;
      if (ev.type === 'bounce') { MB.Audio.play('bounce', ev.strength); MB.FX.dust(ev.x, ev.y + b.r, 0.5); continue; }
      projectiles.splice(i, 1);
      if (ev.type === 'out') continue;
      explode(ev.x, ev.y, MB.WEAPONS[b.weaponIndex], b.owner, ev.type === 'hit' ? ev.target : null, b.shot, game);
    }
  }

  function explode(x, y, weapon, ownerId, direct, shot, game) {
    const big = weapon.radius > 40;
    const carved = MB.World.carve(x, y, weapon.radius);
    let hitPlayer = false;
    const decided = game.phase === 'roundOver' || game.phase === 'matchOver';
    for (const pl of game.players) {
      if (decided || pl.hp <= 0 || pl.invuln > 0) continue;
      let strength = pl === direct ? 1 : MB.Physics.blastFalloff(weapon.radius, x, y, pl);
      if (strength <= 0) continue;
      let dmg = MB.Physics.blastDamage(weapon, strength);
      if (pl.id === ownerId) dmg = Math.max(1, Math.round(dmg * 0.5)); // self-damage is halved
      if (pl.shieldHits > 0) {
        dmg = Math.ceil(dmg * 0.5); pl.shieldHits--;
        MB.FX.floatText(pl.x + pl.w / 2, pl.y - 18, 'SHIELD!', '#7de3ff', 15); MB.Audio.play('shield');
      }
      const before = pl.hp;
      applyDamage(pl, dmg, game);
      hitPlayer = hitPlayer || pl.id !== ownerId;
      if (pl.id !== ownerId && shot && !shot.hit) { shot.hit = true; game.playerById(ownerId).stats.hits++; }
      if (pl.id !== ownerId) game.playerById(ownerId).stats.damage += before - pl.hp; // effective damage only
      // Knockback away from the blast centre.
      const cx = pl.x + pl.w / 2, cy = pl.y + pl.h / 2;
      const dir = Math.sign(cx - x) || (ownerId === 1 ? 1 : -1);
      const kb = (big ? 1 : 0.25) * (2.2 + 5.2 * strength);
      pl.kvx += dir * kb;
      pl.vy = Math.min(pl.vy, -(big ? 2.2 + 4.8 * strength : 0.8 * strength));
      pl.onGround = false; pl.standingOn = null;
      if (cy < y && big) pl.vy -= 1;
    }
    if (direct) MB.FX.impactPuff(x, y);
    MB.FX.explosion(x, y, weapon.radius, weapon, { debris: carved || y > MB.World.map.groundY - 12 ? MB.World.theme.debris : null, hitPlayer });
    MB.Audio.play(big ? 'explosion' : 'smallPop', big ? weapon.radius / 70 : 0.4);
    if (hitPlayer && big) { MB.FX.addHitstop(4); MB.Audio.play('hit'); }
    game.onExplosion(x, y, weapon);
  }

  function applyDamage(pl, dmg, game) {
    if (dmg <= 0) return;
    pl.hp = Math.max(0, pl.hp - dmg);
    pl.flash = 1;
    pl.lastHitAt = performance.now();
    MB.Rig.onHurt(pl);
    MB.FX.damageNumber(pl.x + pl.w / 2, pl.y - 6, dmg);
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
    fire, canFire, step, preview, spawnFor, applyDamage, explode,
    idle() { return projectiles.length === 0 && bursts.length === 0; },
    reset() { projectiles = []; bursts = []; },
    get projectiles() { return projectiles; }
  };
})(window.MB);
