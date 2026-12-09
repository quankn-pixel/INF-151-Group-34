/* restore.js - layer 1, to the right of the forest: the world page. The planet in the top right corner of layer 1 (the mini-map,
 * worldmap.js), or the right arrow, opens it (once a vessel has grown for the first time).
 *
 * The world is restored in five tiers, one after the other. The bar at the top shows the tier you are in, with its milestones;
 * the line under it says what to do next, and every tier and milestone has a tooltip with its requirements.
 *   1 Structures  your best vessel: 50% = a tier 1 vessel, 100% = a tier 2 vessel.
 *                 Tier 2 opens when a vessel is extinguished and a crystal is gained.
 *   2 Combat      50% = the Outpost cleared, 100% = The Golem cleared (each battle on the way adds its share).
 *                 Tier 3 opens when any golem is researched in the Echoes tree.
 *   3 Buildings   25% for each nexus, of any element (100% = 4 nexuses). Between milestones, each building bought
 *                 adds 1-5% (BLD_STEP), but never past 1% under the next milestone: a new nexus is
 *                 needed for that. A new nexus starts its milestone fresh.
 *                 Tier 4 opens with 4 nexuses, 3 of them of one element.
 *   4 Combat      50% = The City cleared, 90% = Awaken the Primordial cleared, 100% = any primordial researched.
 *                 Tier 5 opens with the research.
 *   5 Goals       four goals of 20% each, in any order (placeholders for now: GOALS). Clearing The Core, the last battle, restores
 *                 the world and wins the game, whatever the goals show (endgame.js ends the game on the last map).
 * The whole bar (total()) is the five tiers side by side, 20% each.
 *
 * Under the bar is the whole planet (drawn by planet.js): scorched at first, it heals with the restoration (total()): life
 * spreads over it in patches, tier by tier, and each new tier sends a pulse of light round it (STAGES says it in words). Every battle has
 * a place on it (a dot, a stronghold's square, a boss's diamond, the canyon of the pass), joined by a dotted route as far as
 * the next battle. Drag the planet to turn it. Point at a battle in the list and the planet turns it to the front (The Core
 * lights up inside the planet instead); point at a marker on the planet to read about it.
 * The living land starts barren. An element comes to it once it has
 * given a crystal: the next visit to this page shows it filling the world (minor seas for water, thin clouds for air, softer
 * ice for fire, richer soil for earth), and the elements grow stronger as the world is restored:
 *   earth  richer rock and soil, more relief        water  seas rise and turn blue
 *   fire   the ice caps melt back, warm highlands    air    an atmosphere, then clouds
 *   earth + water: forests. water + air: rain clouds. fire + air: auroras.
 * FE.restore: tier() (1 .. 5, 6 = restored), progress() (0 .. 1 of the current tier), total() (0 .. 1), nexusUp(),
 *   onBuild(n) (buildings.js calls it), levels(), danger().
 * Load after buildings.js and before onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
  const cap1 = s => s[0].toUpperCase() + s.slice(1);
  const pc = v => `${Math.floor(v * 100 + 1e-6)}%`;

  // ---------------------------------------------------------------- numbers
  // NOTE (tuning): between Tier 3 milestones, each building bought and each nexus upgrade adds a random 1% to 5% of the tier.
  const BLD_STEP = [.01, .05];
  // Tier 5: four goals, 20% each, done in any order. Placeholders for now: give each a real name and test when they are written.
  const GOALS = [0, 1, 2, 3].map(() => ({ name: '<placeholder>', done: () => false }));
  const FINAL = 'thecore';                                                         // The Core (config.js): clearing it wins

  // ---------------------------------------------------------------- state
  // tier: the tier reached (it never goes back). bp / bpN: Tier 3's progress between milestones, and the nexus count it is for.
  // lit: the elements the planet has been shown filling the world. told: toasts already shown.
  const blank = () => ({ tier: 1, bp: 0, bpN: 0, lit: {}, told: {}, open: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { rest: blank() });
  const R = () => {
    let r = FE.state.rest;
    if (!r || !r.tier) r = FE.state.rest = Object.assign(blank(), { open: !!(r && r.open) });   // a save from the old bar starts fresh
    return r;
  };
  R();

  // ---------------------------------------------------------------- what the tiers read
  const cl = id => !!(FE.state.cleared && FE.state.cleared[id]);
  const mapIdx = id => FE.MAPS.findIndex(m => m.id === id);
  const mapName = id => (FE.MAPS.find(m => m.id === id) || {}).name || id;
  // how to say "clear this battle": The City -> Clear The City. Outpost -> Clear the Outpost. Awaken the Primordial -> Win the Awaken the Primordial battle.
  const clearIt = id => { const n = mapName(id); return /^The /.test(n) ? `Clear ${n}.` : /\s/.test(n) ? `Win the ${n} battle.` : `Clear the ${n}.`; };
  // the share of a stretch of battles that is won: the maps after `from` (null = from the first map) up to and including `to`.
  // Only clearing `to` itself fills the stretch.
  function stretch(from, to) {
    if (cl(to)) return 1;
    const a = from ? mapIdx(from) + 1 : 0, b = mapIdx(to), n = b - a + 1;
    if (b < 0 || n < 1) return 0;
    let got = 0; for (let i = a; i <= b; i++) if (cl(FE.MAPS[i].id)) got++;
    return Math.min(got, n - 1) / n;
  }
  const anyGolem = () => FE.GOLEMS.some(g => FE.has('g-' + g.id));
  const anyPrim = () => FE.PRIMS.some(p => FE.has('p-' + p.id));
  const stat = k => FOR.stat(k) || { buys: 0, ext: 0, best: 0, grows: 0 };
  const crystal = () => IDS.some(k => stat(k).ext > 0) || !!FE.state.layer2;
  const nexuses = () => FE.bld ? FE.bld.nexusTotal() : 0;               // every nexus you own, of any element
  const nexus3 = () => !!FE.bld && IDS.some(k => FE.bld.nexusLvl(k) >= 3);
  function vessel() {                                                              // Tier 1: the best vessel, now or ever
    let p = 0;
    IDS.forEach(k => {
      const e = FOR.state().els[k], c = FOR.tierCost(e.tier);
      p = Math.max(p, stat(k).best / 2, e.tier >= 2 || c == null ? 1 : (e.tier + clamp(e.count / c, 0, 1)) / 2);
    });
    return clamp(p, 0, 1);
  }
  function bldProg() {                                                             // Tier 3
    const n = nexuses(), r = R();
    if (n !== r.bpN) { r.bpN = n; r.bp = 0; }                                       // a new nexus: its milestone starts fresh
    return n >= 4 ? 1 : n * .25 + clamp(r.bp, 0, .24);
  }
  const goalsDone = () => GOALS.filter(g => g.done()).length;

  // at: where a milestone sits in its tier (0 .. 1). got(): it is reached. how: what to do for it.
  const TIERS = [
    { name: 'Structures', short: 'Grow a vessel, then extinguish it for a crystal.', prog: vessel, done: crystal,
      marks: [{ at: .5, label: 'Tier 1 vessel', how: 'Grow your vessel to tier 1.', got: () => vessel() >= .5 },
              { at: 1, label: 'Tier 2 vessel', how: 'Grow your vessel to tier 2.', got: () => vessel() >= 1 }],
      gate: 'Extinguish your vessel and gain a crystal.' },
    { name: 'Combat', short: 'Clear the Outpost, then The Golem. Every battle on the way counts.',
      prog: () => .5 * stretch(null, 'outpost') + .5 * stretch('outpost', 'golem'), done: () => cl('golem') && anyGolem(),
      marks: [{ at: .5, label: mapName('outpost'), how: clearIt('outpost'), got: () => cl('outpost') },
              { at: 1, label: mapName('golem'), how: clearIt('golem'), got: () => cl('golem') }],
      gate: 'Research any golem in the Echoes tree.' },
    { name: 'Buildings', short: 'Own nexuses: 25% each. Buildings add a little between them.', prog: bldProg, done: () => nexuses() >= 4 && nexus3(),
      marks: [1, 2, 3, 4].map(n => ({ at: n * .25, label: `${n} nex${n === 1 ? 'us' : 'uses'}`, got: () => nexuses() >= n,
        how: n === 1 ? 'Own a nexus. The first one is free on the building map.' : `Own ${n} nexuses, of any element.` })),
      gate: 'Own 3 nexuses of one element.' },
    { name: 'Combat', short: 'Clear The City, then Awaken the Primordial, then research a primordial.',
      prog: () => anyPrim() ? 1 : .5 * stretch('golem', 'city') + .4 * stretch('city', 'primordial'), done: anyPrim,
      marks: [{ at: .5, label: mapName('city'), how: clearIt('city'), got: () => cl('city') },
              { at: .9, label: mapName('primordial'), how: clearIt('primordial'), got: () => cl('primordial') },
              { at: 1, label: 'Research', how: 'Research any primordial in the Echoes tree.', got: anyPrim }],
      gate: 'Research any primordial in the Echoes tree.' },
    { name: 'Goals', short: `Four goals in any order, 20% each. Clearing ${mapName(FINAL)} restores the world.`,
      prog: () => cl(FINAL) ? 1 : goalsDone() * .2, done: () => cl(FINAL),
      marks: [], gate: `Clear ${mapName(FINAL)}, the last battle.` }
  ];

  const tier = () => R().tier;
  const progress = () => tier() > TIERS.length ? 1 : clamp(TIERS[tier() - 1].prog(), 0, 1);
  const total = () => tier() > TIERS.length ? 1 : (tier() - 1 + progress()) / TIERS.length;
  const nexusUp = () => tier() >= 3;
  const danger = () => 1 + Math.floor(clamp(total(), 0, 1) * 9);
  // what to do next in the current tier: the first milestone not reached, else what opens the next tier
  function nextStep() {
    const t = tier(); if (t > TIERS.length) return 'The world is restored.';
    const T = TIERS[t - 1], m = T.marks.find(x => !x.got());
    if (t === 3 && m && nexuses() > 0) return `${m.how} Each building you buy adds 1-5% up to ${pc(m.at - .01)}.`;
    if (t === 5) return `Finish the goals, in any order (20% each). ${T.gate} It restores the world, whatever the goals show.`;
    return m ? m.how : `${T.gate} That opens Tier ${t + 1}: ${TIERS[t].name}.`;
  }
  function onBuild(n) {                                                            // buildings.js: n buildings bought, or a nexus upgraded
    if (tier() !== 3) return;
    const r = R(); bldProg();
    for (let i = 0; i < (n || 1); i++) r.bp = Math.min(.24, r.bp + lerp(BLD_STEP[0], BLD_STEP[1], Math.random()));
    if (FE.view === 5) renderTop();
  }
  // move up a tier when its requirement is met (tiers never go back)
  function climb() {
    const r = R();
    if (cl(FINAL) && r.tier <= TIERS.length) { r.tier = TIERS.length + 1; if (FE.planet && FE.planet.pulse) FE.planet.pulse(); return; }
    while (r.tier <= TIERS.length - 1 && TIERS[r.tier - 1].done()) {
      r.tier++;
      if (FE.planet && FE.planet.pulse) FE.planet.pulse();
      if (FE.sfx) FE.sfx('discover');
      if (!r.told['t' + r.tier]) { r.told['t' + r.tier] = true; FE.toast(`The world is restored to Tier ${r.tier}: ${TIERS[r.tier - 1].name}. ${TIERS[r.tier - 1].short}`, 7000); }
    }
  }
  FE.restore = { tier, progress, total, nexusUp, onBuild, danger, nextStep, TIERS, GOALS, levels: () => levels() };

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageR{background:#010208;color:#e9eefc;transform:translateX(100%)}
#pages[data-view="1"] #pageR{transform:translate(100%,200%)}#pages[data-view="2"] #pageR{transform:translate(100%,100%)}#pages[data-view="3"] #pageR{transform:translateY(100%)}
#pages[data-view="4"] #pageR{transform:translateX(200%)}#pages[data-view="5"] #pageR{transform:none}
#pages[data-view="5"] #page2{transform:translate(-100%,-100%)}#pages[data-view="5"] #pageF{transform:translateX(-100%)}#pages[data-view="5"] #page1{transform:translate(-100%,-200%)}#pages[data-view="5"] #page3{transform:translateY(-100%)}
#rs-cv{position:absolute;inset:0;width:100%;height:100%}
.rs-top{position:absolute;left:28px;right:28px;top:16px;z-index:2}
.rs-top h2{margin:0 0 8px;font-weight:normal;font-size:1.4em;letter-spacing:.06em;display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.rs-top h2 span{font-size:.7em;color:#aab4d8}
.rs-tiers{display:flex;gap:6px;margin-bottom:8px;font-size:.82em}
.rs-tiers span{flex:1;padding:3px 8px;border:1px solid rgba(190,205,255,.25);border-radius:6px;color:#6c7799;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}
.rs-tiers span.done{color:#9fe8c0;border-color:rgba(159,232,192,.4)}.rs-tiers span.done::after{content:" \\2713"}
.rs-tiers span.cur{color:#ffe6a8;border-color:#ffd36b;box-shadow:0 0 12px -4px #ffd36b}
.rs-bar{position:relative;height:22px;border:1px solid rgba(190,205,255,.55);border-radius:11px;background:rgba(8,12,30,.7);box-shadow:0 0 22px -8px rgba(150,175,255,.8)}
.rs-bar .fill{position:absolute;left:0;top:0;bottom:0;border-radius:11px;transition:width .8s ease;background:linear-gradient(90deg,#6f86d8,#ffd36b);box-shadow:0 0 12px rgba(255,211,107,.6)}
.rs-bar .mk{position:absolute;top:-3px;bottom:-3px;width:0;border-left:2px solid rgba(255,255,255,.55);cursor:default}
.rs-bar .mk::before{content:"";position:absolute;left:-9px;right:-9px;top:0;bottom:0}
.rs-bar .mk.got{border-color:#9fe8c0}
.rs-marks{position:relative;height:1.4em;margin-top:4px;font-size:.8em;color:#8d9bc4}
.rs-marks span{position:absolute;transform:translateX(-50%);white-space:nowrap;cursor:default}.rs-marks span.got{color:#9fe8c0}.rs-marks span.end{transform:translateX(-100%)}
.rs-goals{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:6px;font-size:.85em;color:#8d9bc4}.rs-goals span.got{color:#9fe8c0}
.rs-next{margin:6px 0 0;font-size:.9em;color:#ffe6a8;text-shadow:0 0 8px #000}.rs-next b{font-weight:normal;color:#aab4d8}
.rs-info{position:absolute;left:24px;bottom:52px;z-index:2;max-width:min(26em,40vw);font-size:.88em;line-height:1.45;color:#aab4d8;text-shadow:0 0 8px #000}
.rs-list{position:absolute;right:24px;top:150px;bottom:56px;z-index:2;width:17em;overflow:auto;padding:14px 10px 12px;box-sizing:border-box;font-size:.88em;
  border:1px solid rgba(190,205,255,.18);border-radius:12px;background:linear-gradient(180deg,rgba(10,14,32,.78),rgba(4,6,16,.78));box-shadow:0 0 30px -14px rgba(150,175,255,.6);scrollbar-width:thin}
.rs-list h4{margin:14px 8px 6px;font-weight:normal;font-size:.8em;letter-spacing:.14em;text-transform:uppercase;color:#8d9bc4;display:flex;justify-content:space-between}
.rs-list h4:first-child{margin-top:0}.rs-list h4 span{letter-spacing:.04em;color:#cdd7f5}
.rs-row{display:grid;grid-template-columns:1.6em minmax(0,1fr);gap:6px;align-items:center;padding:4px 8px;border-radius:6px;color:#7d89b0;cursor:default;line-height:1.3}
.rs-row:hover,.rs-row.hl{background:rgba(190,205,255,.1);color:#e9eefc}
.rs-row i{font-style:normal;font-size:.78em;text-align:right;color:#5d6890;font-variant-numeric:tabular-nums}
.rs-row.on{color:#d8e0f6}.rs-row.on i{color:#9fe8c0}
.rs-row.next{color:#ffe6a8}.rs-row.next i{color:#ffd36b}
.rs-row b{font-weight:normal}.rs-row em{font-style:normal;font-size:.82em;color:#8d9bc4;display:block}
.rs-row.el i{width:.55em;height:.55em;border-radius:50%;justify-self:end;margin-right:.3em;background:var(--c);box-shadow:0 0 6px var(--c);opacity:.35}.rs-row.el.on i{opacity:1}
@media (max-width:860px){.rs-top{left:14px;right:14px}.rs-info{max-width:none;right:60px}.rs-tiers span{padding:3px 4px}.rs-list{display:none}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageR'; page.setAttribute('aria-label', 'the restoration of the world'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="rs-cv" aria-hidden="true"></canvas>
    <header class="rs-top"><h2>The World, Restored <span id="rs-pct"></span></h2><div class="rs-tiers" id="rs-tiers"></div>
      <div class="rs-bar" id="rs-bar"></div><div class="rs-marks" id="rs-marks"></div><div class="rs-goals" id="rs-goals"></div><p class="rs-next" id="rs-next"></p></header>
    <aside class="rs-list" id="rs-list" aria-label="the battlefields"></aside>
    <p class="rs-info" id="rs-info"></p>
    <button class="side-nav left" id="rs-back" type="button">&#9664; layer 1</button>`;
  $('pages').appendChild(page);
  $('rs-back').addEventListener('click', () => FE.goto(0));

  const unlocked = () => !!(FE.bld && FE.bld.open());
  const oldGoto = FE.goto;
  FE.goto = function (v, instant) {
    if (v === 5 && !unlocked()) return;
    oldGoto.call(this, v, instant);
    if (FE.view !== v) return;
    page.inert = v !== 5; page.setAttribute('aria-hidden', String(v !== 5));
    if (v === 5) { R().open = true; renderTop(); }
  };

  // ---------------------------------------------------------------- the tiers, the bar and the next step
  let topSig = '';
  function renderTop() {
    climb();
    const t = tier(), over = t > TIERS.length, T = TIERS[Math.min(t, TIERS.length) - 1], p = progress();
    $('rs-pct').textContent = over ? 'the world is restored' : `Tier ${t} of ${TIERS.length}: ${T.name} · ${pc(p)}`;
    const chips = TIERS.map((x, i) => `<span class="${i + 1 < t ? 'done' : i + 1 === t ? 'cur' : ''}" data-t="${i + 1}">Tier ${i + 1} · ${x.name}</span>`).join('');
    let bar = `<i class="fill" style="width:${(p * 100).toFixed(2)}%"></i>`, marks = '', goals = '';
    if (!over) T.marks.forEach((m, i) => {
      const got = m.got() ? ' got' : '';
      bar += `<span class="mk${got}" style="left:calc(${m.at * 100}% - ${m.at >= 1 ? 2 : 1}px)" data-m="${i}"></span>`;
      marks += `<span class="${got}${m.at >= .85 ? ' end' : ''}" style="left:${m.at * 100}%" data-m="${i}">${m.label}</span>`;
    });
    if (!over && t === 5) {
      GOALS.forEach((g, i) => { goals += `<span class="${g.done() ? 'got' : ''}" data-g="${i}">${g.done() ? '✓' : '○'} Goal ${i + 1}: ${g.name} (20%)</span>`; });
      goals += `<span class="${cl(FINAL) ? 'got' : ''}" data-g="core">${cl(FINAL) ? '✓' : '○'} ${mapName(FINAL)}: the world is restored</span>`;
    }
    const sig = chips + bar + marks + goals;
    if (sig !== topSig) { topSig = sig; $('rs-tiers').innerHTML = chips; $('rs-bar').innerHTML = bar; $('rs-marks').innerHTML = marks; $('rs-goals').innerHTML = goals; }
    const nx = `<b>Next:</b> ${nextStep()}`; if ($('rs-next').innerHTML !== nx) $('rs-next').innerHTML = nx;
    const lv = levels(), parts = [];
    if (lv.earth > .05) parts.push('the rock grows richer'); if (lv.water > .05) parts.push('seas gather'); if (lv.fire > .05) parts.push('the ice draws back');
    if (lv.air > .05) parts.push('air thickens'); if (Math.min(lv.earth, lv.water) > .15) parts.push('forests take root');
    const stage = STAGES[Math.min(tier(), STAGES.length) - 1];
    const info = stage + ' ' + (parts.length ? `The planet stirs: ${parts.join(', ')}.` : 'Nothing lives on it yet. An element comes back to it once it has given a crystal.');
    if ($('rs-info').textContent !== info) $('rs-info').textContent = info;
    renderList();
  }
  // tooltips: a tier chip gives that tier's milestones and what opens the next tier; a milestone gives what to do for it
  function tierTip(i) {
    const T = TIERS[i], n = i + 1, st = n < tier() ? '<span class="t-good">Done.</span>' : n === tier() ? `<span class="t-dim">Now: ${pc(progress())}.</span>` : '<span class="t-dim">Not open yet.</span>';
    const list = T.marks.map(m => `${pc(m.at)}: ${m.how}`).join('<br>');
    const goals = n === 5 ? GOALS.map((g, j) => `Goal ${j + 1} (20%): ${g.name}`).join('<br>') : '';
    return `<b>Tier ${n}: ${T.name}</b>${T.short}<br>${list || goals}`
      + (n === 3 ? '<br>Between milestones, each building bought adds 1-5%, up to 1% under the next milestone.' : '')
      + `<br>${n < TIERS.length ? `To reach Tier ${n + 1}: ${T.gate}` : `${T.gate} It restores the world and wins the game.`}<br>${st}`;
  }
  if (FE.tip) {
    FE.tip($('rs-tiers'), (el, t) => { const s = t.closest && t.closest('[data-t]'); return s ? tierTip(+s.dataset.t - 1) : ''; }, 'bottom');
    const markTip = (el, t) => {
      const s = t.closest && t.closest('[data-m]'); if (!s || tier() > TIERS.length) return '';
      const m = TIERS[tier() - 1].marks[+s.dataset.m]; if (!m) return '';
      return `<b>${pc(m.at)}: ${m.label}</b>${m.how}<br>${m.got() ? '<span class="t-good">Reached.</span>' : '<span class="t-dim">Not reached yet.</span>'}`;
    };
    FE.tip($('rs-bar'), markTip, 'bottom'); FE.tip($('rs-marks'), markTip, 'bottom');
    FE.tip($('rs-goals'), (el, t) => {
      const s = t.closest && t.closest('[data-g]'); if (!s) return '';
      return s.dataset.g === 'core' ? `<b>${mapName(FINAL)}</b>The last battle. Clearing it restores the world and wins the game, whatever the goals show.`
        : `<b>Goal ${+s.dataset.g + 1}</b>${GOALS[+s.dataset.g].name}. Worth 20%. The goals can be done in any order.`;
    }, 'bottom');
  }

  // ---------------------------------------------------------------- the planet
  // what the planet looks like in each tier (the last one: restored)
  const STAGES = ['The planet is scorched, and its cracks still burn.', 'The cracks cool. The first patches of the old land come back.',
    'Life spreads out in patches, and the fires sink lower.', 'Most of the land lives again. Only scars are left.',
    'A few scars are left. The heart of the world waits.', 'The world is whole again.'];
  // levels: how alive the planet is in each element, 0 .. 1. An element that has given a crystal starts at a fifth, and every
  // element there grows with the whole restoration.
  const levels = () => { const w = total(); return Object.fromEntries(IDS.map(k => [k, stat(k).ext > 0 ? .2 + .8 * w : 0])); };
  // what the planet shows: it eases toward levels(), and an element that has come since the last visit fills the world slowly
  const disp = {};
  const FILL_WORDS = { water: 'the first small seas gather', air: 'thin clouds drift over the land', fire: 'the ice draws back', earth: 'the rock and soil grow richer' };
  function shown(dt) {
    const L = levels(), r = R(), come = [];
    IDS.forEach(k => {
      if (disp[k] == null) disp[k] = r.lit[k] ? L[k] : 0;
      if (L[k] > 0 && !r.lit[k]) { r.lit[k] = true; disp[k] = 0; come.push(k); }
      const d = L[k] - disp[k]; disp[k] += Math.sign(d) * Math.min(Math.abs(d), dt * .06);
    });
    come.forEach((k, i) => setTimeout(() => FE.toast(`${cap1(k)} comes back to the world: ${FILL_WORDS[k]}.`, 5000), 400 + i * 1200));
    return Object.assign({}, disp);
  }
  // ---------------------------------------------------------------- the list: every battlefield, the forest below, the heart
  const PL = FE.planet, list = $('rs-list');
  let listSig = '', hl = -1, hlFrom = '';                                       // hl: the battle lit up, and whether the list or the planet chose it
  function renderList() {
    if (!FE.world) return;
    const W = FE.world, n = FE.MAPS.length, core = FE.state.core || {};
    const maps = FE.MAPS.map((m, i) => { const a = W.mapInfo(i); return `<div class="rs-row ${a.on ? 'on' : a.next ? 'next' : ''}${hl === i ? ' hl' : ''}" data-i="${i}"><i>${a.on ? '&#10003;' : i + 1}</i><b>${m.name}</b></div>`; }).join('');
    const els = IDS.map(k => { const a = W.elInfo(k); return `<div class="rs-row el ${a.on ? 'on' : ''}" data-el="${k}" style="--c:${FE.PAL[k].glow}"><i></i><span><b>${a.name}</b><em>${a.state}</em></span></div>`; }).join('');
    const html = `<h4>Battlefields <span>${W.cleared()} / ${n}</span></h4>${maps}<h4>The forest below</h4>${els}`
      + `<h4>The heart of the world</h4><div class="rs-row ${core.ended ? 'on' : ''}" data-heart="1"><i>${core.ended ? '&#10003;' : '&middot;'}</i><span><b>${core.ended ? 'Freed' : 'Lost'}</b><em>${core.ended ? 'It beats again.' : 'Clear every battle to free it.'}</em></span></div>`;
    if (html !== listSig) { listSig = html; list.innerHTML = html; }
  }
  // the info box: at once, beside the row or under the pointer (FE.tipAt), not after the shared box's pause
  function rowTip(r) {
    const W = FE.world; if (!r || !W) return '';
    if (r.dataset.i) return W.tipHtml(W.mapInfo(+r.dataset.i));
    if (r.dataset.el) return W.tipHtml(W.elInfo(r.dataset.el));
    const core = FE.state.core || {};
    return `<b>The heart of the world</b><span class="${core.ended ? 't-good' : 't-dim'}">${core.ended ? 'freed' : 'lost'}</span><br>Deep under the dead planet. It was lost when the world broke.`
      + (core.ended ? '' : `<br><span class="t-dim">Clear ${FE.MAPS[FE.MAPS.length - 1].name} to free it.</span>`);
  }
  function overRow(e) {
    const r = e.target.closest && e.target.closest('.rs-row');
    const i = r && r.dataset.i ? +r.dataset.i : -1;
    if (i !== hl || hlFrom !== 'list') { hl = i; hlFrom = 'list'; PL.face(i >= 0 && FE.MAPS[i].core ? -1 : i); }   // (The Core lights up inside the planet: no turning)
    tipSig = ''; FE.tipAt(rowTip(r), r ? r.getBoundingClientRect() : null, 'left');
  }
  list.addEventListener('pointerover', overRow); list.addEventListener('pointermove', overRow);     // (over: the first move into the list may not come at once)
  list.addEventListener('pointerleave', () => { if (hlFrom === 'list') { hl = -1; hlFrom = ''; PL.face(-1); } FE.tipAt(''); });

  // ---------------------------------------------------------------- one frame
  const cv = $('rs-cv'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, T = 0, last = performance.now(), bg = null, disc = null, geo = null;
  function makeBg() {
    bg = document.createElement('canvas'); bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
    const c = bg.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#010208'; c.fillRect(0, 0, W, H);
    let g = c.createRadialGradient(W * .05, H * .02, 0, W * .05, H * .02, Math.max(W, H) * .9);      // the far sun, up and to the left
    g.addColorStop(0, 'rgba(255,236,200,.08)'); g.addColorStop(.4, 'rgba(120,140,220,.035)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 700; i++) { const z = .5 + 1.4 * Math.pow(hs(i, 4), 5); c.fillStyle = `rgba(${215 + 40 * hs(i, 6) | 0},${222 + 30 * hs(i, 7) | 0},255,${.1 + .55 * Math.pow(hs(i, 3), 2)})`; c.fillRect(hs(i, 1) * W, hs(i, 2) * H, z, z); }
  }
  // where the planet sits: left of the list, under the bar, as large as the page allows
  const head = page.querySelector('.rs-top');
  function place() {
    const top = Math.max(120, head.offsetTop + head.offsetHeight + 18);              // under the tiers, the bar and the next step
    if (list.style.top !== top + 'px') list.style.top = top + 'px';
    const lw = list.offsetParent ? list.offsetWidth + 48 : 0, area = W - lw;
    const r = Math.max(70, Math.min(area * .4, (H - top - 60) / 2));
    return { x: area / 2 + (lw ? 12 : 0), y: top + (H - top - 30) / 2, r };
  }
  // the battle under the pointer: worked out again every frame, because the planet turns under a still pointer
  let ptr = null, tipSig = '';
  // dragging the planet turns it (planet.js drag); a click without a drag does nothing
  let dragging = null;
  const onPlanet = e => { const b = cv.getBoundingClientRect(); return geo && Math.hypot(e.clientX - b.left - geo.x, e.clientY - b.top - geo.y) <= geo.r; };
  const onPtr = e => {
    ptr = { x: e.clientX, y: e.clientY };
    if (dragging) { PL.drag(e.clientX - dragging.x, e.clientY - dragging.y, geo.r); dragging = { x: e.clientX, y: e.clientY }; return; }
    cv.style.cursor = onPlanet(e) ? 'grab' : '';
  };
  cv.addEventListener('pointerover', onPtr); cv.addEventListener('pointermove', onPtr);
  cv.addEventListener('pointerdown', e => {
    if (!onPlanet(e)) return;
    dragging = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing';
    if (tipSig) { tipSig = ''; FE.tipAt(''); }
  });
  const endDrag = () => { if (dragging) { dragging = null; cv.style.cursor = 'grab'; } };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('pointerleave', () => { if (dragging) return; ptr = null; if (hlFrom === 'planet') { hl = -1; hlFrom = ''; renderList(); } if (tipSig) { tipSig = ''; FE.tipAt(''); } });   // (only its own box: the list may have opened one already)
  function pick() {
    if (!ptr || !geo || hlFrom === 'list' || dragging) return;
    const b = cv.getBoundingClientRect(), i = PL.markerAt(ptr.x - b.left, ptr.y - b.top, geo.x, geo.y, geo.r);
    if (i !== hl) { hl = i; hlFrom = i >= 0 ? 'planet' : ''; renderList(); }
    const h = i >= 0 && FE.world ? FE.world.tipHtml(FE.world.mapInfo(i)) : '', sig = h + ptr.x + ',' + ptr.y;
    if (sig !== tipSig) { tipSig = sig; FE.tipAt(h, { left: ptr.x + 16, right: ptr.x + 16, top: ptr.y - 8, bottom: ptr.y + 8, width: 0, height: 16 }, 'right'); }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (FE.view !== 5 || document.hidden) return;
    T += dt; PL.step(dt);
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    if (w !== W || h !== H) { W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); bg = null; }
    if (!bg) makeBg();
    const c = ctx, L = shown(dt);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.drawImage(bg, 0, 0, W, H);
    geo = place(); pick();
    const { x: px, y: py, r: pr } = geo;
    const n = Math.min(1600, Math.max(160, Math.round(pr * 2 * dpr / 40) * 40));      // full sharpness (in steps, so a resize does not remake the disc every frame)
    if (!disc || disc.n !== n) disc = PL.disc(n);
    // the air's glow and a faint halo behind the planet
    c.globalCompositeOperation = 'lighter';
    let g = c.createRadialGradient(px, py, pr * .96, px, py, pr * 1.22);
    g.addColorStop(0, `rgba(110,165,255,${.1 + .4 * L.air})`); g.addColorStop(1, 'rgba(110,165,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(px, py, pr * 1.25, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over';
    if (!PL.draw(c, disc, px, py, pr, { L, T })) {
      c.fillStyle = '#07080d'; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
    } else PL.drawMarkers(c, px, py, pr, { T, hl, next: FE.MAPS.findIndex(m => !FE.state.cleared[m.id]) });
    const pu = PL.pulseV || 0;
    if (pu > .01) {                                                              // a new tier: a ring of light goes out from the planet
      const e = 1 - pu;
      c.globalCompositeOperation = 'lighter';
      g = c.createRadialGradient(px, py, pr * .9, px, py, pr * (1.15 + .5 * e));
      g.addColorStop(0, `rgba(255,226,150,${.35 * pu})`); g.addColorStop(1, 'rgba(255,226,150,0)');
      c.fillStyle = g; c.beginPath(); c.arc(px, py, pr * (1.2 + .5 * e), 0, TAU); c.arc(px, py, pr * .995, 0, TAU, true); c.fill();   // (a ring: not over the planet)
      c.strokeStyle = `rgba(255,236,180,${.7 * pu * pu})`; c.lineWidth = 2 + 4 * pu;
      c.beginPath(); c.arc(px, py, pr * (1.02 + .55 * e), 0, TAU); c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
    if (L.air > .3 && L.fire > .3) {                                             // auroras
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = `rgba(120,255,180,${.16 * Math.min(L.air, L.fire) * (.6 + .4 * Math.sin(T * 1.3))})`; c.lineWidth = pr * .035;
      c.beginPath(); c.ellipse(px - pr * .05, py - pr * .66, pr * .42, pr * .1, -.3, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------------------------------------------------------- always running: the tiers climb
  setInterval(() => {
    if (!FE.state.cur) return;
    climb();
    if (FE.view === 5) renderTop();
  }, 1000);
  const oldRender = FE.render;
  FE.render = function () { oldRender(); if (FE.view === 5) renderList(); };
  requestAnimationFrame(frame);
});
