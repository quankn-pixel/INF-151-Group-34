/* buildings.js - layer 1, to the left of the forest: the building map. It opens when a vessel has grown for the first time.
 *
 * Buildings are bought with essence, kept in the inventory strip at the bottom, and placed on a grid map. On the map you can
 * zoom (the wheel, or the buttons), pan (drag empty ground), drag a building from the inventory onto the map, drag a placed
 * building somewhere else, and click a placed building for what it does and the option to take it back into the inventory.
 *
 * The shop (the panel on the right) shows one square frame per building, two to a row, in collapsible tiers. Under each frame
 * are its price and its element; the pointer on a frame shows what the building does and its synergy.
 *
 * Every building has one fixed element (TYPES[type].el); there are no element variants of a building. The exception is the
 * elemental nexus: there is one per element (four different buildings), never more. The first one, of the element the game
 * started on, is free when the map opens. Owning the nexus of another element opens that element on layer 1, and a building
 * can only be bought once its element is open. Once the world reaches restoration Tier 3 (restore.js) every nexus can be
 * upgraded: that makes more essence and makes every synergy of that element's buildings stronger. Each nexus counts 25% of
 * restoration Tier 3, and each building bought or nexus upgraded adds a little.
 *
 * Tier 1: the attunement stone (neutral). Tier 2: the nexuses and every other building.
 *
 * Synergies (SYN): each building has its own. A synergy only works between buildings that touch: they share an edge (a corner
 * is not enough). Links are drawn on the map. The amplifier's synergy is its chain: an amplifier passes its boost to the
 * building in front of it.
 *
 * What it gives the rest of the game: FE.bldMult(element) (layer 1 production, forest.js), FE.bldMom(element) (momentum,
 * forest.js), FE.combatRegen() (combat.js), FE.unitStats (wrapped: attack and health). FE.bld is the interface.
 * Load after worldmap.js and before restore.js and onboard.js. */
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

  // ---------------------------------------------------------------- numbers
  // el: the building's one element ('neutral' for none; the nexus takes the element it is bought for). tier: its section in the
  // shop. cost: essence for the first; grow: each one after costs that many times more. size: tiles on a side (or w x h).
  // syn: the building's own synergy (SYN). bulk: the buy x1 / x10 / x50 button applies to it.
  const TYPES = {
    nexus:   { name: 'Elemental Nexus',  tier: 2, size: 2, syn: 'confluence', short: 'nexus',
               text: 'Makes essence. Owning it opens its element. One per element.' },
    stone:   { name: 'Attunement Stone', tier: 1, el: 'neutral', size: 1, cost: 10, grow: 1.12, bulk: true, syn: 'attune', short: 'stone',
               text: 'A neutral stone. On its own it does nothing: it multiplies the element of each building it touches.' },
    pylon:   { name: 'Conduit Pylon',    tier: 2, el: 'air',   size: 1, cost: 90,  grow: 1.3,  syn: 'relay', short: 'pylon',
               text: 'Air makes 8% more.' },
    amp:     { name: 'Amplifier',        tier: 2, el: 'air',   w: 1, h: 2, cost: 60, grow: 1.4, syn: 'focus', short: 'amplifier', turn: true,
               text: 'Faces one way (the arrows). The building in front of it works 1.2 times as well.' },
    spring:  { name: 'Healing Spring',   tier: 2, el: 'water', size: 1, cost: 80,  grow: 1.5,  syn: 'hospital', short: 'spring',
               text: 'In battle, every unit mends 1% of its health a second (up to 6% from all springs).' },
    drum:    { name: 'Rhythm Drum',      tier: 2, el: 'water', size: 1, cost: 70,  grow: 1.35, syn: 'cadence', short: 'drum',
               text: 'Water’s Tendings give 0.2x more in all.' },
    totem:   { name: 'Resonance Totem',  tier: 2, el: 'earth', size: 1, cost: 8,   grow: 1.1,  bulk: true, syn: 'chorus', short: 'totem',
               text: 'Earth makes 2% more. Cheap, and made to be bought in bulk.' },
    foundry: { name: 'Great Foundry',    tier: 2, el: 'fire',  size: 2, cost: 400, grow: 1.6,  syn: 'bellows', short: 'foundry',
               text: 'A big hall: fire makes 45% more.' },
    banner:  { name: 'War Banner',       tier: 2, el: 'fire',  size: 1, cost: 80,  grow: 1.5,  syn: 'forged', short: 'banner',
               text: 'Every unit deals 8% more damage and has 4% more health.' }
  };
  // each building's own synergy: it works when the building touches (shares an edge with) the right partner
  const SYN = {
    confluence: { name: 'Confluence',     text: 'Touching the nexus of another element: both nexuses make 25% more essence, and both elements gain 1.1x production.' },
    attune:     { name: 'Attunement',     text: 'Each elemental building it touches: that building’s element makes 3% more.' },
    relay:      { name: 'Relay',          text: 'Touching the nexus of another element: that element also makes 8% more.' },
    focus:      { name: 'Focus',          text: 'An amplifier in front of another passes its boost on: a chain boosts the building at its tip once for each amplifier in it.' },
    hospital:   { name: 'Field Hospital', text: 'Each War Banner it touches: every unit has 4% more health.' },
    cadence:    { name: 'Cadence',        text: 'Touching the nexus of another element: that element’s Tendings get the drum’s boost too.' },
    chorus:     { name: 'Chorus',         text: 'Each other Resonance Totem it touches: earth makes 1% more.' },
    bellows:    { name: 'Bellows',        text: 'Each Conduit Pylon it touches: fire makes 15% more.' },
    forged:     { name: 'Forged Arms',    text: 'Each Great Foundry it touches: every unit deals 4% more damage.' }
  };
  // which synergy a building `a` gets from a building `b` that touches it (or null)
  function rule(a, b) {
    const t = a.type, u = b.type, other = b.el !== a.el;
    if (t === 'nexus' && u === 'nexus') return 'confluence';
    if (t === 'stone' && b.el !== 'neutral') return 'attune';
    if (t === 'pylon' && u === 'nexus' && other) return 'relay';
    if (t === 'drum' && u === 'nexus' && other) return 'cadence';
    if (t === 'spring' && u === 'banner') return 'hospital';
    if (t === 'totem' && u === 'totem') return 'chorus';
    if (t === 'foundry' && u === 'pylon') return 'bellows';
    if (t === 'banner' && u === 'foundry') return 'forged';
    return null;
  }
  const CONF_ESS = .25, CONF_PROD = .1, ATTUNE = .03, CHORUS = .01, BELLOWS = .15, HOSPITAL = .04, FORGED = .04;
  const PYLON_STEP = .08, FOUNDRY_STEP = .45, TOTEM_STEP = .02, DRUM_CAP = .2, DRUM_SLOW = .12;
  const AMP_STEP = () => FE.has('bamp') ? 1.3 : 1.2;                       // what one amplifier multiplies by (a skill raises it)
  // the shop: every frame, in order. A nexus is one frame per element.
  const SHOP = [{ id: 'stone', type: 'stone' }]
    .concat(IDS.map(k => ({ id: 'nexus-' + k, type: 'nexus', el: k })))
    .concat(['pylon', 'amp', 'spring', 'drum', 'totem', 'foundry', 'banner'].map(t => ({ id: t, type: t })))
    .map(s => Object.assign(s, { el: s.el || TYPES[s.type].el, tier: TYPES[s.type].tier }));
  const TIERS = [{ n: 1, name: 'Tier 1', sub: 'neutral' }, { n: 2, name: 'Tier 2', sub: 'elemental' }];
  // a building's footprint: its width and height in tiles, turned when it faces east or west
  const tw = t => t.w || t.size, th = t => t.h || t.size;
  const dims = b => { const t = TYPES[b.type]; return (b.r | 0) % 2 ? { w: th(t), h: tw(t) } : { w: tw(t), h: th(t) }; };
  const NEXUS_COST = [0, 120, 700, 4000];               // by how many nexuses you own already, of any element (the first one is free)
  const nexusPrice = n => n < NEXUS_COST.length ? NEXUS_COST[n] : Math.ceil(NEXUS_COST[NEXUS_COST.length - 1] * Math.pow(5.8, n - NEXUS_COST.length + 1));
  const ESS_RATE = .4;
  const GRID0 = { cols: 3, rows: 3 }, EXPAND = { cost: 50, grow: 2.2, add: 1, max: 25 };

  // ---------------------------------------------------------------- state
  // list: every building owned: { id, type, el, x, y, r, on } (on = placed on the map at x, y; otherwise in the inventory)
  // fold: the shop tiers that are collapsed
  const blank = () => ({ essence: 0, made: 0, cols: GRID0.cols, rows: GRID0.rows, expands: 0, nexus: Object.fromEntries(IDS.map(k => [k, 0])), list: [], nextId: 1, given: false, bought: {}, fold: {} });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { bld: blank() });
  if (!FE.state.bld) FE.state.bld = blank();
  const B = () => FE.state.bld || (FE.state.bld = blank());
  const placed = () => B().list.filter(b => b.on);
  const priceOf = type => Math.ceil(TYPES[type].cost * Math.pow(TYPES[type].grow, B().bought[type] || 0) * (FE.has('bcheap') ? .85 : 1));
  const nexusN = el => B().list.filter(b => b.type === 'nexus' && b.el === el).length;     // how many nexuses of an element you own (placed or not)
  const nexusCount = () => B().list.filter(b => b.type === 'nexus').length;                  // ... of every element: the price of the next one
  const open = () => !!(FE.state.layer2 || IDS.some(k => { const st = (FOR.state().stats || {})[k]; return st && st.grows > 0; }));   // a vessel has grown once
  const elOpen = el => el === 'neutral' || FE.elementOpen(el) || nexusN(el) > 0;
  const lvAmp = () => 1;                                                                       // (nexuses have no levels: you own more of them instead)
  const label = b => b.type === 'nexus' ? `${cap1(b.el)} Nexus` : TYPES[b.type].name;

  // ---------------------------------------------------------------- what the map adds up to (worked out again whenever it changes)
  // two buildings touch when they share an edge: side by side, and overlapping along that edge by at least one tile
  const touch = (a, b) => {
    const da = dims(a), db = dims(b);
    const ox = Math.min(a.x + da.w, b.x + db.w) - Math.max(a.x, b.x), oy = Math.min(a.y + da.h, b.y + db.h) - Math.max(a.y, b.y);
    return (ox === 0 && oy > 0) || (oy === 0 && ox > 0);
  };
  // every synergy link between these buildings: { a (whose synergy it is), b (its partner), syn }
  function linksOf(P) {
    const out = [];
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]; if (!touch(a, b)) continue;
      const s1 = rule(a, b), s2 = rule(b, a);
      if (s1) out.push({ a, b, syn: s1 });
      if (s2) out.push({ a: b, b: a, syn: s2 });
    }
    return out;
  }
  let dirty = true, eff = null;
  function compute() {
    const P = placed(), n = {}, ampLinks = [], step = AMP_STEP();
    const tileAt = (x, y) => P.find(b => { const d = dims(b); return x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h; });
    const front = b => { const d = dims(b), r = (b.r | 0) % 4; return r === 0 ? [b.x, b.y - 1] : r === 1 ? [b.x + d.w, b.y] : r === 2 ? [b.x, b.y + d.h] : [b.x - 1, b.y]; };
    for (const a of P) if (a.type === 'amp') {                                   // follow the chain of amplifiers to the building at its tip
      let t = tileAt(...front(a)); const first = t, seen = new Set([a]);
      while (t && t.type === 'amp' && !seen.has(t)) { seen.add(t); t = tileAt(...front(t)); }
      if (first) ampLinks.push({ a, t: first });
      if (t && t.type !== 'amp') n[t.id] = (n[t.id] || 0) + 1;
    }
    const bo = b => Math.pow(step, n[b.id] || 0);                                // how much the amplifiers in front of a building multiply it
    const zero = () => Object.fromEntries(IDS.map(k => [k, 0]));
    const prod = zero(), stone = zero(), drum = zero(), ess = {}, x = { hp: 0, atk: 0 }, syn = {};
    const links = linksOf(P);
    for (const l of links) {                                                     // l.a's synergy, from l.b; amplified like l.a, and by l.a's nexus level
      const a = l.a, b = l.b, w = bo(a), k = lvAmp(a.el);
      syn[l.syn] = (syn[l.syn] || 0) + 1;
      if (l.syn === 'confluence') { ess[a.id] = (ess[a.id] || 0) + CONF_ESS * k; prod[a.el] += CONF_PROD * k; }
      else if (l.syn === 'attune') stone[b.el] += ATTUNE * w * lvAmp(b.el);
      else if (l.syn === 'relay') prod[b.el] += PYLON_STEP * w * k;
      else if (l.syn === 'cadence') drum[b.el] += w * k;
      else if (l.syn === 'hospital') x.hp += HOSPITAL * w * k;
      else if (l.syn === 'chorus') prod[a.el] += CHORUS * w * k;
      else if (l.syn === 'bellows') prod[a.el] += BELLOWS * w * k;
      else if (l.syn === 'forged') x.atk += FORGED * w * k;
    }
    if (ampLinks.length) syn.focus = ampLinks.length;
    const of = (type, el) => P.filter(b => b.type === type && (!el || b.el === el));
    const count = (type, el) => of(type, el).length;
    const sum = (type, el) => of(type, el).reduce((t, b) => t + bo(b), 0);        // the same, with each building counted at its boosted worth
    eff = { links, ampLinks, prod, stone, drum, ess, x, syn, count, sum, boost: bo, boosts: n, step };
    dirty = false;
  }
  const E = () => { if (dirty || !eff || eff.step !== AMP_STEP()) compute(); return eff; };
  const changed = () => { dirty = true; FE.save(); };

  FE.bldMult = k => { const e = E(); return (1 + TOTEM_STEP * e.sum('totem', k) + PYLON_STEP * e.sum('pylon', k) + FOUNDRY_STEP * e.sum('foundry', k)) * (1 + e.prod[k]) * (1 + e.stone[k]); };
  FE.bldMom = k => { const e = E(), d = e.sum('drum', k) + e.drum[k]; return { cap: DRUM_CAP * d, slow: 1 / (1 + DRUM_SLOW * d) }; };       // read by forest.js
  FE.combatRegen = () => { const e = E(), n = e.count('spring'); return n ? Math.min(.06, .01 * n) * e.sum('spring') / n : 0; };
  const oldStats = FE.unitStats;
  // the exact multipliers (state.js uses them for golems and the primordial: rounded speck stats would skew them)
  FE.unitMult = () => { const e = E(), ban = e.sum('banner'); return { hp: 1 + .04 * ban + e.x.hp, atk: 1 + .08 * ban + e.x.atk }; };
  FE.unitStats = id => {
    const st = oldStats(id), m = FE.unitMult(), r = v => Math.round(v * 10) / 10;
    return { hp: r(st.hp * m.hp), atk: r(st.atk * m.atk) };
  };
  const nexusRate = b => { const t = FOR.state().els[b.el].tier, e = E(); return ESS_RATE * (1 + .25 * t) * e.boost(b) * (1 + (e.ess[b.id] || 0)); };
  const essRate = () => placed().reduce((r, b) => r + (b.type === 'nexus' ? nexusRate(b) : 0), 0) * (FE.has('bess') ? 1.5 : 1);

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
.bm-fr.locked,.bm-fr.poor{cursor:default}
@keyframes bm-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px)}40%{transform:translateX(5px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
.bm-fr.deny{animation:bm-shake .4s ease}.bm-fr.deny .bm-sq{border-color:#ff5a4d!important;box-shadow:0 0 16px -2px #ff5a4d,inset 0 0 14px -4px #ff5a4d!important;transition:none}
.bm-fr{touch-action:manipulation;user-select:none;-webkit-user-select:none}.bm-fr.locked .bm-sq img{filter:grayscale(1) brightness(.4)}.bm-fr.locked .bm-sq{border-color:rgba(190,205,255,.2)}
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
.bm-pop h5{margin:0 0 4px;font-weight:normal;font-size:1.15em}.bm-pop p{margin:4px 0;color:#aab4d8}.bm-pop .good{color:#9fe8c0}.bm-pop .eff{color:#fff}.bm-pop .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.side-nav{position:absolute;top:50%;z-index:6;transform:translateY(-50%);font:inherit;font-size:.875em;color:#cdd7f5;background:rgba(8,12,30,.55);border:1px solid rgba(190,205,255,.35);border-radius:8px;padding:8px 10px;cursor:pointer;letter-spacing:.04em;text-shadow:0 0 6px #000}
.side-nav:hover{color:#fff;border-color:#aebcff;box-shadow:0 0 14px -4px #aebcff}.side-nav.left{left:8px}.side-nav.right{right:8px}
#bm-back{top:auto;bottom:150px;transform:none;right:330px}
@media (max-width:860px){.bm-side{top:auto;bottom:146px;height:44vh;left:14px;width:auto}.bm-grid{grid-template-columns:repeat(2,minmax(0,140px));justify-content:center}.bm-top{left:90px;right:14px}.bm-zoom{bottom:auto;top:90px;left:auto;right:14px}#bm-back{right:14px;bottom:auto;top:14px}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageB'; page.setAttribute('aria-label', 'buildings'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="bm-cv" aria-label="the building map"></canvas>
    <header class="bm-top"><h2>The Building Map</h2><p id="bm-sub"></p></header>
    <div class="bm-zoom"><button type="button" id="bm-zin" aria-label="zoom in">+</button><button type="button" id="bm-zout" aria-label="zoom out">&minus;</button><button type="button" id="bm-zfit" aria-label="show the whole map">&#9635;</button><button type="button" id="bm-rot" aria-label="turn the amplifiers in the inventory (or the one you are holding)" title="turn (R)">&#8635;</button></div>
    <aside class="bm-side" id="bm-side">
      <div class="bm-head"><div class="bm-ess"><span id="bm-ess"></span><small id="bm-rate"></small></div><button type="button" class="sm" id="bm-bulk">buy ×1</button></div>
      <div class="bm-shop" id="bm-shop"></div>
      <div class="bm-foot"><div class="bm-row"><span class="nm" id="bm-map"></span><button type="button" class="sm" id="bm-expand"></button></div><h4>Abilities</h4><div id="bm-syns"></div></div>
    </aside>
    <div class="bm-inv" id="bm-inv"></div>
    <div class="bm-pop" id="bm-pop" hidden></div>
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

  // ---------------------------------------------------------------- drawing a building (also used for the shop and inventory icons)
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
    if (d.shop) {                                                                  // dragged straight from the shop: it is bought only if it lands
      if (!fits(d.b, tx, ty)) { if (FE.toast) FE.toast('That spot is taken, or off the map.', 1800); return; }
      const fr = frames[d.shop.id], real = buyFor(d.shop);
      if (!real) { if (fr) deny(fr.f); return; }
      real.r = d.b.r | 0; place(real, tx, ty); return;
    }
    if (!place(d.b, tx, ty)) { if (d.wasR != null) d.b.r = d.wasR; if (FE.toast) FE.toast('That spot is taken, or off the map.', 1800); }
  }
  addEventListener('pointermove', e => { if (drag) moveDrag(e); else if (pan) { ox = pan.ox + e.clientX - pan.x; oy = pan.oy + e.clientY - pan.y; if (Math.abs(e.clientX - pan.x) + Math.abs(e.clientY - pan.y) > 4) pan.moved = true; } });
  addEventListener('pointerup', e => {
    shopDown = null;
    if (drag) { if (drag.shop) noClickAt = performance.now(); endDrag(e); }
    if (pan) { cv.classList.remove('pan'); if (!pan.moved) closePop(); pan = null; }
  });
  addEventListener('pointercancel', () => { drag = null; pan = null; shopDown = null; ghost.hidden = true; cv.classList.remove('pan'); });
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
    return `<b>${label(b)}</b>${t.text}${b.type === 'amp' ? '' : `<span class="tp">${abilityHtml(b, true)}</span>`}<span class="tp t-dim">Click for more. Drag to move it.</span>`;
  }, 'top');

  // ---------------------------------------------------------------- the pop-up on a placed building
  const pop = $('bm-pop');
  function closePop() { sel = null; pop.hidden = true; }
  const partners = b => E().links.filter(l => l.a === b);                        // the links of this building's own synergy

  // the actual effect a placed building has right now, one line each: "+3% air", "1.25x essence" ...
  const pc = v => `+${FE.fmt(Math.round(v * 1000) / 10)}%`;
  const mx = v => `${+(v).toFixed(2)}x`;
  function effLines(b) {
    const e = E(), mine = e.links.filter(l => l.a === b), w = e.boost(b), k = lvAmp(b.el), out = new Map();
    const add = (key, v) => out.set(key, (out.get(key) || 0) + v);
    for (const l of mine) {
      switch (l.syn) {
        case 'confluence': add('e:essence', CONF_ESS * k); add('p:' + b.el, CONF_PROD * k); break;
        case 'attune': add('a:' + l.b.el, ATTUNE * w * lvAmp(l.b.el)); break;
        case 'relay': add('a:' + l.b.el, PYLON_STEP * w * k); break;
        case 'cadence': add('d:' + l.b.el, w * k * DRUM_CAP); break;
        case 'hospital': add('a:unit health', HOSPITAL * w * k); break;
        case 'chorus': add('a:' + b.el, CHORUS * w * k); break;
        case 'bellows': add('a:' + b.el, BELLOWS * w * k); break;
        case 'forged': add('a:unit damage', FORGED * w * k); break;
      }
    }
    return [...out].map(([key, v]) => {
      const [kind, what] = key.split(':');
      return kind === 'e' || kind === 'p' ? `${mx(1 + v)} ${what}` : kind === 'd' ? `+${+(v).toFixed(2)}x ${what} Tending` : `${pc(v)} ${what}`;
    });
  }
  // "Attunement:" and under it what it does now (the name is hoverable in the pop-up)
  function abilityHtml(b, hover) {
    const t = TYPES[b.type], sy = SYN[t.syn], lines = effLines(b);
    const nm = hover ? `<span class="t-gold">${sy.name}:</span>` : `<b class="syn-k" data-syn="${t.syn}">${sy.name}</b>:`;
    return nm + (lines.length ? lines.map(x => `<br><span class="eff">${x}</span>`).join('') : '<br><span class="t-dim">Nothing it works with touches it yet.</span>');
  }
  const nameOf = b => b.type === 'nexus' ? `${b.el} nexus` : TYPES[b.type].name;
  function popHtml(b) {
    const t = TYPES[b.type], sy = SYN[t.syn], mine = partners(b);
    let h = `<h5>${label(b)}</h5><p>${t.text}</p>`;
    if (b.type === 'nexus') {
      h += `<p>Makes ${FE.fmt(nexusRate(b))} essence a second.</p>`;
    }
    const nb = E().boosts[b.id] || 0;
    if (nb) h += `<p class="good">Amplified by ${nb} amplifier${nb === 1 ? '' : 's'}: ×${E().boost(b).toFixed(2)}.</p>`;
    if (b.type === 'amp') { const l = E().ampLinks.find(x => x.a === b); h += `<p>${l ? `Boosting the ${nameOf(l.t)} in front of it${l.t.type === 'amp' ? ', and so everything it points to' : ''}.` : 'Nothing stands in front of it.'}</p>`; }
    else h += `<p>${abilityHtml(b, false)}</p>`;
    h += '<div class="btns">';
    if (t.turn) h += '<button type="button" data-a="turn">Turn</button>';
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
    pop.style.left = clamp(x + 270 > W - 320 ? ox + sel.x * TS * zoom - 270 : x, 8, W - 270) + 'px';
    pop.style.top = clamp(y, 60, H - pop.offsetHeight - 150) + 'px';
  }
  pop.addEventListener('click', e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a || !sel) return;
    const b = sel;
    if (a === 'take') retrieve(b);
    else if (a === 'turn') turnPlaced(b);
    else if (a === 'close') closePop();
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
    if (!elOpen(el)) return;
    let got = 0; const made = [];
    for (let i = 0; i < (n || 1); i++) {
      const c = priceOf(type); if (B().essence < c) break;
      B().essence -= c; B().bought[type] = (B().bought[type] || 0) + 1; made.push(addBuilding(type, el, false)); got++;
    }
    if (got) { if (FE.restore) FE.restore.onBuild(got); if (FE.sfx) FE.sfx('build'); FE.render(); }   // restoration Tier 3: 1-5% each
    return made;
  }
  function buyNexus(el) {
    const c = nexusPrice(nexusCount()); if (B().essence < c) return null;
    const first = nexusN(el) === 0;
    B().essence -= c; B().nexus[el] = (B().nexus[el] || 0) + 1; const nb = addBuilding('nexus', el, false);
    if (first) FE.toast(`The ${el} nexus is yours. ${cap1(el)} is open, and so are the ${el} buildings. Drag the nexus from the inventory onto the map: it only makes essence there.`, 7000);
    if (FE.sfx) FE.sfx('discover');
    FE.render();
    return nb;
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
    const owned = B().list.filter(b => b.type === s.type && b.el === s.el).length;
    if (s.type === 'nexus') { const c = nexusPrice(nexusCount()); return { cost: `${FE.fmt(c)} essence`, can: B().essence >= c, owned }; }
    const c = priceOf(s.type), locked = !elOpen(s.el), k = TYPES[s.type].bulk && bulk > 1 ? ` (×${bulk})` : '';
    return { cost: `${FE.fmt(c)} essence${k}`, can: !locked && B().essence >= c, locked, owned };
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
    }
    const s = B(), full = s.cols >= EXPAND.max, ec = expandCost(), xb = $('bm-expand');
    put($('bm-map'), `Map: ${s.cols} × ${s.rows} tiles`);
    xb.hidden = full; put(xb, `expand: ${FE.fmt(ec)}`); xb.disabled = s.essence < ec;
    // the synergies at the bottom: the ones you have first
    const syn = E().syn, keys = Object.keys(SYN).sort((a, b) => (syn[b] ? 1 : 0) - (syn[a] ? 1 : 0));
    const h = keys.map(k => `<div class="bm-syn ${syn[k] ? 'on' : ''}"><b class="syn-k" data-syn="${k}">${SYN[k].name}</b>${syn[k] ? ` ×${syn[k]}` : ''} · ${Object.keys(TYPES).filter(t => TYPES[t].syn === k).map(t => TYPES[t].name).join(', ')}</div>`).join('');
    if (h !== synSig) { synSig = h; $('bm-syns').innerHTML = h; }
  }
  // dragging a building straight from the shop onto the map: it looks like dragging from the inventory, and is bought when it is dropped on
  // a free spot. A frame you can't afford (or that is locked) shakes and flashes red instead.
  let shopDown = null, noClickAt = 0;
  function deny(f) {
    f.classList.remove('deny'); void f.offsetWidth; f.classList.add('deny');
    clearTimeout(f._dt); f._dt = setTimeout(() => f.classList.remove('deny'), 450);
  }
  function buyFor(s) {                                                           // buy one of a shop frame's building; returns it (or null)
    if (s.type === 'nexus') return buyNexus(s.el);
    return buy(s.type, 1)[0] || null;
  }
  shop.addEventListener('pointerdown', e => {
    const f = e.target.closest('.bm-fr'); if (!f || e.button || e.pointerType === 'touch') return;
    const s = frames[f.dataset.id].s, st = frameState(s);
    shopDown = { s, f, can: !!st.can, x0: e.clientX, y0: e.clientY };
  });
  addEventListener('pointermove', e => {
    if (!shopDown || drag || Math.hypot(e.clientX - shopDown.x0, e.clientY - shopDown.y0) <= 5) return;
    const d = shopDown; shopDown = null; noClickAt = performance.now();
    if (!d.can) { deny(d.f); return; }
    const b = { id: -1, type: d.s.type, el: d.s.el, x: 0, y: 0, r: 0, on: false };
    startDrag(b, { clientX: d.x0, clientY: d.y0 }, true); drag.shop = d.s; moveDrag(e);
  });
  side.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'bm-bulk') bulk = bulk === 1 ? 10 : bulk === 10 ? 50 : 1;
    else if (b.id === 'bm-expand') expand();
    else if (b.dataset.a === 'tier') { const t = b.closest('.bm-tier').dataset.tier; B().fold[t] = !B().fold[t]; FE.save(); }
    else if (b.dataset.a === 'buy') {
      if (performance.now() - noClickAt < 300) return;                           // the click that ends a drag from the shop is not a purchase
      const s = frames[b.dataset.id].s, st0 = frameState(s);
      if (!st0.can) { if (!st0.done) deny(b); return; }                           // can't afford it: the frame shakes and flashes red
      if (s.type === 'nexus') buyNexus(s.el);
      else buy(s.type, TYPES[s.type].bulk ? bulk : 1);
    }
    renderPage();
  });
  // hovering a synergy's name shows what it does and how many links it has
  const synTip = k => {
    const d = SYN[k], n = E().syn[k] || 0, of = Object.keys(TYPES).filter(t => TYPES[t].syn === k).map(t => TYPES[t].name).join(', ');
    return `<b>${d.name}</b><span class="t-dim">${of}</span><br>${d.text}<br>`
      + (n ? `<span class="t-good">Now: ${n} link${n === 1 ? '' : 's'}.</span>` : `<span class="t-dim">No links yet. ${k === 'focus' ? 'Point an amplifier at a building.' : 'The buildings must touch: they share an edge.'}</span>`);
  };
  // hovering a frame shows what the building does
  function frameTip(s) {
    const t = TYPES[s.type], st = frameState(s), sy = SYN[t.syn];
    let h = `<b>${s.type === 'nexus' ? `${cap1(s.el)} Nexus` : t.name}</b><span class="t-dim">Tier ${t.tier} · ${s.el}${t.size === 2 ? ' · 2 × 2 tiles' : t.w ? ' · 1 × 2 tiles' : ''}</span><br>${t.text}`;
    h += `<span class="tp"><span class="t-gold">${sy.name}:</span> ${sy.text}</span>`;
    if (s.type === 'nexus') {
      const n = nexusN(s.el);
      h += `<span class="tp t-dim">${n ? `You own ${n}. ` : `Opens ${s.el}, and the ${s.el} buildings. `}Click to buy: it goes to the inventory. Or drag it straight onto the map. Each nexus you own, of any element, makes the next one cost more.</span>`;
    } else if (st.locked) h += `<span class="tp t-bad">Buy the ${s.el} nexus first: it opens the ${s.el} buildings.</span>`;
    else h += `<span class="tp t-dim">${st.owned ? `You own ${st.owned}. ` : ''}Click to buy${t.bulk && bulk > 1 ? ` up to ${bulk}` : ''}: it goes to the inventory. Or drag it straight onto the map.</span>`;
    return h;
  }
  if (FE.tip) FE.tip(pop, (el, t) => { const k = t.closest && t.closest('.syn-k'); return k ? synTip(k.dataset.syn) : ''; }, 'top');
  if (FE.tip) FE.tip(side, (el, t) => {
    if (!t.closest) return '';
    const sk = t.closest('.syn-k'); if (sk) return synTip(sk.dataset.syn);
    const f = t.closest('.bm-fr'); if (f) return frameTip(frames[f.dataset.id].s);
    if (t.closest('#bm-bulk')) return '<b>Buy in bulk</b>How many attunement stones or resonance totems one click buys: 1, 10 or 50 (as many as you can pay for).';
    if (t.closest('#bm-expand')) return `<b>Expand the map</b>+${EXPAND.add} tile${EXPAND.add === 1 ? '' : 's'} each way, up to ${EXPAND.max} × ${EXPAND.max}.`;
    if (t.closest('.bm-th')) return '<b>Tiers</b>Click to fold or open this tier.';
    return '';
  }, 'left');
  function invHtml() {
    const stacks = {};
    B().list.filter(b => !b.on).forEach(b => { const k = b.type + '.' + b.el; (stacks[k] = stacks[k] || []).push(b); });
    const order = SHOP.map(s => s.type + '.' + s.el), keys = Object.keys(stacks).sort((x, y) => order.indexOf(x) - order.indexOf(y));
    return '<span class="lbl">inventory</span>' + (keys.length ? keys.map(k => {
      const [type, el] = k.split('.'), n = stacks[k].length;
      return `<div class="bm-card" data-k="${k}" style="--c:${pal(el).glow}" title=""><img src="${iconUrl(type, el)}" alt="" style="transform:rotate(${(stacks[k][0].r | 0) * 90}deg)">${type === 'nexus' ? el + ' nexus' : TYPES[type].short}${n > 1 ? `<i>×${n}</i>` : ''}</div>`;
    }).join('') : '<span class="empty">Empty. Buildings you buy wait here; drag one onto the map to place it. Drag a placed building back here to take it up.</span>');
  }
  inv.addEventListener('pointerdown', e => {
    const c = e.target.closest('.bm-card'); if (!c || e.button) return;
    const [type, el] = c.dataset.k.split('.'), b = B().list.find(x => !x.on && x.type === type && x.el === el);
    if (b) { e.preventDefault(); startDrag(b, e, true); }
  });
  if (FE.tip) FE.tip(inv, (el, t) => { const c = t.closest && t.closest('.bm-card'); if (!c || drag) return ''; const [type, e2] = c.dataset.k.split('.'); return `<b>${label({ type, el: e2 })}</b>${TYPES[type].text}<br><span class="t-dim">Drag it onto the map.</span>`; }, 'top');

  function renderPage() {
    const nl = E().links.length + E().ampLinks.length;
    const sub = `${placed().length} placed · ${nl} link${nl === 1 ? '' : 's'}`;
    if ($('bm-sub').textContent !== sub) $('bm-sub').textContent = sub;
    renderShop();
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
    c.fillStyle = mode === 'cave' ? '#07060a' : '#050a08'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(170,190,255,${.03 + .05 * hs(i, 3)})`; c.beginPath(); c.arc(hs(i, 1) * W, hs(i, 2) * H, 1 + 3 * hs(i, 4), 0, TAU); c.fill(); }
    // the ground: a tile floor with a soft edge
    c.fillStyle = mode === 'cave' ? '#141119' : '#0c1611';
    c.fillRect(ox, oy, cols * s, rows * s);
    c.strokeStyle = 'rgba(170,190,255,.08)'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= cols; x++) { c.moveTo(ox + x * s, oy); c.lineTo(ox + x * s, oy + rows * s); }
    for (let y = 0; y <= rows; y++) { c.moveTo(ox, oy + y * s); c.lineTo(ox + cols * s, oy + y * s); }
    c.stroke();
    c.strokeStyle = 'rgba(170,190,255,.35)'; c.lineWidth = 2; c.strokeRect(ox, oy, cols * s, rows * s);
    const ctr = b => { const d = dims(b); return [ox + (b.x + d.w / 2) * s, oy + (b.y + d.h / 2) * s]; };
    // synergy links: one line for each pair of buildings that work together, in both buildings' colours, with a pulse running along it
    c.lineCap = 'round';
    // Each link is "a gets its ability from b", so the dots flow from b INTO a. A pair that works both ways (Confluence, Chorus)
    // gets two parallel lines, with dots running each way.
    const GREY = 'rgba(165,170,185,.8)';                                          // an Attunement Stone's bonds are plain grey, not the two elements' colours
    const pairs = new Map();
    for (const l of E().links) {
      if (drag && drag.moved && (l.a === drag.b || l.b === drag.b)) continue;
      const lo = l.a.id < l.b.id ? l.a : l.b, hi = lo === l.a ? l.b : l.a, key = lo.id + '-' + hi.id;
      let q = pairs.get(key); if (!q) pairs.set(key, q = { lo, hi, up: false, down: false });
      if (l.a === hi) q.up = true; else q.down = true;                           // up: dots run lo -> hi, down: hi -> lo
    }
    for (const q of pairs.values()) {
      const [x1, y1] = ctr(q.lo), [x2, y2] = ctr(q.hi), len = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
      const both = q.up && q.down, off = both ? Math.max(3, 4.5 * zoom) : 0, seed = (q.lo.id * 7 + q.hi.id) * .13;
      const lanes = both ? [[-off, true], [off, false]] : [[0, q.up]];            // [sideways offset, dots run lo -> hi]
      for (const [o, fwd] of lanes) {
        const ax = x1 + nx * o, ay = y1 + ny * o, bx = x2 + nx * o, by = y2 + ny * o, g = c.createLinearGradient(ax, ay, bx, by);
        g.addColorStop(0, rgba(pal(q.lo.el).glow, .75)); g.addColorStop(1, rgba(pal(q.hi.el).glow, .75));
        c.strokeStyle = q.lo.type === 'stone' || q.hi.type === 'stone' ? GREY : g; c.lineWidth = Math.max(1.5, (both ? 2 : 3) * zoom); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
        c.fillStyle = '#fff';
        for (const ph of [0]) {
          const u0 = (T * .7 + seed + ph) % 1, u = fwd ? u0 : 1 - u0;
          c.beginPath(); c.arc(ax + (bx - ax) * u, ay + (by - ay) * u, Math.max(1.5, 2.5 * zoom), 0, TAU); c.fill();
        }
      }
    }
    for (const b of placed()) {                                                  // the buildings
      if (drag && drag.b === b && drag.moved) continue;
      const d = dims(b), x = ox + b.x * s, y = oy + b.y * s;
      c.fillStyle = rgba(pal(b.el).glow, b === sel ? .22 : b === hoverB ? .16 : .08); c.fillRect(x + 2, y + 2, d.w * s - 4, d.h * s - 4);
      if (b === sel) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, d.w * s - 2, d.h * s - 2); }
      c.save(); c.translate(x + d.w * s / 2, y + d.h * s / 2);
      if (b.type === 'amp') { c.rotate((b.r | 0) * Math.PI / 2); drawAmp(c, b.el, s, T); } else drawIcon(c, b.type, b.el, s * (d.w === 2 ? .95 : 1), T);
      c.restore();
      const nb = E().boosts[b.id];
      if (nb) { c.font = `600 ${Math.max(10, 13 * zoom)}px "Times New Roman", serif`; c.textAlign = 'left'; c.fillStyle = '#ffd36b'; c.fillText(`×${E().boost(b).toFixed(2)}`, x + 5, y + 4 + Math.max(10, 13 * zoom)); }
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
        if (ok) {                                                                 // the synergy links it would make there
          const ghostB = Object.assign({}, drag.b, { x: tx, y: ty, on: true }), seen = new Set();
          c.setLineDash([4, 5]); c.lineWidth = 1.5;
          for (const l of linksOf(placed().filter(o => o !== drag.b).concat([ghostB]))) {
            if (l.a !== ghostB && l.b !== ghostB) continue;
            const o = l.a === ghostB ? l.b : l.a; if (seen.has(o)) continue; seen.add(o);
            const [x2, y2] = ctr(o); c.strokeStyle = o.type === 'stone' || ghostB.type === 'stone' ? 'rgba(165,170,185,.85)' : rgba(pal(o.el).glow, .85); c.beginPath(); c.moveTo(ox + (tx + n / 2) * s, oy + (ty + m / 2) * s); c.lineTo(x2, y2); c.stroke();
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
      const el = FOR.home(); b.given = true; addBuilding('nexus', el, true);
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
    hasNexus: el => !!FE.state.bld && nexusN(el) > 0,
    nexusLvl: el => nexusN(el),                       // (kept for restore.js: how many of that nexus you own)
    nexusTotal: () => nexusCount(),
    essence: () => B().essence,
    spend: n => { if (B().essence < n) return false; B().essence -= n; FE.render(); return true; },
    addEssence: n => { B().essence += n; },
    countFor: el => B().list.filter(b => b.el === el && b.on).length,          // read by restore.js
    synergy: () => E().syn,
    open, TYPES, SYN
  };
});
