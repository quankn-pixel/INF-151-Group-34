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
