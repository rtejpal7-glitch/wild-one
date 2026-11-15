// Automated gameplay verification for Milo & Bao. Run: node test.js [filter]
const { chromium } = require('playwright');
const URL = process.env.GAME_URL || 'http://localhost:8766/index.html';
const results = [];
function ok(name, cond, info = '') { results.push({ name, pass: !!cond, info }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  — ' + info : '')); }

async function newGame(b, opts = {}) {
  const p = await b.newPage({ viewport: { width: 1000, height: 560 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL); await p.waitForTimeout(900);
  // Start a match directly through the public API (menus are tested separately).
  await p.evaluate((o) => {
    const setup = { mode: o.mode || 'pvp', p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: o.map || 'meadow', bestOf: 3, cpuLevel: 'normal' };
    MB.Screens.hideAll(); MB.Game.startMatch(setup); MB.Input.setContext('game');
    window.__explosions = [];
    const orig = MB.Game.onExplosion;
    MB.Game.onExplosion = function (x, y, w) { window.__explosions.push({ x, y, weapon: w.id, t: MB.Game.stepCount }); return orig.apply(this, arguments); };
  }, opts);
  // Skip the intro
  await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
  return { p, errs };
}
const st = (p, fn, arg) => p.evaluate(fn, arg);
const P1 = (p) => p.evaluate(() => { const q = MB.Game.players[0]; return { x: q.x, y: q.y, vx: q.vx, facing: q.facing, onGround: q.onGround, aim: q.aim, wi: q.weaponIndex, recent: q.recent.slice(), ammo: q.ammo.slice(), hp: q.hp }; });

(async () => {
  const filter = process.argv[2] || '';
  const b = await chromium.launch();
  const run = async (name, fn) => { if (filter && !name.includes(filter)) return; try { await fn(); } catch (e) { ok(name + ' (exception)', false, e.message.split('\n')[0]); } };

  await run('controls', async () => {
    const { p, errs } = await newGame(b);
    const a = await P1(p);
    await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500);
    const mid = await P1(p);
    await p.keyboard.up('ArrowRight'); await p.waitForTimeout(400);
    const c = await P1(p);
    ok('Right arrow moves right while held', mid.x > a.x + 40, `x ${a.x.toFixed(1)} -> ${mid.x.toFixed(1)}`);
    ok('Movement stops after release (decelerates)', Math.abs(c.vx) < 0.01 && c.x - mid.x < 32, `vx=${c.vx.toFixed(2)} drift=${(c.x - mid.x).toFixed(1)}`);
    await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(300); await p.keyboard.up('ArrowLeft'); await p.waitForTimeout(300);
    const d = await P1(p);
    ok('Left arrow moves left and flips facing', d.x < c.x - 15 && d.facing === -1, `x ${c.x.toFixed(1)} -> ${d.x.toFixed(1)} facing ${d.facing}`);
    // Jump
    await p.keyboard.down('ArrowUp'); await p.waitForTimeout(250);
    const j = await P1(p); await p.keyboard.up('ArrowUp');
    await p.waitForTimeout(1200);
    const l = await P1(p);
    ok('Up arrow jumps', j.y < d.y - 40 && !j.onGround, `y ${d.y.toFixed(1)} -> ${j.y.toFixed(1)}`);
    ok('Landing restores grounded state', l.onGround && Math.abs(l.y - d.y) < 0.5, `y=${l.y.toFixed(2)} onGround=${l.onGround}`);
    // Simultaneous keys: run right + jump
    await p.keyboard.down('ArrowRight'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(300);
    const s = await P1(p); await p.keyboard.up('ArrowUp'); await p.keyboard.up('ArrowRight'); await p.waitForTimeout(1200);
    ok('Simultaneous right + jump', s.x > l.x + 15 && s.y < l.y - 30, `dx=${(s.x - l.x).toFixed(1)} dy=${(s.y - l.y).toFixed(1)}`);
    // Aim keys
    const a0 = (await P1(p)).aim;
    await p.keyboard.down('KeyA'); await p.waitForTimeout(400); await p.keyboard.up('KeyA');
    const a1 = (await P1(p)).aim;
    await p.keyboard.down('KeyS'); await p.waitForTimeout(300); await p.keyboard.up('KeyS');
    const a2 = (await P1(p)).aim;
    ok('A aims up, S aims down', a1 > a0 + 5 && a2 < a1 - 3, `${a0.toFixed(1)} -> ${a1.toFixed(1)} -> ${a2.toFixed(1)}`);
    // Shift held should not break bindings (code-based input)
    await p.keyboard.down('Shift'); await p.keyboard.down('KeyW'); await p.waitForTimeout(250); await p.keyboard.up('KeyW'); await p.keyboard.up('Shift');
    ok('Aim works with Shift held (code-based bindings)', (await P1(p)).aim > a2 + 2);
    // No page scrolling
    const scroll = await st(p, () => window.scrollY + document.documentElement.scrollTop);
    ok('No browser scrolling from game keys', scroll === 0);
    // Blur clears held keys
    await p.keyboard.down('ArrowRight'); await p.waitForTimeout(100);
    await st(p, () => window.dispatchEvent(new Event('blur')));
    await p.waitForTimeout(400);
    const bl = await P1(p); await p.keyboard.up('ArrowRight');
    ok('Window blur releases held keys', Math.abs(bl.vx) < 0.01, `vx=${bl.vx.toFixed(2)}`);
    ok('No page errors (controls)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('drop-through', async () => {
    const { p } = await newGame(b);
    // Put Milo on the first floating island and press Down.
    await st(p, () => { const q = MB.Game.players[0]; const s = MB.World.solids.find(s => !s.ground); q.x = s.x + 40; q.y = s.y - q.h - 2; q.vy = 0; });
    await p.waitForTimeout(300);
    const on = await st(p, () => { const q = MB.Game.players[0]; return { onGround: q.onGround, platform: q.standingOn && !q.standingOn.ground, y: q.y }; });
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(900);
    const after = await st(p, () => { const q = MB.Game.players[0]; return { y: q.y, ground: q.standingOn && q.standingOn.ground }; });
    ok('Down arrow drops through a floating island', on.platform && after.ground && after.y > on.y + 50, JSON.stringify({ on, after }));
    // One-way islands: walking/jumping into an island from the side or below passes through.
    await st(p, () => { const q = MB.Game.players[0]; const pl = MB.World.solids.find(s => !s.ground && !s.barrel && !s.mover); q.x = pl.x - q.w - 4; q.y = pl.y - 20; q.vy = 0; q.kvx = 7; window.__pl = pl; });
    await p.waitForTimeout(250);
    const side = await st(p, () => { const q = MB.Game.players[0], pl = window.__pl; return { passed: q.x > pl.x + 10, x: q.x, plx: pl.x }; });
    ok('Floating islands no longer block movement from the side', side.passed, JSON.stringify(side));
    // Embedded recovery: place player inside the ground
    await st(p, () => { const q = MB.Game.players[0]; const c = MB.World.solids.find(s => s.col && s.x > 600); q.x = c.x; q.y = c.y - 30; q.vy = 0; q.kvx = 0; });
    await p.waitForTimeout(100);
    const emb = await st(p, () => { const q = MB.Game.players[0]; return MB.World.solids.some(s => s.col && q.x < s.x + s.w - 0.02 && q.x + q.w > s.x + 0.02 && q.y < s.y + s.h - 0.02 && q.y + q.h > s.y + 0.02); });
    ok('Character never stays embedded in the ground', !emb);
    // Crouch: hold Down on the ground -> shorter hitbox, feet planted; release -> stand
    await st(p, () => { const q = MB.Game.players[0]; q.x = 700; q.y = MB.World.colTop(720) - q.h - 2; q.vy = 0; q.kvx = 0; });
    await p.waitForTimeout(300);
    const feet0 = await st(p, () => { const q = MB.Game.players[0]; return q.y + q.h; });
    await p.keyboard.down('ArrowDown'); await p.waitForTimeout(250);
    const cr = await st(p, () => { const q = MB.Game.players[0]; return { h: q.h, feet: q.y + q.h }; });
    await p.keyboard.up('ArrowDown'); await p.waitForTimeout(250);
    const up = await st(p, () => MB.Game.players[0].h);
    ok('Holding Down on the ground crouches (shorter hitbox, feet planted)', cr.h < 45 && Math.abs(cr.feet - feet0) < 1, JSON.stringify({ cr, feet0 }));
    ok('Releasing Down stands back up', up === 62, 'h=' + up);
    await p.close();
  });

  await run('weapons', async () => {
    const { p, errs } = await newGame(b);
    await p.keyboard.press('Digit2'); await p.waitForTimeout(100);
    let s = await P1(p);
    ok('Key 2 selects grenade', s.wi === 1, 'wi=' + s.wi);
    await p.keyboard.press('Digit3'); await p.waitForTimeout(100);
    s = await P1(p);
    ok('Key 3 selects minigun; recent list is distinct & ordered', s.wi === 2 && JSON.stringify(s.recent) === '[2,1,0]', JSON.stringify(s.recent));
    await p.keyboard.press('KeyQ'); await p.waitForTimeout(100);
    s = await P1(p);
    ok('Q cycles to next weapon', s.wi === 3 && JSON.stringify(s.recent) === '[3,2,1]', `wi=${s.wi} recent=${JSON.stringify(s.recent)}`);
    // Deck layout must match game state
    const lay = await st(p, () => { const q = MB.Game.players[0]; const L = MB.HUD.deckLayout(q); return { center: L[L.length - 1].index, all: L.map(c => c.index), wi: q.weaponIndex }; });
    ok('Foreground card == equipped weapon; no duplicate cards', lay.center === lay.wi && new Set(lay.all).size === 3, JSON.stringify(lay));
    // Mouse click on a side card (convert logical coords to page coords)
    const target = await st(p, () => { const q = MB.Game.players[0]; const c = MB.HUD.deckLayout(q)[0]; const r = MB.debug.canvas.getBoundingClientRect(); return { x: r.left + c.cx * r.width / 1000, y: r.top + c.cy * r.height / 560, index: c.index }; });
    await p.mouse.click(target.x, target.y); await p.waitForTimeout(150);
    s = await P1(p);
    ok('Mouse click on deck card equips that weapon', s.wi === target.index, `clicked ${target.index}, wi=${s.wi}`);
    // Arsenal: open, arrows browse without moving the player, Enter equips
    const before = await P1(p);
    await p.keyboard.press('Tab'); await p.waitForTimeout(150);
    const ctxOpen = await st(p, () => MB.Input.getContext());
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(250);
    const mid = await P1(p);
    const focusIdx = await st(p, () => [...document.querySelectorAll('.weapon-card')].findIndex(c => c.classList.contains('keyboard-focused')));
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    s = await P1(p);
    const ctxAfter = await st(p, () => MB.Input.getContext());
    ok('Arsenal opens with Tab and owns the keyboard', ctxOpen === 'arsenal');
    ok('Arrow keys in arsenal do not move the character', Math.abs(mid.x - before.x) < 0.01);
    ok('Enter equips the focused arsenal card and closes it', s.wi === focusIdx && ctxAfter === 'game', `focus=${focusIdx} wi=${s.wi} ctx=${ctxAfter}`);
    const fg = await st(p, () => { const q = MB.Game.players[0]; const L = MB.HUD.deckLayout(q); return L[L.length - 1].index === q.weaponIndex; });
    ok('Deck stays in sync after arsenal selection', fg);
    // Fire: ammo decreases only for the selected weapon, once
    await p.keyboard.press('Digit1'); await p.waitForTimeout(80);
    const pre = await P1(p);
    await p.keyboard.press('Space'); await p.waitForTimeout(60);
    await p.keyboard.press('Space'); await p.waitForTimeout(60);
    const post = await P1(p);
    ok('Firing uses the selected weapon & spends exactly 1 ammo', post.ammo[0] === pre.ammo[0] - 1 && post.ammo[1] === pre.ammo[1] && post.ammo[2] === pre.ammo[2], JSON.stringify({ pre: pre.ammo, post: post.ammo }));
    const phase = await st(p, () => ({ phase: MB.Game.phase, active: MB.Game.activeId }));
    ok('Firing does NOT end the turn early', phase.phase === 'turn' && phase.active === 1, JSON.stringify(phase));
    const t0 = await st(p, () => MB.Game.turnTime); await p.waitForTimeout(300); const t1 = await st(p, () => MB.Game.turnTime);
    ok('Turn timer keeps running after firing', t1 < t0 - 150, `${t0} -> ${t1}`);
    const mx0 = (await P1(p)).x; await p.keyboard.down('ArrowRight'); await p.waitForTimeout(300); await p.keyboard.up('ArrowRight'); const mx1 = (await P1(p)).x;
    ok('Player can still move after firing', mx1 > mx0 + 20, `${mx0.toFixed(1)} -> ${mx1.toFixed(1)}`);
    const a3 = (await P1(p)).ammo.slice(); await p.keyboard.press('Space'); await p.waitForTimeout(80);
    ok('Only one shot per turn', JSON.stringify((await P1(p)).ammo) === JSON.stringify(a3));
    await p.waitForTimeout(1500);
    ok('Turn still belongs to the shooter until the 15 s run out', (await st(p, () => MB.Game.activeId)) === 1);
    // Selection blocked after firing
    const blocked = await st(p, () => MB.Game.selectWeapon(MB.Game.players[0], 1));
    ok('Weapon switching is locked after firing', blocked === false);
    await st(p, () => { MB.Game.turnTime = 200; });
    await p.waitForFunction(() => MB.Game.phase === 'turn' && MB.Game.activeId === 2, null, { timeout: 8000 });
    ok('Turn passes to player 2 when the timer runs out', true);
    // Empty weapon cannot fire
    await st(p, () => { const q = MB.Game.players[1]; q.ammo[0] = 0; q.weaponIndex = 0; });
    const ammoBefore = await st(p, () => MB.Game.players[1].ammo.slice());
    await p.keyboard.press('Space'); await p.waitForTimeout(100);
    const after = await st(p, () => ({ ammo: MB.Game.players[1].ammo.slice(), phase: MB.Game.phase, notice: MB.Game.players[1].notice }));
    ok('Empty weapon does not fire', after.phase === 'turn' && JSON.stringify(after.ammo) === JSON.stringify(ammoBefore) && after.notice.includes('OUT OF AMMO'), JSON.stringify(after));
    // Switching weapons never resets ammo
    await p.keyboard.press('Digit2'); await p.keyboard.press('Digit3'); await p.keyboard.press('Digit1'); await p.waitForTimeout(100);
    const sw = await st(p, () => MB.Game.players[1].ammo.slice());
    ok('Switching weapons does not reset ammo', JSON.stringify(sw) === JSON.stringify(ammoBefore));
    ok('No page errors (weapons)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('trajectory', async () => {
    const { p } = await newGame(b);
    for (const [wi, aim] of [[0, 30], [0, 55], [1, 40], [1, 15], [2, 8]]) {
      await st(p, ([wi, aim]) => { const G = MB.Game; G.turnTime = 15000; const q = G.active(); q.weaponIndex = wi; q.aim = aim; q.ammo[wi] = 5; }, [wi, aim]);
      await p.waitForTimeout(60);
      const pred = await st(p, () => { const G = MB.Game; const pr = MB.Combat.preview(G.active(), G); return { type: pr.sim.end.type, x: pr.sim.end.x, y: pr.sim.end.y }; });
      await st(p, () => { window.__explosions = []; });
      await p.keyboard.press('Space');
      await p.waitForFunction(() => window.__explosions.length > 0, null, { timeout: 8000 }).catch(() => {});
      const ex = await st(p, () => window.__explosions[0]);
      const d = ex ? Math.hypot(ex.x - pred.x, ex.y - pred.y) : 999;
      ok(`Guide predicts actual impact (weapon ${wi}, aim ${aim}°)`, ex && d < 0.5, `pred=(${pred.x.toFixed(1)},${pred.y.toFixed(1)}) actual=${ex ? '(' + ex.x.toFixed(1) + ',' + ex.y.toFixed(1) + ')' : 'none'} d=${d.toFixed(3)}`);
      await p.waitForFunction(() => MB.Combat.idle(), null, { timeout: 10000 });
      // Hand the turn back to the same player for the next case
      await st(p, () => { const G = MB.Game; G.beginTurn(1); G.players.forEach(q => { q.hp = 100; }); });
      await p.waitForTimeout(100);
    }
    await p.close();
  });

  await run('rounds', async () => {
    const { p, errs } = await newGame(b);
    // Rocket fired at an almost-dead opponent standing close by -> KO -> round over
    await st(p, () => { const G = MB.Game; const a = G.players[0], d = G.players[1]; d.x = a.x + 160; d.hp = 5; a.weaponIndex = 0; a.aim = 0; a.facing = 1; });
    await p.waitForTimeout(100);
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Game.phase === 'roundOver', null, { timeout: 8000 });
    let s = await st(p, () => ({ score: MB.Game.score, round: MB.Game.round, res: MB.Game.roundResult }));
    ok('KO wins the round for the shooter', s.res.winner === 1 && s.score[1] === 1 && s.score[2] === 0, JSON.stringify(s));
    await p.waitForSelector('.screen-roundOver', { timeout: 4000 });
    ok('Round transition screen appears', true);
    await p.keyboard.press('KeyN');
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    s = await st(p, () => ({ round: MB.Game.round, score: MB.Game.score, hp: MB.Game.players.map(q => q.hp), ammo: MB.Game.players.map(q => q.ammo.join(',')), active: MB.Game.activeId, ctx: MB.Input.getContext(), plats: MB.World.solids.length }));
    ok('N starts the next round: round+1, score kept, HP/ammo/terrain reset', s.round === 2 && s.score[1] === 1 && s.hp.join() === '100,100' && s.ammo[0] === '4,2,2,1,1,1,1' && s.ctx === 'game', JSON.stringify(s));
    ok('Starting player alternates each round', s.active === 2, 'active=' + s.active);
    // Double KO: both nearly dead, CPU-less: P2 fires a grenade at its own feet next to P1 -> draw
    await st(p, () => { const G = MB.Game; const a = G.players[0], d = G.players[1]; a.hp = 3; d.hp = 3; a.x = d.x - 50; a.y = d.y; });
    await p.waitForTimeout(100);
    await st(p, () => { const G = MB.Game, d = G.players[1]; MB.Combat.explode(d.x - 5, d.y + 40, MB.WEAPONS[1], d.id, null, null, G); });
    await p.waitForFunction(() => MB.Game.phase === 'roundOver' || MB.Game.phase === 'matchOver', null, { timeout: 9000 });
    s = await st(p, () => ({ res: MB.Game.roundResult, score: MB.Game.score }));
    ok('Both players reaching 0 HP is a draw (no point awarded)', s.res.draw === true && s.score[1] === 1 && s.score[2] === 0, JSON.stringify(s));
    await p.waitForSelector('.screen-roundOver', { timeout: 4000 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    // Ammo exhaustion draw
    await st(p, () => { const G = MB.Game; G.pickups = []; G.players.forEach(q => q.ammo = [0, 0, 0]); G.turnTime = 50; });
    await p.waitForFunction(() => MB.Game.phase === 'roundOver', null, { timeout: 5000 });
    s = await st(p, () => ({ res: MB.Game.roundResult, round: MB.Game.round }));
    ok('Both players out of ammo -> round draw', s.res.draw && s.res.reason === 'ammo', JSON.stringify(s));
    await p.waitForSelector('.screen-roundOver', { timeout: 4000 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    // Projectile in flight when someone is KO'd: result waits for it
    await st(p, () => { const G = MB.Game; const act = G.active(); G.score = { 1: 0, 2: 0 }; G.score[act.id] = 1; window.__shooter = act.id; const o = G.other(act); act.weaponIndex = 2; act.aim = 0; act.facing = Math.sign(o.x - act.x); o.x = act.x + act.facing * 200; o.y = act.y; o.hp = 4; });
    await p.waitForTimeout(80);
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Game.phase === 'roundEnding', null, { timeout: 4000 });
    const inflight = await st(p, () => !MB.Combat.idle());
    ok('Round result waits while projectiles are still in flight', inflight);
    await p.waitForFunction(() => MB.Game.phase === 'matchOver', null, { timeout: 8000 });
    s = await st(p, () => ({ m: MB.Game.matchResult, score: MB.Game.score, shooter: window.__shooter }));
    ok('Reaching 2 wins ends the best-of-3 match', s.m && !s.m.draw && s.m.winner === s.shooter && s.score[s.shooter] === 2, JSON.stringify(s));
    await p.waitForSelector('.screen-result', { timeout: 4000 });
    const title = await st(p, () => document.querySelector('.screen-result h1').textContent);
    ok('Victory screen shown for the match winner', title.includes('VICTORY'), title);
    await p.keyboard.press('Backspace');
    await p.waitForFunction(() => MB.Game.phase === 'intro' || MB.Game.phase === 'turn', null, { timeout: 4000 });
    s = await st(p, () => ({ score: MB.Game.score, round: MB.Game.round }));
    ok('Backspace on the result screen restarts the match', s.score[1] === 0 && s.score[2] === 0 && s.round === 1, JSON.stringify(s));
    ok('No page errors (rounds)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('timer-pause', async () => {
    const { p } = await newGame(b);
    await st(p, () => { MB.Game.turnTime = 1200; });
    await p.waitForFunction(() => MB.Game.activeId === 2, null, { timeout: 4000 });
    const s = await st(p, () => ({ active: MB.Game.activeId, t: MB.Game.turnTime }));
    ok('Timer expiry passes the turn and resets the timer', s.active === 2 && s.t > 14000, JSON.stringify(s));
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const t0 = await st(p, () => MB.Game.turnTime); await p.waitForTimeout(600); const t1 = await st(p, () => MB.Game.turnTime);
    const ctx = await st(p, () => MB.Input.getContext());
    ok('Esc pauses: timer frozen, menu owns input', t0 === t1 && ctx === 'menu', `${t0} ${t1} ${ctx}`);
    const x0 = await st(p, () => MB.Game.players[1].x);
    await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(200); await p.keyboard.up('ArrowLeft');
    const x1 = await st(p, () => MB.Game.players[1].x);
    ok('Movement keys do nothing while the pause menu is open', x0 === x1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const t2 = await st(p, () => MB.Game.turnTime);
    ok('Esc resumes and the timer continues', t2 < t1 && (await st(p, () => MB.Input.getContext())) === 'game');
    // Help overlay from gameplay
    await p.keyboard.press('KeyH'); await p.waitForTimeout(150);
    const help = await st(p, () => MB.Screens.current());
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const afterHelp = await st(p, () => MB.Screens.current());
    ok('H opens help (paused); Esc returns to pause menu', help === 'help' && afterHelp === 'pause', `${help} -> ${afterHelp}`);
    await p.close();
  });

  await run('fall-respawn', async () => {
    const { p, errs } = await newGame(b, { map: 'islands' });
    await st(p, () => { const sol = MB.World.solids; for (let i = sol.length - 1; i >= 0; i--) if (sol[i].mover) sol.splice(i, 1); const q = MB.Game.players[0]; q.x = 520; q.y = 700; q.vy = 0; });
    await p.waitForFunction(() => MB.Game.players[0].invuln > 0, null, { timeout: 5000 });
    const s = await st(p, () => { const q = MB.Game.players[0]; return { hp: q.hp, y: q.y, x: q.x, phase: MB.Game.phase }; });
    ok('Falling into the sea costs HP and respawns on solid ground', s.hp === 100 - 20 && s.y < 896, JSON.stringify(s));
    await p.waitForTimeout(1500);
    const s2 = await st(p, () => { const q = MB.Game.players[0]; return { onGround: q.onGround, ground: q.standingOn && q.standingOn.ground }; });
    ok('Respawned player lands on ground', s2.onGround && s2.ground, JSON.stringify(s2));
    ok('Falling ends the active turn', (await st(p, () => MB.Game.activeId)) === 2);
    ok('No page errors (fall)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('cpu', async () => {
    const { p, errs } = await newGame(b, { mode: 'cpu' });
    await st(p, () => { MB.Game.turnTime = 100; });
    await p.waitForFunction(() => MB.Game.activeId === 2, null, { timeout: 4000 });
    await p.waitForFunction(() => MB.Game.players[1].stats.shots >= 1, null, { timeout: 16000 });
    const s = await st(p, () => ({ phase: MB.Game.phase, shots: MB.Game.players[1].stats.shots, active: MB.Game.activeId }));
    ok('CPU takes its turn and fires (turn continues)', s.shots === 1 && s.active === 2, JSON.stringify(s));
    // Arsenal cannot be opened on the CPU's turn; clicking cards does nothing
    await p.keyboard.press('Tab'); await p.waitForTimeout(100);
    ok('Arsenal is blocked on the CPU turn', (await st(p, () => MB.Arsenal.isOpen())) === false);
    ok('No page errors (cpu)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('roster', async () => {
    const { p, errs } = await newGame(b);
    const r = await st(p, () => MB.CHARACTER_ORDER.map(id => { const c = MB.CHARACTERS[id]; return { id, loaded: c.layers.concat(['portrait']).every(l => MB.Assets.ready(MB.Assets.image(c.art + l + '.png'))) }; }));
    ok('All 6 characters load every rig layer', r.length === 6 && r.every(x => x.loaded), JSON.stringify(r));
    for (const pair of [['tuck', 'rocco'], ['ozzie', 'kira']]) {
      await st(p, (pair) => { const setup = { mode: 'pvp', p1: { charId: pair[0], loadout: 'balanced' }, p2: { charId: pair[1], loadout: 'balanced' }, mapId: 'meadow', bestOf: 3, cpuLevel: 'normal' }; MB.Game.startMatch(setup); }, pair);
      await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
      await p.keyboard.press('Digit3'); await p.keyboard.press('Space'); await p.waitForTimeout(600);
      ok(`Match plays with ${pair.join(' vs ')}`, (await st(p, () => MB.Game.players[0].stats.shots)) === 1);
    }
    ok('No page errors (roster)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('new-weapons', async () => {
    const { p, errs } = await newGame(b);
    const setTurn = async (fn, arg) => { await st(p, fn, arg); await p.waitForTimeout(80); };
    // --- Napalm: fire patch on the ground, standing in it burns, burning ticks at turn start
    await setTurn(() => { const G = MB.Game; const a = G.players[0], d = G.players[1]; a.x = 150; d.x = 300; a.weaponIndex = 3; a.ammo[3] = 2; a.aim = 25; a.facing = 1; G.turnTime = 15000; });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Hazards.fires.length > 0, null, { timeout: 5000 }).catch(() => {});
    const fire = await st(p, () => MB.Hazards.fires.map(f => ({ x: f.x | 0, w: f.w | 0, y: f.y, turns: f.turns })));
    ok('Napalm leaves a burning patch on the ground (3 turns)', fire.length === 1 && fire[0].turns === 3, JSON.stringify(fire));
    await st(p, () => { const f = MB.Hazards.fires[0], d = MB.Game.players[1]; d.x = f.x + f.w / 2 - d.w / 2; d.y = f.y - d.h; d.vx = d.kvx = 0; });
    await p.waitForTimeout(700);
    const burnt = await st(p, () => ({ hp: MB.Game.players[1].hp, burn: MB.Game.players[1].status.burn }));
    ok('Standing in fire hurts and sets the fighter burning', burnt.hp < 100 && burnt.burn > 0, JSON.stringify(burnt));
    await st(p, () => { const d = MB.Game.players[1]; d.x = 800; d.y = 380; });
    await p.waitForTimeout(300);
    const hpBefore = await st(p, () => MB.Game.players[1].hp);
    await st(p, () => { MB.Game.turnTime = 50; });
    await p.waitForFunction(() => MB.Game.activeId === 2 && MB.Game.phase === 'turn', null, { timeout: 6000 });
    const after = await st(p, () => ({ hp: MB.Game.players[1].hp, burn: MB.Game.players[1].status.burn, fires: MB.Hazards.fires.map(f => f.turns) }));
    ok('Burning deals damage at the start of the victim\'s turn', after.hp === hpBefore - 6, `hp ${hpBefore} -> ${after.hp}`);
    ok('Fire patch counts down each turn', after.fires[0] === 2, JSON.stringify(after.fires));
    // --- Beehive: swarm chases the nearest fighter, including the thrower
    await setTurn(() => { const G = MB.Game; MB.Hazards.reset(); G.players.forEach(q => { q.hp = 100; q.status = { burn: 0, frozen: 0 }; }); const a = G.players[1], o = G.players[0]; a.x = 500; o.x = 100; a.weaponIndex = 4; a.ammo[4] = 2; a.aim = 60; a.facing = 1; G.turnTime = 15000; });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Hazards.swarms.length > 0, null, { timeout: 5000 }).catch(() => {});
    const sw0 = await st(p, () => MB.Hazards.swarms.length);
    await p.waitForTimeout(3500);
    const bees = await st(p, () => ({ swarms: MB.Hazards.swarms.length, thrower: MB.Game.players[1].hp, other: MB.Game.players[0].hp, target: MB.Hazards.swarms[0] && MB.Hazards.swarms[0].target && MB.Hazards.swarms[0].target.id }));
    ok('Beehive releases a swarm', sw0 === 1);
    ok('Swarm chases the NEAREST fighter (here: the thrower) and stings', bees.target === 2 && bees.thrower < 100 && bees.other === 100, JSON.stringify(bees));
    await p.waitForTimeout(6500);
    ok('Swarm disperses after ~9 seconds', (await st(p, () => MB.Hazards.swarms.length)) === 0);
    // --- Frost bomb: frozen fighter is slow on their next turn
    await setTurn(() => { const G = MB.Game; G.beginTurn(1); MB.Hazards.reset(); G.players.forEach(q => { q.hp = 100; q.status = { burn: 0, frozen: 0 }; }); const a = G.players[0], d = G.players[1]; a.x = 150; d.x = 330; d.y = MB.World.colTop(350) - d.h; d.vy = 0; a.weaponIndex = 6; a.ammo[6] = 2; a.facing = 1; G.turnTime = 15000;
      let best = 30, bd = 1e9; for (let aim = 5; aim <= 75; aim += 1) { a.aim = aim; const e = MB.Combat.preview(a, G).sim.end; const dd = Math.hypot(e.x - (d.x + d.w / 2), e.y - (d.y + d.h)); if (dd < bd) { bd = dd; best = aim; } } a.aim = best; });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Game.players[1].status.frozen > 0, null, { timeout: 5000 }).catch(() => {});
    const fz = await st(p, () => MB.Game.players[1].status.frozen);
    ok('Frost bomb freezes fighters in the blast', fz === 1, 'frozen=' + fz);
    await st(p, () => { MB.Game.turnTime = 50; });
    await p.waitForFunction(() => MB.Game.activeId === 2 && MB.Game.phase === 'turn', null, { timeout: 6000 });
    await p.waitForTimeout(200);
    const x0 = await st(p, () => MB.Game.players[1].x);
    await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(500); await p.keyboard.up('ArrowLeft');
    const x1 = x0 - (x0 - await st(p, () => MB.Game.players[1].x)) * 1;
    ok('Frozen fighter runs slowly on their next turn', x0 - x1 > 5 && x0 - x1 < 55, `moved ${(x0 - x1).toFixed(1)}px in 0.5s (normal ~95px)`);
    // --- Crazy ball: guide shows only the first hop; ball bounces unpredictably then explodes
    await setTurn(() => { const G = MB.Game; G.beginTurn(1); MB.Hazards.reset(); G.players.forEach(q => { q.hp = 100; q.status = { burn: 0, frozen: 0 }; q.speedMul = 1; q.jumpMul = 1; }); const a = G.players[0]; G.players[1].x = 900; a.x = 150; a.weaponIndex = 5; a.ammo[5] = 2; a.aim = 40; a.facing = 1; G.turnTime = 15000; });
    const pred = await st(p, () => { const pr = MB.Combat.preview(MB.Game.active(), MB.Game); return { fb: pr.sim.firstBounce, total: pr.sim.pts.length }; });
    ok('Crazy-ball guide stops at the first bounce', pred.fb > 0 && pred.fb < pred.total, JSON.stringify(pred));
    await st(p, () => { window.__explosions = []; });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => window.__explosions.length > 0 || MB.Combat.projectiles.length === 0, null, { timeout: 8000 }).catch(() => {});
    const ex = await st(p, () => window.__explosions[0] || (MB.Combat.projectiles.length === 0 ? { weapon: 'crazyball', left: true } : null));
    ok('Crazy ball eventually explodes (or ricochets out of the arena)', !!ex && ex.weapon === 'crazyball', JSON.stringify(ex));
    // Two balls fired identically take different paths
    const paths = await st(p, () => { const a = MB.Game.players[0]; const w = MB.WEAPONS[5]; return [1, 2].map(seed => { const sp = MB.Combat.spawnFor(a, w, 40, 1, 0, seed * 99991); const r = MB.Physics.simulate(sp, MB.World.solids, [], 400); return [Math.round(r.end.x), Math.round(r.end.y)]; }); });
    ok('Identical crazy-ball throws diverge after bouncing', paths[0][0] !== paths[1][0] || paths[0][1] !== paths[1][1], JSON.stringify(paths));
    ok('No page errors (new weapons)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('map-features', async () => {
    const { p, errs } = await newGame(b);
    // Walking over hills keeps the fighter grounded (no hopping between columns).
    await st(p, () => { const G = MB.Game; G.players[0].x = 1100; window.__air = 0; const o = MB.Physics.stepCharacter; MB.Physics.stepCharacter = function (q) { const r = o.apply(this, arguments); if (q === MB.Game.players[0] && !q.onGround) window.__air++; return r; }; });
    await p.keyboard.down('ArrowRight'); await p.waitForTimeout(1500); await p.keyboard.up('ArrowRight');
    const walk = await st(p, () => ({ x: MB.Game.players[0].x, air: window.__air }));
    ok('Walking over rolling hills stays grounded', walk.x > 1220 && walk.air < 4, JSON.stringify(walk));
    // Craters: a rocket into the ground lowers it
    const before = await st(p, () => MB.World.colTop(300));
    await st(p, () => { MB.Combat.explode(300, MB.World.colTop(300), MB.WEAPONS[0], 1, null, null, MB.Game); });
    const after = await st(p, () => MB.World.colTop(300));
    ok('Explosions blast craters into the ground', after > before + 15, `${before} -> ${after}`);
    // Barrel chain reaction
    const nb0 = await st(p, () => MB.World.barrels.length);
    await st(p, () => { const br = MB.World.barrels[0]; MB.Combat.explode(br.x + 11, br.y - 5, MB.WEAPONS[0], 1, null, null, MB.Game); });
    await p.waitForTimeout(600);
    const nb1 = await st(p, () => MB.World.barrels.length);
    ok('Explosive barrels chain-react (neighbouring barrel goes too)', nb0 - nb1 >= 2, `${nb0} -> ${nb1}`);
    // Bounce pad
    await st(p, () => { const G = MB.Game, q = G.players[0], sp = MB.World.springs[0]; q.x = sp.x + sp.w / 2 - q.w / 2; q.y = sp.y - q.h - 30; q.vy = 0; q.kvx = 0; window.__minY = 1e9; });
    for (let i = 0; i < 20; i++) { await p.waitForTimeout(50); await st(p, () => { window.__minY = Math.min(window.__minY, MB.Game.players[0].y); }); }
    const bounce = await st(p, () => ({ minY: window.__minY, spring: MB.World.springs[0].y }));
    ok('Bounce pad launches fighters high', bounce.spring - bounce.minY > 200, JSON.stringify(bounce));
    // Portals (islands): fighter and projectile teleport; guide matches the real shot through a portal
    await st(p, () => { const setup = { mode: 'pvp', p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'islands', bestOf: 3, cpuLevel: 'normal' }; MB.Game.startMatch(setup); });
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    await st(p, () => { const q = MB.Game.players[0], pr = MB.World.portals[0]; q.x = pr.a.x - q.w / 2; q.y = pr.a.y - q.h / 2 + 30; q.vy = -3; });
    await p.waitForTimeout(200);
    const tp = await st(p, () => { const q = MB.Game.players[0], pr = MB.World.portals[0]; return { cx: q.x + q.w / 2, bx: pr.b.x }; });
    ok('Portal teleports fighters to the other side', Math.abs(tp.cx - tp.bx) < 60, JSON.stringify(tp));
    await p.waitForTimeout(1500);
    let found = null;
    for (let aim = 40; aim <= 88; aim += 1) {
      found = await st(p, (aim) => { const G = MB.Game, a = G.players[0], pr = MB.World.portals[0]; G.turnTime = 15000; const pl = MB.World.solids.find(o => !o.col && !o.barrel && o.x < pr.a.x && o.x + o.w > pr.a.x); a.x = pl.x; a.y = pl.y - a.h; a.vy = 0; a.facing = 1; a.weaponIndex = 0; a.aim = aim; a.ammo[0] = 5; const sp = MB.Combat.spawnFor(a, MB.WEAPONS[0], aim, 1, 0); const b = Object.assign({ age: 0 }, sp); for (let i = 0; i < 600; i++) { const ev = MB.Physics.stepProjectile(b, MB.World.solids, []); if (ev && ev.type !== 'bounce') return b.teleported && ev.type !== 'out' ? aim : null; } return null; }, aim);
      if (found) break;
    }
    if (found) {
      await p.waitForTimeout(150);
      const pred = await st(p, () => { const pr = MB.Combat.preview(MB.Game.players[0], MB.Game); return [pr.sim.end.x, pr.sim.end.y]; });
      await st(p, () => { window.__explosions = []; });
      await p.keyboard.press('Space');
      await p.waitForFunction(() => window.__explosions.length > 0, null, { timeout: 8000 }).catch(() => {});
      const ex = await st(p, () => window.__explosions[0]);
      ok('Shots go through portals and the guide predicts it exactly', ex && Math.hypot(ex.x - pred[0], ex.y - pred[1]) < 0.5 && ex.x > 600, JSON.stringify({ pred, ex, aim: found }));
    } else ok('Shots go through portals and the guide predicts it exactly', false, 'no aim reached the portal');
    // Moving platform carries a fighter standing on it
    await st(p, () => { const setup = { mode: 'pvp', p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'meadow', bestOf: 3, cpuLevel: 'normal' }; MB.Game.startMatch(setup); });
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    await st(p, () => { const q = MB.Game.players[0], m = MB.World.solids.find(s => s.mover); q.x = m.x + m.w / 2 - q.w / 2; q.y = m.y - q.h - 2; q.vy = 0; q.kvx = 0; window.__m = m; });
    await p.waitForTimeout(150);
    const r0 = await st(p, () => { const q = MB.Game.players[0], m = window.__m; return { rel: q.x - m.x, x: q.x, on: q.standingOn === m }; });
    await p.waitForTimeout(1200);
    const r1 = await st(p, () => { const q = MB.Game.players[0], m = window.__m; return { rel: q.x - m.x, x: q.x, on: q.standingOn === m }; });
    ok('Moving platforms carry the fighter riding them', r0.on && r1.on && Math.abs(r1.rel - r0.rel) < 2 && Math.abs(r1.x - r0.x) > 10, JSON.stringify({ r0, r1 }));
    // Wind + movers: the guide still matches the real shot exactly
    await st(p, () => { const G = MB.Game, a = G.players[0]; G.beginTurn(1); MB.World.wind = 0.012; a.x = 100; a.y = MB.World.colTop(120) - a.h; a.vy = 0; a.facing = 1; a.weaponIndex = 1; a.ammo[1] = 3; a.aim = 62; G.turnTime = 15000; });
    await p.waitForTimeout(200);
    const pw = await st(p, () => { const G = MB.Game; const pr = MB.Combat.preview(G.players[0], G); const s0 = MB.Combat.spawnFor(G.players[0], MB.WEAPONS[1], 62, 1, 0); const still = (() => { const w = MB.World.wind; MB.World.wind = 0; const r = MB.Physics.simulate(s0, MB.World.solids, [], 600).end; MB.World.wind = w; return r; })(); return { x: pr.sim.end.x, y: pr.sim.end.y, calmX: still.x }; });
    await st(p, () => { window.__explosions = []; });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => window.__explosions.length > 0, null, { timeout: 8000 }).catch(() => {});
    const ew = await st(p, () => window.__explosions[0]);
    ok('Wind bends shots and the guide still predicts the exact landing spot', ew && Math.hypot(ew.x - pw.x, ew.y - pw.y) < 0.5 && Math.abs(pw.x - pw.calmX) > 15, JSON.stringify({ pw, ew }));
    // Meteor shower on Lava Crater
    await st(p, () => { const setup = { mode: 'pvp', p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'volcano', bestOf: 3, cpuLevel: 'normal' }; MB.Game.startMatch(setup); });
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    await st(p, () => { window.__explosions = []; MB.Hazards.meteorShower(MB.Game, 2); });
    const warn = await st(p, () => MB.Hazards.warnings.length);
    await p.waitForFunction(() => window.__explosions.filter(e => e.weapon === 'meteor').length >= 2, null, { timeout: 9000 }).catch(() => {});
    const met = await st(p, () => window.__explosions.filter(e => e.weapon === 'meteor').length);
    ok('Lava Crater meteor shower: warnings first, then meteors strike', warn === 2 && met === 2, JSON.stringify({ warn, met }));
    ok('No page errors (map features)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('specials', async () => {
    const { p, errs } = await newGame(b);
    // Meter fills from dealing damage; F does nothing until it is full.
    await st(p, () => { const G = MB.Game; G.players[0].meter = 0; });
    await p.keyboard.press('KeyF'); await p.waitForTimeout(80);
    ok('F does nothing while the meter is not full', (await st(p, () => MB.Game.players[0].specialArmed)) === false);
    await st(p, () => { const G = MB.Game, a = G.players[0], d = G.players[1]; d.x = a.x + 200; MB.Combat.explode(d.x + d.w / 2, d.y + 30, MB.WEAPONS[0], 1, d, null, G); });
    const m1 = await st(p, () => Math.round(MB.Game.players[0].meter));
    ok('Dealing damage fills the Special meter', m1 >= 30, 'meter=' + m1);
    // Full meter -> F arms, Space fires the special, meter resets, no ammo spent
    await st(p, () => { const G = MB.Game; G.players.forEach(q => q.hp = 100); const a = G.players[0], d = G.players[1]; a.meter = 100; MB.World.wind = 0; d.x = a.x + 230; d.y = MB.World.colTop(d.x + 20) - d.h; a.facing = 1; G.turnTime = 15000; });
    await p.keyboard.press('KeyF'); await p.waitForTimeout(80);
    const armed = await st(p, () => MB.Game.players[0].specialArmed);
    ok('F arms the special when the meter is full', armed === true);
    await st(p, () => { const G = MB.Game, a = G.players[0], d = G.players[1]; let best = 20, bd = 1e9; for (let aim = -5; aim <= 80; aim++) { a.aim = aim; const e = MB.Combat.preview(a, G).sim.end; const dd = Math.hypot(e.x - (d.x + d.w / 2), e.y - (d.y + d.h / 2)); if (dd < bd) { bd = dd; best = aim; } } a.aim = best; window.__ammo = a.ammo.join(); });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => MB.Combat.idle() && MB.Combat.projectiles.length === 0, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(300);
    const r = await st(p, () => { const a = MB.Game.players[0], d = MB.Game.players[1]; return { meter: a.meter, armed: a.specialArmed, ammoSame: a.ammo.join() === window.__ammo, dealt: 100 - d.hp }; });
    ok('Firing the special empties the meter and spends no ammo', r.meter === 0 && !r.armed && r.ammoSame, JSON.stringify(r));
    // Every fighter's special works and deals big damage
    for (const ch of ['milo', 'bao', 'tuck', 'rocco', 'ozzie', 'kira']) {
      await st(p, (ch) => { const s2 = { mode: 'pvp', p1: { charId: ch, loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'meadow', bestOf: 3, cpuLevel: 'normal' }; MB.Game.startMatch(s2); }, ch);
      await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
      await st(p, () => { const G = MB.Game; G.beginTurn(1); MB.World.wind = 0; const a = G.players[0], d = G.players[1]; a.x = 1150; a.y = MB.World.colTop(1170) - a.h; d.x = 1380; d.y = MB.World.colTop(1400) - d.h; a.facing = 1; a.meter = 100; a.specialArmed = true; let best = 20, bd = 1e9; for (let aim = -5; aim <= 80; aim++) { a.aim = aim; const e = MB.Combat.preview(a, G).sim.end; const dd = Math.hypot(e.x - (d.x + d.w / 2), e.y - (d.y + d.h / 2)); if (dd < bd) { bd = dd; best = aim; } } a.aim = best; G.turnTime = 15000; });
      await p.waitForTimeout(120);
      await p.keyboard.press('Space');
      await p.waitForFunction(() => MB.Combat.idle() && MB.Combat.projectiles.length === 0, null, { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(300);
      const dealt = await st(p, () => 100 - MB.Game.players[1].hp);
      ok(`${ch}: special deals more than any regular weapon`, dealt > 46, 'dealt ' + dealt);
    }
    // CPU uses its special when the meter is full
    await st(p, () => { const s2 = { mode: 'cpu', p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'meadow', bestOf: 3, cpuLevel: 'hard' }; MB.Game.startMatch(s2); });
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    await st(p, () => { const G = MB.Game, a = G.players[0], c = G.players[1]; c.meter = 100; c.x = a.x + 260; c.y = MB.World.colTop(c.x + 20) - c.h; G.turnTime = 50; });
    await p.waitForFunction(() => MB.Game.players[1].stats.shots >= 1, null, { timeout: 16000 }).catch(() => {});
    const cpu = await st(p, () => ({ meter: MB.Game.players[1].meter, shots: MB.Game.players[1].stats.shots }));
    ok('CPU fires its special when the meter is full', cpu.shots === 1 && cpu.meter === 0, JSON.stringify(cpu));
    ok('No page errors (specials)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await run('menus', async () => {
    const p = await b.newPage({ viewport: { width: 1000, height: 560 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL); await p.waitForTimeout(900);
    // Keyboard only: title -> chars -> loadouts -> maps -> versus -> game
    await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    let cur = await st(p, () => MB.Screens.current());
    ok('Enter on title opens character select', cur === 'characters', cur);
    await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(100);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    ok('Esc goes back to the title', (await st(p, () => MB.Screens.current())) === 'title');
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Enter'); await p.waitForTimeout(200); }
    cur = await st(p, () => MB.Screens.current());
    ok('Keyboard-only flow reaches the versus screen', cur === 'versus', cur);
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 5000 });
    ok('Match starts from the versus screen', true);
    // Settings persist
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    await p.click('[data-act=settings]'); await p.waitForTimeout(100);
    await p.click('[data-act=toggle][data-key=screenShake]'); await p.waitForTimeout(50);
    const v = await st(p, () => JSON.parse(localStorage.getItem('milo-bao-settings-v1')).screenShake);
    ok('Settings toggle persists to storage', v === false);
    await p.click('[data-act=toggle][data-key=screenShake]');
    ok('No page errors (menus)', errs.length === 0, errs.join(' | '));
    await p.close();
  });

  await b.close();
  const fails = results.filter(r => !r.pass);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})();
