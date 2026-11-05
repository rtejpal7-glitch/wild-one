// Soak test: CPU vs CPU matches on every map/fighter, checking invariants every step.
// Usage: GAME_URL=http://localhost:8771/index.html node tools/soak.js [matches]
const { chromium } = require('playwright');
const URL = process.env.GAME_URL || 'http://localhost:8766/index.html';
(async () => {
  const matches = +process.argv[2] || 12; const drawEvery = +process.env.DRAW_EVERY || 30;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1000, height: 560 } });
  const errs = []; p.on('pageerror', e => errs.push('PAGE ' + e.message));
  await p.goto(URL); await p.waitForTimeout(1200);
  const allIssues = {};
  for (let m = 0; m < matches; m++) {
  const report = await p.evaluate(async ([mi0, drawEvery]) => {
    const issues = {}; const add = (k, d) => { issues[k] = issues[k] || { n: 0, ex: d }; issues[k].n++; };
    const maps = MB.MAPS.map(m => m.id), chars = MB.CHARACTER_ORDER, kits = MB.LOADOUTS.map(l => l.id);
    const G = MB.Game; const summary = [];
    MB.Screens.hideAll(); MB.Screens.onRoundFinished = () => {}; // drive rounds manually
    for (let mi = mi0; mi < mi0 + 1; mi++) {
      const setup = { mode: 'cpu', p1: { charId: chars[mi % chars.length], loadout: kits[mi % kits.length] }, p2: { charId: chars[(mi * 5 + 1) % chars.length], loadout: kits[(mi + 2) % kits.length] }, mapId: maps[mi % maps.length], bestOf: 3, cpuLevel: ['easy', 'normal', 'hard'][mi % 3] };
      G.startMatch(setup);
      let steps = 0, phaseSince = 0, lastPhase = '', rounds = 0, lastTurnKey = '';
      while (G.phase !== 'matchOver' && steps < 60 * 60 * 12) {
        if (G.phase === 'intro' || G.phase === 'turn') G.players.forEach(q => q.isCPU = true);
        try { G.step(); MB.FX.update(MB.World.solids); MB.World.update(); } catch (e) { add('step threw: ' + e.message, e.stack.split('\n')[1]); break; }
        if (steps % drawEvery === 0) { try { MB.debug.drawScene(16.7); } catch (e) { add('draw threw: ' + e.message, e.stack.split('\n')[1]); } }
        steps++;
        const turnKey = G.phase + G.activeId + G.round + (G.turnTime > 14900 ? 'n' : '');
        if (G.phase !== lastPhase || (G.phase === 'turn' && G.turnTime > 14900 && lastTurnKey !== turnKey)) { lastPhase = G.phase; phaseSince = 0; } else phaseSince++;
        lastTurnKey = turnKey;
        const lim = { turn: 17000, resolving: 8000, roundEnding: 5000, intro: 3000, roundOver: 1e9 }[G.phase] / MB.STEP_MS;
        if (phaseSince > lim) { add('phase stuck: ' + G.phase, { turnTime: G.turnTime, idle: MB.Combat.idle(), players: G.players.map(q => [q.x | 0, q.y | 0, q.onGround, q.kvx.toFixed(2), q.hp]) }); phaseSince = 0; }
        if (G.phase === 'roundOver') { rounds++; G.nextRound(); continue; }
        for (const q of G.players) {
          for (const k of ['x', 'y', 'vx', 'vy', 'kvx', 'aim', 'hp']) if (!Number.isFinite(q[k])) add('non-finite ' + k, q.charId);
          if (q.hp < 0 || q.hp > 100) add('hp out of range', q.hp);
          if (q.ammo.some(a => a < 0 || !Number.isInteger(a))) add('bad ammo', q.ammo.join());
          if (!q.recent.includes(q.weaponIndex)) add('weapon not in recent list', q.recent.join() + ' / ' + q.weaponIndex);
          if (q.hp > 0 && q.y < MB.H && MB.World.solids.some(s => s !== q.dropFrom && q.x < s.x + s.w - 0.5 && q.x + q.w > s.x + 0.5 && q.y < s.y + s.h - 0.5 && q.y + q.h > s.y + 0.5)) add('embedded in terrain', [q.charId, MB.World.map.id, q.x | 0, q.y | 0]);
          if (q.x < -0.01 || q.x + q.w > MB.W + 0.01) add('outside horizontal bounds', q.x);
        }
        if (G.turnTime < 0 || G.turnTime > G.turnLimit) add('timer out of range', G.turnTime);
        if (G.phase === 'turn' && G.active().hp <= 0) add('dead player has the turn', G.activeId);
        if (MB.Combat.projectiles.length > 40) add('projectile leak', MB.Combat.projectiles.length);
        if (MB.FX.count() > 700) add('particle overflow', MB.FX.count());
      }
      if (G.phase !== 'matchOver') add('match did not finish', { map: setup.mapId, round: G.round, phase: G.phase, score: G.score });
      summary.push(setup.mapId + ' ' + setup.p1.charId + ' v ' + setup.p2.charId + ' → ' + (G.matchResult ? (G.matchResult.draw ? 'draw' : 'P' + G.matchResult.winner) : 'unfinished') + ' in ' + G.round + ' rounds, ' + Math.round(steps / 60) + 's, shots ' + G.totalStats[1].shots + '/' + G.totalStats[2].shots + ' hits ' + G.totalStats[1].hits + '/' + G.totalStats[2].hits);
    }
    return { issues, summary };
  }, [m, drawEvery]);
  console.log(report.summary.join('\n'));
  for (const k in report.issues) { allIssues[k] = allIssues[k] || { n: 0, ex: report.issues[k].ex }; allIssues[k].n += report.issues[k].n; }
  }
  console.log('\nISSUES:', JSON.stringify(allIssues, null, 1));
  console.log('page errors:', errs.slice(0, 10));
  await b.close();
})();
