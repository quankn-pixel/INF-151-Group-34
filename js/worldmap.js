/* worldmap.js - the mini-map: the planet in the top right corner, and how much of it you have put back.
 *
 * It is a small live view of the same planet as the world page (restore.js), drawn by planet.js:
 *   the planet      scorched at first; it heals as battlefields are won. The battles won and the next one are marked on it,
 *                   with the route between them (planet.js drawMarkers). Gold: the next battle.
 *   the ring        the three tiers on the world page (restore.js): a tier done is full, the current tier fills in gold.
 * Click it to open the world page (to the right of layer 1), with the whole planet and the list of battlefields.
 *
 * It also remembers, in state.world, the largest vessel each element has grown and whether it has given a crystal (the forest
 * below, listed on the world page), so that stays true after a vessel is extinguished.
 * FE.world: mapInfo(i), elInfo(k), tipHtml(info), nextIdx(), cleared(). Load after planet.js and hover.js, before onboard.js. */
FE.module(function (FE) {
  const TAU = Math.PI * 2, IDS = FE.ELEMENTS.map(e => e.id), FOR = FE.forest, PL = FE.planet;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;

  // ---------------------------------------------------------------- the forest below (kept for good)
  const blank = () => ({ best: Object.fromEntries(IDS.map(k => [k, 0])), gem: Object.fromEntries(IDS.map(k => [k, false])) });
  const oldFresh = FE.freshState;
  FE.freshState = () => Object.assign(oldFresh(), { world: blank() });
  if (!FE.state.world) FE.state.world = blank();
  const Wd = () => FE.state.world || (FE.state.world = blank());
  const maxT = () => FOR ? FOR.maxT() : 2;
  function track() {
    const s = FE.state, w = Wd(), f = s.forest;
    IDS.forEach(k => {
      if (f && f.els[k].tier > w.best[k]) w.best[k] = f.els[k].tier;
      if (!w.gem[k] && (s.crystals[k] > 0 || s.units[k] > 0)) w.gem[k] = true;
    });
  }

  // ---------------------------------------------------------------- what each part says
  const nextIdx = () => FE.state.layer2 ? FE.MAPS.findIndex(m => !FE.state.cleared[m.id]) : -1;
  const cleared = () => FE.MAPS.filter(m => FE.state.cleared[m.id]).length;
  function mapInfo(i) {
    const m = FE.MAPS[i], s = FE.state, on = !!s.cleared[m.id], next = i === nextIdx();
    const walls = m.enemies.filter(x => x.type === 'wall').length, foes = m.enemies.length - walls;
    const what = [walls ? `${walls} wall${walls === 1 ? '' : 's'}` : '', foes ? `${foes} ${foes === 1 ? 'enemy' : 'enemies'}` : ''].filter(Boolean).join(' and ') || 'nothing';
    return { name: `${i + 1}. ${m.name}`, state: on ? 'won' : next ? 'next battle' : 'ahead', cls: on ? 't-good' : next ? 't-gold' : 't-dim', on, next,
      text: on ? 'You took this land back.' : `Battlefield ${i + 1} of ${FE.MAPS.length}. It holds ${what}.`,
      todo: on ? '' : next ? 'Press Venture Forth on layer 2 to fight here.' : s.layer2 ? 'Clear the battles before it first.' : 'Get a crystal to open layer 2, the army.' };
  }
  function elInfo(k) {
    const e = FE.state.forest ? FE.state.forest.els[k] : null, best = Wd().best[k], gem = Wd().gem[k], nm = t => FOR ? FOR.vname(k, t) : `tier ${t}`;
    return { name: k[0].toUpperCase() + k.slice(1), state: best ? `vessel ${best} of ${maxT()}${gem ? ' · crystal' : ''}` : 'dark', cls: best ? 't-good' : 't-dim', on: best > 0,
      text: (best ? `Largest vessel so far: ${nm(best)} (tier ${best} of ${maxT()}).` : `No ${k} vessel has grown yet.`)
        + (e && e.tier !== best ? ` Now: ${nm(e.tier)}.` : '') + (gem ? ' A crystal has come out of it.' : ` No ${k} crystal yet.`),
      todo: best < maxT() ? `Grow the ${k} vessel.` : gem ? '' : 'Extinguish the vessel for a crystal.' };
  }
  const tipHtml = a => `<b>${a.name}</b><span class="${a.cls}">${a.state}</span><br>${a.text}${a.todo ? `<br><span class="t-dim">${a.todo}</span>` : ''}`;

  // ---------------------------------------------------------------- the small map, in the corner
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'wm'; btn.setAttribute('aria-label', 'the world: open the world page');
  btn.innerHTML = '<canvas aria-hidden="true"></canvas>';
  document.body.appendChild(btn);
  const cv = btn.firstChild, cx = cv.getContext('2d');
  let msize = 0, disc = null;
  function fit() {
    const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth;
    if (!w) return false;
    if (w !== msize || cv.width !== Math.round(w * d)) { msize = w; cv.width = cv.height = Math.round(w * d); disc = null; }
    cx.setTransform(d, 0, 0, d, 0, 0);
    if (!disc) disc = PL.disc(Math.min(240, Math.round(w * .68 * d)));
    return true;
  }
  if (FE.tip) FE.tip(btn, () => {
    const n = FE.MAPS.length, c = cleared(), RS = FE.restore;
    const t = RS && RS.tier ? RS.tier() : 0, all = RS && RS.TIERS ? RS.TIERS.length : 0;
    const head = !RS || !t ? '' : t > all ? 'The world is restored.<br>' : `Tier ${t} of ${all}: ${RS.TIERS[t - 1].name}, ${Math.floor(RS.progress() * 100)}%.<br>`;
    return `<b>The world</b>${head}${c} of ${n} battlefields taken back.`
      + (RS && RS.nextStep && t <= all ? `<br><span class="t-gold">Next: ${RS.nextStep()}</span>` : '')
      + `<br><span class="t-dim">Click to open the world.</span>`;
  }, 'left');
  btn.addEventListener('click', () => { if (!FE.modalOpen && !FE.collapsing && !(FE.combat && FE.combat.active)) FE.goto(5); });
  FE.showWorld = () => FE.goto(5);

  let T = 0;
  function drawMini() {
    const s = msize, c = cx, mid = s / 2, r = s * .34, L = FE.restore ? FE.restore.levels() : { fire: 0, water: 0, earth: 0, air: 0 };
    c.clearRect(0, 0, s, s);
    // the air round the planet
    const g = c.createRadialGradient(mid, mid, r * .9, mid, mid, r * 1.35);
    g.addColorStop(0, `rgba(110,160,255,${.12 + .3 * L.air})`); g.addColorStop(1, 'rgba(110,160,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(mid, mid, r * 1.35, 0, TAU); c.fill();
    if (!PL.draw(c, disc, mid, mid, r, { L, T })) { c.fillStyle = '#0b0d14'; c.beginPath(); c.arc(mid, mid, r, 0, TAU); c.fill(); }
    else PL.drawMarkers(c, mid, mid, r, { mini: true, T, next: FE.MAPS.findIndex(m => !FE.state.cleared[m.id]) });
    // the ring: the three tiers. Done: full, pale green. The current one: filled in gold, as far as it has come.
    const RS = FE.restore, all = RS && RS.TIERS ? RS.TIERS.length : 3, t = RS && RS.tier ? RS.tier() : 1, pr = RS && RS.progress ? RS.progress() : 0;
    const rr = s * .445, gap = .16, lw = Math.max(1.5, s * .022);
    c.lineCap = 'round'; c.lineWidth = lw;
    for (let i = 0; i < all; i++) {
      const a0 = -Math.PI / 2 + i * TAU / all + gap / 2, a1 = a0 + TAU / all - gap, f = i + 1 < t ? 1 : i + 1 === t ? clamp(pr, 0, 1) : 0;
      const col = i + 1 < t ? '#9fe8c0' : '#ffd36b';
      c.strokeStyle = 'rgba(170,190,255,.14)'; c.beginPath(); c.arc(mid, mid, rr, a0, a1); c.stroke();
      if (f > .004) { c.strokeStyle = rgba(col, .95); c.shadowColor = col; c.shadowBlur = 6; c.beginPath(); c.arc(mid, mid, rr, a0, a0 + (a1 - a0) * f); c.stroke(); c.shadowBlur = 0; }
    }
    c.lineCap = 'butt';
  }

  // ---------------------------------------------------------------- always running
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (document.hidden || !FE.state.cur || btn.hidden || btn.classList.contains('ob-hide') || FE.view === 5) return;
    T += dt; PL.step(dt);
    if (fit()) drawMini();
  }
  const oldRender = FE.render;
  FE.render = function () {
    oldRender();
    track();
    const off = FE.view === 3 || FE.view === 4 || FE.view === 5 || !!(FE.combat && FE.combat.active);   // the battlefield needs the corner for Retreat, the building map for its shop; the world page is the big map
    if (btn.hidden !== off) btn.hidden = off;
  };
  requestAnimationFrame(frame);
  FE.world = { mapInfo, elInfo, tipHtml, nextIdx, cleared };
});
