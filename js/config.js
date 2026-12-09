/* config.js - constants, text and tiny helpers. Every module hangs off the global FE object.
 *
 * Every file in js/ must wrap its code in FE.module(function (FE) { ... }). The wrapper records each file's
 * source text, and that text is hashed into the build id (FE.BUILD, state.js). A save only loads into the
 * build that wrote it, so any edit inside a wrapper clears old saves without bumping a version by hand.
 * Code outside the wrapper is not part of the hash.
 */
window.FE = { code: [] };
FE.module = function (fn) { FE.code.push(String(fn)); fn(FE); };
FE.module(function (FE) {
  FE.$ = id => document.getElementById(id);

  // key: pressing the current element's letter gathers; pressing another element's letter switches to its tab
  FE.ELEMENTS = [
    { id: 'air',   key: 'a' },
    { id: 'water', key: 'w' },
    { id: 'earth', key: 'e' },
    { id: 'fire',  key: 'f' }
  ];
  FE.SAVE_KEY = 'four-elements-save-v1';
  FE.SIZE_KEY = 'four-elements-size-v1';

  // Developer mode: open game.html?dev to show the map arrows under Venture Forth from the start. The TESTING ONLY button in
  // the settings menu does the same (and more: see FE.testingUnlock in game.js). It lasts until the tab is closed, so a reload
  // or the title page does not switch it off.
  FE.DEV = false;
  try {
    if (/[?&]dev\b/.test(location.search)) sessionStorage.setItem('fe-dev', '1');
    FE.DEV = sessionStorage.getItem('fe-dev') === '1';
  } catch (e) {}

  // ---- layer 1 (forest.js) ----
  FE.STAR_MULT = 1.8;                 // production multiplier per vessel tier
  FE.GATHER_RATE = 1;                 // per second, each base unit of the first producing build
  FE.ENGINE_RATE = 30;                // per second, each base unit of the second producing build
  FE.HOLD_MS = 100;                   // holding the mouse on the vessel, or the space bar, clicks every 100 ms (10 per second)

  // each element's colours: the glow is the one most things use (buildings, combat, the mini-map)
  FE.PAL = {
    air:   { core: '#ffffff', mid: '#bfe3f2', edge: '#6db4d0', glow: '#8fd3ee', acc: '#ffffff', dk: '#4a9bb8' },
    water: { core: '#d9f1ff', mid: '#4a97e8', edge: '#1c5aae', glow: '#3fa0ff', acc: '#a8ecff', dk: '#1a4f99' },
    earth: { core: '#ffe9b0', mid: '#b9884f', edge: '#5a3b20', glow: '#e0a74f', acc: '#ffd36b', dk: '#3a2614' },
    fire:  { core: '#fff6c0', mid: '#f2683a', edge: '#b32a0e', glow: '#ff8a3d', acc: '#ffd36b', dk: '#8e1f08' }
  };

  // ---- layer 2: tier 1 units (Army tab), tier 2 golems, tier 3 primordials, and echo skills (Echoes tab) ----
  // per: units one crystal of that element makes. hp / atk: health and damage. Every unit attacks UNIT_APS times a second.
  // dust: echoes a unit grants when it dies (or is abandoned with a retreat). blurb: the short line under the unit's stats.
  // Water does not attack while an ally nearby is hurt: it heals that ally instead (see FE.COMBAT.heal*).
  FE.UNIT_APS = 1;
  FE.UNITS = [
    // size: how big the unit is compared to the normal size (COMBAT.unitSize), both in combat and for its dots on the army tab (1 if left out)
    // blurb: *words between stars* are the keywords that shimmer on the unit page
    { id: 'air',   name: 'Speck of Air',   size: .7, per: 3, hp: 1, atk: 1, dust: 1, blurb: 'Swarm your enemies.' },
    { id: 'water', name: 'Speck of Water', per: 1, hp: 3, atk: 2, dust: 1, blurb: 'A well-rounded unit. Can *heal* allies by throwing water at them.' },
    { id: 'earth', name: 'Speck of Earth', size: 1.5, per: 1, hp: 5, atk: 1, dust: 1, blurb: '*Tanky* and reliable. Enemies target them first, since they\u2019re the biggest.' },
    { id: 'fire',  name: 'Speck of Fire',  per: 1, hp: 1, atk: 5, dust: 1, blurb: '*Powerful* but fragile, and works best behind other units.' }
  ];

  // ---- tier 2: golems. Each one is bound to a golem core (the reward for The Golem, and the Golem Slot skill gives another).
  // Forging a golem puts it in a core; recycling it frees the core again, at any time. A golem that falls in battle is not lost:
  // it leaves `dust` echoes and comes back after `respawn` seconds (the timer stays with its core). Each type is opened by its
  // skill. every = seconds between attacks, taken from the length of its animation. Sizes are in combat map units.
  FE.GOLEM = { size: 2.6, respawn: 300,   /* (a golem's own `respawn` replaces this) */ dust: 20, speed: 1 };    // speed: a share of a tier 1 unit's speed (a golem may have its own `speed`); size: a golem's own `sz` multiplies it, as tier 1's sizes do
  // (always listed air, water, earth, fire: the order of the Army tab, the Echoes tree and the tier 1 units)
  FE.GOLEMS = [
    { id: 'air',   name: 'Air Golem',   sz: .85, respawn: 150, hp: 50, atk: 5, every: .39, reach: 1.4, shield: 200, move: 'Dome Shell',
      blurb: 'Made for supporting smaller units, and thrives on guerilla warfare. *Respawns in half the time.*' },
    { id: 'water', name: 'Water Golem', hp: 100, atk: 0,  every: 3,   heal: 40, healR: 9, move: 'Healing Ripple',
      blurb: 'Wields a *powerful area heal*, meant for supporting other golems.' },
    { id: 'earth', name: 'Earth Golem', sz: 1.4, hp: 200, atk: 50, every: 2.6, reach: 1.4, move: 'Charge and Slam',
      blurb: '*Tanky*. The best frontline for any army.' },
    { id: 'fire',  name: 'Fire Golem',  speed: .8, hp: 50,  atk: 100, every: 3,   range: 24, move: 'Fireball',
      blurb: 'A powerful piece of elemental artillery. *High damage at long range*, but comparatively fragile.' }
  ];
  // ---- tier 3: primordials. You only ever have one. Each type is opened by its skill once Awaken the Primordial is beaten.
  // Awakening is free; you can release it and awaken another type, but the respawn timer stays (state.prim).
  // every = seconds between attacks, from the animation: Crag Brawler jabs four times in 2.4 s, Ember Crown throws five fireballs
  // in 3.6 s, Twister charges for 4.2 s, Orb Salvo fires a burst of six orbs (burst, gap s apart) every 3.8 s.
  FE.PRIM = { size: 6.5, respawn: 900, dust: 1000, speed: 1 };   // (a primordial may have its own `speed`: Twister is 30% faster than a tier 1 unit)
  FE.PRIMS = [
    { id: 'air',   name: 'Twister',      speed: 1.3, hp: 4000,  atk: 1000, every: 4.2, range: 24, speedAura: 1.2, move: 'a tornado',
      blurb: 'Winds whip up as it charges, then a *tornado* of 1000 crosses the field. All units move 20% faster.' },
    { id: 'water', name: 'Orb Salvo',    speed: .7, hp: 5000,  atk: 200,  every: 3.8, burst: 6, gap: .09, range: 20, hpAura: 2, move: 'bursts of water orbs',
      blurb: 'A rippling liquid shell with trailing tendrils. It fires a *burst of six orbs* of 200, then grows them back. All units have double health.' },
    { id: 'earth', name: 'Crag Brawler', hp: 10000, atk: 200,  every: .6,  reach: 1.6, move: 'alternating jabs',
      blurb: 'Brown craggy outgrowths. It stands at the enemy and throws *one-two jabs* of 200.' },
    { id: 'fire',  name: 'Ember Crown',  speed: .7, hp: 2000,  atk: 400,  every: .72, range: 22, move: 'fireballs from its halo',
      blurb: 'A living sun with a spinning corona. It flings *fireballs* of 400 from its halo.' }
  ];
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  // "Swarm your enemies. One crystal makes *three* specks of air, instead of one." (only said of a unit that makes more than one)
  FE.unitBlurb = u => u.per > 1 ? `${u.blurb} One crystal makes *${NUM[u.per] || u.per}* specks of ${u.id}, instead of one.` : u.blurb;
  FE.NUM_WORD = n => NUM[n] || String(n);
  // Echoes (what units leave behind when they die, spent on the skill tree). The icon is a square within a square within a square.
  FE.echoIcon = '<svg class="echo-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="2.5" class="e1"/><rect x="5.6" y="5.6" width="12.8" height="12.8" class="e2"/><rect x="9.6" y="9.6" width="4.8" height="4.8" class="e3"/></svg>';
  FE.echoWord = n => n === 1 ? 'echo' : 'echoes';
  FE.gemHtml = id => `<i class="g1" data-el="${id}"></i>`;       // the smooth gem that follows every crystal count

  // ---- combat ----
  // Everything on a battlefield is measured in map units, and one unit is the same size on every map, so a bigger map
  // (width) simply feels bigger: units take longer to cross it. The screen scale is worked out from the map width.
  FE.COMBAT = {
    timeScale: .5,        // all combat runs at this fraction of real time (the speed button multiplies it)
    unitSpeed: 10,        // map units per second (at full combat speed)
    settleSpeed: 2,       // a unit already in range creeps toward its spot at about this speed (plus a bit more the farther off it is), so it only drifts around the enemy a little
    unitSize: .84,        // side of a unit's square, in map units
    sepDist: 1.0,         // units are pushed apart when closer than this
    range: 2.4,           // how close to an enemy a unit must be to hit it (a bit past the crowd, so units can hit over each other)
    approach: 1.44,       // how close a unit walks up to a wall before it stops and swings
    spawnX: 1.5,          // where units appear
    colGap: .4,           // seconds between one column of units appearing and the next
    colSpacing: 1.05,     // map units between the units of a column
    healRange: 9,         // a water speck can heal a hurt ally this close
    healAmount: 2,        // hit points a water orb restores (it never heals past full health)
    orbSpeed: 26,         // map units per second
    speeds: [1, 2, 4]     // the speed button cycles through these
  };

  // Enemy kinds. r: body radius in map units. hp. atk and every (seconds between hits). reach: how far past its own body a melee
  // enemy can hit; range: how far a ranged one can hit. aggro: how far away it notices your units while nobody is hurting it
  // (low on purpose, so one group never comes to help another); once something has hit it, it chases whatever hit it from much
  // farther. speed: map units per second (0 = it never moves). A sleeper never moves or fights. Walls are a map thing: see below.
  FE.ENEMIES = {
    sleeper: { r: 1.4, hp: 4,  sleeps: true },
    brute:   { r: 2.3, hp: 10, atk: 1, every: 1, reach: 1.2, aggro: 9,  speed: 5, weapon: 'club' },
    stick:   { r: 1.4, hp: 4,  atk: 1, every: 1, reach: .9,  aggro: 9,  speed: 7, weapon: 'stick' },
    mage:    { r: 1.5, hp: 4,  atk: 2, every: 3, range: 20,  aggro: 20, speed: 0, ranged: true },
    giant:   { r: 4.4, hp: 100, atk: 4, every: 2, reach: 2,  aggro: 12, speed: 3, weapon: 'club' },
    // placeholder bosses: the golem is twice as big as the giant (500 health, 10 damage), the primordial twice as big again (10,000 health, 100 damage)
    golem:   { r: 8.8, hp: 500, atk: 10, every: 2, reach: 4, aggro: 24, speed: 3, weapon: 'club' },
    primordial: { r: 17.6, hp: 10000, atk: 100, every: 2, reach: 8, aggro: 48, speed: 3, weapon: 'club' },
    // The cannon never moves. It only charges while it has a target (the unit with the most health that is in range, like every
    // other enemy): its mouth glows brighter for `every` seconds, then a laser hits that unit for `atk`. The mouth then dims
    // before it charges again.
    // The archer never moves. Every `every` seconds it looses an arrow (a small white line) at the unit it has picked (most health
    // first), aimed at where that unit is right then, with a little spread. The arrow flies dead straight at arrowSpeed, over
    // walls, and hits the first unit it touches, so it can miss (or hit someone else).
    archer:  { r: 1.2, hp: 1, atk: 1, every: 2, range: 30, aggro: 30, speed: 0, ranged: true, archer: true, arrowSpeed: 30, spread: .05 },
    cannon:  { r: 2.2, hp: 10, atk: 10, every: 5, range: 34, aggro: 34, speed: 0, ranged: true, cannon: true, turn: 2.2 },   // turn: radians per second it can swing round to a new target
    // The knight: a sword and a shield. Its armour takes `armor` from every hit (at least half a point always gets through), so
    // a swarm of weak hits does little and a few strong ones do a lot. The longbow is an archer that looses `volley` arrows.
    knight:  { r: 1.9, hp: 30, atk: 3, every: 1.1, reach: 1.1, aggro: 14, speed: 5, weapon: 'sword', shield: true, armor: 1 },
    longbow: { r: 1.3, hp: 3, atk: 2, every: 1.6, range: 38, aggro: 38, speed: 0, ranged: true, archer: true, arrowSpeed: 38, spread: .04, volley: 2, elite: true },
    // The Golem (the map of that name): a grey block that never moves. Every `gap` seconds it winds up one of four attacks (the wind-up
    // is `cast`), picked at random but never the one it just used. gun: it first jumps to a random corner (`jump` s), then a machine gun, n arrows (dmg each, one every `every` s, spread
    // in radians) at the units with the most health within `range` of it (anyone, if nobody is). pulse: pushes every unit back (`push`
    // speed, half of that at the far end), no damage, and the golem acts again after `after` seconds. meteors: for `dur` seconds a meteor (radius r, shown `warn` s ahead) every `every` s, while it goes on using other moves;
    // a second shower cannot start while one is running. laser: a thin beam (width) through a unit, aimed `warn` s ahead.
    theGolem: { r: 4.8, hp: 4000, speed: 0, golemBoss: true, gap: 1.6, first: 2.5,
      gun:     { cast: .6,  n: 40, every: .1, dmg: 1, range: 34, speed: 40, spread: .05, jump: .9 },
      pulse:   { cast: .25, push: 34, after: .1 },
      meteors: { cast: .9,  dmg: 2,  r: 2.8, warn: 1.2, dur: 8, every: .35 },
      laser:   { cast: .6,  dmg: 10, width: 1.1, warn: 1.2, len: 120 } },
    // Corrupted golems (The Golem) and the corrupted primordial (Awaken the Primordial): the player's own big units, turned. Each
    // map entry gives `el`; forms[el] says how that one fights (combat.js corruptAct). The primordial changes form every `shift` s.
    cgolem: { r: 2.4, hp: 150, speed: 3.5, aggro: 22, corrupt: 'golem', forms: {
      earth: { kind: 'slam', reach: 1.4, radius: 2.5, dmg: 2, every: 2.6 },
      fire:  { kind: 'fireball', reach: 16, dmg: 3, splash: 1.5, every: 3 },
      air:   { kind: 'jab', reach: 1.2, dmg: 1, every: .6 },
      water: { kind: 'heal', heal: 15, radius: 12, every: 3 } } },
    cprim: { r: 6.5, hp: 2400, speed: 2.2, aggro: 60, corrupt: 'prim', shift: 8, forms: {
      earth: { kind: 'slam', reach: 1.8, radius: 3, dmg: 3, every: 1.4 },
      fire:  { kind: 'fireball', reach: 22, dmg: 5, splash: 1.8, every: 1.6 },
      air:   { kind: 'tornado', reach: 24, dmg: 6, width: 1.4, every: 3.5 },
      water: { kind: 'orbs', reach: 20, dmg: 3, n: 6, every: 3.8 } } },
    // Xeros the Sun-Eater (the boss before The Core): it never moves. corona: every `every` s, `dmg` to everything within `reach`
    // of its body. flare: a cone (half-angle arc, radians) toward the army, `range` long, after `warn` s. meteor: n falling suns
    // on random units (radius r), after `warn` s; they hit golems and the primordial too.
    sunEater: { r: 9, hp: 12000, speed: 0, boss: true, corona: { every: 3.5, reach: 5, dmg: 3 }, flare: { every: 6, range: 24, arc: .6, dmg: 4, warn: 1.1 },
                meteor: { every: 8, n: 4, r: 3.2, dmg: 10, warn: 1.3 } },
    // Scenery: things on the cliffs of a canyon map. They cannot be reached or hit, are never a target and do not count for the
    // win (combat.js sceneryAct). The storm temple strikes a random unit (any of them, golems too) with lightning every `every` seconds (atk, and half
    // of it to anything within `splash`); after every `bigEvery` strikes it holds still for `bigCharge` s and then throws one thick bolt that does `bigDmg` to the strongest unit. Xeros throws a dark spear at a random golem or primordial every spearEvery seconds
    // (spearFirst to the first thing it meets, spearBehind to everything behind it), and every blightEvery seconds marks a
    // circle (blightR) on the small units that lands blightWarn seconds later for 3 or 4 damage.
    stormTemple: { r: 3, hp: 1, scenery: true, storm: true, atk: 2, every: .375, splash: 1.5, bigEvery: 20, bigCharge: .5, bigDmg: 40 },
    rubble:      { r: 3, hp: 1, scenery: true, rubble: true },
    xeros:       { r: 4.5, hp: 1, scenery: true, ghost: true, spearEvery: 2.6, spearFirst: 20, spearBehind: 10, blightEvery: 1.4, blightR: 4.5, blightWarn: .8 }
  };

  // A map is a list of enemies. Everything is placed from the middle of the map's height. For walls, at = where the wall stands
  // as a fraction of the map width (the wall is a thin curve that bends back toward your units by bow map units at its ends).
  // Everything else: x = a fraction of the width, dx / dy = a nudge in map units (dy is measured from the middle of the height).
  // title = the heading of the victory panel. A wall may also have: thick (how many times thicker than a normal wall it is drawn), curve: 'right' (its ends bend away from your units instead of toward them), flag (a small flag by its top end), runes (a row of runic glyphs carved along it) and labelGap (map units the hit point number is moved toward your units, so a thick wall does not cover it; 0 = centred on the wall). reward = true gives the map a reward line on the victory panel; gives = what the first clear gives ('core': a golem core, 'primordials': opens the primordial skills). A map with no enemies is won as soon as the fight starts: your units just walk toward the right wall.
  // What you destroy stays destroyed until the whole map is cleared (see state.mapProg): walls keep their damage, anything
  // that died stays dead, and enemies that are still alive come back at full health.
  // Three sizes: the small maps (60 x 33.6, as Outpost), Settlement size (72 x 40.32, 20% bigger) and the big maps (86.4 x 48.384, another 20% bigger).
  const SMALL = { width: 60, height: 33.6, bow: 3.1 }, MID = { width: 72, height: 40.32, bow: 3.72 }, BIG = { width: 86.4, height: 48.384, bow: 4.464 };
  // the canyon of the Mountain Pass (a big map): it winds about 11 units wide, then opens out to the whole height at x 61-64
  const CROSSING = { width: 86.4, height: 46.25, bow: 4.46, enemies: [], spawnCap: 8, spawnGap: .25, walk: 2, reward: true };
  const PASS = [[0, 18.5, 30], [9, 14.5, 26], [19, 12.5, 24], [29, 16.5, 28], [39, 21, 32.5], [48, 18.5, 30], [55, 17.5, 29.5], [58, 13, 34.5], [61, 4, 44.5], [64, 0, 48.384], [86.4, 0, 48.384]];
  // the wall of the Settlement-style maps: a thick wall that curves away from your units, with a flag
  const bigWall = (hp, thick, extra) => Object.assign({ type: 'wall', at: .78, hp, thick, curve: 'right', flag: true, labelGap: +(.5 + thick * .4).toFixed(1) }, extra);
  FE.MAPS = [
    // intro: the text of the travel intro (combat.js): [text].
    { id: 'breach', name: 'Breach the Surface', title: 'Surface Breached', width: 50, height: 28, bow: 2.6,
      intro: ['The world is a shattered wreck, and the invaders are content to wait as it slowly dies. In their hubris, they have forgotten their ancient enemies, and allowed the Great Barrier to wither away. The elements shall gather again.'],
      enemies: [{ type: 'wall', at: 1 / 3, hp: 5 }, { type: 'wall', at: 2 / 3, hp: 10 }],
      reward: true },
    { id: 'reclaim1', name: 'The Surface 1/3', title: 'Ground Reclaimed', width: 60, height: 33.6, bow: 3.1,
      intro: ['Small sentry posts dot the land. The invaders sleep behind their defenses, manning the walls out of habit instead of purpose. A single crystal won\u2019t be enough to win, but their defenses will be weakened for next time the elements venture forth.'],
      enemies: [
        { type: 'wall', at: .2, hp: 10 },
        { type: 'sleeper', x: .42, dy: -5 }, { type: 'sleeper', x: .42, dy: 5 },      // a colon  :
        { type: 'brute', x: .7, dy: 0 }
      ], placeholder: true, reward: true },
    { id: 'reclaim2', name: 'The Surface 2/3', title: 'Ground Reclaimed', width: 60, height: 33.6, bow: 3.1,
      intro: ['Closer to the Outpost, their defenses grow stronger, but remain weak. Small groups could wear away their defenses, but a larger force could simply crush them all.'],
      enemies: [
        { type: 'wall', at: .16, hp: 40 },
        { type: 'mage', x: .25, dy: 0 },
        // a clump of five stick fighters
        { type: 'stick', x: .6, dx: 0, dy: 0 }, { type: 'stick', x: .6, dx: -3, dy: -2 }, { type: 'stick', x: .6, dx: -3, dy: 2 },
        { type: 'stick', x: .6, dx: 3, dy: -2 }, { type: 'stick', x: .6, dx: 3, dy: 2 }
      ], placeholder: true, reward: true },
    { id: 'reclaim3', name: 'The Surface 3/3', title: 'Ground Reclaimed', width: 60, height: 33.6, bow: 3.1,
      intro: ['An invader Giant, slow but hardy, strong enough to break apart any unit except Earth with a single strike from its club. Air and Fire units could overwhelm it quickly, while Earth and Water together could outlast its hits.'],
      enemies: [{ type: 'giant', x: .5, dy: 0 }], placeholder: true, reward: true },
    // The first three quarters are empty. There stands a wall about two and a half times as thick as the others (thick) with 250
    // health, and behind it two cannons, one above the other.
    { id: 'outpost', name: 'Outpost', title: 'Outpost Taken', width: 60, height: 33.6, bow: 3.1,
      intro: ['The invaders possess alien technology, fielding slow but powerful cannons to protect the Outpost. Once the Outpost is destroyed, Structures can be stabilized to Tier 4.'],
      enemies: [
        { type: 'wall', at: .75, hp: 250, thick: 2.5, curve: 'right', flag: true, labelGap: 1.4 },
        { type: 'cannon', x: .92, dy: -7 }, { type: 'cannon', x: .92, dy: 7 }
      ], placeholder: true, reward: true },

    // ---- placeholder maps: the first four are Outpost-sized and empty (the army just walks to the right wall) ----
    // ---- the four crossings (crossings.js): no enemies. The army follows a winding path from the edge and gathers at its end;
    // the first crossing gives 20 crystals' worth of the map's element. cross: the crossing's picture and path. walk: how much
    // faster than in battle the army moves. spawnCap / spawnGap: the column that walks the path is narrow.
    Object.assign({ id: 'deadwinds', name: 'Dead Winds', title: 'Dead Winds Crossed', cross: 'deadwinds',
      intro: ['Nothing grows on the plateau. The wind that scoured it has nowhere left to go, and it waits in the still eye at the top of the slope. Climb to it, and it will remember what it was.'] }, CROSSING),
    Object.assign({ id: 'desolateseas', name: 'Desolate Seas', title: 'Desolate Seas Crossed', cross: 'desolateseas',
      intro: ['The seas are gone. Salt, wrecks and the bones of things too large to name lie where the water was. Far to the west, one tide pool still holds on.'] }, CROSSING),
    Object.assign({ id: 'shatteredmountains', name: 'Shattered Mountains', title: 'Shattered Mountains Crossed', cross: 'shatteredmountains',
      intro: ['The mountains broke when the world did. Their pieces still drift over the chasm, waiting for something heavy enough to hold them together.'] }, CROSSING),
    Object.assign({ id: 'extinctcaldera', name: 'Extinct Caldera', title: 'Extinct Caldera Crossed', cross: 'extinctcaldera',
      intro: ['The caldera went cold long ago. Ash still falls, and at the very bottom one ember has refused to go out.'] }, CROSSING),
    // The Golem: one huge grey block (twice the size of the corrupted golems it replaces) with 4000 health. It never moves, and
    // cycles through four attacks at random, never the same twice in a row (combat.js golemAct). Your army cannot survive it:
    // when it falls it explodes and takes every unit with it. The first clear gives a golem core.
    Object.assign({ id: 'golem', name: 'The Golem', title: 'The Golem Destroyed', gives: 'core',
      intro: ['The invaders have raised a single colossal Golem: a block of grey stone that does not tire and does not yield. Your units will not survive this battle, but the golem core inside it will prove crucial to winning the war.'],
      enemies: [{ type: 'theGolem', x: .5, dy: 0 }],
      reward: true }, MID),

    // 20% bigger than Outpost. Same layout as Outpost, but the wall is a bit further forward, thicker again and has 1000 health.
    // Behind it: five archers in a column and two cannons further back.
    { id: 'settlement', name: 'Settlement', title: 'Settlement Taken', width: 72, height: 40.32, bow: 3.72,
      enemies: [
        { type: 'wall', at: .78, hp: 1000, thick: 3.5, curve: 'right', flag: true, labelGap: 1.9 },
        { type: 'archer', x: .865, dy: -13 }, { type: 'archer', x: .865, dy: -6.5 }, { type: 'archer', x: .865, dy: 0 },
        { type: 'archer', x: .865, dy: 6.5 }, { type: 'archer', x: .865, dy: 13 },
        { type: 'cannon', x: .955, dy: -7 }, { type: 'cannon', x: .955, dy: 7 }
      ], placeholder: true, reward: true },
    // Squads (combat.js alertSquad): an enemy with `squad` is in that squad; when one of a squad engages, all of it does (and it never gives up the chase).
    // map.squad = the squad of every enemy that has none; map.squads.x.after = 'y': squad x engages as soon as squad y does. map.squadAll: the whole army is one squad.
    // The Shoreline: a narrow way that widens toward the shore, then a stronghold: a row of knights before a fortified wall,
    // archers and cannons behind it, and the sea at the right edge.
    Object.assign({ id: 'shoreline', name: 'The Shoreline', title: 'Shoreline Taken', sea: true, spawnGap: .25,
      canyon: [[0, 20, 28.4], [20, 17, 31.4], [38, 8, 40.4], [50, 0, 48.384], [86.4, 0, 48.384]],
      enemies: [
        { type: 'wall', at: .78, hp: 1500, thick: 3.5, curve: 'right', flag: true, towers: 3, labelGap: 1.9 },
        // the first line: five knights well out in front. A squad: when one of them engages, they all do, and then the squad behind them
        { type: 'knight', x: 0.5, dy: -12, squad: 'front' }, { type: 'knight', x: 0.5, dy: -6, squad: 'front' }, { type: 'knight', x: 0.5, dy: 0, squad: 'front' }, { type: 'knight', x: 0.5, dy: 6, squad: 'front' }, { type: 'knight', x: 0.5, dy: 12, squad: 'front' },
        { type: 'knight', x: 0.68, dy: -18 }, { type: 'knight', x: 0.68, dy: -12 }, { type: 'knight', x: 0.68, dy: -6 }, { type: 'knight', x: 0.68, dy: 0 }, { type: 'knight', x: 0.68, dy: 6 }, { type: 'knight', x: 0.68, dy: 12 }, { type: 'knight', x: 0.68, dy: 18 },
        { type: 'archer', x: 0.85, dy: -16 }, { type: 'archer', x: 0.85, dy: -8 }, { type: 'archer', x: 0.85, dy: 0 }, { type: 'archer', x: 0.85, dy: 8 }, { type: 'archer', x: 0.85, dy: 16 },
        { type: 'cannon', x: .92, dy: -9 }, { type: 'cannon', x: .92, dy: 9 }
      ], squad: 'back', squads: { back: { after: 'front' } }, reward: true }, BIG),
    // The Army: no stronghold, just an army drawn up across the whole right side: stick fighters, brutes, knights, archers, mages.
    Object.assign({ id: 'army', name: 'The Army', title: 'Army Routed',
      enemies: [
        { type: 'stick', x: 0.6, dy: -20 }, { type: 'stick', x: 0.6, dy: -15 }, { type: 'stick', x: 0.6, dy: -10 }, { type: 'stick', x: 0.6, dy: -5 }, { type: 'stick', x: 0.6, dy: 0 }, { type: 'stick', x: 0.6, dy: 5 }, { type: 'stick', x: 0.6, dy: 10 }, { type: 'stick', x: 0.6, dy: 15 }, { type: 'stick', x: 0.6, dy: 20 },
        { type: 'brute', x: 0.66, dy: -18 }, { type: 'brute', x: 0.66, dy: -12 }, { type: 'brute', x: 0.66, dy: -6 }, { type: 'brute', x: 0.66, dy: 0 }, { type: 'brute', x: 0.66, dy: 6 }, { type: 'brute', x: 0.66, dy: 12 }, { type: 'brute', x: 0.66, dy: 18 },
        { type: 'knight', x: 0.72, dy: -19.5 }, { type: 'knight', x: 0.72, dy: -13 }, { type: 'knight', x: 0.72, dy: -6.5 }, { type: 'knight', x: 0.72, dy: 0 }, { type: 'knight', x: 0.72, dy: 6.5 }, { type: 'knight', x: 0.72, dy: 13 }, { type: 'knight', x: 0.72, dy: 19.5 },
        { type: 'archer', x: 0.8, dy: -20 }, { type: 'archer', x: 0.8, dy: -15 }, { type: 'archer', x: 0.8, dy: -10 }, { type: 'archer', x: 0.8, dy: -5 }, { type: 'archer', x: 0.8, dy: 0 }, { type: 'archer', x: 0.8, dy: 5 }, { type: 'archer', x: 0.8, dy: 10 }, { type: 'archer', x: 0.8, dy: 15 }, { type: 'archer', x: 0.8, dy: 20 },
        { type: 'mage', x: 0.88, dy: -16 }, { type: 'mage', x: 0.88, dy: -8 }, { type: 'mage', x: 0.88, dy: 0 }, { type: 'mage', x: 0.88, dy: 8 }, { type: 'mage', x: 0.88, dy: 16 }
      ], squadAll: true, reward: true }, BIG),
    // The City: Settlement's layout with a fortified wall (5,000 health, towers and battlements), ten longbows in two columns
    // (two arrows at a time, further and faster than archers) and four cannons
    Object.assign({ id: 'city', name: 'The City', title: 'City Taken',
      enemies: [
        bigWall(5000, 4.5, { towers: 3 }),
        { type: 'longbow', x: 0.85, dy: -13 }, { type: 'longbow', x: 0.85, dy: -6.5 }, { type: 'longbow', x: 0.85, dy: 0 }, { type: 'longbow', x: 0.85, dy: 6.5 }, { type: 'longbow', x: 0.85, dy: 13 },
        { type: 'longbow', x: 0.9, dy: -13 }, { type: 'longbow', x: 0.9, dy: -6.5 }, { type: 'longbow', x: 0.9, dy: 0 }, { type: 'longbow', x: 0.9, dy: 6.5 }, { type: 'longbow', x: 0.9, dy: 13 },
        { type: 'cannon', x: .955, dy: -15 }, { type: 'cannon', x: .955, dy: -5 }, { type: 'cannon', x: .955, dy: 5 }, { type: 'cannon', x: .955, dy: 15 }
      ], reward: true }, MID),

    // ---- the big maps: another 20% bigger than Settlement ----
    // ---- the canyon: The Mountain Pass, The Temple, Wrath of the Dread Gods ----
    // canyon: [x, top, bottom] points of the only passable ground (combat.js band). spawnCap / spawnGap: in the pass the waves
    // are at most ten units wide but come much faster. The storm temple on the upper cliff cannot be reached.
    Object.assign({ id: 'mountainpass', name: 'The Mountain Pass', title: 'Mountain Pass Taken',
      intro: ['The only road to the Temple is a crack in the mountains, barely ten abreast. A storm shrine watches it from the cliffs, and the invaders hold its mouth. Go through in thin lines, and do not stop.'],
      canyon: PASS, spawnCap: 10, spawnGap: .2,
      enemies: [
        { type: 'wall', at: .665, hp: 400, thick: 2, curve: 'right', flag: true, labelGap: 1.2 },
        { type: 'archer', x: .73, dy: -9 }, { type: 'archer', x: .73, dy: -3 }, { type: 'archer', x: .73, dy: 3 }, { type: 'archer', x: .73, dy: 9 },
        { type: 'mage', x: .8, dy: -6 }, { type: 'mage', x: .8, dy: 6 },
        { type: 'cannon', x: .9, dy: 0 },
        { type: 'stormTemple', x: .36, dy: -15.2 }
      ], reward: true }, BIG),
    // A huge runic wall on the plateau past the pass. While units stand in front of it, it pulses every 4 s for 1, 4, 9, 16...
    Object.assign({ id: 'temple', name: 'The Temple', title: 'Temple Taken',
      intro: ['The Temple is a wall of runes older than the invaders. It does not fight back. It pulses, and every pulse is stronger than the last. Strike hard, and do not linger.'],
      enemies: [{ type: 'wall', at: .74, hp: 2000, thick: 5.5, curve: 'right', runes: true, labelGap: 2.6, pulse: { every: 4, depth: 9 } }], reward: true }, BIG),
    // The same canyon, walked the other way: in from the open side, up the pass to a seal that only opens when 100 units (a golem
    // or the primordial counts as 10) have reached it. The temple is rubble, and the ghost of Xeros attacks from above.
    Object.assign({ id: 'wrath', name: 'Wrath of the Dread Gods', title: 'Dread Gods Defied',
      intro: ['The Temple falls, and something answers. The ghost of Xeros the Sun-Starved rises over the canyon, and the way back is sealed. A hundred of you must reach the seal to open it. Stone endures what falls from above. The rest must be shielded.'],
      canyon: PASS.map(([x, a, b]) => [BIG.width - x, a, b]).reverse(),
      enemies: [
        { type: 'wall', at: .95, hp: 1, seal: 100, thick: 2.5, runes: true, labelGap: 0 },
        { type: 'rubble', x: .64, dy: -15.2 },
        { type: 'xeros', x: .55, dy: -16.5 }
      ], reward: true }, BIG),
    // Awaken the Primordial: one corrupted primordial that changes form every 8 s (Crag Brawler, Ember Crown, Twister, Orb Salvo).
    Object.assign({ id: 'primordial', name: 'Awaken the Primordial', title: 'Primordial Freed', gives: 'primordials',
      intro: ['Under the ruined temple sleeps a primordial, and the invaders have reached it first. It wakes in pain, its shape breaking from earth to flame to storm to tide. Free it.'],
      enemies: [{ type: 'cprim', el: 'earth', x: .64, dy: 0 }], reward: true }, BIG),
    // The Last Bastion: the City, bigger. A large army in front, a fortified wall of 12,000, two columns of longbows, mages and cannons.
    Object.assign({ id: 'bastion', name: 'The Last Bastion', title: 'Last Bastion Fallen',
      enemies: [
        bigWall(12000, 6.5, { towers: 4 }),
        { type: 'stick', x: 0.5, dy: -20 }, { type: 'stick', x: 0.5, dy: -15 }, { type: 'stick', x: 0.5, dy: -10 }, { type: 'stick', x: 0.5, dy: -5 }, { type: 'stick', x: 0.5, dy: 0 }, { type: 'stick', x: 0.5, dy: 5 }, { type: 'stick', x: 0.5, dy: 10 }, { type: 'stick', x: 0.5, dy: 15 }, { type: 'stick', x: 0.5, dy: 20 },
        { type: 'brute', x: 0.56, dy: -17 }, { type: 'brute', x: 0.56, dy: -8.5 }, { type: 'brute', x: 0.56, dy: 0 }, { type: 'brute', x: 0.56, dy: 8.5 }, { type: 'brute', x: 0.56, dy: 17 },
        { type: 'knight', x: 0.62, dy: -20 }, { type: 'knight', x: 0.62, dy: -15 }, { type: 'knight', x: 0.62, dy: -10 }, { type: 'knight', x: 0.62, dy: -5 }, { type: 'knight', x: 0.62, dy: 0 }, { type: 'knight', x: 0.62, dy: 5 }, { type: 'knight', x: 0.62, dy: 10 }, { type: 'knight', x: 0.62, dy: 15 }, { type: 'knight', x: 0.62, dy: 20 },
        { type: 'longbow', x: 0.86, dy: -18 }, { type: 'longbow', x: 0.86, dy: -12 }, { type: 'longbow', x: 0.86, dy: -6 }, { type: 'longbow', x: 0.86, dy: 0 }, { type: 'longbow', x: 0.86, dy: 6 }, { type: 'longbow', x: 0.86, dy: 12 }, { type: 'longbow', x: 0.86, dy: 18 },
        { type: 'longbow', x: 0.9, dy: -15 }, { type: 'longbow', x: 0.9, dy: -9 }, { type: 'longbow', x: 0.9, dy: -3 }, { type: 'longbow', x: 0.9, dy: 3 }, { type: 'longbow', x: 0.9, dy: 9 }, { type: 'longbow', x: 0.9, dy: 15 },
        { type: 'mage', x: 0.94, dy: -12 }, { type: 'mage', x: 0.94, dy: 0 }, { type: 'mage', x: 0.94, dy: 12 },
        { type: 'cannon', x: .965, dy: -19 }, { type: 'cannon', x: .965, dy: -6.5 }, { type: 'cannon', x: .965, dy: 6.5 }, { type: 'cannon', x: .965, dy: 19 }
      ], reward: true }, BIG),
    // ---- the world, recovering: the four crossings again, alive (no reward; crossings.js draws them restored) ----
    Object.assign({ id: 'livingwinds', name: 'Living Winds', title: 'Living Winds Crossed', cross: 'deadwinds', restored: true,
      intro: ['The plateau breathes again. Grass bends where only dust used to run, and the wind sings over the arches instead of tearing at them.'] }, CROSSING),
    Object.assign({ id: 'returningseas', name: 'Returning Seas', title: 'Returning Seas Crossed', cross: 'desolateseas', restored: true,
      intro: ['Water has found its way back into the old seabed. The wreck sits in shallows now, and the tide pool has become the edge of a sea.'] }, CROSSING),
    Object.assign({ id: 'mendedmountains', name: 'Mended Mountains', title: 'Mended Mountains Crossed', cross: 'shatteredmountains', restored: true,
      intro: ['The drifting stones have settled into a bridge, and green has crept into the chasm. The mountains are still broken, but they are healing.'] }, CROSSING),
    Object.assign({ id: 'caldera', name: 'The Caldera', title: 'The Caldera Crossed', cross: 'extinctcaldera', restored: true,
      intro: ['The last ember caught. The caldera glows warm, not with ruin but with life, and something vast stirs beyond it: the Sun-Eater has noticed.'] }, CROSSING),
    // the boss: Xeros the Sun-Eater (combat.js bossAct). It should fall to a primordial, three golems and 100-200 units.
    Object.assign({ id: 'xeros', name: 'Xeros the Sun-Eater', title: 'The Sun-Eater Falls',
      intro: ['Xeros the Sun-Eater has fed on this world\u2019s light since it fell. It will not let the elements reach the core. Do not crowd it: its corona burns all that come close, and the sky itself falls where it looks.'],
      enemies: [{ type: 'sunEater', x: .72, dy: 0 }], reward: true }, BIG),
    // The Core: the end. Two walls of crust and one of invader magic, then the heart of the world: every unit that reaches it
    // goes into it, and when the last one has, the world is restored (restore.js) and the ending plays (endgame.js, the last map).
    Object.assign({ id: 'thecore', name: 'The Core', title: 'The World Restored', core: true,
      intro: ['Below the last of the surface lies the heart of the world, sealed under crust and the invaders\u2019 magic. Break through. Then give it everything you have brought this far.'],
      enemies: [
        { type: 'wall', at: .32, hp: 300, thick: 4.5, curve: 'right', crust: true, labelGap: 2.3 },
        { type: 'wall', at: .52, hp: 450, thick: 5.5, curve: 'right', crust: true, labelGap: 2.7 },
        { type: 'wall', at: .72, hp: 600, thick: 3, curve: 'right', runes: true, labelGap: 1.7 }
      ], reward: true }, BIG)
  ];
  // The Echoes skill tree: a big board you can drag and zoom, like the building map. Everything sits on a grid of small squares
  // (cells, tree.js draws them): gx, gy = the cell the skill is centred on (0, 0 is the middle of the core), and w, h = its size in
  // whole cells (6 x 4 unless it says otherwise: use even sizes, so a skill is centred on a grid line and its edges snap to the grid).
  // req = the skill that must be bought first; reqAny = any one of these; link = a skill (or 'core') it is only drawn joined to.
  // golem / prim = the unit type the skill opens. soon = a placeholder that cannot be bought. A band (SKILL_LAYERS) is locked until its
  // map is cleared: golems wait for The Golem, primordials for Awaken the Primordial. Bands are rows of the board (cells gy0 to gy1).
  // The gap between two skills in a chain or a row is always 2 cells. A band stretches all the way across the board, from row gy0 to gy1
  // (its bottom edge is where you enter it); `req` is the tag that sits just above that edge, and follows you along it as you pan.
  FE.SKILL_LAYERS = [
    { n: 1, name: 'Echoes' },
    { n: 2, name: 'Golems', need: 'golem', req: 'Golem Core', gy0: -26, gy1: -9 },
    { n: 3, name: 'Primordials', need: 'primordial', req: 'Awaken the Primordial', gy0: -36, gy1: -26 }
  ];
  FE.TREE_CELL = 28;                                  // px of one grid square at zoom 1
  const ph = (id, gx, gy, link) => ({ id, name: 'Placeholder', soon: true, cost: 0, req: link, layer: 1, gx, gy, w: 4, h: 4, desc: 'coming soon' });
  // a placeholder chain of five, leaving the core: each one is bought after the one before it
  const chain = (key, pts) => pts.map(([x, y], i) => ph(`${key}${i + 1}`, x, y, i ? `${key}${i}` : 'core'));
  const GX = { air: -12, water: -4, earth: 4, fire: 12 };         // always air, water, earth, fire, left to right
  FE.SKILLS = [
    { id: 'core', name: 'Core', soon: true, cost: 0, req: null, layer: 1, gx: 0, gy: 0, w: 10, h: 10, desc: 'placeholder' },
    // west: production
    { id: 'prod', name: '2x All Element Production',  cost: 1,  req: null,   link: 'core', layer: 1, gx: -10, gy: 0, desc: 'all production x2' },
    { id: 'dbl',  name: 'Double Crystal Generation', cost: 3,  req: 'prod', layer: 1, gx: -18, gy: 0, desc: 'every vessel drops double crystals' }
  ].concat([-25, -31, -37].map((x, i) => ph('wp' + (i + 1), x, 0, i ? 'wp' + i : 'dbl')))
    // east: the building map branch (Jerry), then two placeholders
    .concat([
      { id: 'bess',   name: 'Essence Veins',     cost: 2, req: null,     link: 'core', layer: 1, gx: 10, gy: 0, desc: 'nexuses make 50% more essence' },
      { id: 'bcheap', name: 'Master Builders',   cost: 4, req: 'bess',   layer: 1, gx: 18, gy: 0, desc: 'buildings cost 15% less essence' },
      { id: 'bamp',   name: 'Resonant Alloys',   cost: 6, req: 'bcheap', layer: 1, gx: 26, gy: 0, desc: 'amplifiers amplify by 1.3 instead of 1.2' },
      { id: 'bland',  name: 'Surveyors',         cost: 5, req: 'bcheap', layer: 1, gx: 18, gy: 6, desc: 'expanding the building map costs half' }
    ]).concat([33, 39].map((x, i) => ph('ep' + (i + 1), x, 0, i ? 'ep1' : 'bamp')))
    // south, south-west and south-east: placeholder chains of five
    .concat(chain('s',  [[0, 9], [0, 15], [0, 21], [0, 27], [0, 33]]))
    .concat(chain('sw', [[-9, 9], [-15, 15], [-21, 21], [-27, 27], [-33, 33]]))
    .concat(chain('se', [[9, 9], [15, 15], [21, 21], [27, 27], [33, 33]]))
    // golems, above the core
    .concat(FE.GOLEMS.map(g => ({ id: 'g-' + g.id, name: g.name, cost: 100, req: null, link: 'core', layer: 2, gx: GX[g.id], gy: -14, golem: g.id,
      desc: `${g.hp} health · ${g.heal ? `heals ${g.heal}` : `${g.atk} damage`}${g.shield ? ` · ${g.shield} shield` : ''}` })))
    .concat([{ id: 'gslot', name: 'Golem Slot', cost: 200, reqAny: FE.GOLEMS.map(g => 'g-' + g.id), layer: 2, gx: 0, gy: -20, w: 8, desc: '+1 golem core' }])
    // primordials, above the golems
    .concat(FE.PRIMS.map(p => ({ id: 'p-' + p.id, name: p.name, cost: 1000, req: 'gslot', layer: 3, gx: GX[p.id], gy: -31, prim: p.id,
      desc: { earth: 'Earth. A craggy giant that jabs', fire: 'Fire. A living sun that throws fire', air: 'Air. A storm; all units 20% faster', water: 'Water. Orbs; all units double health' }[p.id] })));

  FE.ICONS = {
    air:   '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    water: '<path d="M12 3C9 7.5 5.5 11 5.5 15a6.5 6.5 0 0 0 13 0C18.5 11 15 7.5 12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 15.5a3 3 0 0 0 2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    earth: '<path d="M2.5 19.5 9 7.5l4 7 2.5-3.5 6 8.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 7.5l1.6 2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    fire:  '<path d="M12 2.5c.6 3-1.8 4.6-3.4 7C7 12 6 13.5 6 15.5a6 6 0 0 0 12 0c0-2.6-1.3-4.2-2.6-5.7-.3 1.5-1 2.4-2 2.9.5-3.8-.3-7-1.4-10.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
  };

  // numbers: 12,345 up to a million, then 1.23M, 4.5B ...
  FE.round1 = n => Math.round(n * 10) / 10;
  FE.fmt = n => {
    if (!isFinite(n)) return '0';
    if (n < 1000) return FE.round1(n).toLocaleString('en-US', { maximumFractionDigits: 1 });
    if (n < 1e6) return Math.floor(n).toLocaleString('en-US');
    const u = ['M', 'B', 'T', 'Qa', 'Qi', 'Sx'];
    let i = 0; n /= 1e6;
    while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + u[i];
  };
  // true when the wheel or a swipe at this element should scroll a list (one that really overflows) and not change layers
  FE.inScroller = t => {
    for (let n = t; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
      if (n.hasAttribute && n.hasAttribute('data-pan')) return true;               // a board you drag and zoom (the Echoes tree): the wheel and swipes are its own
    }
    return false;
  };
  FE.minutes = sec => sec >= 90 ? `${Math.round(sec / 60)} min` : `${Math.round(sec)} s`;
  FE.clock = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
});
