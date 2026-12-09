/* buildings.js - layer 1, to the left of the forest: the building map. It opens when a vessel has grown for the first time.
 *
 * Buildings are bought with essence, kept in the inventory strip at the bottom, and placed on a grid map. On the map you can
 * zoom (the wheel, or the buttons), pan (drag empty ground), drag a building from the inventory onto the map, drag a placed
 * building somewhere else, and click a placed building for what it does and the option to take it back into the inventory.
 *
 * The shop (the panel on the right) shows one square frame per building, two to a row, in collapsible tiers. Under each frame
 * are its price and its element; the pointer on a frame shows what the building does and its synergy.
 *
 * Every building has one fixed element (TYPES[type].el, 'neutral' for none). The elemental nexus is one building for each
 * element. The first nexus, of the element the game started on, is free when the map opens. Owning a nexus of another element
 * opens that element on layer 1, and a building can only be bought once its element is open. You can own several nexuses of an
 * element, cheaply, but each one makes less essence than the one before it (NEXUS_DIM). Once the world reaches restoration
 * Tier 3 (restore.js) every nexus can be upgraded: that makes more essence and makes every synergy of that element's buildings
 * stronger. Each nexus counts 25% of restoration Tier 3, and each building bought or nexus upgraded adds a little.
 *
 * Shapes: a building is a set of tiles (cells). The healing spring is a cross, the resonance totem a T, the vault ring a
 * square ring with a 2 x 2 hole. Turnable buildings (the amplifier, the totem) are turned with R or the Turn button.
 *
 * Tier 1: the neutral buildings (attunement stone, vault ring). Tier 2: the nexuses and every elemental building.
 * Tier 3: buildings made by MERGING. When a formation of placed buildings matches a blueprint you bought in the Echoes tree
 * (blueprints.js), the map highlights it and offers to merge. The merged building takes the tiles of everything that merged;
 * it is one building, so the synergies the parts had with each other stop. RECIPES lists the formations.
 *
 * Synergies (SYN): each building has its own. A synergy only works between buildings that touch: they share an edge (a corner
 * is not enough). Links are drawn on the map. The amplifier's synergy is its chain: an amplifier passes its boost to the
 * building in front of it. The resonance totem multiplies the neutral buildings attached to its three ends.
 *
 * What it gives the rest of the game: FE.bldMult(element) (layer 1 production, forest.js), FE.bldMom(element) (momentum,
 * forest.js), FE.combatRegen() (combat.js), FE.unitStats (wrapped: attack and health). FE.bld is the interface.
 * Load after worldmap.js and before restore.js, blueprints.js and onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const cap1 = t => t[0].toUpperCase() + t.slice(1);
  // the neutral colours (tier 1 buildings belong to no element)
  const NEUTRAL = { core: '#ffffff', mid: '#c9cfdf', edge: '#7c8499', glow: '#d6dcf0', acc: '#ffffff', dk: '#5b6275' };
  const pal = el => FE.PAL[el] || NEUTRAL;

  // ---------------------------------------------------------------- shapes
  // cells: the tiles of a building, [x, y] from its top left. rot turns them a quarter clockwise, k times, and puts them back at 0, 0.
  const rect = (w, h) => { const c = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c.push([x, y]); return c; };
  const norm = c => { const mx = Math.min(...c.map(q => q[0])), my = Math.min(...c.map(q => q[1])); return c.map(([x, y]) => [x - mx, y - my]); };
  const turnCells = (c, k) => { for (let i = 0; i < (k | 0) % 4; i++) c = c.map(([x, y]) => [-y, x]); return c; };
  const rot = (c, k) => norm(turnCells(c, k));
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];            // north, east, south, west: a building turned r quarters faces DIRS[r]

  // ---------------------------------------------------------------- numbers
  // el: the building's one element ('neutral' for none). tier: its section in the shop. cost: essence for the first; grow: each one
  // after costs that many times more. w x h (or cells): its tiles. syn: the building's own synergy (SYN). bulk: the buy x1 / x10 / x50
  // button applies to it. turn: it can be turned. front: the tiles (by index in cells) an amplifier faces with.
  const TYPES = {
    nexus:   { name: 'Elemental Nexus',  tier: 2, w: 2, h: 2, syn: 'confluence', short: 'nexus',
               text: 'Makes essence. Owning one opens its element on layer 1. You can own several of one element: each one makes less than the one before.' },
    stone:   { name: 'Attunement Stone', tier: 1, el: 'neutral', w: 1, h: 1, cost: 10, grow: 1.12, bulk: true, syn: 'attune', short: 'stone',
               text: 'A neutral stone. On its own it does nothing: it multiplies the element of each building it touches.' },
    frame:   { name: 'Vault Ring',       tier: 3, el: 'neutral', w: 4, h: 4, ring: true, mult: 1.5, cost: 300, grow: 1.5, syn: 'vault', short: 'vault ring',
               text: 'A neutral ring, 4 × 4 with a 2 × 2 hole. Fill the hole with buildings and seal it: they become one neutral building, and everything inside works 1.5 times as well.' },
    // bigger vault rings: made by merging four of the one before (RECIPES). They keep their shape; the holes of the four rings must be empty
    vault5:  { name: 'Grand Vault Ring', tier: 4, el: 'neutral', w: 5, h: 5, ring: true, fixed: true, mult: 1.75, syn: 'vault', short: 'grand vault',
               text: 'A neutral ring, 5 × 5 with a 3 × 3 hole. Fill the hole with buildings and seal it: they become one neutral building, and everything inside works 1.75 times as well.' },
    vault6:  { name: 'Great Vault Ring', tier: 5, el: 'neutral', w: 6, h: 6, ring: true, fixed: true, mult: 2, syn: 'vault', short: 'great vault',
               text: 'A neutral ring, 6 × 6 with a 4 × 4 hole. Fill the hole with buildings and seal it: they become one neutral building, and everything inside works twice as well.' },
    pylon:   { name: 'Conduit Pylon',    tier: 2, el: 'air',   w: 1, h: 1, cost: 90,  grow: 1.3,  syn: 'relay', short: 'pylon',
               text: 'Air makes 8% more on layer 1.' },
    amp:     { name: 'Amplifier',        tier: 2, el: 'air',   w: 1, h: 2, cost: 60, grow: 1.4, syn: 'focus', short: 'amplifier', turn: true,
               text: 'Faces one way (the arrows). The building in front of it works 1.2 times as well.' },
    spring:  { name: 'Healing Spring',   tier: 2, el: 'water', cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], focus: 2, cost: 80, grow: 1.5, syn: 'hospital', short: 'spring',
               text: 'A cross, 3 × 3. In battle, every unit mends 1% of its health a second (up to 6% from all springs).' },
    drum:    { name: 'Rhythm Drum',      tier: 2, el: 'water', w: 1, h: 1, cost: 70,  grow: 1.35, syn: 'cadence', short: 'drum',
               text: 'Water’s momentum can climb 0.2 higher, and drains 12% slower.' },
    totem:   { name: 'Resonance Totem',  tier: 2, el: 'earth', cells: [[0, 0], [1, 0], [2, 0], [1, 1]], focus: 1, ends: [0, 2, 3], cost: 60, grow: 1.35, syn: 'resonance', short: 'totem', turn: true,
               text: 'A T. Earth makes 4% more on layer 1. Its three ends amplify the neutral buildings attached to them: two or more, and each is multiplied by how many there are.' },
    foundry: { name: 'Great Foundry',    tier: 2, el: 'fire',  w: 2, h: 2, cost: 400, grow: 1.6,  syn: 'bellows', short: 'foundry',
               text: 'A big hall: fire makes 45% more on layer 1.' },
    banner:  { name: 'War Banner',       tier: 2, el: 'fire',  w: 1, h: 1, cost: 80,  grow: 1.5,  syn: 'forged', short: 'banner',
               text: 'Every unit deals 8% more damage and has 4% more health.' },
    // tier 3: only made by merging (RECIPES). Their tiles are the tiles of the buildings that merged.
    hyper:   { name: 'Hyper-Nexus',      tier: 3, w: 4, h: 4, merged: true, short: 'hyper-nexus',
               text: 'Four nexuses become one. Makes 3.6 times what one nexus makes, and its element makes 20% more on layer 1.' },
    mega:    { name: 'Mega Amplifier',   tier: 3, w: 2, h: 2, merged: true, turn: true, short: 'mega amp',
               text: 'Faces one way. The buildings in front of it (up to two) work 1.6 times as well.' },
    well:    { name: 'Wellspring',       tier: 3, merged: true, short: 'wellspring',
               text: 'Two springs become one. In battle every unit mends 3% of its health a second, on top of the springs. Water makes 25% more on layer 1.' },
    war:     { name: 'War Citadel',      tier: 3, merged: true, short: 'citadel',
               text: 'A foundry and two banners become one. Fire makes twice as much on layer 1. Every unit deals 25% more damage and has 15% more health.' },
    aether:  { name: 'Aether Array',     tier: 3, merged: true, short: 'aether',
               text: 'Four pylons become one. Air makes 60% more on layer 1.' },
    rhythm:  { name: 'Rhythm Hall',      tier: 3, merged: true, short: 'rhythm hall',
               text: 'Four drums become one. Counts as six drums: water’s momentum climbs higher and drains slower.' },
    gtotem:  { name: 'Great Totem',      tier: 3, merged: true, short: 'great totem',
               text: 'Two totems become one. Earth makes 30% more on layer 1.' },
    slab:    { name: 'Attunement Slab',  tier: 3, el: 'neutral', merged: true, syn: 'attune2', short: 'slab',
               text: 'Four stones become one neutral slab. Each elemental building it touches: that building’s element makes 9% more on layer 1.' },
    // tier 4 and 5: made by merging tier 3 (and tier 4) buildings, which are themselves merged buildings
    apex:    { name: 'Apex Nexus',       tier: 4, merged: true, short: 'apex nexus',
               text: 'Two hyper-nexuses become one. Makes 12 times what one nexus makes, and its element makes 50% more on layer 1.' },
    storm:   { name: 'Storm Engine',     tier: 4, merged: true, short: 'storm engine',
               text: 'An aether array and a mega amplifier become one. Air makes 120% more on layer 1.' },
    sunforge:{ name: 'Sun Forge',        tier: 4, merged: true, short: 'sun forge',
               text: 'Two war citadels become one. Fire makes three times as much on layer 1. Every unit deals 60% more damage and has 30% more health.' },
    lattice: { name: 'Attunement Lattice', tier: 4, el: 'neutral', merged: true, short: 'lattice',
               text: 'Four slabs become one neutral lattice. Every element makes 30% more on layer 1.' },
    world:   { name: 'World Nexus',      tier: 5, el: 'neutral', merged: true, short: 'world nexus',
               text: 'A prism nexus and a lattice become one. Makes 14 times what one nexus makes, and every element makes 50% more on layer 1.' },
    eclipse: { name: 'Eclipse Engine',   tier: 5, el: 'neutral', merged: true, short: 'eclipse engine',
               text: 'A storm engine and a sun forge become one neutral building. Air and fire each make 150% more on layer 1.' },
    genesis: { name: 'Genesis Core',     tier: 5, merged: true, short: 'genesis core',
               text: 'A hyper-nexus and a lattice become one. Makes 20 times what one nexus makes, and its element makes twice as much on layer 1.' },
    pantheon:{ name: 'Pantheon Nexus',   tier: 5, merged: true, short: 'pantheon',
               text: 'Two apex nexuses become one. Makes 40 times what one nexus makes, and every element makes 40% more on layer 1.' },
    prism:   { name: 'Prism Nexus',      tier: 3, el: 'neutral', merged: true, short: 'prism',
               text: 'Four nexuses, one of each element, become one. Makes essence, and every element makes 15% more on layer 1.' }
  };
  Object.keys(TYPES).forEach(k => { const t = TYPES[k]; if (!t.cells && t.w) t.cells = rect(t.w, t.h); });
  Object.entries({ hyper: 'confluence', apex: 'confluence', genesis: 'confluence', pantheon: 'confluence', well: 'hospital', war: 'forged', sunforge: 'forged', aether: 'relay', storm: 'relay', rhythm: 'cadence', mega: 'focus', lattice: 'attune2' }).forEach(([k, v]) => { TYPES[k].syn = v; });
  Object.keys(TYPES).forEach(k => {                                           // the vault rings: the ring is the tiles, the hole is kept apart
    const t = TYPES[k]; if (!t.ring) return;
    t.hole = t.cells.filter(([x, y]) => x > 0 && x < t.w - 1 && y > 0 && y < t.h - 1);
    t.cells = t.cells.filter(([x, y]) => !(x > 0 && x < t.w - 1 && y > 0 && y < t.h - 1));
  });
  const isRing = b => !!TYPES[b.type].ring;
  // the merging formations. parts: [type, element, x, y, turn] (x, y: the top left of the part's tiles, turn: the way it faces).
  // An element is a name, '*' (the same element in every part that has it), or '!' (a different element in each such part).
  // result: the tier 3 building; el: its element ('*' = the parts' element). cost: echoes for the blueprint (blueprints.js).
  const RECIPES = [
    { id: 'hyper',  result: 'hyper',  el: '*',       cost: 40, parts: [['nexus', '*', 0, 0, 0], ['nexus', '*', 2, 0, 0], ['nexus', '*', 0, 2, 0], ['nexus', '*', 2, 2, 0]],
      note: 'Four nexuses of one element, in a 4 × 4 square.' },
    { id: 'prism',  result: 'prism',  el: 'neutral', cost: 60, parts: [['nexus', '!', 0, 0, 0], ['nexus', '!', 2, 0, 0], ['nexus', '!', 0, 2, 0], ['nexus', '!', 2, 2, 0]],
      note: 'Four nexuses, one of each element, in a 4 × 4 square.' },
    { id: 'mega',   result: 'mega',   el: '*',       cost: 15, parts: [['amp', '*', 0, 0, 0], ['amp', '*', 1, 0, 0]],
      note: 'Two amplifiers side by side, facing the same way.' },
    { id: 'well',   result: 'well',   el: 'water',   cost: 30, parts: [['spring', '*', 0, 0, 0], ['spring', '*', 2, 1, 0]],
      note: 'Two healing springs fitted into each other: the second’s left arm touches the first’s right arm, one row lower.' },
    { id: 'war',    result: 'war',    el: 'fire',    cost: 35, parts: [['banner', '*', 0, 0, 0], ['banner', '*', 1, 0, 0], ['foundry', '*', 0, 1, 0]],
      note: 'Two war banners side by side on top of a great foundry.' },
    { id: 'aether', result: 'aether', el: 'air',     cost: 25, parts: [['pylon', '*', 0, 0, 0], ['pylon', '*', 1, 0, 0], ['pylon', '*', 0, 1, 0], ['pylon', '*', 1, 1, 0]],
      note: 'Four conduit pylons in a 2 × 2 square.' },
    { id: 'rhythm', result: 'rhythm', el: 'water',   cost: 25, parts: [['drum', '*', 0, 0, 0], ['drum', '*', 1, 0, 0], ['drum', '*', 2, 0, 0], ['drum', '*', 3, 0, 0]],
      note: 'Four rhythm drums in a row.' },
    { id: 'gtotem', result: 'gtotem', el: 'earth',   cost: 30, parts: [['totem', '*', 0, 0, 0], ['totem', '*', 2, 0, 2]],
      note: 'Two totems locked together: one right way up, one upside down, the second shifted two to the right.' },
    { id: 'slab',   result: 'slab',   el: 'neutral', cost: 20, parts: [['stone', '*', 0, 0, 0], ['stone', '*', 1, 0, 0], ['stone', '*', 0, 1, 0], ['stone', '*', 1, 1, 0]],
      note: 'Four attunement stones in a 2 × 2 square.' },
    // tier 4: made of tier 3 buildings (a rectangle each, so the formations are easy to line up)
    { id: 'apex',     result: 'apex',     el: '*',       cost: 120, parts: [['hyper', '*', 0, 0, 0], ['hyper', '*', 4, 0, 0]],
      note: 'Two hyper-nexuses of one element side by side, an 8 × 4 block.' },
    { id: 'storm',    result: 'storm',    el: 'air',     cost: 90,  parts: [['aether', 'air', 0, 0, 0], ['mega', 'air', 2, 0, 0]],
      note: 'An aether array and a mega amplifier side by side, a 4 × 2 block.' },
    { id: 'sunforge', result: 'sunforge', el: 'fire',    cost: 100, parts: [['war', 'fire', 0, 0, 0], ['war', 'fire', 2, 0, 0]],
      note: 'Two war citadels side by side, a 4 × 3 block.' },
    { id: 'lattice',  result: 'lattice',  el: 'neutral', cost: 80,  parts: [['slab', 'neutral', 0, 0, 0], ['slab', 'neutral', 2, 0, 0], ['slab', 'neutral', 0, 2, 0], ['slab', 'neutral', 2, 2, 0]],
      note: 'Four attunement slabs in a 4 × 4 square.' },
    { id: 'vault5',   result: 'vault5',   el: 'neutral', cost: 70,  parts: [['frame', 'neutral', 0, 0, 0], ['frame', 'neutral', 4, 0, 0], ['frame', 'neutral', 0, 4, 0], ['frame', 'neutral', 4, 4, 0]],
      note: 'Four vault rings in an 8 × 8 square, their holes empty. They become one 5 × 5 ring with a 3 × 3 hole.' },
    // tier 5: made of tier 4 (and tier 3) buildings
    { id: 'world',    result: 'world',    el: 'neutral', cost: 250, parts: [['prism', 'neutral', 0, 0, 0], ['lattice', 'neutral', 4, 0, 0]],
      note: 'A prism nexus and an attunement lattice side by side, an 8 × 4 block.' },
    { id: 'eclipse',  result: 'eclipse',  el: 'neutral', cost: 220, parts: [['storm', 'air', 0, 0, 0], ['sunforge', 'fire', 0, 2, 0]],
      note: 'A storm engine on top of a sun forge, a 4 × 5 block.' },
    { id: 'genesis',  result: 'genesis',  el: '*',       cost: 300, parts: [['hyper', '*', 0, 0, 0], ['lattice', 'neutral', 4, 0, 0]],
      note: 'A hyper-nexus and an attunement lattice side by side, an 8 × 4 block.' },
    { id: 'pantheon', result: 'pantheon', el: '*',       cost: 400, parts: [['apex', '*', 0, 0, 0], ['apex', '*', 0, 4, 0]],
      note: 'Two apex nexuses of one element, one above the other, an 8 × 8 block.' },
    { id: 'vault6',   result: 'vault6',   el: 'neutral', cost: 140, parts: [['vault5', 'neutral', 0, 0, 0], ['vault5', 'neutral', 5, 0, 0], ['vault5', 'neutral', 0, 5, 0], ['vault5', 'neutral', 5, 5, 0]],
      note: 'Four 5 × 5 vault rings in a 10 × 10 square, their holes empty. They become one 6 × 6 ring with a 4 × 4 hole.' }
  ];
  // higher tiers open with the world's restoration: a tier N building needs restoration tier N - 1 (restore.js)
  const tierNeed = n => Math.max(1, n - 1);
  const tierOpen = n => n <= 2 || !FE.restore || FE.restore.tier() >= tierNeed(n);
  const bpHas = id => FE.has('bp-' + id);

  // each building's own synergy: it works when the building touches (shares an edge with) the right partner
  const SYN = {
    confluence: { name: 'Confluence',     text: 'Touching the nexus of another element: both nexuses make 25% more essence, and both elements make 10% more on layer 1.' },
    attune:     { name: 'Attunement',     text: 'Each elemental building it touches: that building’s element makes 3% more on layer 1.' },
    attune2:    { name: 'Deep Attunement', text: 'Each elemental building it touches: that building’s element makes 9% more on layer 1.' },
    relay:      { name: 'Relay',          text: 'Touching the nexus of another element: that element also makes 8% more on layer 1.' },
    focus:      { name: 'Focus',          text: 'An amplifier in front of another passes its boost on: a chain boosts the building at its tip once for each amplifier in it.' },
    hospital:   { name: 'Field Hospital', text: 'Each War Banner it touches: every unit has 4% more health.' },
    cadence:    { name: 'Cadence',        text: 'Touching the nexus of another element: that element’s momentum gets the drum’s boost too.' },
    resonance:  { name: 'Resonance',      text: 'Two or more neutral buildings attached to its ends: each is multiplied by the number of them (two: ×2, three: ×3). A sealed vault ring counts once for each building inside it, and everything inside gets the multiplier.' },
    bellows:    { name: 'Bellows',        text: 'Each Conduit Pylon it touches: fire makes 15% more on layer 1.' },
    forged:     { name: 'Forged Arms',    text: 'Each Great Foundry it touches: every unit deals 4% more damage.' },
    vault:      { name: 'Vault',          text: 'Sealed with its hole completely filled: the buildings inside become one neutral building and work 1.5 times as well (1.75 in a 5 × 5 ring, twice in a 6 × 6).' }
  };
  // a merged building keeps the synergies of what it is made of with its neighbours (not with its own parts): it counts as each of these
  const ACTS = { hyper: ['nexus'], apex: ['nexus'], genesis: ['nexus'], pantheon: ['nexus'], well: ['spring'], war: ['foundry', 'banner'], sunforge: ['foundry', 'banner'],
                 aether: ['pylon'], storm: ['pylon', 'amp'], rhythm: ['drum'], gtotem: ['totem'], mega: ['amp'], slab: ['stone'], lattice: ['stone'] };
  const actsAs = b => ACTS[b.type] || [b.type];
  // which synergy a building `a` gets from a building `b` that touches it (or null)
  function rule1(t, a, u, b) {
    const other = b.el !== a.el;
    if (t === 'nexus' && u === 'nexus') return 'confluence';
    if (t === 'stone' && b.el !== 'neutral') return a.type === 'stone' ? 'attune' : 'attune2';
    if (t === 'pylon' && u === 'nexus' && other) return 'relay';
    if (t === 'drum' && u === 'nexus' && other) return 'cadence';
    if (t === 'spring' && u === 'banner') return 'hospital';
    if (t === 'foundry' && u === 'pylon') return 'bellows';
    if (t === 'banner' && u === 'foundry') return 'forged';
    return null;
  }
  function rule(a, b) {
    if (a.type === 'slab' || a.type === 'lattice') { if (b.el !== 'neutral') return 'attune2'; }
    for (const t of actsAs(a)) for (const u of actsAs(b)) { const r = rule1(t, a, u, b); if (r) return r; }
    return null;
  }
  const CONF_ESS = .25, CONF_PROD = .1, ATTUNE = .03, ATTUNE2 = .09, BELLOWS = .15, HOSPITAL = .04, FORGED = .04;
  const PYLON_STEP = .08, DRUM_CAP = .2, DRUM_SLOW = .12;
  const AMP_STEP = () => FE.has('bamp') ? 1.3 : 1.2;                       // what one amplifier multiplies by (a skill raises it)
  const MEGA_STEP = () => AMP_STEP() + .4;
  // what each building adds to its element's production on layer 1 (added together, then multiplied by the synergies)
  const PROD = { totem: .04, pylon: PYLON_STEP, foundry: .45, hyper: .2, well: .25, war: 1, aether: .6, gtotem: .3, apex: .5, storm: 1.2, sunforge: 2, genesis: 2 };
  const PRISM_PROD = .15;
  const ALLPROD = { prism: PRISM_PROD, lattice: .3, world: .5, pantheon: .4 };   // neutral or every-element: added to all four elements
  const NEXESS = { hyper: 3.6, apex: 12, genesis: 20, pantheon: 40 };          // essence, in nexuses, for the merged nexuses of one element
  const ELNEX = { nexus: 1, hyper: 1, apex: 1, genesis: 1, pantheon: 1 };      // the ones an upgrade of the element's nexus applies to
  const FLATESS = { prism: 3, world: 14 };
  const WELL_REGEN = .03, RHYTHM_DRUMS = 6;
  const NEXUS_DIM = .55;                                                    // each nexus of an element makes this much of the one before it
  // the shop: every frame, in order. A nexus is one frame per element; each merged building is one frame.
  const SHOP = [{ id: 'stone', type: 'stone' }, { id: 'frame', type: 'frame' }]
    .concat(IDS.map(k => ({ id: 'nexus-' + k, type: 'nexus', el: k })))
    .concat(['pylon', 'amp', 'spring', 'drum', 'totem', 'foundry', 'banner'].map(t => ({ id: t, type: t })))
    .concat(RECIPES.map(r => ({ id: 'r-' + r.id, type: r.result, recipe: r })))
    .map(s => Object.assign(s, { el: s.el || (s.recipe ? (s.recipe.el === '*' ? 'neutral' : s.recipe.el) : TYPES[s.type].el), tier: TYPES[s.type].tier }));
  const TIERS = [{ n: 1, name: 'Tier 1', sub: 'neutral' }, { n: 2, name: 'Tier 2', sub: 'elemental' }, { n: 3, name: 'Tier 3', sub: 'merged' }, { n: 4, name: 'Tier 4', sub: 'grand' }, { n: 5, name: 'Tier 5', sub: 'mythic' }];
  // the tiles a merged building would take, as the shop and the inventory draw it (the real tiles are fixed when it merges)
  const previewCells = {};
  RECIPES.forEach(r => {
    const all = []; r.parts.forEach(p => { const T = TYPES[p[0]]; rot(T.cells || previewCells[p[0]], T.turn ? p[4] : 0).forEach(([x, y]) => all.push([x + p[2], y + p[3]])); });
    previewCells[r.result] = norm(all);
  });
  const NEXUS_COST = [0, 120, 700, 4000];               // the first nexus of an element, by how many elements you own already (the first one is free)
  const NEXUS_MORE = { cost: 70, grow: 1.5 };           // another nexus of an element you already own: cheap, and it costs more each time
  const NEXUS_UP = [0, 600, 2500, 9000];               // upgrade to level 2, 3, 4
  const NEXUS_MAX = 4, ESS_RATE = .4;
  const GRID0 = { cols: 9, rows: 7 }, EXPAND = { cost: 40, grow: 2.2, add: 2, max: 25 };

  // ---------------------------------------------------------------- state
  // list: every building owned: { id, type, el, x, y, r, on, cells, sealed, inner } (on = placed on the map at x, y; otherwise in the
  // inventory; cells = the fixed tiles of a merged building; sealed + inner = a vault ring with buildings sealed inside)
  // nx: how many nexuses of each element were bought. fold: the shop tiers that are collapsed
  const blank = () => ({ essence: 0, made: 0, cols: GRID0.cols, rows: GRID0.rows, expands: 0, nexus: Object.fromEntries(IDS.map(k => [k, 0])), nx: Object.fromEntries(IDS.map(k => [k, 0])), list: [], nextId: 1, given: false, bought: {}, fold: {} });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { bld: blank() });
  if (!FE.state.bld) FE.state.bld = blank();
  const B = () => FE.state.bld || (FE.state.bld = blank());
  const placed = () => B().list.filter(b => b.on);
  const priceOf = type => Math.ceil(TYPES[type].cost * Math.pow(TYPES[type].grow, B().bought[type] || 0) * (FE.has('bcheap') ? .85 : 1));
  const nexusCount = () => IDS.filter(k => B().nexus[k] > 0).length;
  const moreCost = el => Math.ceil(NEXUS_MORE.cost * Math.pow(NEXUS_MORE.grow, Math.max(0, (B().nx[el] || 1) - 1)) * (FE.has('bcheap') ? .85 : 1));
  const open = () => !!(FE.state.layer2 || IDS.some(k => { const st = (FOR.state().stats || {})[k]; return st && st.grows > 0; }));   // a vessel has grown once
  const elOpen = el => el === 'neutral' || FE.elementOpen(el) || !!B().nexus[el];
  const lvAmp = el => el === 'neutral' ? 1 : 1 + .5 * Math.max(0, (B().nexus[el] || 1) - 1);   // a nexus upgrade strengthens its element's synergies
  const label = b => ELNEX[b.type] ? `${cap1(b.el)} ${TYPES[b.type].name}` : TYPES[b.type].name;

  // a building's tiles, relative to its top left (turned when it is turned)
  const relCache = {};
  function rel(b) {
    if (b.cells) return b.cells;
    const t = TYPES[b.type];
    if (t.ring && b.sealed) return relCache['sealed' + b.type] || (relCache['sealed' + b.type] = rect(t.w, t.h));
    const base = t.cells || previewCells[b.type], r = t.turn ? (b.r | 0) % 4 : 0, key = b.type + r;
    return relCache[key] || (relCache[key] = rot(base, r));
  }
  const dims = b => { const c = rel(b); return { w: Math.max(...c.map(q => q[0])) + 1, h: Math.max(...c.map(q => q[1])) + 1 }; };
  const cellsOf = (b, x, y) => { x = x == null ? b.x : x; y = y == null ? b.y : y; return rel(b).map(([dx, dy]) => [x + dx, y + dy]); };
  const fixedShape = b => !!b.cells || !!TYPES[b.type].merged && !TYPES[b.type].cells;

  // ---------------------------------------------------------------- what the map adds up to (worked out again whenever it changes)
  // the tiles a building touches things with (a sealed vault ring: its ring only, the hole is where its buildings are)
  const adjCells = b => TYPES[b.type].ring && b.sealed ? TYPES[b.type].cells.map(([x, y]) => [b.x + x, b.y + y]) : cellsOf(b);
  // who touches whom: a map from each building to the set of buildings sharing an edge with it
  function adjacency(P) {
    const occ = new Map(), adj = new Map(P.map(b => [b, new Set()]));
    P.forEach(b => adjCells(b).forEach(([x, y]) => occ.set(x + ',' + y, b)));
    P.forEach(b => adjCells(b).forEach(([x, y]) => DIRS.forEach(([dx, dy]) => { const o = occ.get((x + dx) + ',' + (y + dy)); if (o && o !== b) adj.get(b).add(o); })));
    return { occ, adj };
  }
  // every synergy link between these buildings: { a (whose synergy it is), b (its partner), syn }
  function linksOf(P) {
    const out = [], { adj } = adjacency(P);
    for (const a of P) for (const b of adj.get(a)) {
      if (P.indexOf(b) < P.indexOf(a)) continue;
      const s1 = rule(a, b), s2 = rule(b, a);
      if (s1) out.push({ a, b, syn: s1 });
      if (s2) out.push({ a: b, b: a, syn: s2 });
    }
    return out;
  }
  // the formations on the map that match a blueprint you own: [{ recipe, parts, el, cells, key }]
  const shapeKey = c => c.map(q => q[0] + ',' + q[1]).sort().join(';');
  const variants = {};
  function variantsOf(rc) {
    if (variants[rc.id]) return variants[rc.id];
    const out = [], seen = new Set();
    for (let k = 0; k < 4; k++) {
      const parts = rc.parts.map(([type, spec, x, y, r]) => {
        const T = TYPES[type], tc = turnCells(rot(T.cells || previewCells[type], T.turn ? r : 0).map(([a, b]) => [a + x, b + y]), k);
        return { type, spec, tc, r: T.turn ? ((r | 0) + k) % 4 : 0 };
      });
      const mx = Math.min(...parts.flatMap(p => p.tc.map(q => q[0]))), my = Math.min(...parts.flatMap(p => p.tc.map(q => q[1])));
      parts.forEach(p => { p.x = Math.min(...p.tc.map(q => q[0])) - mx; p.y = Math.min(...p.tc.map(q => q[1])) - my; p.qx = p.tc[0][0] - mx; p.qy = p.tc[0][1] - my; p.sk = shapeKey(norm(p.tc)); });
      const sig = parts.map(p => `${p.type}${p.x},${p.y},${p.r}`).sort().join('|');
      if (!seen.has(sig)) { seen.add(sig); out.push(parts); }
    }
    return (variants[rc.id] = out);
  }
  function findMerges(P, occ) {
    const out = [], keys = new Set();
    for (const rc of RECIPES) {
      if (!bpHas(rc.id)) continue;
      for (const parts of variantsOf(rc)) for (const b0 of P) {
        if (b0.type !== parts[0].type) continue;
        const ox = b0.x - parts[0].x, oy = b0.y - parts[0].y, got = [];
        let ok = true, same = null; const diff = [];
        for (const p of parts) {
          const b = occ.get((p.qx + ox) + ',' + (p.qy + oy));   // a tile of the part (its top left corner need not be one)
          if (!b || b.virtual || b.type !== p.type || b.x !== p.x + ox || b.y !== p.y + oy || (TYPES[p.type].turn && (b.r | 0) % 4 !== p.r) || shapeKey(rel(b)) !== p.sk || (TYPES[b.type].ring && (b.sealed || TYPES[b.type].hole.some(([hx, hy]) => occ.has((b.x + hx) + ',' + (b.y + hy))))) || got.indexOf(b) >= 0) { ok = false; break; }
          if (p.spec === '*') { if (same && same !== b.el) { ok = false; break; } same = b.el; }
          else if (p.spec === '!') { if (diff.indexOf(b.el) >= 0) { ok = false; break; } diff.push(b.el); }
          else if (p.spec !== b.el) { ok = false; break; }
          got.push(b);
        }
        if (!ok) continue;
        const key = rc.id + ':' + got.map(b => b.id).sort().join(',');
        if (keys.has(key)) continue; keys.add(key);
        out.push({ recipe: rc, parts: got, el: rc.el === '*' ? same : rc.el, r: parts[0].r, cells: got.flatMap(b => cellsOf(b)), key });
      }
    }
    return out;
  }
  let dirty = true, eff = null, occMap = new Map();
  function compute() {
    const P = placed(), step = AMP_STEP(), mstep = MEGA_STEP();
    // sealed vault rings hold buildings: they come back as virtual buildings standing where they were sealed
    const virt = [];
    for (const f of P) if (isRing(f) && f.sealed) (f.inner || []).forEach((q, i) => virt.push(Object.assign({}, q, { id: f.id + '.' + i, x: f.x + q.ix, y: f.y + q.iy, on: true, virtual: true, host: f })));
    const ALL = P.concat(virt), idx = new Map(ALL.map((b, i) => [b, i])), { occ, adj } = adjacency(ALL);
    const occR = new Map(); P.forEach(b => cellsOf(b).forEach(([x, y]) => occR.set(x + ',' + y, b)));
    occMap = occR;
    const tileAt = (x, y) => occ.get(x + ',' + y);
    const ampLike = b => b.type === 'amp' || b.type === 'mega';
    const factor = b => b.type === 'mega' ? mstep : step;
    const fronts = b => {                                                        // what stands in front of the leading edge
      const c = cellsOf(b), d = DIRS[(b.r | 0) % 4], own = new Set(c.map(q => q[0] + ',' + q[1])), out = [];
      c.forEach(([x, y]) => { if (!own.has((x + d[0]) + ',' + (y + d[1]))) { const o = tileAt(x + d[0], y + d[1]); if (o && out.indexOf(o) < 0) out.push(o); } });
      return out;
    };
    // amplifiers: follow each one forward to the building at its tip; the tip works better once for each amplifier in the chain
    const amp = {}, ampN = {}, ampLinks = [];
    for (const a of ALL) if (ampLike(a)) {
      const first = fronts(a), tips = new Set();
      first.forEach(t0 => { let t = t0; const seen = new Set([a]); while (t && ampLike(t) && !seen.has(t)) { seen.add(t); t = fronts(t)[0]; } if (t && !ampLike(t)) tips.add(t); });
      first.forEach(t => ampLinks.push({ a, t }));
      tips.forEach(t => { amp[t.id] = (amp[t.id] || 1) * factor(a); ampN[t.id] = (ampN[t.id] || 0) + 1; });
    }
    // the resonance totem: the neutral buildings attached to its ends are multiplied by how many there are (two or more)
    const tot = {}, totN = {}; let resonant = 0;
    for (const t of ALL) if (t.type === 'totem') {
      const c = cellsOf(t), att = new Set();
      TYPES.totem.ends.forEach(i => DIRS.forEach(([dx, dy]) => { const o = tileAt(c[i][0] + dx, c[i][1] + dy); if (o && o !== t && o.el === 'neutral') att.add(o); }));
      // a sealed vault ring counts once for each building sealed inside it; three is the most (all three ends)
      const n = Math.min(3, [...att].reduce((k, o) => k + (isRing(o) && o.sealed ? Math.max(1, (o.inner || []).length) : 1), 0));
      if (n >= 2) { resonant++; att.forEach(o => { tot[o.id] = (tot[o.id] || 1) * n; totN[o.id] = n; }); }
    }
    // vault rings that are not sealed yet: the hole must be completely filled with whole buildings
    const frames = {};
    for (const f of P) if (isRing(f)) {
      if (f.sealed) { frames[f.id] = { sealed: true }; continue; }
      const set = new Set(TYPES[f.type].hole.map(([dx, dy]) => (f.x + dx) + ',' + (f.y + dy))), inner = new Set();
      let ok = true;
      for (const h of set) { const b = occR.get(h); if (!b || b === f || isRing(b)) { ok = false; break; } inner.add(b); }
      if (ok) for (const b of inner) if (!cellsOf(b).every(([x, y]) => set.has(x + ',' + y))) ok = false;
      frames[f.id] = { ready: ok, inner: ok ? [...inner] : [] };
    }
    const bo = b => b.virtual ? bo(b.host) * TYPES[b.host.type].mult * (amp[b.id] || 1) * (tot[b.id] || 1) : (amp[b.id] || 1) * (tot[b.id] || 1);
    const zero = () => Object.fromEntries(IDS.map(k => [k, 0]));
    const add = zero(), prod = zero(), stone = zero(), drum = zero(), ess = {}, x = { hp: 0, atk: 0 }, syn = {}, regen = { v: 0 }, links = [];
    for (const a of ALL) for (const b of adj.get(a)) {
      if (idx.get(b) < idx.get(a)) continue;
      const s1 = rule(a, b), s2 = rule(b, a);
      if (s1) links.push({ a, b, syn: s1 });
      if (s2) links.push({ a: b, b: a, syn: s2 });
    }
    for (const l of links) {                                                     // l.a's synergy, from l.b; amplified like l.a, and by l.a's nexus level
      const a = l.a, b = l.b, w = bo(a), k = lvAmp(a.el);
      syn[l.syn] = (syn[l.syn] || 0) + 1;
      if (l.syn === 'confluence') { ess[a.id] = (ess[a.id] || 0) + CONF_ESS * k; prod[a.el] += CONF_PROD * k; }
      else if (l.syn === 'attune') stone[b.el] += ATTUNE * w * lvAmp(b.el);
      else if (l.syn === 'attune2') stone[b.el] += ATTUNE2 * w * lvAmp(b.el);
      else if (l.syn === 'relay') prod[b.el] += PYLON_STEP * w * k;
      else if (l.syn === 'cadence') drum[b.el] += w * k;
      else if (l.syn === 'hospital') x.hp += HOSPITAL * w * k;
      else if (l.syn === 'bellows') prod[a.el] += BELLOWS * w * k;
      else if (l.syn === 'forged') x.atk += FORGED * w * k;
    }
    if (ampLinks.length) syn.focus = ampLinks.length;
    if (resonant) syn.resonance = resonant;
    const sealedN = P.filter(b => isRing(b) && b.sealed).length; if (sealedN) syn.vault = sealedN;
    for (const b of ALL) {                                                       // what each building adds
      const w = bo(b), k = b.el === 'neutral' ? 1 : lvAmp(b.el);
      if (PROD[b.type]) add[b.el] += PROD[b.type] * w * k;
      if (ALLPROD[b.type]) IDS.forEach(e => { add[e] += ALLPROD[b.type] * w; });
      if (b.type === 'eclipse') { add.air += 1.5 * w; add.fire += 1.5 * w; }
      if (b.type === 'sunforge') { x.hp += .3 * w; x.atk += .6 * w; }
      if (b.type === 'drum') drum[b.el] += w; else if (b.type === 'rhythm') drum[b.el] += RHYTHM_DRUMS * w;
      if (b.type === 'banner') { x.hp += .04 * w; x.atk += .08 * w; }
      if (b.type === 'war') { x.hp += .15 * w; x.atk += .25 * w; }
      if (b.type === 'well') regen.v += WELL_REGEN * w;
    }
    // essence: every nexus of an element makes NEXUS_DIM times what the one before it makes; a hyper-nexus and a prism nexus stand apart
    const rate = {}, rank = {}, groups = {};
    for (const b of ALL) if (b.type === 'nexus') (groups[b.el] = groups[b.el] || []).push(b);
    Object.keys(groups).forEach(el => groups[el].forEach((b, i) => { rank[b.id] = i; }));
    const avgTier = IDS.reduce((s, k) => s + FOR.state().els[k].tier, 0) / IDS.length;
    for (const b of ALL) {
      const lv = B().nexus[b.el] || 1;
      if (b.type === 'nexus') rate[b.id] = ESS_RATE * lv * (1 + .25 * FOR.state().els[b.el].tier) * bo(b) * (1 + (ess[b.id] || 0)) * Math.pow(NEXUS_DIM, rank[b.id]);
      else if (NEXESS[b.type]) rate[b.id] = ESS_RATE * lv * NEXESS[b.type] * (1 + .25 * FOR.state().els[b.el].tier) * bo(b) * (1 + (ess[b.id] || 0));
      else if (FLATESS[b.type]) rate[b.id] = ESS_RATE * FLATESS[b.type] * (1 + .25 * avgTier) * bo(b);
    }
    const of = (type, el) => ALL.filter(b => b.type === type && (!el || b.el === el));
    const count = (type, el) => of(type, el).length;
    const sum = (type, el) => of(type, el).reduce((t, b) => t + bo(b), 0);        // the same, with each building counted at its boosted worth
    eff = { links, ampLinks, add, prod, stone, drum, ess, x, syn, count, sum, boost: bo, amp: ampN, tot: totN, rate, rank, frames, merges: findMerges(P, occR), regen: regen.v, virt, step, bpSig: bpSigNow() };
    dirty = false;
  }
  function bpSigNow() { return RECIPES.map(r => bpHas(r.id) ? 1 : 0).join(''); }
  const E = () => { if (dirty || !eff || eff.step !== AMP_STEP() || eff.bpSig !== bpSigNow()) compute(); return eff; };
  const changed = () => { dirty = true; FE.save(); };
  
  FE.bldMult = k => { const e = E(); return (1 + e.add[k]) * (1 + e.prod[k]) * (1 + e.stone[k]); };
  FE.bldMom = k => { const e = E(), d = e.sum('drum', k) - 0 + 0 * e.drum[k] + (e.drum[k] - e.sum('drum', k) > 0 ? e.drum[k] - e.sum('drum', k) : 0); return { cap: DRUM_CAP * d, slow: 1 / (1 + DRUM_SLOW * d) }; };       // read by forest.js
  FE.combatRegen = () => { const e = E(), n = e.count('spring'); return (n ? Math.min(.06, .01 * n) * e.sum('spring') / n : 0) + e.regen; };
  const oldStats = FE.unitStats;
  // the exact multipliers (state.js uses them for golems and the primordial: rounded speck stats would skew them)
  FE.unitMult = () => { const e = E(); return { hp: 1 + e.x.hp, atk: 1 + e.x.atk }; };
  FE.unitStats = id => {
    const st = oldStats(id), m = FE.unitMult(), r = v => Math.round(v * 10) / 10;
    return { hp: r(st.hp * m.hp), atk: r(st.atk * m.atk) };
  };
  const nexusRate = b => E().rate[b.id] || 0;
  const essRate = () => { const e = E(); return placed().concat(e.virt).reduce((r, b) => r + (e.rate[b.id] || 0), 0) * (FE.has('bess') ? 1.5 : 1); };

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageB{background:#05070d;color:#e9eefc;user-select:none;-webkit-user-select:none}
/* the pages sit on a grid: the army above the forest, the combat to the right of the army, and the buildings, the forest and
   the world side by side on the bottom row */
#pageB{transform:translateX(-100%)}
#pages[data-view="2"] #pageB{transform:translate(-100%,100%)}
#pages[data-view="3"] #pageB{transform:translate(-200%,100%)}#pages[data-view="5"] #pageB{transform:translateX(-200%)}#pages[data-view="4"] #pageB{transform:none}
#pages[data-view="4"] #page2{transform:translate(100%,-100%)}#pages[data-view="4"] #page3{transform:translate(200%,-100%)}
#pages[data-view="4"] #pageF{transform:translateX(100%)}
#bm-go{top:34px;left:24px;transform:none}
@media (max-width:860px){#bm-go{left:10px;top:20px}}
#bm-cv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}#bm-cv.pan{cursor:grabbing}
.bm-top{position:absolute;left:140px;right:330px;top:16px;pointer-events:none;text-shadow:0 0 10px #000}
.bm-top h2{margin:0;font-weight:normal;font-size:1.5em;letter-spacing:.06em}.bm-top p{margin:4px 0 0;color:#aab4d8;font-size:.92em}
.bm-side{position:absolute;right:14px;top:14px;bottom:150px;width:300px;display:flex;flex-direction:column;padding:12px 14px 10px;border:1px solid rgba(160,185,255,.34);border-radius:10px;background:linear-gradient(160deg,rgba(14,20,48,.86),rgba(5,8,22,.9));line-height:1.4;font-size:.92em}
.bm-side h4{margin:0 0 6px;font-weight:normal;font-size:.78em;letter-spacing:.12em;text-transform:uppercase;color:#8d9bc4}
.bm-head{flex:none;display:flex;align-items:flex-end;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(170,190,255,.16)}
.bm-ess{flex:1;font-size:1.5em;letter-spacing:.03em;line-height:1.1}.bm-ess small{display:block;font-size:.55em;color:#aab4d8}
.bm-shop{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin:0 -8px;padding:4px 8px 6px;scrollbar-width:thin}
.bm-th{display:flex;align-items:center;gap:8px;width:100%;margin:8px 0 2px;padding:4px 2px;font:inherit;font-size:.78em;letter-spacing:.12em;text-transform:uppercase;color:#cdd7f5;background:none;border:0;border-bottom:1px solid rgba(170,190,255,.18);cursor:pointer;text-align:left}
.bm-th:hover{color:#fff}.bm-th small{margin-left:auto;color:#8d9bc4;letter-spacing:.06em;text-transform:none;font-size:1.05em}
.bm-th .car{display:inline-block;transition:transform .2s ease}.bm-tier.shut .car{transform:rotate(-90deg)}.bm-tier.shut .bm-grid{display:none}
.bm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px;padding:8px 2px 6px}
.bm-fr{display:flex;flex-direction:column;align-items:stretch;gap:5px;min-width:0;padding:0;font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:center}
.bm-sq{position:relative;display:grid;place-items:center;aspect-ratio:1;border:1px solid color-mix(in srgb,var(--c) 50%,transparent);border-radius:10px;
  background:radial-gradient(circle at 50% 46%,color-mix(in srgb,var(--c) 20%,transparent),rgba(5,8,22,.92) 72%);transition:box-shadow .15s ease,border-color .15s ease}
.bm-sq img{width:80%;height:80%;pointer-events:none}
.bm-sq i{position:absolute;right:7px;top:4px;font-style:normal;font-size:.85em;color:#fff;text-shadow:0 0 6px #000}
.bm-sq .lock{position:absolute;left:0;right:0;bottom:6px;font-size:.75em;color:#cdd7f5;text-shadow:0 0 6px #000}
.bm-fr:hover .bm-sq,.bm-fr:focus-visible .bm-sq{border-color:var(--c);box-shadow:0 0 18px -4px var(--c),inset 0 0 14px -6px var(--c)}
.bm-fr:focus-visible{outline:none}
.bm-cap{display:flex;flex-direction:column;font-size:.85em;line-height:1.25}
.bm-cap .cost{color:#e9eefc;font-variant-numeric:tabular-nums}.bm-cap .el{color:var(--c);text-transform:capitalize;font-size:.92em}
.bm-fr.poor .cost{color:#ff9f94}.bm-fr.done .cost{color:#9fe8c0}
.bm-fr.locked,.bm-fr.poor{cursor:default}.bm-fr.locked .bm-sq img{filter:grayscale(1) brightness(.4)}.bm-fr.locked .bm-sq{border-color:rgba(190,205,255,.2)}
.bm-foot{flex:none;max-height:26%;overflow-y:auto;padding-top:8px;border-top:1px solid rgba(170,190,255,.16);scrollbar-width:thin}
.bm-row{display:flex;align-items:center;gap:6px;padding:0 0 8px}.bm-row .nm{flex:1 1 auto;min-width:0}
.bm-side button.sm,.bm-pop button,.bm-zoom button{font:inherit;font-size:.9em;color:#e9eefc;background:rgba(255,255,255,.05);border:1px solid rgba(190,205,255,.5);border-radius:6px;padding:2px 9px;cursor:pointer}
.bm-side button.sm:hover:not(:disabled),.bm-pop button:hover:not(:disabled),.bm-zoom button:hover{background:rgba(190,205,255,.18)}
.bm-side button.sm:disabled,.bm-pop button:disabled{color:#6c7799;border-color:rgba(190,205,255,.2);cursor:default}
.bm-syn{padding:2px 0;color:#6c7799;font-size:.92em}.bm-syn.on{color:#cdd7f5}.bm-syn b{font-weight:normal;color:#8d9bc4}.bm-syn.on b{color:#9fe8c0}
.syn-k{cursor:help;border-bottom:1px dotted currentColor}
.bm-zoom{position:absolute;left:24px;bottom:150px;display:flex;flex-direction:column;gap:6px}
.bm-zoom button{width:2.2em;height:2.2em;padding:0;font-size:1.05em;background:rgba(8,12,30,.85)}
.bm-inv{position:absolute;left:14px;right:14px;bottom:42px;height:96px;display:flex;align-items:stretch;gap:8px;padding:8px 10px;overflow-x:auto;overflow-y:hidden;border:1px solid rgba(160,185,255,.34);border-radius:10px;background:linear-gradient(160deg,rgba(14,20,48,.88),rgba(5,8,22,.92));scrollbar-width:thin}
.bm-inv .lbl{flex:none;align-self:center;writing-mode:vertical-rl;transform:rotate(180deg);font-size:.72em;letter-spacing:.14em;text-transform:uppercase;color:#8d9bc4}
.bm-inv .empty{align-self:center;color:#8d9bc4;font-size:.92em;padding-left:6px}
.bm-card{flex:none;width:78px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:1px solid color-mix(in srgb,var(--c) 50%,transparent);border-radius:8px;background:rgba(8,12,30,.7);cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;font-size:.78em;color:#cdd7f5;position:relative;text-align:center}
.bm-card:hover{box-shadow:0 0 14px -4px var(--c)}.bm-card img{width:40px;height:40px;pointer-events:none}.bm-card i{position:absolute;right:5px;top:3px;font-style:normal;color:#fff}
.bm-ghost{position:fixed;z-index:80;width:52px;height:52px;margin:-26px 0 0 -26px;pointer-events:none;opacity:.85;filter:drop-shadow(0 0 8px #fff)}
.bm-pop{position:absolute;z-index:10;width:260px;padding:10px 12px;border:1px solid rgba(190,205,255,.5);border-radius:10px;background:rgba(5,8,26,.97);box-shadow:0 0 30px -8px rgba(150,175,255,.8);line-height:1.4;font-size:.9em}
.bm-pop h5{margin:0 0 4px;font-weight:normal;font-size:1.15em}.bm-pop p{margin:4px 0;color:#aab4d8}.bm-pop .good{color:#9fe8c0}.bm-pop .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.bm-merge{border-color:#ffd36b;box-shadow:0 0 30px -6px rgba(255,211,107,.7)}
.side-nav{position:absolute;top:50%;z-index:6;transform:translateY(-50%);font:inherit;font-size:.875em;color:#cdd7f5;background:rgba(8,12,30,.55);border:1px solid rgba(190,205,255,.35);border-radius:8px;padding:8px 10px;cursor:pointer;letter-spacing:.04em;text-shadow:0 0 6px #000}
.side-nav:hover{color:#fff;border-color:#aebcff;box-shadow:0 0 14px -4px #aebcff}.side-nav.left{left:8px}.side-nav.right{right:8px}
#bm-back{top:auto;bottom:150px;transform:none;right:330px}
@media (max-width:860px){.bm-side{top:auto;bottom:146px;height:44vh;left:14px;width:auto}.bm-grid{grid-template-columns:repeat(2,minmax(0,140px));justify-content:center}.bm-top{left:90px;right:14px}.bm-zoom{bottom:auto;top:90px;left:auto;right:14px}#bm-back{right:14px;bottom:auto;top:14px}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageB'; page.setAttribute('aria-label', 'buildings'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="bm-cv" aria-label="the building map"></canvas>
    <header class="bm-top"><h2>The Building Map</h2><p id="bm-sub"></p></header>
    <div class="bm-zoom"><button type="button" id="bm-zin" aria-label="zoom in">+</button><button type="button" id="bm-zout" aria-label="zoom out">&minus;</button><button type="button" id="bm-zfit" aria-label="show the whole map">&#9635;</button><button type="button" id="bm-rot" aria-label="turn the amplifiers and totems in the inventory (or the one you are holding)" title="turn (R)">&#8635;</button></div>
    <aside class="bm-side" id="bm-side">
      <div class="bm-head"><div class="bm-ess"><span id="bm-ess"></span><small id="bm-rate"></small></div><button type="button" class="sm" id="bm-bulk">buy ×1</button></div>
      <div class="bm-shop" id="bm-shop"></div>
      <div class="bm-foot"><div class="bm-row"><span class="nm" id="bm-map"></span><button type="button" class="sm" id="bm-expand"></button></div><h4>Synergies</h4><div id="bm-syns"></div></div>
    </aside>
    <div class="bm-inv" id="bm-inv"></div>
    <div class="bm-pop" id="bm-pop" hidden></div>
    <div class="bm-pop bm-merge" id="bm-merge" hidden></div>
    <button class="side-nav right" id="bm-back" type="button">layer 1 &#9654;</button>`;
  $('pages').appendChild(page);
  const go = document.createElement('button');                                   // on layer 1 (the forest page), left, halfway down: the way to the buildings
  go.className = 'side-nav left'; go.id = 'bm-go'; go.type = 'button'; go.hidden = true; go.innerHTML = '&#9664; buildings';
  $('pageF').appendChild(go);
  go.addEventListener('click', () => { if (!FE.collapsing) FE.goto(4); });   // not during an extinguish (it only runs on layer 1)
  $('bm-back').addEventListener('click', () => FE.goto(0));

  // ---------------------------------------------------------------- moving between the pages: the buildings are view 4
  const oldGoto = FE.goto;
  FE.goto = function (v, instant) {
    if (v === 4 && !open()) return;
    oldGoto.call(this, v, instant);
    if (FE.view !== v) return;
    document.body.dataset.view = String(v);
    page.inert = v !== 4; page.setAttribute('aria-hidden', String(v !== 4));
    if (v === 4) { fit(true); FE.render(); }
  };
  // ← and → (and a sideways swipe) move between the buildings, layer 1 and the restoration page
  FE.sideNav = function (dir) {
    if (FE.modalOpen || FE.collapsing || (FE.combat && FE.combat.active)) return;
    const v = FE.view, R = !!FE.restore;
    if (dir < 0) { if (v === 0) FE.goto(4); else if (v === 5) FE.goto(0); }
    else { if (v === 4) FE.goto(0); else if (v === 0 && R) FE.goto(5); }
  };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || FE.modalOpen || (e.target.closest && e.target.closest('input, textarea'))) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); FE.sideNav(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); FE.sideNav(1); }
    else if (e.key === 'Escape' && sel) closePop();
    else if ((e.key === 'r' || e.key === 'R') && FE.view === 4 && !e.repeat) { e.preventDefault(); turnKey(); }
  });
  let sx0 = null, sy0 = null;
  addEventListener('touchstart', e => { if (e.target.closest && e.target.closest('#bm-cv, .bm-inv, .bm-side')) { sx0 = null; return; } sx0 = e.touches[0].clientX; sy0 = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchend', e => {
    if (sx0 == null) return; const dx = e.changedTouches[0].clientX - sx0, dy = e.changedTouches[0].clientY - sy0; sx0 = null;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) FE.sideNav(dx > 0 ? -1 : 1);
  }, { passive: true });

  function drawIcon(c, type, el, s, t) {                  // centred on 0, 0; s = one tile in pixels
    const p = pal(el), col = p.glow, k = s / 56;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    const line = (w, st) => { c.lineWidth = w * k; c.strokeStyle = st || col; };
    if (type === 'nexus') {
      const pu = .5 + .5 * Math.sin(t * 2), g = c.createRadialGradient(0, 0, 0, 0, 0, s * .9);
      g.addColorStop(0, rgba(col, .45 + .2 * pu)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(-s, -s, s * 2, s * 2);
      line(2, rgba(col, .6)); c.beginPath(); c.ellipse(0, s * .32, s * .62, s * .2, 0, 0, TAU); c.stroke();
      c.save(); c.rotate(t * .4); line(1.4, rgba(p.core, .5)); c.setLineDash([4 * k, 6 * k]); c.beginPath(); c.arc(0, 0, s * .78, 0, TAU); c.stroke(); c.restore();
      const g2 = c.createLinearGradient(0, -s * .7, 0, s * .4); g2.addColorStop(0, p.core); g2.addColorStop(.5, p.mid); g2.addColorStop(1, p.edge);
      c.fillStyle = g2; c.beginPath(); c.moveTo(0, -s * .72 - 3 * k * Math.sin(t * 2)); c.lineTo(s * .3, -s * .1); c.lineTo(0, s * .38); c.lineTo(-s * .3, -s * .1); c.closePath(); c.fill();
      line(1.6, 'rgba(255,255,255,.85)'); c.stroke();
    } else {
      c.fillStyle = rgba(col, .14); c.beginPath(); c.arc(0, 0, s * .42, 0, TAU); c.fill();
      c.fillStyle = '#0b1020'; line(2.2);
      if (type === 'stone') {                                                       // a cut standing stone with a glowing rune
        c.beginPath(); c.moveTo(-s * .2, s * .3); c.lineTo(-s * .24, -s * .08); c.lineTo(-s * .1, -s * .32); c.lineTo(s * .12, -s * .3); c.lineTo(s * .24, -s * .06); c.lineTo(s * .2, s * .3); c.closePath(); c.fill(); c.stroke();
        const pu = .6 + .4 * Math.sin(t * 2.4); line(2, rgba(p.core, pu));
        c.beginPath(); c.moveTo(0, -s * .17); c.lineTo(0, s * .15); c.moveTo(-s * .08, -s * .06); c.lineTo(0, s * .02); c.lineTo(s * .08, -s * .06); c.stroke();
        line(1.2, rgba(col, .35 + .3 * pu)); c.beginPath(); c.ellipse(0, s * .32, s * .34, s * .08, 0, 0, TAU); c.stroke();
      } else if (type === 'totem') {
        c.beginPath(); c.moveTo(0, s * .3); c.lineTo(0, -s * .3); c.stroke();
        [[-.22, 7], [-.02, 9], [.18, 7]].forEach(([y, r]) => { c.beginPath(); c.moveTo(-r * k, y * s); c.lineTo(0, y * s - r * k * .8); c.lineTo(r * k, y * s); c.lineTo(0, y * s + r * k * .8); c.closePath(); c.fill(); c.stroke(); });
      } else if (type === 'spring') {
        c.beginPath(); c.ellipse(0, s * .08, s * .3, s * .16, 0, 0, TAU); c.fill(); c.stroke();
        line(3, '#9fe8c0'); c.beginPath(); c.moveTo(0, -s * .3); c.lineTo(0, -s * .06); c.moveTo(-s * .12, -s * .18); c.lineTo(s * .12, -s * .18); c.stroke();
      } else if (type === 'pylon') {
        c.beginPath(); c.moveTo(-s * .16, s * .3); c.lineTo(-s * .06, -s * .26); c.lineTo(s * .06, -s * .26); c.lineTo(s * .16, s * .3); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = rgba(col, .75 + .25 * Math.sin(t * 3)); c.beginPath(); c.arc(0, -s * .32, 5 * k, 0, TAU); c.fill();
        line(1.4, rgba(col, .6)); c.beginPath(); c.arc(0, -s * .32, 9 * k + 2 * k * Math.sin(t * 3), 0, TAU); c.stroke();
      } else if (type === 'drum') {
        c.beginPath(); c.ellipse(0, -s * .1, s * .26, s * .1, 0, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(-s * .26, -s * .1); c.lineTo(-s * .22, s * .22); c.quadraticCurveTo(0, s * .34, s * .22, s * .22); c.lineTo(s * .26, -s * .1); c.fill(); c.stroke();
        const pu = Math.max(0, Math.sin(t * 5)); line(2, rgba(col, .4 + .5 * pu)); c.beginPath(); c.ellipse(0, -s * .1, s * (.26 + .1 * pu), s * (.1 + .04 * pu), 0, 0, TAU); c.stroke();
      } else if (type === 'foundry') {
        c.fillStyle = '#0b1020'; c.beginPath(); c.moveTo(-s * .55, s * .4); c.lineTo(-s * .55, -s * .05); c.lineTo(-s * .2, -s * .3); c.lineTo(s * .2, -s * .3); c.lineTo(s * .55, -s * .05); c.lineTo(s * .55, s * .4); c.closePath(); c.fill(); line(2.4); c.stroke();
        const g3 = c.createRadialGradient(0, s * .2, 0, 0, s * .2, s * .4); g3.addColorStop(0, rgba(p.core, .9)); g3.addColorStop(1, rgba(col, 0)); c.fillStyle = g3; c.fillRect(-s * .4, -s * .2, s * .8, s * .7);
        c.fillStyle = '#0b1020'; line(2); c.beginPath(); c.rect(s * .26, -s * .62, s * .13, s * .34); c.fill(); c.stroke();
        const u = (t * .5) % 1; c.fillStyle = rgba('#cdd7f5', .5 * (1 - u)); c.beginPath(); c.arc(s * .325 + u * 8 * k, -s * .66 - u * s * .3, (4 + 5 * u) * k, 0, TAU); c.fill();
      } else if (type === 'banner') {
        c.beginPath(); c.moveTo(-s * .16, s * .3); c.lineTo(-s * .16, -s * .32); c.stroke();
        const wv = Math.sin(t * 3) * 3 * k;
        c.fillStyle = rgba(col, .85); c.beginPath(); c.moveTo(-s * .16, -s * .3); c.lineTo(s * .24, -s * .24 + wv); c.lineTo(s * .08, -s * .14); c.lineTo(s * .24, -s * .04 + wv); c.lineTo(-s * .16, -s * .02); c.closePath(); c.fill();
      }
    }
    c.restore();
  }
  // the amplifier, drawn pointing up (north = the front), one tile wide and two tall; the caller turns the canvas
  function drawAmp(c, el, s, t) {
    const p = pal(el), col = p.glow, k = s / 56;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    const g = c.createRadialGradient(0, 0, 0, 0, 0, s * 1.1); g.addColorStop(0, rgba(col, .22)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(-s, -s * 1.1, s * 2, s * 2.2);
    c.fillStyle = '#0b1020'; c.strokeStyle = col; c.lineWidth = 2.2 * k;
    c.beginPath(); c.moveTo(-s * .3, s * .82); c.lineTo(-s * .3, -s * .5); c.lineTo(0, -s * .86); c.lineTo(s * .3, -s * .5); c.lineTo(s * .3, s * .82); c.closePath(); c.fill(); c.stroke();
    for (let i = 0; i < 3; i++) {                                                      // chevrons running toward the front
      const u = ((t * .8 + i / 3) % 1), y = s * .62 - u * s * 1.2, a = Math.sin(Math.PI * u);
      c.strokeStyle = rgba(col, .25 + .7 * a); c.lineWidth = 3 * k;
      c.beginPath(); c.moveTo(-s * .16, y + s * .1); c.lineTo(0, y - s * .06); c.lineTo(s * .16, y + s * .1); c.stroke();
    }
    c.fillStyle = rgba(p.core, .9); c.beginPath(); c.arc(0, s * .72, 3.2 * k, 0, TAU); c.fill();
    c.restore();
  }
  // ---------------------------------------------------------------- drawing whole buildings (shaped, merged)
  // the tiles (as pixel edges) around a set of cells: one outline for the whole shape
  function outline(c, cells, s) {
    const set = new Set(cells.map(q => q[0] + ',' + q[1])); c.beginPath();
    cells.forEach(([x, y]) => {
      if (!set.has(x + ',' + (y - 1))) { c.moveTo(x * s, y * s); c.lineTo((x + 1) * s, y * s); }
      if (!set.has(x + ',' + (y + 1))) { c.moveTo(x * s, (y + 1) * s); c.lineTo((x + 1) * s, (y + 1) * s); }
      if (!set.has((x - 1) + ',' + y)) { c.moveTo(x * s, y * s); c.lineTo(x * s, (y + 1) * s); }
      if (!set.has((x + 1) + ',' + y)) { c.moveTo((x + 1) * s, y * s); c.lineTo((x + 1) * s, (y + 1) * s); }
    });
    c.stroke();
  }
  const PREVIEW_EL = ['fire', 'water', 'earth', 'air'];
  // the parts of a recipe with their elements filled in (the shop and the inventory draw merged buildings from these)
  function partsFor(rc, el) {
    let n = 0;
    return rc.parts.map(([type, spec, x, y, r]) => {
      const pe = spec === '*' ? el : spec === '!' ? PREVIEW_EL[n++ % 4] : spec, sub = TYPES[type].merged ? RECIPES.find(q => q.result === type) : null;
      return { type, el: pe, x, y, r, parts: sub ? partsFor(sub, pe) : null };
    });
  }
  const BIG = { hyper: 1, prism: 1 };
  // draws building b with the context at the top left of its tiles; s = one tile in pixels
  function drawBuilding(c, b, s, t) {
    const T = TYPES[b.type], cells = rel(b), d = dims(b), p = pal(b.el), ctr = ([x, y]) => [(x + .5) * s, (y + .5) * s];
    c.fillStyle = rgba(p.glow, T.merged ? .13 : .08); cells.forEach(([x, y]) => c.fillRect(x * s + 2, y * s + 2, s - 4, s - 4));
    if (T.merged) {
      c.save(); c.strokeStyle = rgba('#ffd36b', .85); c.lineWidth = Math.max(1.5, s / 20); c.lineJoin = 'round'; outline(c, cells, s); c.restore();
      if (b.type === 'mega') {                                               // two amplifiers' worth, turned the way it faces
        c.save(); c.translate(d.w * s / 2, d.h * s / 2); c.rotate((b.r | 0) * Math.PI / 2);
        [-.5, .5].forEach(o => { c.save(); c.translate(o * s, 0); drawAmp(c, b.el, s, t); c.restore(); });
        c.restore();
      } else if (BIG[b.type]) {
        c.save(); c.translate(d.w * s / 2, d.h * s / 2);
        if (b.type === 'prism') { PREVIEW_EL.forEach((e, i) => { c.save(); c.translate((i % 2 ? .5 : -.5) * d.w * s / 2, (i < 2 ? -.5 : .5) * d.h * s / 2); drawIcon(c, 'nexus', e, s * .95, t + i); c.restore(); }); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, s * .22, 0, TAU); c.fill(); }
        else { drawIcon(c, 'nexus', b.el, s * Math.min(d.w, d.h) * .48, t); c.strokeStyle = rgba('#ffd36b', .7); c.lineWidth = Math.max(1.5, s / 18); c.setLineDash([s * .15, s * .2]); c.rotate(-t * .3); c.beginPath(); c.arc(0, 0, s * Math.min(d.w, d.h) * .46, 0, TAU); c.stroke(); }
        c.restore();
      } else {
        (b.parts || []).forEach(q => { c.save(); c.translate(q.x * s, q.y * s); drawBuilding(c, { type: q.type, el: q.el, r: q.r, cells: q.cells, parts: q.parts }, s, t); c.restore(); });
        c.save(); c.strokeStyle = rgba('#ffd36b', .85); c.lineWidth = Math.max(1.5, s / 20); outline(c, cells, s); c.restore();
      }
      return;
    }
    if (b.type === 'amp') { c.save(); c.translate(d.w * s / 2, d.h * s / 2); c.rotate((b.r | 0) * Math.PI / 2); drawAmp(c, b.el, s, t); c.restore(); return; }
    if (b.type === 'nexus' || b.type === 'foundry') { c.save(); c.translate(d.w * s / 2, d.h * s / 2); drawIcon(c, b.type, b.el, s * .95, t); c.restore(); return; }
    if (b.type === 'spring') {                                               // a cross: the pool in the middle, a basin on each arm
      cells.forEach((q, i) => { const [x, y] = ctr(q); c.save(); c.translate(x, y); if (i === T.focus) drawIcon(c, 'spring', b.el, s * 1.25, t); else { c.fillStyle = rgba(p.glow, .22); c.beginPath(); c.ellipse(0, 0, s * .3, s * .17, 0, 0, TAU); c.fill(); c.strokeStyle = rgba(p.glow, .6); c.lineWidth = Math.max(1, s / 28); c.stroke(); } c.restore(); });
      return;
    }
    if (b.type === 'totem') {                                                // a T: the pole is the middle, the ends glow
      cells.forEach((q, i) => { const [x, y] = ctr(q); c.save(); c.translate(x, y); if (i === T.focus) drawIcon(c, 'totem', b.el, s * 1.05, t); else { const on = T.ends.indexOf(i) >= 0, pu = .5 + .5 * Math.sin(t * 2.5 + i); c.fillStyle = rgba(p.glow, on ? .35 + .3 * pu : .2); c.beginPath(); c.arc(0, 0, s * (on ? .16 : .11), 0, TAU); c.fill(); if (on) { c.strokeStyle = rgba(p.glow, .5); c.lineWidth = Math.max(1, s / 26); c.beginPath(); c.arc(0, 0, s * .26, 0, TAU); c.stroke(); } } c.restore(); });
      c.save(); c.strokeStyle = rgba(p.glow, .35); c.lineWidth = Math.max(1, s / 24); outline(c, cells, s); c.restore();
      return;
    }
    if (T.ring) {                                                            // a ring of cut stone; sealed, the hole shines
      const full = !!b.sealed, n = T.w, k = n - 2, inHole = ([x, y]) => x > 0 && x < n - 1 && y > 0 && y < n - 1;
      c.save(); cells.forEach(([x, y]) => { c.fillStyle = '#0b1020'; c.fillRect(x * s + 3, y * s + 3, s - 6, s - 6); c.strokeStyle = rgba(NEUTRAL.glow, .45); c.lineWidth = Math.max(1, s / 28); c.strokeRect(x * s + 3, y * s + 3, s - 6, s - 6); });
      c.strokeStyle = rgba('#ffffff', .8); c.lineWidth = Math.max(1.5, s / 18); outline(c, cells.filter(q => !inHole(q)), s); c.restore();
      c.save(); c.translate(n * s / 2, n * s / 2); const pu = .5 + .5 * Math.sin(t * 2);
      c.strokeStyle = full ? rgba('#ffd36b', .5 + .4 * pu) : rgba('#ffffff', .35); c.lineWidth = Math.max(1.5, s / 18); c.setLineDash(full ? [] : [s * .12, s * .12]); c.strokeRect(-k * s / 2 + 3, -k * s / 2 + 3, k * s - 6, k * s - 6); c.restore();
      return;
    }
    cells.forEach((q, i) => { const [x, y] = ctr(q); c.save(); c.translate(x, y); drawIcon(c, b.type, b.el, s, t); c.restore(); });
  }
  const iconCache = {};
  function iconUrl(type, el) {
    const key = type + el; if (iconCache[key]) return iconCache[key];
    const cv = document.createElement('canvas'); cv.width = cv.height = 96;
    const c = cv.getContext('2d'), T = TYPES[type], rc = T.merged ? RECIPES.find(r => r.result === type) : null;
    const b = { type, el, r: 0, sealed: false, parts: rc ? partsFor(rc, el) : null }, d = dims(b), s = 84 / Math.max(d.w, d.h);
    c.translate(48 - d.w * s / 2, 48 - d.h * s / 2); drawBuilding(c, b, s, 0);
    return (iconCache[key] = cv.toDataURL());
  }

  // ---------------------------------------------------------------- the camera
  const cv = $('bm-cv'), ctx = cv.getContext('2d'), TS = 56;
  let W = 0, H = 0, dpr = 1, zoom = 1, ox = 0, oy = 0, T = 0, fitted = false;
  const visArea = () => {                                                       // the part of the page not covered by the panels
    const narrow = matchMedia('(max-width: 860px)').matches;
    return narrow ? { x0: 0, y0: 80, x1: W, y1: H * .56 - 150 } : { x0: 120, y0: 70, x1: W - 330, y1: H - 150 };
  };
  function fit(onlyFirst) {
    dpr = Math.min(2, devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (w !== W || h !== H) { W = w; H = h; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    if (onlyFirst && fitted) return;
    fitted = true;
    const a = visArea(), gw = B().cols * TS, gh = B().rows * TS;
    zoom = clamp(Math.min((a.x1 - a.x0) / gw, (a.y1 - a.y0) / gh) * .92, .35, 1.6);
    ox = (a.x0 + a.x1) / 2 - gw * zoom / 2; oy = (a.y0 + a.y1) / 2 - gh * zoom / 2;
  }
  addEventListener('resize', () => { if (FE.view === 4) fit(); });
  const toTile = (sx, sy) => [Math.floor((sx - ox) / zoom / TS), Math.floor((sy - oy) / zoom / TS)];
  function zoomAt(f, sx, sy) {
    const z2 = clamp(zoom * f, .3, 2.4); f = z2 / zoom;
    ox = sx - (sx - ox) * f; oy = sy - (sy - oy) * f; zoom = z2;
  }
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (e.shiftKey) { ox -= e.deltaY; return; }
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { ox -= e.deltaX; return; }      // a sideways swipe on a trackpad pans
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), sx, sy);
  }, { passive: false });
  $('bm-zin').addEventListener('click', () => zoomAt(1.25, W / 2, H / 2));
  $('bm-zout').addEventListener('click', () => zoomAt(.8, W / 2, H / 2));
  $('bm-zfit').addEventListener('click', () => fit());

  // ---------------------------------------------------------------- placing, moving, picking up
  const at = (x, y, skip) => placed().find(b => b !== skip && rel(b).some(([dx, dy]) => b.x + dx === x && b.y + dy === y));
  function fits(b, x, y) {
    const d = dims(b);
    if (x < 0 || y < 0 || x + d.w > B().cols || y + d.h > B().rows) return false;
    return cellsOf(b, x, y).every(([cx, cy]) => !at(cx, cy, b));
  }
  function place(b, x, y) { if (!fits(b, x, y)) return false; b.x = x; b.y = y; b.on = true; changed(); FE.render(); if (FE.sfx) FE.sfx('build'); return true; }
  // turning (the amplifier, the totem): while you hold one, R turns it; on a placed one, the Turn button; with neither, R (and the button on the left)
  // turns the turnable buildings waiting in the inventory
  function turnKey() {
    if (drag) { drag.b.r = ((drag.b.r | 0) + 1) % 4; ghost.style.transform = `rotate(${drag.b.r * 90}deg)`; return; }
    if (sel && TYPES[sel.type].turn) { turnPlaced(sel); return; }
    B().list.forEach(b => { if (!b.on && TYPES[b.type].turn) b.r = ((b.r | 0) + 1) % 4; });
    invSig = ''; renderPage();
  }
  function turnPlaced(b) {
    const was = b.r | 0; b.r = (was + 1) % 4;
    if (!fits(b, b.x, b.y)) { b.r = was; if (FE.toast) FE.toast('There is no room to turn it here.', 1800); return; }
    changed(); popSig = ''; FE.render();
  }
  $('bm-rot').addEventListener('click', turnKey);
  function retrieve(b) { b.on = false; changed(); closePop(); FE.render(); }
  function freeSpot(b) {                                                        // the free spot nearest the middle (for the free nexus)
    const d0 = dims(b), cx = (B().cols - d0.w) / 2, cy = (B().rows - d0.h) / 2; let best = null, bd = Infinity;
    for (let y = 0; y < B().rows; y++) for (let x = 0; x < B().cols; x++) if (fits(b, x, y)) { const d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; best = [x, y]; } }
    return best;
  }

  // a drag: from the inventory (b is not placed yet) or from the map (b is placed; it is lifted until dropped)
  let drag = null, pan = null, sel = null, hoverB = null, mouse = null;
  const ghost = document.createElement('img'); ghost.className = 'bm-ghost'; ghost.hidden = true; document.body.appendChild(ghost);
  function startDrag(b, e, fromInv) {
    drag = { b, fromInv, was: b.on ? [b.x, b.y] : null, wasR: b.r | 0, moved: false, x0: e.clientX, y0: e.clientY };
    ghost.src = iconUrl(b.type, b.el); ghost.style.transform = `rotate(${(b.r | 0) * 90}deg)`; ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
    closePop();
  }
  function moveDrag(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) { drag.moved = true; ghost.hidden = false; }
    ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
    const r = cv.getBoundingClientRect(); mouse = [e.clientX - r.left, e.clientY - r.top];
  }
  function endDrag(e) {
    const d = drag; drag = null; ghost.hidden = true;
    if (!d) return;
    if (!d.moved) { if (!d.fromInv) openPop(d.b); return; }
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, over = document.elementFromPoint(e.clientX, e.clientY);
    if (over && over.closest && over.closest('.bm-inv') && !d.fromInv) { retrieve(d.b); return; }       // dropped back on the inventory
    if (over !== cv) return;
    const dd = dims(d.b), [tx, ty] = toTile(sx - (dd.w - 1) * TS * zoom / 2, sy - (dd.h - 1) * TS * zoom / 2);
    if (!place(d.b, tx, ty)) { if (d.wasR != null) d.b.r = d.wasR; if (FE.toast) FE.toast('That spot is taken, or off the map.', 1800); }
  }
  addEventListener('pointermove', e => { if (drag) moveDrag(e); else if (pan) { ox = pan.ox + e.clientX - pan.x; oy = pan.oy + e.clientY - pan.y; if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > 4) pan.moved = true; } });
  addEventListener('pointerup', e => {
    if (drag) endDrag(e);
    if (pan) { cv.classList.remove('pan'); if (!pan.moved) closePop(); pan = null; }
  });
  addEventListener('pointercancel', () => { drag = null; pan = null; ghost.hidden = true; cv.classList.remove('pan'); });
  cv.addEventListener('pointerdown', e => {
    if (e.button) return;
    const r = cv.getBoundingClientRect(), [tx, ty] = toTile(e.clientX - r.left, e.clientY - r.top), b = at(tx, ty);
    if (b) { startDrag(b, e, false); return; }
    pan = { x: e.clientX, y: e.clientY, ox, oy, moved: false }; cv.classList.add('pan');
  });
  cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); mouse = [e.clientX - r.left, e.clientY - r.top]; const [tx, ty] = toTile(mouse[0], mouse[1]); hoverB = at(tx, ty) || null; });
  cv.addEventListener('pointerleave', () => { hoverB = null; if (!drag) mouse = null; });
  if (FE.tip) FE.tip(cv, () => {
    if (drag || pan || sel || !hoverB) return '';
    const b = hoverB, t = TYPES[b.type];
    return `<b>${label(b)}</b>${t.text}<br><span class="t-dim">Click for more. Drag to move it.</span>`;
  }, 'top');

  // ---------------------------------------------------------------- the pop-up on a placed building
  const pop = $('bm-pop');
  function closePop() { sel = null; pop.hidden = true; }
  const partners = b => E().links.filter(l => l.a === b);                        // the links of this building's own synergy
  const nameOf = b => b.type === 'nexus' ? `${b.el} nexus` : TYPES[b.type].name;
  function popHtml(b) {
    const t = TYPES[b.type], sy = SYN[t.syn], mine = partners(b), e = E();
    let h = `<h5>${label(b)}</h5><p>${t.text}</p>`;
    if (ELNEX[b.type]) {
      const lv = B().nexus[b.el], can = FE.restore && FE.restore.nexusUp(), n = e.rank[b.id];
      h += `<p>${b.type === 'nexus' && n ? `The ${n + 1}${['th', 'st', 'nd', 'rd'][n + 1 < 4 ? n + 1 : 0]} ${b.el} nexus makes ${Math.round(Math.pow(NEXUS_DIM, n) * 100)}% of the first. ` : ''}${FE.fmt(nexusRate(b))} essence a second. Level ${lv} of ${NEXUS_MAX}: synergies of ${b.el} buildings ×${lvAmp(b.el).toFixed(1)}.</p>`;
      if (lv < NEXUS_MAX && !can) h += '<p>Upgrades open when the world reaches restoration Tier 3 (research any golem).</p>';
    } else if (FLATESS[b.type]) h += `<p>${FE.fmt(nexusRate(b))} essence a second.</p>`;
    const nb = e.amp[b.id] || 0, nt = e.tot[b.id] || 0;
    if (nb) h += `<p class="good">Amplified by ${nb} amplifier${nb === 1 ? '' : 's'}: ×${(e.boost(b) / (nt || 1)).toFixed(2)}.</p>`;
    if (nt) h += `<p class="good">Resonance: ${nt} neutral buildings share a totem: ×${nt}.</p>`;
    if (t.ring) {
      const f = e.frames[b.id] || {};
      h += b.sealed ? `<p class="good">Sealed: ${(b.inner || []).map(q => nameOf(q)).join(', ')} work as one, ×${t.mult}.</p>`
        : f.ready ? '<p class="good">The hole is full. Seal it: what is inside becomes part of this neutral building.</p>' : '<p>The 2 × 2 hole must be completely filled with whole buildings.</p>';
    }
    if (b.type === 'amp' || b.type === 'mega') { const ls = e.ampLinks.filter(x => x.a === b); h += `<p>${ls.length ? `Boosting the ${ls.map(l => nameOf(l.t)).join(' and the ')} in front of it${ls.some(l => l.t.type === 'amp' || l.t.type === 'mega') ? ', and so what it points to' : ''}.` : 'Nothing stands in front of it.'}</p>`; }
    else if (sy) h += `<p>Synergy, <b class="syn-k" data-syn="${t.syn}">${sy.name}</b>: ${sy.text}</p>`
      + (b.type === 'totem' || t.ring ? '' : mine.length ? `<p class="good">Now: touching ${mine.map(l => nameOf(l.b)).join(', ')}.</p>` : '<p>No synergy yet: nothing it works with touches it.</p>');
    h += '<div class="btns">';
    if (ELNEX[b.type] && B().nexus[b.el] < NEXUS_MAX) { const lv = B().nexus[b.el], ok = FE.restore && FE.restore.nexusUp(); h += `<button type="button" data-a="up" ${!ok || B().essence < NEXUS_UP[lv] ? 'disabled' : ''}>Upgrade: ${FE.fmt(NEXUS_UP[lv])} essence</button>`; }
    if (t.ring && !b.sealed) h += `<button type="button" data-a="seal" ${(e.frames[b.id] || {}).ready ? '' : 'disabled'}>Seal</button>`;
    if (t.ring && b.sealed) h += '<button type="button" data-a="unseal">Break the seal</button>';
    if (t.turn) h += '<button type="button" data-a="turn">Turn</button>';
    { const g = sellPlan(b).gain; h += `<button type="button" data-a="take">Take into inventory</button><button type="button" data-a="sell" ${canSell(b) ? '' : 'disabled'}>${canSell(b) ? `Sell: +${FE.fmt(g)} essence` : 'Last nexus: keep'}</button><button type="button" data-a="close">Close</button></div>`; }
    return h;
  }
  let popSig = '';
  function openPop(b) { sel = b; popSig = ''; pop.hidden = false; renderPop(); }
  function renderPop() {
    if (!sel) return;
    if (!sel.on) { closePop(); return; }
    const h = popHtml(sel); if (h !== popSig) { popSig = h; pop.innerHTML = h; }
    const n = dims(sel).w, x = ox + (sel.x + n) * TS * zoom + 10, y = oy + sel.y * TS * zoom;
    pop.style.left = clamp(x + 270 > W - 320 ? ox + sel.x * TS * zoom - 270 : x, 8, W - 270) + 'px';
    pop.style.top = clamp(y, 60, H - pop.offsetHeight - 150) + 'px';
  }
  pop.addEventListener('click', e => {
    const bt = e.target.closest('button'), a = bt && !bt.disabled && bt.dataset.a; if (!a || !sel) return;
    const b = sel;
    if (a === 'take') retrieve(b);
    else if (a === 'sell') sell(b);
    else if (a === 'turn') turnPlaced(b);
    else if (a === 'close') closePop();
    else if (a === 'up') upgradeNexus(b.el);
    else if (a === 'seal') sealFrame(b);
    else if (a === 'unseal') unsealFrame(b);
  });

  // ---------------------------------------------------------------- selling: a building gives back 60% of what its purchase cost
  const REFUND = .6;
  function sellPlan(b) {
    const bought = Object.assign({}, B().bought), nx = Object.assign({}, B().nx), out = { gain: 0, bought, nx }, cheap = FE.has('bcheap') ? .85 : 1;
    const one = q => {
      const T = TYPES[q.type];
      if (q.type === 'nexus') { if ((nx[q.el] || 0) > 1) { out.gain += Math.floor(REFUND * NEXUS_MORE.cost * Math.pow(NEXUS_MORE.grow, nx[q.el] - 2) * cheap); nx[q.el]--; } return; }
      if (T.merged) { (q.parts || []).forEach(one); return; }
      if (T.cost && (bought[q.type] || 0) > 0) { bought[q.type]--; out.gain += Math.floor(REFUND * T.cost * Math.pow(T.grow, bought[q.type]) * cheap); }
      if (T.fixed) RECIPES.find(r => r.result === q.type).parts.forEach(pt => one({ type: pt[0], el: 'neutral' }));
      if (T.ring) (q.inner || []).forEach(one);
    };
    one(b);
    return out;
  }
  const canSell = b => !(b.type === 'nexus' && (B().nx[b.el] || 0) <= 1);          // the last nexus of an element stays: it keeps the element open
  function sell(b) {
    if (!canSell(b)) return;
    const pl = sellPlan(b), i = B().list.indexOf(b); if (i < 0) return;
    B().list.splice(i, 1); B().bought = pl.bought; B().nx = pl.nx; B().essence += pl.gain;
    closePop(); changed(); invSig = ''; popSig = '';
    if (FE.toast) FE.toast(`Sold the ${label(b)}${pl.gain ? `: +${FE.fmt(pl.gain)} essence` : ''}.`, 2600);
    if (FE.sfx) FE.sfx('build');
    FE.render();
  }

  // ---------------------------------------------------------------- the vault ring: sealing and breaking the seal
  function sealFrame(f) {
    const fr = E().frames[f.id]; if (!fr || !fr.ready) return;
    f.inner = fr.inner.map(b => ({ type: b.type, el: b.el, r: b.r | 0, cells: b.cells, parts: b.parts, ix: b.x - f.x, iy: b.y - f.y }));
    fr.inner.forEach(b => B().list.splice(B().list.indexOf(b), 1));
    f.sealed = true; changed(); popSig = '';
    if (FE.toast) FE.toast('The vault is sealed. Everything inside is one neutral building now, and works 1.5 times as well.', 4200);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  function unsealFrame(f) {                                                     // the buildings go back to the inventory
    (f.inner || []).forEach(q => B().list.push({ id: B().nextId++, type: q.type, el: q.el, x: 0, y: 0, r: q.r | 0, on: false, cells: q.cells, parts: q.parts }));
    f.inner = []; f.sealed = false; changed(); popSig = ''; invSig = '';
    if (FE.toast) FE.toast('The seal is broken. The buildings are back in your inventory.', 3600);
    FE.render();
  }

  // ---------------------------------------------------------------- merging: a formation that matches a blueprint you own
  const mp = $('bm-merge'), declined = new Set();
  let mKey = '';
  const bounds = cells => ({ x0: Math.min(...cells.map(q => q[0])), y0: Math.min(...cells.map(q => q[1])), x1: Math.max(...cells.map(q => q[0])) + 1, y1: Math.max(...cells.map(q => q[1])) + 1 });
  function doMerge(m) {
    const rc = m.recipe, bb = bounds(m.cells), T = TYPES[rc.result];
    if (T.fixed) {                                                               // a bigger vault ring: its own shape, in the middle of the square the four rings made
      m.parts.forEach(p => { const i = B().list.indexOf(p); if (i >= 0) B().list.splice(i, 1); });
      B().list.push({ id: B().nextId++, type: rc.result, el: 'neutral', x: bb.x0 + Math.floor((bb.x1 - bb.x0 - T.w) / 2), y: bb.y0 + Math.floor((bb.y1 - bb.y0 - T.h) / 2), r: 0, on: true });
      changed(); closePop(); mKey = ''; declined.clear();
      if (FE.restore) FE.restore.onBuild(1);
      if (FE.toast) FE.toast(`The rings merge into the ${T.name}.`, 4200);
      if (FE.sfx) FE.sfx('discover');
      FE.render(); return;
    }
    const parts = m.parts.map(p => ({ type: p.type, el: p.el, x: p.x - bb.x0, y: p.y - bb.y0, r: p.r | 0, cells: p.cells, parts: p.parts }));
    m.parts.forEach(p => { const i = B().list.indexOf(p); if (i >= 0) B().list.splice(i, 1); });
    B().list.push({ id: B().nextId++, type: rc.result, el: m.el, x: bb.x0, y: bb.y0, r: T.turn ? m.r | 0 : 0, on: true, cells: norm(m.cells), parts });
    changed(); closePop(); mKey = ''; declined.clear();
    if (FE.restore) FE.restore.onBuild(1);
    if (FE.toast) FE.toast(`The buildings merge into the ${T.name}.`, 4200);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  function renderMerge() {
    const e = E(), m = !drag && !sel ? e.merges.find(x => !declined.has(x.key)) : null;
    if (!m) { mp.hidden = true; mKey = ''; return; }
    mp.hidden = false;
    if (mKey !== m.key) {
      mKey = m.key; const T = TYPES[m.recipe.result];
      mp.innerHTML = `<h5>Merge into the ${T.name}?</h5><p>${T.fixed ? `Four rings become one ${T.w} × ${T.h} ring with a ${T.w - 2} × ${T.h - 2} hole.` : `${m.parts.length} buildings become one, on the ${m.cells.length} tiles they cover. They stop working with each other: it is one building.`}</p><div class="btns"><button type="button" data-a="merge">Merge</button><button type="button" data-a="later">Not now</button></div>`;
    }
    const bb = bounds(m.cells), x = ox + bb.x1 * TS * zoom + 10, y = oy + bb.y0 * TS * zoom;
    mp.style.left = clamp(x + 270 > W - 320 ? ox + bb.x0 * TS * zoom - 270 : x, 8, W - 270) + 'px';
    mp.style.top = clamp(y, 60, H - mp.offsetHeight - 150) + 'px';
  }
  mp.addEventListener('click', e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a) return;
    const m = E().merges.find(x => x.key === mKey); if (!m) return;
    if (a === 'merge') doMerge(m); else { declined.add(m.key); renderMerge(); }
  });

  // ---------------------------------------------------------------- buying
  function addBuilding(type, el, on) {
    const b = { id: B().nextId++, type, el, x: 0, y: 0, r: 0, on: false };
    B().list.push(b);
    if (on) { const s = freeSpot(b); if (s) { b.x = s[0]; b.y = s[1]; b.on = true; } }
    changed();
    return b;
  }
  function buy(type, n) {
    const el = TYPES[type].el;
    if (!elOpen(el) || !tierOpen(TYPES[type].tier)) return;
    let got = 0;
    for (let i = 0; i < (n || 1); i++) {
      const c = priceOf(type); if (B().essence < c) break;
      B().essence -= c; B().bought[type] = (B().bought[type] || 0) + 1; addBuilding(type, el, false); got++;
    }
    if (got) { if (FE.restore) FE.restore.onBuild(got); if (FE.sfx) FE.sfx('build'); FE.render(); }   // restoration Tier 3: 1-5% each
  }
  function buyNexus(el) {
    if (B().nexus[el]) { buyMoreNexus(el); return; }
    const c = NEXUS_COST[nexusCount()]; if (B().essence < c) return;
    B().essence -= c; B().nexus[el] = 1; B().nx[el] = 1; addBuilding('nexus', el, false);
    FE.toast(`The ${el} nexus is yours. ${cap1(el)} is open on layer 1, and so are the ${el} buildings. Drag the nexus from the inventory onto the map: it only makes essence there.`, 7000);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  function buyMoreNexus(el) {                                                    // another nexus of an element you own: cheap, but it makes less
    const c = moreCost(el); if (!B().nexus[el] || B().essence < c) return;
    B().essence -= c; B().nx[el] = (B().nx[el] || 1) + 1; addBuilding('nexus', el, false);
    if (FE.restore) FE.restore.onBuild(1);
    if (FE.sfx) FE.sfx('build');
    FE.render();
  }
  function upgradeNexus(el) {
    const lv = B().nexus[el], c = NEXUS_UP[lv];
    if (!lv || lv >= NEXUS_MAX || !(FE.restore && FE.restore.nexusUp()) || B().essence < c) return;
    B().essence -= c; B().nexus[el]++; changed(); popSig = '';
    if (FE.restore) FE.restore.onBuild(1);                                      // restoration Tier 3: 1-5%
    FE.toast(`The ${el} nexus is now level ${B().nexus[el]}: more essence, and every ${el} synergy is stronger.`, 5000);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  const expandCost = () => Math.ceil(EXPAND.cost * Math.pow(EXPAND.grow, B().expands) * (FE.has('bland') ? .5 : 1));
  function expand() {
    const c = expandCost();
    if (B().cols >= EXPAND.max || B().essence < c) return;
    B().essence -= c; B().expands++; B().cols = Math.min(EXPAND.max, B().cols + EXPAND.add); B().rows = Math.min(EXPAND.max, B().rows + EXPAND.add);
    changed(); FE.render();
  }

  // ---------------------------------------------------------------- the shop: square frames, two to a row, in collapsible tiers
  // The frames are made once and then only changed in place, so a frame is never replaced between the mouse going down on it
  // and coming up (the essence changes all the time).
  const side = $('bm-side'), shop = $('bm-shop'), inv = $('bm-inv');
  let bulk = 1, invSig = '', synSig = '';
  const frames = {};
  TIERS.forEach(tr => {
    const sec = document.createElement('section'); sec.className = 'bm-tier'; sec.dataset.tier = tr.n;
    sec.innerHTML = `<button type="button" class="bm-th" data-a="tier" aria-expanded="true"><span class="car">&#9662;</span>${tr.name}<small>${tr.sub}</small></button><div class="bm-grid"></div>`;
    shop.appendChild(sec);
    SHOP.filter(s => s.tier === tr.n).forEach(s => {
      const f = document.createElement('button'); f.type = 'button'; f.className = 'bm-fr'; f.dataset.id = s.id; f.dataset.a = 'buy';
      f.style.setProperty('--c', pal(s.el).glow);
      f.innerHTML = `<span class="bm-sq"><img src="${iconUrl(s.type, s.el)}" alt=""><i></i><span class="lock" hidden>locked</span></span><span class="bm-cap"><span class="cost"></span><span class="el">${s.el}</span></span>`;
      f.setAttribute('aria-label', s.type === 'nexus' ? `${s.el} nexus` : TYPES[s.type].name);
      sec.querySelector('.bm-grid').appendChild(f);
      frames[s.id] = { f, s, cost: f.querySelector('.cost'), n: f.querySelector('i'), lock: f.querySelector('.lock') };
    });
  });
  const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const tog = (el, c, on) => { if (el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
  // what a frame says and does right now: { cost (the caption), can (a click would buy), locked, done, owned }
  function frameState(s) {
    const owned = B().list.filter(b => b.type === s.type && (s.type !== 'nexus' || b.el === s.el)).length;
    if (!tierOpen(TYPES[s.type].tier)) return { cost: `restoration tier ${tierNeed(TYPES[s.type].tier)}`, locked: true, lockText: `restoration ${tierNeed(TYPES[s.type].tier)}`, owned };
    if (s.recipe) return bpHas(s.recipe.id) ? { cost: 'merge to make', done: true, owned } : { cost: 'blueprint needed', locked: true, lockText: 'blueprint', owned };
    if (s.type === 'nexus') {
      if (!B().nexus[s.el]) { const c = NEXUS_COST[nexusCount()]; return { cost: `${FE.fmt(c)} essence`, can: B().essence >= c, owned: 0 }; }
      const c = moreCost(s.el); return { cost: `${FE.fmt(c)} essence`, can: B().essence >= c, owned };
    }
    const c = priceOf(s.type), locked = !elOpen(s.el), k = TYPES[s.type].bulk && bulk > 1 ? ` (×${bulk})` : '';
    return { cost: `${FE.fmt(c)} essence${k}`, can: !locked && B().essence >= c, locked, lockText: 'locked', owned };
  }
  function renderShop() {
    put($('bm-ess'), `${FE.fmt(B().essence)} essence`);
    put($('bm-rate'), `+${FE.fmt(essRate())} a second`);
    put($('bm-bulk'), `buy ×${bulk}`);
    shop.querySelectorAll('.bm-tier').forEach(sec => { const shut = !!B().fold[sec.dataset.tier]; tog(sec, 'shut', shut); const h = sec.querySelector('.bm-th'); if (h.getAttribute('aria-expanded') !== String(!shut)) h.setAttribute('aria-expanded', String(!shut)); });
    for (const id in frames) {
      const fr = frames[id], st = frameState(fr.s);
      put(fr.cost, st.cost); put(fr.n, st.owned ? `×${st.owned}` : '');
      tog(fr.f, 'locked', st.locked); tog(fr.f, 'poor', !st.can && !st.locked && !st.done); tog(fr.f, 'done', !!st.done);
      if (fr.lock.hidden !== !st.locked) fr.lock.hidden = !st.locked;
      if (st.locked) put(fr.lock, st.lockText);
    }
    const s = B(), full = s.cols >= EXPAND.max, ec = expandCost(), xb = $('bm-expand');
    put($('bm-map'), `Map: ${s.cols} × ${s.rows} tiles`);
    xb.hidden = full; put(xb, `expand: ${FE.fmt(ec)}`); xb.disabled = s.essence < ec;
    // the synergies at the bottom: the ones you have first
    const syn = E().syn, keys = Object.keys(SYN).sort((a, b) => (syn[b] ? 1 : 0) - (syn[a] ? 1 : 0));
    const h = keys.map(k => `<div class="bm-syn ${syn[k] ? 'on' : ''}"><b class="syn-k" data-syn="${k}">${SYN[k].name}</b>${syn[k] ? ` ×${syn[k]}` : ''} · ${Object.keys(TYPES).filter(t => TYPES[t].syn === k).map(t => TYPES[t].name).join(', ')}</div>`).join('');
    if (h !== synSig) { synSig = h; $('bm-syns').innerHTML = h; }
  }
  side.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'bm-bulk') bulk = bulk === 1 ? 10 : bulk === 10 ? 50 : 1;
    else if (b.id === 'bm-expand') expand();
    else if (b.dataset.a === 'tier') { const t = b.closest('.bm-tier').dataset.tier; B().fold[t] = !B().fold[t]; FE.save(); }
    else if (b.dataset.a === 'buy') {
      const s = frames[b.dataset.id].s;
      if (s.recipe) return;
      if (s.type === 'nexus') buyNexus(s.el);
      else buy(s.type, TYPES[s.type].bulk ? bulk : 1);
    }
    renderPage();
  });
  // hovering a synergy's name shows what it does and how many links it has
  const synTip = k => {
    const d = SYN[k], n = E().syn[k] || 0, of = Object.keys(TYPES).filter(t => TYPES[t].syn === k).map(t => TYPES[t].name).join(', ');
    return `<b>${d.name}</b><span class="t-dim">${of}</span><br>${d.text}<br>`
      + (n ? `<span class="t-good">Now: ${n} link${n === 1 ? '' : 's'}.</span>` : `<span class="t-dim">No links yet. ${k === 'focus' ? 'Point an amplifier at a building.' : k === 'resonance' ? 'Attach two or more neutral buildings to the ends of a totem.' : k === 'vault' ? 'Fill the hole of a vault ring and seal it.' : 'The buildings must touch: they share an edge.'}</span>`);
  };
  // a small picture of a formation: each part its own shade
  function formationHtml(rc) {
    const parts = partsFor(rc, rc.el === '*' ? 'neutral' : rc.el), grid = {}; let w = 0, h = 0;
    parts.forEach((p, pi) => { const T = TYPES[p.type]; rot(T.cells || previewCells[p.type], T.turn ? p.r : 0).forEach(([x, y]) => { grid[(x + p.x) + ',' + (y + p.y)] = [p, pi]; w = Math.max(w, x + p.x + 1); h = Math.max(h, y + p.y + 1); }); });
    let o = `<span style="display:inline-grid;grid-template-columns:repeat(${w},12px);gap:1px;margin:5px 0 2px">`;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = grid[x + ',' + y]; o += g ? `<i style="display:block;width:12px;height:12px;border-radius:3px;background:${rgba(pal(g[0].el).glow, g[1] % 2 ? .95 : .6)}"></i>` : '<i style="display:block;width:12px;height:12px"></i>'; }
    return o + '</span>';
  }
  // hovering a frame shows what the building does
  function frameTip(s) {
    const t = TYPES[s.type], st = frameState(s), sy = SYN[t.syn], size = t.merged ? '' : t.ring ? ` · ${t.w} × ${t.h} ring` : s.type === 'spring' ? ' · a cross, 3 × 3' : s.type === 'totem' ? ' · a T' : t.w === 2 && t.h === 2 ? ' · 2 × 2 tiles' : t.h === 2 ? ' · 1 × 2 tiles' : '';
    let h = `<b>${s.type === 'nexus' ? `${cap1(s.el)} Nexus` : t.name}</b><span class="t-dim">Tier ${t.tier} · ${s.el}${size}</span><br>${t.text}`;
    if (s.recipe && !tierOpen(t.tier)) return h + `<br><span class="t-bad">Opens when the world is restored to Tier ${tierNeed(t.tier)}.</span>`;
    if (s.recipe) {
      h += `<br><span class="t-gold">Formation:</span> ${s.recipe.note}<br>${formationHtml(s.recipe)}<br>`
        + (bpHas(s.recipe.id) ? '<span class="t-good">Blueprint owned. Build the formation on the map and the game offers to merge it.</span>' : `<span class="t-bad">Blueprint needed: buy it in the Echoes tree, Blueprints section (${s.recipe.cost} echoes).</span>`);
      return h;
    }
    if (sy) h += `<br><span class="t-gold">Synergy, ${sy.name}:</span> ${sy.text}`;
    if (s.type === 'nexus') {
      const lv = B().nexus[s.el];
      if (!lv) h += `<br><span class="t-dim">Opens ${s.el} on layer 1, and the ${s.el} buildings. Each element you open makes the next one cost more.</span>`;
      else h += `<br><span class="t-dim">Click to buy another ${s.el} nexus. Each one makes ${Math.round(NEXUS_DIM * 100)}% of the one before it. Level ${lv}: upgrade it from its pop-up on the map${FE.restore && FE.restore.nexusUp() ? '' : ' (opens at restoration Tier 3)'}.</span>`;
    } else if (st.locked && !tierOpen(t.tier)) h += `<br><span class="t-bad">Opens when the world is restored to Tier ${tierNeed(t.tier)} (the restoration page, layer 1).</span>`;
    else if (st.locked) h += `<br><span class="t-bad">Buy the ${s.el} nexus first: it opens the ${s.el} buildings.</span>`;
    else h += `<br><span class="t-dim">${st.owned ? `You own ${st.owned}. ` : ''}Click to buy${t.bulk && bulk > 1 ? ` up to ${bulk}` : ''}. It goes to the inventory: drag it onto the map.</span>`;
    return h;
  }
  if (FE.tip) FE.tip(pop, (el, t) => { const k = t.closest && t.closest('.syn-k'); return k ? synTip(k.dataset.syn) : ''; }, 'top');
  if (FE.tip) FE.tip(side, (el, t) => {
    if (!t.closest) return '';
    const sk = t.closest('.syn-k'); if (sk) return synTip(sk.dataset.syn);
    const f = t.closest('.bm-fr'); if (f) return frameTip(frames[f.dataset.id].s);
    if (t.closest('#bm-bulk')) return '<b>Buy in bulk</b>How many attunement stones or resonance totems one click buys: 1, 10 or 50 (as many as you can pay for).';
    if (t.closest('#bm-expand')) return `<b>Expand the map</b>+${EXPAND.add} tiles each way, up to ${EXPAND.max} × ${EXPAND.max}.`;
    if (t.closest('.bm-th')) return '<b>Tiers</b>Click to fold or open this tier.';
    return '';
  }, 'left');
  function invHtml() {
    const stacks = {};
    B().list.filter(b => !b.on).forEach(b => { const k = b.type + '.' + b.el + '.' + (b.sealed ? 1 : 0); (stacks[k] = stacks[k] || []).push(b); });
    const order = SHOP.map(s => s.type + '.' + s.el), keys = Object.keys(stacks).sort((x, y) => order.indexOf(x.slice(0, -2)) - order.indexOf(y.slice(0, -2)));
    return '<span class="lbl">inventory</span>' + (keys.length ? keys.map(k => {
      const [type, el, sl] = k.split('.'), n = stacks[k].length;
      return `<div class="bm-card" data-k="${k}" style="--c:${pal(el).glow}" title=""><img src="${iconUrl(type, el)}" alt="" style="transform:rotate(${(stacks[k][0].r | 0) * 90}deg)">${type === 'nexus' ? el + ' nexus' : TYPES[type].short}${sl === '1' ? ' (sealed)' : ''}${n > 1 ? `<i>×${n}</i>` : ''}</div>`;
    }).join('') : '<span class="empty">Empty. Buildings you buy wait here; drag one onto the map to place it. Drag a placed building back here to take it up.</span>');
  }
  inv.addEventListener('pointerdown', e => {
    const c = e.target.closest('.bm-card'); if (!c || e.button) return;
    const [type, el, sl] = c.dataset.k.split('.'), b = B().list.find(x => !x.on && x.type === type && x.el === el && !!x.sealed === (sl === '1'));
    if (b) { e.preventDefault(); startDrag(b, e, true); }
  });
  inv.addEventListener('contextmenu', e => {                                    // right-click a card in the inventory: sell one
    const c = e.target.closest('.bm-card'); if (!c) return; e.preventDefault();
    const [type, el, sl] = c.dataset.k.split('.'), b = B().list.find(x => !x.on && x.type === type && x.el === el && !!x.sealed === (sl === '1'));
    if (b) sell(b);
  });
  if (FE.tip) FE.tip(inv, (el, t) => { const c = t.closest && t.closest('.bm-card'); if (!c || drag) return ''; const [type, e2] = c.dataset.k.split('.'); return `<b>${label({ type, el: e2 })}</b>${TYPES[type].text}<br><span class="t-dim">Drag it onto the map. Right-click to sell it for ${FE.fmt(sellPlan({ type, el: e2, parts: B().list.find(x => !x.on && x.type === type && x.el === e2 && !!x.sealed === (c.dataset.k.split('.')[2] === '1')).parts, inner: [] }).gain)} essence.</span>`; }, 'top');

  function renderPage() {
    const e = E(), nl = e.links.length + e.ampLinks.length;
    const sub = `${placed().length} placed · ${nl} synergy link${nl === 1 ? '' : 's'}`;
    if ($('bm-sub').textContent !== sub) $('bm-sub').textContent = sub;
    renderShop();
    const ih = invHtml(); if (ih !== invSig) { invSig = ih; const sl = inv.scrollLeft; inv.innerHTML = ih; inv.scrollLeft = sl; }
    renderPop(); renderMerge();
  }

  // ---------------------------------------------------------------- one frame of the map
  function frame(now) {
    requestAnimationFrame(frame);
    if (FE.view !== 4 || document.hidden) return;
    T = now / 1000;
    if (cv.clientWidth !== W || cv.clientHeight !== H) fit(true);
    if (!W) return;
    const c = ctx, s = TS * zoom, cols = B().cols, rows = B().rows, mode = FOR.sceneMode(), e = E();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = mode === 'cave' ? '#07060a' : '#050a08'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(170,190,255,${.03 + .05 * hs(i, 3)})`; c.beginPath(); c.arc(hs(i, 1) * W, hs(i, 2) * H, 1 + 3 * hs(i, 4), 0, TAU); c.fill(); }
    c.fillStyle = mode === 'cave' ? '#141119' : '#0c1611';                      // the ground: a tile floor with a soft edge
    c.fillRect(ox, oy, cols * s, rows * s);
    c.strokeStyle = 'rgba(170,190,255,.08)'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= cols; x++) { c.moveTo(ox + x * s, oy); c.lineTo(ox + x * s, oy + rows * s); }
    for (let y = 0; y <= rows; y++) { c.moveTo(ox, oy + y * s); c.lineTo(ox + cols * s, oy + y * s); }
    c.stroke();
    c.strokeStyle = 'rgba(170,190,255,.35)'; c.lineWidth = 2; c.strokeRect(ox, oy, cols * s, rows * s);
    const ctr = b => { const d = dims(b); return [ox + (b.x + d.w / 2) * s, oy + (b.y + d.h / 2) * s]; };
    const held = b => drag && drag.moved && (b === drag.b || b.host === drag.b);
    c.lineCap = 'round';                                                          // synergy links: one line for each pair, in both colours, with a pulse
    const drawn = new Set();
    for (const l of e.links) {
      if (held(l.a) || held(l.b)) continue;
      const key = l.a.id < l.b.id ? l.a.id + '-' + l.b.id : l.b.id + '-' + l.a.id; if (drawn.has(key)) continue; drawn.add(key);
      const [x1, y1] = ctr(l.a), [x2, y2] = ctr(l.b), g = c.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, rgba(pal(l.a.el).glow, .75)); g.addColorStop(1, rgba(pal(l.b.el).glow, .75));
      c.strokeStyle = g; c.lineWidth = Math.max(1.5, 3 * zoom); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      const u = (T * .7 + (String(l.a.id).length * 7 + String(l.b.id).length + (parseInt(l.a.id) || 0)) * .13) % 1; c.fillStyle = '#fff'; c.beginPath(); c.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, Math.max(1.5, 2.5 * zoom), 0, TAU); c.fill();
    }
    const paint = (b, a) => {
      const x = ox + b.x * s, y = oy + b.y * s;
      c.save(); c.translate(x, y); c.globalAlpha = a == null ? 1 : a; drawBuilding(c, b, s, T);
      if (b === sel || b === hoverB) { c.strokeStyle = b === sel ? '#fff' : 'rgba(255,255,255,.5)'; c.lineWidth = 2; outline(c, rel(b), s); }
      c.restore();
      const w = e.boost(b);
      if (w > 1.001) { c.font = `600 ${Math.max(10, 13 * zoom)}px "Times New Roman", serif`; c.textAlign = 'left'; c.fillStyle = '#ffd36b'; c.fillText(`×${w.toFixed(2)}`, x + 5, y + 4 + Math.max(10, 13 * zoom)); }
    };
    for (const b of placed()) { if (drag && drag.b === b && drag.moved) continue; paint(b); const fs = e.frames[b.id]; if (fs && fs.ready) { const k = TYPES[b.type].w - 2; c.fillStyle = `rgba(255,211,107,${.15 + .15 * Math.sin(T * 4)})`; c.fillRect(ox + (b.x + 1) * s, oy + (b.y + 1) * s, k * s, k * s); } }
    for (const v of e.virt) if (!held(v)) paint(v);                             // buildings sealed inside a vault ring
    for (const m of e.merges) {                                                   // formations ready to merge
      c.save(); c.translate(ox, oy); c.strokeStyle = `rgba(255,211,107,${.6 + .4 * Math.sin(T * 5)})`; c.lineWidth = Math.max(2, 3 * zoom); c.fillStyle = 'rgba(255,211,107,.1)';
      m.cells.forEach(([x, y]) => c.fillRect(x * s, y * s, s, s)); outline(c, m.cells, s); c.restore();
    }
    c.lineCap = 'round';                                                          // amplifiers: a gold line to what stands in front of each
    for (const l of e.ampLinks) {
      if (held(l.a) || held(l.t)) continue;
      const [x1, y1] = ctr(l.a), [x2, y2] = ctr(l.t), u = (T * .9 + (parseInt(l.a.id) || 1) * .17) % 1;
      c.strokeStyle = 'rgba(255,211,107,.8)'; c.lineWidth = Math.max(1.5, 2.5 * zoom); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      c.fillStyle = '#ffd36b'; c.beginPath(); c.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, Math.max(2, 3 * zoom), 0, TAU); c.fill();
    }
    if (drag && drag.moved && mouse) {                                           // where the building would land
      const dd = dims(drag.b), [tx, ty] = toTile(mouse[0] - (dd.w - 1) * s / 2, mouse[1] - (dd.h - 1) * s / 2), ok = fits(drag.b, tx, ty);
      if (tx > -dd.w && ty > -dd.h && tx < cols && ty < rows) {
        c.save(); c.translate(ox + tx * s, oy + ty * s);
        c.globalAlpha = .55; drawBuilding(c, drag.b, s, T); c.globalAlpha = 1;
        c.fillStyle = ok ? 'rgba(111,227,163,.2)' : 'rgba(255,106,90,.22)'; rel(drag.b).forEach(([x, y]) => c.fillRect(x * s, y * s, s, s));
        c.strokeStyle = ok ? '#6fe3a3' : '#ff6a5a'; c.lineWidth = 2; outline(c, rel(drag.b), s); c.restore();
        if (ok) {                                                                 // the synergy links it would make there
          const ghostB = Object.assign({}, drag.b, { x: tx, y: ty, on: true }), seen = new Set(), gc = [ox + (tx + dd.w / 2) * s, oy + (ty + dd.h / 2) * s];
          c.setLineDash([4, 5]); c.lineWidth = 1.5;
          for (const l of linksOf(placed().filter(o => o !== drag.b).concat([ghostB]))) {
            if (l.a !== ghostB && l.b !== ghostB) continue;
            const o = l.a === ghostB ? l.b : l.a; if (seen.has(o)) continue; seen.add(o);
            const [x2, y2] = ctr(o); c.strokeStyle = rgba(pal(o.el).glow, .85); c.beginPath(); c.moveTo(gc[0], gc[1]); c.lineTo(x2, y2); c.stroke();
          }
          c.setLineDash([]);
        }
      }
    }
  }

  // ---------------------------------------------------------------- always running
  let lastT = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastT) / 1000, 3600); lastT = t;
    const s = FE.state; if (!s.cur) return;
    const b = B();
    if (open() && !b.given) {                                                     // the first nexus is free, on the map, when the map opens
      const el = FOR.home(); b.given = true; b.nexus[el] = Math.max(1, b.nexus[el]); b.nx[el] = Math.max(1, b.nx[el] || 0); addBuilding('nexus', el, true);
      setTimeout(() => FE.toast(`The ${FOR.vname(el, 1)} has grown, and a ${el} nexus has risen on the building map, left of this layer. It makes essence for new buildings.`, 6400), 2600);
    }
    const r = essRate() * dt; b.essence += r; b.made += r;
  }, 250);
  const oldRender = FE.render;
  FE.render = function () {
    oldRender();
    go.hidden = !open();                                                        // opens once a vessel has grown; it stays on layer 1 (and slides away with it)
    const gh = `&#9664; buildings${B().given ? ` <small style="color:#aab4d8">${FE.fmt(Math.floor(B().essence))} essence</small>` : ''}`;
    if (go._h !== gh) { go._h = gh; go.innerHTML = gh; }
    if (FE.view === 4) renderPage();
  };
  setInterval(() => { if (FE.view === 4 && !document.hidden) renderPage(); }, 400);
  requestAnimationFrame(frame);

  if (FE.tip) FE.tip(go, () => `<b>The building map</b>Essence buys buildings, and buildings that touch work together. Click, or press the left arrow.`, 'bottom');
  // TESTING ONLY: the button also gives essence (game.js defines it, and loads last: so wrap it once every script has run)
  addEventListener('DOMContentLoaded', () => {
    const tu = FE.testingUnlock;
    if (tu) FE.testingUnlock = function () { const s = FE.state; if (!s.cur || FE.collapsing || FE.combat.active) return; const r = tu.apply(this, arguments); B().essence += 2000; FE.render(); return r; };
  });

  // ---------------------------------------------------------------- the interface the rest of the game uses
  FE.bld = {
    has: type => placed().some(b => b.type === type),
    hasNexus: el => !!(FE.state.bld && FE.state.bld.nexus[el] > 0),
    nexusLvl: el => B().nexus[el] || 0,
    essence: () => B().essence,
    spend: n => { if (B().essence < n) return false; B().essence -= n; FE.render(); return true; },
    addEssence: n => { B().essence += n; },
    countFor: el => B().list.filter(b => b.el === el && b.on).length,          // read by restore.js
    synergy: () => E().syn,
    open, TYPES, SYN, RECIPES, tierOpen, tierNeed, formation: formationHtml, icon: iconUrl,
    effects: () => E(),
    refresh: () => { dirty = true; }                                            // the map changed from outside (tests)
  };
});
