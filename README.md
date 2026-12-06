# Four Elements

A dark incremental game for the browser (INF 151, Group 34). Gold master candidate: it can be played from the title screen to the win screen.

**Play:** https://spectacular-faloodeh-e7aa54.netlify.app

Or open `index.html` in a browser. No build step and no server needed.

## How to play

1. **Layer 1, the cave.** (Its title shows the element and vessel you are on, like "Earth - Mound".) You start with one element. The vessel (fire, pool, vent or stones) makes it by itself. Click
   it (or hold the mouse or the space bar) to build *momentum*: momentum multiplies production and drains when you stop.
   Buy builds; eight of one build fuse into a stronger one. The refiner turns your element into gems, and the catalyst
   turns gems back into much more of it. Grow the vessel, then extinguish it for crystals. Each element plays a little
   differently (hover a store to read how). Once the surface is won, the cave becomes the dark forest.
2. **Layer 2, the army.** Crystals become units. Press Venture Forth to send them into battle. The unit menu has three tiers:
   - **Tier 1, specks:** made from crystals. A speck that dies is lost for good, but leaves an echo.
   - **Tier 2, golems** (open once The Golem is beaten): each type is a skill in the Echoes tree (100 echoes). A golem
     lives in a golem core: The Golem gives the first core, the Golem Slot skill a second. Forge a golem into a free core
     and recycle it at any time to get the core back. A golem that falls gives 20 echoes and comes back after 5 minutes.
     Earth slams, Fire throws fireballs, Water heals everything near it, Air has a dome that stops arrows and lasers.
   - **Tier 3, the primordial** (open once Awaken the Primordial is beaten): one at a time. Crag Brawler, Ember Crown,
     Twister (all units 20% faster) and Orb Salvo (all units double health) are skills of 1,000 echoes each, after Golem
     Slot. It comes back 15 minutes after it falls, and leaves 1,000 echoes.
   - **The Echoes tree** has three layers: echoes and the building skills at the bottom, golems in the middle, primordials at the top. The upper
     layers stay locked until their map is beaten.
   The army tab shows every unit as a light. Golems pull the lights toward them, and the primordial pulls everything into
   orbit around it.
   - **Left of layer 1: the building map** (the left arrow, or the Buildings button on layer 1, left side). Essence from
     your elemental nexus buys buildings. Drag them from the inventory onto the map. The shop shows one square frame per
     building, two to a row, in tiers you can fold; under each frame are its price and its element, and the pointer on it
     shows what it does. Every building has one fixed element, and you can only buy it once you own that element's nexus.
     A nexus of another element also opens that element on layer 1. Tier 1 is the neutral Attunement Stone: it multiplies
     the element of every building it touches. Tier 2 holds the four nexuses, the Conduit Pylon and Amplifier (air), the
     Healing Spring and Rhythm Drum (water), the Resonance Totem (earth), and the Great Foundry and War Banner (fire). Each
     building has its own synergy, and a synergy only works when the buildings touch (they share an edge; a corner is not
     enough). Two nexuses that touch both make more essence (Confluence).
   - **Right of layer 1: the world** (click the planet in the top right corner of layer 1, or press the right arrow). The world is restored in five tiers,
     one after the other: 1 Structures (grow a vessel to tier 1, then tier 2; extinguish it for a crystal), 2 Combat (the
     Outpost, then The Golem; research a golem), 3 Buildings (25% per nexus; buildings add 1-5% between nexuses; a level 3
     nexus opens Tier 4), 4 Combat (The City, Awaken the Primordial; research a primordial) and 5 Goals (four placeholder
     goals, 20% each, in any order). The bar shows the current tier and its milestones, the line under it says what to do
     next, and the tiers and milestones have tooltips. Nexus upgrades open at Tier 3.
     Under it is the whole planet: scorched and cracked at first, it heals as battlefields are won. An element comes to the
     living land once it has given a crystal, and the next visit shows it filling the world. Every battle has a place on the
     planet (a dot; a square for a stronghold; a diamond for a boss; the canyon of the Mountain Pass, up to the Temple),
     joined by a dotted route as far as the next battle, which glows gold. Desolate Seas lies in the deepest basin (a sea once
     water returns), The Shoreline on its edge, Extinct Caldera in a crater on the highest peak. Drag the planet to turn it.
     The list on the right names every battlefield; point at one and the planet turns it to the front (The Core lights up
     as a sphere inside the planet instead).
3. **Combat.** Units fight on their own. The maps, in order: Breach the Surface, The Surface 1/3 to 3/3, Outpost, the four
   crossings, The Golem, Settlement, The Shoreline, The Army, The City, the canyon maps, Awaken the Primordial, The Last Bastion,
   the four restored crossings, Xeros the Sun-Eater and The Core. On a map with nothing to fight, your units simply walk to the right wall.
   - **The crossings** (Dead Winds, Desolate Seas, Shattered Mountains, Extinct Caldera; `crossings.js`): no enemies. The army
     comes in from an edge and follows a winding path to its end, where it stands in a ring, one arc per element. The first
     crossing of each gives 20 crystals' worth of its element (60 Specks of Air, or 20 of water, earth or fire), which forms
     inside the ring and comes home with the army. After The Last Bastion the same four come back alive (Living Winds,
     Returning Seas, Mended Mountains, The Caldera), with no reward.
   - **The Golem:** four corrupted golems, one per element (earth slams, fire throws fireballs, air jabs, water heals the others).
   - **The Shoreline:** a narrow way that widens to the shore; knights (armoured: every hit loses 1) before a fortified wall,
     archers and cannons behind it, the sea at the edge. **The Army:** no wall, an army across the whole right side.
     **The City:** a fortified wall and longbows (two arrows at a time, further and faster). **The Last Bastion:** the City,
     bigger, with a large army in front.
   - **Awaken the Primordial:** a corrupted primordial that changes form every 8 s (Crag Brawler, Ember Crown, Twister, Orb Salvo).
   - **Xeros the Sun-Eater:** the boss. Its corona burns everything next to it, a flare sweeps a wide cone toward the army, and
     falling suns land on random units (golems too). Meant to fall to a primordial, three golems and 100-200 units.
   - **The Core:** two walls of crust and one of invader magic; then every unit goes into the heart of the world, and the
     ending plays.
   - **The Mountain Pass:** a canyon about ten units wide. Units come in waves of at most ten, but faster. A storm temple on
     the cliff (it cannot be reached) strikes the pass with lightning. A wall with archers, mages and a cannon holds the mouth.
   - **The Temple:** a huge runic wall. While units stand in front of it, it pulses every 4 s for 1, 4, 9, 16... damage
     (the count starts again after a whole pulse with nobody there).
   - **Wrath of the Dread Gods:** the same canyon, the other way. A seal at the far end takes no damage: it breaks when 100
     units have reached it (a golem or the primordial counts as 10). A unit that reaches it is safe and comes home, even if
     the battle is lost. The ghost of Xeros the Sun-Starved throws dark spears at golems (20 to the first thing hit, 10 to
     everything behind) and blight circles on the small units (3-4 damage after a short warning). Stone endures; the rest
     needs healing or a shield.
   Every battle opens with a travel intro: the map's story is written out while your army travels there (click to
   continue, Escape to skip). Maps without a written story show `<placeholder>`. The Golem gives a golem core and Awaken
   the Primordial opens the primordials. Units that die are lost, but they leave echoes for the skill tree.
4. **The end.** Clearing the last map (The Core) restores the world, whatever the restoration tiers show, and ends the story: a few lines of story, then the win screen.

A new game starts with only the vessel on screen. The other parts come in one at a time, each with a short hint. Put the
pointer on a build, a store, a tab or a button to read what it does. The planet in the top right corner of layer 1 is a small view of
the world; its ring shows the five tiers of restoration.

Keys: `a`, `w`, `e`, `f` build momentum on the element you are on, or switch to another open element. Up and down arrows
move between layer 1 and the army; left and right arrows move between the building map, layer 1 and the world page.
Progress saves to the browser automatically.

The footer has **settings.**: music and sound on/off with volume sliders, text size, hints on/off, and restart.

## For the team: developer mode

Open the settings menu and press **TESTING ONLY** (it is always shown for now; hide it again in `js/ui.js` before the final release). It opens layer 2, gives 100 of every crystal and 2,000 essence (press it again for more), opens every element
and turns on the map arrows under Venture Forth, so you can pick any map by hand. The arrows stay on in that save.
It also skips the slow start: every part of the screen opens at once, with no hints.
`game.html?dev` shows the map arrows from the start, without pressing the button. In developer mode,
`FE.combat.dbg()` in the console returns the units and enemies of the battle in progress, and `FE.endgame.ending()`
shows the win screen (this marks the save as won).

A save only loads into the exact build that wrote it (see `FE.BUILD` in `js/state.js`), so every code change clears
old saves.

## Files

- `index.html`: title screen and opening sequence
- `js/cutscene.js`: the intro story shown to new players (edit `SCENES` to change it)
- `game.html`: the game
- `js/`: game code. `config.js` holds most tuning numbers and text. `forest.js` is layer 1, `army.js` and `tree.js`
  are layer 2, `combat.js` is the battlefield and the travel intro (canyons: `map.canyon`, `spawnCap`, `spawnGap`; cliff enemies: `scenery` in `FE.ENEMIES`; wall `pulse`, `seal`, `towers`, `crust`; crossings: `map.cross`; the boss: `boss`; corrupted big units: `corrupt`; The Core: `map.core`), `crossings.js` holds the four crossings' shapes, paths and art, `bigunits.js` draws the golems and primordials in battle, `endgame.js` is the story spine and the ending, `audio.js` is sound,
  music and the settings dialog. `buildings.js` is the building map (left of layer 1; the buildings and their synergies are `TYPES`, `SYN` and `rule()`), `blueprints.js` is the Blueprints section of the Echoes tab (it unlocks the tier 3 merge recipes in `RECIPES`), `exchange.js` turns crystals into echoes, `restore.js` is the world page (right of
  layer 1: the restoration bar, the planet and the list of battlefields), `planet.js` draws the planet for the world page
  and the mini-map (WebGL 2, with a slower CPU fallback; `game.html?cpu` tests the fallback), `hover.js` is the hover info (`FE.tip`), `onboard.js` is the slow start (edit `STEPS`
  to change what appears when, and the hints), `worldmap.js` is the mini-map (the places of the battles are in `planet.js`
  places(); a map added later gets a place just after the one before it).
- `js/panel.js`: the panel in the middle of the screen (the combat panels and the crystal exchange).
- `css/style.css`, `css/space.css`: styles. `css/polish.css` is loaded last: hover info, hints, the mini-map, and the
  shared look of panels and buttons on every layer.
- `audio/`: music and sound effects

## Credits

Henry Bao, Jaden Nguyen, Quan Nguyen and Jerry Chen.

Music: ["Cathedral in the forest"](https://opengameart.org/content/cathedral-in-the-forest-ambient-loop)
by congusbongus, CC0.

Sound effects from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds) and
[Impact Sounds](https://kenney.nl/assets/impact-sounds), CC0.
