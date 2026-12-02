# Four Elements

A dark incremental game for the browser (INF 151, Group 34). Beta build.

**Play:** https://spectacular-faloodeh-e7aa54.netlify.app

Or open `index.html` in a browser. No build step and no server needed.

## How to play

1. **Layer 1, the cave.** (Its title shows the element and vessel you are on, like "Earth - Mound".) You start with one element. The vessel (fire, pool, vent or stones) makes it by itself. Click
   it (or hold the mouse or the space bar) to build *momentum*: momentum multiplies production and drains when you stop.
   Buy builds; eight of one build fuse into a stronger one. The refiner turns your element into gems, and the catalyst
   turns gems back into much more of it. Grow the vessel, then extinguish it for crystals. Each element plays a little
   differently (hover a store to read how). Once the surface is won, the cave becomes the dark forest.
2. **Layer 2, the army.** Crystals become units. Press Venture Forth to send them into battle.
   - **Left of layer 1: the building map** (the left arrow, or the Buildings button on layer 1, left side). Essence from your elemental nexus buys buildings. Drag
     them from the inventory onto the map. A nexus of another element opens that element on layer 1. The Quest Shrine
     opens quests and the Trial Grove opens mini-games. Totems, spawning wells, healing springs and war banners do the
     rest. Buildings of two elements placed side by side make a synergy.
   - **Right of layer 1: the restoration** (the glowing planet in the top right of layer 1, or the right arrow). The bar fills slowly as each element
     progresses, at most 20% per element. The last 20% opens when the war is won. The planet comes alive with the
     elements. The zoom bar shows the dead star behind it.
3. **Combat.** Units fight on their own. The maps are Breach the Surface, The Surface 1/3 to 3/3, Outpost, then placeholder maps (Dead Winds, Desolate Seas, Shattered Mountains,
   Extinct Caldera, The Golem, Settlement, The Shoreline, The Army, The City, The Mountain Pass, The Temple, Wrath of the Dread Gods,
   Awaken the Primordial and The Last Bastion). On a map with nothing to fight, your units simply walk to the right wall. Every victory
   panel shows `<insert reward here>` for now.
   Units that die are lost, but they leave echoes for the skill tree.
4. **The star core.** Clear every map and choose: invade the galaxy, or resurrect your star. On the star path, layer 1
   becomes a star (same rules, new look and names). Invaders come in 10 danger tiers that follow the restoration bar.
   Defend with planets, seeker silos, lance arrays and drone hives. From tier 6, use the far view to shoot eldritch
   threats before they arrive. At tier 10 the final boss comes.

A new game starts with only the vessel on screen. The other parts come in one at a time, each with a short hint. Put the
pointer on a build, a store, a tab or a button to read what it does. The round map in the top left corner shows the
broken world.

Keys: `a`, `w`, `e`, `f` build momentum on the element you are on, or switch to another open element. Up and down arrows
move between layer 1 and the army; left and right arrows move between the buildings, the army and the restoration page.
Progress saves to the browser automatically.

The footer has **settings.**: music and sound on/off with volume sliders, text size, hints on/off, and restart.

## For the team: developer mode

Open the settings menu and press **TESTING ONLY**. It opens layer 2, gives 100 of every crystal and 2,000 essence (press it again for more), opens every element
and turns on the map arrows under Venture Forth, so you can pick any map by hand. The arrows stay on in that save.
It also skips the slow start: every part of the screen opens at once, with no hints.
`game.html?dev` shows the map arrows from the start, without pressing the button.

A save only loads into the exact build that wrote it (see `FE.BUILD` in `js/state.js`), so every code change clears
old saves.

## Files

- `index.html`: title screen and opening sequence
- `js/cutscene.js`: the intro story shown to new players (edit `SCENES` to change it)
- `game.html`: the game
- `js/`: game code. `config.js` holds most tuning numbers and text. `forest.js` is layer 1, `army.js` and `tree.js`
  are layer 2, `combat.js` is the battlefield, `endgame.js` is the star core and both endings, `audio.js` is sound,
  music and the settings dialog. `buildings.js` is the building map (left of the army), `restore.js` is the restoration bar and planet (right of the
  army), `hover.js` is the hover info (`FE.tip`), `onboard.js` is the slow start (edit `STEPS`
  to change what appears when, and the hints), `worldmap.js` is the mini-map (it reads `FE.MAPS`, so a new map gets
  its own piece).
- `css/style.css`, `css/space.css`: styles. `css/polish.css` is loaded last: hover info, hints, the mini-map, and the
  shared look of panels and buttons on every layer.
- `audio/`: music and sound effects

## Credits

Henry Bao, Jaden Nguyen, Quan Nguyen and Jerry Chen.

Music: ["Cathedral in the forest"](https://opengameart.org/content/cathedral-in-the-forest-ambient-loop)
by congusbongus, CC0.

Sound effects from Kenney's [Interface Sounds](https://kenney.nl/assets/interface-sounds) and
[Impact Sounds](https://kenney.nl/assets/impact-sounds), CC0.
