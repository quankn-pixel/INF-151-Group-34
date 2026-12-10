# Four Elements

A dark incremental game for the browser (INF 151, Group 34). Release build: it can be played from start to the win screen.

**Play:** https://spectacular-faloodeh-e7aa54.netlify.app

Or open `index.html` in a browser. No build step and no server needed.

## How to play

1. **Layer 1, the forest.** Click the fire, pool, vent or stones to gather your element (hold the mouse or the space bar
   to keep going). Buy builds; eight of one build fuse into a stronger one. Grow the vessel, then extinguish it for
   crystals. Quests and mini-games open after a few builds.
2. **Layer 2, the army.** Crystals become units. Press Venture Forth to send them into battle.
3. **Combat.** Units fight on their own. The maps are Breach the Surface, The Surface 1/3 to 3/3, and Outpost.
    Units that die are lost, but they leave echoes for the skill tree.
4. **The star core.** Clear The Surface 3/3 and choose: invade the galaxy, or light your own star and defend it.
5. **Win.** Take the heart of the galaxy, or hold back 8 invasions of your star. The win screen shows your time and stats,
   with Keep playing, Title screen and New game. The galaxy or star system panel can show the win screen again.

Keys: `a`, `w`, `e`, `f` gather the element you are on or switch to another one. Arrow keys, the mouse wheel or the
links at the top and bottom of the screen move between layers. Progress saves to the browser automatically.

The footer has **settings.**: music and sound on/off with volume sliders, text size, and restart.

## For the team: developer mode

Open `game.html?dev`, then open the settings menu and press **TESTING ONLY** (players do not see this button). It opens layer 2, gives 100 of every crystal (press it again for more)
and turns on the map arrows under Venture Forth, so you can pick any map by hand. The arrows stay on in that save.
`game.html?dev` also shows the map arrows from the start, without pressing the button. To see the win screen,
run `FE.endgame.ending()` in the browser console after you choose a path at the star core.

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
