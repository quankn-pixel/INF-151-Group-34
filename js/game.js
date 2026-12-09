/* game.js - the timer, saving, and boot. Loaded last. (What a click does on layer 1 is in forest.js.) */
FE.module(function (FE) {
  // The home page's opening sequence opens the game as game.html?new=1&el=fire (a new game that starts on that element)
  // and "continue." as game.html?el=fire. See start().

  FE.collapsing = false;                                       // true while a vessel is being put out (forest.js): nothing may be spent or switched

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
    if (saved && FE.endgame.ended()) FE.endgame.notice();          // past the story: say that the rest is unfinished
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
