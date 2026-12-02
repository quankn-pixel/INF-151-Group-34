/* forest.js - layer 1. The game opens here, with nothing cosmic in sight.
 *   fire = a bonfire, water = a puddle, air = a steam vent, earth = dirt and rocks converging into a spot.
 * The higher the vessel's tier, the larger and more intense it is. "Collapse" is called "extinguish" here: put the vessel out
 * and take its crystals (the first crystal opens layer 2, the army).
 *
 * Where it is (see sceneMode):
 *   cave    underground, from the start until the surface is won (the last layer 2 map is cleared: state.core.got)
 *   forest  the dark forest on the surface, after that
 *   star    the player chose to light their own star (state.core.path === 'forge'): the same layer, the same rules, but
 *           it looks like a star in space, and the names of the vessel, the builds, the quests and the games change with it.
 *
 * Clicking does not gather. Every click adds momentum (MOM), and momentum multiplies the passive production of the element
 * you are looking at. It drains away when you stop. The vessel itself makes a small trickle (BASE_RATE), so there is always
 * something for momentum to multiply. Each element plays a little differently (TRAITS).
 * Each element also has a pair of conversion builds: the refiner turns the element into its own gem form, and the catalyst
 * turns those gems back into much more of the element (REFINE).
 *
 * You start with one element. The others open on layer 1 when you own their elemental nexus (buildings.js, layer 2).
 *
 * The old star layer (view 1, space.js and ui.js) never opens now: the "own star" ending reskins this layer instead.
 * Internally the old numbering is kept so that nothing else has to change: view 1 = the old space page, 2 = the army,
 * 3 = combat, 4 = the buildings (left of the army), 5 = the restoration page (right of the army), and this layer is view 0.
 * This file takes over FE.goto, the wheel / swipe / arrow keys, and the layer links. Load it after ui.js and before controls.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const ease = u => u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const IDS = FE.ELEMENTS.map(e => e.id);

  // ---------------------------------------------------------------- state
  // up[build] = how many you own of each fusion level: [base, fused, fused twice, fused three times]. fu[build] = fusions made so far.
  // gems = the element's own gem form (made by the refiner, spent by the catalyst).
  const BUILDS = ['res', 'gath', 'harm', 'eng', 'ref', 'cat'];
  const blankEl = () => ({ count: 0, tier: 0, gems: 0, up: Object.fromEntries(BUILDS.map(b => [b, [0, 0, 0, 0]])), fu: Object.fromEntries(BUILDS.map(b => [b, 0])) });
  // stats: what each element has done, ever (an extinguish does not clear it). The restoration bar (restore.js) reads it.
  const blankStats = () => Object.fromEntries(IDS.map(k => [k, { buys: 0, ext: 0, best: 0, grows: 0 }]));
  const blank = () => ({ cur: null, home: null, seen: {}, els: Object.fromEntries(IDS.map(k => [k, blankEl()])), stats: blankStats(), l3: false, l3seen: false, ext: 0, buys: 0 });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { forest: blank() });
  if (!FE.state.forest) FE.state.forest = blank();
  const F = () => FE.state.forest, fe = k => F().els[k || F().cur];

  // ---------------------------------------------------------------- numbers
  // Tuned so that layer 2 (the first crystal: grow the vessel to tier 2 and put it out) takes about ten minutes of play with
  // no quests and no mini-games (they now open from buildings on layer 2). A simulation of perfect play gets there in about
  // 3 minutes while clicking and 9 minutes without a click.
  const TIER_COST = [1200, 50000, 2500000], MAX_T = 3, EXT_MIN = 2;              // what a vessel costs to grow; the lowest tier that can be extinguished
  const tierCost = t => t >= MAX_T ? null : TIER_COST[t];
  const yieldOf = t => (t >= 3 ? 3 : 1) * (FE.has('dbl') ? 2 : 1);              // crystals an extinguished vessel gives
  // the builds of this layer: [base cost, growth per buy, shown once you hold this many]. (FE.UPS is the old star layer's table.)
  const UPS = {
    res:  { base: 12,   grow: 2.1,  show: 0 },       // momentum: each one raises how far momentum can multiply production
    gath: { base: 25,   grow: 1.24, show: 10 },      // +1 per second each
    harm: { base: 300,  grow: 3,    show: 150 },     // all production +50% each
    eng:  { base: 1500, grow: 1.32, show: 700 },     // +30 per second each
    ref:  { base: 6000, grow: 1.5,  show: 3000 },    // the refiner: turns the element into gems
    cat:  { base: 9000, grow: 1.55, show: 3000, gems: true }   // the catalyst: turns gems back into much more of the element (shown once you hold a gem)
  };
  const BASE_RATE = 1;                              // the vessel itself makes this much per second, before multipliers
  // ---- momentum: every click adds `add`, it drains by `decay` a second, and full momentum multiplies production by 1 + cap ----
  // (cap grows with the momentum build: MOM_CAP + MOM_STEP per base unit, times the element's own cap)
  const MOM_CAP = 1.5, MOM_STEP = .1;
  // ---- what makes each element different ----
  //   fire   burns hot: clicks push momentum high, but it drains fast
  //   water  flows: momentum drains slowly, and its catalyst pays more for every pearl
  //   earth  is steady: everything it makes is worth more, but momentum matters less
  //   air    is quick: its builds are cheaper and its refiner works faster
  const TRAITS = {
    fire:  { add: .12, decay: .3,  cap: 1.5, prod: 1,    cost: 1,   ref: 1,   cat: 1,    text: 'Fire burns hot: clicks push momentum higher than any other element, but it drains fast.' },
    water: { add: .06, decay: .07, cap: 1,   prod: 1,    cost: 1,   ref: 1,   cat: 1.35, text: 'Water flows: momentum drains slowly, and its catalyst pays more for every pearl.' },
    earth: { add: .06, decay: .16, cap: .7,  prod: 1.35, cost: 1,   ref: 1,   cat: 1,    text: 'Earth is steady: everything it makes is worth more, but momentum matters less.' },
    air:   { add: .1,  decay: .2,  cap: 1,   prod: 1,    cost: .85, ref: 1.4, cat: 1,    text: 'Air is quick: its builds are cheaper and its refiner works faster.' }
  };
  // ---- the conversion pair: a refiner takes `take` of the element a second (times its multiplier) and makes one gem for every
  // `ratio`; a catalyst spends `use` gems a second (times the multiplier) and pays `ratio` x `gain` of the element for each one ----
  const REFINE = { take: 20, ratio: 10, use: 2, gain: 2.5 };
  const GEM = { fire: 'cinders', water: 'pearls', air: 'zephyrs', earth: 'geodes' };

  // ---- fusing builds ----
  // Buy a build FUSE_N times and those purchases fuse into one enhanced variant worth FUSE_V base units (FUSE_N alone would be 8: the
  // extra is the reward for fusing). FUSE_N enhanced variants fuse again, up to LV_MAX. Fusing sets the base count back to zero, so the
  // base build is cheap to buy again: its price rises with the count in the current batch, and by CSTEP for every fusion made so far.
  // That way a build you neglect is always the cheapest way to grow, and no build ever stops mattering.
  const FUSE_N = 8, FUSE_V = 12, CSTEP = 2, LV_MAX = 3, HARM_STEP = .5;
  const MODS = { prod: () => 1, click: () => 1, onClick() {}, onGain() {}, onBuy() {}, onFuse() {}, onGrow() {} };       // forestplay.js hooks in here
  const lvE = (b, k) => { const n = fe(k).up[b]; return n[0] + n[1] * FUSE_V + n[2] * FUSE_V * FUSE_V + n[3] * FUSE_V * FUSE_V * FUSE_V; };   // the build as a number of base units

  // which elements are open on this layer: the one you started with, and every element whose nexus you own (buildings.js)
  const home = () => F().home || F().cur;
  const unlocked = k => k === home() || !!(FE.bld && FE.bld.hasNexus(k)) || !!(FE.testingOn && FE.testingOn());
  FE.elementOpen = unlocked;

  // momentum (0 .. 1): what clicking has built up. It is not saved: it is the player's hands on the vessel right now.
  let mom = 0;
  const momCap = k => (MOM_CAP + MOM_STEP * lvE('res', k)) * TRAITS[k].cap;
  const momMult = k => k === F().cur ? 1 + mom * momCap(k) : 1;
  // what multiplies an element's production: its vessel, harmony, its trait, the echo skill, quest rewards (MODS), buildings and
  // their synergies (FE.bldMult, buildings.js), and momentum (only on the element you are looking at)
  const mult = k => Math.pow(FE.STAR_MULT, fe(k).tier) * (1 + HARM_STEP * lvE('harm', k)) * TRAITS[k].prod * (FE.has('prod') ? 2 : 1) * MODS.prod(k)
    * (FE.bldMult ? FE.bldMult(k) : 1) * momMult(k);
  const baseRate = k => BASE_RATE + lvE('gath', k) * FE.GATHER_RATE + lvE('eng', k) * FE.ENGINE_RATE;
  const rate = k => unlocked(k) ? baseRate(k) * mult(k) : 0;
  // what the conversion pair does right now, per second: { take: element in, gems: gems made, use: gems spent, out: element made }
  function flow(k) {
    const e = fe(k), m = rate(k) ? mult(k) : 0, T = TRAITS[k];
    const take = lvE('ref', k) * REFINE.take * T.ref * m, use = lvE('cat', k) * REFINE.use * m;
    return { take, gems: take / REFINE.ratio, use, out: use * REFINE.ratio * REFINE.gain * T.cat, e };
  }
  // the extra production that full momentum would add, per second (shown on the stores and read by forestplay.js)
  const clickGain = () => { const k = F().cur; return baseRate(k) * mult(k) / momMult(k) * momCap(k); };
  const upCost = b => Math.ceil(UPS[b].base * Math.pow(UPS[b].grow, fe().up[b][0]) * Math.pow(CSTEP, fe().fu[b]) * (b === 'gath' || b === 'eng' ? TRAITS[F().cur].cost : 1));
  const FNAMES = { gath: { air: ['draft', 'breeze', 'gust', 'gale'], water: ['trickle', 'brook', 'stream', 'river'], earth: ['digger', 'dig crew', 'burrow', 'deep warren'], fire: ['ember', 'ember bed', 'hearth', 'forge heart'] },
                   eng: { air: ['chimney', 'flue', 'wind tunnel', 'cyclone'], water: ['spring', 'waterwheel', 'millrace', 'reservoir'], earth: ['quarry', 'open pit', 'deep shaft', 'great mine'], fire: ['bellows', 'forge', 'furnace', 'blast furnace'] },
                   ref: { air: ['condenser', 'cold coil', 'frost still', 'sky still'], water: ['still', 'pearl bed', 'oyster reef', 'pearl deep'], earth: ['smelter', 'crucible', 'geode kiln', 'deep forge'], fire: ['kiln', 'cinder pit', 'ash furnace', 'cinder engine'] },
                   cat: { air: ['wind chime', 'chime tower', 'storm bell', 'tempest choir'], water: ['font', 'fountain', 'tide font', 'great font'], earth: ['geode press', 'stone mill', 'grinding hall', 'world press'], fire: ['crucible', 'flame altar', 'cinder heart', 'sun altar'] },
                   res: ['tending', 'practiced hand', 'steady craft', 'mastery'], harm: ['harmony', 'accord', 'communion', 'unity'] };
  // the same builds, seen from a star (the "own star" ending)
  const SNAMES = { gath: ['photon net', 'light sail', 'ray harvester', 'dyson ribbon'], eng: ['fusion cell', 'plasma engine', 'stellar forge', 'dyson shell'],
                   ref: ['plasma sieve', 'flare trap', 'corona still', 'sun sieve'], cat: ['ignition ring', 'flare engine', 'corona heart', 'sun heart'],
                   res: ['attunement', 'focus', 'resonance', 'command'], harm: ['harmony', 'accord', 'communion', 'unity'] };
  const isStar = () => !!(FE.state.core && FE.state.core.path === 'forge');
  const nm = (b, el, t) => isStar() ? SNAMES[b][t] : b === 'res' || b === 'harm' ? FNAMES[b][t] : FNAMES[b][el][t];
  const gemName = el => isStar() ? `${el} flares` : GEM[el];
  // add n base units of a build, fusing whatever is full; returns the level of the highest fusion made (0 = none)
  function addUnits(b, n) {
    const e = fe(), u = e.up[b]; let hi = 0;
    u[0] += n;
    for (let t = 0; t < LV_MAX; t++) while (u[t] >= FUSE_N) { u[t] -= FUSE_N; u[t + 1]++; e.fu[b]++; hi = Math.max(hi, t + 1); MODS.onFuse(b, t + 1); }
    return hi;
  }
  const VNAME = { fire: ['small fire', 'campfire', 'bonfire', 'roaring pyre'], water: ['puddle', 'pool', 'pond', 'spring'],
                  air: ['steam vent', 'hot vent', 'geyser', 'great geyser'], earth: ['dirt patch', 'mound', 'cairn', 'stone heap'] };
  const SVNAME = { fire: ['ember star', 'flare star', 'blaze star', 'fire nova'], water: ['tide star', 'blue star', 'deep star', 'tide nova'],
                   air: ['wisp star', 'gale star', 'storm star', 'storm nova'], earth: ['cinder dwarf', 'stone star', 'iron star', 'titan nova'] };
  const VERB = { fire: 'Feed the fire', water: 'Deepen the pool', air: 'Widen the vent', earth: 'Heap the cairn' };
  const SVERB = { fire: 'Feed the star', water: 'Swell the star', air: 'Stoke the star', earth: 'Weigh down the star' };
  const INTRO = { fire: 'The %s is dark and cold. Rake the embers.', water: 'The %s is dark. Water has pooled in a hollow.',
                  air: 'The %s is dark. Steam seeps from a crack in the cold ground.', earth: 'The %s is dark. Loose dirt and stones are creeping toward one spot.' };
  const SINTRO = 'Your new star is a faint spark in the old sky. Click it to build momentum: it shines brighter while you tend it.';
  // where this layer is: underground until the surface is won, the forest after that, a star in space on the "own star" path
  const sceneMode = () => isStar() ? 'star' : FE.state.core && FE.state.core.got ? 'forest' : 'cave';
  const place = () => sceneMode() === 'cave' ? 'cave' : 'forest';
  const vname = (el, t) => (isStar() ? SVNAME : VNAME)[el][t];
  const verb = el => (isStar() ? SVERB : VERB)[el];
  const extWord = () => isStar() ? 'collapse' : 'extinguish';
  // The old star layer (view 1) never opens any more: the "own star" ending reskins this layer instead (see sceneMode).
  const gone = () => false;
  const l3Open = () => false;
  FE.forestLayer3Open = l3Open; FE.forestGone = gone;
  const busy = () => FE.collapsing || FE.modalOpen;

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageF{display:grid;grid-template-rows:auto minmax(0,1fr);padding:30px 24px 48px;background:#02030a;color:#e9eefc}
#pageF[data-el="air"]{--c:var(--air-ink)}#pageF[data-el="water"]{--c:var(--water-ink)}#pageF[data-el="earth"]{--c:var(--earth-ink)}#pageF[data-el="fire"]{--c:var(--fire-ink)}
#fz-bg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#fz-btn{position:absolute;left:50%;top:60%;transform:translate(-50%,-50%);padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#fz-btn:focus-visible{outline:2px solid #fff;outline-offset:3px}
#fz-cond{position:absolute;left:50%;top:80%;transform:translateX(-50%);width:min(440px,var(--free,440px));text-align:center;z-index:2;pointer-events:auto}
.fz-bar{height:5px;border:1px solid var(--c,#fff);margin:6px 0 10px;overflow:hidden}.fz-bar>i{display:block;height:100%;width:0;background:var(--c,#fff);transition:width .2s ease}
#fz-info{font-size:.875em;color:#aab4d8;font-variant-numeric:tabular-nums}
#pageF .game-title{color:var(--c,#e9eefc);text-shadow:0 0 18px rgba(0,0,0,.8),0 0 22px color-mix(in srgb,var(--c,#fff) 45%,transparent)}#pageF .goal{color:#b8c2e2;text-shadow:0 0 10px rgba(0,0,0,.9)}#pageF .goal.ready{color:#fff}
#pageF .tab,#pageF .box,#pageF .upgrades,#pageF .store{background:rgba(8,11,20,.88)}#pageF .card{background:rgba(8,11,20,.9)}
#pages:not(.nf) #nav-up{display:none!important}#pages.nf #pageF{display:none}
#pages:not(.nf)[data-view="0"] #page2{transform:translateY(-100%)}#pages:not(.nf)[data-view="0"] #page1{transform:translateY(-200%)}
#pages:not(.nf)[data-view="2"] #pageF{transform:translateY(100%)}#pages:not(.nf)[data-view="2"] #page1{transform:translateY(-100%)}
#pages:not(.nf)[data-view="1"] #pageF{transform:translateY(200%)}#pages:not(.nf)[data-view="1"] #page2{transform:translateY(100%)}#pages:not(.nf)[data-view="1"] #page1{transform:none}
#pages:not(.nf)[data-view="3"] #pageF{transform:translateY(100%)}#pages:not(.nf)[data-view="3"] #page1{transform:translateY(-100%)}
@media (max-width:860px){#pageF{overflow-y:auto;grid-template-rows:auto auto auto}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageF'; page.setAttribute('aria-label', 'layer 1');
  page.innerHTML = `<canvas id="fz-bg" aria-hidden="true"></canvas>
    <header class="l1-top"><h1 class="game-title" id="fz-title">Four Elements</h1><p class="goal" id="fz-goal" aria-live="polite"></p></header>
    <div class="l1-main">
      <nav class="tabs" id="fz-tabs" role="tablist" aria-label="elements"></nav>
      <div class="stage" id="fz-stage">
        <button id="fz-btn" type="button" aria-label="gather"></button>
        <div id="fz-cond"><div id="fz-info"></div><div class="fz-bar" aria-hidden="true"><i id="fz-fill"></i></div>
          <div class="cond-btns"><button class="el wide" id="fz-grow" type="button"></button><button class="el wide collapse" id="fz-ext" type="button" hidden></button></div></div>
      </div>
      <aside class="box upgrades" id="fz-ups"><span class="label">builds</span><div class="cards scroll" id="fz-cards"></div></aside>
    </div>
    <aside class="box store" id="fz-store"><span class="label">stores</span><div id="fz-rows"></div></aside>
    <button class="nav up" id="fz-up" type="button" aria-disabled="true">&#9650; layer 2</button>`;
  $('pages').insertBefore(page, $('pages').firstChild);
  const mkNav = (id, cls, html, parent) => { const b = document.createElement('button'); b.id = id; b.type = 'button'; b.className = cls; b.innerHTML = html; b.hidden = true; parent.appendChild(b); return b; };
  const navL3 = mkNav('nav-l3', 'nav up unlocked', '&#9650; layer 3', $('page2'));        // the army: up to the stars
  const navL2 = mkNav('nav-l2', 'nav down', '&#9660; layer 2', $('page1'));               // the stars: down to the army
  FE.view = 0; $('pages').dataset.view = '0';

  const bg = $('fz-bg'), cx = bg.getContext('2d'), btn = $('fz-btn');
  const svg = inner => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  IDS.forEach(id => {                                                                          // element tabs
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.id = 'ftab-' + id; b.dataset.el = id; b.setAttribute('role', 'tab'); b.title = `${id} (${FE.ELEMENTS.find(x => x.id === id).key})`;
    b.innerHTML = `<span class="t-ico">${svg(FE.ICONS[id])}</span><span class="t-name">${id}</span><span class="t-mark" aria-hidden="true">&#9679;</span>`;
    b.addEventListener('click', () => switchEl(id));
    $('fz-tabs').appendChild(b);
  });
  BUILDS.forEach(b => {                                                                        // builds
    const c = document.createElement('button');
    c.type = 'button'; c.className = 'card'; c.id = 'fz-up-' + b; c.hidden = true;
    c.innerHTML = '<span class="card-title"></span><span class="card-cost"></span><span class="card-note"></span>';
    c.addEventListener('click', () => buy(b));
    $('fz-cards').appendChild(c);
  });
  IDS.forEach(id => {                                                                          // stores
    const r = document.createElement('div');
    r.className = 's-row'; r.dataset.el = id; r.id = 'fsrow-' + id;
    r.innerHTML = `<div class="s-main"><span class="s-ico">${svg(FE.ICONS[id])}</span><span class="s-name">${id}</span><span class="s-n" id="fsn-${id}">0</span></div>`
      + `<div class="s-more" id="fsm-${id}"><div class="s-line" id="fsr-${id}"></div><div class="s-line" id="fsc-${id}"></div><div class="s-line" id="fss-${id}"></div></div>`;
    $('fz-rows').appendChild(r);
  });

  // ---------------------------------------------------------------- the scene (drawn once per size) and the vessels (every frame)
  let dpr = 1, PW = 0, PH = 0, VX = 0, VY = 0, S0 = 1, scene = null, T = 0, kick = 0, flash = 0, vt = 0, last = performance.now(), lastBd = 0;
  const P = [], floats = [];

  function glow(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function pine(c, x, base, h, w) {
    c.beginPath();
    for (let t = 0; t < 4; t++) {
      const y0 = base - h + t * h * .22, y1 = y0 + h * .38, hw = w * (.3 + .2 * t);
      c.moveTo(x, y0); c.lineTo(x + hw, y1); c.lineTo(x - hw, y1); c.closePath();
    }
    c.fill();
    c.fillRect(x - w * .06, base - h * .12, w * .12, h * .14);
  }
  let builtMode = '';
  function buildScene() {
    scene = document.createElement('canvas'); scene.width = Math.round(PW * dpr); scene.height = Math.round(PH * dpr);
    const c = scene.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    builtMode = sceneMode();
    if (builtMode === 'cave') caveScene(c); else if (builtMode === 'star') starScene(c); else forestScene(c);
  }
  // underground: rock walls, stalactites and stalagmites, a few glowing crystals and mushrooms. No sky.
  function caveScene(c) {
    let g = c.createRadialGradient(PW * .5, PH * .62, 0, PW * .5, PH * .62, Math.max(PW, PH) * .75);
    g.addColorStop(0, '#16131a'); g.addColorStop(.5, '#0b0a10'); g.addColorStop(1, '#030305');
    c.fillStyle = g; c.fillRect(0, 0, PW, PH);
    for (let i = 0; i < 260; i++) {                                                        // grain in the rock
      c.fillStyle = `rgba(${120 + 60 * hs(i, 9) | 0},${110 + 50 * hs(i, 9) | 0},${120 + 40 * hs(i, 8) | 0},${.03 + .05 * hs(i, 7)})`;
      c.beginPath(); c.arc(hs(i, 1) * PW, hs(i, 2) * PH, 2 + 16 * hs(i, 3), 0, TAU); c.fill();
    }
    const jag = (y0, dir, depth, n, col) => {                                              // the ceiling (dir 1) or the floor (dir -1), jagged
      c.fillStyle = col; c.beginPath(); c.moveTo(0, y0 - dir * PH);
      for (let i = 0; i <= n; i++) c.lineTo(i / n * PW, y0 + dir * depth * (.3 + .7 * hs(i, 31 + dir)));
      c.lineTo(PW, y0 - dir * PH); c.closePath(); c.fill();
    };
    jag(0, 1, PH * .09, 26, '#08070b');
    for (let i = 0; i < 34; i++) {                                                         // stalactites
      const x = hs(i, 41) * PW, w = 6 + 22 * hs(i, 42), h = PH * (.05 + .2 * Math.pow(hs(i, 43), 2));
      g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d0b10'); g.addColorStop(1, '#1d1a22');
      c.fillStyle = g; c.beginPath(); c.moveTo(x - w, 0); c.quadraticCurveTo(x - w * .2, h * .6, x, h); c.quadraticCurveTo(x + w * .2, h * .6, x + w, 0); c.closePath(); c.fill();
    }
    g = c.createLinearGradient(0, PH * .7, 0, PH); g.addColorStop(0, '#120f14'); g.addColorStop(1, '#050406');      // the floor
    c.fillStyle = g; c.beginPath(); c.moveTo(0, PH);
    for (let i = 0; i <= 30; i++) c.lineTo(i / 30 * PW, PH * (.72 + .05 * hs(i, 51)));
    c.lineTo(PW, PH); c.closePath(); c.fill();
    for (let i = 0; i < 18; i++) {                                                         // stalagmites
      const x = hs(i, 61) * PW, w = 8 + 20 * hs(i, 62), h = PH * (.04 + .12 * hs(i, 63)), b = PH * (.74 + .1 * hs(i, 64));
      c.fillStyle = i % 2 ? '#0e0c11' : '#151219'; c.beginPath(); c.moveTo(x - w, b); c.quadraticCurveTo(x - w * .2, b - h * .5, x, b - h); c.quadraticCurveTo(x + w * .2, b - h * .5, x + w, b); c.closePath(); c.fill();
    }
    c.fillStyle = '#020203';                                                               // near rock walls frame both sides
    [[0, 1], [1, -1]].forEach(([x0, s]) => {
      c.beginPath(); c.moveTo(x0 * PW, 0);
      for (let i = 0; i <= 12; i++) c.lineTo(x0 * PW + s * PW * (.04 + .07 * hs(i, 71 + x0)) * (1 - Math.abs(i / 12 - .5)), i / 12 * PH);
      c.lineTo(x0 * PW, PH); c.closePath(); c.fill();
    });
    c.globalCompositeOperation = 'lighter';                                                // glowing crystals and mushrooms in the dark
    for (let i = 0; i < 16; i++) {
      const x = PW * (.04 + .92 * hs(i, 81)), y = i % 3 ? PH * (.76 + .2 * hs(i, 82)) : PH * (.05 + .12 * hs(i, 82)), col = ['#7fe0ff', '#b48cff', '#7dffb0'][i % 3];
      glow(c, x, y, 26 + 30 * hs(i, 83), col, .16);
      c.fillStyle = rgba(col, .7); c.beginPath(); c.moveTo(x, y - 7 - 6 * hs(i, 84)); c.lineTo(x + 3, y); c.lineTo(x, y + 3); c.lineTo(x - 3, y); c.closePath(); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
  // the old sky: a deep field of stars, a nebula or two, far galaxies. The vessel is drawn as a star (starVessel).
  function starScene(c) {
    c.fillStyle = '#02030a'; c.fillRect(0, 0, PW, PH);
    c.globalCompositeOperation = 'lighter';
    [['#3b2a7a', .3, .3], ['#7a2a4a', .75, .2], ['#1f4a7a', .6, .75]].forEach(([col, fx, fy], i) => glow(c, PW * fx, PH * fy, Math.max(PW, PH) * (.35 + .1 * i), col, .22));
    for (let i = 0; i < 600; i++) {
      const z = .5 + 1.6 * Math.pow(hs(i, 4), 4);
      c.fillStyle = `rgba(${200 + 55 * hs(i, 6) | 0},${210 + 45 * hs(i, 7) | 0},255,${.2 + .7 * hs(i, 3)})`; c.fillRect(hs(i, 1) * PW, hs(i, 2) * PH, z, z);
    }
    for (let i = 0; i < 3; i++) {                                                          // far galaxies
      const x = PW * (.1 + .8 * hs(i, 91)), y = PH * (.1 + .3 * hs(i, 92));
      c.save(); c.translate(x, y); c.rotate(hs(i, 93) * TAU); c.scale(1, .35); glow(c, 0, 0, 30 + 20 * hs(i, 94), '#cdd7ff', .3); c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  }
  function forestScene(c) {
    let g;
    const hz = PH * .68;
    g = c.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, '#01020a'); g.addColorStop(.7, '#08122a'); g.addColorStop(1, '#13223e');
    c.fillStyle = g; c.fillRect(0, 0, PW, hz + 4);
    for (let i = 0; i < 170; i++) {                                                        // the sky is still full of stars: far away and quiet
      const z = .6 + 1.3 * Math.pow(hs(i, 4), 3);
      c.fillStyle = `rgba(255,255,255,${.25 + .6 * hs(i, 3)})`; c.fillRect(hs(i, 1) * PW, Math.pow(hs(i, 2), 1.4) * hz * .92, z, z);
    }
    // a moon: over the middle of the builds panel and above it, so it is never behind the panel or under the goal line
    let mx = PW * .8, my = PH * .15, mr = Math.max(14, Math.min(PW, PH) * .04);
    const ub = $('fz-ups').getBoundingClientRect(), pb = page.getBoundingClientRect();
    if (ub.width && !matchMedia('(max-width: 860px)').matches) {
      const room = ub.top - pb.top;
      mx = (ub.left + ub.right) / 2 - pb.left; my = room * .5; mr = Math.max(10, Math.min(mr, room * .5 - 14));
    }
    glow(c, mx, my, mr * 6, '#bcd2ff', .22);
    c.fillStyle = '#e9efff'; c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill();
    c.fillStyle = 'rgba(120,140,190,.35)';
    [[-.3, -.2, .25], [.25, .15, .18], [-.1, .4, .12]].forEach(([a, b, r]) => { c.beginPath(); c.arc(mx + a * mr, my + b * mr, r * mr, 0, TAU); c.fill(); });
    g = c.createLinearGradient(0, hz - PH * .14, 0, hz + PH * .02); g.addColorStop(0, 'rgba(60,90,140,0)'); g.addColorStop(1, 'rgba(60,90,140,.28)');
    c.fillStyle = g; c.fillRect(0, hz - PH * .14, PW, PH * .16);
    [{ base: .66, h: .17, col: '#07101e', sp: 30 }, { base: .71, h: .23, col: '#050b16', sp: 44 }].forEach((r, L) => {   // two rows of trees behind the clearing
      c.fillStyle = r.col;
      for (let x = -20, i = 0; x < PW + 40; x += r.sp * (.7 + .6 * hs(i, 11 + L)), i++) {
        const h = PH * r.h * (.6 + .7 * hs(i, 3 + L));
        pine(c, x, PH * r.base, h, h * (.36 + .1 * hs(i, 5)));
      }
      c.fillRect(0, PH * r.base, PW, PH * .08);
    });
    g = c.createLinearGradient(0, PH * .7, 0, PH); g.addColorStop(0, '#0b1712'); g.addColorStop(.35, '#06100c'); g.addColorStop(1, '#010203');   // the forest floor
    c.fillStyle = g; c.fillRect(0, PH * .7, PW, PH * .3);
    for (let i = 0; i < 420; i++) {                                                        // grass and fallen needles
      const x = hs(i, 21) * PW, y = PH * (.72 + .27 * hs(i, 22)), l = 3 + 7 * hs(i, 23);
      c.strokeStyle = `rgba(70,110,80,${.08 + .12 * hs(i, 24)})`; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (hs(i, 25) - .5) * 5, y - l); c.stroke();
    }
    c.fillStyle = '#010204';                                                               // near trunks and boughs frame both sides
    [[-.02, 1], [.05, .85], [.11, .68], [.9, .9], [.96, 1], [1.02, .78]].forEach(([fx, k]) => { const h = PH * .85 * k; pine(c, fx * PW, PH * 1.04, h, h * .34); });
  }

  // vessels, designed around a radius of 84 units and centred on the origin
  function bonfire(c, I, k, tier) {
    glow(c, 0, 8, 150 * I, '#ff8a3d', .3 + .08 * Math.sin(T * 9));
    for (const s of [-1, 1]) {                                                    // two crossed logs, glowing at the ends
      c.save(); c.translate(0, 38); c.rotate(s * .38); c.fillStyle = '#4a2f1a'; c.strokeStyle = '#24160b'; c.lineWidth = 2;
      c.fillRect(-54, -8, 108, 16); c.strokeRect(-54, -8, 108, 16);
      c.fillStyle = rgba('#ff8a3d', .55 + .25 * Math.sin(T * 6 + s)); c.fillRect(-54, -8, 14, 16); c.fillRect(40, -8, 14, 16);
      c.restore();
    }
    c.globalCompositeOperation = 'lighter';
    const n = 5 + Math.round(I * 2);
    [['#f2683a', 1, .85], ['#ffb347', .68, .9], ['#fff6c0', .38, .95]].forEach(([col, kk, al]) => {
      c.fillStyle = rgba(col, al);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1) - .5) * 74, h = (30 + 52 * hs(i, 1)) * I * (.75 + .25 * Math.sin(T * (5 + 4 * hs(i, 2)) + i)) * (1 + .35 * k) * kk, w = 14 * I * kk, sw = Math.sin(T * 3 + i * 2) * 8 * kk, b = 38;
        c.beginPath(); c.moveTo(x - w, b); c.quadraticCurveTo(x - w * .6, b - h * .5, x + sw, b - h); c.quadraticCurveTo(x + w * .6, b - h * .5, x + w, b); c.fill();
      }
    });
    for (let i = 0; i < 8 + tier * 4; i++) {                                      // embers rising
      const u = (T * .5 + hs(i, 1)) % 1, x = Math.sin(i * 3 + u * 5) * 28 + (hs(i, 2) - .5) * 56, y = 32 - u * 130 * I;
      c.fillStyle = rgba('#ffd36b', 1 - u); c.beginPath(); c.arc(x, y, 1.7 * (1 - u * .5), 0, TAU); c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }
  function puddle(c, I, k, tier) {
    c.save(); c.translate(0, 28);
    glow(c, 0, 0, 130 * I, '#3fa0ff', .16);
    const g = c.createRadialGradient(-24, -10, 4, 0, 0, 104); g.addColorStop(0, '#a8ecff'); g.addColorStop(.45, '#4a97e8'); g.addColorStop(1, '#1c5aae');
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 100, 44, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba('#d9f1ff', .55); c.lineWidth = 2; c.stroke();
    c.save(); c.beginPath(); c.ellipse(0, 0, 98, 42, 0, 0, TAU); c.clip();
    c.strokeStyle = rgba('#ffffff', .3); c.lineWidth = 2;                         // sky glints
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(-40 + i * 26, -18 + (i % 2) * 10, 16, 3.6, 5.2 + .2 * Math.sin(T + i)); c.stroke(); }
    c.restore();
    const n = 3 + tier;
    for (let i = 0; i < n; i++) {                                                 // ripples spreading out
      const u = (T * .35 + i / n) % 1, r = 8 + 88 * u;
      c.strokeStyle = rgba('#e8f8ff', .6 * (1 - u)); c.lineWidth = 1.8; c.beginPath(); c.ellipse(0, 0, r, r * .44, 0, 0, TAU); c.stroke();
    }
    if (k > .02) { c.strokeStyle = rgba('#ffffff', .9 * k); c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, 30 + 66 * (1 - k), (30 + 66 * (1 - k)) * .44, 0, 0, TAU); c.stroke(); }
    const q = (T * .9) % 1, id = Math.floor(T * .9);                              // a drop falls in now and then
    if (q < .8) { const dy = -110 + 110 * (q / .8) * (q / .8), dx = Math.sin(id * 7.3) * 34; c.fillStyle = '#bfe8ff'; c.beginPath(); c.arc(dx, dy, 3.6, 0, TAU); c.fill(); }
    for (let i = 0; i < tier * 2; i++) {                                          // bubbles rising from the deep
      const u = (T * .3 + hs(i, 1)) % 1, x = (hs(i, 2) - .5) * 120, y = 10 - u * 80 * I;
      c.strokeStyle = rgba('#d9f1ff', .7 * (1 - u)); c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 2 + 3 * hs(i, 3), 0, TAU); c.stroke();
    }
    c.restore();
  }
  function steamVent(c, I, k, tier) {
    c.save(); c.translate(0, 44);
    c.fillStyle = '#2b3342'; c.strokeStyle = '#4b566c'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, 66, 23, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#05070d'; c.beginPath(); c.ellipse(0, 2, 50, 16, 0, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.ellipse(0, 2, 50, 16, 0, 0, TAU); c.clip();
    c.strokeStyle = '#5b6784'; c.lineWidth = 2;
    for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 15, -14); c.lineTo(i * 15, 18); c.stroke(); }
    c.restore();
    glow(c, 0, -4, 70 * I, '#bfe3f2', .35 + .15 * k);
    c.globalCompositeOperation = 'lighter';
    const N = Math.round(14 * I) + Math.round(8 * k);
    for (let i = 0; i < N; i++) {                                                 // billows of steam
      const u = (T * .32 * (1 + .2 * I) + i / N) % 1, y = -6 - u * 150 * I, x = Math.sin(u * 7 + i * 1.9) * (8 + 36 * u), r = 14 + 40 * u, a = Math.min(1, u * 5) * (1 - u) * .5;
      glow(c, x, y, r, '#e6f6ff', a);
    }
    c.globalCompositeOperation = 'source-over';
    c.restore();
  }
  function rockPile(c, I, k, tier) {
    c.save(); c.translate(0, 38);
    glow(c, 0, -10, 120 * I, '#e0a74f', .12);
    const g = c.createLinearGradient(0, -44, 0, 12); g.addColorStop(0, '#b9884f'); g.addColorStop(1, '#4a2f1a');
    c.fillStyle = g; c.strokeStyle = '#3a2614'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-96, 12); c.quadraticCurveTo(-70, -8, -30, -26); c.quadraticCurveTo(0, -46 - 6 * I, 34, -24); c.quadraticCurveTo(70, -8, 96, 12); c.closePath(); c.fill(); c.stroke();
    const rock = (x, y, r, seed, rot, shade) => {
      c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = shade; c.strokeStyle = '#3a2614'; c.lineWidth = 1.2; c.beginPath();
      for (let v = 0; v < 6; v++) { const a = v / 6 * TAU, kk = .72 + .45 * hs(seed + v, 3); v ? c.lineTo(Math.cos(a) * r * kk, Math.sin(a) * r * kk) : c.moveTo(Math.cos(a) * r * kk, Math.sin(a) * r * kk); }
      c.closePath(); c.fill(); c.stroke(); c.restore();
    };
    const pile = 6 + Math.round(4 * I);
    for (let i = 0; i < pile; i++) rock((hs(i, 1) - .5) * 120, 6 - hs(i, 2) * 34 * (1 - Math.abs(hs(i, 1) - .5)), 8 + 11 * hs(i, 3), i * 3, hs(i, 4) * TAU, i % 2 ? '#8a6a4f' : '#a58157');
    const M = 9 + tier * 3;
    for (let i = 0; i < M; i++) {                                                 // loose earth and stone drawn in from far off
      const u = (T * .1 + hs(i, 4)) % 1, e = u * u, d = lerp(250, 36, e), a = hs(i, 5) * TAU + u * 1.5, al = Math.min(1, u * 6) * (1 - Math.max(0, u - .9) * 10);
      c.globalAlpha = al; rock(Math.cos(a) * d, Math.sin(a) * d * .35 - (1 - e) * 20, 3 + 5 * hs(i, 6) * (1 - .5 * u), i * 5, u * 8, '#9c7a4e');
    }
    c.globalAlpha = 1;
    if (k > .05) { c.strokeStyle = rgba('#ffd36b', k * .8); c.lineWidth = 2; c.beginPath(); c.ellipse(0, -8, 40 + 60 * (1 - k), 14 + 20 * (1 - k), 0, 0, TAU); c.stroke(); }
    c.restore();
  }
  // the "own star" ending: every element's vessel is a star of that element's colour, larger and wilder with each tier
  function starVessel(el) {
    return function (c, I, k, tier) {
      const p = FE.PAL[el], R = 52 * I * (1 + .06 * k);
      c.globalCompositeOperation = 'lighter';
      glow(c, 0, 0, R * 4.2, p.glow, .32 + .06 * tier);
      for (let i = 0; i < 10 + tier * 3; i++) {                                    // rays that turn slowly
        const a = T * (.08 + .02 * (i % 3)) * (i % 2 ? 1 : -1) + i * TAU / (10 + tier * 3), l = R * (1.6 + .9 * hs(i, 2) + .3 * Math.sin(T * 2 + i));
        c.strokeStyle = rgba(p.mid, .16 + .08 * hs(i, 3)); c.lineWidth = 3 + 4 * hs(i, 4);
        c.beginPath(); c.moveTo(Math.cos(a) * R * .8, Math.sin(a) * R * .8); c.lineTo(Math.cos(a) * l, Math.sin(a) * l); c.stroke();
      }
      c.globalCompositeOperation = 'source-over';
      const g = c.createRadialGradient(-R * .3, -R * .3, R * .1, 0, 0, R);
      g.addColorStop(0, p.core); g.addColorStop(.55, p.mid); g.addColorStop(1, p.edge);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
      c.save(); c.beginPath(); c.arc(0, 0, R, 0, TAU); c.clip(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {                                                // boiling cells on the surface
        const a = hs(i, 5) * TAU + T * .1, d = R * .8 * Math.sqrt(hs(i, 6)), r = R * (.12 + .1 * hs(i, 7)) * (.8 + .2 * Math.sin(T * 3 + i));
        glow(c, Math.cos(a) * d, Math.sin(a) * d, r, p.core, .25);
      }
      c.restore();
      if (k > .02) { c.strokeStyle = rgba(p.core, .8 * k); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, R * (1.1 + .9 * (1 - k)), 0, TAU); c.stroke(); }
    };
  }
  const VESSEL = { fire: bonfire, water: puddle, air: steamVent, earth: rockPile };
  const STARV = Object.fromEntries(IDS.map(k => [k, starVessel(k)]));

  // ---------------------------------------------------------------- size and layout
  function layout() {
    const narrow = matchMedia('(max-width: 860px)').matches;
    let size;
    VX = PW / 2; VY = PH * .6;
    if (narrow) size = Math.min(440, PW * .92, PH * .5);
    else {
      // the vessel and its panel sit in the middle of the free space between the panels: from the right edge of the tabs (or
      // of the stores, which reach further in) to the left edge of the builds. The panels are not the same width, so the
      // middle of the page would put the progress bar under the builds.
      const pr = page.getBoundingClientRect(), tr = $('fz-tabs').getBoundingClientRect(), ur = $('fz-ups').getBoundingClientRect(), sr = $('fz-store').getBoundingClientRect();
      const left = Math.max(tr.right, sr.right) - pr.left + 12, right = ur.left - pr.left - 12;
      VX = (left + right) / 2;
      const half = Math.max(60, (right - left) / 2);
      size = Math.min(560, PH * .56, half * 2 * 1.2);
      page.style.setProperty('--free', Math.max(160, Math.min(440, half * 2)) + 'px');
    }
    S0 = Math.max(.42, size / 560) * 1.1;
  }
  function size() {
    const w = page.clientWidth, h = page.clientHeight;
    if (!w || !h) return false;
    dpr = Math.min(1.5, devicePixelRatio || 1);
    if (w !== PW || h !== PH) { PW = w; PH = h; bg.width = Math.round(PW * dpr); bg.height = Math.round(PH * dpr); buildScene(); layout(); }
    return true;
  }
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => { if (PW) layout(); }); ro.observe($('fz-tabs')); ro.observe($('fz-ups')); }
  addEventListener('resize', () => { if (PW) { size(); layout(); } });

  // ---------------------------------------------------------------- extinguishing: the vessel dies down, smoke rises, crystals are left
  let ex = null, extArmed = 0;
  const T1 = 1.5;
  function applyExt() {
    const s = FE.state, f = F(), el = f.cur, e = fe(), n = yieldOf(e.tier), first = !s.layer2;
    s.crystals[el] += n; s.layer2 = true; f.els[el] = blankEl(); f.ext++; vt = 0; mom = 0;
    const st = (f.stats || (f.stats = blankStats()))[el]; st.ext++; st.best = Math.max(st.best, e.tier);
    FE.save();
    return { n, first, el };
  }
  function finishExt() {
    const r = ex.res, s = FE.state;
    FE.collapsing = false; ex = null;
    FE.toast(r.first ? `${r.n === 1 ? 'A' : r.n} ${r.el} crystal${r.n === 1 ? '' : 's'} extracted. Layer 2 is above: scroll up or use the arrow to reach it.`
                     : `${r.n === 1 ? 'A' : r.n} ${r.el} crystal${r.n === 1 ? '' : 's'} extracted (${s.crystals[r.el]} in all).`, 5600);
    FE.save(); renderForest();
    if (r.first) FE.goto(2);
  }
  function extinguish() {
    const e = fe(); if (busy() || ex || e.tier < EXT_MIN) return;
    if (!(extArmed && Date.now() < extArmed)) { extArmed = Date.now() + 4000; renderForest(); setTimeout(renderForest, 4100); return; }
    extArmed = 0; ex = { t: 0, applied: false, res: null }; FE.collapsing = true; renderForest();
  }

  // ---------------------------------------------------------------- one frame
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (FE.view !== 0 || document.hidden || !F().cur || !size()) return;
    T += dt; kick = Math.max(0, kick - dt * 4); flash = Math.max(0, flash - dt * 1.4);
    const el = F().cur, e = fe();
    let exA = 1, dim = 0;
    if (ex) {
      ex.t += dt;
      if (ex.t < T1) {
        exA = 1 - ease(ex.t / T1); dim = Math.sin(Math.PI * ex.t / T1 * .5);
        for (let i = 0; i < 2 && P.length < 300; i++) P.push({ type: 'smoke', x: VX + rand(-30, 30) * S0, y: VY + rand(-20, 20) * S0, vx: rand(-10, 10), vy: -rand(26, 60), t: 0, life: rand(1.6, 2.6), r: rand(20, 44) * S0 * (1 + .2 * vt) });
      } else {
        if (!ex.applied) {
          ex.applied = true; ex.res = applyExt();
          for (let i = 0; i < Math.min(ex.res.n, 6); i++) P.push({ type: 'crystal', col: ex.res.el, x: VX + (i - (Math.min(ex.res.n, 6) - 1) / 2) * 38 * S0, y: VY - 10 * S0, vx: 0, vy: -46, t: 0, life: 2.6, seed: i });
        }
        exA = clamp((ex.t - T1 - .5) / 1.0, 0, 1); dim = Math.max(0, 1 - (ex.t - T1) / 1.2) * .6;
        if (ex.t > T1 + 1.6) finishExt();
      }
    } else vt += (e.tier - vt) * Math.min(1, dt * 3);
    const tier = Math.round(vt), I = 1 + vt * .38, sz = S0 * (1 + .22 * vt);

    const c = cx, p = FE.PAL[el], mode = sceneMode();
    if (builtMode !== mode) buildScene();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, PW, PH);
    c.drawImage(scene, 0, 0, PW, PH);
    if (mode !== 'cave') for (let i = 0; i < 50; i++) {                                     // a few stars twinkle
      const a = .35 + .55 * Math.sin(T * (.6 + 2 * hs(i, 6)) + i * 3) * .5 + .3;
      c.fillStyle = `rgba(255,255,255,${clamp(a, 0, 1) * .55})`; c.fillRect(hs(i * 3, 1) * PW, Math.pow(hs(i * 3, 2), 1.4) * PH * (mode === 'star' ? 1 : .62 * .92), 1.6, 1.6);
    }
    c.globalCompositeOperation = 'lighter';                                                  // fireflies (glow-worms in the cave), and the vessel's light
    if (mode !== 'star') for (let i = 0; i < 14; i++) {
      const cave = mode === 'cave', x = hs(i, 41) * PW + Math.sin(T * .35 + i * 5) * (cave ? 8 : 40), y = (cave ? PH * (.04 + .14 * hs(i, 42)) : PH * (.55 + .4 * hs(i, 42))) + Math.cos(T * .4 + i * 3) * (cave ? 4 : 18), a = Math.pow(Math.max(0, Math.sin(T * 1.2 + i * 2)), 3) * .8;
      if (a > .02) glow(c, x, y, 8, cave ? '#8affe0' : '#d8ff8a', a);
    }
    if (mode === 'cave') for (let i = 0; i < 6; i++) {                                       // drips from the ceiling
      const u = (T * .4 + hs(i, 51)) % 1, x = PW * (.08 + .84 * hs(i, 52)), y = PH * (.08 + .7 * u * u);
      c.fillStyle = `rgba(160,200,255,${.5 * (1 - u)})`; c.fillRect(x, y, 1.5, 4);
    }
    glow(c, VX, VY + 50 * sz, 300 * sz * (1 + .25 * vt), p.glow, (.1 + .035 * vt) * exA + .05 * flash + .08 * mom);
    c.globalCompositeOperation = 'source-over';

    if (exA > .01) {                                                                         // the vessel (a star on the "own star" path)
      c.save(); c.globalAlpha = exA; c.translate(VX, VY); c.scale(sz * (1 + .05 * kick), sz * (1 + .05 * kick));
      (mode === 'star' ? STARV : VESSEL)[el](c, I * (ex && !ex.applied ? Math.max(.25, exA) : 1) * (1 + .12 * mom), Math.max(kick, mom * .35), tier);
      c.restore();
    }
    if (mom > .01 && !ex) {                                                                  // momentum: a ring round the vessel that fills as you click
      const R = 118 * sz;
      c.save(); c.translate(VX, VY - 6 * sz); c.lineWidth = 3; c.lineCap = 'round';
      c.strokeStyle = 'rgba(190,205,255,.12)'; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
      c.strokeStyle = rgba(p.glow, .5 + .4 * mom); c.shadowColor = p.glow; c.shadowBlur = 10 * mom;
      c.beginPath(); c.arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 + TAU * mom); c.stroke(); c.restore();
    }
    const cost = tierCost(e.tier), ready = !ex && cost != null && e.count >= cost;
    if (ready) {                                                                             // brimming: a pulsing ring and glints, the sign that it can grow
      const pu = .5 + .5 * Math.sin(T * 3.2), R = 104 * sz * (1 + .04 * pu);
      c.save(); c.translate(VX, VY + 8 * sz); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(p.glow, .25 + .3 * pu); c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, R, R * .8, 0, 0, TAU); c.stroke();
      for (let i = 0; i < 6; i++) { const a = T * .9 + i * TAU / 6, x = Math.cos(a) * R, y = Math.sin(a) * R * .8, s = 4 + 3 * Math.sin(T * 5 + i * 2); c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(x - s / 2, y - .6, s, 1.2); c.fillRect(x - .6, y - s / 2, 1.2, s); }
      c.restore();
    }
    if (flash > .01) { c.save(); c.globalCompositeOperation = 'lighter'; glow(c, VX, VY, 260 * sz, '#ffffff', .6 * flash); c.strokeStyle = rgba(p.glow, .8 * flash); c.lineWidth = 5 * flash + 1; c.beginPath(); c.arc(VX, VY, 110 * sz * (1 + 1.6 * (1 - flash)), 0, TAU); c.stroke(); c.restore(); }

    for (let i = P.length - 1; i >= 0; i--) {                                                // smoke, sparks, crystals
      const q = P[i]; q.t += dt; if (q.t >= q.life) { P.splice(i, 1); continue; }
      const u = q.t / q.life; q.x += q.vx * dt; q.y += q.vy * dt; if (q.g) q.vy += q.g * dt;
      if (q.type === 'smoke') glow(c, q.x, q.y, q.r * (1 + u), '#8c96ad', .3 * (1 - u));
      else if (q.type === 'crystal') {
        const cp = FE.PAL[q.col], x = q.x + Math.sin(q.t * 3 + q.seed) * 8, s = 13 * S0 * (1 + .2 * Math.sin(q.t * 6)), a = Math.min(1, u * 6) * (1 - Math.max(0, u - .7) / .3);
        c.save(); c.globalAlpha = a; c.globalCompositeOperation = 'lighter'; glow(c, x, q.y, s * 3, cp.glow, .6);
        c.globalCompositeOperation = 'source-over'; c.fillStyle = cp.core; c.strokeStyle = '#fff'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(x, q.y - s); c.lineTo(x + s * .6, q.y); c.lineTo(x, q.y + s); c.lineTo(x - s * .6, q.y); c.closePath(); c.fill(); c.stroke(); c.restore();
      } else { c.fillStyle = rgba(q.col, 1 - u); c.beginPath(); c.arc(q.x, q.y, q.r * (1 - u * .4), 0, TAU); c.fill(); }
    }
    c.font = '600 22px "Times New Roman", serif'; c.textAlign = 'center';
    for (let i = floats.length - 1; i >= 0; i--) {                                           // the numbers a click gives
      const f = floats[i]; f.t += dt; if (f.t > 1) { floats.splice(i, 1); continue; }
      c.globalAlpha = 1 - f.t * f.t; c.fillStyle = '#ffffff'; c.fillText(f.text, f.x, f.y - 46 * (1 - Math.pow(1 - f.t, 3))); c.globalAlpha = 1;
    }
    if (dim > .01) { c.fillStyle = `rgba(0,0,8,${.5 * dim})`; c.fillRect(0, 0, PW, PH); }

    const bd = Math.round(2 * 96 * sz + 8);                                                  // the clickable disc follows the vessel
    if (bd !== lastBd) { lastBd = bd; btn.style.width = btn.style.height = bd + 'px'; }
    const L = VX + 'px', Tp = (VY - 10 * sz) + 'px';
    if (btn.style.left !== L) btn.style.left = L;
    if (btn.style.top !== Tp) btn.style.top = Tp;
    const cd = $('fz-cond'), ct = (VY + 78 * sz + 6) + 'px';
    if (cd.style.top !== ct) cd.style.top = ct;
    if (cd.style.left !== L) cd.style.left = L;
  }

  // ---------------------------------------------------------------- what the player does
  // a click adds momentum; it gathers nothing by itself
  function gather(x, y) {
    if (FE.view !== 0 || busy() || ex || !F().cur) return;
    const el = F().cur, T0 = TRAITS[el];
    mom = Math.min(1, mom + T0.add * MODS.click()); kick = 1; MODS.onClick();
    if (x == null) { x = VX; y = VY - 30 * S0; }
    if (floats.length < 6) floats.push({ x: x + rand(-10, 10), y: y - 10, t: 0, text: `×${momMult(el).toFixed(2)}` });
    const col = FE.PAL[el].glow, up = el === 'fire' || el === 'air' || isStar();
    for (let i = 0; i < 3 && P.length < 300; i++) P.push({ type: 'spark', col, x: VX + rand(-30, 30) * S0, y: VY + 20 * S0, vx: rand(-40, 40), vy: -rand(60, 140), g: up ? -30 : 300, t: 0, life: rand(.4, .8), r: rand(1.5, 3) });
    renderForest();
  }
  const stat = k => (F().stats || (F().stats = blankStats()))[k || F().cur];
  function grow() {
    const e = fe(), cost = tierCost(e.tier);
    if (busy() || ex || cost == null || e.count < cost) return;
    e.count -= cost; e.tier++; flash = 1; kick = 1; MODS.onGrow();
    const st = stat(); st.grows++; st.best = Math.max(st.best, e.tier);
    FE.save(); renderForest();
  }
  function buy(b) {
    const e = fe(), c = upCost(b), el = F().cur;
    if (busy() || ex || e.count < c) return;
    e.count -= c; F().buys++; stat().buys++;
    const hi = addUnits(b, 1);
    MODS.onBuy(b);
    if (hi) { flash = Math.max(flash, .7); FE.toast(`Fused! ${FUSE_N} ${nm(b, el, hi - 1)} became one ${nm(b, el, hi)}, worth ${FUSE_V}× as much.`, 4200); }
    FE.save(); renderForest();
  }
  // a gift: n free base units of a build on the current element (used by rewards); returns the fusion level reached
  function gift(b, n) { const hi = addUnits(b, n); FE.save(); renderForest(); return hi; }
  function switchEl(id) {
    if (busy() || ex || id === F().cur || !IDS.includes(id) || !unlocked(id)) return;
    if (FE.onboard && !FE.onboard.open('tabs')) return;                              // the other elements are not introduced yet (onboard.js)
    F().cur = id; extArmed = 0; vt = fe().tier; floats.length = 0; P.length = 0; mom *= .5;
    FE.save(); renderForest();
  }
  FE.forest = { state: F, gather, grow, buy, switchEl, extinguish, rate, clickGain, mods: MODS, gift, nm, lvE, tierCost, render: () => renderForest(), FUSE_N, FUSE_V, BUILDS,
                mult, yieldOf, EXT_MIN, MAX_T, vname, verb, unlocked, home, sceneMode, isStar, place, extWord, gemName, TRAITS, flow,      // read by hover.js, onboard.js, worldmap.js, buildings.js and restore.js
                momentum: () => mom, momMult, stat,
                busy: () => busy() || !!ex, burst: (el, n) => { for (let i = 0; i < n && P.length < 300; i++) P.push({ type: 'spark', col: FE.PAL[el].glow, x: VX + rand(-60, 60) * S0, y: VY + 10 * S0, vx: rand(-90, 90), vy: -rand(80, 220), g: 200, t: 0, life: rand(.6, 1.2), r: rand(1.5, 3.5) }); } };

  // the round disc over the vessel: a click gathers; holding the mouse clicks ten times a second
  let hold = null, hx = 0, hy = 0;
  const aim = e => { const r = bg.getBoundingClientRect(); hx = e.clientX - r.left; hy = e.clientY - r.top; };
  const stopHold = () => { clearInterval(hold); hold = null; };
  btn.addEventListener('pointerdown', e => { if (e.button) return; aim(e); gather(hx, hy); stopHold(); hold = setInterval(() => gather(hx, hy), FE.HOLD_MS); });
  btn.addEventListener('pointermove', e => { if (hold) aim(e); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => btn.addEventListener(t, stopHold));
  addEventListener('blur', stopHold); document.addEventListener('visibilitychange', stopHold);
  btn.addEventListener('click', e => { if (e.detail === 0) gather(); });
  $('fz-grow').addEventListener('click', grow);
  $('fz-ext').addEventListener('click', extinguish);
  $('fz-up').addEventListener('click', () => FE.goto(2));

  // ---------------------------------------------------------------- the words and numbers on the page
  const cache = new WeakMap();
  const put = (el, html) => { if (cache.get(el) !== html) { cache.set(el, html); el.innerHTML = html; } };
  const txt = (el, t) => { if (el.textContent !== t) el.textContent = t; };

  function goalText() {
    const el = F().cur, e = fe(), cost = tierCost(e.tier), noun = vname(el, e.tier), V = verb(el);
    if (cost != null && e.count >= cost) return `Lo! The ${el} gathers. ${V}, noble one, and the ${noun} will grow.`;
    if (!e.tier && e.count < 10 && !lvE('gath') && !lvE('res')) return isStar() ? SINTRO : INTRO[el].replace('%s', place()) + ' Click it to build momentum.';
    if (cost == null) return `the ${noun} burns as large as it can. ${extWord()} it to take its crystals.`;
    return `gather ${FE.fmt(cost)} ${el} to ${V.toLowerCase()}: ${FE.fmt(e.count)} / ${FE.fmt(cost)}.${e.tier >= EXT_MIN ? ` or ${extWord()} it for crystals.` : ''}`;
  }
  function renderForest() {
    const f = F();
    if (!f.cur) { if (FE.state.cur) f.cur = FE.state.cur; else return; }
    if (!f.home) f.home = f.cur;                                                               // the element the game started on is always open
    if (!f.stats) f.stats = blankStats();
    if (!unlocked(f.cur)) f.cur = home();
    const s = FE.state, el = f.cur, e = fe(), cost = tierCost(e.tier), ready = cost != null && e.count >= cost, noun = vname(el, e.tier);
    page.dataset.el = el; page.dataset.mode = sceneMode();
    const cap1 = w => w.charAt(0).toUpperCase() + w.slice(1);
    txt($('fz-title'), `${cap1(el)} - ${cap1(noun)}`);                                         // e.g. "Earth - Mound", in the element's colour (--c)
    const g = $('fz-goal'); txt(g, goalText()); g.classList.toggle('ready', ready);
    IDS.forEach(id => {                                                                        // tabs and stores: only the elements that are open
      const t = $('ftab-' + id), on = id === el, open = unlocked(id);
      t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on));
      if (t.hidden === open) t.hidden = !open;
      const row = $('fsrow-' + id); if (row.hidden === open) row.hidden = !open;
      txt($('fsn-' + id), FE.fmt(f.els[id].count)); row.classList.toggle('cur', on); $('fsm-' + id).hidden = !on;
    });
    const fl = flow(el), gemLine = e.gems > 0 || lvE('ref', el) ? ` · ${FE.fmt(e.gems)} ${gemName(el)}` : '';
    txt($('fsr-' + el), `+${FE.fmt(rate(el))}/s${gemLine}`); txt($('fsc-' + el), `momentum ×${momMult(el).toFixed(2)} (full: ×${(1 + momCap(el)).toFixed(2)})`);
    txt($('fss-' + el), `${noun} · tier ${e.tier} · production ×${(mult(el)).toFixed(1)}`);
    txt($('fz-info'), cost == null ? `${noun} · tier ${e.tier}, as large as it gets` : `${noun}: ${FE.fmt(e.count)} / ${FE.fmt(cost)} ${el}`);
    $('fz-fill').style.width = (cost == null ? 100 : clamp(e.count / cost, 0, 1) * 100).toFixed(1) + '%';
    const gr = $('fz-grow'); gr.hidden = cost == null;
    if (cost != null) { txt(gr, `${verb(el)}: ${FE.fmt(cost)} ${el}`); gr.disabled = !ready || busy() || !!ex; }
    const xb = $('fz-ext'), armed = extArmed && Date.now() < extArmed; xb.hidden = e.tier < EXT_MIN;
    if (!xb.hidden) { const yc = yieldOf(e.tier); xb.disabled = busy() || !!ex; xb.classList.toggle('armed', !!armed); txt(xb, armed ? `click again: the ${isStar() ? 'star' : 'vessel'} and all progress are lost` : `${extWord()} the ${noun}: +${yc} ${el} crystal${yc === 1 ? '' : 's'}`); }
    BUILDS.forEach(b => {                                                                      // builds
      const card = $('fz-up-' + b), u = UPS[b], c = upCost(b), key = el + '.' + b;
      if ((e.count >= u.show && (!u.gems || e.gems > 0)) || f.seen[key]) f.seen[key] = true;
      card.hidden = !f.seen[key]; if (card.hidden) return;
      const [title, price, note] = card.children, n = e.up[b], E = lvE(b, el);
      let d;
      if (b === 'res') d = `full momentum multiplies ${el} by ${FE.fmt(MOM_STEP * TRAITS[el].cap)} more each (now up to ×${(1 + momCap(el)).toFixed(2)}). Click the vessel to build momentum; it drains when you stop`;
      else if (b === 'gath') d = `+${FE.GATHER_RATE}/s each (now +${FE.fmt(E * FE.GATHER_RATE * mult(el))}/s)`;
      else if (b === 'eng') d = `+${FE.ENGINE_RATE}/s each (now +${FE.fmt(E * FE.ENGINE_RATE * mult(el))}/s)`;
      else if (b === 'ref') d = `takes ${FE.fmt(REFINE.take * TRAITS[el].ref)} ${el} a second each (times your multiplier) and turns every ${REFINE.ratio} into one of ${gemName(el)}. Now: ${FE.fmt(fl.take)} ${el}/s into ${FE.fmt(fl.gems)} ${gemName(el)}/s`;
      else if (b === 'cat') d = `spends ${REFINE.use} of ${gemName(el)} a second each (times your multiplier) and pays ${FE.fmt(REFINE.ratio * REFINE.gain * TRAITS[el].cat)} ${el} for each one: ${FE.fmt(REFINE.gain * TRAITS[el].cat)}× what the refiner took. Now: up to ${FE.fmt(fl.out)} ${el}/s`;
      else d = `+${HARM_STEP * 100}% of all production each (now ×${FE.fmt(1 + HARM_STEP * E)})`;
      const owned = [3, 2, 1].filter(t => n[t]).map(t => `${n[t]}× ${nm(b, el, t)}`).join(', ');
      put(title, nm(b, el, 0) + (n[0] ? ` ×${n[0]}` : ''));
      put(price, `<span class="${e.count >= c ? 'have' : ''}">${FE.fmt(e.count)} / ${FE.fmt(c)}</span> ${el}`);
      // the card itself only shows the name, the price and the fusion dots; the rest is hover info (hover.js reads card._tip)
      put(note, `<span class="fuse-dots" aria-label="${n[0]} of ${FUSE_N} toward a fusion">${'●'.repeat(n[0])}${'○'.repeat(FUSE_N - n[0])}</span>`);
      card._tip = `<b>${nm(b, el, 0)}</b>${d}.<br>Buy ${FUSE_N} and they fuse into one ${nm(b, el, 1)}, worth ${FUSE_V}× as much: ${n[0]} of ${FUSE_N} so far.${owned ? `<br><span class="t-dim">Fused: ${owned}.</span>` : ''}`;
      card.disabled = e.count < c || busy() || !!ex;
    });
    const up = $('fz-up'); up.hidden = FE.view !== 0 || !s.layer2; up.classList.toggle('unlocked', s.layer2); up.setAttribute('aria-disabled', String(!s.layer2));   // shown once layer 2 is open
  }

  // the old star layer, now layer 3: its goal line used to say "Layer 2: Raise an Army" whenever layer 2 was open, which would
  // hide the star's own goal for good. ui.js only rewrites the line when its text changes, so we overwrite it here.
  function fixStarGoal() {
    const e = FE.E(), el = FE.el(), cost = FE.nextStarCost(), ready = cost != null && !e.exo && !e.strange && e.count >= cost;
    if (!el || ready || e.exo || e.strange) return;
    const have = cost != null && e.count >= cost ? 'ready.' : cost != null ? `${FE.fmt(e.count)} / ${FE.fmt(cost)}.` : '';
    const t = cost == null ? 'your star is as large as it can grow. collapse it for crystals.'
      : e.tier === 0 ? `gather ${FE.fmt(cost)} ${el} and condense it into a star: ${have}`
      : `condense a tier ${e.tier + 1} star: ${have}${e.tier >= FE.COLLAPSE_TIER ? ' or collapse this one.' : ''}`;
    txt($('goal'), t);
  }
  const oldRender = FE.render;
  FE.render = function () {
    oldRender();
    renderForest();
    navL3.hidden = gone() || FE.view !== 2 || !l3Open();
    navL2.hidden = gone() || FE.view !== 1;
    if (FE.view === 1) fixStarGoal();
  };

  // ---------------------------------------------------------------- moving between the layers
  // from the bottom: the forest (0), the army (2), the stars (1). Combat (3) is to the right of the army.
  let booted = false, lastNav = 0;
  const oldGoto = FE.goto;
  FE.goto = function (v, instant) {
    if (gone()) {                                                                    // the forest is gone: the old layers are back in their own places
      $('pages').classList.add('nf'); document.body.classList.add('nf');
      if (!booted) { booted = true; lateInit(); }
      return oldGoto.call(this, v === 0 ? 1 : v, instant);
    }
    if (!booted) { booted = true; v = 0; instant = true; lateInit(); }             // ui.js opens "layer 1" at the start: that is the forest now
    const s = FE.state;
    if (v === 1 && !l3Open()) return;
    if (v === 2 && !s.layer2) return;
    if (v === 3 && !FE.combat.active) return;
    FE.view = v;
    const pages = $('pages');
    pages.scrollTop = 0; pages.scrollLeft = 0;
    pages.classList.toggle('instant', !!instant);
    pages.dataset.view = String(v);
    document.body.classList.toggle('v2', v >= 2);
    document.body.classList.toggle('v3', v === 3);
    if (v === 2) FE.scatterDots();
    [['pageF', 0], ['page1', 1], ['page2', 2], ['page3', 3]].forEach(([id, n]) => { const p = $(id); p.inert = v !== n; p.setAttribute('aria-hidden', String(v !== n)); });
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => pages.classList.remove('instant')));
    FE.render();
  };
  function lateInit() {
    if (!F().cur && FE.state.cur) F().cur = FE.state.cur;
    vt = F().cur ? fe().tier : 0;
    const tu = FE.testingUnlock;                                                   // TESTING ONLY: it also opens layer 3
    if (tu) FE.testingUnlock = function () { F().l3 = true; return tu.apply(this, arguments); };
  }
  // the links
  $('nav-down').addEventListener('click', e => { if (gone()) return; e.stopImmediatePropagation(); FE.goto(0); }, true);   // the army's "layer 1" is the forest now
  navL3.addEventListener('click', () => FE.goto(1));
  navL2.addEventListener('click', () => FE.goto(2));

  // wheel, swipe and the arrow keys (controls.js would send them to the old numbering, so they are claimed here first)
  function nav(dir) {                                                              // -1 = up, 1 = down
    if (gone()) return;
    const now = performance.now();
    if (FE.collapsing || FE.condensing || FE.view === 3 || FE.modalOpen || now - lastNav < 900) return;
    const v = FE.view;
    if (dir < 0) { if (v === 0 && FE.state.layer2) { lastNav = now; FE.goto(2); } else if (v === 2 && l3Open()) { lastNav = now; FE.goto(1); } }
    else if (v === 1) { lastNav = now; FE.goto(2); } else if (v === 2) { lastNav = now; FE.goto(0); }
  }
  // (the buildings and the restoration page, views 4 and 5, use the wheel and touch themselves: buildings.js, restore.js)
  addEventListener('wheel', e => {
    if (gone() || FE.view >= 4 || FE.modalOpen || Math.abs(e.deltaY) < 12 || Math.abs(e.deltaX) > Math.abs(e.deltaY) || FE.inScroller(e.target)) return;
    e.stopPropagation(); nav(e.deltaY < 0 ? -1 : 1);
  }, { capture: true, passive: true });
  let ty = null, tx = null;
  addEventListener('touchstart', e => { if (gone() || FE.view >= 4 || FE.modalOpen) return; e.stopPropagation(); ty = FE.inScroller(e.target) ? null : e.touches[0].clientY; tx = e.touches[0].clientX; }, { capture: true, passive: true });
  addEventListener('touchend', e => {
    if (gone() || FE.view >= 4 || FE.modalOpen) return; e.stopPropagation();
    const dx = tx == null ? 0 : e.changedTouches[0].clientX - tx; tx = null;
    if (FE.view === 0 && FE.sideNav && Math.abs(dx) > 80 && (ty == null || Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - ty) * 1.5)) { ty = null; FE.sideNav(dx > 0 ? -1 : 1); return; }   // sideways on layer 1: the buildings or the restoration page
    if (ty == null) return; const d = e.changedTouches[0].clientY - ty; ty = null; if (Math.abs(d) > 70) nav(d > 0 ? -1 : 1);
  }, { capture: true, passive: true });

  // the keyboard on the forest: space gathers (hold it to repeat), the element's own letter gathers, another letter switches tabs
  let sh = null;
  const stopSpace = () => { clearInterval(sh); sh = null; };
  addEventListener('blur', stopSpace); document.addEventListener('visibilitychange', stopSpace);
  addEventListener('keyup', e => { if (e.key !== ' ' || FE.view !== 0) return; if (sh) { e.preventDefault(); e.stopPropagation(); } stopSpace(); }, true);
  addEventListener('keydown', e => {
    if (gone() || e.ctrlKey || e.metaKey || e.altKey || FE.modalOpen) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.stopPropagation(); nav(-1); return; }
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.stopPropagation(); nav(1); return; }
    if (FE.view !== 0) return;
    if (e.key === ' ') {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat || sh) return;
      gather(); sh = setInterval(() => { if (FE.view !== 0) stopSpace(); else gather(); }, FE.HOLD_MS);
      return;
    }
    const d = FE.ELEMENTS.find(x => x.key === e.key.toLowerCase());
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (d.id === F().cur) gather(); else switchEl(d.id);
  }, true);

  // ---------------------------------------------------------------- always running
  const oldRogue = FE.rogueChance;
  if (oldRogue) FE.rogueChance = () => l3Open() ? oldRogue() : 0;                   // no rogue stars in a sky nobody has been to yet
  let lastT = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastT) / 1000, 3600); lastT = t;
    if (gone()) return;
    const f = F(); if (!f.cur) return;
    if (!ex) mom = Math.max(0, mom - TRAITS[f.cur].decay * dt);                       // momentum drains when you stop clicking
    let made = 0;
    IDS.forEach(k => {
      if (!unlocked(k)) return;
      const e = f.els[k], r = rate(k) * dt; e.count += r; made += r;
      const fl = flow(k);                                                              // the refiner and the catalyst
      if (fl.take > 0) { const take = Math.min(fl.take * dt, e.count); e.count -= take; e.gems += take / REFINE.ratio; }
      if (fl.use > 0 && e.gems > 0) { const use = Math.min(fl.use * dt, e.gems); e.gems -= use; const out = use * REFINE.ratio * REFINE.gain * TRAITS[k].cat; e.count += out; made += out; }
    });
    MODS.onGain(made);
    if (l3Open() && !f.l3seen && !FE.modalOpen && !(FE.combat && FE.combat.active)) {
      f.l3seen = true; FE.save();
      FE.toast('Above the army, the sky has opened: layer 3. The old stars are waiting.', 6400);
    }
  }, 100);
  requestAnimationFrame(frame);
});
