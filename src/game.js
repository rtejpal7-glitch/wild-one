// Match state machine: players, turns, pickups, rounds and match-ending rules.
//
// Phases:  idle (menu backdrop) -> intro -> turn <-> resolving -> roundEnding -> roundOver -> ... -> matchOver
//  - turn:        active player moves/aims/switches/fires; timer runs (never while paused)
//  - resolving:   a shot is in flight; timer paused; ends when projectiles settle
//  - roundEnding: someone is KO'd; remaining projectiles still resolve before the result,
//                 so double KOs become draws instead of first-hit wins
(function (MB) {
  'use strict';
  const S = MB.STEP_MS;
  const G = {
    mode: 'demo', phase: 'idle', players: [], activeId: 1, turnTime: MB.TURN_DURATION, turnLimit: MB.TURN_DURATION,
    round: 1, score: { 1: 0, 2: 0 }, setup: null, pickups: [], pickupTimer: 0, phaseTime: 0,
    banner: null, roundResult: null, matchResult: null, paused: false, stepCount: 0, settleTime: 0, firstTurnOfRound: 1, roundHistory: []
  };

  function makePlayer(slot, charId, loadout, isCPU) {
    const sp = MB.World.spawnPoint(slot);
    const ld = MB.LOADOUTS.find(l => l.id === loadout) || MB.LOADOUTS[0];
    const start = ld.start;
    return {
      id: slot, charId, name: MB.CHARACTERS[charId].name, isCPU: !!isCPU, loadout: ld.id,
      x: sp.x + (MB.PLAYER_W - hitW(charId)) / 2, y: sp.y, w: hitW(charId), h: MB.PLAYER_H, vx: 0, vy: 0, kvx: 0,
      facing: slot === 1 ? 1 : -1, onGround: true, standingOn: null, coyote: 0, jumpBuf: 0, dropFrom: null, dropTimer: 0,
      aim: 25, hp: 100, shieldHits: 0, ammo: ld.ammo.slice(), weaponIndex: start,
      recent: [start, ...MB.WEAPONS.map((w, i) => i).filter(i => i !== start)].slice(0, 3),
      status: { burn: 0, frozen: 0 }, speedMul: 1, jumpMul: 1, meter: 0, specialArmed: false,
      notice: '', noticeTimer: 0, flash: 0, invuln: 0, cooldown: 0, firedThisTurn: false, victory: false, ko: false,
      stats: { shots: 0, hits: 0, damage: 0 }, prevDown: false, aimHold: 0, anim: null, deckAnim: null
    };
  }

  function hitW(charId) { return MB.CHARACTERS[charId].hitW || MB.PLAYER_W; }
  function playerById(id) { return G.players[id - 1]; }
  function active() { return playerById(G.activeId); }
  function other(p) { return G.players[p.id === 1 ? 1 : 0]; }

  // ---------------------------------------------------------------- setup
  function startMatch(setup) {
    G.setup = setup; G.mode = setup.mode;
    G.score = { 1: 0, 2: 0 }; G.round = 1; G.matchResult = null; G.roundHistory = [];
    G.totalStats = { 1: { shots: 0, hits: 0, damage: 0 }, 2: { shots: 0, hits: 0, damage: 0 } };
    startRound();
  }
  function startRound() {
    G.roundToken = (G.roundToken || 0) + 1;
    const s = G.setup;
    const map = MB.MAPS.find(m => m.id === s.mapId) || MB.MAPS[0];
    MB.World.load(map);
    MB.Combat.reset(); MB.FX.clear();
    G.players = [makePlayer(1, s.p1.charId, s.p1.loadout, false), makePlayer(2, s.p2.charId, s.p2.loadout, s.mode === 'cpu')];
    G.pickups = []; G.pickupTimer = 5000 + Math.random() * 3000;
    // Alternate who starts each round so neither player always shoots first.
    G.firstTurnOfRound = G.round % 2 === 1 ? 1 : 2;
    G.activeId = G.firstTurnOfRound;
    G.turnTime = G.turnLimit = MB.TURN_DURATION;
    G.roundResult = null; G.dryTurns = 0; G.turnCount = 0; G.phase = 'intro'; G.phaseTime = 0; G.paused = false;
    G.banner = { text: 'ROUND ' + G.round, sub: 'Best of ' + s.bestOf, t: 0, life: 1500, big: true };
    MB.Input.clear();
    MB.Audio.play('roundStart');
    if (MB.AI) MB.AI.reset();
    if (MB.HUD) MB.HUD.resetRound();
  }
  // Menu backdrop: idle characters on the chosen map, no turns.
  // Swap the backdrop fighters without restarting the scene (used while picking characters).
  function setDemoFighters(c1, c2) {
    if (G.mode !== 'demo' || !G.players.length) return;
    [c1, c2].forEach((cid, i) => {
      const old = G.players[i];
      if (!cid || old.charId === cid) return;
      const q = makePlayer(i + 1, cid, 'balanced');
      q.x = old.x + old.w / 2 - q.w / 2; q.y = old.y; q.facing = old.facing; q.aim = old.aim;
      G.players[i] = q;
    });
  }
  function startDemo(mapId, c1, c2) {
    G.roundToken = (G.roundToken || 0) + 1;
    G.mode = 'demo'; G.phase = 'idle';
    MB.World.load(MB.MAPS.find(m => m.id === mapId) || MB.MAPS[0]);
    MB.Combat.reset(); MB.FX.clear();
    G.players = [makePlayer(1, c1 || 'milo', 'balanced'), makePlayer(2, c2 || 'bao', 'balanced')];
    G.players[0].x = MB.W / 2 + 140; G.players[1].x = MB.W / 2 + 340; G.players[1].facing = -1;
    G.players.forEach(p => { p.aim = 18; });
    G.pickups = []; G.banner = null; G.paused = false;
    G.players.forEach(p => { const t = MB.World.colTop(p.x + p.w / 2); if (t !== null) p.y = t - p.h; });
    if (MB.Camera) MB.Camera.snap();
  }

  function beginTurn(id, reason) {
    G.activeId = id;
    const p = active();
    G.turnLimit = MB.TURN_DURATION;
    G.turnTime = G.turnLimit;
    G.phase = 'turn'; G.phaseTime = 0;
    for (const pl of G.players) { pl.firedThisTurn = false; pl.cooldown = 0; }
    G.banner = turnBanner(p, reason === 'timeout');
    MB.Input.clear();
    MB.Audio.play('turn');
    // Wind changes every turn (map-specific strength) and bends every shot.
    const wmax = MB.World.map.wind || 0;
    G.turnCount = (G.turnCount || 0) + 1;
    MB.World.wind = wmax ? Math.round((Math.random() * 2 - 1) * 10) / 10 * wmax : 0;
    MB.Hazards.onTurnStart(p, G);
    if (MB.World.map.meteors && G.turnCount > 1 && G.turnCount % 2 === 0) MB.Hazards.meteorShower(G, MB.World.map.meteors);
    if (G.phase !== 'turn') return; // burning KO'd the fighter
    if (totalAmmo(p) === 0) { p.notice = 'NO AMMO — GRAB A CRATE!'; p.noticeTimer = 2000; }
    if (p.isCPU && MB.AI) MB.AI.beginTurn(p, G);
  }
  function turnBanner(p, timeout) {
    const name = MB.CHARACTERS[p.charId].name;
    const who = G.mode === 'pvp' ? 'PLAYER ' + p.id : p.isCPU ? 'CPU' : 'YOUR TURN';
    if (timeout) return { text: "TIME'S UP!", sub: name + "'S TURN", t: 0, life: 1200 };
    return { text: name + "'S TURN", sub: who === 'YOUR TURN' ? null : who, t: 0, life: 1100 };
  }
  function endTurn(reason) {
    if (G.phase !== 'turn' && G.phase !== 'resolving') return;
    if (checkAmmoDraw()) return;
    beginTurn(G.activeId === 1 ? 2 : 1, reason);
  }

  function totalAmmo(p) { return p.ammo.reduce((a, b) => a + b, 0); }

  // ---------------------------------------------------------------- weapons
  function recordRecent(p, index) { p.recent = [index, ...p.recent.filter(i => i !== index)].slice(0, 3); }
  // Special meter --------------------------------------------------------
  function addMeter(p, amount) {
    if (!p || !(amount > 0) || G.mode === 'demo') return;
    const max = MB.SPECIAL_METER.max, was = p.meter;
    p.meter = Math.min(max, p.meter + amount);
    if (was < max && p.meter >= max) {
      const sp = MB.SPECIALS[p.charId];
      MB.HUD.toast(MB.CHARACTERS[p.charId].name + ' — ' + sp.name.toUpperCase() + ' READY! ' + (MB.Touch && MB.Touch.enabled() ? '(★)' : '(F)'), '#ffd34d');
      MB.Audio.play('specialReady');
      MB.FX.burst(p.x + p.w / 2, p.y + p.h / 2, { kind: 'star', count: 12, colors: ['#ffe36e', '#fff'], speed: 3, life: 34, size: 4, gravity: 0 });
    }
  }
  function toggleSpecial(p) {
    if (!p || G.phase !== 'turn' || p.id !== G.activeId || p.firedThisTurn || p.hp <= 0) return false;
    if (!p.specialArmed && p.meter < MB.SPECIAL_METER.max) { p.notice = 'SPECIAL NOT READY — ' + Math.floor(p.meter) + '%'; p.noticeTimer = 1200; MB.Audio.play('empty'); return false; }
    p.specialArmed = !p.specialArmed;
    const sp = MB.SPECIALS[p.charId];
    p.notice = p.specialArmed ? sp.name.toUpperCase() + ' ARMED — ' + (MB.Touch && MB.Touch.enabled() ? 'TAP FIRE' : 'SPACE TO FIRE') : 'SPECIAL PUT AWAY'; p.noticeTimer = 1600;
    MB.Audio.play(p.specialArmed ? 'specialArm' : 'weaponSwitch');
    if (MB.Arsenal) MB.Arsenal.refresh();
    return true;
  }

  function selectWeapon(p, index, source) {
    if (!p || index < 0 || index >= MB.WEAPONS.length) return false;
    if (G.phase !== 'turn' || p.id !== G.activeId || p.firedThisTurn || p.hp <= 0) return false;
    if (p.specialArmed) { p.specialArmed = false; if (p.weaponIndex === index) { MB.Audio.play('weaponSwitch'); return true; } }
    if (p.weaponIndex === index) return true;
    p.weaponIndex = index;
    recordRecent(p, index);
    const w = MB.WEAPONS[index];
    p.notice = w.short.toUpperCase() + (p.ammo[index] > 0 ? ' · ' + p.ammo[index] + ' LEFT' : ' · EMPTY'); p.noticeTimer = 1000;
    MB.Audio.play('weaponSwitch');
    if (MB.Arsenal) MB.Arsenal.refresh();
    return true;
  }
  function cycleWeapon(p, dir) {
    const n = MB.WEAPONS.length, d = dir < 0 ? -1 : 1;
    // Prefer the next weapon that still has ammo; fall back to plain cycling.
    for (let k = 1; k <= n; k++) { const i = ((p.weaponIndex + d * k) % n + n) % n; if (p.ammo[i] > 0) return selectWeapon(p, i); }
    return selectWeapon(p, ((p.weaponIndex + d) % n + n) % n);
  }

  // ---------------------------------------------------------------- pickups
  function spawnPickup() {
    if (G.pickups.length >= 3) return;
    for (let tries = 0; tries < 12; tries++) {
      const x = 30 + Math.random() * (MB.W - 84);
      const topY = MB.Physics.surfaceBelow(x + 12, 0, MB.World.solids.filter(o => !o.barrel && !o.mover));
      if (topY === null || topY > MB.World.map.groundY + 40) continue;
      const s = { y: topY };
      if (G.players.some(p => Math.abs(p.x + p.w / 2 - x) < 50 && Math.abs(p.y + p.h - s.y) < 40)) continue;
      const anyLow = G.players.some(p => totalAmmo(p) <= 1);
      const r = Math.random();
      const type = anyLow && r < 0.45 ? 'ammo' : r < 0.4 ? 'health' : r < 0.72 ? 'ammo' : 'shield';
      G.pickups.push({ type, x, y: s.y - 24, w: 24, h: 24, vy: 0, bob: Math.random() * 6.28, born: 0 });
      return;
    }
  }
  function updatePickups() {
    if (G.phase === 'turn') {
      G.pickupTimer -= S;
      if (G.pickupTimer <= 0) { spawnPickup(); G.pickupTimer = 6500 + Math.random() * 6500; }
    }
    for (let i = G.pickups.length - 1; i >= 0; i--) {
      const it = G.pickups[i];
      it.bob += 0.07; it.born++;
      // Fall if its platform was destroyed.
      const top = MB.Physics.surfaceBelow(it.x + it.w / 2, it.y + it.h - 2, MB.World.solids);
      if (top === null || it.y + it.h < top - 0.5) { it.vy = Math.min(10, it.vy + 0.4); it.y += it.vy; if (top !== null && it.y + it.h > top) { it.y = top - it.h; it.vy = 0; } }
      if (it.y > MB.H + 40) { G.pickups.splice(i, 1); continue; }
      for (const p of G.players) {
        if (p.hp <= 0) continue;
        if (MB.Physics.overlaps(p, it)) { collect(p, it); G.pickups.splice(i, 1); break; }
      }
    }
  }
  function collect(p, it) {
    let label = '';
    if (it.type === 'health') { const b = p.hp; p.hp = Math.min(100, p.hp + 25); label = p.hp > b ? '+' + (p.hp - b) + ' HP' : 'HP FULL'; }
    else if (it.type === 'ammo') {
      for (let i = 0; i < MB.WEAPONS.length; i++) p.ammo[i] = Math.min(MB.AMMO_CAPS[i], p.ammo[i] + MB.AMMO_CRATE[i]);
      const sp = 3 + Math.floor(Math.random() * (MB.WEAPONS.length - 3)); // plus one random special
      p.ammo[sp] = Math.min(MB.AMMO_CAPS[sp], p.ammo[sp] + 1);
      label = 'AMMO + ' + MB.WEAPONS[sp].short.toUpperCase();
    }
    else { p.shieldHits = Math.min(4, p.shieldHits + 2); label = 'SHIELD x' + p.shieldHits; }
    MB.FX.pickupBurst(it.x + it.w / 2, it.y + it.h / 2, MB.PICKUP_TYPES[it.type].color);
    MB.FX.floatText(p.x + p.w / 2, p.y - 16, label, MB.PICKUP_TYPES[it.type].color, 16);
    MB.Audio.play('pickup');
    if (MB.Arsenal) MB.Arsenal.refresh();
  }

  // ---------------------------------------------------------------- events from combat
  // Firing no longer ends the turn: the player keeps the full 15 s to reposition.
  // One shot per turn still applies (firedThisTurn), and the timer keeps running.
  function onShotFired(p) { G.banner = null; p.notice = 'SHOT FIRED — KEEP MOVING!'; p.noticeTimer = 1600; }
  function onExplosion() { /* hook for future map events */ }
  function onKnockout(p) {
    if (p.ko) return;
    p.ko = true; p.notice = ''; p.shieldHits = 0;
    MB.Audio.play('ko');
    MB.FX.stars(p.x + p.w / 2, p.y + 10);
    if (G.phase === 'turn' || G.phase === 'resolving') { G.phase = 'roundEnding'; G.phaseTime = 0; }
  }

  function checkAmmoDraw() {
    // Agreed rule: both players out of ammo with nobody KO'd -> draw (unless an ammo crate is up for grabs).
    if (G.players.some(p => totalAmmo(p) > 0)) { G.dryTurns = 0; return false; }
    if (!MB.Combat.idle()) return false;
    G.dryTurns = (G.dryTurns || 0) + 1;
    // A crate on the field gives both fighters a chance to reach it, but not forever:
    // after two dry turns each the round is a draw even if the crate is unreachable.
    if (G.pickups.some(it => it.type === 'ammo') && G.dryTurns <= 4) return false;
    finishRound({ draw: true, reason: 'ammo' });
    return true;
  }

  function finishRound(result) {
    if (G.phase === 'roundOver' || G.phase === 'matchOver') return;
    G.roundResult = result;
    G.players.forEach(p => { G.totalStats[p.id].shots += p.stats.shots; G.totalStats[p.id].hits += p.stats.hits; G.totalStats[p.id].damage += p.stats.damage; });
    if (!result.draw) {
      G.score[result.winner]++;
      playerById(result.winner).victory = true;
    }
    G.roundHistory.push(result.draw ? 0 : result.winner);
    const needed = Math.ceil(G.setup.bestOf / 2);
    const tooMany = G.round >= G.setup.bestOf + 3; // safety valve against endless draws
    if (G.score[1] >= needed || G.score[2] >= needed || tooMany) {
      const w = G.score[1] > G.score[2] ? 1 : G.score[2] > G.score[1] ? 2 : 0;
      G.matchResult = { winner: w, draw: w === 0 };
      G.phase = 'matchOver'; G.phaseTime = 0;
    } else {
      G.phase = 'roundOver'; G.phaseTime = 0;
    }
    G.banner = { text: result.draw ? (result.reason === 'ammo' ? 'OUT OF AMMO — DRAW!' : 'DOUBLE KO — DRAW!') : 'K.O.!', t: 0, life: 1600, big: true };
    MB.Audio.play(result.draw ? 'draw' : 'roundEnd');
    const token = G.roundToken = (G.roundToken || 0) + 1;
    if (MB.Screens) setTimeout(() => { if (G.roundToken === token && (G.phase === 'roundOver' || G.phase === 'matchOver')) MB.Screens.onRoundFinished(G); }, 1500);
  }

  function nextRound() {
    if (G.phase !== 'roundOver') return;
    G.round++;
    startRound();
  }

  // ---------------------------------------------------------------- per-step update
  function humanIntent(p, edges) {
    const I = MB.Input;
    const down = I.isHeld('down');
    const onGroundProper = p.onGround && p.standingOn && p.standingOn.ground;
    const intent = { left: I.isHeld('left'), right: I.isHeld('right'), jumpPressed: edges.includes('jump'), jumpHeld: I.isHeld('jump'), down, downPressed: edges.includes('downPress') || (down && !p.prevDown), crouch: down && onGroundProper, aimUp: I.isHeld('aimUp'), aimDown: I.isHeld('aimDown') };
    p.prevDown = down;
    return intent;
  }
  const NO_INTENT = { left: false, right: false, jumpPressed: false, jumpHeld: false, down: false, downPressed: false, aimUp: false, aimDown: false };

  function step() {
    G.stepCount++;
    G.phaseTime += S;
    if (G.banner) { G.banner.t += S; if (G.banner.t > G.banner.life) G.banner = null; }
    const world = MB.World.physicsWorld();
    const edges = MB.Input.consume();
    const touchAim = MB.Input.consumeAim();
    const act = active();

    if (G.phase === 'intro' && G.phaseTime > 1500) {
      G.banner = { text: 'FIGHT!', t: 0, life: 700, big: true, fight: true };
      MB.Audio.play('fight');
      beginTurn(G.firstTurnOfRound);
      G.banner = { text: 'FIGHT!', t: 0, life: 900, big: true, fight: true, sub: null };
      G.pendingTurnBanner = true;
    }
    if (G.pendingTurnBanner && G.phase === 'turn' && G.phaseTime > 900) {
      G.pendingTurnBanner = false;
      G.banner = turnBanner(active(), false);
    }

    // Intents
    for (const p of G.players) {
      let intent = NO_INTENT;
      const controllable = G.phase === 'turn' && p.id === G.activeId && p.hp > 0;
      if (controllable) {
        if (p.isCPU) intent = MB.AI.intent(p, G);
        else intent = humanIntent(p, edges);
        // Aim: slow for fine control, accelerating while held.
        if (intent.aimUp || intent.aimDown) p.aimHold += S; else p.aimHold = 0;
        const rate = 0.55 + Math.min(1, p.aimHold / 500) * 0.95;
        if (intent.aimUp) p.aim = Math.min(85, p.aim + rate);
        if (intent.aimDown) p.aim = Math.max(-10, p.aim - rate);
        if (touchAim && !p.isCPU) p.aim = Math.max(-10, Math.min(85, p.aim + touchAim));
      }
      p.cooldown = Math.max(0, p.cooldown - S);
      p.noticeTimer = Math.max(0, p.noticeTimer - S); if (p.noticeTimer === 0) p.notice = '';
      p.flash = Math.max(0, p.flash - S / 160);
      p.invuln = Math.max(0, p.invuln - S);
      const wasGround = p.onGround;
      if (p.onGround && p.standingOn && p.standingOn.mover) { p.x = Math.max(0, Math.min(MB.W - p.w, p.x + p.standingOn.vxm)); p.y += p.standingOn.vym; }
      const ev = MB.Physics.stepCharacter(p, p.hp > 0 ? intent : NO_INTENT, world);
      mapFeatures(p);
      if (ev.jumped) { MB.Audio.play('jump'); MB.FX.dust(p.x + p.w / 2, p.y + p.h, 0.6); }
      if (ev.landed && !wasGround) { MB.Rig.onLand(p, ev.landSpeed); if (ev.landSpeed > 4) { MB.Audio.play('land'); MB.FX.dust(p.x + p.w / 2, p.y + p.h, Math.min(1.4, ev.landSpeed / 8)); } }
      // Fell out of the arena: penalty + respawn on the nearest solid ground.
      if (p.y > MB.H + 70) {
        MB.FX.splash(Math.max(10, Math.min(MB.W - 10, p.x + p.w / 2)), MB.World.map.groundY + 30);
        MB.Audio.play('splash');
        if (G.phase === 'turn' && p.id === G.activeId) { G.phase = 'resolving'; G.phaseTime = 0; G.settleTime = 0; G.endReason = 'fell'; } // falling into the sea still ends your turn
        if (p.hp > 0) {
          MB.Combat.applyDamage(p, MB.FALL_PENALTY, G);
          if (p.hp > 0) {
            const r = MB.World.respawnPoint(p.x + p.w / 2);
            p.x = r.x; p.y = r.y; p.vx = 0; p.vy = 0; p.kvx = 0; p.invuln = 900;
            MB.FX.floatText(p.x + p.w / 2, r.y + 40, 'RESPAWN', '#ffffff', 15);
          } else { p.y = MB.H + 400; p.vy = 0; }
        } else { p.y = MB.H + 400; p.vy = 0; }
      }
    }

    // Edge actions for the active human player
    if (G.phase === 'turn' && !act.isCPU && act.hp > 0) {
      for (const e of edges) {
        if (e === 'fire') MB.Combat.fire(act, G);
        else if (e === 'special') toggleSpecial(act);
        else if (e === 'nextWeapon') cycleWeapon(act, 1);
        else if (e === 'prevWeapon') cycleWeapon(act, -1);
        else if (/^weapon\d$/.test(e)) selectWeapon(act, +e.slice(6) - 1);
        if (G.phase !== 'turn') break;
      }
    }
    if (G.phase === 'turn' && act.isCPU && MB.AI) MB.AI.actions(act, G);

    MB.Combat.step(G);
    MB.Hazards.step(G);
    updatePickups();

    // Phase transitions
    if (G.phase === 'turn') {
      G.turnTime -= S;
      if (G.turnTime <= 3000 && Math.ceil(G.turnTime / 1000) !== Math.ceil((G.turnTime + S) / 1000) && G.turnTime > 0) MB.Audio.play('tick');
      if (G.turnTime <= 0) {
        G.turnTime = 0;
        // If a shot is still flying (or someone is still being knocked about), let it settle first.
        const busy = !MB.Combat.idle() || G.players.some(p => p.hp > 0 && p.y <= MB.H && (!p.onGround || Math.abs(p.kvx) >= 0.6));
        if (busy) { G.phase = 'resolving'; G.phaseTime = 0; G.settleTime = 0; G.endReason = act.firedThisTurn ? 'shot' : 'timeout'; }
        else endTurn(act.firedThisTurn ? 'shot' : 'timeout');
      }
    } else if (G.phase === 'resolving') {
      const settled = MB.Combat.idle() && G.players.every(p => p.hp <= 0 || (p.onGround && Math.abs(p.kvx) < 0.6) || p.y > MB.H);
      if (settled) G.settleTime += S; else G.settleTime = 0;
      if (G.settleTime > 450 || (MB.Combat.idle() && G.phaseTime > 6000)) endTurn(G.endReason || 'shot');
    } else if (G.phase === 'roundEnding') {
      // Let every projectile already in flight resolve before judging the round.
      if ((MB.Combat.idle() && G.phaseTime > 500) || G.phaseTime > 4000) {
        const dead = G.players.filter(p => p.hp <= 0);
        if (dead.length >= 2) finishRound({ draw: true, reason: 'double' });
        else if (dead.length === 1) finishRound({ winner: other(dead[0]).id });
        else { G.phase = 'resolving'; G.phaseTime = 0; G.settleTime = 0; G.endReason = 'shot'; }
      }
    }
  }

  // Menu backdrop animation: gentle idle aiming.
  // Bounce pads launch fighters; portals teleport them (keeping their momentum).
  function mapFeatures(p) {
    if (p.hp <= 0) return;
    const feet = p.y + p.h, cx = p.x + p.w / 2;
    for (const sp of MB.World.springs) {
      if (p.onGround && cx > sp.x - 4 && cx < sp.x + sp.w + 4 && feet > sp.y - 10 && feet < sp.y + 9) {
        p.vy = -16; p.onGround = false; p.standingOn = null; p.jumpedThisAir = true; p.jumpCutDone = true; p.coyote = 0;
        sp.squash = 1; MB.Audio.play('boing', 1); MB.FX.dust(cx, feet, 0.8);
      }
    }
    p.portalCd = Math.max(0, (p.portalCd || 0) - 1);
    if (!p.portalCd) for (const pr of MB.World.portals) {
      const cy = p.y + p.h / 2;
      const ina = Math.hypot(cx - pr.a.x, cy - pr.a.y) < pr.r + 6, inb = !ina && Math.hypot(cx - pr.b.x, cy - pr.b.y) < pr.r + 6;
      if (!ina && !inb) continue;
      const to = ina ? pr.b : pr.a;
      MB.FX.pickupBurst(cx, cy, '#b07bff');
      p.x = to.x - p.w / 2; p.y = to.y - p.h / 2; p.onGround = false; p.standingOn = null; p.portalCd = 50;
      MB.FX.pickupBurst(to.x, to.y, '#39d5ff'); MB.Audio.play('portal');
      break;
    }
  }

  function stepDemo() {
    G.stepCount++;
    const world = MB.World.physicsWorld();
    for (const p of G.players) {
      p.aim = 18 + Math.sin(G.stepCount / 70 + p.id * 2) * 14;
      MB.Physics.stepCharacter(p, NO_INTENT, world);
    }
  }

  Object.assign(G, {
    makePlayer, playerById, active, other, startMatch, startRound, startDemo, setDemoFighters, beginTurn, endTurn, nextRound,
    recordRecent, selectWeapon, cycleWeapon, addMeter, toggleSpecial, totalAmmo, onShotFired, onExplosion, onKnockout, step, stepDemo, finishRound
  });
  MB.Game = G;
})(window.MB);
