/* onboard.js - the slow start. A new game shows only the vessel and the goal line. Every other part of the screen is kept back
 * until the player has a use for it, and the parts come in one at a time: the part fades in, glows, and a short hint next to it
 * says what it is. The next part waits until the hint is closed (and a moment more), so two new things never arrive together.
 *
 * STEPS is the whole script, in order. For each step:
 *   view   the layer it belongs to (0 forest, 2 army, 3 combat): it only happens while the player is looking at that layer
 *   when   true once the player has a use for it
 *   els    the parts of the page kept back until then (none = the step is only a hint)
 *   at     what the hint points at, and side: where the hint goes
 *   text   the hint
 *   done   optional: true once the player has done what the hint says (the hint then closes by itself)
 * Steps a saved game is already past are opened at once with no hint. game.html?dev opens everything.
 * The hints can be turned off in the settings menu; the parts still arrive one at a time. What has been seen is saved with the
 * game (state.ob). Load after forestplay.js, hover.js and worldmap.js. */
FE.module(function (FE) {
  const $ = FE.$, FOR = FE.forest, IDS = FE.ELEMENTS.map(e => e.id);
  const HINT_KEY = 'four-elements-hints-v1';
  const GAP = 2600, GAP_QUIET = 4200, MAX_SHOW = 22000;         // ms: after a hint closes; between parts when hints are off; the longest a hint stays

  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { ob: { seen: {} } });
  if (!FE.state.ob) FE.state.ob = { seen: {} };
  const O = () => FE.state.ob || (FE.state.ob = { seen: {} });
  const F = () => FOR.state(), fe = () => F().els[F().cur];
  const any = f => IDS.some(f);
  // has the player bought a build (digger, quarry, harmony...)? F().buys also counts every Tending the ring makes, so it cannot tell
  const bought = () => FOR.BUILDS.some(b => IDS.some(k => FOR.lvE(b, k) > 0));
  const shown = id => { const e = $(id); return !!e && !e.hidden; };
  const list = (a, w) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ` ${w || 'and'} ` + a[a.length - 1];
  const cap = t => t[0].toUpperCase() + t.slice(1);

  const STEPS = [
    { id: 'gather', view: 0, when: () => true, at: 'fz-btn', side: 'top',
      text: () => `The ${FOR.vname(F().cur, fe().tier)} makes ${F().cur} by itself. The ring round it fills toward a Tending, a permanent boost to everything it makes. It fills slowly by itself, and ten times faster while you click or hold the mouse button or the space bar.`,
      done: () => FOR.momentum() > .3 || F().buys > 0 },
    { id: 'store', view: 0, when: () => fe().count >= 8 || F().buys > 0, els: ['fz-store'], at: 'fz-store', side: 'right',
      text: () => `Your stores. This is how much ${F().cur} you hold.` },
    { id: 'builds', view: 0, when: () => fe().count >= FOR.UPS.gath.base || bought(), els: ['fz-ups'], at: 'fz-ups', side: 'left',
      text: () => `Builds. Spend ${F().cur} here to gather faster. Put the pointer on a build to see what it does.`,
      done: () => bought() },
    { id: 'bar', view: 0, when: () => F().buys > 0 || any(k => F().els[k].tier > 0), els: ['fz-cond'], at: 'fz-cond', side: 'bottom',
      text: () => `This bar fills as you gather. When it is full, ${FOR.verb(F().cur).toLowerCase()}: a bigger vessel makes everything faster.`,
      done: () => any(k => F().els[k].tier > 0) },
    { id: 'tabs', view: 0, when: () => IDS.some(k => k !== FOR.home() && FE.elementOpen(k)), els: ['fz-tabs'], at: 'fz-tabs', side: 'right',
      text: () => `${cap(list(IDS.filter(k => k !== FOR.home() && FE.elementOpen(k))))} ${IDS.filter(k => k !== FOR.home() && FE.elementOpen(k)).length > 1 ? 'are' : 'is'} open, from its nexus on the building map. Each element has its own vessel, stores and builds, and they all work the same way. Click a tab, or press its letter.` },
    { id: 'map', view: 0, when: () => any(k => F().els[k].count >= 300 || F().els[k].tier > 0) || FE.state.layer2, els: ['wm'], at: 'wm', side: 'left',
      text: () => 'The dead world, and your progress in restoring it. The ring shows its three tiers. Click the planet, or press the right arrow, to see what to do next.' },
    { id: 'bmap', view: 0, when: () => seen('map') && !!(FE.bld && FE.bld.open()), els: ['bm-go'], at: 'bm-go', side: 'right',
      text: () => 'A vessel has grown, and the building map is open: to the left of this layer. Your first nexus stands there, making essence. Essence buys more nexuses, which open other elements, and buildings. Click here, or press the left arrow.' },
    { id: 'ext', view: 0, when: () => shown('fz-ext'), els: ['fz-ext'], at: 'fz-ext', side: 'bottom',
      text: () => `You can now ${FOR.extWord()} the ${FOR.vname(F().cur, fe().tier)}, with two clicks. You lose the vessel, the ${F().cur} you hold and its builds, but you get crystals.${FE.state.layer2 ? '' : ' The first crystal opens layer 2.'}` },
    { id: 'stable', view: 0, when: () => fe().tier >= FOR.maxT() && FOR.maxT() < FOR.MAX_T, at: 'fz-cond', side: 'bottom',
      text: () => `This vessel is stable: it cannot grow past tier ${FOR.maxT()} yet. Winning certain battles gives a Stabilizer, which raises the limit.` },
    { id: 'army', view: 2, when: () => FE.state.layer2, at: 'units', side: 'left',
      text: () => 'Layer 2: the army. Crystals become units. Press the button next to a unit to make it.',
      done: () => any(k => FE.state.units[k] > 0) },
    { id: 'venture', view: 2, when: () => any(k => FE.state.units[k] > 0) || Object.keys(FE.state.cleared).length > 0, els: ['venture'], at: 'btn-venture', side: 'left',
      text: () => 'Venture Forth sends all your units into battle. A speck that dies is lost, but it leaves an echo.' },
    { id: 'bshop', view: 4, when: () => true, at: 'bm-side', side: 'left',
      text: () => 'Essence buys buildings here. The Attunement Stone and the nexuses are for sale from the start; the others are unlocked in the Echoes tree. Click a frame to buy it, then drag it from the inventory onto the map.',
      done: () => FE.state.bld.list.length > 1 },
    { id: 'binv', view: 4, when: () => FE.state.bld.list.some(b => !b.on), at: 'bm-inv', side: 'top',
      text: () => 'Drag a building from here onto the map: it only works there. Drag the empty ground to look around, and use the wheel to zoom. Click a placed building to read it or take it back.',
      done: () => FE.state.bld.list.filter(b => b.on).length > 1 },
    { id: 'bsyn', view: 4, when: () => FE.state.bld.list.filter(b => b.on).length > 2, at: 'bm-side', side: 'left',
      text: () => 'Some buildings gain from touching others, sharing an edge: nexuses help each other, an Attunement Stone helps its neighbours, and a Spring needs neighbours. Rest the pointer on a frame to read it.' },
    { id: 'tier2', view: 2, when: () => FE.layerOpen && FE.layerOpen(2), at: 'tt-2', side: 'left',
      text: () => 'Golems are open. Buy a golem type in the Echoes tree (echoes and 5 crystals), then forge it here with your golem core. A golem that falls comes back after a while.' },
    { id: 'tier3', view: 2, when: () => FE.layerOpen && FE.layerOpen(3), at: 'tt-3', side: 'left',
      text: () => 'Primordials are open. Each type is a skill in the Echoes tree, above Golem Slot. You only ever have one: awaken it here.' },
    { id: 'combat', view: 3, when: () => !!(FE.combat && FE.combat.active), at: 'c-tags', side: 'top',
      text: () => 'Your units fight on their own. You can pause the battle, change its speed, or retreat.' },
    { id: 'echoes', view: 2, when: () => FE.state.stardust > 0 || Object.keys(FE.state.skills).length > 0, els: ['l2t-stardust', 'echo-total'], at: 'echo-total', side: 'bottom',
      text: () => 'Echoes buy skills that last for good. Open the Echoes tab to spend them.' },
    { id: 'back', view: 2, when: () => seen('venture') && IDS.every(k => FE.state.crystals[k] < 1), at: 'nav-down', side: 'top',
      text: () => 'Layer 1 is below. Scroll down, or press the down arrow, to gather and get more crystals.',
      done: () => FE.view === 0 }
  ];
  const seen = id => !!O().seen[id];
  const allOpen = () => !!(FE.testingOn && FE.testingOn());       // developer mode skips the slow start
  const node = id => $(id) || document.querySelector('.' + id);     // (.venture has no id)

  // ---- the hint: a small box next to the new part ----
  const hint = document.createElement('div');
  hint.id = 'ob-hint'; hint.hidden = true; hint.setAttribute('role', 'status'); hint.setAttribute('aria-live', 'polite');
  hint.innerHTML = '<p id="ob-text"></p><button class="link" id="ob-ok" type="button">ok.</button>';
  document.body.appendChild(hint);
  let hintsOn = true;
  try { hintsOn = localStorage.getItem(HINT_KEY) !== 'off'; } catch (e) {}

  let booted = false, cur = null, shownAt = 0, nextAt = 0, glow = null;
  function closeHint() {
    if (!cur) return;
    cur = null; hint.hidden = true;
    if (glow) { glow.classList.remove('ob-glow'); glow = null; }
    nextAt = performance.now() + GAP;
  }
  $('ob-ok').addEventListener('click', closeHint);
  function showHint(step) {
    const target = node(step.at);
    if (!target) return;
    cur = step; shownAt = performance.now();
    $('ob-text').textContent = step.text();
    hint.hidden = false; hint.classList.remove('on'); void hint.offsetWidth; hint.classList.add('on');
    glow = target; glow.classList.add('ob-glow');
    FE.placeNear(hint, target, step.side);
  }

  // ---- keeping parts back, and letting them in ----
  function gate() {
    const open = allOpen();
    for (const st of STEPS) {
      const hide = !open && !seen(st.id);
      (st.els || []).forEach(id => { const e = node(id); if (e) e.classList.toggle('ob-hide', hide); });
    }
    // the stores list every element; until the tabs open, only the one you started with is shown
    const rows = !open && !seen('tabs');
    IDS.forEach(k => { const r = $('fsrow-' + k); if (r) r.classList.toggle('ob-gone', rows && k !== F().cur); });      // (gone, not just unseen: the box closes up round the one row)
  }
  function reveal(step) {
    O().seen[step.id] = true;
    const parts = (step.els || []).map(node).filter(Boolean);
    if (step.id === 'tabs') IDS.forEach(k => { if (k !== F().cur) parts.push($('fsrow-' + k)); });
    gate();
    parts.forEach(e => { e.classList.remove('ob-in'); void e.offsetWidth; e.classList.add('ob-in'); setTimeout(() => e.classList.remove('ob-in'), 1500); });
    if (parts.length && FE.sfx) FE.sfx('discover');
    if (FOR.render) FOR.render();
    FE.save();
    if (hintsOn) showHint(step); else nextAt = performance.now() + GAP_QUIET;
  }

  function boot() {
    booted = true;
    const s = FE.state, fresh = !F().buys && !s.layer2 && IDS.every(k => F().els[k].count < 8 && !F().els[k].tier);
    if (!fresh) STEPS.forEach(st => { try { if (!seen(st.id) && st.when()) O().seen[st.id] = true; } catch (e) {} });   // a game already under way: no replay of what it is past
    gate();
    nextAt = performance.now() + 1400;                            // a new game: a breath before the first hint
  }
  function tick() {
    if (!booted || !FE.state.cur || !F().cur) return;
    gate();
    const now = performance.now();
    if (cur) {
      const t = node(cur.at), gone = !t || cur.view !== FE.view || allOpen() || !hintsOn;
      // a hint that asks for an action waits for it (up to MAX_SHOW); one that only names a part stays long enough to read
      const limit = cur.done ? MAX_SHOW : Math.max(5000, $('ob-text').textContent.split(/\s+/).length * 380);
      if (gone || (cur.done && cur.done()) || now - shownAt > limit) closeHint();
      else { hint.hidden = !!FE.modalOpen; if (!hint.hidden) FE.placeNear(hint, t, cur.side); }
      return;
    }
    if (allOpen() || now < nextAt || FE.modalOpen || FE.collapsing || document.hidden) return;
    const step = STEPS.find(st => !seen(st.id) && st.view === FE.view && st.when());
    if (step) reveal(step);
  }
  const oldRender = FE.render;
  FE.render = function () { oldRender(); if (!booted && FE.state.cur && F().cur) boot(); };
  setInterval(tick, 250);
  addEventListener('resize', () => { if (cur && !hint.hidden) { const t = node(cur.at); if (t) FE.placeNear(hint, t, cur.side); } });

  // every part that is kept back starts hidden, so nothing flashes on screen before the saved game is read
  STEPS.forEach(st => (st.els || []).forEach(id => { const e = node(id); if (e) e.classList.add('ob-hide'); }));

  // ---- the settings menu: hints on / off ----
  const hb = $('hints-btn');
  function paint() { if (hb) { hb.textContent = hintsOn ? 'hints on.' : 'hints off.'; hb.setAttribute('aria-pressed', String(hintsOn)); } }
  if (hb) hb.addEventListener('click', () => {
    hintsOn = !hintsOn;
    try { localStorage.setItem(HINT_KEY, hintsOn ? 'on' : 'off'); } catch (e) {}
    if (!hintsOn) closeHint();
    paint();
  });
  paint();

  // open(id): has this part been let in? (forest.js asks before it switches elements with the keyboard)
  FE.onboard = { open: id => allOpen() || seen(id), steps: STEPS };
});
