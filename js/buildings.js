/* buildings.js - layer 1, to the left of the forest: the building map. It opens when a vessel has grown for the first time.
 *
 * Buildings are bought with essence, kept in the inventory strip at the bottom, and placed on a grid map. On the map you can
 * zoom (the wheel, or the buttons), pan (drag empty ground), drag a building from the inventory onto the map, drag a placed
 * building somewhere else, and click a placed building for what it does and the option to take it back into the inventory.
 *
 * Essence is made by an elemental nexus (one per element, never more). The first one, of the element the game started on, is
 * free when the map opens. Owning the nexus of another element opens that element on layer 1. Once an element has reached its
 * 20% of the restoration bar (restore.js) its nexus can be upgraded: that makes more essence and amplifies every synergy that
 * element is part of.
 *
 * Amplifiers (1 x 2, they face one way): the building in front of one works 1.2 times as well. An amplifier in front of another
 * passes its boost on, so a chain of them boosts the building at its tip once for every amplifier in the chain.
 * The buildings (TYPES): the nexus, the four trial grounds (one per element, one purchase each: each opens that element's mini-game), the resonance
 * totem (a small production multiplier, bought in bulk), the spawning well (makes units), and two that help in combat: the
 * healing spring (units in battle mend over time) and the war banner (units hit harder and last longer).
 *
 * Synergies (SYN): two placed buildings of different elements that stand close together (at most one empty tile between them)
 * are linked. Every link of a pair of elements makes that pair's synergy stronger; each synergy raises the production of both
 * elements, plus one effect of its own. Links are drawn on the map.
 *
 * What it gives the rest of the game: FE.bldMult(element) (layer 1 production, forest.js), FE.combatRegen() (combat.js),
 * FE.unitStats (wrapped: attack and health), units from spawning wells, quests and mini-games (forestplay.js asks FE.bld.has),
 *. FE.bld is the interface.
 * Load after worldmap.js and before restore.js and onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const plural = (n, w) => `${FE.fmt(n)} ${w}${n === 1 ? '' : 's'}`;

  // ---------------------------------------------------------------- numbers
  // cost: essence for the first; grow: each one after costs that many times more. size: tiles on a side.
  const TYPES = {
    nexus:    { name: 'Elemental Nexus', size: 2, short: 'nexus',  text: 'Makes essence. Owning it opens its element on layer 1. Only one per element.' },
    trial:    { name: 'Trial Ground',    size: 1, cost: 30, grow: 1,    short: 'trial ground', once: true, text: 'Unlocks this element\u2019s mini-game on layer 1 while it stands on the map. You can only buy one for each element.' },
    totem:    { name: 'Resonance Totem', size: 1, cost: 8,  grow: 1.1,  short: 'totem',  bulk: true, text: 'Its element makes 2% more on layer 1. Cheap, and made to be bought in bulk.' },
    well:     { name: 'Spawning Well',   size: 1, cost: 50, grow: 1.35, short: 'well',   text: 'Makes a unit of its element every 45 seconds.' },
    spring:   { name: 'Healing Spring',  size: 1, cost: 80, grow: 1.5,  short: 'spring', text: 'In battle, every unit mends 1% of its health a second (up to 6% from all springs).' },
    banner:   { name: 'War Banner',      size: 1, cost: 80, grow: 1.5,  short: 'banner', text: 'Every unit deals 8% more damage and has 4% more health.' },
    amp:      { name: 'Amplifier',       w: 1, h: 2, cost: 60, grow: 1.4,  short: 'amplifier', turn: true, text: 'Faces one way (the arrows). The building in front of it works 1.2 times as well. An amplifier in front of another passes its boost on: a chain boosts the building at its tip once for each amplifier in it.' },
    pylon:    { name: 'Conduit Pylon',   size: 1, cost: 90, grow: 1.3,  short: 'pylon',  text: 'Its element makes 8% more on layer 1. One tile only, so it fits where a small map is crowded.' },
    drum:     { name: 'Rhythm Drum',     size: 1, cost: 70, grow: 1.35, short: 'drum',   text: 'Its element\u2019s momentum can climb 0.2 higher, and drains 12% slower.' },
    foundry:  { name: 'Great Foundry',   size: 2, cost: 400, grow: 1.6, short: 'foundry', text: 'A big hall: its element makes 45% more on layer 1.' }
  };
  const SHOP = ['trial', 'totem', 'pylon', 'foundry', 'drum', 'amp', 'well', 'spring', 'banner'];
  const PYLON_STEP = .08, FOUNDRY_STEP = .45, DRUM_CAP = .2, DRUM_SLOW = .12;
  const AMP_STEP = () => FE.has('bamp') ? 1.3 : 1.2;                       // what one amplifier multiplies by (a skill raises it)
  // a building's footprint: its width and height in tiles, turned when it faces east or west
  const tw = t => t.w || t.size, th = t => t.h || t.size;
  const dims = b => { const t = TYPES[b.type]; return (b.r | 0) % 2 ? { w: th(t), h: tw(t) } : { w: tw(t), h: th(t) }; };
  const NEXUS_COST = [0, 120, 700, 4000];               // by how many nexuses you own already (the first one is free)
  const NEXUS_UP = [0, 600, 2500, 9000];               // upgrade to level 2, 3, 4
  const NEXUS_MAX = 4, ESS_RATE = .4, WELL_SEC = 45, TOTEM_STEP = .02;
  const GRID0 = { cols: 9, rows: 7 }, EXPAND = { cost: 40, grow: 2.2, add: 2, max: 25 };
  // pairs are sorted by name: air, earth, fire, water
  const SYN = {
    'fire+water':  { name: 'Steam',        prod: .05, essence: .04, more: s => `essence +${pc(.04 * s)}` },
    'earth+fire':  { name: 'Magma',        prod: .05, hp: .04,      more: s => `unit health +${pc(.04 * s)}` },
    'air+fire':    { name: 'Wildfire',     prod: .05, atk: .04,     more: s => `unit damage +${pc(.04 * s)}` },
    'earth+water': { name: 'Fertile Soil', prod: .05, regen: .002,  more: s => `units mend +${(.2 * s).toFixed(1)}% health a second in battle` },
    'air+water':   { name: 'Storm',        prod: .05, spawn: .08,   more: s => `spawning wells +${pc(.08 * s)} faster` },
    'air+earth':   { name: 'Dust Devil',   prod: .05, totem: .1,    more: s => `totems +${pc(.1 * s)} stronger` }
  };
  const pc = x => `${Math.round(x * 100)}%`;
  const GAME_NAME = { air: 'Firefly Catch', fire: 'Stoke the Fire', water: 'Dowsing', earth: 'Cairn Stacking' };
  const owned = (type, el) => B().list.some(b => b.type === type && b.el === el);      // bought already (placed or in the inventory)
  const pairKey = (a, b) => [a, b].sort().join('+');

  // ---------------------------------------------------------------- state
  // list: every building owned: { id, type, el, x, y, on } (on = placed on the map at x, y; otherwise in the inventory)
  const blank = () => ({ essence: 0, made: 0, cols: GRID0.cols, rows: GRID0.rows, expands: 0, nexus: Object.fromEntries(IDS.map(k => [k, 0])), list: [], nextId: 1, given: false, bought: {}, well: {} });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { bld: blank() });
  if (!FE.state.bld) FE.state.bld = blank();
  const B = () => FE.state.bld || (FE.state.bld = blank());
  const placed = () => B().list.filter(b => b.on);
  const priceOf = type => Math.ceil(TYPES[type].cost * Math.pow(TYPES[type].grow, B().bought[type] || 0) * (FE.has('bcheap') ? .85 : 1));
  const nexusCount = () => IDS.filter(k => B().nexus[k] > 0).length;
  const open = () => !!(FE.state.layer2 || IDS.some(k => { const st = (FOR.state().stats || {})[k]; return st && st.grows > 0; }));   // a vessel has grown once
  const amp = el => 1 + .5 * Math.max(0, (B().nexus[el] || 1) - 1);        // a nexus upgrade amplifies its element's synergies

  // ---------------------------------------------------------------- what the map adds up to (worked out again whenever it changes)
  let dirty = true, eff = null;
  function compute() {
    const P = placed(), links = [], pairs = {}, n = {}, ampLinks = [], step = AMP_STEP();
    const tileAt = (x, y) => P.find(b => { const d = dims(b); return x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h; });
    const front = b => { const d = dims(b), r = (b.r | 0) % 4; return r === 0 ? [b.x, b.y - 1] : r === 1 ? [b.x + d.w, b.y] : r === 2 ? [b.x, b.y + d.h] : [b.x - 1, b.y]; };
    for (const a of P) if (a.type === 'amp') {                                   // follow the chain of amplifiers to the building at its tip
      let t = tileAt(...front(a)); const first = t, seen = new Set([a]);
      while (t && t.type === 'amp' && !seen.has(t)) { seen.add(t); t = tileAt(...front(t)); }
      if (first) ampLinks.push({ a, t: first });
      if (t && t.type !== 'amp') n[t.id] = (n[t.id] || 0) + 1;
    }
    const bo = b => Math.pow(step, n[b.id] || 0);                                // how much the amplifiers in front of a building multiply it
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]; if (a.el === b.el) continue;
      const da = dims(a), db = dims(b);
      const gx = Math.max(0, a.x - (b.x + db.w), b.x - (a.x + da.w)), gy = Math.max(0, a.y - (b.y + db.h), b.y - (a.y + da.h));
      if (gx > 1 || gy > 1) continue;
      const key = pairKey(a.el, b.el); links.push({ a, b, key });
      pairs[key] = (pairs[key] || 0) + (amp(a.el) * bo(a) + amp(b.el) * bo(b)) / 2;
    }
    const strength = Object.fromEntries(Object.keys(pairs).map(k => [k, Math.pow(pairs[k], .85)]));
    const prod = Object.fromEntries(IDS.map(k => [k, 0])), x = { essence: 0, hp: 0, atk: 0, regen: 0, spawn: 0, totem: 0 };
    for (const k in strength) {
      const s = strength[k], d = SYN[k];
      k.split('+').forEach(el => { prod[el] += d.prod * s; });
      ['essence', 'hp', 'atk', 'regen', 'spawn', 'totem'].forEach(f => { if (d[f]) x[f] += d[f] * s; });
    }
    const of = (type, el) => P.filter(b => b.type === type && (!el || b.el === el));
    const count = (type, el) => of(type, el).length;
    const sum = (type, el) => of(type, el).reduce((t, b) => t + bo(b), 0);        // the same, with each building counted at its boosted worth
    eff = { links, ampLinks, strength, prod, x, count, sum, boost: bo, boosts: n, step };
    dirty = false;
  }
  const E = () => { if (dirty || !eff || eff.step !== AMP_STEP()) compute(); return eff; };
  const changed = () => { dirty = true; FE.save(); };

  FE.bldMult = k => { const e = E(); return (1 + TOTEM_STEP * e.sum('totem', k) * (1 + e.x.totem) + PYLON_STEP * e.sum('pylon', k) + FOUNDRY_STEP * e.sum('foundry', k)) * (1 + e.prod[k]); };
  FE.bldMom = k => { const e = E(), d = e.sum('drum', k); return { cap: DRUM_CAP * d, slow: 1 / (1 + DRUM_SLOW * d) }; };       // read by forest.js
  FE.combatRegen = () => { const e = E(), n = e.count('spring'); return (n ? Math.min(.06, .01 * n) * e.sum('spring') / n : 0) + e.x.regen; };
  const oldStats = FE.unitStats;
  FE.unitStats = id => {
    const st = oldStats(id), e = E(), r = v => Math.round(v * 10) / 10, ban = e.sum('banner');
    return { hp: r(st.hp * (1 + .04 * ban + e.x.hp)), atk: r(st.atk * (1 + .08 * ban + e.x.atk)) };
  };
  const essRate = () => {
    const e = E();
    let r = 0;
    for (const b of placed()) if (b.type === 'nexus') { const lv = B().nexus[b.el] || 1, t = FOR.state().els[b.el].tier; r += ESS_RATE * lv * (1 + .25 * t) * e.boost(b); }
    return r * (1 + e.x.essence) * (FE.has('bess') ? 1.5 : 1);
  };

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageB{background:#05070d;color:#e9eefc;user-select:none;-webkit-user-select:none}
/* the pages sit on a grid: the stars above the army, the army above the forest, the combat to the right of the army, and the buildings,
   the forest and the world side by side on the bottom row */
#pageB{transform:translateX(-100%)}
#pages[data-view="1"] #pageB{transform:translate(-100%,200%)}#pages[data-view="2"] #pageB{transform:translate(-100%,100%)}
#pages[data-view="3"] #pageB{transform:translate(-200%,100%)}#pages[data-view="5"] #pageB{transform:translateX(-200%)}#pages[data-view="4"] #pageB{transform:none}
#pages[data-view="0"] #page3{transform:translate(100%,-100%)}#pages[data-view="1"] #page3{transform:translate(100%,100%)}
#pages[data-view="4"] #page2{transform:translate(100%,-100%)}#pages[data-view="4"] #page3{transform:translate(200%,-100%)}
#pages[data-view="4"] #pageF{transform:translateX(100%)}#pages[data-view="4"] #page1{transform:translate(100%,-200%)}
#bm-go{top:34px;left:124px;transform:none}
@media (max-width:860px){#bm-go{left:76px;top:20px}}
#bm-cv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}#bm-cv.pan{cursor:grabbing}
.bm-top{position:absolute;left:140px;right:330px;top:16px;pointer-events:none;text-shadow:0 0 10px #000}
.bm-top h2{margin:0;font-weight:normal;font-size:1.5em;letter-spacing:.06em}.bm-top p{margin:4px 0 0;color:#aab4d8;font-size:.92em}
.bm-side{position:absolute;right:14px;top:14px;bottom:150px;width:300px;overflow-y:auto;padding:12px 14px;border:1px solid rgba(160,185,255,.34);border-radius:10px;background:linear-gradient(160deg,rgba(14,20,48,.86),rgba(5,8,22,.9));line-height:1.4;font-size:.92em}
.bm-side h4{margin:12px 0 6px;font-weight:normal;font-size:.78em;letter-spacing:.12em;text-transform:uppercase;color:#8d9bc4}.bm-side h4:first-child{margin-top:0}
.bm-ess{font-size:1.5em;letter-spacing:.03em}.bm-ess small{font-size:.6em;color:#aab4d8;margin-left:6px}
.bm-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:5px 0;border-top:1px solid rgba(170,190,255,.12)}
.bm-row .nm{flex:1 1 9em;min-width:0}.bm-row .nm small{display:block;color:#8d9bc4;font-size:.85em}
.bm-side button,.bm-pop button,.bm-zoom button{font:inherit;font-size:.9em;color:#e9eefc;background:rgba(255,255,255,.05);border:1px solid rgba(190,205,255,.5);border-radius:6px;padding:2px 9px;cursor:pointer}
.bm-side button:hover:not(:disabled),.bm-pop button:hover:not(:disabled),.bm-zoom button:hover{background:rgba(190,205,255,.18)}
.bm-side button:disabled,.bm-pop button:disabled{color:#6c7799;border-color:rgba(190,205,255,.2);cursor:default}
.bm-side button.elb{width:1.9em;padding:2px 0;border-color:var(--c);color:var(--c)}
.bm-syn{padding:3px 0;color:#8d9bc4}.bm-syn.on{color:#e9eefc}.bm-syn b{font-weight:normal;color:#ffd36b}.syn-k{cursor:help;border-bottom:1px dotted currentColor}.bm-syn.on b{color:#9fe8c0}
.bm-zoom{position:absolute;left:24px;bottom:150px;display:flex;flex-direction:column;gap:6px}
.bm-zoom button{width:2.2em;height:2.2em;padding:0;font-size:1.05em;background:rgba(8,12,30,.85)}
.bm-inv{position:absolute;left:14px;right:14px;bottom:42px;height:96px;display:flex;align-items:stretch;gap:8px;padding:8px 10px;overflow-x:auto;overflow-y:hidden;border:1px solid rgba(160,185,255,.34);border-radius:10px;background:linear-gradient(160deg,rgba(14,20,48,.88),rgba(5,8,22,.92));scrollbar-width:thin}
.bm-inv .lbl{flex:none;align-self:center;writing-mode:vertical-rl;transform:rotate(180deg);font-size:.72em;letter-spacing:.14em;text-transform:uppercase;color:#8d9bc4}
.bm-inv .empty{align-self:center;color:#8d9bc4;font-size:.92em;padding-left:6px}
.bm-card{flex:none;width:78px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:1px solid color-mix(in srgb,var(--c) 50%,transparent);border-radius:8px;background:rgba(8,12,30,.7);cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;font-size:.78em;color:#cdd7f5;position:relative}
.bm-card:hover{box-shadow:0 0 14px -4px var(--c)}.bm-card img{width:40px;height:40px;pointer-events:none}.bm-card i{position:absolute;right:5px;top:3px;font-style:normal;color:#fff}
.bm-ghost{position:fixed;z-index:80;width:52px;height:52px;margin:-26px 0 0 -26px;pointer-events:none;opacity:.85;filter:drop-shadow(0 0 8px #fff)}
.bm-pop{position:absolute;z-index:10;width:250px;padding:10px 12px;border:1px solid rgba(190,205,255,.5);border-radius:10px;background:rgba(5,8,26,.97);box-shadow:0 0 30px -8px rgba(150,175,255,.8);line-height:1.4;font-size:.9em}
.bm-pop h5{margin:0 0 4px;font-weight:normal;font-size:1.15em}.bm-pop p{margin:4px 0;color:#aab4d8}.bm-pop .good{color:#9fe8c0}.bm-pop .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.side-nav{position:absolute;top:50%;z-index:6;transform:translateY(-50%);font:inherit;font-size:.875em;color:#cdd7f5;background:rgba(8,12,30,.55);border:1px solid rgba(190,205,255,.35);border-radius:8px;padding:8px 10px;cursor:pointer;letter-spacing:.04em;text-shadow:0 0 6px #000}
.side-nav:hover{color:#fff;border-color:#aebcff;box-shadow:0 0 14px -4px #aebcff}.side-nav.left{left:8px}.side-nav.right{right:8px}
#bm-back{top:auto;bottom:150px;transform:none;right:330px}
@media (max-width:860px){.bm-side{top:auto;bottom:146px;height:34vh;left:14px;width:auto}.bm-top{left:90px;right:14px}.bm-zoom{bottom:auto;top:90px;left:auto;right:14px}#bm-back{right:14px;bottom:auto;top:14px}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageB'; page.setAttribute('aria-label', 'buildings'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="bm-cv" aria-label="the building map"></canvas>
    <header class="bm-top"><h2>The Building Map</h2><p id="bm-sub"></p></header>
    <div class="bm-zoom"><button type="button" id="bm-zin" aria-label="zoom in">+</button><button type="button" id="bm-zout" aria-label="zoom out">&minus;</button><button type="button" id="bm-zfit" aria-label="show the whole map">&#9635;</button><button type="button" id="bm-rot" aria-label="turn the amplifiers in the inventory (or the one you are holding)" title="turn (R)">&#8635;</button></div>
    <aside class="bm-side" id="bm-side"></aside>
    <div class="bm-inv" id="bm-inv"></div>
    <div class="bm-pop" id="bm-pop" hidden></div>
    <button class="side-nav right" id="bm-back" type="button">layer 1 &#9654;</button>`;
  $('pages').appendChild(page);
  const go = document.createElement('button');                                   // on layer 1 (the forest page), left, halfway down: the way to the buildings
  go.className = 'side-nav left'; go.id = 'bm-go'; go.type = 'button'; go.hidden = true; go.innerHTML = '&#9664; buildings';
  $('pageF').appendChild(go);
  go.addEventListener('click', () => FE.goto(4));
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

  // ---------------------------------------------------------------- drawing a building (also used for the inventory icons)
  function drawIcon(c, type, el, s, t) {                  // centred on 0, 0; s = one tile in pixels
    const p = FE.PAL[el], col = p.glow, k = s / 56;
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
      if (type === 'trial') {
        for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; c.beginPath(); c.rect(Math.cos(a) * s * .24 - 3 * k, Math.sin(a) * s * .2 - 6 * k, 6 * k, 12 * k); c.fill(); c.stroke(); }
        c.fillStyle = rgba(col, .7 + .3 * Math.sin(t * 3)); c.beginPath(); c.arc(0, 0, 4 * k, 0, TAU); c.fill();
      } else if (type === 'totem') {
        c.beginPath(); c.moveTo(0, s * .3); c.lineTo(0, -s * .3); c.stroke();
        [[-.22, 7], [-.02, 9], [.18, 7]].forEach(([y, r]) => { c.beginPath(); c.moveTo(-r * k, y * s); c.lineTo(0, y * s - r * k * .8); c.lineTo(r * k, y * s); c.lineTo(0, y * s + r * k * .8); c.closePath(); c.fill(); c.stroke(); });
      } else if (type === 'well') {
        c.beginPath(); c.ellipse(0, s * .05, s * .28, s * .14, 0, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(-s * .28, s * .05); c.lineTo(-s * .28, s * .2); c.moveTo(s * .28, s * .05); c.lineTo(s * .28, s * .2); c.stroke();
        const u = (t * .6) % 1; c.fillStyle = rgba(col, 1 - u); c.beginPath(); c.arc(0, s * .02 - u * s * .3, 3 * k, 0, TAU); c.fill();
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
    const p = FE.PAL[el], col = p.glow, k = s / 56;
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
  const iconCache = {};
  function iconUrl(type, el) {
    const key = type + el; if (iconCache[key]) return iconCache[key];
    const cv = document.createElement('canvas'); cv.width = cv.height = 96;
    const c = cv.getContext('2d'); c.translate(48, 48);
    if (type === 'amp') drawAmp(c, el, 46, 0); else drawIcon(c, type, el, type === 'nexus' || type === 'foundry' ? 48 : 80, 0);
    return (iconCache[key] = cv.toDataURL());
  }

  // ---------------------------------------------------------------- the camera
  const cv = $('bm-cv'), ctx = cv.getContext('2d'), TS = 56;
  let W = 0, H = 0, dpr = 1, zoom = 1, ox = 0, oy = 0, T = 0, fitted = false;
  const visArea = () => {                                                       // the part of the page not covered by the panels
    const narrow = matchMedia('(max-width: 860px)').matches;
    return narrow ? { x0: 0, y0: 80, x1: W, y1: H * .66 - 150 } : { x0: 120, y0: 70, x1: W - 330, y1: H - 150 };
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
  const at = (x, y, skip) => placed().find(b => { if (b === skip) return false; const d = dims(b); return x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h; });
  function fits(b, x, y) {
    const d = dims(b);
    if (x < 0 || y < 0 || x + d.w > B().cols || y + d.h > B().rows) return false;
    for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) if (at(x + i, y + j, b)) return false;
    return true;
  }
  function place(b, x, y) { if (!fits(b, x, y)) return false; b.x = x; b.y = y; b.on = true; changed(); FE.render(); if (FE.sfx) FE.sfx('build'); return true; }
  // turning an amplifier: while you hold one, R turns it; on a placed one, the Turn button; with neither, R (and the button on the left) turns
  // the amplifiers waiting in the inventory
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
    return `<b>${b.el} ${t.short}</b>${t.text}<br><span class="t-dim">Click for more. Drag to move it.</span>`;
  }, 'top');

  // ---------------------------------------------------------------- the pop-up on a placed building
  const pop = $('bm-pop');
  function closePop() { sel = null; pop.hidden = true; }
  function synOf(b) { return E().links.filter(l => l.a === b || l.b === b).map(l => (l.a === b ? l.b : l.a)); }
  function popHtml(b) {
    const t = TYPES[b.type], others = synOf(b);
    let h = `<h5>${b.el[0].toUpperCase() + b.el.slice(1)} ${t.name.replace('Elemental ', '').toLowerCase()}</h5><p>${t.text}</p>`;
    if (b.type === 'nexus') {
      const lv = B().nexus[b.el], can = FE.restore && FE.restore.milestone(b.el), cost = NEXUS_UP[lv];
      h += `<p>Level ${lv} of ${NEXUS_MAX}: ${FE.fmt(ESS_RATE * lv * (1 + .25 * FOR.state().els[b.el].tier) * E().boost(b))} essence a second. Synergies with ${b.el} ×${amp(b.el).toFixed(1)}.</p>`;
      if (lv < NEXUS_MAX) h += can ? '' : `<p>Upgrades open once ${b.el} has filled its 20% of the restoration bar.</p>`;
    }
    if (b.type === 'well') h += `<p>Next ${b.el} unit in ${Math.ceil((1 - (B().well[b.id] || 0)) * WELL_SEC / ((1 + E().x.spawn) * E().boost(b)))} s.</p>`;
    const nb = E().boosts[b.id] || 0;
    if (nb) h += `<p class="good">Amplified by ${nb} amplifier${nb === 1 ? '' : 's'}: ×${E().boost(b).toFixed(2)}.</p>`;
    if (b.type === 'amp') { const l = E().ampLinks.find(x => x.a === b); h += `<p>${l ? `Boosting the ${l.t.el} ${TYPES[l.t.type].short} in front of it${l.t.type === 'amp' ? ', and so everything it points to' : ''}.` : 'Nothing stands in front of it.'}</p>`; }
    h += others.length ? `<p class="good">Linked to ${others.map(o => `${o.el} ${TYPES[o.type].short}`).join(', ')}: ${[...new Set(others.map(o => pairKey(b.el, o.el)))].map(k => `<b class="syn-k" data-syn="${k}">${SYN[k].name}</b>`).join(', ')}.</p>` : '<p>No synergy yet: place a building of another element next to it.</p>';
    h += '<div class="btns">';
    if (b.type === 'trial') h += `<button type="button" data-a="games">Play: ${GAME_NAME[b.el]}</button>`;
    if (b.type === 'nexus' && B().nexus[b.el] < NEXUS_MAX) { const lv = B().nexus[b.el], ok = FE.restore && FE.restore.milestone(b.el); h += `<button type="button" data-a="up" ${!ok || B().essence < NEXUS_UP[lv] ? 'disabled' : ''}>Upgrade: ${FE.fmt(NEXUS_UP[lv])} essence</button>`; }
    if (TYPES[b.type].turn) h += '<button type="button" data-a="turn">Turn</button>';
    h += '<button type="button" data-a="take">Take into inventory</button><button type="button" data-a="close">Close</button></div>';
    return h;
  }
  let popSig = '';
  function openPop(b) { sel = b; popSig = ''; pop.hidden = false; renderPop(); }
  function renderPop() {
    if (!sel) return;
    if (!sel.on) { closePop(); return; }
    const h = popHtml(sel); if (h !== popSig) { popSig = h; pop.innerHTML = h; }
    const n = dims(sel).w, x = ox + (sel.x + n) * TS * zoom + 10, y = oy + sel.y * TS * zoom;
    pop.style.left = clamp(x + 260 > W - 320 ? ox + sel.x * TS * zoom - 260 : x, 8, W - 260) + 'px';
    pop.style.top = clamp(y, 60, H - pop.offsetHeight - 150) + 'px';
  }
  pop.addEventListener('click', e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a || !sel) return;
    const b = sel;
    if (a === 'take') retrieve(b);
    else if (a === 'turn') turnPlaced(b);
    else if (a === 'close') closePop();
    else if (a === 'games') { closePop(); FOR.showGames(); }
    else if (a === 'up') upgradeNexus(b.el);
  });

  // ---------------------------------------------------------------- buying
  function addBuilding(type, el, on) {
    const b = { id: B().nextId++, type, el, x: 0, y: 0, r: 0, on: false };
    B().list.push(b);
    if (on) { const s = freeSpot(b); if (s) { b.x = s[0]; b.y = s[1]; b.on = true; } }
    changed();
    return b;
  }
  function buy(type, el, n) {
    if (!FE.elementOpen(el) && !B().nexus[el]) return;
    if (TYPES[type].once && owned(type, el)) return;                       // one per element, for good
    let got = 0;
    for (let i = 0; i < (TYPES[type].once ? 1 : n || 1); i++) {
      const c = priceOf(type); if (B().essence < c) break;
      B().essence -= c; B().bought[type] = (B().bought[type] || 0) + 1; addBuilding(type, el, false); got++;
    }
    if (got) { if (FE.sfx) FE.sfx('build'); FE.render(); }
  }
  function buyNexus(el) {
    if (B().nexus[el]) return;
    const c = NEXUS_COST[nexusCount()]; if (B().essence < c) return;
    B().essence -= c; B().nexus[el] = 1; addBuilding('nexus', el, false);
    FE.toast(`The ${el} nexus is yours. ${el[0].toUpperCase() + el.slice(1)} is open on layer 1. Drag the nexus from the inventory onto the map: it only makes essence there.`, 7000);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  function upgradeNexus(el) {
    const lv = B().nexus[el], c = NEXUS_UP[lv];
    if (!lv || lv >= NEXUS_MAX || !(FE.restore && FE.restore.milestone(el)) || B().essence < c) return;
    B().essence -= c; B().nexus[el]++; changed(); popSig = '';
    FE.toast(`The ${el} nexus is now level ${B().nexus[el]}: more essence, and every ${el} synergy is stronger.`, 5000);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
  }
  function expand() {
    const c = Math.ceil(EXPAND.cost * Math.pow(EXPAND.grow, B().expands) * (FE.has('bland') ? .5 : 1));
    if (B().cols >= EXPAND.max || B().essence < c) return;
    B().essence -= c; B().expands++; B().cols = Math.min(EXPAND.max, B().cols + EXPAND.add); B().rows = Math.min(EXPAND.max, B().rows + EXPAND.add);
    changed(); FE.render();
  }

  // ---------------------------------------------------------------- the side panel and the inventory (only rebuilt when they change)
  const side = $('bm-side'), inv = $('bm-inv');
  let bulk = 1, sideSig = '', invSig = '';
  function sideHtml() {
    const s = B(), e = E(), open = IDS.filter(k => s.nexus[k] > 0);
    let h = `<h4>Essence</h4><div class="bm-ess">${FE.fmt(s.essence)}<small>+${FE.fmt(essRate())}/s</small></div>`;
    h += '<h4>Elemental nexus</h4>';
    IDS.forEach(k => {
      const lv = s.nexus[k], c = NEXUS_COST[nexusCount()];
      h += `<div class="bm-row" style="--c:${FE.PAL[k].glow}"><span class="nm">${k}<small>${lv ? `level ${lv} of ${NEXUS_MAX}${s.list.some(b => b.type === 'nexus' && b.el === k && b.on) ? '' : ' · in the inventory'}` : 'opens ' + k + ' on layer 1'}</small></span>`
        + (lv ? (lv < NEXUS_MAX ? `<button type="button" data-a="nup" data-el="${k}" ${!(FE.restore && FE.restore.milestone(k)) || s.essence < NEXUS_UP[lv] ? 'disabled' : ''} title="${FE.restore && FE.restore.milestone(k) ? '' : `opens once ${k} has filled its 20% of the restoration bar`}">upgrade ${FE.fmt(NEXUS_UP[lv])}</button>` : '<small>max</small>')
              : `<button type="button" data-a="nexus" data-el="${k}" ${s.essence < c ? 'disabled' : ''}>buy ${FE.fmt(c)}</button>`) + '</div>';
    });
    h += `<h4>Buildings <button type="button" data-a="bulk" style="float:right;font-size:.85em">buy ×${bulk}</button></h4>`;
    SHOP.forEach(type => {
      const t = TYPES[type], c = priceOf(type), n = type === 'totem' ? bulk : 1;
      h += `<div class="bm-row" data-tip-type="${type}"><span class="nm">${t.name}<small>${FE.fmt(c)} essence${n > 1 ? ` each (×${n})` : ''}</small></span>`
        + open.map(k => `<button type="button" class="elb" style="--c:${FE.PAL[k].glow}" data-a="buy" data-t="${type}" data-el="${k}" aria-label="buy a ${k} ${t.short}" ${s.essence < c || (t.once && owned(type, k)) ? 'disabled' : ''}>${t.once && owned(type, k) ? '\u2713' : k[0].toUpperCase()}</button>`).join('') + '</div>';
    });
    const ec = Math.ceil(EXPAND.cost * Math.pow(EXPAND.grow, s.expands) * (FE.has('bland') ? .5 : 1));
    h += `<h4>The map</h4><div class="bm-row"><span class="nm">${s.cols} × ${s.rows} tiles<small>${s.cols >= EXPAND.max ? 'as large as it gets' : `+${EXPAND.add} each way`}</small></span>${s.cols >= EXPAND.max ? '' : `<button type="button" data-a="expand" ${s.essence < ec ? 'disabled' : ''}>expand ${FE.fmt(ec)}</button>`}</div>`;
    h += '<h4>Synergies</h4>';
    Object.keys(SYN).forEach(k => {
      const d = SYN[k], st = e.strength[k] || 0, [a, b] = k.split('+');
      h += `<div class="bm-syn ${st ? 'on' : ''}"><b class="syn-k" data-syn="${k}">${d.name}</b> (${a} + ${b})${st ? `: ${a} and ${b} +${pc(d.prod * st)}, ${d.more(st)}` : ': place them side by side'}</div>`;
    });
    return h;
  }
  side.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'buy') buy(b.dataset.t, b.dataset.el, b.dataset.t === 'totem' ? bulk : 1);
    else if (a === 'nexus') buyNexus(b.dataset.el);
    else if (a === 'nup') upgradeNexus(b.dataset.el);
    else if (a === 'expand') expand();
    else if (a === 'bulk') { bulk = bulk === 1 ? 10 : bulk === 10 ? 50 : 1; }
    sideSig = ''; renderPage();
  });
  // hovering a synergy's name shows what it does: per link, and what it adds up to right now
  const synTip = k => {
    const d = SYN[k], st = E().strength[k] || 0, [a, b] = k.split('+');
    return `<b>${d.name}</b>${a} + ${b}. Place a ${a} building and a ${b} building side by side (at most one empty tile between them): that is one link.<br>`
      + `Each link: ${a} and ${b} produce +${pc(d.prod)}, and ${d.more(1)}.<br>`
      + (st ? `<span class="t-good">Now, ${st} link${st === 1 ? '' : 's'}: ${a} and ${b} +${pc(d.prod * st)}, ${d.more(st)}.</span>` : '<span class="t-dim">No links yet.</span>');
  };
  if (FE.tip) FE.tip(pop, (el, t) => { const k = t.closest && t.closest('.syn-k'); return k ? synTip(k.dataset.syn) : ''; }, 'top');
  if (FE.tip) FE.tip(side, (el, t) => {
    const sk = t.closest && t.closest('.syn-k'); if (sk) return synTip(sk.dataset.syn);
    const r = t.closest && t.closest('[data-tip-type]'); if (!r) return '';
    const ty = TYPES[r.dataset.tipType]; return `<b>${ty.name}</b>${ty.text}<br><span class="t-dim">${ty.once ? 'Click an element\u2019s letter to buy its one (a tick means you have it). ' : 'Click a letter to buy one of that element. '}It goes to the inventory: drag it onto the map.</span>`;
  }, 'left');
  function invHtml() {
    const stacks = {};
    B().list.filter(b => !b.on).forEach(b => { const k = b.type + '.' + b.el; (stacks[k] = stacks[k] || []).push(b); });
    const keys = Object.keys(stacks).sort((x, y) => Object.keys(TYPES).indexOf(x.split('.')[0]) - Object.keys(TYPES).indexOf(y.split('.')[0]));
    return '<span class="lbl">inventory</span>' + (keys.length ? keys.map(k => {
      const [type, el] = k.split('.'), n = stacks[k].length;
      return `<div class="bm-card" data-k="${k}" style="--c:${FE.PAL[el].glow}" title=""><img src="${iconUrl(type, el)}" alt="" style="transform:rotate(${(stacks[k][0].r | 0) * 90}deg)">${el} ${TYPES[type].short}${n > 1 ? `<i>×${n}</i>` : ''}</div>`;
    }).join('') : '<span class="empty">Empty. Buildings you buy wait here; drag one onto the map to place it. Drag a placed building back here to take it up.</span>');
  }
  inv.addEventListener('pointerdown', e => {
    const c = e.target.closest('.bm-card'); if (!c || e.button) return;
    const [type, el] = c.dataset.k.split('.'), b = B().list.find(x => !x.on && x.type === type && x.el === el);
    if (b) { e.preventDefault(); startDrag(b, e, true); }
  });
  if (FE.tip) FE.tip(inv, (el, t) => { const c = t.closest && t.closest('.bm-card'); if (!c || drag) return ''; const [type, e2] = c.dataset.k.split('.'); return `<b>${e2} ${TYPES[type].short}</b>${TYPES[type].text}<br><span class="t-dim">Drag it onto the map.</span>`; }, 'top');

  function renderPage() {
    const s = B();
    const sub = `${FE.fmt(s.essence)} essence (+${FE.fmt(essRate())}/s) · ${placed().length} placed · ${E().links.length} link${E().links.length === 1 ? '' : 's'}`;
    if ($('bm-sub').textContent !== sub) $('bm-sub').textContent = sub;
    const sh = sideHtml(); if (sh !== sideSig) { sideSig = sh; const st = side.scrollTop; side.innerHTML = sh; side.scrollTop = st; }
    const ih = invHtml(); if (ih !== invSig) { invSig = ih; const sl = inv.scrollLeft; inv.innerHTML = ih; inv.scrollLeft = sl; }
    renderPop();
  }

  // ---------------------------------------------------------------- one frame of the map
  function frame(now) {
    requestAnimationFrame(frame);
    if (FE.view !== 4 || document.hidden) return;
    T = now / 1000;
    if (cv.clientWidth !== W || cv.clientHeight !== H) fit(true);
    if (!W) return;
    const c = ctx, s = TS * zoom, cols = B().cols, rows = B().rows, mode = FOR.sceneMode();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = mode === 'cave' ? '#07060a' : mode === 'star' ? '#03040b' : '#050a08'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(170,190,255,${.03 + .05 * hs(i, 3)})`; c.beginPath(); c.arc(hs(i, 1) * W, hs(i, 2) * H, 1 + 3 * hs(i, 4), 0, TAU); c.fill(); }
    // the ground: a tile floor with a soft edge
    c.fillStyle = mode === 'cave' ? '#141119' : mode === 'star' ? '#0b1022' : '#0c1611';
    c.fillRect(ox, oy, cols * s, rows * s);
    c.strokeStyle = 'rgba(170,190,255,.08)'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= cols; x++) { c.moveTo(ox + x * s, oy); c.lineTo(ox + x * s, oy + rows * s); }
    for (let y = 0; y <= rows; y++) { c.moveTo(ox, oy + y * s); c.lineTo(ox + cols * s, oy + y * s); }
    c.stroke();
    c.strokeStyle = 'rgba(170,190,255,.35)'; c.lineWidth = 2; c.strokeRect(ox, oy, cols * s, rows * s);
    const ctr = b => { const d = dims(b); return [ox + (b.x + d.w / 2) * s, oy + (b.y + d.h / 2) * s]; };
    // synergy links: a line in both elements' colours, with a pulse running along it
    c.lineCap = 'round';
    for (const l of E().links) {
      if (drag && (l.a === drag.b || l.b === drag.b) && drag.moved) continue;
      const [x1, y1] = ctr(l.a), [x2, y2] = ctr(l.b), g = c.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, rgba(FE.PAL[l.a.el].glow, .7)); g.addColorStop(1, rgba(FE.PAL[l.b.el].glow, .7));
      c.strokeStyle = g; c.lineWidth = Math.max(1.5, 3 * zoom); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      const u = (T * .7 + (l.a.id * 7 + l.b.id) * .13) % 1; c.fillStyle = '#fff'; c.beginPath(); c.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, Math.max(1.5, 2.5 * zoom), 0, TAU); c.fill();
    }
    for (const b of placed()) {                                                  // the buildings
      if (drag && drag.b === b && drag.moved) continue;
      const d = dims(b), x = ox + b.x * s, y = oy + b.y * s;
      c.fillStyle = rgba(FE.PAL[b.el].glow, b === sel ? .22 : b === hoverB ? .16 : .08); c.fillRect(x + 2, y + 2, d.w * s - 4, d.h * s - 4);
      if (b === sel) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, d.w * s - 2, d.h * s - 2); }
      c.save(); c.translate(x + d.w * s / 2, y + d.h * s / 2);
      if (b.type === 'amp') { c.rotate((b.r | 0) * Math.PI / 2); drawAmp(c, b.el, s, T); } else drawIcon(c, b.type, b.el, s * (d.w === 2 ? .95 : 1), T);
      c.restore();
      const nb = E().boosts[b.id];
      if (nb) { c.font = `600 ${Math.max(10, 13 * zoom)}px "Times New Roman", serif`; c.textAlign = 'left'; c.fillStyle = '#ffd36b'; c.fillText(`×${E().boost(b).toFixed(2)}`, x + 5, y + 4 + Math.max(10, 13 * zoom)); }
      if (b.type === 'well') { const p = B().well[b.id] || 0; c.strokeStyle = rgba(FE.PAL[b.el].glow, .8); c.lineWidth = 2; c.beginPath(); c.arc(x + s - 8 * zoom, y + 8 * zoom, 5 * zoom, -Math.PI / 2, -Math.PI / 2 + TAU * p); c.stroke(); }
    }
    c.lineCap = 'round';                                                          // amplifiers: a gold line to what stands in front of each
    for (const l of E().ampLinks) {
      if (drag && drag.moved && (l.a === drag.b || l.t === drag.b)) continue;
      const [x1, y1] = ctr(l.a), [x2, y2] = ctr(l.t), u = (T * .9 + l.a.id * .17) % 1;
      c.strokeStyle = 'rgba(255,211,107,.8)'; c.lineWidth = Math.max(1.5, 2.5 * zoom); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      c.fillStyle = '#ffd36b'; c.beginPath(); c.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, Math.max(2, 3 * zoom), 0, TAU); c.fill();
    }
    if (drag && drag.moved && mouse) {                                           // where the building would land
      const dd = dims(drag.b), n = dd.w, m = dd.h, [tx, ty] = toTile(mouse[0] - (dd.w - 1) * s / 2, mouse[1] - (dd.h - 1) * s / 2), ok = fits(drag.b, tx, ty);
      if (tx > -n && ty > -m && tx < cols && ty < rows) {
        c.fillStyle = ok ? 'rgba(111,227,163,.22)' : 'rgba(255,106,90,.22)'; c.fillRect(ox + tx * s, oy + ty * s, n * s, m * s);
        c.strokeStyle = ok ? '#6fe3a3' : '#ff6a5a'; c.lineWidth = 2; c.strokeRect(ox + tx * s, oy + ty * s, n * s, m * s);
        if (ok) {                                                                 // the links it would make
          c.setLineDash([4, 5]); c.lineWidth = 1.5;
          for (const o of placed()) {
            if (o === drag.b || o.el === drag.b.el) continue;
            const od = dims(o), gx = Math.max(0, tx - (o.x + od.w), o.x - (tx + n)), gy = Math.max(0, ty - (o.y + od.h), o.y - (ty + m));
            if (gx > 1 || gy > 1) continue;
            const [x2, y2] = ctr(o); c.strokeStyle = rgba(FE.PAL[o.el].glow, .8); c.beginPath(); c.moveTo(ox + (tx + n / 2) * s, oy + (ty + m / 2) * s); c.lineTo(x2, y2); c.stroke();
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
      const el = FOR.home(); b.given = true; b.nexus[el] = Math.max(1, b.nexus[el]); addBuilding('nexus', el, true);
      setTimeout(() => FE.toast(`The ${FOR.vname(el, 1)} has grown, and a ${el} nexus has risen on the building map, left of this layer. It makes essence for new buildings.`, 6400), 2600);
    }
    const r = essRate() * dt; b.essence += r; b.made += r;
    for (const w of placed()) if (w.type === 'well') {                           // spawning wells
      b.well[w.id] = (b.well[w.id] || 0) + dt / WELL_SEC * (1 + E().x.spawn) * E().boost(w);
      while (b.well[w.id] >= 1) { b.well[w.id] -= 1; s.units[w.el] = (s.units[w.el] || 0) + 1; }
    }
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

  if (FE.tip) FE.tip(go, () => `<b>The building map</b>Essence buys buildings, and amplifiers make them work better. Click, or press the left arrow.`, 'bottom');
  // TESTING ONLY: the button also gives essence
  const tu = FE.testingUnlock;
  if (tu) FE.testingUnlock = function () { const r = tu.apply(this, arguments); B().essence += 2000; FE.render(); return r; };

  // ---------------------------------------------------------------- the interface the rest of the game uses
  FE.bld = {
    has: type => placed().some(b => b.type === type),
    hasGame: el => placed().some(b => b.type === 'trial' && b.el === el),       // read by forestplay.js: is this element's trial ground on the map?
    hasNexus: el => !!(FE.state.bld && FE.state.bld.nexus[el] > 0),
    nexusLvl: el => B().nexus[el] || 0,
    essence: () => B().essence,
    spend: n => { if (B().essence < n) return false; B().essence -= n; FE.render(); return true; },
    addEssence: n => { B().essence += n; },
    countFor: el => B().list.filter(b => b.el === el && b.on).length,          // read by restore.js
    synergy: () => E().strength,
    open, TYPES, SYN
  };
});
