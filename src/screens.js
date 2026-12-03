// Menus and full-screen states (DOM overlays above the canvas).
// Flow: title -> characters -> loadouts -> map -> versus -> match -> round/victory/defeat/draw screens.
(function (MB) {
  'use strict';
  let root, current = null, stack = [], setup = null;
  const S = () => MB.Settings.get();

  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function portrait(id, cls = '') { const c = MB.CHARACTERS[id]; return '<span class="portrait ' + cls + '" style="--pbg:' + c.portraitBg + '"><img src="' + c.art + 'portrait.png" alt="' + esc(c.name) + '"></span>'; }
  function weaponIcons(ammo) { return '<span class="loadout-icons">' + MB.WEAPONS.map((w, i) => '<span class="li' + (ammo[i] ? '' : ' none') + '"><img src="' + w.icon + '" alt="' + esc(w.short) + '"><b>' + ammo[i] + '</b></span>').join('') + '</span>'; }

  function defaultSetup(mode) {
    return { mode, p1: { charId: 'milo', loadout: 'balanced' }, p2: { charId: 'bao', loadout: 'balanced' }, mapId: 'meadow', bestOf: S().bestOf, cpuLevel: S().cpuLevel };
  }

  // ------------------------------------------------------------------ screen definitions
  const SCREENS = {
    title: {
      render: () => '<div class="panel title-panel">' +
        '<div class="logo"><span class="logo-a">MILO</span><span class="logo-amp">&amp;</span><span class="logo-b">BAO</span></div>' +
        '<div class="logo-sub">WOBBLY BATTLE ARENA</div>' +
        '<div class="menu-col">' +
        '<button data-nav data-act="cpu" class="btn btn-primary">⚔ PLAY VS CPU</button>' +
        '<button data-nav data-act="pvp" class="btn">👥 2 PLAYERS · HOT-SEAT</button>' +
        '<button data-nav data-act="help" class="btn btn-ghost">HOW TO PLAY</button>' +
        '<button data-nav data-act="settings" class="btn btn-ghost">SETTINGS</button>' +
        '</div><div class="hint">Arrow keys + Enter, or click · M mutes</div></div>',
      act: { cpu: () => { setup = defaultSetup('cpu'); go('characters'); }, pvp: () => { setup = defaultSetup('pvp'); go('characters'); }, help: () => go('help'), settings: () => go('settings') },
      back: null, tone: 'full'
    },
    characters: {
      render: () => {
        const col = (slot) => {
          const who = slot === 1 ? (setup.mode === 'cpu' ? 'YOU' : 'PLAYER 1') : (setup.mode === 'cpu' ? 'CPU' : 'PLAYER 2');
          const sel = setup['p' + slot].charId;
          return '<div class="pick-col slot' + slot + '"><div class="pick-head">' + who + '</div><div class="fighter-grid">' +
            MB.CHARACTER_ORDER.map((id, k) => { const c = MB.CHARACTERS[id]; return '<button data-nav data-act="pick" data-slot="' + slot + '" data-id="' + id + '" class="fighter-card' + (sel === id ? ' chosen' : '') + '" style="--bg:' + (c.cardColor || c.portraitBg) + ';--delay:' + (k * 0.27 + slot * 0.13).toFixed(2) + 's" title="' + esc(c.fullName) + '"><span class="fc-shine"></span><canvas class="fc-canvas" data-char="' + id + '" data-facing="' + (slot === 1 ? 1 : -1) + '"></canvas><span class="fc-name">' + c.name + '</span></button>'; }).join('') +
            '</div></div>';
        };
        return '<div class="panel wide fighters"><h2>CHOOSE YOUR FIGHTERS</h2><div class="pick-row">' + col(1) + '<div class="vs-mid">VS</div>' + col(2) + '</div>' +
          '<div class="row-btns"><button data-nav data-act="back" class="btn btn-ghost">◀ BACK</button><button data-nav data-act="next" class="btn btn-primary">NEXT: WEAPONS ▶</button></div></div>';
      },
      after: () => startCardPreviews(),
      act: {
        pick: (b) => {
          setup['p' + b.dataset.slot].charId = b.dataset.id; MB.Audio.play('uiSelect');
          root.querySelectorAll('.slot' + b.dataset.slot + ' .fighter-card').forEach(c => c.classList.toggle('chosen', c === b));
          b.classList.remove('picked'); void b.offsetWidth; b.classList.add('picked');
          MB.Game.setDemoFighters(setup.p1.charId, setup.p2.charId);
        },
        next: () => go('loadouts'), back: () => back()
      },
      back: () => back()
    },
    loadouts: {
      render: () => {
        const col = (slot) => {
          const who = slot === 1 ? (setup.mode === 'cpu' ? 'YOUR KIT' : 'P1 KIT') : (setup.mode === 'cpu' ? 'CPU KIT' : 'P2 KIT');
          const sel = setup['p' + slot].loadout;
          return '<div class="pick-col slot' + slot + '"><div class="pick-head">' + portrait(setup['p' + slot].charId, 'mini') + who + '</div>' +
            MB.LOADOUTS.map(l => '<button data-nav data-act="pick" data-slot="' + slot + '" data-id="' + l.id + '" class="kit-card' + (sel === l.id ? ' chosen' : '') + '"><span class="kit-name">' + l.name + '</span>' + weaponIcons(l.ammo) + '<span class="kit-desc">' + esc(l.desc) + '</span></button>').join('') + '</div>';
        };
        return '<div class="panel wide"><h2>WEAPON SELECTION</h2><div class="sub">Pick a starting kit. Ammo crates top up any weapon during the round.</div><div class="pick-row">' + col(1) + '<div class="vs-mid">VS</div>' + col(2) + '</div>' +
          '<div class="row-btns"><button data-nav data-act="back" class="btn btn-ghost">◀ BACK</button><button data-nav data-act="next" class="btn btn-primary">NEXT: ARENA ▶</button></div></div>';
      },
      act: { pick: (b) => { setup['p' + b.dataset.slot].loadout = b.dataset.id; MB.Audio.play('uiSelect'); rerender(b); }, next: () => go('maps'), back: () => back() },
      back: () => back()
    },
    maps: {
      render: () => {
        const opts = (name, vals, cur, labels) => '<div class="opt-row"><span>' + name + '</span>' + vals.map((v, i) => '<button data-nav data-act="opt" data-key="' + name + '" data-val="' + v + '" class="chip' + (String(cur) === String(v) ? ' on' : '') + '">' + labels[i] + '</button>').join('') + '</div>';
        return '<div class="panel wide"><h2>CHOOSE AN ARENA</h2><div class="map-grid">' +
          MB.MAPS.map(m => '<button data-nav data-act="map" data-id="' + m.id + '" class="map-card' + (setup.mapId === m.id ? ' chosen' : '') + '"><canvas width="240" height="134" data-thumb="' + m.id + '"></canvas><span class="map-name">' + m.name + '</span><span class="map-desc">' + esc(m.desc) + '</span></button>').join('') +
          '</div>' +
          '<div class="opts">' + opts('ROUNDS', [1, 3, 5], setup.bestOf, ['BEST OF 1', 'BEST OF 3', 'BEST OF 5']) +
          (setup.mode === 'cpu' ? opts('CPU', ['easy', 'normal', 'hard'], setup.cpuLevel, ['EASY', 'NORMAL', 'HARD']) : '') + '</div>' +
          '<div class="row-btns"><button data-nav data-act="back" class="btn btn-ghost">◀ BACK</button><button data-nav data-act="start" class="btn btn-primary">START MATCH ▶</button></div></div>';
      },
      after: () => {
        root.querySelectorAll('canvas[data-thumb]').forEach(cv => { cv.width = 240 * 2; cv.height = 134 * 2; MB.World.renderThumb(MB.MAPS.find(m => m.id === cv.dataset.thumb), cv); });
      },
      act: {
        map: (b) => { setup.mapId = b.dataset.id; MB.Audio.play('uiSelect'); root.querySelectorAll('.map-card').forEach(c => c.classList.toggle('chosen', c === b)); MB.Game.startDemo(setup.mapId, setup.p1.charId, setup.p2.charId); },
        opt: (b) => {
          if (b.dataset.key === 'ROUNDS') { setup.bestOf = +b.dataset.val; MB.Settings.set('bestOf', setup.bestOf); }
          else { setup.cpuLevel = b.dataset.val; MB.Settings.set('cpuLevel', setup.cpuLevel); }
          MB.Audio.play('uiMove');
          b.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b));
        },
        start: () => go('versus'), back: () => back()
      },
      back: () => back()
    },
    versus: {
      render: () => {
        const map = MB.MAPS.find(m => m.id === setup.mapId);
        const name = (slot) => MB.CHARACTERS[setup['p' + slot].charId].name;
        const tag = (slot) => setup.mode === 'cpu' ? (slot === 1 ? 'YOU' : 'CPU · ' + setup.cpuLevel.toUpperCase()) : 'PLAYER ' + slot;
        const kit = (slot) => MB.LOADOUTS.find(l => l.id === setup['p' + slot].loadout);
        return '<div class="versus"><div class="vs-side left">' + portrait(setup.p1.charId, 'huge') + '<div class="vs-name">' + name(1) + '</div><div class="vs-tag">' + tag(1) + '</div>' + weaponIcons(kit(1).ammo) + '</div>' +
          '<div class="vs-center"><div class="vs-big">VS</div><div class="vs-map">' + map.name + '</div><div class="vs-rounds">BEST OF ' + setup.bestOf + '</div><button data-nav data-act="go" class="btn btn-primary">FIGHT! ▶</button></div>' +
          '<div class="vs-side right">' + portrait(setup.p2.charId, 'huge') + '<div class="vs-name">' + name(2) + '</div><div class="vs-tag">' + tag(2) + '</div>' + weaponIcons(kit(2).ammo) + '</div></div>';
      },
      after: () => { MB.Audio.play('roundStart'); clearTimeout(SCREENS.versus.timer); SCREENS.versus.timer = setTimeout(() => { if (current === 'versus') SCREENS.versus.act.go(); }, 3200); },
      act: { go: () => { clearTimeout(SCREENS.versus.timer); startMatch(); } },
      back: () => back(), tone: 'dark'
    },
    roundOver: {
      render: (o) => {
        const G = MB.Game, r = G.roundResult;
        const pips = G.roundHistory.map(w => '<span class="pip ' + (w === 0 ? 'd' : 'p' + w) + '"></span>').join('');
        let title, sub = '';
        if (r.draw) { title = 'ROUND ' + G.round + ' · DRAW'; sub = r.reason === 'ammo' ? 'Both fighters ran out of ammo. No point awarded.' : 'Double knock-out! No point awarded.'; }
        else { const p = G.playerById(r.winner); title = MB.CHARACTERS[p.charId].name + ' WINS ROUND ' + G.round; sub = p.isCPU ? 'The CPU takes this one. Shake it off!' : 'Nice shooting!'; }
        return '<div class="panel round-panel">' + (r.draw ? '<div class="badge draw">DRAW</div>' : portrait(G.playerById(r.winner).charId, 'big')) +
          '<h2>' + title + '</h2><div class="sub">' + sub + '</div>' +
          '<div class="scoreline">' + portrait(G.players[0].charId, 'mini') + '<b>' + G.score[1] + '</b><span>—</span><b>' + G.score[2] + '</b>' + portrait(G.players[1].charId, 'mini') + '</div>' +
          '<div class="pips">' + pips + '</div>' +
          '<div class="row-btns"><button data-nav data-act="quit" class="btn btn-ghost">MAIN MENU</button><button data-nav data-act="next" class="btn btn-primary">NEXT ROUND ▶ <kbd>N</kbd></button></div></div>';
      },
      act: { next: () => { hideAll(); MB.Game.nextRound(); enterGame(); }, quit: () => toTitle() },
      keys: { nextRound: 'next', confirm: 'next' }, back: null, tone: 'soft'
    },
    result: {
      render: (o) => {
        const G = MB.Game, m = G.matchResult;
        let kind = 'victory', title = 'VICTORY!', sub = '';
        if (m.draw) { kind = 'draw'; title = 'DRAW!'; sub = 'Nobody could break the tie.'; }
        else {
          const wp = G.playerById(m.winner);
          if (G.mode === 'cpu' && wp.isCPU) { kind = 'defeat'; title = 'DEFEAT'; sub = MB.CHARACTERS[wp.charId].name + ' (CPU) wins the match. Rematch?'; }
          else { sub = MB.CHARACTERS[wp.charId].name + (G.mode === 'pvp' ? ' (Player ' + wp.id + ')' : '') + ' wins the match ' + G.score[1] + '–' + G.score[2] + '!'; }
        }
        const st = (id) => { const s = G.totalStats[id]; const acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0; return '<div class="stat-col">' + portrait(G.playerById(id).charId, 'mini') + '<div><b>' + s.damage + '</b> damage</div><div><b>' + s.shots + '</b> shots</div><div><b>' + acc + '%</b> accuracy</div></div>'; };
        return '<div class="panel result ' + kind + '">' +
          (m.draw ? '<div class="badge draw">DRAW</div>' : portrait(G.playerById(m.winner).charId, 'huge')) +
          '<h1>' + title + '</h1><div class="sub">' + esc(sub) + '</div>' +
          '<div class="scoreline">' + portrait(G.players[0].charId, 'mini') + '<b>' + G.score[1] + '</b><span>—</span><b>' + G.score[2] + '</b>' + portrait(G.players[1].charId, 'mini') + '</div>' +
          '<div class="stats">' + st(1) + st(2) + '</div>' +
          '<div class="row-btns"><button data-nav data-act="menu" class="btn btn-ghost">MAIN MENU</button><button data-nav data-act="setup" class="btn btn-ghost">CHANGE SETUP</button><button data-nav data-act="rematch" class="btn btn-primary">REMATCH ▶</button></div></div>';
      },
      after: () => {
        const G = MB.Game, m = G.matchResult;
        if (m.draw) MB.Audio.play('draw');
        else if (G.mode === 'cpu' && G.playerById(m.winner).isCPU) MB.Audio.play('defeat');
        else { MB.Audio.play('victory'); { const v = MB.Camera.view(); MB.FX.confetti(v.x0, v.x1, v.y0 - 20, 140); } }
      },
      act: { rematch: () => { hideAll(); MB.Game.startMatch(MB.Game.setup); enterGame(); }, setup: () => { setup = MB.Game.setup; stack = ['title']; current = null; MB.Game.startDemo(setup.mapId, setup.p1.charId, setup.p2.charId); go('characters', { replace: true }); stack = ['title']; }, menu: () => toTitle() },
      keys: { restart: 'rematch', confirm: 'rematch' }, back: null, tone: 'soft'
    },
    pause: {
      render: () => '<div class="panel small"><h2>PAUSED</h2><div class="menu-col">' +
        '<button data-nav data-act="resume" class="btn btn-primary">▶ RESUME</button>' +
        '<button data-nav data-act="restart" class="btn">↺ RESTART MATCH <kbd>⌫</kbd></button>' +
        '<button data-nav data-act="help" class="btn btn-ghost">HOW TO PLAY</button>' +
        '<button data-nav data-act="settings" class="btn btn-ghost">SETTINGS</button>' +
        '<button data-nav data-act="quit" class="btn btn-ghost">QUIT TO MENU</button></div></div>',
      act: { resume: () => resume(), restart: () => { hideAll(); MB.Game.startMatch(MB.Game.setup); enterGame(); }, help: () => go('help'), settings: () => go('settings'), quit: () => toTitle() },
      keys: { restart: 'restart' }, back: () => resume(), tone: 'dark'
    },
    settings: {
      render: () => {
        const s = S();
        const slider = (k, label) => '<label class="set-row"><span>' + label + '</span><input data-nav type="range" min="0" max="1" step="0.05" value="' + s[k] + '" data-set="' + k + '"><output>' + Math.round(s[k] * 100) + '</output></label>';
        const toggle = (k, label) => '<div class="set-row"><span>' + label + '</span><button data-nav data-act="toggle" data-key="' + k + '" class="chip' + (s[k] ? ' on' : '') + '">' + (s[k] ? 'ON' : 'OFF') + '</button></div>';
        const choice = (k, label, vals, labels) => '<div class="set-row"><span>' + label + '</span><span class="chips">' + vals.map((v, i) => '<button data-nav data-act="choice" data-key="' + k + '" data-val="' + v + '" class="chip' + (s[k] === v ? ' on' : '') + '">' + labels[i] + '</button>').join('') + '</span></div>';
        return '<div class="panel"><h2>SETTINGS</h2><div class="settings">' +
          slider('master', 'Master volume') + slider('sfx', 'Sound effects') + slider('music', 'Music') +
          toggle('screenShake', 'Screen shake') + toggle('cameraMotion', 'Camera motion') + toggle('reducedFx', 'Reduced effects') +
          choice('guide', 'Aiming guide', ['full', 'short', 'off'], ['FULL', 'SHORT', 'OFF']) +
          choice('touch', 'Touch controls', ['auto', 'on', 'off'], ['AUTO', 'ON', 'OFF']) +
          '</div><div class="row-btns"><button data-nav data-act="back" class="btn btn-primary">◀ BACK</button></div></div>';
      },
      after: () => {
        root.querySelectorAll('input[data-set]').forEach(inp => inp.addEventListener('input', () => { MB.Settings.set(inp.dataset.set, +inp.value); inp.nextElementSibling.textContent = Math.round(inp.value * 100); }));
      },
      act: {
        toggle: (b) => { const k = b.dataset.key; MB.Settings.set(k, !S()[k]); b.classList.toggle('on', S()[k]); b.textContent = S()[k] ? 'ON' : 'OFF'; MB.Audio.play('uiMove'); },
        choice: (b) => { MB.Settings.set(b.dataset.key, b.dataset.val); b.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); MB.Audio.play('uiMove'); },
        back: () => back()
      },
      back: () => back()
    },
    help: {
      render: () => '<div class="panel wide help"><h2>HOW TO PLAY</h2><div class="help-grid">' +
        '<div class="card touch-only"><h3>Touch: move</h3><p><b>Left joystick</b>: push left / right to run · push <b>down</b> to crouch or drop through a floating island · flick <b>up</b> to jump (or tap <b>JUMP</b>; hold for higher).</p></div>' +
        '<div class="card touch-only"><h3>Touch: aim &amp; fire</h3><p><b>Drag up / down</b> anywhere on the right side to aim — the dial shows your angle. Tap <b>FIRE</b> to shoot. Facing follows the way you last ran.</p></div>' +
        '<div class="card touch-only"><h3>Touch: weapons</h3><p><b>◀ ▶</b> cycle weapons · tap the weapon name or <b>☰</b> for the full arsenal · tap a card at the top to equip it · <b>★</b> fills with your Special meter — tap it when full to arm your special · <b>II</b> pauses.</p></div>' +
        '<div class="card kbd-only"><h3>Move</h3><p><kbd>←</kbd><kbd>→</kbd> run · <kbd>↑</kbd> jump (hold for higher) · hold <kbd>↓</kbd> on the ground to <b>crouch</b> (dodges flat shots) · <kbd>↓</kbd> on a floating island drops through it. Islands, movers and barrels let you pass through from below.</p></div>' +
        '<div class="card kbd-only"><h3>Aim &amp; fire</h3><p><kbd>A</kbd>/<kbd>W</kbd> aim up · <kbd>D</kbd>/<kbd>S</kbd> aim down · <kbd>Space</kbd> fire</p><p>Facing follows your last move direction.</p></div>' +
        '<div class="card kbd-only"><h3>Weapons</h3><p><kbd>Q</kbd> next weapon · <kbd>1</kbd>–<kbd>7</kbd> pick directly · <kbd>Tab</kbd>/<kbd>E</kbd> full arsenal · click a card to equip</p></div>' +
        '<div class="card"><h3>Special attack</h3><p>The <b>Special meter</b> under your health fills as you deal damage (and a little from shooting or getting hit). When it is full, arm your fighter\'s signature move with ★ (<kbd>F</kbd>), then aim and fire (FIRE / <kbd>Space</kbd>). ★ again or switching weapon puts it away. Milo: Banana Barrage · Bao: Bamboo Lance · Tuck: Shell Shock · Rocco: Thunder Stomp · Ozzie: Feather Storm · Kira: Mega Boomerang.</p></div>' +
        '<div class="card"><h3>Turns</h3><p>Each turn lasts 15 s. Firing ends your turn; the next turn starts once the shot and its blast settle. Falling into the sea costs ' + MB.FALL_PENALTY + ' HP and ends your turn.</p></div>' +
        '<div class="card"><h3>Arsenal</h3><p><b>Rocket</b> explodes on contact · <b>Grenade</b> bounces, then blows · <b>Minigun</b> 8-round burst · <b>Napalm</b> leaves fire for 3 turns and sets fighters burning · <b>Beehive</b> swarm chases the nearest fighter (even you!) · <b>Crazy Ball</b> ricochets randomly, then explodes · <b>Frost Bomb</b> freezes: slow next turn. Your own blasts hurt you too.</p></div>' +
        '<div class="card"><h3>Arena hazards</h3><p><b>Wind</b> changes every turn and bends your shots (see the arrows under the timer) · <b>moving platforms</b> carry you · <b>barrels</b> chain-explode · <b>bounce pads</b> launch you · <b>portals</b> teleport you and your shots · on Lava Crater, watch for <b>meteor</b> warnings!</p></div>' +
        '<div class="card"><h3>Rounds</h3><p>KO your rival to win a round. If both fighters run out of ammo, or KO each other at once, the round is a draw (no point). Pickups: ❤ health, ▣ ammo, ◆ shield.</p></div>' +
        '<div class="card kbd-only"><h3>Other keys</h3><p><kbd>Esc</kbd>/<kbd>P</kbd> pause · <kbd>N</kbd>/<kbd>Enter</kbd> next round · <kbd>⌫</kbd> restart (paused / match over) · <kbd>M</kbd> mute · <kbd>H</kbd> or <kbd>Ctrl</kbd>+<kbd>I</kbd> this help</p></div>' +
        '</div><div class="row-btns"><button data-nav data-act="back" class="btn btn-primary">◀ BACK</button></div></div>',
      act: { back: () => back() }, back: () => back()
    }
  };

  // ------------------------------------------------------------------ live fighter cards
  // Every card shows the whole character idling with a weapon, drawn by the real rig.
  let previewRaf = 0;
  function startCardPreviews() {
    cancelAnimationFrame(previewRaf);
    const items = [...root.querySelectorAll('canvas.fc-canvas')].map(cv => {
      const id = cv.dataset.char, facing = +cv.dataset.facing;
      const p = MB.Game.makePlayer(facing > 0 ? 1 : 2, id, 'balanced');
      p.x = 0; p.y = 0; p.facing = facing; p.aim = 22; p.weaponIndex = 0; p.onGround = true;
      return { cv, p, ctx: cv.getContext('2d') };
    });
    let last = performance.now(), t0 = last;
    const frame = (now) => {
      if (!items.length || !items[0].cv.isConnected) return;
      const dt = Math.min(50, now - last); last = now;
      for (const it of items) {
        const r = it.cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
        if (it.cv.width !== W || it.cv.height !== H) { it.cv.width = W; it.cv.height = H; }
        const c = it.ctx, p = it.p;
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
        // gentle aim sway so the pose keeps breathing
        p.aim = 20 + Math.sin((now - t0) / 700 + p.charId.length) * 10;
        MB.Rig.animate(p, dt);
        const sc = H / 112;
        c.setTransform(sc, 0, 0, sc, W / 2 - (p.x + p.w / 2) * sc, H - 8 * sc - (p.y + p.h) * sc);
        c.fillStyle = 'rgba(10,20,40,.22)'; c.beginPath(); c.ellipse(p.x + p.w / 2, p.y + p.h + 1, 26, 5, 0, 0, Math.PI * 2); c.fill();
        MB.Rig.drawCharacter(c, p);
      }
      previewRaf = requestAnimationFrame(frame);
    };
    previewRaf = requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ navigation
  function render(name, opts) {
    const def = SCREENS[name];
    root.innerHTML = '<div class="screen screen-' + name + ' tone-' + (def.tone || 'soft') + '">' + def.render(opts || {}) + '</div>';
    root.classList.add('visible');
    root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', (e) => { e.preventDefault(); const fn = def.act[b.dataset.act]; if (fn) { if (b.dataset.act !== 'pick' && b.dataset.act !== 'opt' && b.dataset.act !== 'toggle' && b.dataset.act !== 'choice' && b.dataset.act !== 'map') MB.Audio.play(b.dataset.act === 'back' ? 'uiBack' : 'uiSelect'); fn(b); } }));
    if (setup && MB.Game.mode === 'demo' && ['characters', 'loadouts', 'maps', 'versus'].includes(name)) MB.Game.setDemoFighters(setup.p1.charId, setup.p2.charId);
    if (def.after) def.after(opts || {});
    const first = root.querySelector('.btn-primary[data-nav]') || root.querySelector('[data-nav]');
    if (first && !opts.keepFocus) first.focus({ preventScroll: true });
    MB.Input.setContext('menu');
  }
  function go(name, opts = {}) {
    if (current && !opts.replace) stack.push(current);
    current = name; render(name, opts);
  }
  function rerender(btn) {
    const idx = [...root.querySelectorAll('[data-nav]')].indexOf(btn);
    render(current, { keepFocus: true });
    const again = root.querySelectorAll('[data-nav]')[idx];
    if (again) again.focus({ preventScroll: true });
  }
  function back() {
    const prev = stack.pop();
    if (!prev) return;
    current = prev; render(prev, {});
  }
  function hideAll() { root.classList.remove('visible'); root.innerHTML = ''; current = null; stack = []; }
  function enterGame() { hideAll(); MB.Game.paused = false; MB.Input.setContext('game'); if (document.activeElement) document.activeElement.blur(); }
  function toTitle() { hideAll(); MB.Arsenal.close(); MB.Game.startDemo((setup && setup.mapId) || 'meadow'); current = null; go('title'); }
  function startMatch() { hideAll(); MB.Game.startMatch(setup); enterGame(); }

  function pause() {
    const G = MB.Game;
    if (G.mode === 'demo' || current) return;
    if (G.phase === 'roundOver' || G.phase === 'matchOver') return;
    MB.Arsenal.close();
    G.paused = true; MB.Audio.play('uiBack');
    go('pause');
  }
  function resume() { hideAll(); enterGame(); }
  function openHelp() {
    const G = MB.Game;
    if (current === 'help') { back(); if (!current) enterGame(); return; }
    if (G.mode !== 'demo' && !current) { MB.Arsenal.close(); G.paused = true; stack = ['pause']; current = 'pause'; }
    go('help');
  }

  function onRoundFinished(G) {
    if (G.mode === 'demo') return;
    MB.Arsenal.close();
    if (G.phase === 'matchOver') { current = null; stack = []; go('result'); }
    else if (G.phase === 'roundOver') { current = null; stack = []; go('roundOver'); }
  }

  // Spatial keyboard navigation between [data-nav] elements in the open screen.
  function navigate(dir) {
    const items = [...root.querySelectorAll('[data-nav]')].filter(e => e.offsetParent !== null);
    if (!items.length) return;
    const cur = document.activeElement && items.includes(document.activeElement) ? document.activeElement : null;
    if (!cur) { items[0].focus({ preventScroll: true }); return; }
    const r0 = cur.getBoundingClientRect(), c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
    let best = null, bestScore = Infinity;
    for (const it of items) {
      if (it === cur) continue;
      const r = it.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const dx = c.x - c0.x, dy = c.y - c0.y;
      const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
      const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along <= 4) continue;
      const score = along + across * 2.2;
      if (score < bestScore) { bestScore = score; best = it; }
    }
    if (best) { best.focus({ preventScroll: true }); MB.Audio.play('uiMove'); }
  }

  MB.Input.on('menu', (actions, e) => {
    if (!current) return false;
    const def = SCREENS[current];
    const code = e.code;
    const inRange = document.activeElement && document.activeElement.type === 'range';
    if (code === 'ArrowUp') { navigate('up'); return true; }
    if (code === 'ArrowDown') { navigate('down'); return true; }
    if (!inRange && code === 'ArrowLeft') { navigate('left'); return true; }
    if (!inRange && code === 'ArrowRight') { navigate('right'); return true; }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      const a = document.activeElement;
      if (a && root.contains(a) && a.tagName === 'BUTTON') { a.click(); return true; }
      if (def.keys && def.keys.confirm) { def.act[def.keys.confirm](); return true; }
      return true;
    }
    if (code === 'Escape') { if (def.back) { MB.Audio.play('uiBack'); def.back(); } return true; }
    if (def.keys) for (const a of actions) if (def.keys[a]) { MB.Audio.play('uiSelect'); def.act[def.keys[a]](); return true; }
    if (code === 'Tab') return false; // native focus cycling
    return false;
  });

  // Context-free actions (pause, help, mute, arsenal) dispatched by the input manager.
  MB.Input.on('global', (action) => {
    const G = MB.Game;
    if (action === 'mute') { const m = MB.Audio.toggleMute(); MB.HUD.toast(m ? 'SOUND OFF' : 'SOUND ON'); }
    else if (action === 'help') openHelp();
    else if (action === 'pause') { if (MB.Arsenal.isOpen()) MB.Arsenal.close(); else pause(); }
    else if (action === 'arsenal') MB.Arsenal.toggle();
  });

  function build() {
    root = document.getElementById('screens');
    root.addEventListener('pointerdown', e => e.stopPropagation());
  }

  MB.Screens = { build, go, back, toTitle, pause, resume, onRoundFinished, hideAll, current: () => current };
})(window.MB);
