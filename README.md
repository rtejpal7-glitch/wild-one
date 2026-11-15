# Milo & Bao — Wobbly Battle Arena

A browser-based, turn-based cartoon artillery brawler inspired by *Wild Ones*. Plain HTML/CSS/JS, no build step.

## Run
Open `index.html` through any static server (e.g. VS Code Live Server, or `python3 -m http.server` in this folder).
It also works straight from `file://`. The UI font (Lilita One) loads from Google Fonts; offline it falls back to Arial Black.

## Controls
| Action | Keys |
|---|---|
| Run | ← / → |
| Jump (hold for higher) | ↑ |
| Crouch (on the ground) / drop through a floating island / fast-fall | ↓ |
| Aim up / down | A or W / D or S |
| Fire | Space |
| Arm / disarm special attack (when the Special meter is full) | F (★ button on touch) |
| Next weapon / pick directly | Q / 1–7 (or click a deck card) |
| Full arsenal | Tab or E |
| Pause | Esc or P |
| Next round | N or Enter |
| Restart match | Backspace (pause menu or match-over screen only) |
| Help / mute | H or Ctrl+I / M |

Touch controls appear automatically on touch devices (Settings → Touch controls).

## Project structure
```
index.html            page shell + script order
styles/game.css       UI design system (all sizes scale with the canvas via --u)
src/config.js         characters, rig points, weapons, loadouts, maps, key bindings, default settings
src/settings.js       persisted settings (localStorage)
src/assets.js         one-time image loading/cache
src/audio.js          procedural Web Audio SFX + light music loop (no audio files)
src/input.js          keyboard/touch input with exclusive contexts (game / arsenal / menu)
src/physics.js        fixed-step character + projectile physics, shared shot simulation
src/effects.js        particles, muzzle flashes, debris, damage numbers, shake, hit-stop
src/world.js          5 map themes, rolling destructible ground (heightmap), platforms, barrels, bounce pads, portals, landmarks
src/character-rig.js  layered character rig, weapon-grip solver, all animation states
src/combat.js         firing rules, projectiles, explosions, damage, trajectory guide
src/hazards.js        lasting effects: napalm fire patches, bee swarms, burning/frozen status
src/game.js           match state machine: turns, pickups, falls/respawn, rounds, match end
src/ai.js             CPU opponent (uses the same simulation as the guide)
src/hud.js            health panels, 3-card weapon deck, round/score/timer HUD, banners
src/arsenal.js        full arsenal panel (DOM)
src/screens.js        menus: title, characters, weapons, maps, versus, round/victory/defeat/draw, pause, settings, help
src/touch.js          on-screen touch buttons
src/main.js           canvas scaling (HiDPI), fixed-step loop, camera, scene composition
assets/characters/    rig layers: milo/bao cut from the original painted art; tuck/rocco/ozzie/kira cut from assets/source/new-roster-reference.png
assets/weapons/held/  held-weapon SVGs (muzzle faces right, grip points in config.js)
assets/source/        original full-body sprites + legacy held art (not loaded at runtime)
tools/build_layers.py regenerates Milo/Bao layers from assets/source
tools/build_ref_characters.py  regenerates Tuck (tortoise), Rocco (rhino), Ozzie (ostrich), Kira (kangaroo) from the reference sheet
tools/test.js         automated Playwright gameplay tests (97 checks)
tools/soak.js         CPU-vs-CPU soak test: full matches on every map/fighter with per-step invariant checks
test/rig.html         rig preview sheet (all characters × weapons × aim angles × facings)
```

## Known bugs — resolution
1. **Hands pasted on the weapon.** The sprites had paws painted in, and extra paws were drawn on top. The paws are now painted out of the art, and the character is split into layers: tail → legs → far arm → torso → head → weapon → far-hand fingers → near arm and fist. Each weapon defines rear and front grip points. Every frame the rig solves those grips from the aim angle and draws arms from the shoulders to them. The near fist wraps the trigger grip in front of the weapon; the far palm sits behind the foregrip with its fingers on a foreground layer.
2. **Weapon / animation integration.** Weapon, arms and hands share one transform, so they move together through run, jump, fall, land, aim, fire and hurt. Both characters now face right in source art, so mirroring is one `scale(facing)` with no species-specific flips (this fixes Bao's facing issue). The old held art pointed backwards; it has been redrawn facing forward.
3. **Arrow keys.** Input uses `KeyboardEvent.code`, ignores key repeat, prevents scrolling and focus stealing, and clears held keys on blur or context change. Movement now has acceleration and deceleration, coyote time, a jump buffer, variable jump height and drop-through.
4. **Weapon cards.** The original code created images and attached event listeners inside `draw()` every frame, and `renderArsenal` was not global, so selecting a weapon threw an error. Now there is one `deckLayout()` used for both drawing and click hit-testing, one `selectWeapon()` for keys, mouse and the arsenal, and a distinct most-recent-first list.
5. **Shortcut conflicts.** Exactly one input context is active. Menus and the arsenal never leak movement into gameplay; Backspace restart only works when paused or after the match.

## Rules worth knowing
- Every turn lasts the full 15 s. Firing does not end it: you get one shot per turn and can keep moving until the timer runs out. If a shot is still flying when time is up, the next turn starts once it lands and everything settles. (Falling into the sea still ends your turn.)
- Self-damage is halved. KO'ing both fighters in one resolution is a draw, and the result waits for projectiles still in flight.
- If both players are out of ammo, the round is a draw (no point). An ammo crate on the field gives them a chance to restock, but after two dry turns each it's a draw anyway.
- Falling into the sea costs 20 HP, ends your turn and respawns you with brief invulnerability.
- The starting player alternates each round. HP, ammo, terrain and pickups reset per round; score and setup persist.

## Tuning changes
- Rocket speed 9.4 / gravity 0.2 (was 8.2 / 0.22). Grenade speed 7.6, with bounce and a 2.4 s fuse.
- "Heavy Shell" is now a real heavy rapid-fire weapon: an 8-round burst of 6 damage each, 1 ammo per burst.
- Shots no longer explode on reaching the top of the screen (an off-screen marker tracks them).

## Roster
Milo (monkey), Bao (panda), Tuck (tortoise), Rocco (rhino), Ozzie (ostrich), Kira (kangaroo).
Tuck, Rocco, Ozzie and Kira are cut straight from the reference sheet in `assets/source/new-roster-reference.png` (goggles, bandanas, bold outlines).
- Kira's raised fists were painted out so rig arms can grip the weapons, the same way as Milo and Bao.
- Ozzie holds weapons with wing-arms.
- Tuck and Rocco walk on four legs, so their weapons sit on a swivelling harness mount (`mount` point in `src/config.js`) instead of being held.

## Weapons
| # | Weapon | Kind | Behaviour |
|---|---|---|---|
| 1 | Rocket Launcher | direct | Explodes on contact, carves platforms |
| 2 | Grenade | bouncing | Bounces, explodes after 2.4 s or on a direct hit |
| 3 | Heavy Rapid-Fire | burst | 8-round flat burst, 1 ammo per burst |
| 4 | Napalm Flask | lasting | Leaves a fire patch for 3 turns; anyone touching it catches fire (6 dmg at the start of each of their next 2 turns) |
| 5 | Beehive | lasting / homing | Swarm chases the **nearest** fighter, thrower included, stinging for 9 s (carries over into the next turn) |
| 6 | Crazy Ball | unpredictable | Random ricochet on every bounce, explodes after 4.2 s; the guide only shows the first hop |
| 7 | Frost Bomb | status | Icy blast; frozen fighters run at 45 % speed and jump lower on their next turn (also puts out fire) |

Every blast, fire patch and swarm can hurt both fighters. Kits: Balanced, Demolition, Grenadier, Gunner and **Chaos** (specials-heavy). Ammo crates give basic ammo plus one random special.

## Special attacks
Each fighter has a **Special meter** under their health bar. It fills from:
- damage dealt with regular weapons (×1.1),
- +6 for every regular shot fired,
- damage taken (×0.5, so the fighter who is behind catches up).

At 100 % the bar glows and **F** arms the fighter's special (gold card in the deck). **Space** fires it. It costs no ammo, empties the meter, and the meter resets every round. The CPU uses its special too.

| Fighter | Special | What it does | Typical damage |
|---|---|---|---|
| Milo | Banana Barrage | Giant banana that splits into 5 bananalets at the top of its arc | ~88 |
| Bao | Bamboo Lance | Fast, flat lance that pierces through floating islands | 58 |
| Tuck | Shell Shock | Mortar shell with a huge 115 px blast | 55 |
| Rocco | Thunder Stomp | Shockwave that rolls along the ground and launches targets | 52 |
| Ozzie | Feather Storm | Fan of 10 razor feathers in rapid bursts | ~70 |
| Kira | Mega Boomerang | Curving boomerang that hits on the way out and again on the way back | ~80 |

The strongest regular weapon is the grenade (46 max).

## Camera and arena size
The arenas are 1600×896 world units (60% larger than the screen). The camera frames both fighters, plus any shot in flight and any meteor warning:
- When the fighters are far apart, it zooms out up to the whole arena.
- When they close in, it zooms in up to 1.35×.
- It always keeps the action below the HUD.

Turning off **Settings → Camera motion** locks the view to the whole arena. Arena layouts in `src/config.js` are authored on the original 1000-wide grid and converted automatically (`upgradeMaps`); each map's `extra` block adds content in the larger sky area using world coordinates.

## Arenas
| Arena | Features |
|---|---|
| Sunny Meadow | Rolling hills, windmill and barn, balloon platform drifting side to side, bounce mushroom, TNT barrels, light wind |
| Tropical Jungle | Temple ruins and waterfall, vine elevator going up and down, launch mushrooms, barrel, almost no wind |
| Sunset Islands | Beaches over the sea, two drifting rafts across the gaps, portal pair, barrels, strong breeze |
| Winter Arena | Slippery icy hills, ice castle, wide balloon deck, spring, three barrels, gusty wind |
| Lava Crater | Lava lake, chained shuttle rock, portals over the lava, spring, barrels, **meteor showers** every other turn |

- **One-way platforms:** floating islands, moving platforms and barrels never block you; jump up through them and land on top. Only the ground blocks movement. Shots still hit everything.
- **Crouch:** hold ↓ on the ground. The hitbox shrinks by a third, so flat shots (minigun) can fly over you; you move slower while crouched.
- **Wind** changes every turn (strength depends on the arena) and bends every projectile; the arrows under the timer show it, and the aiming guide includes it.
- **Moving platforms** carry whoever stands on them; their motion is predictable, so the guide shows shots hitting them correctly.
- **Destructible ground:** explosions blast craters into the hills (down to bedrock).
- **Explosive barrels** chain-react when caught in a blast. **Bounce pads** launch fighters high. **Portals** teleport fighters *and* projectiles.
- **Meteor showers** (Lava Crater): warning circles appear, then lava rocks fall and hurt anyone nearby.
