/* ui.js - the parts of the page that are not layer 1: small notices (FE.toast), layer 2 (the army and
 * echoes tabs, the crystal counts) and its render. Layer 1 is forest.js, which takes over FE.goto and adds to FE.render.
 * (The old star layer that lived here is gone.) */
FE.module(function (FE) {
  const $ = FE.$;
  FE.view = 0;                                                   // 0 = layer 1, 2 = layer 2 (above it), 3 = combat (see forest.js)

  // ---- small notice at the bottom ----
  let toastTimer = 0;
  FE.toast = function (t, ms) {
    const el = $('toast'); el.textContent = t; el.hidden = false;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, ms || 3600);
  };

  FE.buildStatic = function () {
    // builds: one card each, shown as they become reachable
    Object.keys(FE.UPS).forEach(k => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'card'; b.id = 'up-' + k; b.hidden = true;
      b.innerHTML = '<span class="card-title"></span><span class="card-cost"></span><span class="card-note"></span>';
      b.addEventListener('click', () => FE.buy(k));
      $('cards').appendChild(b);
    });
    const af = document.createElement('button');             // Elemental Affinity: last in the list
    af.type = 'button'; af.className = 'card excl'; af.id = 'up-aff'; af.hidden = true;
    af.innerHTML = '<span class="card-title"></span><span class="card-cost"></span><span class="card-note"></span>';
    af.addEventListener('click', () => FE.buyAffinity());
    $('cards').appendChild(af);

    // the round button / star: a click gathers; holding the mouse down clicks 10 times a second (holding the space bar does too: controls.js)
    const cb = $('core-btn');
    let hold = null, hx = 0, hy = 0;
    const aim = e => { [hx, hy] = FE.core.toLocal(e.clientX, e.clientY); };           // measured from the middle of the star
    const stop = () => { clearInterval(hold); hold = null; };
    cb.addEventListener('pointerdown', e => {
      if (e.button) return;
      aim(e); FE.gather(hx, hy);
      stop(); hold = setInterval(() => FE.gather(hx, hy), FE.HOLD_MS);
    });
    cb.addEventListener('pointermove', e => { if (hold) aim(e); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cb.addEventListener(t, stop));
    addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    cb.addEventListener('click', e => { if (e.detail === 0) FE.gather(); });          // the keyboard: Enter
    cb.addEventListener('pointerenter', () => { FE.core.hoverOn = true; });
    cb.addEventListener('pointerleave', () => { FE.core.hoverOn = false; });
    cb.addEventListener('focus', () => { FE.core.hoverOn = true; }); cb.addEventListener('blur', () => { FE.core.hoverOn = false; });
    $('cbtn').addEventListener('click', () => FE.space.startCondense());          // the hands do the rest (space.js), then FE.condense runs
    $('btn-collapse').addEventListener('click', () => FE.collapse());
    $('exo-btns').addEventListener('click', ev => {                                    // neutron star / black hole / antimatter buttons
      const b = ev.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const a = b.dataset.act;
      if (a === 'exo') FE.goExotic(); else if (a === 'extend') FE.extendHole(); else if (a === 'amplify') FE.amplifyHole(); else if (a === 'ignite') FE.reignite(+b.dataset.tier);
    });
    $('testing-row').hidden = !FE.DEV;                                              // players never see it: open game.html?dev for it
    $('testing-btn').addEventListener('click', () => {                              // TESTING ONLY (it sits in the settings menu)
      $('settings-close').click();                                                  // close the menu first, so the toast and layer 2 are seen
      FE.testingUnlock();
    });
    $('nav-up').addEventListener('click', () => FE.goto(2));
    $('nav-down').addEventListener('click', () => FE.goto(1));

    // one tab per element, on the left
    FE.ELEMENTS.forEach(({ id, key }) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tab'; b.id = 'tab-' + id; b.dataset.el = id; b.setAttribute('role', 'tab'); b.title = `${id} (${key})`;
      b.innerHTML = `<span class="t-ico">${svg(FE.ICONS[id])}</span><span class="t-name">${id}</span><span class="t-mark" aria-hidden="true">&#9679;</span>`;
      b.addEventListener('click', () => FE.switchTo(id));
      $('tabs').appendChild(b);
    });

    // layer 2 (for now): one line per crystal
    FE.ELEMENTS.forEach(({ id }) => {
      const d = document.createElement('div');
      d.className = 'crystal'; d.dataset.el = id; d.id = 'cr-' + id;
      $('crystals').appendChild(d);
    });

    // layer 2: two tabs on the left (army / echoes), units on the right
    const setTab = t => {
      $('pane-army').hidden = t !== 'army'; $('pane-dust').hidden = t !== 'stardust';
      if (t === 'army') FE.scatterDots();
      ['army', 'stardust'].forEach(k => { const b = $('l2t-' + k); b.classList.toggle('active', k === t); b.setAttribute('aria-selected', String(k === t)); });
    };
    $('l2t-army').addEventListener('click', () => setTab('army'));
    $('l2t-stardust').addEventListener('click', () => setTab('stardust'));
    FE.buildArmy();
    FE.buildTree();
    FE.buildCombat();

    FE.goto(0, true);
  };

  FE.render = function () {
    const s = FE.state;
    if (!s.cur) return;
    FE.ELEMENTS.forEach(({ id }) => { const el = $('cr-' + id), h = `${id} crystals: ${FE.fmt(s.crystals[id])}${FE.gemHtml(id)}`; if (el._h !== h) { el._h = h; el.innerHTML = h; } });
    // what each tier leaves when it dies (pylons and the tree change it)
    [['t1-echo', FE.echoesFor('speck', 'air')], ['t2-echo', FE.echoesFor('golem')], ['t3-echo', FE.echoesFor('prim')]].forEach(([id, n]) => {
      const el = $(id), h = `(${FE.fmt(n)} ${FE.echoWord(n)} ${FE.echoIcon} on death)`; if (el._h !== h) { el._h = h; el.innerHTML = h; }
    });
    { const el = $('echo-total'), h = `Echoes: ${FE.fmt(s.stardust)}${FE.echoIcon}`; if (el._h !== h) { el._h = h; el.innerHTML = h; } }
    FE.renderPanel();
    FE.renderArmy();
    FE.renderTree();
  };
});
