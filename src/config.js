// Static configuration: world constants, characters, weapons, loadouts, maps and key bindings.
// Gameplay code reads these tables; nothing in here holds runtime state.
window.MB = window.MB || {};
(function (MB) {
  'use strict';

  MB.VW = 1000;              // logical SCREEN width (HUD, menus, canvas)
  // Mobile branch: phones are wider than 16:9 in landscape, so the logical screen widens to the
  // device's aspect (height stays 560) instead of leaving black bars beside the arena.
  // The HUD anchors to the screen edges, so it simply spreads out; the world is unchanged.
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      const long = Math.max(window.innerWidth, window.innerHeight), short = Math.min(window.innerWidth, window.innerHeight);
      if (short > 0) MB.VW = Math.round(Math.max(1000, Math.min(1240, 560 * long / short)));
    }
  } catch (e) { /* keep 1000 */ }
  MB.VH = 560;               // logical SCREEN height
  MB.W = 1600;               // WORLD width (arena); the camera zooms between the fighters
  MB.H = 896;                // WORLD height (same 16:9 shape, so fully zoomed out shows it all)
  MB.STEP_MS = 1000 / 60;    // fixed simulation step; every physics rule is tuned per step
  MB.GRAVITY = 0.55;         // player gravity per step
  MB.TURN_DURATION = 15000;  // ms of free action per turn
  MB.NO_AMMO_TURN = 6000;    // shortened turn when the active player has nothing to fire
  MB.PLAYER_W = 40;
  MB.PLAYER_H = 62;
  MB.FALL_PENALTY = 20;      // damage for falling out of the arena (then respawn)

  // ------------------------------------------------------------------ characters
  // Rig coordinates are in SOURCE pixels of the original full illustration
  // (panda already mirrored so both characters face right in source space).
  // The rig converts them to world units with k = height / origH.
  MB.CHARACTERS = {
    milo: {
      id: 'milo', cardColor: '#ff9d4a', name: 'MILO', fullName: 'Milo the Monkey', species: 'monkey',
      blurb: 'Cheeky, bouncy and never sits still. Loves big booms.',
      art: 'assets/characters/monkey/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 863, origH: 852, height: 80,
      anchor: [530, 848], neck: [545, 548], chest: [578, 630],
      shoulderBack: [452, 596], shoulderFront: [646, 586],
      hipBack: [405, 722], hipFront: [612, 730], tailPivot: [352, 700],
      arm: { fur: '#a9561f', furLight: '#d27b38', outline: '#4e2209', paw: '#f7d1a0', pawShade: '#d79a62', pawLine: '#9a5a2c', thick: 6.0 },
      portraitBg: '#f5b66e'
    },
    bao: {
      id: 'bao', cardColor: '#6cc8ff', name: 'BAO', fullName: 'Bao the Panda', species: 'panda',
      blurb: 'Calm, cuddly and surprisingly accurate. Snack-powered.',
      art: 'assets/characters/panda/', layers: ['torso', 'head', 'legBack', 'legFront'],
      origW: 808, origH: 835, height: 80,
      anchor: [492, 830], neck: [480, 535], chest: [524, 630],
      shoulderBack: [350, 596], shoulderFront: [612, 570],
      hipBack: [356, 716], hipFront: [612, 712],
      arm: { fur: '#2c2529', furLight: '#4d4349', outline: '#0f0b0d', paw: '#2c2529', pawShade: '#1a1517', pawLine: '#6e6166', thick: 6.2 },
      portraitBg: '#f4f5fa'
    },
    // Roster cut from the reference sheet (tools/build_ref_characters.py); coordinates in crop pixels.
    tuck: {
      id: 'tuck', cardColor: '#7fdc4f', hitW: 52, name: 'TUCK', fullName: 'Tuck the Tortoise', species: 'tortoise',
      blurb: 'Slow to run, impossible to rattle. Packs a shell-mounted cannon.',
      art: 'assets/characters/tuck/', layers: ['torso', 'head', 'legBack', 'legFront'],
      origW: 439, origH: 450, height: 66,
      anchor: [215, 428], neck: [292, 252], chest: [300, 300], mount: [214, 302],
      shoulderBack: [240, 290], shoulderFront: [320, 290],
      hipBack: [78, 368], hipFront: [330, 345],
      arm: { fur: '#7cc23a', furLight: '#a8dd5a', outline: '#050508', paw: '#7cc23a', pawShade: '#5c9a2a', pawLine: '#050508', thick: 7 },
      portraitBg: '#d8f3b0'
    },
    rocco: {
      id: 'rocco', cardColor: '#b08cff', hitW: 62, name: 'ROCCO', fullName: 'Rocco the Rhino', species: 'rhino',
      blurb: 'Big horn, bigger heart. Harness-mounted and charging.',
      art: 'assets/characters/rocco/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 588, origH: 498, height: 70,
      anchor: [290, 486], neck: [340, 282], chest: [330, 330], mount: [292, 318],
      shoulderBack: [300, 330], shoulderFront: [380, 330],
      hipBack: [126, 392], hipFront: [420, 410], tailPivot: [110, 286],
      arm: { fur: '#8a8996', furLight: '#b4b3bf', outline: '#050508', paw: '#8a8996', pawShade: '#6a6977', pawLine: '#050508', thick: 8 },
      portraitBg: '#e4e0ef'
    },
    ozzie: {
      id: 'ozzie', cardColor: '#ff7fc4', hitW: 38, name: 'OZZIE', fullName: 'Ozzie the Ostrich', species: 'ostrich',
      blurb: 'All legs and nerves. Lightning reflexes, feathery flair.',
      art: 'assets/characters/ozzie/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 368, origH: 521, height: 88,
      anchor: [190, 508], neck: [278, 234], chest: [272, 300],
      shoulderBack: [226, 298], shoulderFront: [298, 292],
      hipBack: [160, 372], hipFront: [232, 372], tailPivot: [160, 262],
      arm: { fur: '#2f3046', furLight: '#55566e', outline: '#050508', paw: '#f6e2cc', pawShade: '#e2c4a6', pawLine: '#050508', thick: 7 },
      portraitBg: '#fbe3d6'
    },
    kira: {
      id: 'kira', cardColor: '#ffc93d', hitW: 40, name: 'KIRA', fullName: 'Kira the Kangaroo', species: 'kangaroo',
      blurb: 'Springy, scrappy and always ready to hop into the fight.',
      art: 'assets/characters/kira/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 446, origH: 511, height: 84,
      anchor: [270, 497], neck: [278, 244], chest: [296, 306],
      shoulderBack: [234, 284], shoulderFront: [322, 288],
      hipBack: [200, 382], hipFront: [312, 420], tailPivot: [165, 420],
      arm: { fur: '#ec8c34', furLight: '#f7b56a', outline: '#050508', paw: '#ec8c34', pawShade: '#c86f22', pawLine: '#050508', thick: 7 },
      portraitBg: '#fbe2c0'
    }
  };
  MB.CHARACTER_ORDER = ['milo', 'bao', 'tuck', 'rocco', 'ozzie', 'kira'];

  // Player-slot accents (used for HUD rails, trajectory guides and highlights).
  MB.SLOT_COLORS = {
    1: { accent: '#39d5ff', deep: '#0b7fd0', name: 'P1' },
    2: { accent: '#ff72b6', deep: '#d02f7c', name: 'P2' }
  };

  // ------------------------------------------------------------------ weapons
  // type: rocket = explodes on contact; grenade = bounces, explodes on fuse or
  // direct hit; burst = rapid-fire stream of small rounds (one ammo per burst).
  // held.* are coordinates inside the held-weapon SVG viewBox; held.scale maps
  // them to world units. The muzzle point is where projectiles spawn.
  MB.WEAPONS = [
    {
      id: 'rocket', name: 'Rocket Launcher', short: 'Rocket', type: 'rocket',
      speed: 9.4, gravity: 0.2, radius: 62, damage: 34, projectileR: 6, cooldown: 650,
      color: '#ffd166', icon: 'assets/weapons/icons/rocket-launcher.png', ammoIcon: 'assets/weapons/ammo/rocket-ammo.png',
      desc: 'Fast rocket. Explodes on contact and carves platforms.',
      stats: { power: 0.7, blast: 0.65, range: 0.85 },
      held: { src: 'assets/weapons/held/rocket-launcher.svg', vb: [240, 100], scale: 0.25, pivot: [120, 47], rear: [93, 72], front: [152, 69], muzzle: [238, 47], back: [8, 47], twoHanded: true },
      recoil: 4.5, shake: 0.42
    },
    {
      id: 'grenade', name: 'Grenade', short: 'Grenade', type: 'grenade',
      speed: 7.6, gravity: 0.32, radius: 82, damage: 46, projectileR: 7, cooldown: 850,
      fuse: 2400, bounce: 0.46, friction: 0.72,
      color: '#a3e635', icon: 'assets/weapons/icons/grenade.png', ammoIcon: 'assets/weapons/ammo/grenade-ammo.png',
      desc: 'Lobbed and bouncy. Big blast after a short fuse, or on a direct hit.',
      stats: { power: 0.95, blast: 1.0, range: 0.5 },
      held: { src: 'assets/weapons/held/grenade.svg', vb: [100, 110], scale: 0.15, pivot: [50, 68], rear: [50, 74], muzzle: [50, 68], twoHanded: false, holdOut: 9 },
      recoil: 0, shake: 0.55
    },
    {
      id: 'minigun', name: 'Heavy Rapid-Fire', short: 'Minigun', type: 'burst',
      speed: 13, gravity: 0.05, radius: 15, damage: 6, projectileR: 3, cooldown: 1000,
      burst: 8, burstInterval: 4, spread: 2.4,
      color: '#ffe066', icon: 'assets/weapons/icons/heavy-rapid-fire.png', ammoIcon: 'assets/weapons/ammo/bullet-ammo.png',
      desc: 'Eight-round burst on a flat line. Each round chips damage.',
      stats: { power: 0.6, blast: 0.2, range: 1.0 },
      held: { src: 'assets/weapons/held/minigun.svg', vb: [240, 100], scale: 0.26, pivot: [86, 46], rear: [50, 72], front: [127, 72], muzzle: [222, 46], back: [10, 46], twoHanded: true },
      recoil: 2.2, shake: 0.12
        },
    // ---- lasting-effect & chaos weapons (all of them can hurt the thrower too)
    {
      id: 'napalm', name: 'Napalm Flask', short: 'Napalm', type: 'napalm',
      speed: 7.4, gravity: 0.3, radius: 28, damage: 8, projectileR: 6, cooldown: 800,
      patchW: 120, patchTurns: 3, burnTurns: 2, burnDamage: 6, contactDamage: 3,
      color: '#ff7a1a', icon: 'assets/weapons/icons/napalm.png', ammoIcon: 'assets/weapons/ammo/napalm-ammo.png',
      desc: 'Splashes burning fuel that keeps burning for 3 turns. Anyone caught catches fire and burns at the start of their turns.',
      stats: { power: 0.45, blast: 0.6, range: 0.55 },
      held: { src: 'assets/weapons/held/napalm.svg', vb: [100, 110], scale: 0.15, pivot: [50, 70], rear: [50, 74], muzzle: [50, 70], twoHanded: false, holdOut: 9 },
      recoil: 0, shake: 0.25
    },
    {
      id: 'beehive', name: 'Beehive', short: 'Beehive', type: 'hive',
      speed: 7.2, gravity: 0.3, radius: 0, damage: 0, projectileR: 7, cooldown: 800,
      bees: 8, swarmMs: 9000, sting: 2, stingEvery: 32, beeSpeed: 2.3,
      color: '#ffbe2e', icon: 'assets/weapons/icons/beehive.png', ammoIcon: 'assets/weapons/ammo/beehive-ammo.png',
      desc: 'Cracks open into an angry swarm that chases the NEAREST fighter, even you, for 9 seconds.',
      stats: { power: 0.5, blast: 0.3, range: 0.55 },
      held: { src: 'assets/weapons/held/beehive.svg', vb: [100, 110], scale: 0.16, pivot: [50, 62], rear: [50, 70], muzzle: [50, 62], twoHanded: false, holdOut: 9 },
      recoil: 0, shake: 0.05
    },
    {
      id: 'crazyball', name: 'Crazy Ball', short: 'Crazy Ball', type: 'crazy',
      speed: 8.2, gravity: 0.28, radius: 60, damage: 34, projectileR: 7, cooldown: 800,
      fuse: 4200, bounce: 0.9, friction: 0.98, chaos: 0.9,
      color: '#ff4fa3', icon: 'assets/weapons/icons/crazyball.png', ammoIcon: 'assets/weapons/ammo/crazyball-ammo.png',
      desc: 'Ricochets at random angles on every bounce, then explodes. The guide only shows the first hop!',
      stats: { power: 0.75, blast: 0.6, range: 0.9 },
      held: { src: 'assets/weapons/held/crazyball.svg', vb: [100, 100], scale: 0.15, pivot: [50, 50], rear: [50, 56], muzzle: [50, 50], twoHanded: false, holdOut: 9 },
      recoil: 0, shake: 0.4
    },
    {
      id: 'frost', name: 'Frost Bomb', short: 'Frost', type: 'frost',
      speed: 7.6, gravity: 0.32, radius: 72, damage: 14, projectileR: 7, cooldown: 800,
      freezeTurns: 1, speedMul: 0.45, jumpMul: 0.72,
      color: '#8fe3ff', icon: 'assets/weapons/icons/frostbomb.png', ammoIcon: 'assets/weapons/ammo/frostbomb-ammo.png',
      desc: 'Icy blast. Anyone caught is frozen: slow and low-jumping for their next turn.',
      stats: { power: 0.35, blast: 0.8, range: 0.55 },
      held: { src: 'assets/weapons/held/frostbomb.svg', vb: [100, 110], scale: 0.15, pivot: [50, 66], rear: [50, 72], muzzle: [50, 66], twoHanded: false, holdOut: 9 },
      recoil: 0, shake: 0.35
    }
  ];

  // ------------------------------------------------------------------ special attacks
  // One signature move per fighter, unlocked by filling the Special meter (F to arm, Space to fire).
  // kind = projectile behaviour (see physics/combat); type 'rocket' = explodes on impact.
  MB.SPECIAL_METER = { max: 100, perDamage: 1.1, perShot: 6, perDamageTaken: 0.5 };
  const H_ = 'assets/weapons/held/';
  MB.SPECIALS = {
    milo: { id: 'banana', name: 'Banana Barrage', kind: 'banana', type: 'rocket', special: true,
      speed: 8.6, gravity: 0.28, radius: 46, damage: 22, projectileR: 8, color: '#ffd23f', shake: 0.45, recoil: 0,
      desc: 'A banana bunch that splits into 5 exploding bananas.',
      held: { src: H_ + 'special-banana.svg', vb: [100, 110], scale: 0.17, pivot: [50, 62], rear: [50, 70], muzzle: [50, 62], twoHanded: false, holdOut: 9 } },
    bao: { id: 'bamboo', name: 'Bamboo Lance', kind: 'bamboo', type: 'rocket', special: true,
      speed: 15, gravity: 0.07, radius: 34, damage: 58, blastMul: 0.45, pierce: true, windK: 0.15, projectileR: 5, color: '#9be05a', shake: 0.55, recoil: 3,
      desc: 'Lightning-fast spear that flies through floating platforms. 58 on a direct hit.',
      held: { src: H_ + 'special-bamboo.svg', vb: [240, 60], scale: 0.27, pivot: [110, 30], rear: [86, 34], front: [146, 33], muzzle: [238, 30], back: [4, 30], twoHanded: true } },
    tuck: { id: 'shellshock', name: 'Shell Shock', kind: 'shell', type: 'rocket', special: true,
      speed: 9.6, gravity: 0.3, radius: 115, damage: 55, blastMul: 0.85, projectileR: 9, color: '#e8b25a', shake: 0.9, recoil: 6,
      desc: 'A massive shell-mortar with a huge blast and crater.',
      held: { src: H_ + 'special-mortar.svg', vb: [240, 100], scale: 0.25, pivot: [100, 50], rear: [90, 70], front: [150, 70], muzzle: [232, 50], back: [20, 50], twoHanded: true } },
    rocco: { id: 'stomp', name: 'Thunder Stomp', kind: 'quake', type: 'rocket', special: true,
      speed: 7, life: 150, radius: 48, damage: 52, knock: 1.6, projectileR: 14, color: '#c9a77a', shake: 0.8, recoil: 5, windK: 0,
      desc: 'Hammer slam: a shockwave rolls along the ground and blasts the first fighter it reaches.',
      held: { src: H_ + 'special-hammer.svg', vb: [240, 100], scale: 0.24, pivot: [96, 50], rear: [60, 50], front: [130, 50], muzzle: [200, 50], back: [10, 50], twoHanded: true } },
    ozzie: { id: 'feathers', name: 'Feather Storm', kind: 'feather', type: 'rocket', special: true,
      speed: 12.5, gravity: 0.07, radius: 16, damage: 9, count: 10, fanDeg: 14, burstInterval: 2, projectileR: 3, windK: 0.5, color: '#f2eef8', shake: 0.15, recoil: 1,
      desc: 'A fan of 10 razor feathers. Up close, all of them hit.',
      held: { src: H_ + 'special-feathers.svg', vb: [100, 100], scale: 0.17, pivot: [50, 60], rear: [50, 84], muzzle: [50, 50], twoHanded: false, holdOut: 9 } },
    kira: { id: 'boomerang', name: 'Mega Boomerang', kind: 'boomerang', type: 'rocket', special: true,
      speed: 11.5, dec: 0.2, curve: 0.03, life: 170, radius: 0, damage: 40, knock: 1.6, projectileR: 10, color: '#ff9a3d', shake: 0.3, recoil: 0, windK: 0,
      desc: 'Flies out and comes back: can hit on the way out AND on the way back (40 each).',
      held: { src: H_ + 'special-boomerang.svg', vb: [100, 100], scale: 0.16, pivot: [50, 50], rear: [50, 56], muzzle: [50, 50], twoHanded: false, holdOut: 9 } }
  };

  // Starting ammo presets ("weapon selection" before a match). Order follows WEAPONS.
  MB.LOADOUTS = [
    // ammo order: rocket, grenade, minigun, napalm, beehive, crazy ball, frost
    { id: 'balanced', name: 'Balanced', ammo: [4, 2, 2, 1, 1, 1, 1], start: 0, desc: 'A bit of everything, including one of each special.' },
    { id: 'demolition', name: 'Demolition', ammo: [6, 2, 1, 0, 0, 2, 0], start: 0, desc: 'Rocket-heavy with crazy-ball backup.' },
    { id: 'grenadier', name: 'Grenadier', ammo: [2, 5, 1, 1, 0, 2, 0], start: 1, desc: 'Bounce shots and burning fuel.' },
    { id: 'gunner', name: 'Gunner', ammo: [3, 1, 4, 0, 1, 0, 1], start: 2, desc: 'Rapid-fire bursts, bees and ice.' },
    { id: 'chaos', name: 'Chaos', ammo: [2, 1, 1, 2, 2, 2, 2], start: 3, desc: 'Fire, bees, ice and bouncing madness.' }
  ];
  MB.AMMO_CAPS = [8, 6, 5, 3, 3, 3, 3];
  MB.AMMO_CRATE = [2, 1, 1, 0, 0, 0, 0]; // plus one random special (see game.js)

  MB.PICKUP_TYPES = {
    health: { name: 'HEALTH +25', color: '#ef4444' },
    ammo: { name: 'AMMO CRATE', color: '#f59e0b' },
    shield: { name: 'SHIELD', color: '#38bdf8' }
  };

  // ------------------------------------------------------------------ maps
  // ground: indestructible floor segments (gaps fall into water/void).
  // platforms: destructible floating islands. spawns: [x] for P1/P2 (feet y found automatically).
  MB.MAPS = [
    // hills: [amplitude, period, phase] sine layers for the rolling, destructible ground.
    // props: explosive barrels (x), bounce pads (x), portal pairs [ax, ay, bx, by]. decor is cosmetic.
    {
      id: 'meadow', name: 'Sunny Meadow', desc: 'Hills, a balloon platform, a bounce mushroom and TNT.',
      extra: { platforms: [{ x: 290, y: 520, w: 130 }, { x: 1180, y: 500, w: 140 }], barrels: [1060] },
      theme: 'meadow', friction: 1, groundY: 492, hills: [[18, 620, 0.6], [7, 210, 1.9]],
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 190, y: 380, w: 170 }, { x: 430, y: 250, w: 130, move: { dx: 120, period: 7, style: 'balloon' } }, { x: 640, y: 372, w: 160 }, { x: 815, y: 296, w: 120 }, { x: 40, y: 300, w: 100 }],
      wind: 0.012,
      props: { barrels: [470, 505], springs: [605] },
      decor: [{ type: 'fence', x: 14 }, { type: 'bush', x: 170 }, { type: 'hay', x: 395 }, { type: 'sign', x: 700 }, { type: 'bush', x: 772 }, { type: 'rock', x: 955 }],
      spawns: [100, 895]
    },
    {
      id: 'jungle', name: 'Tropical Jungle', desc: 'Temple ruins, a vine elevator and launch mushrooms.',
      extra: { platforms: [{ x: 400, y: 505, w: 120 }, { x: 1140, y: 470, w: 120 }], springs: [1260] },
      theme: 'jungle', friction: 1, groundY: 496, hills: [[22, 500, 2.4], [8, 170, 0.3]],
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 150, y: 392, w: 150 }, { x: 330, y: 300, w: 110 }, { x: 485, y: 330, w: 90, move: { dy: 95, period: 6, style: 'vine' } }, { x: 600, y: 240, w: 120 }, { x: 700, y: 346, w: 140 }, { x: 60, y: 290, w: 95 }, { x: 860, y: 258, w: 100 }],
      wind: 0.008,
      props: { barrels: [420], springs: [250, 745] },
      decor: [{ type: 'fern', x: 120 }, { type: 'totem', x: 335 }, { type: 'fern', x: 520 }, { type: 'fern', x: 640 }, { type: 'rock', x: 830 }, { type: 'fern', x: 965 }],
      spawns: [70, 915]
    },
    {
      id: 'islands', name: 'Sunset Islands', desc: 'Three beaches, drifting rafts and a pair of portals. Breezy!',
      extra: { platforms: [{ x: 560, y: 505, w: 120 }, { x: 960, y: 495, w: 120 }] },
      theme: 'islands', friction: 1, groundY: 486, hills: [[9, 260, 0.5]],
      ground: [{ x: 0, w: 290 }, { x: 385, w: 230 }, { x: 710, w: 290 }],
      platforms: [{ x: 440, y: 292, w: 125 }, { x: 290, y: 448, w: 90, move: { dx: 55, period: 5, style: 'raft' } }, { x: 625, y: 448, w: 80, move: { dx: 50, period: 5.5, phase: 1.6, style: 'raft' } }, { x: 230, y: 350, w: 130 }, { x: 640, y: 350, w: 130 }, { x: 70, y: 325, w: 110 }, { x: 830, y: 312, w: 110 }],
      wind: 0.02,
      props: { barrels: [455, 560], portals: [[125, 245, 885, 235]] },
      decor: [{ type: 'palm', x: 26 }, { type: 'umbrella', x: 205 }, { type: 'shell', x: 250 }, { type: 'shell', x: 760 }, { type: 'umbrella', x: 805 }, { type: 'palm', x: 975, flip: true }],
      spawns: [90, 905]
    },
    {
      id: 'winter', name: 'Winter Arena', desc: 'Slippery hills, gusty wind and a drifting balloon deck.',
      extra: { platforms: [{ x: 250, y: 520, w: 120 }, { x: 1230, y: 515, w: 120 }], barrels: [1000] },
      theme: 'winter', friction: 0.22, groundY: 494, hills: [[20, 560, 1.2], [6, 190, 2.7]],
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 170, y: 375, w: 150 }, { x: 430, y: 300, w: 140, move: { dx: 150, period: 9, style: 'balloon' } }, { x: 680, y: 375, w: 150 }, { x: 40, y: 282, w: 100 }, { x: 860, y: 282, w: 100 }],
      wind: 0.018,
      props: { barrels: [470, 505, 762], springs: [305] },
      decor: [{ type: 'pine', x: 22 }, { type: 'snowman', x: 205 }, { type: 'crystal', x: 385 }, { type: 'pine', x: 625 }, { type: 'snowman', x: 860, flip: true }, { type: 'crystal', x: 975 }],
      spawns: [90, 900]
    },
    {
      id: 'volcano', name: 'Lava Crater', desc: 'Lava lake, a chained shuttle rock and meteor showers.',
      extra: { platforms: [{ x: 620, y: 470, w: 110 }, { x: 870, y: 470, w: 110 }] },
      theme: 'volcano', friction: 1, groundY: 490, hills: [[10, 280, 1.1], [5, 120, 0.2]],
      ground: [{ x: 0, w: 320 }, { x: 420, w: 170 }, { x: 690, w: 310 }],
      platforms: [{ x: 150, y: 378, w: 130 }, { x: 445, y: 300, w: 110, move: { dx: 160, period: 8, style: 'chain' } }, { x: 730, y: 378, w: 130 }, { x: 60, y: 282, w: 90 }, { x: 860, y: 282, w: 90 }, { x: 330, y: 220, w: 80 }, { x: 590, y: 220, w: 80 }],
      wind: 0.014, meteors: 3,
      props: { barrels: [245, 505], springs: [775], portals: [[370, 425, 640, 425]] },
      decor: [{ type: 'lavarock', x: 125 }, { type: 'skull', x: 290 }, { type: 'lavarock', x: 455 }, { type: 'skull', x: 720 }, { type: 'lavarock', x: 850 }, { type: 'lavarock', x: 975 }],
      spawns: [80, 920]
    }
  ];

  // Layouts above are authored on the original 1000x560 grid. Convert them to the larger
  // world: stretch horizontally, move everything down into the taller world (new sky space
  // on top), keep sea/lava gaps jumpable, then add each map's extra high platforms.
  (function upgradeMaps() {
    const SX = MB.W / 1000, DY = MB.H - 560;
    for (const m of MB.MAPS) {
      m.groundY += DY;
      m.hills = (m.hills || []).map(([a, per, ph]) => [a, per * SX, ph]);
      const segs = m.ground.map(g => ({ x0: g.x * SX, x1: (g.x + g.w) * SX, ox0: g.x, ox1: g.x + g.w }));
      for (let k = 0; k + 1 < segs.length; k++) {
        const oldGap = segs[k + 1].ox0 - segs[k].ox1, gap = segs[k + 1].x0 - segs[k].x1, want = oldGap * 1.15;
        if (gap > want) { const d = (gap - want) / 2; segs[k].x1 += d; segs[k + 1].x0 -= d; }
      }
      m.ground = segs.map(g => ({ x: Math.round(g.x0), w: Math.round(g.x1 - g.x0) }));
      m.platforms = m.platforms.map(p => Object.assign({}, p, { x: Math.round(p.x * SX), y: p.y + DY, w: Math.round(p.w * SX) },
        p.move ? { move: Object.assign({}, p.move, { dx: (p.move.dx || 0) * SX }) } : {}));
      const pr = m.props || (m.props = {});
      pr.barrels = (pr.barrels || []).map(x => x * SX);
      pr.springs = (pr.springs || []).map(x => x * SX);
      pr.portals = (pr.portals || []).map(([ax, ay, bx, by]) => [ax * SX, ay + DY, bx * SX, by + DY]);
      m.decor = (m.decor || []).map(d => Object.assign({}, d, { x: d.x * SX }));
      m.spawns = m.spawns.map(x => x * SX);
      const ex = m.extra || {};
      m.platforms.push(...(ex.platforms || []));
      pr.barrels.push(...(ex.barrels || []));
      pr.springs.push(...(ex.springs || []));
    }
  })();

  // ------------------------------------------------------------------ input
  // Bindings use KeyboardEvent.code so they are independent of Shift/Caps/layout.
  MB.BINDINGS = {
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    jump: ['ArrowUp'],
    down: ['ArrowDown'],
    aimUp: ['KeyA', 'KeyW'],
    aimDown: ['KeyD', 'KeyS'],
    fire: ['Space'],
    nextWeapon: ['KeyQ'],
    weapon1: ['Digit1', 'Numpad1'],
    weapon2: ['Digit2', 'Numpad2'],
    weapon3: ['Digit3', 'Numpad3'],
    weapon4: ['Digit4', 'Numpad4'],
    weapon5: ['Digit5', 'Numpad5'],
    weapon6: ['Digit6', 'Numpad6'],
    weapon7: ['Digit7', 'Numpad7'],
    arsenal: ['Tab', 'KeyE'],
    special: ['KeyF'],
    pause: ['Escape', 'KeyP'],
    help: ['KeyH'],
    confirm: ['Enter', 'NumpadEnter'],
    nextRound: ['KeyN'],
    restart: ['Backspace'],
    mute: ['KeyM']
  };

  MB.DEFAULT_SETTINGS = {
    master: 0.8, sfx: 0.9, music: 0.35,
    screenShake: true, cameraMotion: true, guide: 'full', touch: 'auto', reducedFx: false,
    bestOf: 3, cpuLevel: 'normal'
  };
})(window.MB);
