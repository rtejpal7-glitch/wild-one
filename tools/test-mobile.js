// Mobile (touch) verification for the mobile branch. Real multi-touch is injected through the
// Chrome DevTools protocol, so the controls receive genuine touch -> pointer events.
// Run: GAME_URL=http://localhost:8771/index.html node tools/test-mobile.js [filter]
const { chromium } = require('playwright');
const URL = process.env.GAME_URL || 'http://localhost:8771/index.html';
const results = [];
function ok(name, cond, info = '') { results.push({ name, pass: !!cond, info }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  — ' + info : '')); }
const SIZES = { iphone14: [844, 390], pixel7: [915, 412], iphoneSE: [667, 375], galaxyS8: [740, 360], ipad: [1180, 820] };

async function open(b, size = 'iphone14', opts = {}) {
  const [w, h] = SIZES[size];
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL); await p.waitForTimeout(900);
  const cdp = await ctx.newCDPSession(p);
  // Multi-touch helper: keeps the set of fingers on screen and sends start/move/end like a phone.
  const fingers = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.entries()].map(([id, q]) => ({ x: q.x, y: q.y, id, radiusX: 8, radiusY: 8, force: 1 })) });
  const T = {
    async down(id, x, y) { fingers.set(id, { x, y }); await send('touchStart'); await p.waitForTimeout(30); },
    async move(id, x, y, steps = 6) {
      const f = fingers.get(id); const x0 = f.x, y0 = f.y;
      for (let i = 1; i <= steps; i++) { f.x = x0 + (x - x0) * i / steps; f.y = y0 + (y - y0) * i / steps; await send('touchMove'); await p.waitForTimeout(16); }
    },
    async up(id) { const f = fingers.get(id); fingers.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...fingers.entries()].map(([i, q]) => ({ x: q.x, y: q.y, id: i })) }); await p.waitForTimeout(30); return f; },
    async tap(x, y, id = 9) { await T.down(id, x, y); await p.waitForTimeout(60); await T.up(id); }
  };
  return { ctx, p, errs, T };
}
async function startMatch(p, o = {}) {
  await p.evaluate((o) => {
    const s = { mode: o.mode || 'pvp', p1: { charId: o.c1 || 'milo', loadout: 'balanced' }, p2: { charId: o.c2 || 'bao', loadout: 'balanced' }, mapId: o.map || 'meadow', bestOf: o.bestOf || 3, cpuLevel: o.cpu || 'normal' };
    MB.Screens.hideAll(); MB.Game.startMatch(s); MB.Input.setContext('game');
  }, o);
  await p.waitForFunction(() => MB.Game.phase === 'turn', null, { timeout: 6000 });
  await p.evaluate(() => { MB.Game.turnTime = 60000; MB.World.wind = 0; });
  await p.waitForTimeout(200);
}
const st = (p, fn, arg) => p.evaluate(fn, arg);
const rect = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, vis: getComputedStyle(e).display !== 'none' && r.width > 0 }; }, sel);
const P = (p, i = 0) => p.evaluate((i) => { const q = MB.Game.players[i]; return { x: q.x, y: q.y, vx: q.vx, facing: q.facing, onGround: q.onGround, aim: q.aim, wi: q.weaponIndex, ammo: q.ammo.slice(), shots: q.stats.shots, crouch: q.crouching || false, armed: q.specialArmed, meter: q.meter }; }, i);

(async () => {
  const filter = process.argv[2] || '';
  const b = await chromium.launch();
  const run = async (name, fn) => { if (filter && !name.includes(filter)) return; try { await fn(); } catch (e) { ok(name + ' (exception)', false, e.message.split('\n')[0]); } };

  await run('layout', async () => {
    for (const size of Object.keys(SIZES)) {
      const { ctx, p, errs } = await open(b, size);
      const menu = await st(p, () => ({ touch: MB.Touch.enabled(), shown: getComputedStyle(document.getElementById('touch')).display }));
      ok(`[${size}] touch UI detected, controls hidden on menus`, menu.touch && menu.shown === 'none', JSON.stringify(menu));
      await startMatch(p, { mode: 'cpu' });
      const sels = ['.joy', '.t-fire', '.t-jump', '.t-prev', '.t-next', '.t-wpn-name', '.t-special', '.t-arsenal', '.t-pause'];
      const rs = {}; for (const s of sels) rs[s] = await rect(p, s);
      const [w, h] = SIZES[size];
      const allVis = sels.every(s => rs[s] && rs[s].vis);
      const inside = sels.every(s => rs[s].l >= 0 && rs[s].t >= 0 && rs[s].r <= w + 0.5 && rs[s].b <= h + 0.5);
      const overlaps = [];
      for (let i = 0; i < sels.length; i++) for (let j = i + 1; j < sels.length; j++) {
        const a = rs[sels[i]], c = rs[sels[j]];
        if ((sels[i] === '.t-prev' || sels[i] === '.t-next') && sels[j] === '.t-wpn-name') continue; // one pill
        if (a.l < c.r - 1 && a.r > c.l + 1 && a.t < c.b - 1 && a.b > c.t + 1) overlaps.push(sels[i] + '/' + sels[j]);
      }
      ok(`[${size}] all controls visible and on screen`, allVis && inside);
      ok(`[${size}] no controls overlap`, overlaps.length === 0, overlaps.join(', '));
      const minBtn = Math.min(rs['.t-fire'].w, rs['.t-jump'].w, rs['.t-prev'].w, rs['.t-next'].w, rs['.t-special'].w, rs['.t-arsenal'].w);
      ok(`[${size}] buttons are thumb-sized (≥ 34 px)`, minBtn >= 34, 'smallest ' + minBtn.toFixed(0) + 'px, fire ' + rs['.t-fire'].w.toFixed(0) + 'px');
      // The canvas fills the screen width (no black bars) and the HUD deck stays tappable above the aim pad.
      const fit = await st(p, () => ({ cssW: MB.view.cssW, cssH: MB.view.cssH, VW: MB.VW }));
      ok(`[${size}] arena fills the screen`, fit.cssW >= w - 2 || fit.cssH >= h - 2, JSON.stringify(fit));
      const aim = await rect(p, '.aim-zone');
      const deckBottom = await st(p, () => { const v = MB.view, k = v.cssW / MB.VW; return v.top + (160 + 50) * k; });
      ok(`[${size}] aim pad starts below the weapon decks`, aim.t >= deckBottom - 4, `aim top ${aim.t.toFixed(0)} deck bottom ${deckBottom.toFixed(0)}`);
      await p.screenshot({ path: `/tmp/mob/layout_${size}.png` });
      ok(`[${size}] no page errors`, errs.length === 0, errs.join(' | '));
      await ctx.close();
    }
  });

  await run('joystick', async () => {
    const { ctx, p, errs, T } = await open(b);
    await startMatch(p);
    const j = await rect(p, '.joy');
    const a = await P(p);
    await T.down(1, j.x, j.y); await T.move(1, j.x + 50, j.y + 4); await p.waitForTimeout(500);
    const mid = await P(p);
    const knob = await st(p, () => document.querySelector('.joy-knob').style.transform);
    await T.up(1); const rel = await P(p); await p.waitForTimeout(450);
    const c = await P(p);
    ok('Joystick right runs right', mid.x > a.x + 40 && mid.facing === 1, `x ${a.x.toFixed(0)} -> ${mid.x.toFixed(0)}`);
    ok('Knob follows the thumb', /translate\((4[0-9]|5[0-9])/.test(knob), knob);
    ok('Release stops the fighter', Math.abs(c.vx) < 0.01 && c.x - rel.x < 32, `vx=${c.vx.toFixed(2)} drift=${(c.x - rel.x).toFixed(1)}`);
    const reset = await st(p, () => document.querySelector('.joy-knob').style.transform);
    ok('Knob returns to neutral on release', reset === 'translate(0px, 0px)' || reset === 'translate(0px,0px)', reset);
    await T.down(1, j.x, j.y); await T.move(1, j.x - 50, j.y); await p.waitForTimeout(350); await T.up(1); await p.waitForTimeout(300);
    const d = await P(p);
    ok('Joystick left runs left and turns around', d.x < c.x - 15 && d.facing === -1, `x ${c.x.toFixed(0)} -> ${d.x.toFixed(0)} facing ${d.facing}`);
    // Small wobble inside the dead zone does nothing
    await T.down(1, j.x, j.y); await T.move(1, j.x + 8, j.y - 6); await p.waitForTimeout(300);
    const e = await P(p); await T.up(1);
    ok('Dead zone ignores tiny thumb wobble', Math.abs(e.x - d.x) < 3, `dx ${(e.x - d.x).toFixed(1)}`);
    // Flick up = jump
    await p.waitForTimeout(300);
    const g = await P(p);
    await T.down(1, j.x, j.y); await T.move(1, j.x, j.y - 55, 3); await p.waitForTimeout(220);
    const air = await P(p); await T.up(1); await p.waitForTimeout(1300);
    const land = await P(p);
    ok('Joystick flick up jumps', air.y < g.y - 30 && !air.onGround, `y ${g.y.toFixed(0)} -> ${air.y.toFixed(0)}`);
    ok('Lands again after the jump', land.onGround);
    // JUMP button
    const jb = await rect(p, '.t-jump');
    await T.down(2, jb.x, jb.y); await p.waitForTimeout(220);
    const air2 = await P(p); await T.up(2); await p.waitForTimeout(1300);
    ok('JUMP button jumps', air2.y < land.y - 30, `y ${land.y.toFixed(0)} -> ${air2.y.toFixed(0)}`);
    // Run + jump together (two thumbs)
    const s0 = await P(p);
    await T.down(1, j.x, j.y); await T.move(1, j.x + 50, j.y); await T.down(2, jb.x, jb.y); await p.waitForTimeout(300);
    const s1 = await P(p); await T.up(2); await T.up(1); await p.waitForTimeout(1300);
    ok('Joystick + JUMP at the same time (running jump)', s1.x > s0.x + 15 && s1.y < s0.y - 30, `dx ${(s1.x - s0.x).toFixed(0)} dy ${(s1.y - s0.y).toFixed(0)}`);
    // Push down = crouch on the ground
    await T.down(1, j.x, j.y); await T.move(1, j.x, j.y + 50); await p.waitForTimeout(250);
    const cr = await st(p, () => { const q = MB.Game.players[0]; return { crouch: !!(q.crouch || q.crouching || q.isCrouching || (MB.Input.isHeld('down') && q.onGround)), held: MB.Input.isHeld('down') }; });
    await T.up(1); await p.waitForTimeout(100);
    const after = await st(p, () => MB.Input.isHeld('down'));
    ok('Joystick down holds crouch, release lets go', cr.held && !after, JSON.stringify(cr));
    // Drop through a floating island
    await st(p, () => { const G = MB.Game, q = G.players[0]; const isl = MB.World.solids.find(s => !s.ground && !s.col && !s.barrel && !s.mover && s.w > 80 && s.y < MB.World.map.groundY - 80); window.__isl = isl; q.x = isl.x + isl.w / 2 - q.w / 2; q.y = isl.y - q.h - 2; q.vx = q.vy = 0; });
    await p.waitForTimeout(500);
    const onIsl = await st(p, () => ({ y: MB.Game.players[0].y, top: window.__isl.y, g: MB.Game.players[0].onGround }));
    await T.down(1, j.x, j.y); await T.move(1, j.x, j.y + 50); await p.waitForTimeout(400); await T.up(1); await p.waitForTimeout(500);
    const dropped = await st(p, () => MB.Game.players[0].y);
    ok('Joystick down drops through a floating island', onIsl.g && dropped > onIsl.y + 30, `y ${onIsl.y.toFixed(0)} -> ${dropped.toFixed(0)}`);
    ok('No page errors (joystick)', errs.length === 0, errs.join(' | '));
    await ctx.close();
  });

  await run('aim', async () => {
    const { ctx, p, errs, T } = await open(b);
    await startMatch(p);
    const z = await rect(p, '.aim-zone');
    const x = z.l + z.w * 0.35;
    const a0 = (await P(p)).aim;
    await T.down(3, x, z.t + z.h * 0.7);
    const dialOn = await st(p, () => getComputedStyle(document.querySelector('.aim-dial')).opacity);
    await T.move(3, x, z.t + z.h * 0.7 - 60); await p.waitForTimeout(80);
    const a1 = (await P(p)).aim;
    const dial = await st(p, () => ({ txt: document.querySelector('.aim-deg').textContent, rot: document.querySelector('.aim-dial .needle').getAttribute('transform') }));
    await T.move(3, x, z.t + z.h * 0.7 + 20); await p.waitForTimeout(80);
    const a2 = (await P(p)).aim;
    await T.up(3);
    ok('Drag up on the right side raises the aim', a1 > a0 + 15, `${a0.toFixed(1)} -> ${a1.toFixed(1)}`);
    ok('Drag down lowers the aim', a2 < a1 - 15, `${a1.toFixed(1)} -> ${a2.toFixed(1)}`);
    ok('Aim dial appears while dragging and shows the angle', +dialOn > 0.5 && dial.txt === Math.round(a1) + '°' && dial.rot === 'rotate(' + (-a1).toFixed(1) + ')', JSON.stringify(dial));
    // Clamp at both limits
    await T.down(3, x, z.b - 4); await T.move(3, x, z.t + 2, 12); await T.down(4, x, z.b - 4); await T.up(3);
    await T.move(4, x, z.t + 2, 12); await T.up(4); await p.waitForTimeout(80);
    const top = (await P(p)).aim;
    for (let k = 0; k < 3; k++) { await T.down(3, x, z.t + 2); await T.move(3, x, z.b - 4, 10); await T.up(3); }
    await p.waitForTimeout(80);
    const bot = (await P(p)).aim;
    ok('Aim clamps to the weapon limits (85° / -10°)', top === 85 && bot === -10, `max ${top} min ${bot}`);
    // Facing left: dragging up still raises the shot, the dial mirrors, and the shot flies left
    const j = await rect(p, '.joy');
    await T.down(1, j.x, j.y); await T.move(1, j.x - 50, j.y); await p.waitForTimeout(150); await T.up(1); await p.waitForTimeout(300);
    const fl = await P(p);
    await T.down(3, x, z.t + z.h * 0.8); await T.move(3, x, z.t + z.h * 0.8 - 80); await p.waitForTimeout(60);
    const fl1 = await P(p);
    const mir = await st(p, () => document.querySelector('.aim-dial svg').style.transform);
    await T.up(3);
    ok('Aiming works facing left (up raises, dial mirrored)', fl.facing === -1 && fl1.aim > fl.aim + 20 && mir === 'scaleX(-1)', `aim ${fl.aim.toFixed(1)} -> ${fl1.aim.toFixed(1)} ${mir}`);
    const end = await st(p, () => { const q = MB.Game.players[0]; return MB.Combat.preview(q, MB.Game).sim.end.x - (q.x + q.w / 2); });
    ok('Guide shows the shot going left when facing left', end < -20, 'dx ' + end.toFixed(0));
    // Aiming with one thumb while running with the other
    const r0 = await P(p);
    await T.down(1, j.x, j.y); await T.move(1, j.x + 50, j.y); await T.down(3, x, z.t + z.h * 0.6); await T.move(3, x, z.t + z.h * 0.6 + 60);
    await p.waitForTimeout(250);
    const r1 = await P(p); await T.up(3); await T.up(1);
    ok('Run (left thumb) and aim (right thumb) at the same time', r1.x > r0.x + 15 && r1.aim < r0.aim - 15, `dx ${(r1.x - r0.x).toFixed(0)} aim ${r0.aim.toFixed(0)} -> ${r1.aim.toFixed(0)}`);
    // Aiming does nothing during the opponent's turn
    await st(p, () => MB.Game.beginTurn(2)); await p.waitForTimeout(300);
    const o0 = await P(p, 0), q0 = await P(p, 1);
    await T.down(3, x, z.t + z.h * 0.7); await T.move(3, x, z.t + z.h * 0.7 - 60); await T.up(3);
    const o1 = await P(p, 0), q1 = await P(p, 1);
    ok('Aim drag moves only the fighter whose turn it is', o1.aim === o0.aim && q1.aim > q0.aim + 10, `P1 ${o0.aim.toFixed(0)}->${o1.aim.toFixed(0)} P2 ${q0.aim.toFixed(0)}->${q1.aim.toFixed(0)}`);
    ok('No page errors (aim)', errs.length === 0, errs.join(' | '));
    await ctx.close();
  });

  await run('weapons', async () => {
    const { ctx, p, errs, T } = await open(b);
    await startMatch(p);
    const nx = await rect(p, '.t-next'), pv = await rect(p, '.t-prev'), nm = await rect(p, '.t-wpn-name');
    const w0 = (await P(p)).wi;
    await T.tap(nx.x, nx.y); await p.waitForTimeout(80);
    const w1 = (await P(p)).wi;
    await T.tap(pv.x, pv.y); await p.waitForTimeout(80);
    const w2 = (await P(p)).wi;
    ok('▶ switches to the next weapon, ◀ back', w1 !== w0 && w2 === w0, `${w0} -> ${w1} -> ${w2}`);
    await T.tap(pv.x, pv.y); await p.waitForTimeout(80);
    const w3 = (await P(p)).wi;
    ok('◀ wraps round to the last weapon', w3 === 6, 'index ' + w3);
    const label = await st(p, () => document.querySelector('.t-wpn-name').textContent);
    ok('Weapon pill shows the selected weapon and ammo', /FROST/.test(label) && /×1/.test(label), label);
    // Tap a deck card at the top (canvas)
    const card = await st(p, () => { const q = MB.Game.players[0]; const c = MB.HUD.deckLayout(q).find(c => c.slot === 'left'); const v = MB.view, k = v.cssW / MB.VW; return { x: v.left + c.cx * k, y: v.top + c.cy * k, idx: c.index }; });
    await T.tap(card.x, card.y); await p.waitForTimeout(100);
    ok('Tapping a weapon card in the deck equips it', (await P(p)).wi === card.idx, 'want ' + card.idx);
    // Arsenal: tap the weapon name, pick a weapon, it closes
    await T.tap(nm.x, nm.y); await p.waitForTimeout(250);
    const open1 = await st(p, () => ({ ctx: MB.Input.getContext(), touch: getComputedStyle(document.getElementById('touch')).display }));
    const tile = await rect(p, '#arsenalGrid > :nth-child(2)');
    await T.tap(tile.x, tile.y); await p.waitForTimeout(300);
    const after = await st(p, () => ({ ctx: MB.Input.getContext(), wi: MB.Game.players[0].weaponIndex }));
    ok('Tapping the weapon name opens the arsenal (touch controls step aside)', open1.ctx === 'arsenal' && open1.touch === 'none', JSON.stringify(open1));
    ok('Tapping an arsenal card equips it and returns to play', after.ctx === 'game' && after.wi === 1, JSON.stringify(after));
    const ar = await rect(p, '.t-arsenal');
    await T.tap(ar.x, ar.y); await p.waitForTimeout(250);
    const viaBtn = await st(p, () => MB.Input.getContext());
    await st(p, () => MB.Arsenal.close()); await p.waitForTimeout(150);
    ok('☰ opens the arsenal too', viaBtn === 'arsenal');
    // FIRE with every weapon: one shot, one ammo spent, turn passes after it settles
    const fire = await rect(p, '.t-fire');
    const fired = [];
    for (let wi = 0; wi < 7; wi++) {
      await st(p, (wi) => { const G = MB.Game; G.beginTurn(1); const q = G.players[0]; q.ammo[wi] = Math.max(1, q.ammo[wi]); G.selectWeapon(q, wi); q.aim = 40; q.facing = 1; G.turnTime = 60000; G.players.forEach(z => z.hp = 100); }, wi);
      await p.waitForTimeout(120);
      const before = await P(p);
      await T.tap(fire.x, fire.y);
      await p.waitForTimeout(120);
      const mid = await st(p, () => ({ proj: MB.Combat.projectiles.length, phase: MB.Game.phase }));
      const aft = await P(p);
      fired.push({ wi, ok: aft.ammo[wi] === before.ammo[wi] - 1 && aft.shots === before.shots + 1, proj: mid.proj });
      await p.waitForFunction(() => MB.Combat.idle() && MB.Combat.projectiles.length === 0, null, { timeout: 15000 }).catch(() => {});
      await st(p, () => { MB.Hazards.clear && MB.Hazards.clear(); });
    }
    ok('FIRE button fires every weapon (one ammo, one shot each)', fired.every(f => f.ok), JSON.stringify(fired.filter(f => !f.ok)));
    // Double tap on FIRE does not double fire
    await st(p, () => { const G = MB.Game; G.beginTurn(1); const q = G.players[0]; G.selectWeapon(q, 0); q.ammo[0] = 4; G.turnTime = 60000; });
    await p.waitForTimeout(150);
    const b0 = await P(p);
    await T.tap(fire.x, fire.y); await T.tap(fire.x, fire.y); await p.waitForTimeout(100);
    const b1 = await P(p);
    ok('Second tap on FIRE while the shot flies is ignored', b1.ammo[0] === b0.ammo[0] - 1, `${b0.ammo[0]} -> ${b1.ammo[0]}`);
    await p.waitForFunction(() => MB.Combat.idle() && MB.Combat.projectiles.length === 0, null, { timeout: 15000 }).catch(() => {});
    // Special: ★ arms only when full, FIRE turns gold, fires the special
    await st(p, () => { const G = MB.Game; G.beginTurn(1); const q = G.players[0]; q.meter = 40; G.turnTime = 60000; });
    await p.waitForTimeout(150);
    const sp = await rect(p, '.t-special');
    await T.tap(sp.x, sp.y); await p.waitForTimeout(80);
    const notArmed = (await P(p)).armed;
    await st(p, () => { MB.Game.players[0].meter = 100; }); await p.waitForTimeout(100);
    const ready = await st(p, () => document.querySelector('.t-special').classList.contains('ready'));
    await T.tap(sp.x, sp.y); await p.waitForTimeout(100);
    const armed = await st(p, () => ({ armed: MB.Game.players[0].specialArmed, gold: document.querySelector('.t-fire').classList.contains('armed') }));
    ok('★ does nothing until the Special meter is full', notArmed === false);
    ok('★ glows when ready; tapping it arms the special and turns FIRE gold', ready && armed.armed && armed.gold, JSON.stringify(armed));
    const am = (await P(p)).ammo.join();
    await T.tap(fire.x, fire.y); await p.waitForTimeout(150);
    const sAft = await P(p);
    ok('FIRE launches the special (meter empties, no ammo used)', sAft.meter === 0 && !sAft.armed && sAft.ammo.join() === am, JSON.stringify({ m: sAft.meter, a: sAft.armed }));
    ok('No page errors (weapons)', errs.length === 0, errs.join(' | '));
    await ctx.close();
  });

  await run('screens', async () => {
    const { ctx, p, errs, T } = await open(b);
    // Title menu works by tapping
    const play = await rect(p, '[data-act=cpu], [data-act=play], .menu-col .btn');
    await T.tap(play.x, play.y); await p.waitForTimeout(300);
    const scr = await st(p, () => MB.Screens.current());
    ok('Menus respond to taps', scr && scr !== 'title', scr);
    const kbdShown = await st(p, () => [...document.querySelectorAll('kbd')].some(k => getComputedStyle(k).display !== 'none'));
    ok('Keyboard hints are hidden on touch screens', !kbdShown);
    await st(p, () => MB.Screens.hideAll());
    await startMatch(p);
    const pz = await rect(p, '.t-pause');
    await T.tap(pz.x, pz.y); await p.waitForTimeout(250);
    const paused = await st(p, () => ({ cur: MB.Screens.current(), paused: MB.Game.paused, touch: getComputedStyle(document.getElementById('touch')).display }));
    ok('II pauses the match and hides the controls', paused.cur === 'pause' && paused.paused && paused.touch === 'none', JSON.stringify(paused));
    const help = await st(p, () => { MB.Screens.go('help'); const c = [...document.querySelectorAll('.help .card')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.querySelector('h3').textContent); return c; });
    ok('Help shows the touch controls instead of keyboard keys', help.some(h => /Touch/.test(h)) && !help.includes('Other keys'), help.join(', '));
    const scroll = await st(p, () => { const pn = document.querySelector('.help'); return { sh: pn.scrollHeight, ch: pn.clientHeight, ta: getComputedStyle(pn).touchAction }; });
    ok('Long panels can be scrolled with a finger', scroll.ta.includes('pan-y'), JSON.stringify(scroll));
    await st(p, () => MB.Screens.resume()); await p.waitForTimeout(200);
    const fs = await st(p, () => !!document.fullscreenElement);
    ok('First tap switches the browser to fullscreen (Android)', fs);
    await st(p, () => document.fullscreenElement && document.exitFullscreen()); await p.waitForTimeout(300);
    // Portrait: rotate card + auto pause
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
    const port = await st(p, () => ({ rot: getComputedStyle(document.getElementById('rotate')).display, paused: MB.Game.paused, cur: MB.Screens.current() }));
    await p.screenshot({ path: '/tmp/mob/portrait.png' });
    ok('Portrait shows "rotate your phone" and pauses play', port.rot === 'flex' && port.paused && port.cur === 'pause', JSON.stringify(port));
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400);
    const land = await st(p, () => ({ rot: getComputedStyle(document.getElementById('rotate')).display, cssW: MB.view.cssW }));
    ok('Back to landscape: card goes away and the arena refits', land.rot === 'none' && land.cssW > 800, JSON.stringify(land));
    // Browser gestures are blocked
    const g = await st(p, () => { const ev = new Event('gesturestart', { cancelable: true }); document.dispatchEvent(ev); const dbl = new MouseEvent('dblclick', { cancelable: true, bubbles: true }); document.body.dispatchEvent(dbl); return { pinch: ev.defaultPrevented, dbl: dbl.defaultPrevented, ta: getComputedStyle(document.body).touchAction, os: getComputedStyle(document.body).overscrollBehaviorY }; });
    ok('Pinch zoom, double-tap zoom and pull-to-refresh are blocked', g.pinch && g.dbl && g.ta === 'none' && g.os === 'none', JSON.stringify(g));
    const vp = await st(p, () => document.querySelector('meta[name=viewport]').content);
    ok('Viewport disables zoom and covers the notch area', /user-scalable=no/.test(vp) && /viewport-fit=cover/.test(vp) && /maximum-scale=1/.test(vp), vp);
    ok('No page errors (screens)', errs.length === 0, errs.join(' | '));
    await ctx.close();
  });

  await run('safearea', async () => {
    // Emulate a notched phone in landscape: 47 px insets left/right, 21 px home indicator.
    const { ctx, p, errs } = await open(b, 'iphone14');
    await p.addStyleTag({ content: ':root{--sl:47px!important;--sr:47px!important;--sb:21px!important}' });
    await st(p, () => { MB.Mobile.insets = () => ({ top: 0, right: 47, bottom: 21, left: 47 }); window.dispatchEvent(new Event('resize')); });
    await startMatch(p);
    await p.waitForTimeout(200);
    const r = { joy: await rect(p, '.joy'), fire: await rect(p, '.t-fire'), wpn: await rect(p, '.t-next'), view: await st(p, () => MB.view) };
    ok('Controls stay clear of the notch and home indicator', r.joy.l >= 47 && r.fire.r <= 844 - 47 && r.wpn.r <= 844 - 47 && r.fire.b <= 390 - 21, JSON.stringify({ joyL: r.joy.l, fireR: r.fire.r, fireB: r.fire.b }));
    ok('Arena fits inside the safe area', r.view.left >= 47 - 0.5 && r.view.left + r.view.cssW <= 844 - 47 + 0.5 && r.view.top + r.view.cssH <= 390 - 21 + 0.5, JSON.stringify(r.view));
    await p.screenshot({ path: '/tmp/mob/safearea.png' });
    ok('No page errors (safe area)', errs.length === 0, errs.join(' | '));
    await ctx.close();
  });

  await run('match', async () => {
    // A complete best-of-1 match against the CPU played only with touch: joystick to move,
    // aim pad to aim, FIRE to shoot. Aim is found with the in-game guide and dialled in by dragging.
    for (const [size, c1, c2, map] of [['pixel7', 'kira', 'rocco', 'jungle'], ['iphoneSE', 'tuck', 'ozzie', 'volcano']].filter(m => !process.env.MATCH_SIZE || m[0] === process.env.MATCH_SIZE)) {
      const { ctx, p, errs, T } = await open(b, size);
      await startMatch(p, { mode: 'cpu', c1, c2, map, bestOf: 1, cpu: 'easy' });
      await st(p, () => { MB.Game.turnTime = 15000; });
      const z = await rect(p, '.aim-zone'), j = await rect(p, '.joy'), fire = await rect(p, '.t-fire');
      const t0 = Date.now(); let myTurns = 0, guard = 0; const aimErr = [];
      while (Date.now() - t0 < 420000 && guard++ < 3000) {
        const s = await st(p, () => ({ phase: MB.Game.phase, mine: MB.Game.phase === 'turn' && MB.Game.activeId === 1 && !MB.Game.players[0].firedThisTurn && !MB.Combat.projectiles.length, scr: MB.Screens.current() }));
        if (s.phase === 'matchOver' || s.scr === 'result') break;
        if (s.scr === 'roundOver') { await st(p, () => MB.Screens.go && document.querySelector('[data-act=next]') && document.querySelector('[data-act=next]').click()); await p.waitForTimeout(400); continue; }
        if (!s.mine) { await p.waitForTimeout(250); continue; }
        myTurns++;
        // Walk toward the opponent for a moment (weapons cannot reach across the whole arena)
        const dir = await st(p, () => Math.sign(MB.Game.players[1].x - MB.Game.players[0].x) || 1);
        const far = await st(p, () => Math.abs(MB.Game.players[1].x - MB.Game.players[0].x) > 600);
        await T.down(1, j.x, j.y); await T.move(1, j.x + 50 * dir, j.y, 2); await p.waitForTimeout(far ? 1600 : 90); await T.up(1); await p.waitForTimeout(250);
        // Pick a weapon with ammo using ▶ until one is available
        for (let k = 0; k < 7; k++) { const has = await st(p, () => { const q = MB.Game.players[0]; return q.ammo[q.weaponIndex] > 0 || q.specialArmed; }); if (has) break; const nx = await rect(p, '.t-next'); await T.tap(nx.x, nx.y); await p.waitForTimeout(60); }
        // Use the special when it is ready
        const ready = await st(p, () => MB.Game.players[0].meter >= 100 && !MB.Game.players[0].specialArmed);
        if (ready) { const sp = await rect(p, '.t-special'); await T.tap(sp.x, sp.y); await p.waitForTimeout(60); }
        const want = await st(p, () => { const G = MB.Game, a = G.players[0], d = G.players[1]; const keep = a.aim; let best = keep, bd = 1e9; for (let ang = -10; ang <= 85; ang += 1) { a.aim = ang; const e = MB.Combat.preview(a, G).sim.end; const dd = Math.hypot(e.x - (d.x + d.w / 2), e.y - (d.y + d.h / 2)); if (dd < bd) { bd = dd; best = ang; } } a.aim = keep; return { best, cur: keep }; });
        // Drag on the aim pad until the aim matches (a few passes, like a player fine-tuning)
        for (let pass = 0; pass < 4; pass++) {
          const cur = (await P(p)).aim; const diff = want.best - cur; if (Math.abs(diff) < 1) break;
          const px = diff / (95 / (SIZES[size][1] * 0.55));
          const y0 = Math.max(z.t + 10, Math.min(z.b - 10, z.t + z.h / 2 + px / 2)), y1 = Math.max(z.t + 2, Math.min(z.b - 2, y0 - px));
          await T.down(3, z.l + 40, y0); await T.move(3, z.l + 40, y1, 5); await T.up(3);
        }
        aimErr.push(Math.abs((await P(p)).aim - want.best));
        await T.tap(fire.x, fire.y);
        await p.waitForTimeout(300);
      }
      await p.waitForFunction(() => MB.Screens.current() === 'result', null, { timeout: 8000 }).catch(() => {});
      const res = await st(p, () => ({ phase: MB.Game.phase, score: MB.Game.score, hp: MB.Game.players.map(q => q.hp), shots: MB.Game.players.map(q => q.stats.shots), scr: MB.Screens.current() }));
      ok(`[${size}] full match vs CPU played with touch only reaches the result screen`, res.phase === 'matchOver' && res.scr === 'result', JSON.stringify(res) + ' my turns ' + myTurns);
      ok(`[${size}] the touch player fired on their turns`, res.shots[0] >= Math.max(1, myTurns - 2), 'shots ' + res.shots[0] + ' turns ' + myTurns);
      aimErr.sort((a, c) => a - c);
      ok(`[${size}] aim pad dials in the intended angle (median error < 2°)`, aimErr.length && aimErr[aimErr.length >> 1] < 2, 'errors ' + aimErr.map(e => e.toFixed(1)).join(' '));
      await p.screenshot({ path: `/tmp/mob/match_${size}.png` });
      const again = await rect(p, '[data-act=rematch]');
      if (again) { await T.tap(again.x, again.y); await p.waitForTimeout(400); }
      const re = await st(p, () => ({ ctx: MB.Input.getContext(), phase: MB.Game.phase, touch: getComputedStyle(document.getElementById('touch')).display }));
      ok(`[${size}] tapping REMATCH starts a new match with the touch controls back`, !!again && re.ctx === 'game' && re.touch === 'block', JSON.stringify(re));
      ok(`[${size}] touch-aimed shots landed on the CPU`, res.hp[1] < 100, 'CPU hp ' + res.hp[1]);
      ok(`[${size}] no page errors (match)`, errs.length === 0, errs.join(' | '));
      await ctx.close();
    }
  });

  await b.close();
  const fails = results.filter(r => !r.pass);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})();
