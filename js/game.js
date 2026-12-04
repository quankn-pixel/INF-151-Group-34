/* game.js - the TESTING ONLY button, the timer, saving, and boot. Loaded last. (What a click does on layer 1 is in forest.js.) */
FE.module(function (FE) {
  // The home page's opening sequence opens the game as game.html?new=1&el=fire (a new game that starts on that element)
  // and "continue." as game.html?el=fire. See start().

  FE.collapsing = false;                                       // true while a vessel is being put out (forest.js): nothing may be spent or switched

  // ---- TESTING ONLY (the button in the settings menu; delete this and #testing-btn before release) ----
  // Opens layer 2 with no animation, gives 100 of every crystal, buys every golem and primordial skill (with 2
  // golem cores) and opens their tree layers and unit tabs, and turns on the map arrows under Venture Forth
  // (FE.cycleTarget in army.js) so any map can be picked by hand. It can be pressed over and over for more crystals.
  FE.testingUnlock = function () {
    const s = FE.state;
    if (!s.cur || FE.collapsing || FE.combat.active) return;
    const first = !s.layer2;
    s.layer2 = true; s.testing = true;
    FE.ELEMENTS.forEach(({ id }) => { s.crystals[id] += 100; });
    // golems and primordials: every skill in the Echoes tree, The Golem's core and the Golem Slot core (2 cores in all)
    if (!s.coreGiven) { s.coreGiven = true; FE.addCore(); }
    if (!s.skills.gslot) FE.addCore();
    FE.SKILLS.forEach(k => { if (k.layer > 1) s.skills[k.id] = true; });   // the Echoes layer (2x production, double crystals) stays to buy
    if (first) FE.goto(2, true);                      // like the real unlock, the first time only
    FE.save(); FE.render();
    FE.toast('TESTING ONLY: +100 of every crystal. Map arrows, golems and primordials are on.', 2600);
  };

  // ---- every 100ms: time played, and a fresh look at the page (layer 1 makes its elements in forest.js) ----
  let lastTick = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastTick) / 1000, 3600);
    lastTick = t;
    const s = FE.state;
    if (!s.cur) return;
    if (!document.hidden) s.played += Math.min(dt, 1);
    FE.render();
  }, 100);

  function start() {
    FE.BUILD = FE.computeBuild();   // game.js loads last, so every file has registered by now

    // The address is cleaned right away, so a refresh never repeats it. The element is also left in sessionStorage;
    // either one will do, because a browser may not share storage between the two files.
    let chosen = null, fresh = false;
    try {
      const q = new URLSearchParams(location.search);
      chosen = q.get('el'); fresh = !!q.get('new');
      if (q.has('el') || q.has('new')) history.replaceState(null, '', location.pathname);
    } catch (e) {}
    try {
      const c = sessionStorage.getItem('fe-chosen');
      sessionStorage.removeItem('fe-chosen');
      if (!chosen) chosen = c;
    } catch (e) {}
    if (fresh) { try { localStorage.removeItem(FE.SAVE_KEY); } catch (e) {} }

    const saved = FE.loadStored();
    if (saved) {
      FE.adopt(saved);
      FE.$('save-status').textContent = 'saved.';
    }
    // A game with no current tab starts on the element from the home page, or on a random one.
    if (!FE.state.cur) {
      FE.state.cur = FE.ELEMENTS.some(e => e.id === chosen) ? chosen : FE.ELEMENTS[Math.floor(Math.random() * FE.ELEMENTS.length)].id;
    }
    FE.buildStatic();
    FE.recoverExpedition();         // units that were out in combat when the page closed count as retreated
    if (FE.clearedOldSave) FE.toast('The game was updated, so your old save was cleared.', 5000);
    FE.render(); FE.save();
  }

  // ---- timers ----
  setInterval(() => { if (!document.hidden) FE.save(); }, 5000);
  window.addEventListener('pagehide', FE.save);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) FE.save();
    else { lastTick = performance.now(); FE.render(); FE.save(); }
  });

  start();
});
