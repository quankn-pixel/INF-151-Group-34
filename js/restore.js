/* restore.js - layer 1, to the right of the forest: the world page. The mini-map in the top left corner (worldmap.js), or the
 * right arrow, opens it (once a vessel has grown for the first time).
 *
 * The bar at the top is the world's restoration. It fills by itself, very slowly. Each element fills its own part of it, at a
 * rate set by how far that element has come (SCORE: builds bought, vessels grown and put out, the largest vessel, its nexus and
 * the buildings of that element on the map). One element can fill at most 20% of the bar, so every element has to be raised.
 * The last 20% is locked until the settlement is taken (the Settlement battle cleared);
 * after that, each element may fill 5% more. When an element has filled its 20%, its nexus can be upgraded (buildings.js).
 *
 * Under the bar is the whole planet (drawn by planet.js). Its land is split into plates, one per battlefield: a plate is
 * scorched until its battle is won, then it comes back to life. The living land grows richer with the elements:
 *   earth  richer rock and soil, more relief        water  seas rise and turn blue
 *   fire   the ice caps melt back, warm highlands    air    an atmosphere, then clouds
 *   earth + water: forests. water + air: rain clouds. fire + air: auroras.
 * The list on the right names every battlefield and the forest below. Point at a battlefield in the list and the planet
 * turns it to the front; point at a plate on the planet to read about it.
 * FE.restore: share(el) (0 .. 1.25 of the element's 20%), total() (0 .. 1), milestone(el), levels().
 * Load after buildings.js and before onboard.js. */
FE.module(function (FE) {
  const $ = FE.$, TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
  const hs = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };

  // ---------------------------------------------------------------- numbers
  const PART = .2, BONUS = .05;                       // each element's part of the bar, and what it may add after the settlement is taken
  const RATE = 1 / 260000, POW = .75;                 // share of an element's part filled per second = RATE x score^POW
  const SCORE = { buys: 1, grows: 5, ext: 30, best: 20, nexus: 25, bld: 4 };

  // ---------------------------------------------------------------- state
  const blank = () => ({ share: Object.fromEntries(IDS.map(k => [k, 0])), told: {}, open: false });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { rest: blank() });
  if (!FE.state.rest) FE.state.rest = blank();
  const R = () => FE.state.rest || (FE.state.rest = blank());
  const won = () => !!(FE.state.cleared && FE.state.cleared.settlement);       // the settlement is taken
  const cap = () => won() ? 1 + BONUS / PART : 1;     // how much of its part an element may fill (1 = 20%, 1.25 = 25%)
  function score(k) {
    const st = FOR.stat(k) || { buys: 0, grows: 0, ext: 0, best: 0 };
    if (!FE.elementOpen(k) && !st.buys) return 0;
    return st.buys * SCORE.buys + st.grows * SCORE.grows + st.ext * SCORE.ext + st.best * SCORE.best
      + (FE.bld ? FE.bld.nexusLvl(k) * SCORE.nexus + FE.bld.countFor(k) * SCORE.bld : 0);
  }
  const rateOf = k => RATE * Math.pow(score(k), POW);
  const share = k => R().share[k];
  const total = () => IDS.reduce((n, k) => n + Math.min(share(k), cap()) * PART, 0);
  const milestone = k => share(k) >= 1;
  const danger = () => 1 + Math.floor(clamp(total() / (PART * IDS.length), 0, 1) * 9);
  // levels: how alive the planet is in each element, 0 .. 1 (an element's full 25% is 1)
  const levels = () => Object.fromEntries(IDS.map(k => [k, clamp(Math.min(share(k), cap()) / (1 + BONUS / PART), 0, 1)]));
  FE.restore = { share, total, milestone, danger, score, rateOf, levels };

  // ---------------------------------------------------------------- page and styles
  const css = document.createElement('style');
  css.textContent = `
#pageR{background:#010208;color:#e9eefc;transform:translateX(100%)}
#pages[data-view="1"] #pageR{transform:translate(100%,200%)}#pages[data-view="2"] #pageR{transform:translate(100%,100%)}#pages[data-view="3"] #pageR{transform:translateY(100%)}
#pages[data-view="4"] #pageR{transform:translateX(200%)}#pages[data-view="5"] #pageR{transform:none}
#pages[data-view="5"] #page2{transform:translate(-100%,-100%)}#pages[data-view="5"] #pageF{transform:translateX(-100%)}#pages[data-view="5"] #page1{transform:translate(-100%,-200%)}#pages[data-view="5"] #page3{transform:translateY(-100%)}
#rs-cv{position:absolute;inset:0;width:100%;height:100%}
.rs-top{position:absolute;left:28px;right:28px;top:16px;z-index:2}
.rs-top h2{margin:0 0 8px;font-weight:normal;font-size:1.4em;letter-spacing:.06em;display:flex;align-items:baseline;gap:14px}.rs-top h2 span{font-size:.7em;color:#aab4d8}
.rs-bar{position:relative;height:22px;border:1px solid rgba(190,205,255,.55);border-radius:11px;overflow:hidden;background:rgba(8,12,30,.7);box-shadow:0 0 22px -8px rgba(150,175,255,.8)}
.rs-bar i{position:absolute;top:0;bottom:0;transition:width .8s ease,left .8s ease}
.rs-bar .lock{position:absolute;top:0;bottom:0;right:0;width:20%;background:repeating-linear-gradient(135deg,rgba(170,190,255,.1) 0 6px,transparent 6px 12px);border-left:1px dashed rgba(190,205,255,.5);display:grid;place-items:center;font-size:.72em;color:#aab4d8;letter-spacing:.08em}
.rs-ticks{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(90deg,transparent 0 calc(20% - 1px),rgba(255,255,255,.25) calc(20% - 1px) 20%)}
.rs-els{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px;font-size:.88em;color:#aab4d8}
.rs-els span b{font-weight:normal;color:var(--c)}.rs-els span.full b::after{content:" \\2713"}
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
@media (max-width:860px){.rs-top{left:14px;right:14px}.rs-info{max-width:none;right:60px}.rs-list{display:none}}`;
  document.head.appendChild(css);

  const page = document.createElement('section');
  page.className = 'page'; page.id = 'pageR'; page.setAttribute('aria-label', 'the restoration of the world'); page.setAttribute('aria-hidden', 'true'); page.inert = true;
  page.innerHTML = `<canvas id="rs-cv" aria-hidden="true"></canvas>
    <header class="rs-top"><h2>The World, Restored <span id="rs-pct"></span></h2><div class="rs-bar" id="rs-bar"></div><div class="rs-els" id="rs-els"></div></header>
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

  // ---------------------------------------------------------------- the bar and the numbers
  let topSig = '';
  function renderTop() {
    const t = total(), c = cap();
    $('rs-pct').textContent = `${(t * 100).toFixed(2)}%`;
    let x = 0, bar = '';
    IDS.forEach(k => { const w = Math.min(share(k), c) * PART * 100; bar += `<i style="left:${x}%;width:${w}%;background:linear-gradient(90deg,${FE.PAL[k].mid},${FE.PAL[k].glow});box-shadow:0 0 12px ${FE.PAL[k].glow}"></i>`; x += w; });
    bar += '<div class="rs-ticks"></div>' + (won() ? '' : '<div class="lock">locked until the settlement is taken</div>');
    const els = IDS.map(k => {
      const s = Math.min(share(k), c) * PART * 100, per = rateOf(k) * PART * 100 * 3600, full = share(k) >= c;
      return `<span class="${full ? 'full' : ''}" style="--c:${FE.PAL[k].glow}" data-el="${k}"><b>${k}</b> ${s.toFixed(2)}% of ${(c * PART * 100).toFixed(0)}%${full ? '' : per > 0 ? ` · +${per.toFixed(2)}% an hour` : ' · not started'}</span>`;
    }).join('');
    const sig = bar + els;
    if (sig !== topSig) { topSig = sig; $('rs-bar').innerHTML = bar; $('rs-els').innerHTML = els; }
    const lv = levels(), parts = [];
    if (lv.earth > .05) parts.push('the rock grows richer'); if (lv.water > .05) parts.push('seas gather'); if (lv.fire > .05) parts.push('the ice draws back');
    if (lv.air > .05) parts.push('air thickens'); if (Math.min(lv.earth, lv.water) > .15) parts.push('forests take root');
    const info = (parts.length ? `The planet stirs: ${parts.join(', ')}.` : 'The planet is barren, dry and cold. Nothing lives on it yet.')
      + (won() ? ' The settlement is taken: each element may now fill 5% more.' : ' The last 20% opens when the settlement is taken.');
    if ($('rs-info').textContent !== info) $('rs-info').textContent = info;
    renderList();
  }
  if (FE.tip) FE.tip($('rs-els'), (el, t) => {
    const s = t.closest && t.closest('[data-el]'); if (!s) return '';
    const k = s.dataset.el, st = FOR.stat(k) || {};
    return `<b>${k}</b>Fills by itself, faster the further ${k} has come. Score ${FE.fmt(score(k))}: ${st.buys || 0} builds bought, ${st.grows || 0} grown, ${st.ext || 0} put out, largest tier ${st.best || 0}`
      + (FE.bld ? `, nexus level ${FE.bld.nexusLvl(k)}, ${FE.bld.countFor(k)} buildings placed` : '') + '.'
      + (milestone(k) ? '<br><span class="t-good">Its 20% is filled: its nexus can be upgraded.</span>' : `<br><span class="t-dim">At 20%, the ${k} nexus can be upgraded.</span>`);
  }, 'bottom');

  // ---------------------------------------------------------------- the list: every battlefield, the forest below, the heart
  const PL = FE.planet, list = $('rs-list');
  let listSig = '', hl = -1, hlFrom = '';                                       // hl: the plate lit up, and whether the list or the planet chose it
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
      + (core.ended ? '' : '<br><span class="t-dim">Clear every battle to free it.</span>');
  }
  function overRow(e) {
    const r = e.target.closest && e.target.closest('.rs-row');
    const i = r && r.dataset.i ? +r.dataset.i : -1;
    if (i !== hl || hlFrom !== 'list') { hl = i; hlFrom = 'list'; PL.face(i); }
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
  function place() {
    const lw = list.offsetParent ? list.offsetWidth + 48 : 0, top = 140, area = W - lw;
    const r = Math.max(70, Math.min(area * .4, (H - top - 60) / 2));
    return { x: area / 2 + (lw ? 12 : 0), y: top + (H - top - 30) / 2, r };
  }
  // the plate under the pointer: worked out again every frame, because the planet turns under a still pointer
  let ptr = null, tipSig = '';
  const onPtr = e => { ptr = { x: e.clientX, y: e.clientY }; };
  cv.addEventListener('pointerover', onPtr); cv.addEventListener('pointermove', onPtr);
  cv.addEventListener('pointerleave', () => { ptr = null; if (hlFrom === 'planet') { hl = -1; hlFrom = ''; renderList(); } if (tipSig) { tipSig = ''; FE.tipAt(''); } });   // (only its own box: the list may have opened one already)
  function pick() {
    if (!ptr || !geo || hlFrom === 'list') return;
    const b = cv.getBoundingClientRect(), i = PL.plateAt((ptr.x - b.left - geo.x) / geo.r, (ptr.y - b.top - geo.y) / geo.r);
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
    const c = ctx, L = levels();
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
    if (!PL.draw(c, disc, px, py, pr, { L, T, hl, next: FE.world ? FE.world.nextIdx() : -1 })) {
      c.fillStyle = '#07080d'; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
    }
    if (L.air > .3 && L.fire > .3) {                                             // auroras
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = `rgba(120,255,180,${.16 * Math.min(L.air, L.fire) * (.6 + .4 * Math.sin(T * 1.3))})`; c.lineWidth = pr * .035;
      c.beginPath(); c.ellipse(px - pr * .05, py - pr * .66, pr * .42, pr * .1, -.3, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
  }

  // ---------------------------------------------------------------- always running: the bar fills
  let lastT = performance.now();
  setInterval(() => {
    const t = performance.now(), dt = Math.min((t - lastT) / 1000, 3600); lastT = t;
    if (!FE.state.cur) return;
    const r = R(), c = cap();
    IDS.forEach(k => {
      const before = r.share[k];
      r.share[k] = Math.min(c, before + rateOf(k) * dt);
      if (before < 1 && r.share[k] >= 1 && !r.told[k]) { r.told[k] = true; FE.toast(`${k[0].toUpperCase() + k.slice(1)} has restored its part of the world (20%). Its nexus can now be upgraded on the building map.`, 7000); }
    });
    if (total() >= .999 && !r.told.whole) { r.told.whole = true; FE.toast('The world is whole again. Every element has done its part.', 8000); }
    if (FE.view === 5) renderTop();
  }, 1000);
  const oldRender = FE.render;
  FE.render = function () { oldRender(); if (FE.view === 5) renderList(); };
  requestAnimationFrame(frame);
});
