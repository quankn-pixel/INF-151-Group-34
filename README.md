# Four Elements

A dark incremental game for the browser (INF 151, Group 34). Gold master candidate: it can be played from the title screen to the win screen.

**Play:** https://spectacular-faloodeh-e7aa54.netlify.app

Or open `index.html` in a browser. No build step and no server needed.

## How to play

1. **Layer 1, the cave.** (Its title shows the element and vessel you are on, like "Earth - Mound".) You start with one element. The vessel (fire, pool, vent or stones) makes it by itself. Click
   it (or hold the mouse or the space bar) to fill the ring round the vessel: each full ring builds a Tending, a permanent
   production boost. The ring also fills slowly on its own. Every build evolves after a few purchases (Tending after 10, harmony
   after 4, the first producer after 5, the second after 8) and each one then gives twice as much. Grow the vessel, then extinguish it for crystals. A vessel stops at tier 2 until a Stabilizer is won in battle (Breach the Surface: tier 3, Outpost: 4, Settlement: 5, The City: 6, The Last Bastion: 7). Extinguishing at tier 6 gives a golem core instead of crystals, at tier 7 three. All four elements work
   the same way. Once the surface is won, the cave becomes the dark forest.
2. **Layer 2, the army.** Crystals become units. Press Venture Forth to send them into battle. The unit menu has three tiers:
   - **Tier 1, specks:** made from crystals. A speck that dies is lost for good, but leaves an echo.
   - **Tier 2, golems** (open once The Golem is beaten): each type is a skill in the Echoes tree (100 echoes and 5 of its crystals). A golem
     lives in a golem core: The Golem gives the first core, the Golem Slot skill a second. Forge a golem into a free core
     and recycle it at any time to get the core back. A golem that falls gives 20 echoes and comes back after 5 minutes.
     Earth slams, Fire throws fireballs, Water heals everything near it, Air has a dome that stops arrows and lasers.
   - **Tier 3, the primordial** (open once Awaken the Primordial is beaten): one at a time. Crag Brawler, Ember Crown,
     Twister (all units 20% faster) and Orb Salvo (all units double health) are skills of 1,000 echoes each, after Golem
     Slot. It comes back 15 minutes after it falls, and leaves 1,000 echoes.
   - **The Echoes tree** has three layers: echoes at the bottom, golems in the middle, primordials at the top. The upper
     layers stay locked until their map is beaten. The core shows the echoes you have invested and your crystals. The
     bottom layer has three paths (costs in echoes):
     - *Left:* 2x element production (1, 5, 10), Double All Crystal Gain (15), 2x production again (20, 50), Elemental
       Manipulation (100): a per-element build on layer 1 that doubles Tending speed (1,000 of the element, 1,000x more each).
     - *Right:* Attunement (5; Attunement Stones give 20%), then one unlock per building (20 each), each followed by an
       upgrade (50): Double Echoes, Sharpened Specks (2x attack, specks cost +1 crystal), Hardened Specks (2x health, +1
       crystal), Swift Rebirth (golems back in half the time; needs a golem core).
     - *Down:* start with 500 element after extinguishing (2), start with 5 Tendings (5), +1x production per full hour
       played (20), Natural Reinforcement never resets (50), keep 4 Harmony (100).
   The army tab shows every unit as a light. Golems pull the lights toward them, and the primordial pulls everything into
   orbit around it.
   - **Left of layer 1: the building map** (the left arrow, or the Buildings button on layer 1, left side). Essence from
     your elemental nexus buys buildings. Drag them from the inventory onto the map. The shop shows one square frame per
     building, two to a row, in tiers you can fold; under each frame are its price and its element, and the pointer on it
     shows what it does. Every building has one fixed element, and you can only buy it once you own that element's nexus.
     Bonuses are listed under the page title (essence first); point at one to see how it is worked out. Bonuses of one kind add
     together, and different kinds multiply each other. A nexus makes 1 essence a second before bonuses.
     A nexus of another element also opens that element on layer 1. Tier 0 is the neutral Attunement Stone: each building it
     touches gives that building's element 10% more (20% with Attunement). The four nexuses have their own Nexus tier.
     Tier 1 buildings are unlocked in the Echoes tree and double in price with each one: War Banner (500; +1 speck damage),
     Resonance Totem (500; +1 speck health), Conduit Pylon (1,000; +1 echo per speck death) and Spring of Emergence (1,000;
     every 5 minutes, one speck of each different element touching it). Buildings touch when they share an edge; a corner is
     not enough. A nexus makes 25% more essence for each nexus next to it, and gives its element +25% for each one it
     touches (Confluence), whatever their elements.
   - **Right of layer 1: the world** (click the planet in the top right corner of layer 1, or press the right arrow). Three
     tiers, one after the other: 1 Structures (grow a vessel to tier 1, then tier 2; extinguish it for a crystal), 2 Combat
     (the Outpost, The Golem, then The Core, which restores the world) and 3 Beyond (every battle after The Core: unfinished
     content). The bar shows the current tier and its milestones, and the line under it says what to do next.
     Under it is the whole planet: scorched and cracked at first, it heals as battlefields are won. An element comes to the
     living land once it has given a crystal, and the next visit shows it filling the world. Every battle has a place on the
     planet (a dot; a square for a stronghold; a diamond for a boss; the canyon of the Mountain Pass, up to the Temple),
     joined by a dotted route as far as the next battle, which glows gold. Desolate Seas lies in the deepest basin (a sea once
     water returns), The Shoreline on its edge, Extinct Caldera in a crater on the highest peak. Drag the planet to turn it.
     The list on the right shows every battlefield: the ones you have won, the one Venture Forth leads to, the keystones (the
     Outpost from Tier 2, The Golem once the Outpost is won, The City from Tier 3, Awaken the Primordial once The City is won) and The Core by name, the rest as ??? (they tell you nothing). Point at a named one and the planet turns it to the front (The Core lights up
     as a sphere inside the planet instead).
3. **Combat.** Units fight on their own. The maps, in order: Breach the Surface, The Surface 1/3 to 3/3, Outpost, the four
   crossings, The Golem, The Core, Settlement, The Shoreline, The Army, The City, the canyon maps, Awaken the Primordial, The Last Bastion,
   the four restored crossings and Xeros the Sun-Eater. The story ends at The Core; everything after it is post-game. On a map with nothing to fight, your units simply walk to the right wall.
   - **The crossings** (Dead Winds, Desolate Seas, Shattered Mountains, Extinct Caldera; `crossings.js`): no enemies. The army
     comes in from an edge and wanders from checkpoint to checkpoint (`way` in `crossings.js`) to the end, where it stands in a ring, one arc per element. The first
     crossing of each gives 20 crystals' worth of its element (60 Specks of Air, or 20 of water, earth or fire), which forms
     inside the ring and comes home with the army. After The Last Bastion the same four come back alive (Living Winds,
     Returning Seas, Mended Mountains, The Caldera), with no reward.
   - **The Golem:** one huge grey block (4000 health) that cycles through four attacks. It explodes when it falls; your units are unharmed.
   - **The Shoreline:** a narrow way that widens to the shore; knights (armoured: every hit loses 1) before a fortified wall,
     archers and cannons behind it, the sea at the edge. **The Army:** no wall, an army across the whole right side: shield bearers, three lines of knights, spearmen, longbows and elite wizards.
     **The City:** a fortified wall, twenty longbows (two arrows at a time, further and faster) and eight cannons.
     **The Last Bastion:** the City, bigger, with a large army in front; every enemy moves and attacks twice as fast.
   - **Awaken the Primordial:** The Golem's fight on a bigger map: 10,000 health, and every attack three times as strong,
     including what its meteors do to itself.
   - **Xeros the Sun-Eater:** the boss. Its corona burns everything next to it, a flare sweeps a wide cone toward the army, and
     falling suns land on random units (golems too). Meant to fall to a primordial, three golems and 100-200 units.
   - **The Core:** three layers of the planet (crust 1,000, mantle 2,000, lava 10,000); then every unit goes into the heart of the world, and the
     ending plays.
   - **The Mountain Pass:** a canyon about ten units wide. Units come in waves of at most ten, but faster. A storm temple on
     the cliff (it cannot be reached) strikes the pass with lightning. A 10,000 health wall with archers, mages and a cannon holds the mouth.
   - **The Temple:** a huge runic wall. Once a melee unit comes close, it pulses every 4 s for 1, 4, 9, 16... damage over the
     whole field in front of it (it sleeps again after a whole pulse with nobody left).
   - **Wrath of the Dread Gods:** the same canyon, the other way. A seal at the far end takes no damage: it breaks when 100
     units have reached it (a golem or the primordial counts as 10). A unit that reaches it is safe and comes home, even if
     the battle is lost. The ghost of Xeros the Sun-Starved throws dark spears at golems (20 to the first thing hit, 10 to
     everything behind) and blight circles on the small units (3-4 damage after a short warning). Stone endures; the rest
     needs healing or a shield.
   Every battle opens with a travel intro: the map's story is written out while your army travels there (click to
   continue, Escape to skip). The Golem gives a golem core and Awaken
   the Primordial opens the primordials. Units that die are lost, but they leave echoes for the skill tree.
4. **The end.** Clearing The Core restores the world and ends the story: a few lines of story, then the win screen. A notice says that everything past The Core is unfinished (it shows again each time that save is opened). Winning also turns on the map selector (arrows under Venture Forth), which stays on the last map entered, or the one after it once beaten.

A new game starts with only the vessel on screen. The other parts come in one at a time, each with a short hint. Put the
pointer on a build, a store, a tab or a button to read what it does. The planet in the top right corner of layer 1 is a small view of
the world; its ring shows the three tiers of the world page.

Keys: `a`, `w`, `e`, `f` work the vessel of the element you are on, or switch to another open element. Up and down arrows
move between layer 1 and the army; left and right arrows move between the building map, layer 1 and the world page.
Progress saves to the browser automatically.

The footer has **settings.**: music and sound on/off with volume sliders, text size, hints on/off, battle intros on/off, and restart.

## For the team: developer mode

`game.html?dev` shows the map arrows from the start, opens every element on layer 1 and skips the slow start (until the tab
is closed). In developer mode, `FE.combat.dbg()` in the console returns the units and enemies of the battle in progress, and
`FE.endgame.ending()` shows the win screen (this marks the save as won).

A save only loads into the exact build that wrote it (see `FE.BUILD` in `js/state.js`), so every code change clears
old saves.

## Files

- `index.html`: title screen and opening sequence
- `js/cutscene.js`: the intro story shown to new players (edit `SCENES` to change it)
- `game.html`: the game
- `js/`: game code. `config.js` holds most tuning numbers and text. `forest.js` is layer 1, `army.js` and `tree.js`
  are layer 2, `combat.js` is the battlefield and the travel intro (canyons: `map.canyon`, `spawnCap`, `spawnGap`; cliff enemies: `scenery` in `FE.ENEMIES`; wall `pulse`, `seal`, `towers`, `crust`; crossings: `map.cross`; the boss: `boss`; corrupted big units: `corrupt`; The Core: `map.core`), `crossings.js` holds the four crossings' shapes, paths and art, `bigunits.js` draws the golems and primordials in battle, `endgame.js` is the story spine and the ending, `audio.js` is sound,
  music and the settings dialog. `buildings.js` is the building map (left of layer 1; the buildings and their synergies are `TYPES`, `SYN` and `rule()`), `restore.js` is the world page (right of
  layer 1: the restoration bar, the planet and the list of battlefields), `planet.js` draws the planet for the world page
  and the mini-map (WebGL 2, with a slower CPU fallback; `game.html?cpu` tests the fallback), `hover.js` is the hover info (`FE.tip`), `onboard.js` is the slow start (edit `STEPS`
  to change what appears when, and the hints), `worldmap.js` is the mini-map (the places of the battles are in `planet.js`
  places(); a map added later gets a place just after the one before it).
- `js/panel.js`: the panel in the middle of the screen (the quests and the combat panels).
- `css/style.css`, `css/space.css`: styles. `css/polish.css` is loaded last: hover info, hints, the mini-map, and the
  shared look of panels and buttons on every layer.
- `audio/`: music and sound effects

## Credits

Henry Bao, Jaden Nguyen, Quan Nguyen and Jerry Chen.

Music: ["Cathedral in the forest"](https://opengameart.org/content/cathedral-in-the-forest-ambient-loop)
by congusbongus, CC0.

Sound effects from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds) and
[Impact Sounds](https://kenney.nl/assets/impact-sounds), CC0.
