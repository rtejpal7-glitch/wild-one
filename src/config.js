// Static configuration: world constants, characters, weapons, loadouts, maps and key bindings.
// Gameplay code reads these tables; nothing in here holds runtime state.
window.MB = window.MB || {};
(function (MB) {
  'use strict';

  MB.W = 1000;               // logical canvas width (world units)
  MB.H = 560;                // logical canvas height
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
      id: 'milo', name: 'MILO', fullName: 'Milo the Monkey', species: 'monkey',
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
      id: 'bao', name: 'BAO', fullName: 'Bao the Panda', species: 'panda',
      blurb: 'Calm, cuddly and surprisingly accurate. Snack-powered.',
      art: 'assets/characters/panda/', layers: ['torso', 'head', 'legBack', 'legFront'],
      origW: 808, origH: 835, height: 80,
      anchor: [492, 830], neck: [480, 535], chest: [524, 630],
      shoulderBack: [350, 596], shoulderFront: [612, 570],
      hipBack: [356, 716], hipFront: [612, 712],
      arm: { fur: '#2c2529', furLight: '#4d4349', outline: '#0f0b0d', paw: '#2c2529', pawShade: '#1a1517', pawLine: '#6e6166', thick: 6.2 },
      portraitBg: '#f4f5fa'
    },
    // Vector-drawn roster (tools/build_new_characters.py): 800x840 source canvas, facing right.
    tuck: {
      id: 'tuck', name: 'TUCK', fullName: 'Tuck the Tortoise', species: 'tortoise',
      blurb: 'Slow to run, impossible to rattle. Carries his own bunker.',
      art: 'assets/characters/tuck/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 800, origH: 840, height: 80,
      anchor: [415, 828], neck: [430, 545], chest: [472, 632],
      shoulderBack: [372, 600], shoulderFront: [560, 595],
      hipBack: [320, 712], hipFront: [510, 718], tailPivot: [205, 705],
      arm: { fur: '#6db541', furLight: '#a6e06a', outline: '#2f6a1e', paw: '#9fdc6a', pawShade: '#5aa335', pawLine: '#2f6a1e', thick: 6.4 },
      portraitBg: '#d8f3b0'
    },
    rocco: {
      id: 'rocco', name: 'ROCCO', fullName: 'Rocco the Rhino', species: 'rhino',
      blurb: 'Big horn, bigger heart. Charges first, asks later.',
      art: 'assets/characters/rocco/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 800, origH: 840, height: 80,
      anchor: [420, 826], neck: [430, 545], chest: [472, 636],
      shoulderBack: [372, 602], shoulderFront: [572, 600],
      hipBack: [320, 712], hipFront: [520, 716], tailPivot: [205, 690],
      arm: { fur: '#9a93b2', furLight: '#cfc8e0', outline: '#4c4562', paw: '#b4adc9', pawShade: '#8a83a3', pawLine: '#4c4562', thick: 7.0 },
      portraitBg: '#e4e0ef'
    },
    ozzie: {
      id: 'ozzie', name: 'OZZIE', fullName: 'Ozzie the Ostrich', species: 'ostrich',
      blurb: 'All legs and nerves. Lightning reflexes, feathery flair.',
      art: 'assets/characters/ozzie/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 800, origH: 840, height: 80,
      anchor: [420, 826], neck: [455, 505], chest: [482, 600],
      shoulderBack: [385, 575], shoulderFront: [560, 575],
      hipBack: [345, 700], hipFront: [495, 700], tailPivot: [222, 620],
      arm: { fur: '#36303f', furLight: '#6c6578', outline: '#120e16', paw: '#f2eef8', pawShade: '#c8c2d6', pawLine: '#8d859c', thick: 6.6 },
      portraitBg: '#fbe3d6'
    },
    kira: {
      id: 'kira', name: 'KIRA', fullName: 'Kira the Kangaroo', species: 'kangaroo',
      blurb: 'Springy, scrappy and always ready to hop into the fight.',
      art: 'assets/characters/kira/', layers: ['torso', 'head', 'legBack', 'legFront', 'tail'],
      origW: 800, origH: 840, height: 80,
      anchor: [410, 828], neck: [440, 535], chest: [470, 628],
      shoulderBack: [372, 592], shoulderFront: [560, 592],
      hipBack: [320, 742], hipFront: [470, 744], tailPivot: [265, 725],
      arm: { fur: '#c67d3e', furLight: '#f2bf83', outline: '#6b3810', paw: '#e9ac6c', pawShade: '#b06a30', pawLine: '#6b3810', thick: 6.2 },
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
    }
  ];

  // Starting ammo presets ("weapon selection" before a match). Order follows WEAPONS.
  MB.LOADOUTS = [
    { id: 'balanced', name: 'Balanced', ammo: [5, 3, 2], start: 0, desc: 'A bit of everything. The classic kit.' },
    { id: 'demolition', name: 'Demolition', ammo: [7, 2, 1], start: 0, desc: 'Rocket-heavy. Great for long shots.' },
    { id: 'grenadier', name: 'Grenadier', ammo: [3, 6, 1], start: 1, desc: 'Bounce shots around cover.' },
    { id: 'gunner', name: 'Gunner', ammo: [3, 2, 4], start: 2, desc: 'Rapid-fire bursts on flat lines.' }
  ];
  MB.AMMO_CAPS = [8, 6, 5];
  MB.AMMO_CRATE = [2, 1, 1];

  MB.PICKUP_TYPES = {
    health: { name: 'HEALTH +25', color: '#ef4444' },
    ammo: { name: 'AMMO CRATE', color: '#f59e0b' },
    shield: { name: 'SHIELD', color: '#38bdf8' }
  };

  // ------------------------------------------------------------------ maps
  // ground: indestructible floor segments (gaps fall into water/void).
  // platforms: destructible floating islands. spawns: [x] for P1/P2 (feet y found automatically).
  MB.MAPS = [
    {
      id: 'meadow', name: 'Sunny Meadow', desc: 'Rolling green hills and floating islands. The original arena.',
      theme: 'meadow', friction: 1, groundY: 492,
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 205, y: 390, w: 190 }, { x: 430, y: 330, w: 145 }, { x: 635, y: 375, w: 175 }, { x: 800, y: 310, w: 125 }],
      spawns: [85, 895]
    },
    {
      id: 'jungle', name: 'Tropical Jungle', desc: 'Dense canopy with stacked ledges and lots of cover.',
      theme: 'jungle', friction: 1, groundY: 496,
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 150, y: 400, w: 150 }, { x: 330, y: 318, w: 120 }, { x: 470, y: 405, w: 120 }, { x: 560, y: 262, w: 120 }, { x: 690, y: 345, w: 150 }, { x: 60, y: 300, w: 95 }, { x: 860, y: 268, w: 100 }],
      spawns: [70, 915]
    },
    {
      id: 'islands', name: 'Sunset Islands', desc: 'Three beaches over the sea. Fall in and you pay for it.',
      theme: 'islands', friction: 1, groundY: 486,
      ground: [{ x: 0, w: 290 }, { x: 385, w: 230 }, { x: 710, w: 290 }],
      platforms: [{ x: 250, y: 372, w: 170 }, { x: 440, y: 300, w: 125 }, { x: 590, y: 372, w: 160 }, { x: 70, y: 330, w: 110 }, { x: 830, y: 318, w: 110 }],
      spawns: [90, 905]
    },
    {
      id: 'winter', name: 'Winter Arena', desc: 'Icy ledges are slippery. Watch your footing.',
      theme: 'winter', friction: 0.22, groundY: 494,
      ground: [{ x: 0, w: 1000 }],
      platforms: [{ x: 170, y: 385, w: 165 }, { x: 410, y: 312, w: 180 }, { x: 665, y: 385, w: 165 }, { x: 40, y: 290, w: 100 }, { x: 860, y: 290, w: 100 }],
      spawns: [90, 900]
    }
  ];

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
    arsenal: ['Tab', 'KeyE'],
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
