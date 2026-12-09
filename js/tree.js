/* tree.js - layer 2, the Echoes tab: the skill tree bought with echoes, in three layers from the bottom up (FE.SKILL_LAYERS):
 *   1  echoes       three paths from the core: left production and crystals, right Attunement and the buildings, down what
 *                   you keep when you extinguish
 *   2  golems       one skill per golem type (100 echoes and 5 of its crystal), then Golem Slot (200, a second golem core)
 *   3  primordials  one skill per primordial type (1000 each, after Golem Slot)
 * A layer with `need` is locked (with every layer above it) until that map is cleared. Skills last for good.
 * The tree is a board on a grid of small squares (see config.js FE.SKILLS): drag it to pan, the wheel or the buttons to zoom. */
FE.module(function (FE) {
  const $ = FE.$, NS = 'http://www.w3.org/2000/svg';
  const by = id => FE.SKILLS.find(s => s.id === id);
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const mapName = id => (FE.MAPS.find(m => m.id === id) || {}).name || id;
  // a layer is open when its map, and the map of every layer under it, is cleared
  FE.layerOpen = n => FE.SKILL_LAYERS.every(L => L.n > n || !L.need || !!FE.state.cleared[L.need]);
  const reqMet = s => (!s.req || s.req === 'core' || FE.has(s.req)) && (!s.reqAny || s.reqAny.some(FE.has));
  const coreOk = s => !s.needCore || FE.state.cores.length > 0;
  FE.skillAvail = s => !s.core && !FE.has(s.id) && FE.layerOpen(s.layer || 1) && reqMet(s) && coreOk(s);
  const canPay = s => FE.state.stardust >= s.cost && (!s.gem || FE.state.crystals[s.gem] >= s.gems);

  FE.buySkill = function (id) {
    const s = by(id), st = FE.state;
    if (!s || !FE.skillAvail(s) || !canPay(s)) return;
    st.stardust -= s.cost; st.invested += s.cost; st.skills[id] = true;
    if (s.gem) st.crystals[s.gem] -= s.gems;
    if (id === 'tend5' && st.forest) Object.values(st.forest.els).forEach(e => { if (!(e.tend >= 5)) e.tend = 5; });   // at once, too
    if (id === 'gslot') { FE.addCore(); FE.toast('Golem Slot: a second golem core. Forge another golem in the Tier 2 tab.', 4600); }
    else if (s.golem) FE.toast(`The ${s.name} can be forged now, in the Tier 2 tab. It costs a golem core.`, 4200);
    else if (s.prim) FE.toast(`${s.name} can be awakened now, in the Tier 3 tab.`, 4200);
    else if (id.startsWith('u-')) FE.toast(`${s.name} is unlocked on the building map.`, 4200);
    else if (id === 'manip') FE.toast('Elemental Manipulation: a new build on layer 1.', 4200);
    FE.render(); FE.save();
  };

  const parents = s => (s.reqAny ? s.reqAny : s.req ? [s.req] : []).concat(s.link && !(s.req === s.link) ? [s.link] : []);
  const on = id => id === 'core' || FE.has(id);                // the core is always lit: the chains start there
  const dims = s => [s.w || 6, s.h || 4];                       // size in cells
  const CELL = FE.TREE_CELL;
  let view = { x: 0, y: 0, z: .7 }, inited = false, world = null, box = null, still = 0;   // the board: where the core is on screen, and the zoom
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ZMIN = .18, ZMAX = 1.8, PAD = 14, TAGH = 20, BAND_X = -30000;            // PAD: how far from the left of the view a band's labels stay, in screen px

  function bounds() {                                              // the board's edges in cells
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    FE.SKILLS.forEach(s => { const [w, h] = dims(s); x0 = Math.min(x0, s.gx - w / 2); x1 = Math.max(x1, s.gx + w / 2); y0 = Math.min(y0, s.gy - h / 2); y1 = Math.max(y1, s.gy + h / 2); });
    return { x0: x0 - 3, y0: y0 - 3, x1: x1 + 3, y1: y1 + 3 };
  }
  function apply() {                                               // keep some of the board on screen, then move it and the grid
    const W = box.clientWidth, H = box.clientHeight, b = bounds(), k = CELL * view.z, m = 80;
    view.x = clamp(view.x, m - b.x1 * k, W - m - b.x0 * k); view.y = clamp(view.y, m - b.y1 * k, H - m - b.y0 * k);
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    box.style.setProperty('--gs', k + 'px'); box.style.setProperty('--gx', view.x + 'px'); box.style.setProperty('--gy', view.y + 'px');
    // the labels on the bands stay the same distance from the left of the view and the same size, however you pan or zoom: only
    // their height follows the board (a band is as wide as the world, so there is always a line to hold them)
    const z = view.z, left = (PAD - view.x) / z - BAND_X;
    FE.SKILL_LAYERS.forEach(L => {
      const d = $('tlay-' + L.n); if (!d) return;
      const nm = d.firstChild, rq = d.lastChild, h = (L.gy1 - L.gy0) * CELL;
      nm.style.cssText = `left:${left}px;top:${6 / z}px;transform:scale(${1 / z})`;
      rq.style.cssText = `left:${left}px;top:${h - (TAGH + 6) / z}px;transform:scale(${1 / z})`;
    });
  }
  function zoomAt(f, sx, sy) {
    const z = clamp(view.z * f, ZMIN, ZMAX); f = z / view.z;
    view.x = sx - (sx - view.x) * f; view.y = sy - (sy - view.y) * f; view.z = z; apply();
  }
  function home() {                                                // the core in the middle of the view, at a size you can read
    view.z = .7; view.x = box.clientWidth / 2; view.y = box.clientHeight / 2; apply();
  }
  function fit() {                                                 // all of the board at once
    const W = box.clientWidth, H = box.clientHeight, b = bounds();
    view.z = clamp(Math.min(W / ((b.x1 - b.x0) * CELL), H / ((b.y1 - b.y0) * CELL)), ZMIN, ZMAX);
    view.x = W / 2 - (b.x0 + b.x1) / 2 * CELL * view.z; view.y = H / 2 - (b.y0 + b.y1) / 2 * CELL * view.z; apply();
  }

  FE.buildTree = function () {
    box = $('tree'); box.setAttribute('data-pan', ''); box.innerHTML = '';
    world = document.createElement('div'); world.className = 'tworld';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    FE.SKILLS.forEach(s => parents(s).forEach(pid => {
      const p = by(pid), l = document.createElementNS(NS, 'line');
      l.id = `tl-${s.id}-${pid}`;
      l.setAttribute('x1', p.gx * CELL); l.setAttribute('y1', p.gy * CELL); l.setAttribute('x2', s.gx * CELL); l.setAttribute('y2', s.gy * CELL);
      svg.appendChild(l);
    }));
    // the bands: a name at the top, and (just above the edge you enter it by) what it needs; both follow you along (apply)
    FE.SKILL_LAYERS.forEach(L => {
      if (L.gy0 === undefined) return;
      const d = document.createElement('div');
      d.className = 'tlayer l' + L.n; d.id = 'tlay-' + L.n;
      d.style.cssText = `left:${BAND_X}px;top:${L.gy0 * CELL}px;width:${-BAND_X * 2}px;height:${(L.gy1 - L.gy0) * CELL}px`;
      d.innerHTML = `<span class="tl-name">${L.name}</span><span class="tl-req">Requires: ${L.req}</span>`;
      world.appendChild(d);
    });
    world.appendChild(svg);
    FE.SKILLS.forEach(s => {
      const [w, h] = dims(s), b = document.createElement(s.core ? 'div' : 'button');
      if (!s.core) b.type = 'button';
      b.className = 'node small' + (s.big ? ' big' : ''); b.id = 'node-' + s.id;
      if (s.golem || s.prim || s.el) b.dataset.el = s.golem || s.prim || s.el;
      b.style.cssText = `left:${(s.gx - w / 2) * CELL}px;top:${(s.gy - h / 2) * CELL}px;width:${w * CELL}px;height:${h * CELL}px`;   // snapped to the grid
      if (!s.core) {
        b.innerHTML = `<span class="n-name">${s.name}</span><span class="n-desc">${s.desc}</span><span class="n-cost"></span>`;
        b.addEventListener('click', () => { if (!still) FE.buySkill(s.id); });
      }
      world.appendChild(b);
    });
    box.appendChild(world);
    const z = document.createElement('div'); z.className = 't-zoom';
    z.innerHTML = '<button type="button" id="t-zin" aria-label="zoom in">+</button><button type="button" id="t-zout" aria-label="zoom out">&minus;</button><button type="button" id="t-fit" aria-label="see the whole tree" title="the whole tree">&#9635;</button><button type="button" id="t-home" aria-label="back to the core" title="the core">&#9678;</button>';
    box.appendChild(z);
    const mid = () => [box.clientWidth / 2, box.clientHeight / 2];
    $('t-zin').addEventListener('click', () => zoomAt(1.25, ...mid()));
    $('t-zout').addEventListener('click', () => zoomAt(.8, ...mid()));
    $('t-fit').addEventListener('click', fit);
    $('t-home').addEventListener('click', home);
    // wheel: zoom at the pointer (a sideways swipe pans); drag anywhere (a skill too, once it moves) to pan
    box.addEventListener('wheel', e => {
      e.preventDefault();
      const r = box.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (e.shiftKey) { view.x -= e.deltaY; apply(); return; }
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.x -= e.deltaX; apply(); return; }
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), sx, sy);
    }, { passive: false });
    let pan = null;
    box.addEventListener('pointerdown', e => {
      if (e.button || (e.target.closest && e.target.closest('.t-zoom'))) return;
      pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, id: e.pointerId };
    });
    box.addEventListener('pointermove', e => {
      if (!pan || e.pointerId !== pan.id) return;
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.moved) { if (Math.abs(dx) + Math.abs(dy) < 5) return; pan.moved = true; box.setPointerCapture(e.pointerId); box.classList.add('pan'); }
      view.x = pan.vx + dx; view.y = pan.vy + dy; apply();
    });
    const end = e => {
      if (!pan || e.pointerId !== pan.id) return;
      if (pan.moved) { still = 1; setTimeout(() => { still = 0; }, 0); }       // a drag that ends on a skill is not a click on it
      pan = null; box.classList.remove('pan');
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    // the first time the tab is on screen (it is hidden until then, so it has no size): start on the core
    new ResizeObserver(() => { if (!inited && box.clientWidth > 0) { inited = true; home(); } else if (inited) apply(); }).observe(box);
  };

  FE.renderTree = function () {
    const st = FE.state;
    // a layer that is not open yet hides what its skills are (their shapes and the lines stay); the primordials are hidden altogether until
    // there is a golem core
    const noCore = !st.cores.length;
    FE.SKILL_LAYERS.forEach(L => { const d = $('tlay-' + L.n); if (d) { d.classList.toggle('locked', !FE.layerOpen(L.n)); d.classList.toggle('void', L.n === 3 && noCore); } });
    // the core: echoes invested in the tree, then your crystals
    const core = $('node-core'), ch = `<span class="core-inv">Echoes invested<b>${FE.fmt(st.invested)} ${FE.echoIcon}</b></span>`
      + FE.ELEMENTS.map(({ id }) => `<span class="core-cr" data-el="${id}">${id} crystals: ${FE.fmt(st.crystals[id])}${FE.gemHtml(id)}</span>`).join('');
    if (core._h !== ch) { core._h = ch; core.innerHTML = ch; }
    FE.SKILLS.forEach(s => {
      if (s.core) return;
      const b = $('node-' + s.id), owned = FE.has(s.id), avail = FE.skillAvail(s), can = avail && canPay(s), open = FE.layerOpen(s.layer || 1);
      b.classList.toggle('owned', owned); b.classList.toggle('avail', avail); b.classList.toggle('can', can); b.classList.toggle('sealed', !open);
      b.disabled = !can;
      if (s.id === 'hours') text(b.querySelector('.n-desc'), `${s.desc} (${owned ? 'now' : 'would be'} +${FE.hoursPlayed()}x)`);
      const ct = owned ? 'owned' : !open ? 'locked' : !coreOk(s) ? 'needs a golem core' : `${FE.fmt(s.cost)} ${FE.echoWord(s.cost)}${s.gem ? ` + ${s.gems}${FE.gemHtml(s.gem)}` : ''}`;
      const cn = b.querySelector('.n-cost'); if (cn._h !== ct) { cn._h = ct; cn.innerHTML = ct; }
      parents(s).forEach(pid => {
        const c = !open ? 'sealed' : owned && on(pid) ? 'on' : on(pid) && !owned ? 'next' : '';
        const l = $(`tl-${s.id}-${pid}`); if (l.getAttribute('class') !== c) l.setAttribute('class', c);
      });
    });
  };
});
